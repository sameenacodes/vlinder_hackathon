import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import prisma from '../database/prisma.js';
import { updateSettingsSchema } from '../validators/schemas.js';
import { importOrdersCsv, importTransactionsCsv, parseCsvBuffer } from '../services/csvImportService.js';
import { recordAuditLog } from '../utils/audit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function getSettings(req, res, next) {
  try {
    const [business, members] = await Promise.all([
      prisma.business.findUnique({ where: { id: req.businessId } }),
      prisma.businessMember.findMany({
        where: { businessId: req.businessId },
        include: { user: { select: { id: true, name: true, email: true, isActive: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return res.json({
      business,
      members: members.map((m) => ({
        id: m.id,
        role: m.role,
        user: m.user,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateSettings(req, res, next) {
  try {
    const data = updateSettingsSchema.parse(req.body || {});
    const current = await prisma.business.findUnique({ where: { id: req.businessId } });
    const mergedSettings = {
      ...(typeof current.settings === 'object' && current.settings ? current.settings : {}),
      ...(data.settings || {}),
    };

    const updated = await prisma.$transaction(async (tx) => {
      const biz = await tx.business.update({
        where: { id: req.businessId },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.businessType ? { businessType: data.businessType } : {}),
          ...(data.gstin !== undefined ? { gstin: data.gstin } : {}),
          settings: mergedSettings,
        },
      });

      await recordAuditLog({
        businessId: req.businessId,
        userId: req.user.id,
        actorType: 'USER',
        action: 'BUSINESS_SETTINGS_UPDATED',
        entityType: 'Business',
        entityId: req.businessId,
        details: data,
        tx,
      });

      return biz;
    });

    return res.json({ business: updated });
  } catch (err) {
    return next(err);
  }
}

export async function listAuditLogs(req, res, next) {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { businessId: req.businessId },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      take: 100,
    });
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
}

export async function updateMemberRole(req, res, next) {
  try {
    const { userId, role } = req.body;
    if (!userId || !['OWNER', 'ACCOUNTANT', 'ADMIN'].includes(role)) {
      return res.status(400).json({ error: 'Valid userId and role (OWNER, ACCOUNTANT, ADMIN) required.' });
    }

    const member = await prisma.businessMember.findFirst({
      where: { businessId: req.businessId, userId },
    });
    if (!member) {
      return res.status(404).json({ error: 'Business member not found.' });
    }

    const updated = await prisma.businessMember.update({
      where: { id: member.id },
      data: { role },
    });

    await recordAuditLog({
      businessId: req.businessId,
      userId: req.user.id,
      actorType: 'USER',
      action: 'MEMBER_ROLE_UPDATED',
      entityType: 'BusinessMember',
      entityId: member.id,
      details: { targetUserId: userId, role },
    });

    return res.json({ member: updated });
  } catch (err) {
    return next(err);
  }
}

export async function addBusinessMember(req, res, next) {
  try {
    const { name, email, password, role = 'ACCOUNTANT' } = req.body;
    if (!email || !['OWNER', 'ACCOUNTANT', 'ADMIN'].includes(role)) {
      return res.status(400).json({ error: 'Valid email and role (OWNER, ACCOUNTANT, ADMIN) required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    let user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (!user) {
      if (!name || !password || String(password).length < 8) {
        return res.status(400).json({
          error: 'For new users, name and password (min 8 chars) are required.',
        });
      }
      const passwordHash = await bcrypt.hash(password, 10);
      user = await prisma.user.create({
        data: { name: String(name).trim(), email: normalizedEmail, passwordHash },
      });
    }

    const member = await prisma.businessMember.upsert({
      where: {
        businessId_userId: {
          businessId: req.businessId,
          userId: user.id,
        },
      },
      update: { role },
      create: {
        businessId: req.businessId,
        userId: user.id,
        role,
      },
    });

    await recordAuditLog({
      businessId: req.businessId,
      userId: req.user.id,
      actorType: 'USER',
      action: 'MEMBER_ADDED',
      entityType: 'BusinessMember',
      entityId: member.id,
      details: { email: normalizedEmail, role },
    });

    return res.status(201).json({
      member: {
        id: member.id,
        role: member.role,
        user: { id: user.id, name: user.name, email: user.email, isActive: user.isActive },
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function loadDemoDataset(req, res, next) {
  try {
    const sampleDir = path.resolve(__dirname, '../../../sample-data');
    const ordersPath = path.join(sampleDir, 'demo-orders.csv');
    const txnsPath = path.join(sampleDir, 'demo-transactions.csv');

    const ordersBuffer = fs.readFileSync(ordersPath);
    const txnsBuffer = fs.readFileSync(txnsPath);

    const orderRows = parseCsvBuffer(ordersBuffer);
    const txnRows = parseCsvBuffer(txnsBuffer);

    const orderBatch = await importOrdersCsv({
      businessId: req.businessId,
      userId: req.user.id,
      fileName: 'demo-orders.csv (Simulated)',
      rawRows: orderRows,
      isSimulated: true,
    });

    const txnBatch = await importTransactionsCsv({
      businessId: req.businessId,
      userId: req.user.id,
      fileName: 'demo-transactions.csv (Simulated)',
      rawRows: txnRows,
      isSimulated: true,
    });

    return res.status(201).json({
      message: 'Simulated 10-order / 10-transaction demonstration dataset loaded.',
      orderBatch,
      txnBatch,
    });
  } catch (err) {
    return next(err);
  }
}
