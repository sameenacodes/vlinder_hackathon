import prisma from '../database/prisma.js';
import { executeAgentTool } from '../tools/agentTools.js';
import { reviewApprovalSchema } from '../validators/schemas.js';
import { recordAuditLog } from '../utils/audit.js';

export async function listApprovals(req, res, next) {
  try {
    const { status } = req.query;
    const where = { businessId: req.businessId };
    if (status && status !== 'ALL') where.status = status;

    const approvals = await prisma.approvalRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        discrepancy: { include: { order: true, transaction: true } },
        reviewedBy: { select: { id: true, name: true, email: true } },
        task: { select: { id: true, executionMode: true, status: true } },
      },
      take: 100,
    });

    return res.json({ approvals });
  } catch (err) {
    return next(err);
  }
}

export async function approveRequest(req, res, next) {
  try {
    const { reviewNote, executeImmediately } = reviewApprovalSchema.parse(req.body || {});
    const existing = await prisma.approvalRequest.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Approval request not found.' });
    }

    if (existing.status !== 'PENDING') {
      return res.status(400).json({
        error: `Cannot approve request in status "${existing.status}". Only PENDING requests can be approved.`,
      });
    }

    const approved = await prisma.$transaction(async (tx) => {
      const updated = await tx.approvalRequest.update({
        where: { id: existing.id },
        data: {
          status: 'APPROVED',
          reviewedById: req.user.id,
          reviewNote: reviewNote || 'Approved by authorized business reviewer',
          reviewedAt: new Date(),
        },
      });

      await recordAuditLog({
        businessId: req.businessId,
        userId: req.user.id,
        actorType: 'USER',
        action: 'APPROVAL_REQUEST_APPROVED',
        entityType: 'ApprovalRequest',
        entityId: existing.id,
        details: { reviewNote, actionType: existing.actionType },
        ipAddress: req.ip,
        tx,
      });

      return updated;
    });

    let execution = null;
    let verification = null;

    if (executeImmediately) {
      execution = await executeAgentTool(
        'executeApprovedAction',
        { approvalRequestId: approved.id },
        { businessId: req.businessId, userId: req.user.id }
      );
      if (execution.success) {
        verification = await executeAgentTool(
          'verifyActionResult',
          { approvalRequestId: approved.id },
          { businessId: req.businessId, userId: req.user.id }
        );
      }
    }

    const finalRecord = await prisma.approvalRequest.findUnique({
      where: { id: approved.id },
      include: {
        discrepancy: { include: { order: true, transaction: true } },
        reviewedBy: { select: { id: true, name: true, email: true } },
      },
    });

    return res.json({
      approval: finalRecord,
      execution,
      verification,
    });
  } catch (err) {
    return next(err);
  }
}

export async function rejectRequest(req, res, next) {
  try {
    const { reviewNote } = reviewApprovalSchema.parse(req.body || {});
    const existing = await prisma.approvalRequest.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Approval request not found.' });
    }

    if (existing.status !== 'PENDING') {
      return res.status(400).json({
        error: `Cannot reject request in status "${existing.status}".`,
      });
    }

    const rejected = await prisma.$transaction(async (tx) => {
      const updated = await tx.approvalRequest.update({
        where: { id: existing.id },
        data: {
          status: 'REJECTED',
          reviewedById: req.user.id,
          reviewNote: reviewNote || 'Rejected by authorized reviewer',
          reviewedAt: new Date(),
        },
      });

      if (existing.discrepancyId) {
        await tx.discrepancy.updateMany({
          where: { id: existing.discrepancyId, businessId: req.businessId },
          data: { resolutionStatus: 'REJECTED' },
        });
      }

      await recordAuditLog({
        businessId: req.businessId,
        userId: req.user.id,
        actorType: 'USER',
        action: 'APPROVAL_REQUEST_REJECTED',
        entityType: 'ApprovalRequest',
        entityId: existing.id,
        details: { reviewNote, actionType: existing.actionType },
        ipAddress: req.ip,
        tx,
      });

      return updated;
    });

    return res.json({ approval: rejected });
  } catch (err) {
    return next(err);
  }
}

export async function executeApproval(req, res, next) {
  try {
    const execution = await executeAgentTool(
      'executeApprovedAction',
      { approvalRequestId: req.params.id },
      { businessId: req.businessId, userId: req.user.id }
    );

    if (!execution.success) {
      return res.status(403).json({ error: execution.error, blocked: execution.blocked });
    }

    const verification = await executeAgentTool(
      'verifyActionResult',
      { approvalRequestId: req.params.id },
      { businessId: req.businessId, userId: req.user.id }
    );

    return res.json({ execution, verification });
  } catch (err) {
    return next(err);
  }
}
