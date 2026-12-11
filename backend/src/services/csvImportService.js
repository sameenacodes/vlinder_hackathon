import { parse } from 'csv-parse/sync';
import prisma from '../database/prisma.js';
import { normalizeDate, normalizePaymentMethod, normalizePaymentStatus } from '../reconciliation/normalizer.js';
import { toDecimal, toMoneyString } from '../utils/money.js';
import { recordAuditLog } from '../utils/audit.js';

export const ORDER_TEMPLATE_HEADERS = [
  'order_id',
  'order_date',
  'customer_name',
  'customer_reference',
  'expected_amount',
  'payment_status',
  'payment_method',
];

export const TRANSACTION_TEMPLATE_HEADERS = [
  'transaction_id',
  'transaction_date',
  'reference_id',
  'amount',
  'transaction_type',
  'payment_status',
  'payer_reference',
  'payment_method',
];

const VALID_ORDER_STATUSES = new Set(['PAID', 'UNPAID', 'PARTIAL', 'PENDING', 'DISPUTED', 'OVERPAID']);

export function parseCsvBuffer(buffer) {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const records = parse(text, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });
  return records;
}

function mapRow(row, columnMap = {}) {
  const mapped = {};
  for (const [targetKey, sourceKey] of Object.entries(columnMap)) {
    if (sourceKey && row[sourceKey] !== undefined) {
      mapped[targetKey] = row[sourceKey];
    }
  }
  return { ...row, ...mapped };
}

export function validateOrderRows(rawRows, columnMap = {}) {
  const validRows = [];
  const invalidRows = [];
  const seenCodes = new Set();

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // 1-based + header row
    const row = mapRow(raw, columnMap);
    const errors = [];

    const orderCode = String(row.order_id || '').trim();
    if (!orderCode) errors.push('Missing required order_id');

    if (orderCode && seenCodes.has(orderCode.toUpperCase())) {
      errors.push(`Duplicate order_id "${orderCode}" within the same CSV file`);
    }

    const orderDate = normalizeDate(row.order_date);
    if (!orderDate) errors.push(`Invalid order_date "${row.order_date || ''}"`);

    const customerName = String(row.customer_name || '').trim();
    if (!customerName) errors.push('Missing customer_name');

    let amountDecimal;
    try {
      if (row.expected_amount === undefined || row.expected_amount === '') {
        errors.push('Missing expected_amount');
      } else {
        amountDecimal = toDecimal(row.expected_amount);
        if (!amountDecimal.isFinite() || amountDecimal.lte(0)) {
          errors.push('expected_amount must be greater than 0');
        }
      }
    } catch {
      errors.push(`Invalid expected_amount "${row.expected_amount}"`);
    }

    const paymentMethod = String(row.payment_method || '').trim();
    if (!paymentMethod) errors.push('Missing payment_method');

    const rawStatus = String(row.payment_status || 'PENDING').trim().toUpperCase();
    const paymentStatus = VALID_ORDER_STATUSES.has(rawStatus) ? rawStatus : 'PENDING';

    if (errors.length > 0) {
      invalidRows.push({
        rowNumber,
        raw,
        errors,
      });
    } else {
      seenCodes.add(orderCode.toUpperCase());
      validRows.push({
        orderCode,
        orderDate,
        customerName,
        customerReference: row.customer_reference ? String(row.customer_reference).trim() : null,
        expectedAmount: toMoneyString(amountDecimal),
        paymentStatus,
        paymentMethod: normalizePaymentMethod(paymentMethod),
        rawRow: raw,
      });
    }
  });

  return { validRows, invalidRows };
}

export function validateTransactionRows(rawRows, columnMap = {}) {
  const validRows = [];
  const invalidRows = [];
  const seenCodes = new Set();

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const row = mapRow(raw, columnMap);
    const errors = [];

    const transactionCode = String(row.transaction_id || '').trim();
    if (!transactionCode) errors.push('Missing required transaction_id');

    if (transactionCode && seenCodes.has(transactionCode.toUpperCase())) {
      errors.push(`Duplicate transaction_id "${transactionCode}" within the same CSV file`);
    }

    const transactionDate = normalizeDate(row.transaction_date);
    if (!transactionDate) errors.push(`Invalid transaction_date "${row.transaction_date || ''}"`);

    let amountDecimal;
    try {
      if (row.amount === undefined || row.amount === '') {
        errors.push('Missing amount');
      } else {
        amountDecimal = toDecimal(row.amount);
        if (!amountDecimal.isFinite() || amountDecimal.lte(0)) {
          errors.push('amount must be greater than 0');
        }
      }
    } catch {
      errors.push(`Invalid amount "${row.amount}"`);
    }

    const paymentMethod = String(row.payment_method || '').trim();
    if (!paymentMethod) errors.push('Missing payment_method');

    const transactionType = String(row.transaction_type || 'CREDIT').trim().toUpperCase();
    const paymentStatus = normalizePaymentStatus(row.payment_status || 'SUCCESS');

    if (errors.length > 0) {
      invalidRows.push({
        rowNumber,
        raw,
        errors,
      });
    } else {
      seenCodes.add(transactionCode.toUpperCase());
      validRows.push({
        transactionCode,
        transactionDate,
        referenceId: row.reference_id ? String(row.reference_id).trim() : null,
        amount: toMoneyString(amountDecimal),
        transactionType,
        paymentStatus,
        payerReference: row.payer_reference ? String(row.payer_reference).trim() : null,
        paymentMethod: String(paymentMethod).trim().toUpperCase(),
        rawRow: raw,
      });
    }
  });

  return { validRows, invalidRows };
}

export async function importOrdersCsv({
  businessId,
  userId,
  fileName,
  rawRows,
  columnMap = {},
  isSimulated = false,
}) {
  const { validRows, invalidRows } = validateOrderRows(rawRows, columnMap);

  const existing = await prisma.order.findMany({
    where: {
      businessId,
      orderCode: { in: validRows.map((r) => r.orderCode) },
    },
    select: { orderCode: true },
  });
  const existingSet = new Set(existing.map((e) => e.orderCode));

  const toInsert = [];
  const skippedDuplicates = [];
  for (const row of validRows) {
    if (existingSet.has(row.orderCode)) {
      skippedDuplicates.push({
        orderCode: row.orderCode,
        reason: 'Already exists in database for this business (duplicate import prevented)',
      });
    } else {
      toInsert.push(row);
    }
  }

  const batch = await prisma.$transaction(async (tx) => {
    const createdBatch = await tx.importBatch.create({
      data: {
        businessId,
        uploadedById: userId,
        type: 'ORDERS',
        fileName,
        totalRows: rawRows.length,
        importedRows: toInsert.length,
        skippedRows: skippedDuplicates.length,
        invalidRows: invalidRows.length,
        isSimulated,
        columnMap,
        errorReport: {
          invalidRows,
          skippedDuplicates,
        },
      },
    });

    if (toInsert.length > 0) {
      await tx.order.createMany({
        data: toInsert.map((r) => ({
          businessId,
          importBatchId: createdBatch.id,
          orderCode: r.orderCode,
          orderDate: r.orderDate,
          customerName: r.customerName,
          customerReference: r.customerReference,
          expectedAmount: r.expectedAmount,
          paymentStatus: r.paymentStatus,
          paymentMethod: r.paymentMethod,
          isSimulated,
          rawRow: r.rawRow,
        })),
        skipDuplicates: true,
      });
    }

    await recordAuditLog({
      businessId,
      userId,
      actorType: 'USER',
      action: 'ORDERS_CSV_IMPORTED',
      entityType: 'ImportBatch',
      entityId: createdBatch.id,
      details: {
        fileName,
        totalRows: rawRows.length,
        importedRows: toInsert.length,
        skippedRows: skippedDuplicates.length,
        invalidRows: invalidRows.length,
      },
      tx,
    });

    return createdBatch;
  });

  return batch;
}

export async function importTransactionsCsv({
  businessId,
  userId,
  fileName,
  rawRows,
  columnMap = {},
  isSimulated = false,
}) {
  const { validRows, invalidRows } = validateTransactionRows(rawRows, columnMap);

  const existing = await prisma.paymentTransaction.findMany({
    where: {
      businessId,
      transactionCode: { in: validRows.map((r) => r.transactionCode) },
    },
    select: { transactionCode: true },
  });
  const existingSet = new Set(existing.map((e) => e.transactionCode));

  const toInsert = [];
  const skippedDuplicates = [];
  for (const row of validRows) {
    if (existingSet.has(row.transactionCode)) {
      skippedDuplicates.push({
        transactionCode: row.transactionCode,
        reason: 'Already exists in database for this business (duplicate import prevented)',
      });
    } else {
      toInsert.push(row);
    }
  }

  const batch = await prisma.$transaction(async (tx) => {
    const createdBatch = await tx.importBatch.create({
      data: {
        businessId,
        uploadedById: userId,
        type: 'TRANSACTIONS',
        fileName,
        totalRows: rawRows.length,
        importedRows: toInsert.length,
        skippedRows: skippedDuplicates.length,
        invalidRows: invalidRows.length,
        isSimulated,
        columnMap,
        errorReport: {
          invalidRows,
          skippedDuplicates,
        },
      },
    });

    if (toInsert.length > 0) {
      await tx.paymentTransaction.createMany({
        data: toInsert.map((r) => ({
          businessId,
          importBatchId: createdBatch.id,
          transactionCode: r.transactionCode,
          transactionDate: r.transactionDate,
          referenceId: r.referenceId,
          amount: r.amount,
          transactionType: r.transactionType,
          paymentStatus: r.paymentStatus,
          payerReference: r.payerReference,
          paymentMethod: r.paymentMethod,
          isSimulated,
          rawRow: r.rawRow,
        })),
        skipDuplicates: true,
      });
    }

    await recordAuditLog({
      businessId,
      userId,
      actorType: 'USER',
      action: 'TRANSACTIONS_CSV_IMPORTED',
      entityType: 'ImportBatch',
      entityId: createdBatch.id,
      details: {
        fileName,
        totalRows: rawRows.length,
        importedRows: toInsert.length,
        skippedRows: skippedDuplicates.length,
        invalidRows: invalidRows.length,
      },
      tx,
    });

    return createdBatch;
  });

  return batch;
}
