import prisma from '../database/prisma.js';
import { executeAgentTool } from '../tools/agentTools.js';
import {
  invokeLLMWithTools,
  resolveLLMConfig,
  sanitizeUserInstruction,
} from './llmAdapter.js';
import { recordAuditLog } from '../utils/audit.js';

const MAX_TOOL_CALLS = Number(process.env.AGENT_MAX_TOOL_CALLS || 20);
const MAX_EXECUTION_MS = Number(process.env.AGENT_MAX_EXECUTION_MS || 90000);
const MAX_RETRIES = Number(process.env.AGENT_MAX_RETRIES || 2);

const TOOL_TO_PHASE = {
  getOrders: 'DATA_RETRIEVAL',
  getTransactions: 'DATA_RETRIEVAL',
  normalizeTransactionData: 'TRANSACTIONS_NORMALIZED',
  matchTransactions: 'MATCHING_COMPLETED',
  detectDuplicateTransactions: 'DISCREPANCIES_IDENTIFIED',
  detectPartialPayments: 'DISCREPANCIES_IDENTIFIED',
  detectAmountMismatches: 'DISCREPANCIES_IDENTIFIED',
  investigateDiscrepancy: 'INVESTIGATION_COMPLETED',
  createApprovalRequest: 'APPROVAL_REQUESTED',
  generateReconciliationReport: 'REPORT_GENERATED',
  executeApprovedAction: 'ACTION_EXECUTED',
  verifyActionResult: 'VERIFICATION_COMPLETED',
};

function summarizeInput(toolName, args = {}) {
  switch (toolName) {
    case 'getOrders':
      return `Fetch orders (status=${args.status || 'ALL'}, limit=${args.limit || 100})`;
    case 'getTransactions':
      return `Fetch transactions (status=${args.status || 'ALL'}, limit=${args.limit || 100})`;
    case 'normalizeTransactionData':
      return 'Normalize dates, payment methods, references, and statuses';
    case 'matchTransactions':
      return `Run 4-level matching engine (tolerance=₹${args.amountTolerance ?? 1}, window=${args.dateWindowDays ?? 3}d)`;
    case 'detectDuplicateTransactions':
      return `Inspect duplicate payment events for run ${args.runId || 'latest'}`;
    case 'detectPartialPayments':
      return `Aggregate partial installments for run ${args.runId || 'latest'}`;
    case 'detectAmountMismatches':
      return `Check amount variances for run ${args.runId || 'latest'}`;
    case 'investigateDiscrepancy':
      return `Investigate discrepancy ${args.discrepancyId}`;
    case 'createApprovalRequest':
      return `Request human approval: ${args.title || args.actionType}`;
    case 'generateReconciliationReport':
      return `Compile reconciliation report for run ${args.runId}`;
    case 'executeApprovedAction':
      return `Execute approved request ${args.approvalRequestId}`;
    case 'verifyActionResult':
      return `Verify database post-state for request ${args.approvalRequestId}`;
    default:
      return JSON.stringify(args).slice(0, 140);
  }
}

function summarizeOutput(toolName, res) {
  if (!res?.success) {
    return `Failed: ${res?.error || 'Unknown error'}`;
  }
  const d = res.data || {};
  switch (toolName) {
    case 'getOrders':
      return `Retrieved ${d.count} orders totaling ₹${d.totalExpectedAmount}`;
    case 'getTransactions':
      return `Retrieved ${d.count} transactions totaling ₹${d.totalAmount}`;
    case 'normalizeTransactionData':
      return `Normalized ${d.normalizedCount} payment transaction records`;
    case 'matchTransactions':
      return `Run ${d.runId?.slice(0, 8)}: ${d.counts?.matchedCount}/${d.counts?.totalOrders} matched (${d.totals?.completionPct}%), ${d.discrepancies?.length || 0} discrepancies`;
    case 'detectDuplicateTransactions':
      return `Detected ${d.duplicateCount} duplicate payment record(s)`;
    case 'detectPartialPayments':
      return `Identified ${d.partialOrderCount} partial-payment order(s)`;
    case 'detectAmountMismatches':
      return `Identified ${d.mismatchCount} amount mismatch(es)`;
    case 'investigateDiscrepancy':
      return `Analyzed ${d.category}: ${d.possibleCauses?.[0] || 'Evidence gathered'}`;
    case 'createApprovalRequest':
      return `Created ${d.status} approval request (${d.actionType})`;
    case 'generateReconciliationReport':
      return `Saved report "${d.title}" (${d.summary?.completionPct}% reconciled)`;
    case 'executeApprovedAction':
      return `Executed ${d.actionType} (${d.status})`;
    case 'verifyActionResult':
      return `Verified live DB state (${d.status})`;
    default:
      return 'Tool executed successfully';
  }
}

async function loggedToolCall({ taskId, businessId, stepCounter, toolName, args, context }) {
  const start = Date.now();
  let attempt = 0;
  let result = null;

  while (attempt <= MAX_RETRIES) {
    attempt += 1;
    result = await executeAgentTool(toolName, args, context);
    if (result.success || result.blocked) break;
  }

  const durationMs = Date.now() - start;
  const status = result.success ? 'SUCCESS' : result.blocked ? 'BLOCKED' : 'FAILED';
  const stepIndex = stepCounter.next();

  await prisma.agentToolLog.create({
    data: {
      taskId,
      businessId,
      stepIndex,
      phase: TOOL_TO_PHASE[toolName] || 'TOOL_EXECUTION',
      toolName,
      inputSummary: summarizeInput(toolName, args),
      outputSummary: summarizeOutput(toolName, result),
      rawInput: args || {},
      rawOutput: result,
      status,
      errorMessage: result.success ? null : result.error,
      durationMs,
    },
  });

  await prisma.agentTask.update({
    where: { id: taskId },
    data: { toolCallCount: stepIndex },
  });

  return result;
}

/**
 * Deterministic adaptive agent loop used when LLM_PROVIDER=demo (or key unavailable).
 * Uses the exact same tool registry, Zod validators, and execution logging.
 */
async function runDeterministicDemoAgent({ taskId, businessId, userId, instruction }) {
  const context = { businessId, userId, taskId, runId: null };
  const stepCounter = {
    val: 0,
    next() {
      this.val += 1;
      return this.val;
    },
  };

  const plan = [
    'Retrieve current business orders and payment transactions',
    'Normalize dates, payment methods, references, and statuses',
    'Execute 4-level deterministic reconciliation matching',
    'Inspect duplicates, partial payments, and amount mismatches',
    'Investigate detected discrepancies and collect supporting evidence',
    'Create human approval requests for sensitive remediation actions',
    'Generate verifiable reconciliation report from database state',
  ];

  await prisma.agentTask.update({
    where: { id: taskId },
    data: { plan },
  });

  const callTool = async (toolName, args = {}) => {
    if (stepCounter.val >= MAX_TOOL_CALLS) {
      throw new Error(`Tool-call guardrail exceeded (max ${MAX_TOOL_CALLS})`);
    }
    return loggedToolCall({ taskId, businessId, stepCounter, toolName, args, context });
  };

  // 1. Retrieve Data
  const ordersRes = await callTool('getOrders', { limit: 200 });
  const txnsRes = await callTool('getTransactions', { limit: 200 });

  if (!ordersRes.success || !txnsRes.success) {
    throw new Error('Failed to retrieve business orders or transactions');
  }

  // 2. Normalize
  await callTool('normalizeTransactionData', { confirm: true });

  // 3. Match
  const matchRes = await callTool('matchTransactions', {});
  if (!matchRes.success) {
    throw new Error(matchRes.error || 'Matching failed');
  }

  const runId = matchRes.data.runId;
  const { counts, totals, discrepancies } = matchRes.data;

  // 4. Adaptive discrepancy detection calls based on actual findings
  if (counts.duplicateCount > 0) {
    await callTool('detectDuplicateTransactions', { runId });
  }
  if (counts.partialCount > 0) {
    await callTool('detectPartialPayments', { runId });
  }
  if (counts.mismatchCount > 0) {
    await callTool('detectAmountMismatches', { runId });
  }

  // 5. Investigate up to 4 highest-priority discrepancies & queue human approval requests
  const priorityOrder = [
    'DUPLICATE_PAYMENT',
    'UNCERTAIN_MATCH',
    'AMOUNT_MISMATCH',
    'PARTIAL_PAYMENT',
    'UNPAID_ORDER',
    'UNMATCHED_PAYMENT',
  ];
  const sortedDiscrepancies = [...discrepancies].sort(
    (a, b) => priorityOrder.indexOf(a.category) - priorityOrder.indexOf(b.category)
  );

  let approvalCount = 0;
  for (const d of sortedDiscrepancies.slice(0, 4)) {
    const inv = await callTool('investigateDiscrepancy', { discrepancyId: d.id });
    if (!inv.success) continue;

    if (d.category === 'DUPLICATE_PAYMENT') {
      const apr = await callTool('createApprovalRequest', {
        discrepancyId: d.id,
        actionType: 'FLAG_DUPLICATE_FOR_REFUND',
        title: `Flag duplicate ${d.transactionCode} (₹${d.receivedAmount}) for refund`,
        description: d.detectionReason,
        targetEntityType: 'Discrepancy',
        targetEntityId: d.id,
        payload: { refundAmount: d.receivedAmount, transactionCode: d.transactionCode },
        evidence: inv.data,
      });
      if (apr.success) approvalCount += 1;
    } else if (d.category === 'UNCERTAIN_MATCH') {
      const apr = await callTool('createApprovalRequest', {
        discrepancyId: d.id,
        actionType: 'CONFIRM_UNCERTAIN_MATCH',
        title: `Confirm match ${d.transactionCode} → ${d.orderCode} (₹${d.receivedAmount})`,
        description: d.detectionReason,
        targetEntityType: 'Discrepancy',
        targetEntityId: d.id,
        payload: { orderCode: d.orderCode, transactionCode: d.transactionCode },
        evidence: inv.data,
      });
      if (apr.success) approvalCount += 1;
    } else if (d.category === 'AMOUNT_MISMATCH') {
      const apr = await callTool('createApprovalRequest', {
        discrepancyId: d.id,
        actionType: 'MARK_DISCREPANCY_RESOLVED',
        title: `Resolve amount mismatch on ${d.orderCode} (diff ₹${d.differenceAmount})`,
        description: d.detectionReason,
        targetEntityType: 'Discrepancy',
        targetEntityId: d.id,
        payload: { expected: d.expectedAmount, received: d.receivedAmount },
        evidence: inv.data,
      });
      if (apr.success) approvalCount += 1;
    } else if (d.category === 'PARTIAL_PAYMENT') {
      const apr = await callTool('createApprovalRequest', {
        discrepancyId: d.id,
        actionType: 'UPDATE_ORDER_PAYMENT_STATUS',
        title: `Record partial payment status on ${d.orderCode} (₹${d.differenceAmount} due)`,
        description: d.detectionReason,
        targetEntityType: 'Discrepancy',
        targetEntityId: d.id,
        payload: { newPaymentStatus: 'PARTIAL', remainingBalance: d.differenceAmount },
        evidence: inv.data,
      });
      if (apr.success) approvalCount += 1;
    }
  }

  // 6. Generate final report from verified database records
  const reportRes = await callTool('generateReconciliationReport', { runId });

  const finalStatus = approvalCount > 0 ? 'APPROVAL_REQUIRED' : 'COMPLETED';
  const finalSummary = [
    `[Deterministic Demo Mode] Completed reconciliation for instruction: "${instruction}".`,
    `Analyzed ${counts.totalOrders} orders (₹${totals.totalExpectedAmount}) and ${counts.totalTransactions} transactions (₹${totals.totalReceivedAmount}).`,
    `Matched ${counts.matchedCount}/${counts.totalOrders} orders completely (${totals.completionPct}% completion, ₹${totals.totalReconciledAmount} reconciled).`,
    `Detected ${discrepancies.length} discrepancies (Duplicates: ${counts.duplicateCount}, Mismatches: ${counts.mismatchCount}, Partials: ${counts.partialCount}, Uncertain: ${counts.uncertainCount}, Unpaid Orders: ${counts.unpaidOrderCount}, Unmatched Payments: ${counts.unmatchedCount}).`,
    approvalCount > 0
      ? `Created ${approvalCount} human approval request(s) for sensitive actions — awaiting authorized Owner/Admin review.`
      : 'No pending approval actions required.',
    reportRes.success ? `Generated Report ID: ${reportRes.data.reportId}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    runId,
    finalStatus,
    finalSummary,
    toolCallCount: stepCounter.val,
  };
}

/**
 * Live LLM iterative tool-calling loop (Gemini / OpenAI / Anthropic).
 */
async function runLiveLLMAgent({ taskId, businessId, userId, instruction, config }) {
  const context = { businessId, userId, taskId, runId: null };
  const stepCounter = {
    val: 0,
    next() {
      this.val += 1;
      return this.val;
    },
  };

  const startedMs = Date.now();
  const messages = [
    {
      role: 'user',
      content: `Business ID: ${businessId}\nTask: ${instruction}\nExecute the reconciliation workflow step-by-step using the tools, then provide a concise verified summary.`,
    },
  ];

  const recentCallSignatures = new Set();
  let finalText = '';

  for (let turn = 0; turn < MAX_TOOL_CALLS; turn += 1) {
    if (Date.now() - startedMs > MAX_EXECUTION_MS) {
      throw new Error(`Execution timeout exceeded (${MAX_EXECUTION_MS}ms)`);
    }

    const response = await invokeLLMWithTools(config, messages);

    if (!response.toolCalls || response.toolCalls.length === 0) {
      finalText = response.text || 'Reconciliation workflow completed.';
      break;
    }

    messages.push({
      role: 'assistant',
      content: response.text,
      toolCalls: response.toolCalls,
    });

    for (const tc of response.toolCalls) {
      if (stepCounter.val >= MAX_TOOL_CALLS) {
        throw new Error(`Maximum tool call limit (${MAX_TOOL_CALLS}) reached`);
      }

      const sig = `${tc.name}:${JSON.stringify(tc.args || {})}`;
      let toolRes;
      if (recentCallSignatures.has(sig)) {
        toolRes = {
          success: false,
          error: `Duplicate tool call prevented for ${tc.name} with identical arguments.`,
        };
      } else {
        recentCallSignatures.add(sig);
        toolRes = await loggedToolCall({
          taskId,
          businessId,
          stepCounter,
          toolName: tc.name,
          args: tc.args,
          context,
        });
      }

      messages.push({
        role: 'tool',
        toolCallId: tc.id,
        toolName: tc.name,
        result: toolRes,
      });
    }
  }

  const pendingApprovals = await prisma.approvalRequest.count({
    where: { taskId, status: 'PENDING' },
  });

  return {
    runId: context.runId,
    finalStatus: pendingApprovals > 0 ? 'APPROVAL_REQUIRED' : 'COMPLETED',
    finalSummary: finalText || 'Live LLM agent completed tool execution.',
    toolCallCount: stepCounter.val,
  };
}

/**
 * Entry point to run an autonomous reconciliation task synchronously or in background.
 */
export async function executeAgentTask({ businessId, userId, instruction }) {
  const { sanitized, injectionDetected } = sanitizeUserInstruction(instruction);
  const config = resolveLLMConfig();

  const task = await prisma.agentTask.create({
    data: {
      businessId,
      createdById: userId,
      instruction: sanitized,
      executionMode: config.mode,
      provider: config.provider,
      model: config.model,
      status: 'RUNNING',
      maxToolCalls: MAX_TOOL_CALLS,
      startedAt: new Date(),
    },
  });

  if (injectionDetected) {
    await recordAuditLog({
      businessId,
      userId,
      actorType: 'SYSTEM',
      action: 'PROMPT_INJECTION_SANITIZED',
      entityType: 'AgentTask',
      entityId: task.id,
      details: { sanitizedInstruction: sanitized },
    });
  }

  const startedAt = Date.now();
  try {
    let outcome;
    if (config.mode === 'LIVE_LLM') {
      try {
        outcome = await runLiveLLMAgent({
          taskId: task.id,
          businessId,
          userId,
          instruction: sanitized,
          config,
        });
      } catch (llmErr) {
        // Record the LLM API failure explicitly, never silently pretend live LLM worked
        throw new Error(`Live LLM execution failed (${config.provider}): ${llmErr.message}`);
      }
    } else {
      outcome = await runDeterministicDemoAgent({
        taskId: task.id,
        businessId,
        userId,
        instruction: sanitized,
      });
    }

    const durationMs = Date.now() - startedAt;
    const updated = await prisma.agentTask.update({
      where: { id: task.id },
      data: {
        runId: outcome.runId || null,
        status: outcome.finalStatus,
        finalSummary: outcome.finalSummary,
        toolCallCount: outcome.toolCallCount,
        durationMs,
        completedAt: new Date(),
      },
      include: {
        toolLogs: { orderBy: { stepIndex: 'asc' } },
        run: true,
        approvalRequests: true,
      },
    });

    await recordAuditLog({
      businessId,
      userId,
      actorType: 'AGENT',
      action: 'AGENT_TASK_FINISHED',
      entityType: 'AgentTask',
      entityId: task.id,
      details: {
        mode: config.mode,
        status: outcome.finalStatus,
        toolCallCount: outcome.toolCallCount,
        durationMs,
      },
    });

    return updated;
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const failed = await prisma.agentTask.update({
      where: { id: task.id },
      data: {
        status: 'FAILED',
        errorMessage: err.message,
        durationMs,
        completedAt: new Date(),
      },
      include: {
        toolLogs: { orderBy: { stepIndex: 'asc' } },
      },
    });
    return failed;
  }
}
