import prisma from '../database/prisma.js';
import { executeAgentTool } from '../tools/agentTools.js';
import { toMoneyNumber } from '../utils/money.js';

export async function listDiscrepancies(req, res, next) {
  try {
    const {
      category,
      resolutionStatus,
      runId,
      search,
      sortBy = 'createdAt',
      sortDir = 'desc',
      page = '1',
      limit = '50',
    } = req.query;

    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    let targetRunId = runId;
    if (!targetRunId) {
      const latestRun = await prisma.reconciliationRun.findFirst({
        where: { businessId: req.businessId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      targetRunId = latestRun?.id;
    }

    if (!targetRunId) {
      return res.json({
        discrepancies: [],
        pagination: { total: 0, page: 1, limit: take, totalPages: 0 },
      });
    }

    const where = { businessId: req.businessId, runId: targetRunId };
    if (category && category !== 'ALL') where.category = category;
    if (resolutionStatus && resolutionStatus !== 'ALL') where.resolutionStatus = resolutionStatus;
    if (search) {
      where.OR = [
        { detectionReason: { contains: String(search), mode: 'insensitive' } },
        { order: { orderCode: { contains: String(search), mode: 'insensitive' } } },
        { transaction: { transactionCode: { contains: String(search), mode: 'insensitive' } } },
      ];
    }

    const allowedSort = new Set(['createdAt', 'differenceAmount', 'expectedAmount', 'category']);
    const orderField = allowedSort.has(sortBy) ? sortBy : 'createdAt';
    const orderDirection = sortDir === 'asc' ? 'asc' : 'desc';

    const [items, total] = await Promise.all([
      prisma.discrepancy.findMany({
        where,
        include: {
          order: true,
          transaction: true,
          approvalRequests: { orderBy: { createdAt: 'desc' }, take: 3 },
        },
        orderBy: { [orderField]: orderDirection },
        skip,
        take,
      }),
      prisma.discrepancy.count({ where }),
    ]);

    return res.json({
      runId: targetRunId,
      discrepancies: items.map((d) => ({
        ...d,
        expectedAmount: toMoneyNumber(d.expectedAmount),
        receivedAmount: toMoneyNumber(d.receivedAmount),
        differenceAmount: toMoneyNumber(d.differenceAmount),
        order: d.order ? { ...d.order, expectedAmount: toMoneyNumber(d.order.expectedAmount) } : null,
        transaction: d.transaction
          ? { ...d.transaction, amount: toMoneyNumber(d.transaction.amount) }
          : null,
      })),
      pagination: {
        total,
        page: Number(page) || 1,
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getDiscrepancyById(req, res, next) {
  try {
    const item = await prisma.discrepancy.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
      include: {
        order: true,
        transaction: true,
        approvalRequests: {
          include: {
            reviewedBy: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!item) {
      return res.status(404).json({ error: 'Discrepancy not found.' });
    }
    return res.json({
      discrepancy: {
        ...item,
        expectedAmount: toMoneyNumber(item.expectedAmount),
        receivedAmount: toMoneyNumber(item.receivedAmount),
        differenceAmount: toMoneyNumber(item.differenceAmount),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function requestDiscrepancyApproval(req, res, next) {
  try {
    const item = await prisma.discrepancy.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
      include: { order: true, transaction: true },
    });
    if (!item) {
      return res.status(404).json({ error: 'Discrepancy not found.' });
    }

    const actionMap = {
      DUPLICATE_PAYMENT: 'FLAG_DUPLICATE_FOR_REFUND',
      UNCERTAIN_MATCH: 'CONFIRM_UNCERTAIN_MATCH',
      PARTIAL_PAYMENT: 'UPDATE_ORDER_PAYMENT_STATUS',
      AMOUNT_MISMATCH: 'MARK_DISCREPANCY_RESOLVED',
      UNPAID_ORDER: 'MARK_DISCREPANCY_RESOLVED',
      UNMATCHED_PAYMENT: 'MARK_DISCREPANCY_RESOLVED',
    };

    const result = await executeAgentTool(
      'createApprovalRequest',
      {
        discrepancyId: item.id,
        actionType: req.body.actionType || actionMap[item.category] || 'MARK_DISCREPANCY_RESOLVED',
        title:
          req.body.title ||
          `Resolve ${item.category.replace(/_/g, ' ')} (${item.order?.orderCode || item.transaction?.transactionCode || item.id.slice(0, 8)})`,
        description: req.body.description || item.agentRecommendation || item.detectionReason,
        targetEntityType: 'Discrepancy',
        targetEntityId: item.id,
        payload: req.body.payload || {},
        evidence: item.supportingEvidence || {},
      },
      { businessId: req.businessId, userId: req.user.id }
    );

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    return res.status(201).json(result.data);
  } catch (err) {
    return next(err);
  }
}
