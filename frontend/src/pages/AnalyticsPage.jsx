import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Download,
  IndianRupee,
  Package,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
  UtensilsCrossed,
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

export default function AnalyticsPage({ onNavigate }) {
  const [report, setReport] = useState(null);
  const [products, setProducts] = useState([]);
  const [expiry, setExpiry] = useState(null);
  const [transactions, setTransactions] = useState([]);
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

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [repRes, prodRes, expRes, txRes, comboRes] = await Promise.all([
        api.getReportsOverview(),
        api.listProducts(),
        api.getExpirySummary(7),
        api.listTransactions(25),
        api.getRecipeCombos({ window_days: 7 }),
      ]);
      setReport(repRes);
      setProducts(prodRes);
      setExpiry(expRes);
      setTransactions(txRes);
      setCombosData(comboRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const reorderSummary = useMemo(() => {
    const lowProducts = products.filter((p) => p.total_stock <= p.reorder_level);
    const byCat = new Map();
    let totalRestockCost = 0;

    for (const p of lowProducts) {
      const deficit = Math.max(p.reorder_level * 2 - p.total_stock, p.reorder_level, 1);
      const estCost = deficit * Number(p.cost_price || 0);
      totalRestockCost += estCost;

      if (!byCat.has(p.category)) {
        byCat.set(p.category, { category: p.category, count: 0, estCost: 0 });
      }
      const entry = byCat.get(p.category);
      entry.count += 1;
      entry.estCost += estCost;
    }

    return {
      lowProducts,
      totalRestockCost: Math.round(totalRestockCost * 100) / 100,
      byCategory: Array.from(byCat.values()).sort((a, b) => b.count - a.count),
    };
  }, [products]);

  const comboTotals = useMemo(() => {
    const combos = combosData?.combos || [];
    let baselineProfit = 0;
    let comboProfit = 0;
    let lossAvoided = 0;
    const statusMap = {
      recommended: 0,
      pending_approval: 0,
      approved: 0,
      active: 0,
      rejected: 0,
      expired: 0,
    };
    for (const c of combos) {
      baselineProfit += Number(c.baseline_expected_profit || 0);
      comboProfit += Number(c.combo_expected_profit || 0);
      lossAvoided += Number(c.expected_expiry_loss_avoided || 0);
      if (statusMap[c.status] !== undefined) statusMap[c.status] += 1;
    }
    return {
      combos,
      baselineProfit,
      comboProfit,
      netBenefit: comboProfit - baselineProfit,
      lossAvoided,
      statusMap,
    };
  }, [combosData]);

  const kpis = report?.kpis;
  const grossPotentialMargin = kpis
    ? Math.max(0, kpis.total_retail_value - kpis.total_cost_value)
    : 0;
  const grossMarginPct =
    kpis && kpis.total_retail_value > 0
      ? ((grossPotentialMargin / kpis.total_retail_value) * 100).toFixed(1)
      : "0.0";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics & Financial Reports"
        subtitle="Verified inventory valuation, wastage exposure, recorded POS sales, reorder needs, and combo P&L comparisons."
        badge="Actual Database Metrics"
        actions={
          <>
            <button
              type="button"
              onClick={loadAnalytics}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exportingCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exportingCsv ? "Exporting..." : "Export Inventory CSV"}
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadAnalytics} />

      {loading ? (
        <LoadingSpinner label="Aggregating store analytics and financial reports..." />
      ) : !report ? (
        <EmptyState title="No analytics available" />
      ) : (
        <div className="space-y-6">
          {/* Top Financial Summary */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Retail Inventory Value"
              value={formatINR(kpis.total_retail_value)}
              hint={`Purchase cost ${formatINR(kpis.total_cost_value)} · ${grossMarginPct}% potential margin`}
              icon={IndianRupee}
              tone="emerald"
            />
            <StatCard
              label="Projected Wastage Exposure"
              value={formatINR(expiry?.summary?.projected_wastage_cost || 0)}
              hint={`${formatINR(expiry?.summary?.projected_wastage_retail || 0)} retail at risk (7d window)`}
              icon={TrendingDown}
              tone="rose"
            />
            <StatCard
              label="Recorded POS Sales"
              value={formatINR(kpis.recorded_revenue)}
              hint={`${kpis.transaction_count} recorded bill(s)`}
              icon={ShoppingCart}
              tone="blue"
            />
            <StatCard
              label="Est. Reorder Replenishment"
              value={formatINR(reorderSummary.totalRestockCost)}
              hint={`${reorderSummary.lowProducts.length} SKU(s) at or below reorder threshold`}
              icon={AlertTriangle}
              tone="amber"
            />
          </section>

          {/* Category Stock Distribution + Wastage Statistics */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Category-Wise Stock Distribution"
              subtitle="Live retail value & unit distribution across categories"
              icon={Package}
            >
              <HorizontalBarList
                items={report.category_breakdown.map((c) => ({
                  label: c.category,
                  value: c.retail_value,
                  subValue: `· ${c.sku_count} SKUs / ${c.total_units} units`,
                }))}
                formatValue={(v) => formatINR(v)}
                barClass="bg-emerald-600"
              />
            </SectionCard>

            <SectionCard
              title="Expiry Loss & Wastage Statistics (7-Day Window)"
              subtitle="Cost & retail impact across expired, near-expiry, and healthy batches"
              icon={TrendingDown}
            >
              {expiry && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                      <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                        Expired Loss
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-rose-800 dark:text-rose-200">
                        {formatINR(expiry.summary.expired_cost_loss)}
                      </p>
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        {expiry.summary.expired_batch_count} batch(es)
                      </p>
                    </div>
                    <div className="rounded-lg border border-orange-200 bg-orange-50/60 p-3 dark:border-orange-900 dark:bg-orange-950/30">
                      <p className="text-[11px] font-medium text-orange-700 dark:text-orange-300">
                        Projected Total
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-orange-800 dark:text-orange-200">
                        {formatINR(expiry.summary.projected_wastage_cost)}
                      </p>
                      <p className="text-[11px] text-orange-600 dark:text-orange-400">
                        {expiry.summary.near_expiry_batch_count} near-expiry
                      </p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        Healthy Batches
                      </p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
                        {expiry.summary.healthy_batch_count}
                      </p>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Beyond 7 days
                      </p>
                    </div>
                  </div>

                  <HorizontalBarList
                    items={[...expiry.expired_batches, ...expiry.near_expiry_batches]
                      .sort((a, b) => b.estimated_waste_cost - a.estimated_waste_cost)
                      .slice(0, 5)
                      .map((b) => ({
                        label: `${b.product_name} (${b.batch_code})`,
                        value: b.estimated_waste_cost,
                        subValue: `· ${b.expiry_label}`,
                        barClass: b.days_until_expiry < 0 ? "bg-rose-500" : "bg-orange-500",
                      }))}
                    formatValue={(v) => formatINR(v)}
                  />
                </div>
              )}
            </SectionCard>
          </div>

          {/* Recorded Sales History + Reorder Exposure */}
          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Recorded POS Sales Bills"
              subtitle="Actual customer basket totals stored in SQLite3 (not synthetic trends)"
              icon={ShoppingCart}
            >
              {transactions.length === 0 ? (
                <EmptyState title="No POS bills recorded yet" />
              ) : (
                <div className="space-y-4">
                  <div className="flex h-36 items-end gap-1.5 pt-2">
                    {transactions
                      .slice(0, 14)
                      .reverse()
                      .map((tx) => {
                        const maxTx = Math.max(
                          1,
                          ...transactions.slice(0, 14).map((t) => Number(t.total_amount || 0))
                        );
                        const pct = Math.max(10, Math.round((tx.total_amount / maxTx) * 100));
                        return (
                          <div
                            key={tx.id}
                            className="flex flex-1 flex-col items-center justify-end gap-1 h-full"
                            title={`${tx.transaction_code}: ${formatINR(tx.total_amount)} (${tx.product_names.length} items)`}
                          >
                            <div
                              className="w-full max-w-[26px] rounded-t bg-sky-500"
                              style={{ height: `${pct}%` }}
                            />
                            <span className="text-[9px] text-slate-400 tabular-nums">
                              {tx.transaction_code.replace("TX-", "")}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                    {transactions.slice(0, 6).map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {tx.transaction_code}
                          </span>
                          <span className="ml-2 text-slate-500">
                            {tx.product_names.length} item(s) · {formatDateIN(tx.created_at)}
                          </span>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatINR(tx.total_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Reorder Needs & Replenishment Exposure"
              subtitle="Products currently at or below configured reorder threshold"
              icon={AlertTriangle}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("products")}
                  className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Open Catalog →
                </button>
              }
            >
              {reorderSummary.lowProducts.length === 0 ? (
                <EmptyState
                  title="All SKUs adequately stocked"
                  description="No products are currently below their reorder level."
                />
              ) : (
                <div className="space-y-4">
                  <HorizontalBarList
                    items={reorderSummary.byCategory.map((c) => ({
                      label: `${c.category} (${c.count} SKU${c.count === 1 ? "" : "s"})`,
                      value: c.estCost,
                      barClass: "bg-orange-500",
                    }))}
                    formatValue={(v) => formatINR(v)}
                  />
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                    {reorderSummary.lowProducts.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {p.name}
                          </span>
                          <span className="ml-2 text-slate-500">
                            Stock: {p.total_stock} / Min: {p.reorder_level} {p.unit}
                          </span>
                        </div>
                        <StatusBadge
                          status={p.total_stock === 0 ? "out_of_stock" : "low_stock"}
                          label={p.total_stock === 0 ? "Out of Stock" : "Low Stock"}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SectionCard>
          </div>

          {/* Combo Performance & Profit/Loss Comparison */}
          <SectionCard
            title="Recipe Combo Performance & Profit/Loss Comparison"
            subtitle="Projected Scenario A (separate normal pricing) vs Scenario B (expiry-optimized recipe combos)"
            icon={UtensilsCrossed}
            action={
              <button
                type="button"
                onClick={() => onNavigate("recipes")}
                className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Open Combo Optimizer →
              </button>
            }
          >
            {comboTotals.combos.length === 0 ? (
              <EmptyState title="No recipe combo analyses generated yet" />
            ) : (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500">Scenario A Baseline Profit</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(comboTotals.baselineProfit)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      Scenario B Combo Profit
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
                      {formatINR(comboTotals.comboProfit)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3 dark:border-sky-900 dark:bg-sky-950/20">
                    <p className="text-[11px] text-sky-700 dark:text-sky-300">
                      Net Financial Improvement
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-sky-800 dark:text-sky-200">
                      +{formatINR(comboTotals.netBenefit)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-900 dark:bg-indigo-950/20">
                    <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                      Total Expiry Loss Avoided
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-indigo-800 dark:text-indigo-200">
                      {formatINR(comboTotals.lossAvoided)}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Combo Offer</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5 text-right">Discount</th>
                        <th className="px-3 py-2.5 text-right">Scenario A Profit</th>
                        <th className="px-3 py-2.5 text-right">Scenario B Profit</th>
                        <th className="px-3 py-2.5 text-right">Loss Avoided</th>
                        <th className="px-4 py-2.5 text-right">Net Benefit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {comboTotals.combos.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                            {c.combo_name}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge
                              status={c.status === "active" ? "active_offer" : c.status}
                              label={c.status.replace("_", " ")}
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-orange-700 dark:text-orange-400">
                            {c.discount_pct.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {formatINR(c.baseline_expected_profit)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatINR(c.combo_expected_profit)}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-indigo-700 dark:text-indigo-400">
                            {formatINR(c.expected_expiry_loss_avoided)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            +{formatINR(c.expected_financial_benefit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
