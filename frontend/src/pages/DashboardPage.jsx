import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  Clock,
  Download,
  IndianRupee,
  Lightbulb,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  HorizontalBarList,
  LoadingSpinner,
  PageHeader,
  SectionCard,
  StatCard,
  StatusBadge,
} from "../components/UiStates";
import { formatDateIN, formatINR } from "../utils/format";

export default function DashboardPage({ onNavigate }) {
  const [report, setReport] = useState(null);
  const [batches, setBatches] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [insights, setInsights] = useState([]);
  const [combosData, setCombosData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [error, setError] = useState("");

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setError("");
    try {
      await api.downloadInventoryCsv();
    } catch (err) {
      setError(err.message || "Failed to export inventory CSV.");
    } finally {
      setExportingCsv(false);
    }
  };

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [repRes, batchRes, alertRes, txRes, recRes, comboRes] = await Promise.all([
        api.getReportsOverview(),
        api.listBatches(),
        api.listAlerts("active"),
        api.listTransactions(8),
        api.getInventoryRecommendations(),
        api.getRecipeCombos({ window_days: 3 }),
      ]);
      setReport(repRes);
      setBatches(batchRes.filter((b) => b.quantity > 0));
      setAlerts(alertRes);
      setTransactions(txRes);
      setInsights(recRes);
      setCombosData(comboRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const batchMetrics = useMemo(() => {
    let expired = 0;
    let expiringSoon = 0;
    let healthy = 0;
    const buckets = [
      { key: "expired", label: "Expired", count: 0, units: 0, color: "bg-rose-500" },
      { key: "today", label: "Today (0d)", count: 0, units: 0, color: "bg-rose-400" },
      { key: "d1_3", label: "1–3 Days", count: 0, units: 0, color: "bg-orange-500" },
      { key: "d4_7", label: "4–7 Days", count: 0, units: 0, color: "bg-amber-400" },
      { key: "d8_30", label: "8–30 Days", count: 0, units: 0, color: "bg-sky-500" },
      { key: "d30p", label: "30+ Days", count: 0, units: 0, color: "bg-emerald-500" },
    ];

    for (const b of batches) {
      const d = b.days_until_expiry;
      if (d < 0) {
        expired += 1;
        buckets[0].count += 1;
        buckets[0].units += b.quantity;
      } else if (d === 0) {
        expiringSoon += 1;
        buckets[1].count += 1;
        buckets[1].units += b.quantity;
      } else if (d <= 3) {
        expiringSoon += 1;
        buckets[2].count += 1;
        buckets[2].units += b.quantity;
      } else if (d <= 7) {
        expiringSoon += 1;
        buckets[3].count += 1;
        buckets[3].units += b.quantity;
      } else if (d <= 30) {
        healthy += 1;
        buckets[4].count += 1;
        buckets[4].units += b.quantity;
      } else {
        healthy += 1;
        buckets[5].count += 1;
        buckets[5].units += b.quantity;
      }
    }

    return { expired, expiringSoon, healthy, buckets };
  }, [batches]);

  const recentBatches = useMemo(() => {
    return [...batches]
      .sort((a, b) => (b.arrival_date || "").localeCompare(a.arrival_date || "") || b.id - a.id)
      .slice(0, 5);
  }, [batches]);

  const criticalBatches = useMemo(() => {
    return batches.filter((b) => b.days_until_expiry <= 3).slice(0, 5);
  }, [batches]);

  const kpis = report?.kpis;
  const maxCategoryRetail = useMemo(() => {
    if (!report?.category_breakdown?.length) return 1;
    return Math.max(1, ...report.category_breakdown.map((c) => c.retail_value));
  }, [report]);

  const maxBucketUnits = useMemo(() => {
    return Math.max(1, ...batchMetrics.buckets.map((b) => b.units));
  }, [batchMetrics]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Store Operations Command Centre"
        subtitle="Real-time overview of inventory valuation, batch expiry exposure, stock health, and AI insights."
        badge="Live SQLite3 Telemetry"
        actions={
          <>
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onNavigate("analytics")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
              Full Analytics
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exportingCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingCsv ? "Exporting..." : "Export CSV"}
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadDashboard} />

      {loading ? (
        <LoadingSpinner label="Loading store command centre..." />
      ) : !report ? (
        <EmptyState
          title="Dashboard telemetry unavailable"
          description="Verify that the FastAPI backend is running to load store inventory and analytics."
        />
      ) : (
        <div className="space-y-6">
          {/* 6 Command Centre Summary KPIs */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="Total Products"
              value={kpis.total_products}
              hint={`${kpis.total_units_in_stock} total units`}
              icon={Package}
              tone="blue"
              onClick={() => onNavigate("products")}
            />
            <StatCard
              label="Inventory Value"
              value={formatINR(kpis.total_retail_value)}
              hint={`Cost ${formatINR(kpis.total_cost_value)}`}
              icon={IndianRupee}
              tone="emerald"
              onClick={() => onNavigate("analytics")}
            />
            <StatCard
              label="Expiring Soon"
              value={batchMetrics.expiringSoon}
              hint="Within 7 days (FEFO)"
              icon={Clock}
              tone="amber"
              onClick={() => onNavigate("expiry")}
            />
            <StatCard
              label="Expired Products"
              value={batchMetrics.expired}
              hint={`${formatINR(report.wastage_summary.expired_cost_loss)} loss`}
              icon={ShieldAlert}
              tone="rose"
              onClick={() => onNavigate("inventory")}
            />
            <StatCard
              label="Low Stock SKUs"
              value={kpis.low_stock_skus}
              hint="At or below reorder level"
              icon={AlertTriangle}
              tone="amber"
              onClick={() => onNavigate("products")}
            />
            <StatCard
              label="Active Batches"
              value={batches.length}
              hint={`${batchMetrics.healthy} healthy batches`}
              icon={Boxes}
              tone="indigo"
              onClick={() => onNavigate("inventory")}
            />
          </section>

          {/* Row 1: Inventory Overview Chart + Expiry Horizon Chart */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Inventory Value by Category"
              subtitle="Retail valuation across active stock categories (₹ INR)"
              icon={BarChart3}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("analytics")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Analytics <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <div className="space-y-3">
                {report.category_breakdown.map((cat) => {
                  const pct = Math.max(
                    3,
                    Math.round((cat.retail_value / maxCategoryRetail) * 100)
                  );
                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {cat.category}
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(cat.retail_value)}
                          <span className="ml-1.5 font-normal text-slate-400">
                            ({cat.total_units} units)
                          </span>
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>

            <SectionCard
              title="Batch Expiry Horizon"
              subtitle="Active unit quantities grouped by remaining shelf-life window"
              icon={Clock}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("expiry")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Expiry View <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <div className="flex h-48 items-end gap-3 pt-4">
                {batchMetrics.buckets.map((bucket) => {
                  const heightPct =
                    bucket.units > 0
                      ? Math.max(10, Math.round((bucket.units / maxBucketUnits) * 100))
                      : 4;
                  return (
                    <div
                      key={bucket.key}
                      className="flex flex-1 flex-col items-center justify-end gap-1.5 h-full"
                    >
                      <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                        {bucket.units}
                      </span>
                      <div className="flex w-full flex-1 items-end justify-center">
                        <div
                          className={`w-full max-w-[38px] rounded-t-md ${bucket.color}`}
                          style={{ height: `${heightPct}%` }}
                          title={`${bucket.label}: ${bucket.count} batch(es), ${bucket.units} units`}
                        />
                      </div>
                      <div className="text-center">
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {bucket.label}
                        </p>
                        <p className="text-[10px] text-slate-400 tabular-nums">
                          {bucket.count}b
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          </div>

          {/* Row 2: Stock Category Distribution + Critical Expiry Alerts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Stock Category Distribution"
              subtitle="SKU count, unit share, and retail value per category"
              icon={Package}
              noPadding
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("products")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Catalog <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Category</th>
                      <th className="px-3 py-2.5 text-right">SKUs</th>
                      <th className="px-3 py-2.5 text-right">Units</th>
                      <th className="px-3 py-2.5 text-right">Share</th>
                      <th className="px-4 py-2.5 text-right">Retail Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.category_breakdown.map((cat) => {
                      const share =
                        kpis.total_retail_value > 0
                          ? ((cat.retail_value / kpis.total_retail_value) * 100).toFixed(1)
                          : "0.0";
                      return (
                        <tr key={cat.category} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                            {cat.category}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {cat.sku_count}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {cat.total_units}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                            {share}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(cat.retail_value)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard
              title="Critical Expiry Alerts"
              subtitle={`${alerts.length} active alert(s) · Batches expiring within 3 days or expired`}
              icon={ShieldAlert}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("alerts")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Manage Alerts <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              {criticalBatches.length === 0 && alerts.length === 0 ? (
                <EmptyState
                  title="No critical expiry alerts"
                  description="All active batches are beyond the 3-day critical threshold."
                />
              ) : (
                <div className="space-y-2.5">
                  {criticalBatches.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {b.product_name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {b.batch_code}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {b.quantity} {b.unit} · Exp: {formatDateIN(b.expiry_date)}
                        </p>
                      </div>
                      <StatusBadge
                        status={b.days_until_expiry < 0 ? "expired" : "expiring_soon"}
                        label={
                          b.days_until_expiry < 0
                            ? "Expired"
                            : b.days_until_expiry === 0
                            ? "Today"
                            : `${b.days_until_expiry}d left`
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>

          {/* Row 3: Recent Inventory Activity + AI-Generated Inventory Insights */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Recent Inventory Activity"
              subtitle="Latest stock receipts and recorded POS transactions"
              icon={Activity}
            >
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Recent Batch Receipts
                  </p>
                  <div className="space-y-2">
                    {recentBatches.slice(0, 3).map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {b.product_name}
                          </span>
                          <span className="ml-2 font-mono text-[11px] text-slate-500">
                            {b.batch_code}
                          </span>
                        </div>
                        <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
                          +{b.initial_quantity} {b.unit} · {formatDateIN(b.arrival_date)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Recent POS Bills ({kpis.transaction_count} total)
                  </p>
                  <div className="space-y-2">
                    {transactions.slice(0, 3).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {tx.transaction_code}
                          </span>
                          <span className="ml-2 text-slate-500 dark:text-slate-400">
                            {tx.product_names.slice(0, 3).join(", ")}
                            {tx.product_names.length > 3 ? "…" : ""}
                          </span>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatINR(tx.total_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title="AI-Generated Inventory Insights"
              subtitle="Live FEFO loss prevention and recipe combo optimization highlights"
              icon={Sparkles}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("recommendations")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Recommendations <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <div className="space-y-3">
                {insights.slice(0, 4).map((rec, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <Lightbulb
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        rec.severity === "critical"
                          ? "text-rose-500"
                          : rec.severity === "warning"
                          ? "text-orange-500"
                          : "text-emerald-600"
                      }`}
                    />
                    <span className="text-slate-700 dark:text-slate-200">{rec.message}</span>
                  </div>
                ))}

                {combosData?.combos?.length > 0 && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                        Top Recipe Combo Opportunity: {combosData.combos[0].combo_name}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate("recipes")}
                        className="shrink-0 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        Review →
                      </button>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">
                      Avoids{" "}
                      <strong className="tabular-nums">
                        {formatINR(combosData.combos[0].expected_expiry_loss_avoided)}
                      </strong>{" "}
                      expiry loss at{" "}
                      <strong className="tabular-nums">
                        {formatINR(combosData.combos[0].effective_combo_price)}
                      </strong>{" "}
                      ({combosData.combos[0].discount_pct.toFixed(1)}% off).
                    </p>
                  </div>
                )}
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}
