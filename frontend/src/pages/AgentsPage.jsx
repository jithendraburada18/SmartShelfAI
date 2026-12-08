import React, { useCallback, useEffect, useState } from "react";
import { Layers, Play } from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  SuccessBanner,
} from "../components/UiStates";
import { formatDateIN } from "../utils/format";

const WORKFLOWS = [
  {
    id: "expiry_rescue",
    title: "Expiry Rescue Agent",
    desc: "Finds milk, curd, batter, and vegetable batches expiring soon, matches recipe combos, and creates discount alerts.",
  },
  {
    id: "restock_planner",
    title: "Restock Planner Agent",
    desc: "Checks low-stock items against reorder levels and prepares purchase order estimates in ₹.",
  },
  {
    id: "wastage_mitigation",
    title: "Wastage Mitigation Agent",
    desc: "Calculates estimated ₹ wastage risk and lists top FEFO shelf-rotation priorities.",
  },
];

export default function AgentsPage() {
  const [runs, setRuns] = useState([]);
  const [thresholdDays, setThresholdDays] = useState(3);
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadRuns = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.listAgentRuns(15);
      setRuns(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const triggerWorkflow = async (workflowId) => {
    setRunningId(workflowId);
    setError("");
    try {
      const res = await api.runAgentWorkflow({
        workflow: workflowId,
        threshold_days: thresholdDays,
        auto_create_alerts: true,
      });
      setSuccess(res.summary);
      await loadRuns();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunningId("");
    }
  };

  return (
    <div>
      <PageHeader
        title="Agentic AI Workflows"
        subtitle="Run automated multi-step store pipelines for expiry rescue, restocking, and wastage mitigation."
        actions={
          <div className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900">
            <span className="text-slate-600 dark:text-slate-300">Expiry threshold:</span>
            <select
              value={thresholdDays}
              onChange={(e) => setThresholdDays(Number(e.target.value))}
              className="bg-transparent font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
            >
              <option value={2}>2 days</option>
              <option value={3}>3 days</option>
              <option value={5}>5 days</option>
            </select>
          </div>
        }
      />

      <ErrorBanner message={error} onRetry={loadRuns} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {WORKFLOWS.map((wf) => (
          <div
            key={wf.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <Layers className="h-4 w-4" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{wf.title}</h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {wf.desc}
              </p>
            </div>
            <button
              type="button"
              disabled={Boolean(runningId)}
              onClick={() => triggerWorkflow(wf.id)}
              className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Play className="h-3.5 w-3.5" />
              {runningId === wf.id ? "Running..." : "Run Agent Workflow"}
            </button>
          </div>
        ))}
      </div>

      <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">
        Execution History
      </h2>
      {loading ? (
        <LoadingSpinner label="Loading workflow history..." />
      ) : runs.length === 0 ? (
        <EmptyState
          title="No workflow runs recorded yet"
          description="Click 'Run Agent Workflow' above to inspect automated step-by-step results."
        />
      ) : (
        <div className="space-y-4">
          {runs.map((run) => (
            <div
              key={run.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                    #{run.id} · {run.workflow_name}
                  </span>
                  <StatusBadge status={run.status} />
                </div>
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  {formatDateIN(run.created_at)}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
                {run.summary}
              </p>
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {run.steps.map((st, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/70"
                  >
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Step {st.step} ({st.tool}):
                    </span>{" "}
                    <span className="text-slate-700 dark:text-slate-200">{st.finding}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
