import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import app from '../src/app.js';
import prisma from '../src/database/prisma.js';
import { executeAgentTool } from '../src/tools/agentTools.js';
import { importOrdersCsv } from '../src/services/csvImportService.js';

let server;
let baseUrl;
let ownerToken;
let accountantToken;
let pharmaToken;
let ownerBusinessId;
let pharmaBusinessId;

async function apiFetch(path, options = {}, token = null, businessId = null) {
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (businessId) headers['x-business-id'] = businessId;
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
    body:
      options.body && typeof options.body === 'object' && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json };
}

test('Integration suite (Tests 7-12): Tenant isolation, RBAC, Agent Safety, Verification & Deduplication', async (t) => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  });

  const ownerLogin = await apiFetch('/auth/login', {
    method: 'POST',
    body: { email: 'owner@paisaproof.demo', password: 'Demo@1234' },
  });
  assert.equal(ownerLogin.status, 200);
  ownerToken = ownerLogin.data.token;
  ownerBusinessId = ownerLogin.data.user.memberships[0].businessId;

  const accLogin = await apiFetch('/auth/login', {
    method: 'POST',
    body: { email: 'accountant@paisaproof.demo', password: 'Demo@1234' },
  });
  assert.equal(accLogin.status, 200);
  accountantToken = accLogin.data.token;

  const pharmaLogin = await apiFetch('/auth/login', {
    method: 'POST',
    body: { email: 'pharma@paisaproof.demo', password: 'Demo@1234' },
  });
  assert.equal(pharmaLogin.status, 200);
  pharmaToken = pharmaLogin.data.token;
  pharmaBusinessId = pharmaLogin.data.user.memberships[0].businessId;

  await t.test('Test 7: Multiple businesses cannot access each other records', async () => {
    const crossTenant = await apiFetch('/orders', {}, pharmaToken, ownerBusinessId);
    assert.equal(crossTenant.status, 403);

    const ownOrders = await apiFetch('/orders', {}, pharmaToken, pharmaBusinessId);
    assert.equal(ownOrders.status, 200);
    assert.ok(ownOrders.data.orders.every((o) => o.businessId === pharmaBusinessId));
    assert.ok(!ownOrders.data.orders.some((o) => o.orderCode === 'ORD001'));
  });

  await t.test('Test 10: Tool failures are correctly handled with structured errors', async () => {
    const badTool = await executeAgentTool('nonExistentTool', {}, { businessId: ownerBusinessId });
    assert.equal(badTool.success, false);
    assert.match(badTool.error, /Unknown tool/);

    const badValidation = await executeAgentTool(
      'investigateDiscrepancy',
      { discrepancyId: 'not-a-uuid' },
      { businessId: ownerBusinessId }
    );
    assert.equal(badValidation.success, false);
    assert.ok(badValidation.validationErrors);
  });

  let createdApprovalId = null;

  await t.test('Autonomous AI agent executes full workflow and queues human approvals', async () => {
    const taskRes = await apiFetch(
      '/agent/tasks',
      {
        method: 'POST',
        body: {
          instruction: 'Reconcile orders and transactions, investigate anomalies, and request approval.',
        },
      },
      ownerToken,
      ownerBusinessId
    );
    assert.equal(taskRes.status, 201);
    assert.equal(taskRes.data.task.status, 'APPROVAL_REQUIRED');
    assert.ok(taskRes.data.task.toolLogs.length >= 6);
    assert.ok(taskRes.data.task.approvalRequests.length >= 1);
    createdApprovalId = taskRes.data.task.approvalRequests[0].id;
  });

  await t.test('Test 9: Agent cannot execute unapproved actions', async () => {
    const blocked = await executeAgentTool(
      'executeApprovedAction',
      { approvalRequestId: createdApprovalId },
      { businessId: ownerBusinessId, userId: ownerLogin.data.user.id }
    );
    assert.equal(blocked.success, false);
    assert.equal(blocked.blocked, true);
    assert.match(blocked.error, /Human approval/);
  });

  await t.test('Test 8: Unauthorized users (Accountant) cannot approve actions', async () => {
    const forbidden = await apiFetch(
      `/approvals/${createdApprovalId}/approve`,
      { method: 'POST', body: { reviewNote: 'Unauthorized attempt' } },
      accountantToken,
      ownerBusinessId
    );
    assert.equal(forbidden.status, 403);
  });

  await t.test('Test 11: Authorized approval executes and verifies live DB state', async () => {
    const approved = await apiFetch(
      `/approvals/${createdApprovalId}/approve`,
      { method: 'POST', body: { reviewNote: 'Verified by Owner', executeImmediately: true } },
      ownerToken,
      ownerBusinessId
    );
    assert.equal(approved.status, 200);
    assert.equal(approved.data.approval.status, 'VERIFIED');
    assert.equal(approved.data.verification.success, true);
  });

  await t.test('Test 12: Repeated CSV imports do not create unintended duplicates', async () => {
    const duplicateBatch = await importOrdersCsv({
      businessId: ownerBusinessId,
      userId: ownerLogin.data.user.id,
      fileName: 'repeat-orders.csv',
      rawRows: [
        {
          order_id: 'ORD001',
          order_date: '2026-12-01',
          customer_name: 'Aarav Mehta',
          customer_reference: 'CUST-AARAV-01',
          expected_amount: '500.00',
          payment_status: 'PENDING',
          payment_method: 'UPI',
        },
      ],
      isSimulated: true,
    });
    assert.equal(duplicateBatch.importedRows, 0);
    assert.equal(duplicateBatch.skippedRows, 1);
  });
});
