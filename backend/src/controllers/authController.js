import bcrypt from 'bcryptjs';
import prisma from '../database/prisma.js';
import { signToken } from '../middleware/auth.js';
import { resolveLLMConfig } from '../agents/llmAdapter.js';
import { loginSchema, onboardingSchema, registerSchema } from '../validators/schemas.js';
import { recordAuditLog } from '../utils/audit.js';

export async function register(req, res, next) {
  try {
    const data = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name,
          email: data.email.toLowerCase(),
          passwordHash,
        },
      });

      let business = null;
      if (data.businessName) {
        business = await tx.business.create({
          data: {
            name: data.businessName,
            businessType: data.businessType || 'Retail',
            isOnboarded: true,
            settings: {
              amountTolerance: 1.0,
              dateWindowDays: 3,
              duplicateWindowMinutes: 15,
              highConfidenceThreshold: 85,
              mediumConfidenceThreshold: 60,
            },
          },
        });

        await tx.businessMember.create({
          data: {
            businessId: business.id,
            userId: user.id,
            role: data.role || 'OWNER',
          },
        });

        await recordAuditLog({
          businessId: business.id,
          userId: user.id,
          actorType: 'USER',
          action: 'USER_REGISTERED_WITH_BUSINESS',
          entityType: 'User',
          entityId: user.id,
          tx,
        });
      }

      return { user, business };
    });

    const token = signToken({
      userId: created.user.id,
      businessId: created.business?.id || null,
    });

    return res.status(201).json({
      token,
      user: {
        id: created.user.id,
        name: created.user.name,
        email: created.user.email,
        memberships: created.business
          ? [
              {
                businessId: created.business.id,
                businessName: created.business.name,
                role: data.role || 'OWNER',
                isOnboarded: created.business.isOnboarded,
              },
            ]
          : [],
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const data = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
      include: {
        memberships: {
          include: { business: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const defaultMembership = user.memberships[0] || null;
    const token = signToken({
      userId: user.id,
      businessId: defaultMembership?.businessId || null,
    });

    if (defaultMembership) {
      await recordAuditLog({
        businessId: defaultMembership.businessId,
        userId: user.id,
        actorType: 'USER',
        action: 'USER_LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress: req.ip,
      });
    }

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        memberships: user.memberships.map((m) => ({
          businessId: m.businessId,
          businessName: m.business.name,
          role: m.role,
          isOnboarded: m.business.isOnboarded,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function me(req, res) {
  const llm = resolveLLMConfig();
  return res.json({
    user: req.user,
    activeBusiness: req.business
      ? {
          id: req.business.id,
          name: req.business.name,
          businessType: req.business.businessType,
          gstin: req.business.gstin,
          currency: req.business.currency,
          timezone: req.business.timezone,
          isOnboarded: req.business.isOnboarded,
          settings: req.business.settings,
          role: req.memberRole,
        }
      : null,
    agentRuntime: {
      mode: llm.mode,
      provider: llm.provider,
      model: llm.model,
    },
  });
}

export async function onboardBusiness(req, res, next) {
  try {
    const data = onboardingSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      let business;
      if (req.businessId) {
        business = await tx.business.update({
          where: { id: req.businessId },
          data: {
            name: data.name,
            businessType: data.businessType,
            gstin: data.gstin || null,
            currency: data.currency,
            timezone: data.timezone,
            isOnboarded: true,
            settings: {
              amountTolerance: data.settings?.amountTolerance ?? 1.0,
              dateWindowDays: data.settings?.dateWindowDays ?? 3,
              duplicateWindowMinutes: data.settings?.duplicateWindowMinutes ?? 15,
              highConfidenceThreshold: 85,
              mediumConfidenceThreshold: 60,
            },
          },
        });
      } else {
        business = await tx.business.create({
          data: {
            name: data.name,
            businessType: data.businessType,
            gstin: data.gstin || null,
            currency: data.currency,
            timezone: data.timezone,
            isOnboarded: true,
            settings: {
              amountTolerance: data.settings?.amountTolerance ?? 1.0,
              dateWindowDays: data.settings?.dateWindowDays ?? 3,
              duplicateWindowMinutes: data.settings?.duplicateWindowMinutes ?? 15,
              highConfidenceThreshold: 85,
              mediumConfidenceThreshold: 60,
            },
          },
        });
        await tx.businessMember.create({
          data: {
            businessId: business.id,
            userId: req.user.id,
            role: 'OWNER',
          },
        });
      }

      await recordAuditLog({
        businessId: business.id,
        userId: req.user.id,
        actorType: 'USER',
        action: 'BUSINESS_ONBOARDED',
        entityType: 'Business',
        entityId: business.id,
        tx,
      });

      return business;
    });

    const token = signToken({ userId: req.user.id, businessId: result.id });
    return res.json({ business: result, token });
  } catch (err) {
    return next(err);
  }
}
