import React, { useCallback, useEffect, useState } from "react";
import { Bell, Check, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  SuccessBanner,
} from "../components/UiStates";
import { ALERT_TELUGU } from "../utils/format";

export default function AlertsPage({ onAlertsChanged, lang = "en" }) {
  const [alerts, setAlerts] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.listAlerts(statusFilter);
      setAlerts(data);
      onAlertsChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onAlertsChanged]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleSync = async () => {
    setSyncing(true);
    setError("");
    try {
      const res = await api.syncAlerts(3);
      setAlerts(res.alerts);
      setSuccess(`Synced alerts (${res.created_count} new alert(s) generated).`);
      onAlertsChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateStatus = async (id, nextStatus) => {
    setError("");
    try {
      await api.updateAlertStatus(id, nextStatus);
      setSuccess(`Alert #${id} marked as ${nextStatus}.`);
      await loadAlerts();
    } catch (err) {
      setError(err.message);
    }
  };

  const badgeText = (val) => (lang === "te" ? ALERT_TELUGU[val] || val : val);

  return (
    <div>
      <PageHeader
        title={lang === "te" ? "హెచ్చరికలు & నోటిఫికేషన్లు (Alerts)" : "Alerts & Notifications"}
        subtitle="Track low-stock items, expiring batches, and automated agent notifications."
        actions={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
            </select>
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:hover:bg-emerald-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync Inventory Alerts
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadAlerts} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      {loading ? (
        <LoadingSpinner label="Loading alerts..." />
      ) : alerts.length === 0 ? (
        <EmptyState
          title="No alerts found"
          description="Click 'Sync Inventory Alerts' to check low stock and near-expiry batches."
        />
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => (
            <div
              key={a.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Bell className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {a.title}
                  </h3>
                  <StatusBadge status={a.severity} label={badgeText(a.severity)} />
                  <StatusBadge status={a.status} label={badgeText(a.status)} />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{a.message}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {a.status === "active" && (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(a.id, "acknowledged")}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {lang === "te" ? "గుర్తించు (Acknowledge)" : "Acknowledge"}
                  </button>
                )}
                {a.status !== "resolved" && (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(a.id, "resolved")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:hover:bg-emerald-500"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {lang === "te" ? "పరిష్కరించు (Resolve)" : "Resolve"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
