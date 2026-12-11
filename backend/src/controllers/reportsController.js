import prisma from '../database/prisma.js';
import { executeAgentTool } from '../tools/agentTools.js';
import { buildReportCsv, buildReportPdfBuffer } from '../services/reportExportService.js';

export async function listReports(req, res, next) {
  try {
    const reports = await prisma.generatedReport.findMany({
      where: { businessId: req.businessId },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        run: { select: { id: true, status: true, completionPct: true, createdAt: true } },
      },
      take: 30,
    });
    return res.json({ reports });
  } catch (err) {
    return next(err);
  }
}

export async function generateReport(req, res, next) {
  try {
    let runId = req.body.runId;
    if (!runId) {
      const latest = await prisma.reconciliationRun.findFirst({
        where: { businessId: req.businessId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      runId = latest?.id;
    }

    if (!runId) {
      return res.status(400).json({ error: 'No reconciliation run exists yet.' });
    }

    const result = await executeAgentTool(
      'generateReconciliationReport',
      { runId, title: req.body.title },
      { businessId: req.businessId, userId: req.user.id }
    );

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    const report = await prisma.generatedReport.findUnique({
      where: { id: result.data.reportId },
    });
    return res.status(201).json({ report });
  } catch (err) {
    return next(err);
  }
}

export async function downloadReport(req, res, next) {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    const report = await prisma.generatedReport.findFirst({
      where: { id: req.params.id, businessId: req.businessId },
    });
    if (!report) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    const slug = `paisaproof-report-${report.id.slice(0, 8)}`;

    if (format === 'pdf') {
      const pdfBuffer = await buildReportPdfBuffer(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.pdf"`);
      return res.send(pdfBuffer);
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.json"`);
      return res.send(JSON.stringify(report.reportData, null, 2));
    }

    const csv = buildReportCsv(report);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.csv"`);
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
}
