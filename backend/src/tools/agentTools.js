import { z } from 'zod';
import prisma from '../database/prisma.js';
import {
  normalizeBusinessTransactions,
  runReconciliationInDb,
} from '../reconciliation/engine.js';
import {
  addMoney,
  subMoney,
  toDecimal,
  toMoneyNumber,
  toMoneyString,
} from '../utils/money.js';
import { recordAuditLog } from '../utils/audit.js';

export const TOOL_DEFINITIONS = [
  {
    name: 'getOrders',
    description:
      'Retrieve business orders for the current tenant. Supports optional date range and payment status filtering.',
    parameters: {
      type: 'object',
      properties: {
        startDate: { type: 'string', description: 'Optional ISO start date filter' },
        endDate: { type: 'string', description: 'Optional ISO end date filter' },
        status: {
          type: 'string',
          enum: ['PAID', 'UNPAID', 'PARTIAL', 'PENDING', 'DISPUTED', 'OVERPAID'],
          description: 'Optional order payment status filter',
        },
        limit: { type: 'number', description: 'Maximum rows to return (default 100)' },
      },
    },
    schema: z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      status: z.enum(['PAID', 'UNPAID', 'PARTIAL', 'PENDING', 'DISPUTED', 'OVERPAID']).optional(),
      limit: z.number().int().min(1).max(500).optional().default(100),
    }),
  },
  {
    name: 'getTransactions',
    description:
      'Retrieve payment transaction records for the current tenant. Supports optional date and amount filtering.',
    parameters: {
      type: 'object',
      properties: {
        startDate: { type: 'string', description: 'Optional ISO start date filter' },
        endDate: { type: 'string', description: 'Optional ISO end date filter' },
        minAmount: { type: 'number', description: 'Minimum transaction amount filter' },
        maxAmount: { type: 'number', description: 'Maximum transaction amount filter' },
        status: { type: 'string', description: 'Optional payment status filter' },
        limit: { type: 'number', description: 'Maximum rows to return (default 100)' },
      },
    },
    schema: z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      minAmount: z.number().min(0).optional(),
      maxAmount: z.number().min(0).optional(),
      status: z.string().optional(),
      limit: z.number().int().min(1).max(500).optional().default(100),
    }),
  },
  {
    name: 'normalizeTransactionData',
    description:
      'Normalize payment transaction dates, references, payer identifiers, payment methods, and statuses without modifying raw amounts.',
    parameters: {
      type: 'object',
      properties: {
        confirm: { type: 'boolean', description: 'Set true to persist normalized fields' },
      },
    },
    schema: z.object({
      confirm: z.boolean().optional().default(true),
    }),
  },
  {
    name: 'matchTransactions',
    description:
      'Run the 4-level deterministic financial matching engine across business orders and transactions, creating a ReconciliationRun with matches and discrepancies.',
    parameters: {
      type: 'object',
      properties: {
        amountTolerance: { type: 'number', description: 'Allowed rounding tolerance in INR (default 1.0)' },
        dateWindowDays: { type: 'number', description: 'Allowed date window in days (default 3)' },
        duplicateWindowMinutes: {
          type: 'number',
          description: 'Time window in minutes to classify duplicate payments (default 15)',
        },
      },
    },
    schema: z.object({
      amountTolerance: z.number().min(0).max(100).optional(),
      dateWindowDays: z.number().int().min(0).max(30).optional(),
      duplicateWindowMinutes: z.number().int().min(1).max(1440).optional(),
    }),
  },
  {
    name: 'detectDuplicateTransactions',
    description:
      'Analyze transactions or a reconciliation run to identify confirmed duplicate payment records and suspicious near-duplicates.',
    parameters: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'Optional ReconciliationRun ID' },
      },
    },
    schema: z.object({
      runId: z.string().uuid().optional(),
    }),
  },
  {
    name: 'detectPartialPayments',
    description:
      'Identify orders with partial payments or multiple installments, calculating total paid and remaining balance.',
    parameters: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'Optional ReconciliationRun ID' },
      },
    },
    schema: z.object({
      runId: z.string().uuid().optional(),
    }),
  },
  {
    name: 'detectAmountMismatches',
    description:
      'Identify orders where received payment amount differs from expected order amount.',
    parameters: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'Optional ReconciliationRun ID' },
      },
    },
    schema: z.object({
      runId: z.string().uuid().optional(),
    }),
  },
  {
    name: 'investigateDiscrepancy',
    description:
      'Retrieve related order, transaction, nearby-amount, and customer history records to explain why a specific discrepancy occurred.',
    parameters: {
      type: 'object',
      properties: {
        discrepancyId: { type: 'string', description: 'UUID of the discrepancy to investigate' },
      },
      required: ['discrepancyId'],
    },
    schema: z.object({
      discrepancyId: z.string().uuid(),
    }),
  },
  {
    name: 'generateReconciliationReport',
    description:
      'Compile and persist an official reconciliation report calculated directly from actual database run records.',
    parameters: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'ReconciliationRun UUID' },
        title: { type: 'string', description: 'Optional report title' },
      },
      required: ['runId'],
    },
    schema: z.object({
      runId: z.string().uuid(),
      title: z.string().max(160).optional(),
    }),
  },
  {
    name: 'createApprovalRequest',
    description:
      'Create a human approval request for a sensitive financial action such as resolving a discrepancy, updating order status, confirming an uncertain match, or flagging a duplicate refund.',
    parameters: {
      type: 'object',
      properties: {
        discrepancyId: { type: 'string', description: 'Related discrepancy UUID' },
        actionType: {
          type: 'string',
          enum: [
            'MARK_DISCREPANCY_RESOLVED',
            'UPDATE_ORDER_PAYMENT_STATUS',
            'FLAG_DUPLICATE_FOR_REFUND',
            'CONFIRM_UNCERTAIN_MATCH',
            'RECONCILIATION_ADJUSTMENT',
          ],
        },
        title: { type: 'string', description: 'Short action title' },
        description: { type: 'string', description: 'Clear justification and impact summary' },
        targetEntityType: { type: 'string', description: 'Discrepancy | Order | ReconciliationMatch' },
        targetEntityId: { type: 'string', description: 'Target record UUID' },
        payloadJson: { type: 'string', description: 'Optional JSON string of structured change parameters' },
        evidenceJson: { type: 'string', description: 'Optional JSON string of supporting evidence' },
      },
      required: ['actionType', 'title', 'description', 'targetEntityType', 'targetEntityId'],
    },
    schema: z.object({
      discrepancyId: z.string().uuid().optional(),
      actionType: z.enum([
        'MARK_DISCREPANCY_RESOLVED',
        'UPDATE_ORDER_PAYMENT_STATUS',
        'FLAG_DUPLICATE_FOR_REFUND',
        'CONFIRM_UNCERTAIN_MATCH',
        'RECONCILIATION_ADJUSTMENT',
      ]),
      title: z.string().min(3).max(160),
      description: z.string().min(5).max(1000),
      targetEntityType: z.string().min(2).max(60),
      targetEntityId: z.string().uuid(),
      payload: z.record(z.any()).optional(),
      evidence: z.record(z.any()).optional(),
      payloadJson: z.string().optional(),
      evidenceJson: z.string().optional(),
    }).transform((val) => {
      let payload = val.payload || {};
      if (!val.payload && val.payloadJson) {
        try { payload = JSON.parse(val.payloadJson); } catch { payload = { raw: val.payloadJson }; }
      }
      let evidence = val.evidence || {};
      if (!val.evidence && val.evidenceJson) {
        try { evidence = JSON.parse(val.evidenceJson); } catch { evidence = { raw: val.evidenceJson }; }
      }
      return { ...val, payload, evidence };
    }),
  },
  {
    name: 'executeApprovedAction',
    description:
      'Execute a sensitive financial action ONLY if an authorized human has already approved the ApprovalRequest in the database.',
    parameters: {
      type: 'object',
      properties: {
        approvalRequestId: { type: 'string', description: 'ApprovalRequest UUID' },
      },
      required: ['approvalRequestId'],
    },
    schema: z.object({
      approvalRequestId: z.string().uuid(),
    }),
  },
  {
    name: 'verifyActionResult',
    description:
      'Read back the live database records after an approved action executes to verify the final state and record verification evidence.',
    parameters: {
      type: 'object',
      properties: {
        approvalRequestId: { type: 'string', description: 'ApprovalRequest UUID to verify' },
      },
      required: ['approvalRequestId'],
    },
    schema: z.object({
      approvalRequestId: z.string().uuid(),
    }),
  },
];

export function getToolSchemaForLLM() {
  return TOOL_DEFINITIONS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}

async function resolveLatestRunId(businessId, providedRunId) {
  if (providedRunId) return providedRunId;
  const latest = await prisma.reconciliationRun.findFirst({
    where: { businessId },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  return latest?.id || null;
}

export async function executeAgentTool(toolName, rawArgs, context) {
  const { businessId, userId, taskId, runId: contextRunId } = context;
  const toolDef = TOOL_DEFINITIONS.find((t) => t.name === toolName);
  if (!toolDef) {
    return {
      success: false,
      error: `Unknown tool: ${toolName}`,
    };
  }

  const parsed = toolDef.schema.safeParse(rawArgs || {});
  if (!parsed.success) {
    return {
      success: false,
      error: 'Invalid tool input arguments',
      validationErrors: parsed.error.flatten(),
    };
  }
  const args = parsed.data;

  try {
    switch (toolName) {
      case 'getOrders': {
        const where = { businessId };
        if (args.status) where.paymentStatus = args.status;
        if (args.startDate || args.endDate) {
          where.orderDate = {};
          if (args.startDate) where.orderDate.gte = new Date(args.startDate);
          if (args.endDate) where.orderDate.lte = new Date(args.endDate);
        }
        const orders = await prisma.order.findMany({
          where,
          orderBy: { orderCode: 'asc' },
          take: args.limit,
        });
        let totalExpected = toDecimal(0);
        for (const o of orders) totalExpected = addMoney(totalExpected, o.expectedAmount);

        return {
          success: true,
          data: {
            count: orders.length,
            totalExpectedAmount: toMoneyNumber(totalExpected),
            orders: orders.map((o) => ({
              id: o.id,
              orderCode: o.orderCode,
              orderDate: o.orderDate,
              customerName: o.customerName,
              customerReference: o.customerReference,
              expectedAmount: toMoneyNumber(o.expectedAmount),
              paymentStatus: o.paymentStatus,
              paymentMethod: o.paymentMethod,
              isSimulated: o.isSimulated,
            })),
          },
        };
      }

      case 'getTransactions': {
        const where = { businessId };
        if (args.status) where.paymentStatus = args.status.toUpperCase();
        if (args.startDate || args.endDate) {
          where.transactionDate = {};
          if (args.startDate) where.transactionDate.gte = new Date(args.startDate);
          if (args.endDate) where.transactionDate.lte = new Date(args.endDate);
        }
        if (args.minAmount !== undefined || args.maxAmount !== undefined) {
          where.amount = {};
          if (args.minAmount !== undefined) where.amount.gte = toMoneyString(args.minAmount);
          if (args.maxAmount !== undefined) where.amount.lte = toMoneyString(args.maxAmount);
        }

        const transactions = await prisma.paymentTransaction.findMany({
          where,
          orderBy: { transactionDate: 'asc' },
          take: args.limit,
        });
        let totalAmount = toDecimal(0);
        for (const t of transactions) totalAmount = addMoney(totalAmount, t.amount);

        return {
          success: true,
          data: {
            count: transactions.length,
            totalAmount: toMoneyNumber(totalAmount),
            transactions: transactions.map((t) => ({
              id: t.id,
              transactionCode: t.transactionCode,
              transactionDate: t.transactionDate,
              referenceId: t.referenceId,
              amount: toMoneyNumber(t.amount),
              transactionType: t.transactionType,
              paymentStatus: t.paymentStatus,
              payerReference: t.payerReference,
              paymentMethod: t.paymentMethod,
              isNormalized: t.isNormalized,
              isSimulated: t.isSimulated,
            })),
          },
        };
      }

      case 'normalizeTransactionData': {
        const res = await normalizeBusinessTransactions(businessId);
        return {
          success: true,
          data: res,
        };
      }

      case 'matchTransactions': {
        const settingsOverride = {};
        if (args.amountTolerance !== undefined) settingsOverride.amountTolerance = args.amountTolerance;
        if (args.dateWindowDays !== undefined) settingsOverride.dateWindowDays = args.dateWindowDays;
        if (args.duplicateWindowMinutes !== undefined) {
          settingsOverride.duplicateWindowMinutes = args.duplicateWindowMinutes;
        }

        const run = await runReconciliationInDb({
          businessId,
          triggeredById: userId,
          settingsOverride,
        });

        context.runId = run.id;
        if (taskId) {
          await prisma.agentTask.update({
            where: { id: taskId },
            data: { runId: run.id },
          });
        }

        return {
          success: true,
          data: {
            runId: run.id,
            status: run.status,
            counts: {
              totalOrders: run.totalOrders,
              totalTransactions: run.totalTransactions,
              matchedCount: run.matchedCount,
              unmatchedCount: run.unmatchedCount,
              unpaidOrderCount: run.unpaidOrderCount,
              duplicateCount: run.duplicateCount,
              mismatchCount: run.mismatchCount,
              partialCount: run.partialCount,
              uncertainCount: run.uncertainCount,
            },
            totals: {
              totalExpectedAmount: toMoneyNumber(run.totalExpectedAmount),
              totalReceivedAmount: toMoneyNumber(run.totalReceivedAmount),
              totalReconciledAmount: toMoneyNumber(run.totalReconciledAmount),
              totalDiscrepancyAmount: toMoneyNumber(run.totalDiscrepancyAmount),
              completionPct: Number(run.completionPct),
            },
            discrepancies: run.discrepancies.map((d) => ({
              id: d.id,
              category: d.category,
              orderCode: d.order?.orderCode || null,
              transactionCode: d.transaction?.transactionCode || null,
              expectedAmount: toMoneyNumber(d.expectedAmount),
              receivedAmount: toMoneyNumber(d.receivedAmount),
              differenceAmount: toMoneyNumber(d.differenceAmount),
              detectionReason: d.detectionReason,
            })),
          },
        };
      }

      case 'detectDuplicateTransactions': {
        const runId = await resolveLatestRunId(businessId, args.runId || contextRunId);
        if (!runId) {
          return { success: false, error: 'No reconciliation run found. Call matchTransactions first.' };
        }
        const duplicates = await prisma.discrepancy.findMany({
          where: { businessId, runId, category: 'DUPLICATE_PAYMENT' },
          include: { order: true, transaction: true },
        });
        return {
          success: true,
          data: {
            runId,
            duplicateCount: duplicates.length,
            duplicates: duplicates.map((d) => ({
              discrepancyId: d.id,
              orderCode: d.order?.orderCode || null,
              transactionCode: d.transaction?.transactionCode || null,
              amount: toMoneyNumber(d.receivedAmount),
              reason: d.detectionReason,
              evidence: d.supportingEvidence,
            })),
          },
        };
      }

      case 'detectPartialPayments': {
        const runId = await resolveLatestRunId(businessId, args.runId || contextRunId);
        if (!runId) {
          return { success: false, error: 'No reconciliation run found. Call matchTransactions first.' };
        }
        const partials = await prisma.discrepancy.findMany({
          where: { businessId, runId, category: 'PARTIAL_PAYMENT' },
          include: { order: true, transaction: true },
        });
        return {
          success: true,
          data: {
            runId,
            partialOrderCount: partials.length,
            partialPayments: partials.map((d) => ({
              discrepancyId: d.id,
              orderCode: d.order?.orderCode || null,
              expectedAmount: toMoneyNumber(d.expectedAmount),
              paidAmount: toMoneyNumber(d.receivedAmount),
              remainingBalance: toMoneyNumber(d.differenceAmount),
              reason: d.detectionReason,
              evidence: d.supportingEvidence,
            })),
          },
        };
      }

      case 'detectAmountMismatches': {
        const runId = await resolveLatestRunId(businessId, args.runId || contextRunId);
        if (!runId) {
          return { success: false, error: 'No reconciliation run found. Call matchTransactions first.' };
        }
        const mismatches = await prisma.discrepancy.findMany({
          where: { businessId, runId, category: 'AMOUNT_MISMATCH' },
          include: { order: true, transaction: true },
        });
        return {
          success: true,
          data: {
            runId,
            mismatchCount: mismatches.length,
            mismatches: mismatches.map((d) => ({
              discrepancyId: d.id,
              orderCode: d.order?.orderCode || null,
              transactionCode: d.transaction?.transactionCode || null,
              expectedAmount: toMoneyNumber(d.expectedAmount),
              receivedAmount: toMoneyNumber(d.receivedAmount),
              differenceAmount: toMoneyNumber(d.differenceAmount),
              reason: d.detectionReason,
              evidence: d.supportingEvidence,
            })),
          },
        };
      }

      case 'investigateDiscrepancy': {
        const discrepancy = await prisma.discrepancy.findFirst({
          where: { id: args.discrepancyId, businessId },
          include: {
            order: true,
            transaction: true,
          },
        });
        if (!discrepancy) {
          return { success: false, error: 'Discrepancy not found for this business.' };
        }

        // Gather related evidence: nearby transactions by amount or date, and customer orders
        const relatedTransactions = discrepancy.order
          ? await prisma.paymentTransaction.findMany({
              where: {
                businessId,
                OR: [
                  { referenceId: discrepancy.order.orderCode },
                  ...(discrepancy.order.customerReference
                    ? [{ payerReference: { contains: discrepancy.order.customerReference, mode: 'insensitive' } }]
                    : []),
                  { amount: discrepancy.order.expectedAmount },
                ],
              },
              take: 10,
            })
          : await prisma.paymentTransaction.findMany({
              where: {
                businessId,
                amount: discrepancy.receivedAmount,
              },
              take: 10,
            });

        const relatedOrders = discrepancy.transaction
          ? await prisma.order.findMany({
              where: {
                businessId,
                OR: [
                  ...(discrepancy.transaction.referenceId
                    ? [{ orderCode: discrepancy.transaction.referenceId }]
                    : []),
                  ...(discrepancy.transaction.payerReference
                    ? [{ customerReference: discrepancy.transaction.payerReference }]
                    : []),
                  { expectedAmount: discrepancy.transaction.amount },
                ],
              },
              take: 10,
            })
          : [];

        const possibleCauses = [];
        if (discrepancy.category === 'DUPLICATE_PAYMENT') {
          possibleCauses.push(
            'Customer tapped Pay twice or UPI webhook retry generated a second settlement within seconds.'
          );
        } else if (discrepancy.category === 'PARTIAL_PAYMENT') {
          possibleCauses.push(
            'Customer split settlement across multiple installments or UPI per-transaction limit applied.'
          );
        } else if (discrepancy.category === 'AMOUNT_MISMATCH') {
          possibleCauses.push(
            'Gateway fee deduction, manual UPI amount entry typo, or promotional discount not synced to order.'
          );
        } else if (discrepancy.category === 'UNCERTAIN_MATCH') {
          possibleCauses.push(
            'Bank/IMPS statement omitted order reference_id; payer reference and exact amount align with customer order.'
          );
        } else if (discrepancy.category === 'UNPAID_ORDER') {
          possibleCauses.push(
            'Cash/UPI payment not yet deposited, customer abandoned checkout, or settlement delayed to next bank cycle.'
          );
        } else if (discrepancy.category === 'UNMATCHED_PAYMENT') {
          possibleCauses.push(
            'Walk-in customer paid without an order ID or bank transfer arrived from an unrecorded invoice.'
          );
        }

        return {
          success: true,
          data: {
            discrepancyId: discrepancy.id,
            category: discrepancy.category,
            order: discrepancy.order
              ? {
                  id: discrepancy.order.id,
                  orderCode: discrepancy.order.orderCode,
                  customerName: discrepancy.order.customerName,
                  customerReference: discrepancy.order.customerReference,
                  expectedAmount: toMoneyNumber(discrepancy.order.expectedAmount),
                  paymentMethod: discrepancy.order.paymentMethod,
                }
              : null,
            transaction: discrepancy.transaction
              ? {
                  id: discrepancy.transaction.id,
                  transactionCode: discrepancy.transaction.transactionCode,
                  referenceId: discrepancy.transaction.referenceId,
                  payerReference: discrepancy.transaction.payerReference,
                  amount: toMoneyNumber(discrepancy.transaction.amount),
                  paymentMethod: discrepancy.transaction.paymentMethod,
                }
              : null,
            relatedOrdersCount: relatedOrders.length,
            relatedOrders: relatedOrders.map((o) => ({
              orderCode: o.orderCode,
              customerName: o.customerName,
              expectedAmount: toMoneyNumber(o.expectedAmount),
            })),
            relatedTransactionsCount: relatedTransactions.length,
            relatedTransactions: relatedTransactions.map((t) => ({
              transactionCode: t.transactionCode,
              referenceId: t.referenceId,
              payerReference: t.payerReference,
              amount: toMoneyNumber(t.amount),
            })),
            possibleCauses,
            recommendation: discrepancy.agentRecommendation,
          },
        };
      }

      case 'generateReconciliationReport': {
        const run = await prisma.reconciliationRun.findFirst({
          where: { id: args.runId, businessId },
          include: {
            business: true,
            matches: { include: { order: true, transaction: true } },
            discrepancies: { include: { order: true, transaction: true } },
          },
        });
        if (!run) {
          return { success: false, error: 'ReconciliationRun not found for this business.' };
        }

        const totalExpected = toMoneyNumber(run.totalExpectedAmount);
        const totalReceived = toMoneyNumber(run.totalReceivedAmount);
        const totalReconciled = toMoneyNumber(run.totalReconciledAmount);
        const outstanding = toMoneyNumber(
          subMoney(run.totalExpectedAmount, run.totalReconciledAmount)
        );

        const summary = {
          reconciliationDate: run.completedAt || run.createdAt,
          businessName: run.business.name,
          totalOrders: run.totalOrders,
          totalPaymentRecords: run.totalTransactions,
          matchedTransactions: run.matchedCount,
          unmatchedTransactions: run.unmatchedCount,
          unpaidOrders: run.unpaidOrderCount,
          duplicateRecords: run.duplicateCount,
          amountMismatches: run.mismatchCount,
          partialPayments: run.partialCount,
          uncertainMatches: run.uncertainCount,
          totalExpectedAmount: totalExpected,
          totalReceivedAmount: totalReceived,
          totalReconciledAmount: totalReconciled,
          outstandingAmount: outstanding,
          totalDiscrepancyAmount: toMoneyNumber(run.totalDiscrepancyAmount),
          completionPct: Number(run.completionPct),
          finalStatus: run.status,
        };

        const reportData = {
          summary,
          discrepancyDetails: run.discrepancies.map((d) => ({
            id: d.id,
            category: d.category,
            orderCode: d.order?.orderCode || '-',
            transactionCode: d.transaction?.transactionCode || '-',
            expectedAmount: toMoneyNumber(d.expectedAmount),
            receivedAmount: toMoneyNumber(d.receivedAmount),
            differenceAmount: toMoneyNumber(d.differenceAmount),
            detectionReason: d.detectionReason,
            recommendedAction: d.agentRecommendation,
            resolutionStatus: d.resolutionStatus,
          })),
          matchedDetails: run.matches.map((m) => ({
            orderCode: m.order?.orderCode,
            transactionCode: m.transaction?.transactionCode,
            matchLevel: m.matchLevel,
            confidence: m.confidence,
            confidenceScore: Number(m.confidenceScore),
            matchedAmount: toMoneyNumber(m.matchedAmount),
            status: m.status,
          })),
        };

        const report = await prisma.generatedReport.create({
          data: {
            businessId,
            runId: run.id,
            createdById: userId,
            title:
              args.title ||
              `Reconciliation Report — ${new Date(run.createdAt).toISOString().slice(0, 10)}`,
            format: 'JSON',
            summary,
            reportData,
          },
        });

        await recordAuditLog({
          businessId,
          userId,
          actorType: 'AGENT',
          action: 'REPORT_GENERATED',
          entityType: 'GeneratedReport',
          entityId: report.id,
          details: { runId: run.id, completionPct: summary.completionPct },
        });

        return {
          success: true,
          data: {
            reportId: report.id,
            title: report.title,
            summary,
          },
        };
      }

      case 'createApprovalRequest': {
        // Prevent duplicate pending approval requests for the same target & action
        const existingPending = await prisma.approvalRequest.findFirst({
          where: {
            businessId,
            targetEntityType: args.targetEntityType,
            targetEntityId: args.targetEntityId,
            actionType: args.actionType,
            status: 'PENDING',
          },
        });

        if (existingPending) {
          return {
            success: true,
            data: {
              approvalRequestId: existingPending.id,
              status: existingPending.status,
              deduplicated: true,
              message: 'Pending approval request already exists for this record.',
            },
          };
        }

        const request = await prisma.$transaction(async (tx) => {
          const created = await tx.approvalRequest.create({
            data: {
              businessId,
              taskId: taskId || null,
              discrepancyId: args.discrepancyId || null,
              requestedByType: 'AGENT',
              requestedByUserId: userId || null,
              actionType: args.actionType,
              title: args.title,
              description: args.description,
              targetEntityType: args.targetEntityType,
              targetEntityId: args.targetEntityId,
              payload: args.payload,
              evidence: args.evidence,
              status: 'PENDING',
            },
          });

          if (args.discrepancyId) {
            await tx.discrepancy.updateMany({
              where: { id: args.discrepancyId, businessId, resolutionStatus: 'OPEN' },
              data: { resolutionStatus: 'PENDING_APPROVAL' },
            });
          }

          await recordAuditLog({
            businessId,
            userId,
            actorType: 'AGENT',
            action: 'APPROVAL_REQUEST_CREATED',
            entityType: 'ApprovalRequest',
            entityId: created.id,
            details: {
              actionType: args.actionType,
              targetEntityType: args.targetEntityType,
              targetEntityId: args.targetEntityId,
            },
            tx,
          });

          return created;
        });

        return {
          success: true,
          data: {
            approvalRequestId: request.id,
            status: request.status,
            actionType: request.actionType,
            title: request.title,
          },
        };
      }

      case 'executeApprovedAction': {
        const req = await prisma.approvalRequest.findFirst({
          where: { id: args.approvalRequestId, businessId },
        });

        if (!req) {
          return { success: false, blocked: true, error: 'Approval request not found for this business.' };
        }

        if (req.status !== 'APPROVED') {
          await recordAuditLog({
            businessId,
            userId,
            actorType: 'AGENT',
            action: 'UNAPPROVED_EXECUTION_BLOCKED',
            entityType: 'ApprovalRequest',
            entityId: req.id,
            details: { currentStatus: req.status, actionType: req.actionType },
          });
          return {
            success: false,
            blocked: true,
            error: `Safety block: ApprovalRequest is in status "${req.status}". Human approval (APPROVED) is mandatory before execution.`,
          };
        }

        if (!req.reviewedById) {
          return {
            success: false,
            blocked: true,
            error: 'Safety block: Missing human reviewer signature on approval request.',
          };
        }

        const reviewerMembership = await prisma.businessMember.findFirst({
          where: { businessId, userId: req.reviewedById },
        });

        if (!reviewerMembership || !['OWNER', 'ADMIN'].includes(reviewerMembership.role)) {
          return {
            success: false,
            blocked: true,
            error: 'Safety block: Reviewer does not hold OWNER or ADMIN authorization.',
          };
        }

        const executionOutcome = await prisma.$transaction(async (tx) => {
          let updatedEntity = null;

          if (req.actionType === 'MARK_DISCREPANCY_RESOLVED') {
            updatedEntity = await tx.discrepancy.update({
              where: { id: req.targetEntityId },
              data: {
                resolutionStatus: 'RESOLVED',
                resolvedById: req.reviewedById,
                resolvedAt: new Date(),
              },
            });
          } else if (req.actionType === 'CONFIRM_UNCERTAIN_MATCH') {
            const disc = await tx.discrepancy.findFirst({
              where: { id: req.discrepancyId || req.targetEntityId, businessId },
            });
            if (disc) {
              await tx.discrepancy.update({
                where: { id: disc.id },
                data: {
                  resolutionStatus: 'RESOLVED',
                  resolvedById: req.reviewedById,
                  resolvedAt: new Date(),
                },
              });
              if (disc.orderId && disc.transactionId) {
                updatedEntity = await tx.reconciliationMatch.updateMany({
                  where: {
                    runId: disc.runId,
                    orderId: disc.orderId,
                    transactionId: disc.transactionId,
                  },
                  data: { status: 'CONFIRMED', confidence: 'HIGH' },
                });
                await tx.order.update({
                  where: { id: disc.orderId },
                  data: { paymentStatus: 'PAID' },
                });
              }
            }
          } else if (req.actionType === 'FLAG_DUPLICATE_FOR_REFUND') {
            updatedEntity = await tx.discrepancy.update({
              where: { id: req.targetEntityId },
              data: {
                resolutionStatus: 'RESOLVED',
                resolvedById: req.reviewedById,
                resolvedAt: new Date(),
                agentRecommendation: `${req.description} [Approved for manual refund queue]`,
              },
            });
          } else if (req.actionType === 'UPDATE_ORDER_PAYMENT_STATUS') {
            const newStatus = req.payload?.newPaymentStatus || 'PAID';
            updatedEntity = await tx.order.update({
              where: { id: req.targetEntityId },
              data: { paymentStatus: newStatus },
            });
            if (req.discrepancyId) {
              await tx.discrepancy.update({
                where: { id: req.discrepancyId },
                data: {
                  resolutionStatus: 'RESOLVED',
                  resolvedById: req.reviewedById,
                  resolvedAt: new Date(),
                },
              });
            }
          } else if (req.actionType === 'RECONCILIATION_ADJUSTMENT') {
            updatedEntity = await tx.discrepancy.update({
              where: { id: req.targetEntityId },
              data: {
                resolutionStatus: 'RESOLVED',
                resolvedById: req.reviewedById,
                resolvedAt: new Date(),
              },
            });
          }

          const updatedApproval = await tx.approvalRequest.update({
            where: { id: req.id },
            data: {
              status: 'EXECUTED',
              executedAt: new Date(),
            },
          });

          await recordAuditLog({
            businessId,
            userId: req.reviewedById,
            actorType: 'AGENT',
            action: 'APPROVED_ACTION_EXECUTED',
            entityType: 'ApprovalRequest',
            entityId: req.id,
            details: {
              actionType: req.actionType,
              targetEntityType: req.targetEntityType,
              targetEntityId: req.targetEntityId,
            },
            tx,
          });

          return { updatedApproval, updatedEntity };
        });

        return {
          success: true,
          data: {
            approvalRequestId: executionOutcome.updatedApproval.id,
            status: executionOutcome.updatedApproval.status,
            executedAt: executionOutcome.updatedApproval.executedAt,
            actionType: req.actionType,
          },
        };
      }

      case 'verifyActionResult': {
        const req = await prisma.approvalRequest.findFirst({
          where: { id: args.approvalRequestId, businessId },
          include: {
            discrepancy: {
              include: { order: true, transaction: true },
            },
          },
        });

        if (!req) {
          return { success: false, error: 'Approval request not found for this business.' };
        }

        if (!['EXECUTED', 'VERIFIED'].includes(req.status)) {
          return {
            success: false,
            error: `Cannot verify action in status "${req.status}". Must be EXECUTED first.`,
          };
        }

        let liveTargetState = null;
        let verified = false;

        if (req.targetEntityType === 'Order') {
          const order = await prisma.order.findFirst({
            where: { id: req.targetEntityId, businessId },
          });
          liveTargetState = order
            ? { orderCode: order.orderCode, paymentStatus: order.paymentStatus }
            : null;
          verified = Boolean(order);
        } else if (req.discrepancy) {
          liveTargetState = {
            discrepancyId: req.discrepancy.id,
            resolutionStatus: req.discrepancy.resolutionStatus,
            resolvedAt: req.discrepancy.resolvedAt,
            orderStatus: req.discrepancy.order?.paymentStatus || null,
          };
          verified = req.discrepancy.resolutionStatus === 'RESOLVED';
        } else {
          const disc = await prisma.discrepancy.findFirst({
            where: { id: req.targetEntityId, businessId },
          });
          liveTargetState = disc
            ? { discrepancyId: disc.id, resolutionStatus: disc.resolutionStatus }
            : null;
          verified = disc?.resolutionStatus === 'RESOLVED';
        }

        const verificationResult = {
          verified,
          verifiedAt: new Date().toISOString(),
          liveTargetState,
        };

        await prisma.$transaction(async (tx) => {
          await tx.approvalRequest.update({
            where: { id: req.id },
            data: {
              status: verified ? 'VERIFIED' : 'FAILED',
              verificationResult,
            },
          });

          await recordAuditLog({
            businessId,
            userId: req.reviewedById,
            actorType: 'AGENT',
            action: verified ? 'ACTION_VERIFIED' : 'ACTION_VERIFICATION_FAILED',
            entityType: 'ApprovalRequest',
            entityId: req.id,
            details: verificationResult,
            tx,
          });
        });

        return {
          success: verified,
          data: {
            approvalRequestId: req.id,
            status: verified ? 'VERIFIED' : 'FAILED',
            verificationResult,
          },
        };
      }

      default:
        return { success: false, error: `Unhandled tool: ${toolName}` };
    }
  } catch (err) {
    return {
      success: false,
      error: err.message || 'Tool execution failed',
    };
  }
}
