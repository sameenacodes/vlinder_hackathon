import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from 'recharts';
import {
  Bot,
  CheckCircle2,
  AlertTriangle,
  Copy,
  IndianRupee,
  ShoppingBag,
  CreditCard,
  Split,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';
import api from '../services/api';
import { formatINR, formatDateTime } from '../utils/format';
import StatusBadge from '../components/StatusBadge';

const CHANNEL_COLORS = ['#2563eb', '#0d9488', '#7c3aed', '#f59e0b', '#64748b'];

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/dashboard/overview')
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error || 'Failed to load dashboard metrics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="p-8 text-sm text-slate-600">Loading real-time financial metrics...</div>;
  }
  if (error) {
    return (
      <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
        {error}
      </div>
    );
  }

  const m = data.metrics;
  const { dailyTrend, paymentChannels, discrepancyBreakdown, reconciliationHistory } = data.charts;

  const kpiCards = [
    { label: 'Total Orders', value: m.totalOrders, sub: formatINR(m.totalExpectedAmount), icon: ShoppingBag, tone: 'text-slate-900' },
    { label: 'Total Transactions', value: m.totalTransactions, sub: formatINR(m.totalReceivedAmount), icon: CreditCard, tone: 'text-slate-900' },
    { label: 'Matched Orders', value: m.matchedTransactions, sub: `${m.completionPct}% completion`, icon: CheckCircle2, tone: 'text-emerald-600' },
    { label: 'Total Reconciled', value: formatINR(m.totalReconciledAmount), sub: 'Verified settled value', icon: IndianRupee, tone: 'text-emerald-600' },
    { label: 'Total Discrepancy', value: formatINR(m.totalDiscrepancyAmount), sub: `${m.pendingApprovalsCount} pending approvals`, icon: ShieldAlert, tone: 'text-rose-600' },
    { label: 'Unmatched Payments', value: m.unmatchedTransactions, sub: `${m.unpaidOrders} unpaid orders`, icon: AlertTriangle, tone: 'text-amber-600' },
    { label: 'Duplicate Records', value: m.duplicateTransactions, sub: 'Confirmed duplicate events', icon: Copy, tone: 'text-rose-600' },
    { label: 'Mismatches & Partials', value: `${m.amountMismatches} / ${m.partialPayments}`, sub: `${m.uncertainMatches} uncertain matches`, icon: Split, tone: 'text-amber-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Financial Reconciliation Overview</h1>
          <p className="text-sm text-slate-600">
            Live database metrics across orders, payment channels, and autonomous AI audits.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/workspace"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition"
          >
            <Bot className="w-4 h-4" aria-hidden="true" />
            Start AI Reconciliation
          </Link>
        </div>
      </div>

      {m.hasSimulatedData && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs sm:text-sm text-blue-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Simulated Demonstration Dataset Active:</strong> Current records include clearly flagged synthetic merchant data for evaluation.
          </span>
          <Link to="/imports" className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1">
            Upload real CSVs <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </span>
                <Icon className={`w-4 h-4 ${card.tone}`} aria-hidden="true" />
              </div>
              <div className={`mt-2 text-2xl font-bold ${card.tone}`}>{card.value}</div>
              <div className="mt-1 text-xs text-slate-500">{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-1">Daily Transaction vs Order Overview</h2>
          <p className="text-xs text-slate-500 mb-4">Expected order volume compared against received payments per day (INR)</p>
          <div className="h-64">
            {dailyTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No order or transaction records yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                  <Bar dataKey="expected" name="Expected Orders" fill="#0b1736" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="received" name="Received Payments" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-1">Payment Channel Distribution</h2>
          <p className="text-xs text-slate-500 mb-4">Normalized collections by payment rail</p>
          <div className="h-64">
            {paymentChannels.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No transactions imported.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentChannels}
                    dataKey="amount"
                    nameKey="channel"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {paymentChannels.map((entry, idx) => (
                      <Cell key={entry.channel} fill={CHANNEL_COLORS[idx % CHANNEL_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatINR(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-1">Discrepancy Breakdown</h2>
          <p className="text-xs text-slate-500 mb-4">Latest reconciliation run anomalies by category</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={discrepancyBreakdown} layout="vertical" margin={{ left: 25 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="label" width={130} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Count" fill="#dc2626" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-1">Reconciliation Completion Trend</h2>
          <p className="text-xs text-slate-500 mb-4">Completion % across recent reconciliation runs</p>
          <div className="h-60">
            {reconciliationHistory.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Run AI Reconciliation to see trend history.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={reconciliationHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Area
                    type="monotone"
                    dataKey="completionPct"
                    name="Completion %"
                    stroke="#16a34a"
                    fill="#dcfce7"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Recent Agent Activity */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">Recent AI Agent Executions</h2>
          <Link to="/activity" className="text-xs font-semibold text-blue-600 hover:underline">
            Open Activity Monitor
          </Link>
        </div>
        {data.recentAgentActivity.length === 0 ? (
          <p className="text-sm text-slate-500">
            No autonomous agent runs executed yet. Click <strong>Start AI Reconciliation</strong> to launch your first audit.
          </p>
        ) : (
          <div className="space-y-3">
            {data.recentAgentActivity.map((t) => (
              <div
                key={t.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge value={t.status} />
                    <span className="text-xs font-semibold text-slate-500">
                      {t.executionMode === 'LIVE_LLM' ? `Live (${t.provider})` : 'Demo Agent'} • {t.toolCallCount} tool calls • {t.durationMs ?? 0}ms
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-800 truncate">{t.finalSummary || t.instruction}</p>
                </div>
                <div className="text-xs text-slate-500 shrink-0">{formatDateTime(t.createdAt)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
