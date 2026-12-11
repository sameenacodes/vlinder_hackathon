import { Router } from 'express';
import multer from 'multer';
import { authenticate, requireBusiness, requireRole } from '../middleware/auth.js';
import * as authCtrl from '../controllers/authController.js';
import * as dashboardCtrl from '../controllers/dashboardController.js';
import * as ordersCtrl from '../controllers/ordersController.js';
import * as txnsCtrl from '../controllers/transactionsController.js';
import * as reconCtrl from '../controllers/reconciliationController.js';
import * as agentCtrl from '../controllers/agentController.js';
import * as discCtrl from '../controllers/discrepanciesController.js';
import * as approvalCtrl from '../controllers/approvalsController.js';
import * as reportCtrl from '../controllers/reportsController.js';
import * as settingsCtrl from '../controllers/settingsController.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Health
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'paisaproof-api', timestamp: new Date().toISOString() });
});

// Authentication & Onboarding
router.post('/auth/register', authCtrl.register);
router.post('/auth/login', authCtrl.login);
router.get('/auth/me', authenticate, authCtrl.me);
router.post('/auth/onboarding', authenticate, authCtrl.onboardBusiness);

// Dashboard
router.get('/dashboard/overview', authenticate, requireBusiness, dashboardCtrl.getDashboardOverview);

// Orders
router.get('/orders', authenticate, requireBusiness, ordersCtrl.listOrders);
router.post(
  '/orders/import/preview',
  authenticate,
  requireBusiness,
  upload.single('file'),
  ordersCtrl.previewOrdersImport
);
router.post(
  '/orders/import',
  authenticate,
  requireBusiness,
  upload.single('file'),
  ordersCtrl.importOrders
);
router.get('/orders/:id', authenticate, requireBusiness, ordersCtrl.getOrderById);

// Transactions & Import Batches
router.get('/transactions', authenticate, requireBusiness, txnsCtrl.listTransactions);
router.post(
  '/transactions/import/preview',
  authenticate,
  requireBusiness,
  upload.single('file'),
  txnsCtrl.previewTransactionsImport
);
router.post(
  '/transactions/import',
  authenticate,
  requireBusiness,
  upload.single('file'),
  txnsCtrl.importTransactions
);
router.get('/imports/batches', authenticate, requireBusiness, txnsCtrl.listImportBatches);
router.get('/imports/batches/:id/errors', authenticate, requireBusiness, txnsCtrl.downloadImportErrorReport);

// Reconciliation Engine
router.post('/reconciliation/start', authenticate, requireBusiness, reconCtrl.startReconciliation);
router.get('/reconciliation/runs', authenticate, requireBusiness, reconCtrl.listReconciliationRuns);
router.get('/reconciliation/runs/:id', authenticate, requireBusiness, reconCtrl.getReconciliationRunById);

// Autonomous AI Agent
router.get('/agent/status', authenticate, requireBusiness, agentCtrl.getAgentRuntimeStatus);
router.post('/agent/tasks', authenticate, requireBusiness, agentCtrl.createAgentTask);
router.get('/agent/tasks', authenticate, requireBusiness, agentCtrl.listAgentTasks);
router.get('/agent/tasks/:id', authenticate, requireBusiness, agentCtrl.getAgentTaskById);
router.get('/agent/tasks/:id/logs', authenticate, requireBusiness, agentCtrl.getAgentTaskLogs);

// Discrepancies
router.get('/discrepancies', authenticate, requireBusiness, discCtrl.listDiscrepancies);
router.get('/discrepancies/:id', authenticate, requireBusiness, discCtrl.getDiscrepancyById);
router.post(
  '/discrepancies/:id/request-approval',
  authenticate,
  requireBusiness,
  discCtrl.requestDiscrepancyApproval
);

// Human Approvals (OWNER or ADMIN required to approve/reject/execute)
router.get('/approvals', authenticate, requireBusiness, approvalCtrl.listApprovals);
router.post(
  '/approvals/:id/approve',
  authenticate,
  requireBusiness,
  requireRole('OWNER', 'ADMIN'),
  approvalCtrl.approveRequest
);
router.post(
  '/approvals/:id/reject',
  authenticate,
  requireBusiness,
  requireRole('OWNER', 'ADMIN'),
  approvalCtrl.rejectRequest
);
router.post(
  '/approvals/:id/execute',
  authenticate,
  requireBusiness,
  requireRole('OWNER', 'ADMIN'),
  approvalCtrl.executeApproval
);

// Reports
router.get('/reports', authenticate, requireBusiness, reportCtrl.listReports);
router.post('/reports/generate', authenticate, requireBusiness, reportCtrl.generateReport);
router.get('/reports/:id/download', authenticate, requireBusiness, reportCtrl.downloadReport);

// Settings & Audit Logs
router.get('/settings', authenticate, requireBusiness, settingsCtrl.getSettings);
router.put(
  '/settings',
  authenticate,
  requireBusiness,
  requireRole('OWNER', 'ADMIN'),
  settingsCtrl.updateSettings
);
router.get(
  '/settings/audit-logs',
  authenticate,
  requireBusiness,
  requireRole('OWNER', 'ADMIN'),
  settingsCtrl.listAuditLogs
);
router.put(
  '/settings/members/role',
  authenticate,
  requireBusiness,
  requireRole('ADMIN', 'OWNER'),
  settingsCtrl.updateMemberRole
);
router.post(
  '/settings/members',
  authenticate,
  requireBusiness,
  requireRole('ADMIN', 'OWNER'),
  settingsCtrl.addBusinessMember
);
router.post(
  '/settings/load-demo-data',
  authenticate,
  requireBusiness,
  requireRole('OWNER', 'ADMIN'),
  settingsCtrl.loadDemoDataset
);

export default router;
