import { stringify } from 'csv-stringify/sync';
import PDFDocument from 'pdfkit';

export function buildReportCsv(report) {
  const s = report.summary || {};
  const details = report.reportData?.discrepancyDetails || [];

  const summaryRows = [
    ['PaisaProof Financial Reconciliation Report'],
    ['Report Title', report.title],
    ['Business', s.businessName || ''],
    ['Reconciliation Date', s.reconciliationDate ? new Date(s.reconciliationDate).toISOString() : ''],
    ['Final Status', s.finalStatus || ''],
    ['Total Orders', s.totalOrders ?? 0],
    ['Total Payment Records', s.totalPaymentRecords ?? 0],
    ['Matched Orders', s.matchedTransactions ?? 0],
    ['Unmatched Payments', s.unmatchedTransactions ?? 0],
    ['Unpaid Orders', s.unpaidOrders ?? 0],
    ['Duplicate Records', s.duplicateRecords ?? 0],
    ['Amount Mismatches', s.amountMismatches ?? 0],
    ['Partial Payments', s.partialPayments ?? 0],
    ['Uncertain Matches', s.uncertainMatches ?? 0],
    ['Total Expected Amount (INR)', s.totalExpectedAmount ?? 0],
    ['Total Received Amount (INR)', s.totalReceivedAmount ?? 0],
    ['Total Reconciled Amount (INR)', s.totalReconciledAmount ?? 0],
    ['Outstanding Amount (INR)', s.outstandingAmount ?? 0],
    ['Total Discrepancy Amount (INR)', s.totalDiscrepancyAmount ?? 0],
    ['Completion Percentage (%)', s.completionPct ?? 0],
    [],
    [
      'Category',
      'Order ID',
      'Transaction ID',
      'Expected (INR)',
      'Received (INR)',
      'Difference (INR)',
      'Resolution Status',
      'Detection Reason',
      'Recommended Action',
    ],
    ...details.map((d) => [
      d.category,
      d.orderCode,
      d.transactionCode,
      d.expectedAmount,
      d.receivedAmount,
      d.differenceAmount,
      d.resolutionStatus,
      d.detectionReason,
      d.recommendedAction,
    ]),
  ];

  return stringify(summaryRows);
}

export function buildReportPdfBuffer(report) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const s = report.summary || {};
    const details = report.reportData?.discrepancyDetails || [];

    // Header
    doc
      .fillColor('#0F172A')
      .fontSize(20)
      .font('Helvetica-Bold')
      .text('PaisaProof Financial Reconciliation Report');
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#475569')
      .text(`Business: ${s.businessName || 'N/A'} | Status: ${s.finalStatus || 'N/A'}`)
      .text(
        `Reconciliation Date: ${
          s.reconciliationDate ? new Date(s.reconciliationDate).toLocaleString('en-IN') : 'N/A'
        }`
      );
    doc.moveDown(1);

    // Summary Metrics
    doc.fillColor('#0F172A').fontSize(13).font('Helvetica-Bold').text('Executive Summary');
    doc.moveDown(0.4);
    const metrics = [
      ['Total Orders', String(s.totalOrders ?? 0)],
      ['Total Payment Records', String(s.totalPaymentRecords ?? 0)],
      ['Matched Orders', String(s.matchedTransactions ?? 0)],
      ['Completion %', `${s.completionPct ?? 0}%`],
      ['Total Expected Amount', `INR ${Number(s.totalExpectedAmount ?? 0).toFixed(2)}`],
      ['Total Received Amount', `INR ${Number(s.totalReceivedAmount ?? 0).toFixed(2)}`],
      ['Total Reconciled Amount', `INR ${Number(s.totalReconciledAmount ?? 0).toFixed(2)}`],
      ['Outstanding Amount', `INR ${Number(s.outstandingAmount ?? 0).toFixed(2)}`],
      ['Total Discrepancy Amount', `INR ${Number(s.totalDiscrepancyAmount ?? 0).toFixed(2)}`],
      ['Unmatched Payments', String(s.unmatchedTransactions ?? 0)],
      ['Unpaid Orders', String(s.unpaidOrders ?? 0)],
      ['Duplicate Records', String(s.duplicateRecords ?? 0)],
      ['Amount Mismatches', String(s.amountMismatches ?? 0)],
      ['Partial Payments', String(s.partialPayments ?? 0)],
    ];

    doc.fontSize(9.5).font('Helvetica');
    metrics.forEach(([label, val]) => {
      doc
        .fillColor('#334155')
        .text(`${label}: `, { continued: true })
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .text(val)
        .font('Helvetica');
    });

    doc.moveDown(1);
    doc.fillColor('#0F172A').fontSize(13).font('Helvetica-Bold').text('Discrepancy Breakdown & Recommendations');
    doc.moveDown(0.5);

    if (details.length === 0) {
      doc.fontSize(10).font('Helvetica').fillColor('#16A34A').text('No discrepancies detected.');
    } else {
      details.forEach((d, idx) => {
        if (doc.y > 720) doc.addPage();
        doc
          .fillColor('#0F172A')
          .fontSize(10)
          .font('Helvetica-Bold')
          .text(
            `${idx + 1}. [${d.category}] Order: ${d.orderCode} | Txn: ${d.transactionCode} | Status: ${d.resolutionStatus}`
          );
        doc
          .fontSize(9)
          .font('Helvetica')
          .fillColor('#475569')
          .text(
            `Expected: INR ${Number(d.expectedAmount).toFixed(2)} | Received: INR ${Number(
              d.receivedAmount
            ).toFixed(2)} | Diff: INR ${Number(d.differenceAmount).toFixed(2)}`
          )
          .text(`Reason: ${d.detectionReason}`)
          .text(`Recommended Action: ${d.recommendedAction}`);
        doc.moveDown(0.5);
      });
    }

    doc.end();
  });
}
