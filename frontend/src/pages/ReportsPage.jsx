import React, { useEffect, useState } from 'react';
import { FileBarChart2, Download, PlusCircle } from 'lucide-react';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import { formatDateTime, formatINR } from '../utils/format';

export default function ReportsPage() {
  const [reports, setReports] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const loadReports = async () => {
    try {
      const { data } = await api.get('/reports');
      setReports(data.reports || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load reports.');
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleGenerate = async () => {
    setError('');
    setGenerating(true);
    try {
      await api.post('/reports/generate', {});
      await loadReports();
    } catch (err) {
      setError(err.response?.data?.error || 'Run a reconciliation before generating a report.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = async (reportId, format) => {
    const res = await api.get(`/reports/${reportId}/download`, {
      params: { format },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paisaproof-report-${reportId.slice(0, 8)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Financial Reconciliation Reports</h1>
          <p className="text-sm text-slate-600">
            All monetary totals are computed strictly from verified PostgreSQL records and exportable as CSV or PDF.
          </p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={handleGenerate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          {generating ? 'Compiling...' : 'Generate Report from Latest Run'}
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {reports.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No reports generated yet. Run AI Reconciliation or click "Generate Report from Latest Run".
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((r) => {
            const s = r.summary || {};
            return (
              <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FileBarChart2 className="w-5 h-5 text-blue-600" aria-hidden="true" />
                      <h2 className="text-base font-bold text-slate-900">{r.title}</h2>
                      <StatusBadge value={s.finalStatus || 'COMPLETED'} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Generated {formatDateTime(r.createdAt)} • Business: {s.businessName}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownload(r.id, 'csv')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(r.id, 'pdf')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      Download PDF
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <div className="text-slate-500">Orders / Txns</div>
                    <div className="font-bold text-slate-900">{s.totalOrders} / {s.totalPaymentRecords}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Matched</div>
                    <div className="font-bold text-emerald-700">{s.matchedTransactions} ({s.completionPct}%)</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Expected</div>
                    <div className="font-bold text-slate-900">{formatINR(s.totalExpectedAmount)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Received</div>
                    <div className="font-bold text-slate-900">{formatINR(s.totalReceivedAmount)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Reconciled</div>
                    <div className="font-bold text-emerald-700">{formatINR(s.totalReconciledAmount)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Outstanding</div>
                    <div className="font-bold text-rose-600">{formatINR(s.outstandingAmount)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
