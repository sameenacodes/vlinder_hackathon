import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw, ChevronDown, ChevronRight, CheckCircle2 } from 'lucide-react';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import { formatDateTime } from '../utils/format';

const EXECUTION_STAGES = [
  { key: 'TASK_RECEIVED', label: 'Task received' },
  { key: 'DATA_RETRIEVAL', label: 'Data retrieved' },
  { key: 'ORDERS_ANALYZED', label: 'Orders analyzed' },
  { key: 'TRANSACTIONS_NORMALIZED', label: 'Transactions normalized' },
  { key: 'MATCHING_STARTED', label: 'Matching started' },
  { key: 'MATCHING_COMPLETED', label: 'Matching completed' },
  { key: 'DISCREPANCIES_IDENTIFIED', label: 'Discrepancies identified' },
  { key: 'INVESTIGATION_COMPLETED', label: 'Investigation started' },
  { key: 'APPROVAL_REQUESTED', label: 'Recommendations generated' },
  { key: 'REPORT_GENERATED', label: 'Verification completed' },
];

function computeCompletedStages(task) {
  if (!task) return new Set();
  const logs = task.toolLogs || [];
  const tools = new Set(logs.map((l) => l.toolName));
  const done = new Set(['TASK_RECEIVED']);
  if (tools.has('getOrders') && tools.has('getTransactions')) {
    done.add('DATA_RETRIEVAL');
    done.add('ORDERS_ANALYZED');
  }
  if (tools.has('normalizeTransactionData')) done.add('TRANSACTIONS_NORMALIZED');
  if (tools.has('matchTransactions')) {
    done.add('MATCHING_STARTED');
    done.add('MATCHING_COMPLETED');
    done.add('DISCREPANCIES_IDENTIFIED');
  }
  if (
    tools.has('investigateDiscrepancy') ||
    tools.has('detectDuplicateTransactions') ||
    tools.has('detectPartialPayments') ||
    tools.has('detectAmountMismatches')
  ) {
    done.add('INVESTIGATION_COMPLETED');
  }
  if (tools.has('createApprovalRequest') || task.status === 'COMPLETED') {
    done.add('APPROVAL_REQUESTED');
  }
  if (tools.has('generateReconciliationReport') || tools.has('verifyActionResult')) {
    done.add('REPORT_GENERATED');
  }
  return done;
}

export default function AgentActivityPage() {
  const [tasks, setTasks] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadTasks = async (preferredId = null) => {
    try {
      const { data } = await api.get('/agent/tasks');
      setTasks(data.tasks || []);
      const targetId = preferredId || selectedTask?.id || data.tasks?.[0]?.id;
      if (targetId) {
        const detail = await api.get(`/agent/tasks/${targetId}`);
        setSelectedTask(detail.data.task);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, []);

  useEffect(() => {
    if (selectedTask?.status !== 'RUNNING') return undefined;
    const timer = setInterval(() => {
      loadTasks(selectedTask.id);
    }, 1000);
    return () => clearInterval(timer);
  }, [selectedTask?.id, selectedTask?.status]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Agent Activity Monitor</h1>
          <p className="text-sm text-slate-600">
            Verifiable tool-calling execution trace, latency metrics, and decision summaries (no private chain-of-thought exposed).
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadTasks()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-sm text-slate-500">Loading agent tasks...</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Task List */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2.5">
            <h2 className="text-sm font-bold text-slate-800 px-1">Execution History</h2>
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500 p-2">No agent tasks executed yet.</p>
            ) : (
              tasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => loadTasks(t.id)}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    selectedTask?.id === t.id
                      ? 'border-blue-500 bg-blue-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge value={t.status} />
                    <span className="text-[11px] text-slate-500">{t.toolCallCount} calls</span>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-slate-800 line-clamp-2">
                    {t.instruction}
                  </p>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {t.executionMode} • {formatDateTime(t.createdAt)}
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Live Execution Timeline */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
            {!selectedTask ? (
              <div className="text-sm text-slate-500 py-8 text-center">
                Select an agent task to inspect its tool execution sequence.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-blue-600" aria-hidden="true" />
                      <h2 className="text-base font-bold text-slate-900">
                        Task {selectedTask.id.slice(0, 8)}
                      </h2>
                      <StatusBadge value={selectedTask.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Mode: {selectedTask.executionMode} ({selectedTask.provider}/{selectedTask.model}) • Total Duration: {selectedTask.durationMs ?? 0}ms
                    </p>
                  </div>
                </div>

                {selectedTask.finalSummary && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
                    <strong className="block text-xs uppercase text-slate-500 mb-1">Verified Outcome Summary</strong>
                    {selectedTask.finalSummary}
                  </div>
                )}

                {/* 10-Stage Execution Sequence */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {EXECUTION_STAGES.map((stage) => {
                    const isDone = computeCompletedStages(selectedTask).has(stage.key);
                    return (
                      <div
                        key={stage.key}
                        className={`p-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                          isDone
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${isDone ? 'text-emerald-600' : 'text-slate-300'}`}
                          aria-hidden="true"
                        />
                        <span>{stage.label}</span>
                      </div>
                    );
                  })}
                </div>

                <ol className="space-y-3">
                  {(selectedTask.toolLogs || []).map((log) => {
                    const expanded = expandedLogId === log.id;
                    return (
                      <li key={log.id} className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="p-4 bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-navy-900 text-white text-[11px] font-bold">
                                Step {log.stepIndex}
                              </span>
                              <span className="text-xs font-semibold text-slate-600">
                                {log.phase.replace(/_/g, ' ')}
                              </span>
                              <code className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                                {log.toolName}
                              </code>
                              <StatusBadge value={log.status} />
                            </div>
                            <p className="text-xs text-slate-600">
                              <strong>Input:</strong> {log.inputSummary}
                            </p>
                            <p className="text-xs text-slate-900 font-medium">
                              <strong>Output:</strong> {log.outputSummary}
                            </p>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right text-[11px] text-slate-500">
                              <div>{log.durationMs} ms</div>
                              <div>{formatDateTime(log.createdAt)}</div>
                            </div>
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() => setExpandedLogId(expanded ? null : log.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {expanded ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
                              Evidence
                            </button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="p-4 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto space-y-2">
                            <div>
                              <div className="text-slate-400 mb-1">// Validated Input</div>
                              <pre>{JSON.stringify(log.rawInput, null, 2)}</pre>
                            </div>
                            <div>
                              <div className="text-slate-400 mb-1">// Structured Backend Output</div>
                              <pre>{JSON.stringify(log.rawOutput, null, 2)}</pre>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
