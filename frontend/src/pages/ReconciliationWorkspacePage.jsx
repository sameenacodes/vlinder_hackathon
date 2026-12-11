import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Play, CheckCircle2, Clock, AlertTriangle, ShieldCheck, ArrowRight } from 'lucide-react';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import { formatINR } from '../utils/format';

const PRESET_TASKS = [
  'Reconcile all business orders and payment transactions, investigate duplicates, partial payments, and amount mismatches, create approval requests for sensitive actions, and generate a final reconciliation report.',
  'Audit only duplicate transactions and uncertain matches with strict ₹1 tolerance, explain evidence, and queue human approval.',
  'Analyze partial payments and unpaid orders, calculate remaining balances, and prepare an executive reconciliation summary.',
];

export default function ReconciliationWorkspacePage() {
  const [instruction, setInstruction] = useState(PRESET_TASKS[0]);
  const [running, setRunning] = useState(false);
  const [activeTask, setActiveTask] = useState(null);
  const [latestRun, setLatestRun] = useState(null);
  const [runtime, setRuntime] = useState(null);
  const [error, setError] = useState('');

  const loadWorkspaceState = async () => {
    try {
      const [statusRes, tasksRes, runsRes] = await Promise.all([
        api.get('/agent/status'),
        api.get('/agent/tasks'),
        api.get('/reconciliation/runs'),
      ]);
      setRuntime(statusRes.data);
      const latestTaskSummary = tasksRes.data.tasks?.[0];
      if (latestTaskSummary) {
        const detail = await api.get(`/agent/tasks/${latestTaskSummary.id}`);
        setActiveTask(detail.data.task);
      }
      const firstRun = runsRes.data.runs?.[0];
      if (firstRun) {
        const runDetail = await api.get(`/reconciliation/runs/${firstRun.id}`);
        setLatestRun(runDetail.data.run);
      }
    } catch {
      // ignore initial empty state
    }
  };

  useEffect(() => {
    loadWorkspaceState();
  }, []);

  const handleStartAgent = async (e) => {
    e.preventDefault();
    setError('');
    setRunning(true);
    try {
      const { data } = await api.post('/agent/tasks', { instruction });
      setActiveTask(data.task);
      if (data.task?.runId) {
        const runRes = await api.get(`/reconciliation/runs/${data.task.runId}`);
        setLatestRun(runRes.data.run);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Agent reconciliation execution failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Reconciliation Workspace</h1>
          <p className="text-sm text-slate-600">
            Command the autonomous reconciliation agent to plan, call backend tools, verify matches, and request human approval.
          </p>
        </div>
        {runtime && (
          <div className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">
            Engine: {runtime.mode === 'LIVE_LLM' ? `Live LLM (${runtime.provider}/${runtime.model})` : 'Deterministic Demo Mode'} • Max Tools: {runtime.guardrails.maxToolCalls}
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Agent Command Form */}
      <form onSubmit={handleStartAgent} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div>
          <label htmlFor="agent-instruction" className="block text-sm font-bold text-slate-900 mb-1">
            Reconciliation Instruction
          </label>
          <p id="instruction-hint" className="text-xs text-slate-500 mb-2">
            The agent runs an iterative tool-calling loop with prompt-injection protection and cannot modify financial records without human approval.
          </p>
          <textarea
            id="agent-instruction"
            rows={3}
            required
            aria-describedby="instruction-hint"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_TASKS.map((preset, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setInstruction(preset)}
              className="text-xs px-3 py-1.5 rounded-full bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-medium transition"
            >
              Preset {idx + 1}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            Human approval required before resolving discrepancies or updating order statuses.
          </div>
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition"
          >
            {running ? <Clock className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            {running ? 'Agent Executing Tools...' : 'Start AI Reconciliation'}
          </button>
        </div>
      </form>

      {/* Active Task Result & Tool Execution Sequence */}
      {activeTask && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Bot className="w-4 h-4 text-blue-600" aria-hidden="true" />
                Agent Summary
              </h2>
              <StatusBadge value={activeTask.status} />
            </div>

            <div className="text-xs text-slate-500 space-y-1">
              <div>Mode: <strong className="text-slate-800">{activeTask.executionMode}</strong></div>
              <div>Provider: <strong className="text-slate-800">{activeTask.provider} ({activeTask.model})</strong></div>
              <div>Tool Calls: <strong className="text-slate-800">{activeTask.toolCallCount}</strong> • Duration: <strong className="text-slate-800">{activeTask.durationMs ?? 0}ms</strong></div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 leading-relaxed">
              {activeTask.finalSummary || activeTask.errorMessage || 'Task initialized.'}
            </div>

            {activeTask.approvalRequests?.length > 0 && (
              <Link
                to="/approvals"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold transition"
              >
                Review {activeTask.approvalRequests.length} Pending Approval(s)
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
          </div>

          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Tool Execution Trace</h2>
              <Link to="/activity" className="text-xs font-semibold text-blue-600 hover:underline">
                Full Monitor View
              </Link>
            </div>
            <ol className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {(activeTask.toolLogs || []).map((log) => (
                <li
                  key={log.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-500">#{log.stepIndex}</span>
                      <code className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                        {log.toolName}()
                      </code>
                      <StatusBadge value={log.status} />
                      <span className="text-[11px] text-slate-500">{log.durationMs}ms</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{log.inputSummary}</p>
                    <p className="text-xs font-medium text-slate-900 mt-0.5">{log.outputSummary}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* Matched Transactions Table */}
      {latestRun && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Matched Orders & Confidence Evidence (Run {latestRun.id.slice(0, 8)})
              </h2>
              <p className="text-xs text-slate-500">
                Level 1: Exact Reference • Level 2: Amount + Date • Level 3: Customer Ref • Level 4: Fuzzy (never auto-confirmed)
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                {latestRun.matchedCount}/{latestRun.totalOrders} Orders Matched ({latestRun.completionPct}%)
              </span>
              <Link to="/discrepancies" className="text-rose-600 flex items-center gap-1 hover:underline">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                {latestRun.discrepancies?.length || 0} Discrepancies
              </Link>
            </div>
          </div>

          <div className="table-wrapper border border-slate-200 rounded-xl" tabIndex={0} role="region" aria-labelledby="matches-cap">
            <table className="text-sm text-left">
              <caption id="matches-cap" className="visually-hidden">
                Matched orders and payment transactions from latest reconciliation run
              </caption>
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Order</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Transaction</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Level</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Confidence</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Matched Amount</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Status</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Rule Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(latestRun.matches || []).map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {m.order?.orderCode}
                      <div className="text-xs font-normal text-slate-500">{m.order?.customerName}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-800">
                      {m.transaction?.transactionCode}
                      <div className="text-[11px] text-slate-500">{m.transaction?.paymentMethod}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">L{m.matchLevel}</td>
                    <td className="px-4 py-3">
                      <StatusBadge value={m.confidence} label={`${m.confidence} (${m.confidenceScore}%)`} />
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {formatINR(m.matchedAmount)}
                      {m.isPartial && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                          PARTIAL
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={m.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {m.evidence?.rule}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
