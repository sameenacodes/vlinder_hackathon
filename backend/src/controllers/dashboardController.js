import prisma from '../database/prisma.js';
import { addMoney, toDecimal, toMoneyNumber } from '../utils/money.js';

export async function getDashboardOverview(req, res, next) {
  try {
    const businessId = req.businessId;

    const [
      orders,
      transactions,
      latestRun,
      recentRuns,
      recentTasks,
      pendingApprovalsCount,
    ] = await Promise.all([
      prisma.order.findMany({ where: { businessId }, orderBy: { orderDate: 'asc' } }),
      prisma.paymentTransaction.findMany({
        where: { businessId },
        orderBy: { transactionDate: 'asc' },
      }),
      prisma.reconciliationRun.findFirst({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
        include: {
          discrepancies: {
            include: { order: true, transaction: true },
          },
        },
      }),
      prisma.reconciliationRun.findMany({
        where: { businessId },
        orderBy: { createdAt: 'asc' },
        take: 10,
      }),
      prisma.agentTask.findMany({
        where: { businessId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          toolLogs: { orderBy: { stepIndex: 'asc' } },
        },
      }),
      prisma.approvalRequest.count({
        where: { businessId, status: 'PENDING' },
      }),
    ]);

    let totalExpectedAmount = toDecimal(0);
    for (const o of orders) totalExpectedAmount = addMoney(totalExpectedAmount, o.expectedAmount);

    let totalReceivedAmount = toDecimal(0);
    const channelTotals = new Map();
    const dailyMap = new Map();

    for (const o of orders) {
      const dayKey = new Date(o.orderDate).toISOString().slice(0, 10);
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, { date: dayKey, expected: 0, received: 0, orderCount: 0, txnCount: 0 });
      }
      const entry = dailyMap.get(dayKey);
      entry.expected = Number(addMoney(entry.expected, o.expectedAmount).toFixed(2));
      entry.orderCount += 1;
    }

    for (const t of transactions) {
      totalReceivedAmount = addMoney(totalReceivedAmount, t.amount);
      const method = (t.normalizedMethod || t.paymentMethod || 'OTHER').toUpperCase();
      const prev = channelTotals.get(method) || { channel: method, amount: 0, count: 0 };
      prev.amount = Number(addMoney(prev.amount, t.amount).toFixed(2));
      prev.count += 1;
      channelTotals.set(method, prev);

      const dayKey = new Date(t.transactionDate).toISOString().slice(0, 10);
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, { date: dayKey, expected: 0, received: 0, orderCount: 0, txnCount: 0 });
      }
      const entry = dailyMap.get(dayKey);
      entry.received = Number(addMoney(entry.received, t.amount).toFixed(2));
      entry.txnCount += 1;
    }

    const discrepancyCounts = {
      UNMATCHED_PAYMENT: 0,
      UNPAID_ORDER: 0,
      DUPLICATE_PAYMENT: 0,
      AMOUNT_MISMATCH: 0,
      PARTIAL_PAYMENT: 0,
      UNCERTAIN_MATCH: 0,
    };

    if (latestRun?.discrepancies) {
      for (const d of latestRun.discrepancies) {
        if (discrepancyCounts[d.category] !== undefined) {
          discrepancyCounts[d.category] += 1;
        }
      }
    }

    const discrepancyBreakdown = Object.entries(discrepancyCounts).map(([category, count]) => ({
      category,
      label: category.replace(/_/g, ' '),
      count,
    }));

    const dailyTrend = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

    const metrics = {
      totalOrders: orders.length,
      totalTransactions: transactions.length,
      matchedTransactions: latestRun ? latestRun.matchedCount : 0,
      unmatchedTransactions: latestRun ? latestRun.unmatchedCount : 0,
      unpaidOrders: latestRun ? latestRun.unpaidOrderCount : 0,
      duplicateTransactions: latestRun ? latestRun.duplicateCount : 0,
      amountMismatches: latestRun ? latestRun.mismatchCount : 0,
      partialPayments: latestRun ? latestRun.partialCount : 0,
      uncertainMatches: latestRun ? latestRun.uncertainCount : 0,
      totalExpectedAmount: toMoneyNumber(totalExpectedAmount),
      totalReceivedAmount: toMoneyNumber(totalReceivedAmount),
      totalReconciledAmount: latestRun ? toMoneyNumber(latestRun.totalReconciledAmount) : 0,
      totalDiscrepancyAmount: latestRun ? toMoneyNumber(latestRun.totalDiscrepancyAmount) : 0,
      completionPct: latestRun ? Number(latestRun.completionPct) : 0,
      pendingApprovalsCount,
      hasSimulatedData: orders.some((o) => o.isSimulated) || transactions.some((t) => t.isSimulated),
    };

    return res.json({
      metrics,
      latestRun: latestRun
        ? {
            id: latestRun.id,
            status: latestRun.status,
            createdAt: latestRun.createdAt,
            completedAt: latestRun.completedAt,
            completionPct: Number(latestRun.completionPct),
          }
        : null,
      charts: {
        dailyTrend,
        paymentChannels: [...channelTotals.values()],
        discrepancyBreakdown,
        reconciliationHistory: recentRuns.map((r) => ({
          id: r.id,
          date: new Date(r.createdAt).toLocaleDateString('en-IN', {
            month: 'short',
            day: 'numeric',
          }),
          completionPct: Number(r.completionPct),
          matchedCount: r.matchedCount,
          discrepancyAmount: toMoneyNumber(r.totalDiscrepancyAmount),
        })),
      },
      recentAgentActivity: recentTasks.map((t) => ({
        id: t.id,
        instruction: t.instruction,
        status: t.status,
        executionMode: t.executionMode,
        provider: t.provider,
        toolCallCount: t.toolCallCount,
        durationMs: t.durationMs,
        createdAt: t.createdAt,
        finalSummary: t.finalSummary,
      })),
    });
  } catch (err) {
    return next(err);
  }
}
