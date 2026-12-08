import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  ArrowRight,
  Clock,
  IndianRupee,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  PageHeader,
  SectionCard,
  StatCard,
  StatusBadge,
} from "../components/UiStates";
import { formatDateIN, formatINR } from "../utils/format";

export default function ExpiryPage({ onNavigate }) {
  const [warningDays, setWarningDays] = useState(3);
  const [filterGroup, setFilterGroup] = useState("urgent"); // urgent | expired | near_expiry | healthy | all
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadExpiry = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getExpirySummary(warningDays);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [warningDays]);

  useEffect(() => {
    loadExpiry();
  }, [loadExpiry]);

  const allBatches = useMemo(() => {
    if (!data) return [];
    return [
      ...data.expired_batches,
      ...data.near_expiry_batches,
      ...data.healthy_batches,
    ];
  }, [data]);

  const timelineBuckets = useMemo(() => {
    const defs = [
      { key: "expired", label: "Expired", tone: "rose", test: (d) => d < 0 },
      { key: "today", label: "Today (0d)", tone: "rose", test: (d) => d === 0 },
      { key: "tomorrow", label: "Tomorrow (1d)", tone: "amber", test: (d) => d === 1 },
      {
        key: "window",
        label: `2–${warningDays} Days`,
        tone: "amber",
        test: (d) => d >= 2 && d <= warningDays,
      },
      {
        key: "week_plus",
        label: "Healthy Stock",
        tone: "emerald",
        test: (d) => d > warningDays,
      },
    ];

    return defs.map((def) => {
      const matching = allBatches.filter((b) => def.test(b.days_until_expiry));
      const units = matching.reduce((acc, b) => acc + Number(b.quantity || 0), 0);
      const wasteCost = matching.reduce((acc, b) => acc + Number(b.estimated_waste_cost || 0), 0);
      return {
        ...def,
        batches: matching.length,
        units,
        wasteCost,
      };
    });
  }, [allBatches, warningDays]);

  const filteredBatches = useMemo(() => {
    if (!data) return [];
    if (filterGroup === "expired") return data.expired_batches;
    if (filterGroup === "near_expiry") return data.near_expiry_batches;
    if (filterGroup === "healthy") return data.healthy_batches;
    if (filterGroup === "all") return allBatches;
    return [...data.expired_batches, ...data.near_expiry_batches];
  }, [data, allBatches, filterGroup]);

  const s = data?.summary;
  const criticalAlerts = useMemo(() => {
    if (!data) return [];
    return [...data.expired_batches, ...data.near_expiry_batches.filter((b) => b.days_until_expiry <= 1)];
  }, [data]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expiry Monitoring & FEFO Queue"
        subtitle="Track batch-level expiry timelines, quantities at risk, wastage exposure, and FEFO markdown recommendations."
        actions={
          <>
            <div className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900">
              <span className="font-medium text-slate-600 dark:text-slate-300">Warning window:</span>
              <select
                value={warningDays}
                onChange={(e) => setWarningDays(Number(e.target.value))}
                aria-label="Warning window days"
                className="bg-transparent font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
              >
                <option value={2}>2 days</option>
                <option value={3}>3 days</option>
                <option value={5}>5 days</option>
                <option value={7}>7 days</option>
              </select>
            </div>
            <button
              type="button"
              onClick={loadExpiry}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadExpiry} />

      {loading ? (
        <LoadingSpinner label="Evaluating batch expiry dates and FEFO wastage risk..." />
      ) : !data ? (
        <EmptyState title="No expiry data available" />
      ) : (
        <div className="space-y-6">
          {/* KPI Summary Cards */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Expired Batches"
              value={s.expired_batch_count}
              hint={`${formatINR(s.expired_cost_loss)} purchase loss`}
              icon={AlertOctagon}
              tone="rose"
              active={filterGroup === "expired"}
              onClick={() => setFilterGroup("expired")}
            />
            <StatCard
              label="Near-Expiry Batches"
              value={s.near_expiry_batch_count}
              hint={`Within ${warningDays} day(s)`}
              icon={Clock}
              tone="amber"
              active={filterGroup === "near_expiry"}
              onClick={() => setFilterGroup("near_expiry")}
            />
            <StatCard
              label="Estimated Wastage Cost"
              value={formatINR(s.projected_wastage_cost)}
              hint={`${formatINR(s.projected_wastage_retail)} retail at risk`}
              icon={IndianRupee}
              tone="rose"
              active={filterGroup === "urgent"}
              onClick={() => setFilterGroup("urgent")}
            />
            <StatCard
              label="Healthy Stock Batches"
              value={s.healthy_batch_count}
              hint="Beyond warning threshold"
              icon={ShieldCheck}
              tone="emerald"
              active={filterGroup === "healthy"}
              onClick={() => setFilterGroup("healthy")}
            />
          </section>

          {/* Expiry Timeline */}
          <SectionCard
            title="Expiry Timeline Breakdown"
            subtitle="Batch counts, unit quantities at risk, and estimated waste cost across shelf-life stages"
            icon={Clock}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {timelineBuckets.map((bucket) => {
                const borderCls =
                  bucket.tone === "rose"
                    ? "border-rose-200 bg-rose-50/50 dark:border-rose-900/70 dark:bg-rose-950/25"
                    : bucket.tone === "amber"
                    ? "border-orange-200 bg-orange-50/50 dark:border-orange-900/70 dark:bg-orange-950/25"
                    : "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/70 dark:bg-emerald-950/25";
                return (
                  <div key={bucket.key} className={`rounded-xl border p-3.5 ${borderCls}`}>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {bucket.label}
                    </p>
                    <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {bucket.batches}{" "}
                      <span className="text-xs font-medium text-slate-500">
                        batch{bucket.batches === 1 ? "" : "es"}
                      </span>
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {bucket.units} units · {formatINR(bucket.wasteCost)} risk
                    </p>
                  </div>
                );
              })}
            </div>
          </SectionCard>

          {/* Critical Expiry Alerts Banner */}
          {criticalAlerts.length > 0 && (
            <SectionCard
              title={`Critical Expiry Alerts (${criticalAlerts.length})`}
              subtitle="Expired batches (do not sell) and stock expiring today or tomorrow"
              icon={ShieldAlert}
              action={
                onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate("recipes")}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Rescue via Recipe Combos <ArrowRight className="h-3 w-3" />
                  </button>
                )
              }
            >
              <div className="grid gap-3 md:grid-cols-2">
                {criticalAlerts.slice(0, 6).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-rose-200/80 bg-rose-50/40 px-3.5 py-2.5 text-xs dark:border-rose-900/60 dark:bg-rose-950/25"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {b.product_name}{" "}
                        <span className="font-mono text-[11px] font-normal text-slate-500">
                          ({b.batch_code})
                        </span>
                      </p>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                        {b.quantity} {b.unit} · Exp {formatDateIN(b.expiry_date)} · Risk:{" "}
                        <strong>{formatINR(b.estimated_waste_cost)}</strong>
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-white px-2.5 py-1 font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-slate-900 dark:text-rose-300 dark:ring-rose-800">
                      {b.days_until_expiry < 0
                        ? "Remove / Dispose"
                        : `FEFO · ${b.suggested_discount_pct}% OFF`}
                    </span>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {/* Batch-Level FEFO Queue */}
          <SectionCard
            title="Batch-Level Expiry & FEFO Recommendations"
            subtitle="Detailed shelf-life breakdown ordered by earliest expiry first"
            icon={AlertOctagon}
            noPadding
            action={
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "urgent", label: "Urgent & Expired" },
                  { id: "expired", label: "Expired" },
                  { id: "near_expiry", label: "Near Expiry" },
                  { id: "healthy", label: "Healthy" },
                  { id: "all", label: "All Batches" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterGroup(tab.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      filterGroup === tab.id
                        ? "bg-slate-900 text-white dark:bg-emerald-600"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            }
          >
            {filteredBatches.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No batches in this expiry category"
                  description="Try switching filter tabs or adjusting the warning window above."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                    <tr>
                      <th className="py-3 pl-4 pr-3">Batch Code</th>
                      <th className="px-3 py-3">Product</th>
                      <th className="px-3 py-3">Expiry Date</th>
                      <th className="px-3 py-3">Days Remaining</th>
                      <th className="px-3 py-3 text-right">Qty at Risk</th>
                      <th className="px-3 py-3 text-right">Est. Waste Cost</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="py-3 pl-3 pr-4 text-right">FEFO Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredBatches.map((b) => (
                      <tr
                        key={b.id}
                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="whitespace-nowrap py-3 pl-4 pr-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {b.batch_code}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {b.product_name}
                          </p>
                          <p className="text-xs text-slate-500">{b.category}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatDateIN(b.expiry_date)}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-3 text-xs font-semibold tabular-nums ${
                            b.days_until_expiry < 0
                              ? "text-rose-700 dark:text-rose-400"
                              : b.days_until_expiry <= warningDays
                              ? "text-orange-700 dark:text-orange-400"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {b.days_until_expiry < 0
                            ? `${Math.abs(b.days_until_expiry)}d overdue`
                            : b.days_until_expiry === 0
                            ? "Today"
                            : `${b.days_until_expiry}d left`}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {b.quantity} {b.unit || ""}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right text-xs font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                          {formatINR(b.estimated_waste_cost)}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            status={
                              b.risk_status === "expired"
                                ? "expired"
                                : b.risk_status === "healthy"
                                ? "healthy"
                                : "expiring_soon"
                            }
                            label={b.expiry_label}
                          />
                        </td>
                        <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right">
                          {b.days_until_expiry < 0 ? (
                            <span className="rounded-md bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              Dispose
                            </span>
                          ) : b.suggested_discount_pct > 0 ? (
                            <span className="rounded-md bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                              {b.suggested_discount_pct}% OFF
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Monitor</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
