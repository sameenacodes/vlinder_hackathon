import prisma from '../database/prisma.js';
import { runReconciliationInDb, normalizeBusinessTransactions } from '../reconciliation/engine.js';
import { startReconciliationSchema } from '../validators/schemas.js';
import { toMoneyNumber } from '../utils/money.js';

function formatRun(run) {
  return {
    ...run,
    totalExpectedAmount: toMoneyNumber(run.totalExpectedAmount),
    totalReceivedAmount: toMoneyNumber(run.totalReceivedAmount),
    totalReconciledAmount: toMoneyNumber(run.totalReconciledAmount),
    totalDiscrepancyAmount: toMoneyNumber(run.totalDiscrepancyAmount),
    completionPct: Number(run.completionPct),
    matches: run.matches?.map((m) => ({
      ...m,
      confidenceScore: Number(m.confidenceScore),
      matchedAmount: toMoneyNumber(m.matchedAmount),
      order: m.order ? { ...m.order, expectedAmount: toMoneyNumber(m.order.expectedAmount) } : null,
      transaction: m.transaction
        ? { ...m.transaction, amount: toMoneyNumber(m.transaction.amount) }
        : null,
    })),
    discrepancies: run.discrepancies?.map((d) => ({
      ...d,
      expectedAmount: toMoneyNumber(d.expectedAmount),
      receivedAmount: toMoneyNumber(d.receivedAmount),
      differenceAmount: toMoneyNumber(d.differenceAmount),
      order: d.order ? { ...d.order, expectedAmount: toMoneyNumber(d.order.expectedAmount) } : null,
      transaction: d.transaction
        ? { ...d.transaction, amount: toMoneyNumber(d.transaction.amount) }
        : null,
    })),
  };
}

export async function startReconciliation(req, res, next) {
  try {
    const settingsOverride = startReconciliationSchema.parse(req.body || {});
    await normalizeBusinessTransactions(req.businessId);
    const run = await runReconciliationInDb({
      businessId: req.businessId,
      triggeredById: req.user.id,
      settingsOverride,
    });
    return res.status(201).json({ run: formatRun(run) });
  } catch (err) {
    return next(err);
  }
}

export async function listReconciliationRuns(req, res, next) {
  try {
    const runs = await prisma.reconciliationRun.findMany({
      where: { businessId: req.businessId },
      orderBy: { createdAt: 'desc' },
      include: {
        triggeredBy: { select: { id: true, name: true, email: true } },
      },
      take: 30,
    });
    return res.json({ runs: runs.map(formatRun) });
  } catch (err) {
    return next(err);
  }
}

export async function getReconciliationRunById(req, res, next) {
  try {
    const run = await prisma.reconciliationRun.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
      include: {
        triggeredBy: { select: { id: true, name: true, email: true } },
        matches: { include: { order: true, transaction: true }, orderBy: { matchLevel: 'asc' } },
        discrepancies: { include: { order: true, transaction: true }, orderBy: { createdAt: 'asc' } },
        agentTasks: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!run) {
      return res.status(404).json({ error: 'Reconciliation run not found.' });
    }
    return res.json({ run: formatRun(run) });
  } catch (err) {
    return next(err);
  }
}
