import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum(['OWNER', 'ACCOUNTANT', 'ADMIN']).optional().default('OWNER'),
  businessName: z.string().min(2).max(140).optional(),
  businessType: z.string().min(2).max(80).optional(),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const onboardingSchema = z.object({
  name: z.string().min(2).max(140),
  businessType: z.string().min(2).max(80),
  gstin: z.string().max(25).optional().nullable(),
  currency: z.string().min(3).max(5).optional().default('INR'),
  timezone: z.string().min(2).max(60).optional().default('Asia/Kolkata'),
  settings: z
    .object({
      amountTolerance: z.number().min(0).max(1000).optional(),
      dateWindowDays: z.number().int().min(0).max(30).optional(),
      duplicateWindowMinutes: z.number().int().min(1).max(1440).optional(),
    })
    .optional(),
});

export const startReconciliationSchema = z.object({
  amountTolerance: z.number().min(0).max(1000).optional(),
  dateWindowDays: z.number().int().min(0).max(30).optional(),
  duplicateWindowMinutes: z.number().int().min(1).max(1440).optional(),
});

export const startAgentTaskSchema = z.object({
  instruction: z.string().min(3).max(1200).optional().default(
    'Reconcile all business orders and payment transactions, identify discrepancies, investigate anomalies, create approval requests for sensitive actions, and generate a final reconciliation report.'
  ),
});

export const reviewApprovalSchema = z.object({
  reviewNote: z.string().max(600).optional(),
  executeImmediately: z.boolean().optional().default(true),
});

export const updateSettingsSchema = z.object({
  name: z.string().min(2).max(140).optional(),
  businessType: z.string().min(2).max(80).optional(),
  gstin: z.string().max(25).optional().nullable(),
  settings: z
    .object({
      amountTolerance: z.number().min(0).max(1000).optional(),
      dateWindowDays: z.number().int().min(0).max(30).optional(),
      duplicateWindowMinutes: z.number().int().min(1).max(1440).optional(),
      highConfidenceThreshold: z.number().min(50).max(100).optional(),
      mediumConfidenceThreshold: z.number().min(20).max(95).optional(),
    })
    .optional(),
});
