import React, { useEffect, useState } from 'react';
import { ShieldCheck, Check, X, Lock, Eye } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import StatusBadge from '../components/StatusBadge';
import ModalDialog from '../components/ModalDialog';
import { formatDateTime } from '../utils/format';

export default function ApprovalCenterPage() {
  const { activeBusiness } = useAuth();
  const [approvals, setApprovals] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const canApprove = ['OWNER', 'ADMIN'].includes(activeBusiness?.role);

  const loadApprovals = async () => {
    try {
      const { data } = await api.get('/approvals', { params: { status: statusFilter } });
      setApprovals(data.approvals || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load approval requests.');
    }
  };

  useEffect(() => {
    loadApprovals();
  }, [statusFilter]);

  const handleApprove = async (id) => {
    setError('');
    setMessage('');
    setProcessingId(id);
    try {
      const { data } = await api.post(`/approvals/${id}/approve`, {
        reviewNote: reviewNote || 'Approved after verifying supporting evidence',
        executeImmediately: true,
      });
      setMessage(
        `Action approved, executed, and backend state verified (${data.approval?.status}).`
      );
      setSelected(null);
      setReviewNote('');
      await loadApprovals();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to approve action.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (id) => {
    setError('');
    setMessage('');
    setProcessingId(id);
    try {
      await api.post(`/approvals/${id}/reject`, {
        reviewNote: reviewNote || 'Rejected by authorized reviewer',
      });
      setMessage('Approval request rejected and logged in audit trail.');
      setSelected(null);
      setReviewNote('');
      await loadApprovals();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to reject action.');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Human Approval & Safety Gate</h1>
          <p className="text-sm text-slate-600">
            The AI agent cannot modify financial records, confirm fuzzy matches, or flag refunds without explicit Owner/Admin approval.
          </p>
        </div>
        <div className="flex gap-2">
          {['ALL', 'PENDING', 'VERIFIED', 'REJECTED'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                statusFilter === s ? 'bg-navy-900 text-white' : 'bg-white border border-slate-300 text-slate-700'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {!canApprove && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>RBAC Guard Active:</strong> Your role is <strong>{activeBusiness?.role}</strong>. Only <strong>OWNER</strong> or <strong>ADMIN</strong> users are authorized by the backend to approve or reject financial actions.
          </span>
        </div>
      )}

      {message && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {approvals.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No approval requests match this filter. Run AI Reconciliation to generate recommendations.
          </div>
        ) : (
          approvals.map((a) => (
            <div
              key={a.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <ShieldCheck className="w-4 h-4 text-blue-600" aria-hidden="true" />
                  <span className="text-sm font-bold text-slate-900">{a.title}</span>
                  <StatusBadge value={a.status} />
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono text-slate-700">
                    {a.actionType}
                  </span>
                </div>
                <p className="text-xs text-slate-700">{a.description}</p>
                <div className="text-[11px] text-slate-500">
                  Requested by {a.requestedByType} • {formatDateTime(a.createdAt)}
                  {a.reviewedBy && ` • Reviewed by ${a.reviewedBy.name}`}
                </div>
                {a.verificationResult && (
                  <div className="mt-1 inline-block px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium">
                    Backend Verified: {JSON.stringify(a.verificationResult.liveTargetState)}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelected(a)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Evidence
                </button>
                {a.status === 'PENDING' && canApprove && (
                  <>
                    <button
                      type="button"
                      disabled={processingId === a.id}
                      onClick={() => handleReject(a.id)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={processingId === a.id}
                      onClick={() => handleApprove(a.id)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      {processingId === a.id ? 'Verifying...' : 'Approve & Verify'}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Approval Review: ${selected.title}` : 'Approval Details'}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-700">{selected.description}</p>
            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-1">Proposed Payload</h2>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-xs overflow-x-auto">
                {JSON.stringify(selected.payload, null, 2)}
              </pre>
            </div>
            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-1">Supporting Evidence</h2>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-xs overflow-x-auto">
                {JSON.stringify(selected.evidence, null, 2)}
              </pre>
            </div>
            {selected.status === 'PENDING' && canApprove && (
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div>
                  <label htmlFor="review-note" className="block text-xs font-semibold text-slate-700 mb-1">
                    Reviewer Note (Recorded in Audit Log)
                  </label>
                  <input
                    id="review-note"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Verified bank statement entry; approved."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleReject(selected.id)}
                    className="px-3.5 py-2 rounded-lg border border-rose-300 text-rose-700 text-xs font-semibold"
                  >
                    Reject Request
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApprove(selected.id)}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                  >
                    Approve, Execute & Verify
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
