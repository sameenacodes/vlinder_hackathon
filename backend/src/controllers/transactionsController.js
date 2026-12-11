import { stringify } from 'csv-stringify/sync';
import prisma from '../database/prisma.js';
import {
  TRANSACTION_TEMPLATE_HEADERS,
  importTransactionsCsv,
  parseCsvBuffer,
  validateTransactionRows,
} from '../services/csvImportService.js';
import { toMoneyNumber } from '../utils/money.js';

export async function listTransactions(req, res, next) {
  try {
    const { status, method, search, page = '1', limit = '50' } = req.query;
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    const where = { businessId: req.businessId };
    if (status && status !== 'ALL') where.paymentStatus = status.toUpperCase();
    if (method && method !== 'ALL') where.paymentMethod = method.toUpperCase();
    if (search) {
      where.OR = [
        { transactionCode: { contains: String(search), mode: 'insensitive' } },
        { referenceId: { contains: String(search), mode: 'insensitive' } },
        { payerReference: { contains: String(search), mode: 'insensitive' } },
      ];
    }

    const [transactions, total] = await Promise.all([
      prisma.paymentTransaction.findMany({
        where,
        orderBy: { transactionDate: 'asc' },
        skip,
        take,
      }),
      prisma.paymentTransaction.count({ where }),
    ]);

    return res.json({
      transactions: transactions.map((t) => ({
        ...t,
        amount: toMoneyNumber(t.amount),
      })),
      pagination: {
        total,
        page: Number(page) || 1,
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function previewTransactionsImport(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required.' });
    }
    const rawRows = parseCsvBuffer(req.file.buffer);
    const columnMap = req.body.columnMap ? JSON.parse(req.body.columnMap) : {};
    const { validRows, invalidRows } = validateTransactionRows(rawRows, columnMap);
    const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];

    return res.json({
      fileName: req.file.originalname,
      headers,
      expectedHeaders: TRANSACTION_TEMPLATE_HEADERS,
      totalRows: rawRows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
      previewRows: rawRows.slice(0, 10),
      invalidRows,
    });
  } catch (err) {
    return next(err);
  }
}

export async function importTransactions(req, res, next) {
  try {
    let rawRows = [];
    let fileName = 'manual-transactions.csv';
    const columnMap = req.body.columnMap ? JSON.parse(req.body.columnMap) : {};
    const isSimulated = req.body.isSimulated === 'true' || req.body.isSimulated === true;

    if (req.file) {
      fileName = req.file.originalname;
      rawRows = parseCsvBuffer(req.file.buffer);
    } else if (Array.isArray(req.body.rows)) {
      rawRows = req.body.rows;
      fileName = req.body.fileName || 'api-transactions.json';
    } else {
      return res.status(400).json({ error: 'Provide a CSV file or rows array.' });
    }

    const batch = await importTransactionsCsv({
      businessId: req.businessId,
      userId: req.user.id,
      fileName,
      rawRows,
      columnMap,
      isSimulated,
    });

    return res.status(201).json({ batch });
  } catch (err) {
    return next(err);
  }
}

export async function listImportBatches(req, res, next) {
  try {
    const batches = await prisma.importBatch.findMany({
      where: { businessId: req.businessId },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
      },
    });
    return res.json({ batches });
  } catch (err) {
    return next(err);
  }
}

export async function downloadImportErrorReport(req, res, next) {
  try {
    const batch = await prisma.importBatch.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
    });
    if (!batch) {
      return res.status(404).json({ error: 'Import batch not found.' });
    }

    const report = batch.errorReport || { invalidRows: [], skippedDuplicates: [] };
    const rows = [
      ['Issue Type', 'Row Number', 'Identifier', 'Details', 'Raw Data'],
      ...(report.invalidRows || []).map((r) => [
        'INVALID_ROW',
        r.rowNumber,
        r.raw?.order_id || r.raw?.transaction_id || '-',
        (r.errors || []).join('; '),
        JSON.stringify(r.raw || {}),
      ]),
      ...(report.skippedDuplicates || []).map((d) => [
        'DUPLICATE_SKIPPED',
        '-',
        d.orderCode || d.transactionCode || '-',
        d.reason,
        '-',
      ]),
    ];

    const csv = stringify(rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="import-errors-${batch.id.slice(0, 8)}.csv"`);
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}
