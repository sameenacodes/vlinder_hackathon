import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileDataset } from '../src/reconciliation/engine.js';
import { validateOrderRows, validateTransactionRows } from '../src/services/csvImportService.js';

const SAMPLE_ORDERS = [
  { orderCode: 'ORD001', orderDate: '2026-12-01', customerName: 'Aarav Mehta', customerReference: 'CUST-AARAV-01', expectedAmount: '500.00', paymentStatus: 'PENDING', paymentMethod: 'UPI' },
  { orderCode: 'ORD002', orderDate: '2026-12-01', customerName: 'Priya Sharma', customerReference: 'CUST-PRIYA-02', expectedAmount: '1200.00', paymentStatus: 'PENDING', paymentMethod: 'UPI' },
  { orderCode: 'ORD003', orderDate: '2026-12-02', customerName: 'Vikram Nair', customerReference: 'CUST-VIKRAM-03', expectedAmount: '750.00', paymentStatus: 'PENDING', paymentMethod: 'BANK_TRANSFER' },
  { orderCode: 'ORD004', orderDate: '2026-12-02', customerName: 'Sneha Iyer', customerReference: 'CUST-SNEHA-04', expectedAmount: '900.00', paymentStatus: 'PENDING', paymentMethod: 'UPI' },
  { orderCode: 'ORD005', orderDate: '2026-12-03', customerName: 'Rohan Verma', customerReference: 'CUST-ROHAN-05', expectedAmount: '400.00', paymentStatus: 'PENDING', paymentMethod: 'CARD' },
  { orderCode: 'ORD006', orderDate: '2026-12-03', customerName: 'Kavita Joshi', customerReference: 'CUST-KAVITA-06', expectedAmount: '1500.00', paymentStatus: 'PENDING', paymentMethod: 'UPI' },
  { orderCode: 'ORD007', orderDate: '2026-12-04', customerName: 'Arjun Kapoor', customerReference: 'CUST-ARJUN-07', expectedAmount: '600.00', paymentStatus: 'PENDING', paymentMethod: 'UPI' },
  { orderCode: 'ORD008', orderDate: '2026-12-04', customerName: 'Neha Gupta', customerReference: 'CUST-NEHA-08', expectedAmount: '300.00', paymentStatus: 'PENDING', paymentMethod: 'CASH' },
  { orderCode: 'ORD009', orderDate: '2026-12-05', customerName: 'Kiran Rao', customerReference: 'CUST-KIRAN-09', expectedAmount: '850.00', paymentStatus: 'PENDING', paymentMethod: 'BANK_TRANSFER' },
  { orderCode: 'ORD010', orderDate: '2026-12-05', customerName: 'Deepak Desai', customerReference: 'CUST-DEEPAK-10', expectedAmount: '1000.00', paymentStatus: 'PENDING', paymentMethod: 'UPI' },
];

const SAMPLE_TRANSACTIONS = [
  { transactionCode: 'TXN001', transactionDate: '2026-12-01T10:12:00Z', referenceId: 'ORD001', amount: '500.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'aarav.mehta@okaxis', paymentMethod: 'UPI' },
  { transactionCode: 'TXN002', transactionDate: '2026-12-01T14:25:00Z', referenceId: 'ORD002', amount: '1200.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'priya.s@okicici', paymentMethod: 'UPI' },
  { transactionCode: 'TXN003', transactionDate: '2026-12-02T11:05:00Z', referenceId: 'ORD003', amount: '750.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'NEFT-VIKRAM-03', paymentMethod: 'NEFT' },
  { transactionCode: 'TXN004', transactionDate: '2026-12-02T16:40:00Z', referenceId: 'ORD004', amount: '900.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'sneha.iyer@ybl', paymentMethod: 'UPI' },
  { transactionCode: 'TXN005', transactionDate: '2026-12-02T16:41:15Z', referenceId: 'ORD004', amount: '900.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'sneha.iyer@ybl', paymentMethod: 'UPI' },
  { transactionCode: 'TXN006', transactionDate: '2026-12-03T09:50:00Z', referenceId: 'ORD005', amount: '350.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'ROHAN-CARD-4412', paymentMethod: 'CARD' },
  { transactionCode: 'TXN007', transactionDate: '2026-12-03T13:10:00Z', referenceId: 'ORD006', amount: '900.00', transactionType: 'CREDIT', paymentStatus: 'PARTIAL', payerReference: 'kavita.j@okhdfcbank', paymentMethod: 'UPI' },
  { transactionCode: 'TXN008', transactionDate: '2026-12-03T18:22:00Z', referenceId: 'ORD006', amount: '400.00', transactionType: 'CREDIT', paymentStatus: 'PARTIAL', payerReference: 'kavita.j@okhdfcbank', paymentMethod: 'UPI' },
  { transactionCode: 'TXN009', transactionDate: '2026-12-05T12:15:00Z', referenceId: null, amount: '850.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'CUST-KIRAN-09', paymentMethod: 'IMPS' },
  { transactionCode: 'TXN010', transactionDate: '2026-12-06T15:00:00Z', referenceId: 'BANK-UNK-9921', amount: '650.00', transactionType: 'CREDIT', paymentStatus: 'SUCCESS', payerReference: 'UNKNOWN-UPI-774', paymentMethod: 'UPI' },
];

test('Test 1: Exact payment matching (Level 1 high confidence)', () => {
  const res = reconcileDataset(SAMPLE_ORDERS, SAMPLE_TRANSACTIONS);
  const ord1 = res.matches.find((m) => m.orderCode === 'ORD001');
  const ord2 = res.matches.find((m) => m.orderCode === 'ORD002');
  const ord3 = res.matches.find((m) => m.orderCode === 'ORD003');

  assert.equal(ord1.transactionCode, 'TXN001');
  assert.equal(ord1.matchLevel, 1);
  assert.equal(ord1.confidence, 'HIGH');
  assert.equal(ord1.status, 'CONFIRMED');
  assert.equal(ord2.transactionCode, 'TXN002');
  assert.equal(ord3.transactionCode, 'TXN003');
  assert.equal(res.counts.matchedCount, 4); // ORD001, ORD002, ORD003, ORD004
});

test('Test 2: Amount mismatch detection', () => {
  const res = reconcileDataset(SAMPLE_ORDERS, SAMPLE_TRANSACTIONS);
  const mismatch = res.discrepancies.find(
    (d) => d.category === 'AMOUNT_MISMATCH' && d.orderCode === 'ORD005'
  );
  assert.ok(mismatch, 'Expected AMOUNT_MISMATCH for ORD005');
  assert.equal(mismatch.expectedAmount, 400);
  assert.equal(mismatch.receivedAmount, 350);
  assert.equal(mismatch.differenceAmount, 50);
});

test('Test 3: Duplicate transaction detection without confusing legitimate partials', () => {
  const res = reconcileDataset(SAMPLE_ORDERS, SAMPLE_TRANSACTIONS);
  const dups = res.discrepancies.filter((d) => d.category === 'DUPLICATE_PAYMENT');
  assert.equal(dups.length, 1);
  assert.equal(dups[0].transactionCode, 'TXN005');
  assert.equal(dups[0].receivedAmount, 900);
});

test('Test 4: Partial payment calculation across multiple installments', () => {
  const res = reconcileDataset(SAMPLE_ORDERS, SAMPLE_TRANSACTIONS);
  const partial = res.discrepancies.find(
    (d) => d.category === 'PARTIAL_PAYMENT' && d.orderCode === 'ORD006'
  );
  assert.ok(partial, 'Expected PARTIAL_PAYMENT for ORD006');
  assert.equal(partial.expectedAmount, 1500);
  assert.equal(partial.receivedAmount, 1300);
  assert.equal(partial.differenceAmount, 200);
});

test('Test 5: Missing payment detection (unpaid orders)', () => {
  const res = reconcileDataset(SAMPLE_ORDERS, SAMPLE_TRANSACTIONS);
  const unpaidCodes = res.discrepancies
    .filter((d) => d.category === 'UNPAID_ORDER')
    .map((d) => d.orderCode)
    .sort();
  assert.deepEqual(unpaidCodes, ['ORD007', 'ORD008', 'ORD010']);
});

test('Test 6: Unmatched transaction detection and uncertain match separation', () => {
  const res = reconcileDataset(SAMPLE_ORDERS, SAMPLE_TRANSACTIONS);
  const unmatched = res.discrepancies.filter((d) => d.category === 'UNMATCHED_PAYMENT');
  assert.equal(unmatched.length, 1);
  assert.equal(unmatched[0].transactionCode, 'TXN010');
  assert.equal(unmatched[0].receivedAmount, 650);

  const uncertain = res.discrepancies.filter((d) => d.category === 'UNCERTAIN_MATCH');
  assert.equal(uncertain.length, 1);
  assert.equal(uncertain[0].orderCode, 'ORD009');
  assert.equal(uncertain[0].transactionCode, 'TXN009');

  // Verify exact decimal totals
  assert.equal(res.totals.totalExpectedAmount, 8000);
  assert.equal(res.totals.totalReceivedAmount, 7400);
  assert.equal(res.totals.totalReconciledAmount, 5000); // 500+1200+750+900+350+1300 = 5000
});

test('CSV validation never silently discards invalid rows', () => {
  const { validRows, invalidRows } = validateOrderRows([
    { order_id: 'ORD-OK', order_date: '2026-12-01', customer_name: 'Valid', expected_amount: '100.50', payment_method: 'UPI' },
    { order_id: '', order_date: 'bad-date', customer_name: '', expected_amount: '-50', payment_method: '' },
  ]);
  assert.equal(validRows.length, 1);
  assert.equal(invalidRows.length, 1);
  assert.ok(invalidRows[0].errors.length >= 4);

  const txnVal = validateTransactionRows([
    { transaction_id: 'T1', transaction_date: '2026-12-01', amount: '250.00', payment_method: 'UPI' },
    { transaction_id: 'T1', transaction_date: '2026-12-01', amount: '250.00', payment_method: 'UPI' },
  ]);
  assert.equal(txnVal.validRows.length, 1);
  assert.equal(txnVal.invalidRows.length, 1);
});
