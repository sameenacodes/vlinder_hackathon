import { toDecimal, toMoneyNumber } from '../utils/money.js';

const METHOD_MAP = {
  UPI: 'UPI',
  GPAY: 'UPI',
  GOOGLEPAY: 'UPI',
  PHONEPE: 'UPI',
  PAYTM: 'UPI',
  BHIM: 'UPI',
  BANK: 'BANK_TRANSFER',
  BANK_TRANSFER: 'BANK_TRANSFER',
  BANKTRANSFER: 'BANK_TRANSFER',
  NEFT: 'BANK_TRANSFER',
  IMPS: 'BANK_TRANSFER',
  RTGS: 'BANK_TRANSFER',
  CARD: 'CARD',
  CREDIT_CARD: 'CARD',
  DEBIT_CARD: 'CARD',
  VISA: 'CARD',
  MASTERCARD: 'CARD',
  RUPAY: 'CARD',
  CASH: 'CASH',
};

const STATUS_MAP = {
  SUCCESS: 'SUCCESS',
  SUCCEEDED: 'SUCCESS',
  COMPLETED: 'SUCCESS',
  SETTLED: 'SUCCESS',
  CAPTURED: 'SUCCESS',
  PAID: 'SUCCESS',
  PARTIAL: 'PARTIAL',
  ADVANCE: 'PARTIAL',
  INSTALLMENT: 'PARTIAL',
  PENDING: 'PENDING',
  PROCESSING: 'PENDING',
  FAILED: 'FAILED',
  FAILURE: 'FAILED',
  DECLINED: 'FAILED',
  REVERSED: 'FAILED',
  REFUNDED: 'REFUNDED',
};

export function normalizeReference(ref) {
  if (!ref) return null;
  const cleaned = String(ref)
    .trim()
    .toUpperCase()
    .replace(/^#+/, '')
    .replace(/^(REF[-_:\s]*|INV[-_:\s]*|ORDER[-_:\s]*)/i, '')
    .replace(/\s+/g, '');
  return cleaned || null;
}

export function normalizePaymentMethod(method) {
  if (!method) return 'OTHER';
  const key = String(method).trim().toUpperCase().replace(/[\s-]+/g, '_');
  return METHOD_MAP[key] || key;
}

export function normalizePaymentStatus(status) {
  if (!status) return 'PENDING';
  const key = String(status).trim().toUpperCase().replace(/[\s-]+/g, '_');
  return STATUS_MAP[key] || key;
}

export function normalizeDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  const str = String(value).trim();
  // Support DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(.*))?$/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2]}-${dmy[1]}${dmy[4] ? `T${dmy[4]}` : 'T00:00:00Z'}`;
    const parsed = new Date(iso);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function normalizePayer(payer) {
  if (!payer) return null;
  return String(payer).trim().toUpperCase();
}

export function normalizeOrderRecord(order) {
  const normalizedCode = normalizeReference(order.orderCode || order.order_id);
  const normalizedCustomerRef = normalizeReference(order.customerReference || order.customer_reference);
  const normalizedDate = normalizeDate(order.orderDate || order.order_date);
  const normalizedMethod = normalizePaymentMethod(order.paymentMethod || order.payment_method);
  const expectedAmountDecimal = toDecimal(order.expectedAmount ?? order.expected_amount);

  return {
    ...order,
    orderCode: order.orderCode || order.order_id,
    normalizedCode,
    normalizedCustomerRef,
    normalizedCustomerName: String(order.customerName || order.customer_name || '').trim().toLowerCase(),
    normalizedDate,
    normalizedMethod,
    expectedAmountDecimal,
    expectedAmountNum: toMoneyNumber(expectedAmountDecimal),
  };
}

export function normalizeTransactionRecord(txn) {
  const normalizedCode = normalizeReference(txn.transactionCode || txn.transaction_id);
  const normalizedRef = normalizeReference(txn.referenceId || txn.reference_id);
  const normalizedDate = normalizeDate(txn.transactionDate || txn.transaction_date);
  const normalizedMethod = normalizePaymentMethod(txn.paymentMethod || txn.payment_method);
  const normalizedStatus = normalizePaymentStatus(txn.paymentStatus || txn.payment_status);
  const normalizedPayer = normalizePayer(txn.payerReference || txn.payer_reference);
  const amountDecimal = toDecimal(txn.amount);

  return {
    ...txn,
    transactionCode: txn.transactionCode || txn.transaction_id,
    normalizedCode,
    normalizedRef,
    normalizedDate,
    normalizedMethod,
    normalizedStatus,
    normalizedPayer,
    amountDecimal,
    amountNum: toMoneyNumber(amountDecimal),
  };
}
