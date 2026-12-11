import React, { useEffect, useState } from 'react';
import { Search, ShieldPlus, ArrowUpDown, Eye } from 'lucide-react';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import ModalDialog from '../components/ModalDialog';
import { CATEGORY_LABELS, formatINR } from '../utils/format';

const CATEGORIES = [
  'ALL',
  'UNMATCHED_PAYMENT',
  'UNPAID_ORDER',
  'DUPLICATE_PAYMENT',
  'AMOUNT_MISMATCH',
  'PARTIAL_PAYMENT',
  'UNCERTAIN_MATCH',
];

export default function DiscrepancyCenterPage() {
  const [items, setItems] = useState([]);
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [sortStatusText, setSortStatusText] = useState('');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const loadDiscrepancies = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/discrepancies', {
        params: { category, search, sortBy, sortDir },
      });
      setItems(data.discrepancies || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDiscrepancies();
  }, [category, sortBy, sortDir]);

  const handleSort = (field, label) => {
    const nextDir = sortBy === field && sortDir === 'asc' ? 'desc' : 'asc';
    setSortBy(field);
    setSortDir(nextDir);
    setSortStatusText(`Sorted by ${label}, ${nextDir === 'asc' ? 'ascending' : 'descending'}`);
  };

  const handleRequestApproval = async (disc) => {
    setMessage('');
    try {
      await api.post(`/discrepancies/${disc.id}/request-approval`, {});
      setMessage(`Approval request queued for ${disc.order?.orderCode || disc.transaction?.transactionCode || disc.category}.`);
      setSelected(null);
      await loadDiscrepancies();
    } catch (err) {
      setMessage(err.response?.data?.error || 'Failed to create approval request.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Discrepancy Center</h1>
        <p className="text-sm text-slate-600">
          Inspect unmatched payments, unpaid orders, duplicates, amount mismatches, partial payments, and uncertain matches.
        </p>
      </div>

      {message && (
        <div role="status" className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          {message}
        </div>
      )}

      {/* Category Filters & Search */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                category === cat
                  ? 'bg-navy-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat === 'ALL' ? 'All Categories' : CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <search>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadDiscrepancies();
            }}
            className="flex gap-2"
          >
            <label htmlFor="disc-search" className="visually-hidden">
              Search discrepancies by order ID, transaction ID, or reason
            </label>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="disc-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Order ID (e.g. ORD005), Transaction ID (TXN005), or reason..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              Search
            </button>
          </form>
        </search>
      </div>

      {/* Visually hidden live status for sortable columns */}
      <div role="status" className="visually-hidden">
        {sortStatusText}
      </div>

      {/* Discrepancies Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="disc-table-cap">
          <table className="text-sm text-left">
            <caption id="disc-table-cap" className="visually-hidden">
              Financial reconciliation discrepancies
            </caption>
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th
                  scope="col"
                  aria-sort={sortBy === 'category' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className="border-b border-slate-200"
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort('category', 'Category')}
                    className="sort-btn"
                  >
                    Category <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Order / Txn ID</th>
                <th
                  scope="col"
                  aria-sort={sortBy === 'expectedAmount' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className="border-b border-slate-200"
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort('expectedAmount', 'Expected Amount')}
                    className="sort-btn"
                  >
                    Expected <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Received</th>
                <th
                  scope="col"
                  aria-sort={sortBy === 'differenceAmount' ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className="border-b border-slate-200"
                >
                  <button
                    type="button"
                    aria-description="Sortable"
                    onClick={() => handleSort('differenceAmount', 'Difference')}
                    className="sort-btn"
                  >
                    Difference <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Detection Reason</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Status</th>
                <th scope="col" className="px-4 py-3 border-b border-slate-200">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Loading discrepancies...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No discrepancies found for the selected filter.
                  </td>
                </tr>
              ) : (
                items.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 whitespace-nowrap font-semibold text-xs text-slate-900">
                      {CATEGORY_LABELS[d.category] || d.category}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-mono">
                      <div>Order: {d.order?.orderCode || '—'}</div>
                      <div className="text-slate-500">Txn: {d.transaction?.transactionCode || '—'}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatINR(d.expectedAmount)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatINR(d.receivedAmount)}</td>
                    <td className="px-4 py-3 whitespace-nowrap font-bold text-rose-600">
                      {formatINR(d.differenceAmount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 max-w-xs">{d.detectionReason}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge value={d.resolutionStatus} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelected(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          Inspect
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Native <dialog> Inspector */}
      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Discrepancy Evidence: ${CATEGORY_LABELS[selected.category]}` : 'Details'}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <div className="text-xs text-slate-500">Expected Amount</div>
                <div className="font-bold text-slate-900">{formatINR(selected.expectedAmount)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Received Amount</div>
                <div className="font-bold text-slate-900">{formatINR(selected.receivedAmount)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Difference</div>
                <div className="font-bold text-rose-600">{formatINR(selected.differenceAmount)}</div>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-1">Detection Reason</h2>
              <p className="text-slate-800">{selected.detectionReason}</p>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-1">AI Agent Recommendation</h2>
              <p className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-900">
                {selected.agentRecommendation || 'Review evidence and confirm appropriate resolution.'}
              </p>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase text-slate-500 mb-1">Verifiable Supporting Evidence</h2>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-xs overflow-x-auto">
                {JSON.stringify(selected.supportingEvidence, null, 2)}
              </pre>
            </div>

            {selected.resolutionStatus === 'OPEN' && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRequestApproval(selected)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <ShieldPlus className="w-4 h-4" aria-hidden="true" />
                  Create Human Approval Request
                </button>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
