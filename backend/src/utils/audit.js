import prisma from '../database/prisma.js';

export async function recordAuditLog({
  businessId,
  userId = null,
  actorType = 'USER',
  action,
  entityType,
  entityId = null,
  details = null,
  ipAddress = null,
  tx = prisma,
}) {
  if (!businessId) return null;
  return tx.auditLog.create({
    data: {
      businessId,
      userId,
      actorType,
      action,
      entityType,
      entityId,
      details: details || undefined,
      ipAddress,
    },
  });
}
