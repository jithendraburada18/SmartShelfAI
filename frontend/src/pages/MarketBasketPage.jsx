import React, { useCallback, useEffect, useState } from "react";
import { Info, Plus, Receipt, ShoppingBasket } from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  PageHeader,
  SectionCard,
  StatusBadge,
  SuccessBanner,
} from "../components/UiStates";
import { formatINR } from "../utils/format";

export default function MarketBasketPage() {
  const [algorithm, setAlgorithm] = useState("fpgrowth");
  const [minSupport, setMinSupport] = useState(0.15);
  const [minConfidence, setMinConfidence] = useState(0.5);
  const [analysis, setAnalysis] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [rulesRes, txRes, prodRes] = await Promise.all([
        api.getBasketRules({
          algorithm,
          min_support: minSupport,
          min_confidence: minConfidence,
        }),
        api.listTransactions(12),
        api.listProducts(),
      ]);
      setAnalysis(rulesRes);
      setTransactions(txRes);
      setProducts(prodRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [algorithm, minSupport, minConfidence]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleProduct = (pid) => {
    setSelectedIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleRecordBasket = async (e) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      setError("Select at least 1 product to record a customer bill.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const tx = await api.recordTransaction(selectedIds);
      setSuccess(`Recorded bill ${tx.transaction_code} (${formatINR(tx.total_amount)}).`);
      setSelectedIds([]);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Market Basket AI (FP-Growth / Apriori)"
        subtitle="Discover customer co-purchase rules from POS bills (separate from expiry-based Recipe Combo Optimization)."
        badge={algorithm === "fpgrowth" ? "FP-Growth" : "Apriori"}
      />

      <div className="grid gap-3 rounded-xl border border-sky-200/80 bg-sky-50/50 p-4 text-xs text-slate-700 sm:grid-cols-3 dark:border-sky-900/60 dark:bg-sky-950/25 dark:text-slate-300">
        <div className="flex gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <p>
            <strong className="text-slate-900 dark:text-slate-100">Support:</strong> Share of all
            customer bills containing the itemset together.
          </p>
        </div>
        <div className="flex gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <p>
            <strong className="text-slate-900 dark:text-slate-100">Confidence:</strong> Likelihood
            that a customer buying the antecedent also adds the consequent.
          </p>
        </div>
        <div className="flex gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <p>
            <strong className="text-slate-900 dark:text-slate-100">Lift:</strong> Values above
            1.0x confirm genuine co-purchase affinity beyond random chance.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onRetry={loadData} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      <section className="grid gap-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Analysis Algorithm
          </label>
          <select
            value={algorithm}
            onChange={(e) => setAlgorithm(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="fpgrowth">FP-Growth (Fast)</option>
            <option value="apriori">Apriori</option>
          </select>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Min Support: {(minSupport * 100).toFixed(0)}%
          </label>
          <input
            type="range"
            min="0.05"
            max="0.50"
            step="0.05"
            value={minSupport}
            onChange={(e) => setMinSupport(Number(e.target.value))}
            className="mt-2 w-full accent-emerald-600"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Min Confidence: {(minConfidence * 100).toFixed(0)}%
          </label>
          <input
            type="range"
            min="0.20"
            max="0.95"
            step="0.05"
            value={minConfidence}
            onChange={(e) => setMinConfidence(Number(e.target.value))}
            className="mt-2 w-full accent-emerald-600"
          />
        </div>
      </section>

      {loading ? (
        <LoadingSpinner label="Computing association rules from POS bills..." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            <SectionCard
              title={`Association Rules (${analysis?.rules?.length || 0})`}
              subtitle={`${analysis?.transaction_count || 0} POS bills analyzed`}
              icon={ShoppingBasket}
              noPadding
            >
              {!analysis?.rules?.length ? (
                <div className="p-6">
                  <EmptyState
                    title="No combinations met the current thresholds"
                    description="Lower Min Support or Min Confidence to inspect weaker pairs."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <tr>
                        <th className="py-3 pl-4 pr-3">If Customer Buys</th>
                        <th className="px-3 py-3">Also Buys</th>
                        <th className="px-3 py-3 text-right">Support</th>
                        <th className="px-3 py-3 text-right">Confidence</th>
                        <th className="py-3 pl-3 pr-4 text-right">Lift</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {analysis.rules.map((r, i) => (
                        <tr key={i} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3 pl-4 pr-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                            {r.antecedents.join(", ")}
                          </td>
                          <td className="px-3 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {r.consequents.join(", ")}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right text-xs tabular-nums text-slate-700 dark:text-slate-300">
                            {(r.support * 100).toFixed(1)}%
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right text-xs tabular-nums text-slate-700 dark:text-slate-300">
                            {(r.confidence * 100).toFixed(0)}%
                          </td>
                          <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right">
                            <StatusBadge status="info" label={`${r.lift.toFixed(2)}x`} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>

          <div className="min-w-0 space-y-6">
            <SectionCard title="Record Customer Bill (POS)" icon={Plus}>
              <form onSubmit={handleRecordBasket}>
                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {products.map((p) => (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(p.id)}
                          onChange={() => toggleProduct(p.id)}
                          className="rounded border-slate-300 text-emerald-600 dark:border-slate-600"
                        />
                        {p.name}
                      </span>
                      <span className="tabular-nums text-slate-400">
                        {formatINR(p.unit_price)}
                      </span>
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-4 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {submitting ? "Saving..." : `Save Bill (${selectedIds.length} items)`}
                </button>
              </form>
            </SectionCard>

            <SectionCard title="Recent Customer Bills" icon={Receipt}>
              <div className="space-y-2">
                {transactions.slice(0, 6).map((tx) => (
                  <div
                    key={tx.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="flex justify-between font-semibold text-slate-800 dark:text-slate-100">
                      <span className="font-mono">{tx.transaction_code}</span>
                      <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatINR(tx.total_amount)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                      {tx.product_names.join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}
