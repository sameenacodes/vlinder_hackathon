import React, { useEffect, useState } from 'react';
import { Eye, Play } from 'lucide-react';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import ModalDialog from '../components/ModalDialog';
import { formatDateTime, formatINR } from '../utils/format';

export default function HistoryPage() {
  const [runs, setRuns] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  const loadRuns = async () => {
    try {
      const { data } = await api.get('/reconciliation/runs');
      setRuns(data.runs || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRuns();
  }, []);

  const inspectRun = async (id) => {
    const { data } = await api.get(`/reconciliation/runs/${id}`);
    setSelectedRun(data.run);
  };

  const triggerDeterministicRun = async () => {
    setRunning(true);
    try {
      await api.post('/reconciliation/start', {});
      await loadRuns();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reconciliation Run History</h1>
          <p className="text-sm text-slate-600">
            Audit trail of every deterministic and AI-orchestrated reconciliation run.
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={triggerDeterministicRun}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          {running ? 'Running Engine...' : 'Run Deterministic Match'}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="hist-cap">
          <table className="text-sm text-left">
            <caption id="hist-cap" className="visually-hidden">
              Historical reconciliation runs
            </caption>
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Run ID</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Date</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Status</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Matched</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Completion %</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Reconciled</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Discrepancy</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Loading history...
                  </td>
                </tr>
              ) : runs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No reconciliation runs recorded yet.
                  </td>
                </tr>
              ) : (
                runs.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{r.id.slice(0, 8)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={r.status} />
                    </td>
                    <td className="px-4 py-3">
                      {r.matchedCount} / {r.totalOrders}
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-700">{r.completionPct}%</td>
                    <td className="px-4 py-3">{formatINR(r.totalReconciledAmount)}</td>
                    <td className="px-4 py-3 text-rose-600 font-semibold">
                      {formatINR(r.totalDiscrepancyAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => inspectRun(r.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModalDialog
        open={Boolean(selectedRun)}
        onClose={() => setSelectedRun(null)}
        title={selectedRun ? `Reconciliation Run ${selectedRun.id.slice(0, 8)}` : 'Run Details'}
      >
        {selectedRun && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <div className="text-xs text-slate-500">Expected</div>
                <div className="font-bold">{formatINR(selectedRun.totalExpectedAmount)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Received</div>
                <div className="font-bold">{formatINR(selectedRun.totalReceivedAmount)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Reconciled</div>
                <div className="font-bold text-emerald-700">{formatINR(selectedRun.totalReconciledAmount)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Discrepancies</div>
                <div className="font-bold text-rose-600">{selectedRun.discrepancies?.length || 0}</div>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-2">Matches ({selectedRun.matches?.length || 0})</h2>
              <ul className="space-y-1.5 text-xs">
                {(selectedRun.matches || []).map((m) => (
                  <li key={m.id} className="p-2 rounded bg-slate-50 border border-slate-200 flex justify-between">
                    <span>
                      <strong>{m.order?.orderCode}</strong> ↔ <strong>{m.transaction?.transactionCode}</strong> (L{m.matchLevel}, {m.confidence})
                    </span>
                    <span className="font-semibold">{formatINR(m.matchedAmount)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-2">Discrepancies ({selectedRun.discrepancies?.length || 0})</h2>
              <ul className="space-y-1.5 text-xs">
                {(selectedRun.discrepancies || []).map((d) => (
                  <li key={d.id} className="p-2 rounded bg-rose-50/70 border border-rose-200">
                    <strong>{d.category}:</strong> {d.detectionReason}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
