import jwt from 'jsonwebtoken';
import prisma from '../database/prisma.js';

const JWT_SECRET = process.env.JWT_SECRET || 'paisaproof-dev-fallback-secret-change-in-prod';

export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '12h',
  });
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

/**
 * Authenticate JWT and load the user's active business membership.
 * Enforces tenant isolation strictly from the authenticated membership.
 */
export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        memberships: {
          include: { business: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'User account is inactive or no longer exists.' });
    }

    const requestedBusinessId = req.headers['x-business-id'] || decoded.businessId;
    let activeMembership = null;
    if (requestedBusinessId) {
      activeMembership = user.memberships.find((m) => m.businessId === requestedBusinessId) || null;
      if (!activeMembership && user.memberships.length > 0) {
        return res.status(403).json({
          error: 'Access denied: You do not belong to the requested business tenant.',
        });
      }
    } else {
      activeMembership = user.memberships[0] || null;
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      memberships: user.memberships.map((m) => ({
        businessId: m.businessId,
        businessName: m.business.name,
        role: m.role,
        isOnboarded: m.business.isOnboarded,
      })),
    };

    req.businessId = activeMembership?.businessId || null;
    req.memberRole = activeMembership?.role || null;
    req.business = activeMembership?.business || null;

    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireBusiness(req, res, next) {
  if (!req.businessId) {
    return res.status(400).json({
      error: 'Business profile onboarding required before accessing financial resources.',
    });
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.memberRole || !allowedRoles.includes(req.memberRole)) {
      return res.status(403).json({
        error: `Forbidden: Requires role [${allowedRoles.join(', ')}]. Your role is ${req.memberRole || 'NONE'}.`,
      });
    }
    return next();
  };
}
