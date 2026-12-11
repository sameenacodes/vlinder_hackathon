import prisma from '../database/prisma.js';
import {
  ORDER_TEMPLATE_HEADERS,
  importOrdersCsv,
  parseCsvBuffer,
  validateOrderRows,
} from '../services/csvImportService.js';
import { toMoneyNumber } from '../utils/money.js';

export async function listOrders(req, res, next) {
  try {
    const { status, search, page = '1', limit = '50' } = req.query;
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    const where = { businessId: req.businessId };
    if (status && status !== 'ALL') where.paymentStatus = status;
    if (search) {
      where.OR = [
        { orderCode: { contains: String(search), mode: 'insensitive' } },
        { customerName: { contains: String(search), mode: 'insensitive' } },
        { customerReference: { contains: String(search), mode: 'insensitive' } },
      ];
    }

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        orderBy: { orderCode: 'asc' },
        skip,
        take,
      }),
      prisma.order.count({ where }),
    ]);

    return res.json({
      orders: orders.map((o) => ({
        ...o,
        expectedAmount: toMoneyNumber(o.expectedAmount),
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

export async function getOrderById(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
      include: {
        matches: { include: { transaction: true } },
        discrepancies: true,
      },
    });
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    return res.json({
      ...order,
      expectedAmount: toMoneyNumber(order.expectedAmount),
    });
  } catch (err) {
    return next(err);
  }
}

export async function previewOrdersImport(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required.' });
    }
    const rawRows = parseCsvBuffer(req.file.buffer);
    const columnMap = req.body.columnMap ? JSON.parse(req.body.columnMap) : {};
    const { validRows, invalidRows } = validateOrderRows(rawRows, columnMap);
    const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];

    return res.json({
      fileName: req.file.originalname,
      headers,
      expectedHeaders: ORDER_TEMPLATE_HEADERS,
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

export async function importOrders(req, res, next) {
  try {
    let rawRows = [];
    let fileName = 'manual-orders.csv';
    const columnMap = req.body.columnMap ? JSON.parse(req.body.columnMap) : {};
    const isSimulated = req.body.isSimulated === 'true' || req.body.isSimulated === true;

    if (req.file) {
      fileName = req.file.originalname;
      rawRows = parseCsvBuffer(req.file.buffer);
    } else if (Array.isArray(req.body.rows)) {
      rawRows = req.body.rows;
      fileName = req.body.fileName || 'api-orders.json';
    } else {
      return res.status(400).json({ error: 'Provide a CSV file or rows array.' });
    }

    const batch = await importOrdersCsv({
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
