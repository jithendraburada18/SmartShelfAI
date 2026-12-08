import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  Package,
  Play,
  RefreshCw,
  Search,
  ShoppingBasket,
  Sparkles,
  UtensilsCrossed,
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
  SuccessBanner,
} from "../components/UiStates";
import { formatDateIN, formatINR } from "../utils/format";

export default function RecommendationsPage({ onNavigate }) {
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState("");
  const [query, setQuery] = useState("");
  const [activeSection, setActiveSection] = useState("all"); // all | expiry | reorder | basket | recipes

  const [semanticData, setSemanticData] = useState(null);
  const [expiryData, setExpiryData] = useState(null);
  const [basketData, setBasketData] = useState(null);
  const [combosData, setCombosData] = useState(null);

  const [loading, setLoading] = useState(true);
  const [runningAgent, setRunningAgent] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadAllIntelligence = useCallback(async (pid = "", q = "") => {
    setLoading(true);
    setError("");
    try {
      const [prodList, semRes, expRes, mbaRes, comboRes] = await Promise.all([
        api.listProducts(),
        api.getRecommendations({
          product_id: pid ? Number(pid) : null,
          query: q,
          limit: 6,
        }),
        api.getExpirySummary(7),
        api.getBasketRules({ algorithm: "fpgrowth", min_support: 0.15, min_confidence: 0.5 }),
        api.getRecipeCombos({ window_days: 3 }),
      ]);
      setProducts(prodList);
      setSemanticData(semRes);
      setExpiryData(expRes);
      setBasketData(mbaRes);
      setCombosData(comboRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllIntelligence("", "");
  }, [loadAllIntelligence]);

  const handleQuerySubmit = (e) => {
    e.preventDefault();
    loadAllIntelligence(productId, query);
  };

  const handleComboAction = async (combo, nextStatus) => {
    setError("");
    try {
      const updated = await api.updateRecipeCombo(combo.id, { status: nextStatus });
      setSuccess(`Combo "${updated.combo_name}" updated to ${updated.status.replace("_", " ")}.`);
      const comboRes = await api.getRecipeCombos({ window_days: 3 });
      setCombosData(comboRes);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRunRestockAgent = async () => {
    setRunningAgent(true);
    setError("");
    try {
      const res = await api.runAgentWorkflow({
        workflow: "restock_planner",
        threshold_days: 3,
        auto_create_alerts: true,
      });
      setSuccess(res.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunningAgent(false);
    }
  };

  const lowStockItems = useMemo(() => {
    return products
      .filter((p) => p.total_stock <= p.reorder_level)
      .map((p) => {
        const orderQty = Math.max(p.reorder_level * 2 - p.total_stock, p.reorder_level, 1);
        const estCost = round2(orderQty * Number(p.cost_price || 0));
        return { ...p, orderQty, estCost };
      })
      .sort((a, b) => a.total_stock - b.total_stock);
  }, [products]);

  const expiryBatches = useMemo(() => {
    if (!expiryData) return [];
    return [...expiryData.expired_batches, ...expiryData.near_expiry_batches].slice(0, 6);
  }, [expiryData]);

  const basketRules = basketData?.rules?.slice(0, 6) || [];
  const recipeCombos = combosData?.combos?.slice(0, 6) || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Store Intelligence & Recommendations"
        subtitle="Unified decision hub separating Expiry Intelligence, Reorder Intelligence, FP-Growth Market Basket Analysis, and Recipe Combo Optimization."
        badge={semanticData ? `Engine: ${semanticData.semantic_backend}` : undefined}
        actions={
          <button
            type="button"
            onClick={() => loadAllIntelligence(productId, query)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh All
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={() => loadAllIntelligence(productId, query)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      {/* Top Intelligence Summary */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="A. Expiry Actions"
          value={expiryBatches.length}
          hint={`${formatINR(expiryData?.summary?.projected_wastage_cost || 0)} wastage at risk`}
          icon={Clock}
          tone="amber"
          active={activeSection === "expiry"}
          onClick={() => setActiveSection(activeSection === "expiry" ? "all" : "expiry")}
        />
        <StatCard
          label="B. Reorder Alerts"
          value={lowStockItems.length}
          hint="SKUs at or below reorder level"
          icon={Package}
          tone="rose"
          active={activeSection === "reorder"}
          onClick={() => setActiveSection(activeSection === "reorder" ? "all" : "reorder")}
        />
        <StatCard
          label="C. Basket Rules"
          value={basketData?.rules?.length || 0}
          hint="FP-Growth association rules"
          icon={ShoppingBasket}
          tone="blue"
          active={activeSection === "basket"}
          onClick={() => setActiveSection(activeSection === "basket" ? "all" : "basket")}
        />
        <StatCard
          label="D. Recipe Combos"
          value={combosData?.summary?.recommended_combos || 0}
          hint={`${formatINR(combosData?.summary?.estimated_expiry_loss_avoided || 0)} loss avoided`}
          icon={UtensilsCrossed}
          tone="emerald"
          active={activeSection === "recipes"}
          onClick={() => setActiveSection(activeSection === "recipes" ? "all" : "recipes")}
        />
      </section>

      {/* Section Filter Pills + Semantic Store Query */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "All Sections" },
            { id: "expiry", label: "A. Expiry Intelligence" },
            { id: "reorder", label: "B. Reorder Intelligence" },
            { id: "basket", label: "C. Market Basket (FP-Growth)" },
            { id: "recipes", label: "D. Recipe Combo Optimization" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                activeSection === tab.id
                  ? "bg-slate-900 text-white dark:bg-emerald-600"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleQuerySubmit} className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-4 dark:border-slate-800">
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            aria-label="Filter semantic recommendations by product"
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Any Store Product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Semantic query (e.g. 'idli sambar breakfast', 'evening tea', 'mango season')..."
              className="h-9 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-xs dark:border-slate-700"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Run Semantic Match
          </button>
        </form>
      </section>

      {loading ? (
        <LoadingSpinner label="Running AI recommendation pipelines across inventory, basket, and recipes..." />
      ) : (
        <div className="space-y-6">
          {/* Semantic Combined Match Strip (if query or product filter active) */}
          {(query.trim() || productId) && semanticData?.recommendations?.length > 0 && (
            <SectionCard
              title="Matched Store Priority Items"
              subtitle={`Top ${semanticData.recommendations.length} results using ${semanticData.semantic_backend}`}
              icon={Sparkles}
            >
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {semanticData.recommendations.map((rec) => (
                  <div
                    key={rec.product_id}
                    className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[11px] text-slate-400">{rec.sku}</span>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {rec.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {rec.category} · {formatINR(rec.unit_price)} · {rec.total_stock} left
                        </p>
                      </div>
                      <StatusBadge status="recommended" label={`Score ${rec.score.toFixed(1)}`} />
                    </div>
                    <ul className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      {rec.reasons.map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {/* SECTION A: Expiry Intelligence */}
          {(activeSection === "all" || activeSection === "expiry") && (
            <SectionCard
              title="A. Expiry Intelligence"
              subtitle="Near-expiry & expired batches prioritized by FEFO urgency with suggested markdown actions"
              icon={Clock}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("expiry")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Expiry Monitor <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              {expiryBatches.length === 0 ? (
                <EmptyState title="No urgent expiry recommendations" />
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {expiryBatches.map((b) => {
                    const isExpired = b.days_until_expiry < 0;
                    const priority =
                      isExpired || b.days_until_expiry <= 1 ? "Critical" : "High";
                    return (
                      <div
                        key={b.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-950/60 dark:text-orange-300">
                              Expiry Intelligence
                            </span>
                            <StatusBadge
                              status={isExpired ? "expired" : "critical"}
                              label={`Priority: ${priority}`}
                            />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {b.product_name}
                            </h3>
                            <p className="text-xs text-slate-500">
                              Batch <span className="font-mono">{b.batch_code}</span> · {b.quantity}{" "}
                              {b.unit} · Exp {formatDateIN(b.expiry_date)}
                            </p>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            {isExpired
                              ? "Batch has passed expiry. Remove from sale immediately and log disposal."
                              : `${b.expiry_label}. Apply ${b.suggested_discount_pct}% markdown or move to front-shelf FEFO display.`}
                          </p>
                          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                            <span className="text-slate-500">Est. Waste Risk</span>
                            <span className="font-bold tabular-nums text-rose-700 dark:text-rose-400">
                              {formatINR(b.estimated_waste_cost)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                          <span className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                            {isExpired ? "Action: Dispose" : `Suggest ${b.suggested_discount_pct}% OFF`}
                          </span>
                          <button
                            type="button"
                            onClick={() => onNavigate("inventory")}
                            className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                          >
                            Manage Batch
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          )}

          {/* SECTION B: Reorder Intelligence */}
          {(activeSection === "all" || activeSection === "reorder") && (
            <SectionCard
              title="B. Reorder Intelligence"
              subtitle="Products below configured reorder thresholds with suggested replenishment quantities"
              icon={Package}
              action={
                <button
                  type="button"
                  disabled={runningAgent}
                  onClick={handleRunRestockAgent}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 dark:bg-emerald-600"
                >
                  <Play className="h-3 w-3" />
                  {runningAgent ? "Running..." : "Run Restock Planner"}
                </button>
              }
            >
              {lowStockItems.length === 0 ? (
                <EmptyState title="All SKUs are above reorder levels" />
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {lowStockItems.slice(0, 6).map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            Reorder Intelligence
                          </span>
                          <StatusBadge
                            status={p.total_stock === 0 ? "out_of_stock" : "low_stock"}
                            label={p.total_stock === 0 ? "Out of Stock" : "Low Stock"}
                          />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {p.name}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {p.sku} · {p.category}
                          </p>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Current stock is{" "}
                          <strong className="tabular-nums">
                            {p.total_stock} {p.unit}
                          </strong>{" "}
                          vs reorder threshold{" "}
                          <strong className="tabular-nums">
                            {p.reorder_level} {p.unit}
                          </strong>
                          . Order {p.orderQty} {p.unit} to restore safety buffer.
                        </p>
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                          <span className="text-slate-500">Est. Replenishment Cost</span>
                          <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatINR(p.estCost)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          Order +{p.orderQty} {p.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => onNavigate("inventory")}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          Receive Stock
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* SECTION C: Market Basket Analysis (FP-Growth — Strictly Separate) */}
          {(activeSection === "all" || activeSection === "basket") && (
            <SectionCard
              title="C. Market Basket Analysis (FP-Growth)"
              subtitle={`Customer purchase co-occurrence rules from ${basketData?.transaction_count || 0} POS bills (separate from Recipe Pairing)`}
              icon={ShoppingBasket}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("basket")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Open Basket Analyzer <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              {basketRules.length === 0 ? (
                <EmptyState title="No association rules met current support/confidence thresholds" />
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {basketRules.map((rule, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                            FP-Growth Association
                          </span>
                          <StatusBadge status="info" label={`${rule.lift.toFixed(2)}x Lift`} />
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {rule.antecedents.join(" + ")}{" "}
                          <span className="text-emerald-600">→</span>{" "}
                          {rule.consequents.join(" + ")}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Customers buying {rule.antecedents.join(", ")} purchase{" "}
                          {rule.consequents.join(", ")} together in{" "}
                          <strong>{(rule.confidence * 100).toFixed(0)}%</strong> of matching bills.
                        </p>
                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-[11px] tabular-nums dark:bg-slate-800/60">
                          <div>
                            <span className="block text-slate-400">Support</span>
                            <strong className="text-slate-800 dark:text-slate-200">
                              {(rule.support * 100).toFixed(1)}%
                            </strong>
                          </div>
                          <div>
                            <span className="block text-slate-400">Confidence</span>
                            <strong className="text-slate-800 dark:text-slate-200">
                              {(rule.confidence * 100).toFixed(1)}%
                            </strong>
                          </div>
                          <div>
                            <span className="block text-slate-400">Lift</span>
                            <strong className="text-sky-700 dark:text-sky-400">
                              {rule.lift.toFixed(2)}x
                            </strong>
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 flex justify-end border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => onNavigate("basket")}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          Tune Thresholds
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* SECTION D: Recipe-Based Combo Optimization */}
          {(activeSection === "all" || activeSection === "recipes") && (
            <SectionCard
              title="D. Recipe-Based Combo Optimization"
              subtitle="Expiry-driven culinary bundles evaluated via Scenario A vs Scenario B profit & loss optimization"
              icon={UtensilsCrossed}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate("recipes")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Full Combo Optimizer <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              {recipeCombos.length === 0 ? (
                <EmptyState title="No recipe-based combo offers available right now" />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {recipeCombos.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Recipe Combo Optimization
                          </span>
                          <StatusBadge
                            status={c.status === "active" ? "active_offer" : c.status}
                            label={c.status.replace("_", " ")}
                          />
                        </div>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {c.combo_name}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {c.items.map((i) => `${i.product_name} (${i.quantity} ${i.unit})`).join(" + ")}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                              {formatINR(c.effective_combo_price)}
                            </p>
                            <p className="text-[11px] text-orange-600 font-semibold">
                              {c.discount_pct.toFixed(1)}% OFF
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {c.recommendation_reason}
                        </p>
                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-xs tabular-nums dark:bg-slate-800/60">
                          <div>
                            <span className="block text-[10px] text-slate-400">Profit / Combo</span>
                            <strong className="text-emerald-700 dark:text-emerald-400">
                              +{formatINR(c.expected_profit)}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-400">Loss Avoided</span>
                            <strong className="text-indigo-700 dark:text-indigo-400">
                              {formatINR(c.expected_expiry_loss_avoided)}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-[10px] text-slate-400">Net Benefit</span>
                            <strong className="text-slate-900 dark:text-slate-100">
                              +{formatINR(c.expected_financial_benefit)}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => onNavigate("recipes")}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          View Details
                        </button>
                        <div className="flex items-center gap-1.5">
                          {(c.status === "recommended" || c.status === "pending_approval") && (
                            <button
                              type="button"
                              onClick={() => handleComboAction(c, "approved")}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white hover:bg-sky-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          )}
                          {c.status === "approved" && (
                            <button
                              type="button"
                              onClick={() => handleComboAction(c, "active")}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <Play className="h-3.5 w-3.5" />
                              Activate Offer
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* General Store Guidance */}
          {semanticData?.illustrative_tips?.length > 0 && (
            <SectionCard
              title="Store Merchandising Notes"
              subtitle="General operational tips for Vijayawada grocery retail"
              icon={Lightbulb}
            >
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {semanticData.illustrative_tips.map((tip, i) => (
                  <li key={i}>• {tip}</li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
