import prisma from '../database/prisma.js';
import { executeAgentTask } from '../agents/orchestrator.js';
import { resolveLLMConfig } from '../agents/llmAdapter.js';
import { startAgentTaskSchema } from '../validators/schemas.js';

export async function getAgentRuntimeStatus(req, res) {
  const cfg = resolveLLMConfig();
  return res.json({
    mode: cfg.mode,
    provider: cfg.provider,
    model: cfg.model,
    reason: cfg.reason || null,
    guardrails: {
      maxToolCalls: Number(process.env.AGENT_MAX_TOOL_CALLS || 20),
      maxExecutionMs: Number(process.env.AGENT_MAX_EXECUTION_MS || 90000),
      maxRetries: Number(process.env.AGENT_MAX_RETRIES || 2),
      humanApprovalRequired: true,
    },
  });
}

export async function createAgentTask(req, res, next) {
  try {
    const { instruction } = startAgentTaskSchema.parse(req.body || {});
    const task = await executeAgentTask({
      businessId: req.businessId,
      userId: req.user.id,
      instruction,
    });
    return res.status(201).json({ task });
  } catch (err) {
    return next(err);
  }
}

export async function listAgentTasks(req, res, next) {
  try {
    const tasks = await prisma.agentTask.findMany({
      where: { businessId: req.businessId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });
    return res.json({ tasks });
  } catch (err) {
    return next(err);
  }
}

export async function getAgentTaskById(req, res, next) {
  try {
    const task = await prisma.agentTask.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        toolLogs: { orderBy: { stepIndex: 'asc' } },
        approvalRequests: { orderBy: { createdAt: 'asc' } },
        run: true,
      },
    });
    if (!task) {
      return res.status(404).json({ error: 'Agent task not found.' });
    }
    return res.json({ task });
  } catch (err) {
    return next(err);
  }
}

export async function getAgentTaskLogs(req, res, next) {
  try {
    const task = await prisma.agentTask.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
      select: { id: true, status: true, executionMode: true, provider: true, model: true },
    });
    if (!task) {
      return res.status(404).json({ error: 'Agent task not found.' });
    }
    const logs = await prisma.agentToolLog.findMany({
      where: { taskId: req.params.id, businessId: req.businessId },
      orderBy: { stepIndex: 'asc' },
    });
    return res.json({ task, logs });
  } catch (err) {
    return next(err);
  }
}
