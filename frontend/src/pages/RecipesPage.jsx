import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChefHat,
  Clock,
  Eye,
  IndianRupee,
  Layers,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  ModalDialog,
  PageHeader,
  StatCard,
  SuccessBanner,
} from "../components/UiStates";
import { formatDateIN, formatINR, INDIAN_UNITS } from "../utils/format";

const STATUS_META = {
  recommended: {
    label: "Recommended",
    badgeClass:
      "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-indigo-800",
    dotClass: "bg-indigo-500",
  },
  pending_approval: {
    label: "Pending Approval",
    badgeClass:
      "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800",
    dotClass: "bg-amber-500",
  },
  approved: {
    label: "Approved",
    badgeClass:
      "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:ring-sky-800",
    dotClass: "bg-sky-500",
  },
  active: {
    label: "Active",
    badgeClass:
      "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800",
    dotClass: "bg-emerald-500",
  },
  rejected: {
    label: "Rejected",
    badgeClass:
      "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
    dotClass: "bg-slate-400",
  },
  expired: {
    label: "Expired",
    badgeClass:
      "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800",
    dotClass: "bg-rose-500",
  },
};

function ComboStatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.recommended;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}

function ModalShell({ title, subtitle, onClose, maxWidth = "max-w-2xl", children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export default function RecipesPage() {
  const [activeTab, setActiveTab] = useState("combos"); // "combos" | "recipes"
  const [windowDays, setWindowDays] = useState(3);
  const [statusFilter, setStatusFilter] = useState("all");

  const [combosData, setCombosData] = useState(null);
  const [recipes, setRecipes] = useState([]);
  const [products, setProducts] = useState([]);
  const [filterPid, setFilterPid] = useState("");
  const [pairings, setPairings] = useState(null);

  const [loading, setLoading] = useState(true);
  const [optimizing, setOptimizing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Combo modals
  const [detailCombo, setDetailCombo] = useState(null);
  const [editCombo, setEditCombo] = useState(null);
  const [editComboForm, setEditComboForm] = useState({
    combo_name: "",
    custom_combo_price: "",
    status: "recommended",
    notes: "",
  });
  const [editComboError, setEditComboError] = useState("");
  const [savingCombo, setSavingCombo] = useState(false);

  // Recipe admin CRUD modals
  const [showRecipeModal, setShowRecipeModal] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState(null);
  const [recipeForm, setRecipeForm] = useState({
    name: "",
    cuisine: "Andhra",
    prep_time_minutes: "15",
    description: "",
    instructions: "",
    ingredients: [],
  });
  const [recipeFormError, setRecipeFormError] = useState("");
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [deleteRecipeTarget, setDeleteRecipeTarget] = useState(null);
  const [deletingRecipe, setDeletingRecipe] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [comboRes, recList, prodList] = await Promise.all([
        api.getRecipeCombos({ window_days: windowDays, status: "all" }),
        api.listRecipes(filterPid ? Number(filterPid) : null),
        api.listProducts(),
      ]);
      setCombosData(comboRes);
      setRecipes(recList);
      setProducts(prodList);

      if (filterPid) {
        const pairRes = await api.getRecipePairings(Number(filterPid));
        setPairings(pairRes);
      } else {
        setPairings(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [windowDays, filterPid]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRegenerateCombos = async () => {
    setOptimizing(true);
    setError("");
    try {
      const res = await api.generateRecipeCombos(windowDays);
      setCombosData(res);
      setSuccess(
        `Evaluated ${res.summary.expiry_risk_products} expiry-risk product(s) and generated ${res.summary.potential_recipe_combos} combo candidate(s).`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setOptimizing(false);
    }
  };

  const handleComboStatusChange = async (combo, nextStatus) => {
    setError("");
    try {
      const updated = await api.updateRecipeCombo(combo.id, { status: nextStatus });
      const label = STATUS_META[updated.status]?.label || updated.status;
      setSuccess(`${updated.combo_name} marked as ${label}.`);
      if (detailCombo?.id === updated.id) {
        setDetailCombo(updated);
      }
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const openEditComboModal = (combo) => {
    setEditCombo(combo);
    setEditComboForm({
      combo_name: combo.combo_name,
      custom_combo_price: String(combo.effective_combo_price),
      status: combo.status === "expired" ? "recommended" : combo.status,
      notes: combo.notes || "",
    });
    setEditComboError("");
  };

  const handleSaveEditCombo = async (e) => {
    e.preventDefault();
    if (!editCombo) return;
    const price = Number(editComboForm.custom_combo_price);
    if (editComboForm.combo_name.trim().length < 2) {
      return setEditComboError("Combo name must be at least 2 characters.");
    }
    if (Number.isNaN(price) || price <= editCombo.total_cost) {
      return setEditComboError(
        `Combo price must exceed total cost (${formatINR(editCombo.total_cost)}).`
      );
    }
    if (price > editCombo.normal_selling_price) {
      return setEditComboError(
        `Combo price cannot exceed normal selling price (${formatINR(editCombo.normal_selling_price)}).`
      );
    }

    setSavingCombo(true);
    setEditComboError("");
    try {
      const payload = {
        combo_name: editComboForm.combo_name.trim(),
        custom_combo_price: price,
        notes: editComboForm.notes.trim(),
      };
      if (editComboForm.status !== editCombo.status && editCombo.status !== "expired") {
        payload.status = editComboForm.status;
      }
      const updated = await api.updateRecipeCombo(editCombo.id, payload);
      setSuccess(`Updated combo "${updated.combo_name}".`);
      setEditCombo(null);
      if (detailCombo?.id === updated.id) {
        setDetailCombo(updated);
      }
      await loadAll();
    } catch (err) {
      setEditComboError(err.message);
    } finally {
      setSavingCombo(false);
    }
  };

  // --- Recipe Database CRUD handlers ---
  const createEmptyIngredientRow = () => {
    const first = products[0];
    return {
      product_id: first ? String(first.id) : "",
      quantity_required: "1",
      unit: first?.unit || "Packet",
      is_optional: false,
      alternative_product_ids: [],
    };
  };

  const openCreateRecipeModal = () => {
    setEditingRecipeId(null);
    setRecipeForm({
      name: "",
      cuisine: "Andhra",
      prep_time_minutes: "15",
      description: "",
      instructions: "",
      ingredients: products.length ? [createEmptyIngredientRow()] : [],
    });
    setRecipeFormError("");
    setShowRecipeModal(true);
  };

  const openEditRecipeModal = (rec) => {
    setEditingRecipeId(rec.id);
    setRecipeForm({
      name: rec.name,
      cuisine: rec.cuisine,
      prep_time_minutes: String(rec.prep_time_minutes),
      description: rec.description || "",
      instructions: rec.instructions || "",
      ingredients: rec.ingredients.map((ing) => ({
        product_id: String(ing.product_id),
        quantity_required: String(ing.quantity_required),
        unit: ing.unit,
        is_optional: Boolean(ing.is_optional),
        alternative_product_ids: ing.alternative_product_ids || [],
      })),
    });
    setRecipeFormError("");
    setShowRecipeModal(true);
  };

  const updateIngredientRow = (index, patch) => {
    setRecipeForm((prev) => {
      const next = [...prev.ingredients];
      next[index] = { ...next[index], ...patch };
      return { ...prev, ingredients: next };
    });
  };

  const toggleAlternativeProduct = (rowIndex, altPid) => {
    setRecipeForm((prev) => {
      const next = [...prev.ingredients];
      const currentAlts = next[rowIndex].alternative_product_ids || [];
      next[rowIndex] = {
        ...next[rowIndex],
        alternative_product_ids: currentAlts.includes(altPid)
          ? currentAlts.filter((id) => id !== altPid)
          : [...currentAlts, altPid],
      };
      return { ...prev, ingredients: next };
    });
  };

  const handleSaveRecipe = async (e) => {
    e.preventDefault();
    if (recipeForm.name.trim().length < 2) {
      return setRecipeFormError("Recipe name must be at least 2 characters.");
    }
    if (Number(recipeForm.prep_time_minutes) <= 0) {
      return setRecipeFormError("Prep time must be greater than 0.");
    }
    if (recipeForm.ingredients.length === 0) {
      return setRecipeFormError("Add at least 1 ingredient.");
    }
    const chosenIds = recipeForm.ingredients.map((i) => Number(i.product_id));
    if (chosenIds.some((id) => !id)) {
      return setRecipeFormError("Select a valid product for every ingredient row.");
    }
    if (new Set(chosenIds).size !== chosenIds.length) {
      return setRecipeFormError("Each ingredient product can only appear once per recipe.");
    }
    if (recipeForm.ingredients.some((i) => Number(i.quantity_required) <= 0)) {
      return setRecipeFormError("Every ingredient quantity must be greater than 0.");
    }

    const payload = {
      name: recipeForm.name.trim(),
      cuisine: recipeForm.cuisine.trim() || "Andhra",
      prep_time_minutes: Number(recipeForm.prep_time_minutes) || 15,
      description: recipeForm.description.trim(),
      instructions: recipeForm.instructions.trim(),
      ingredients: recipeForm.ingredients.map((i) => ({
        product_id: Number(i.product_id),
        quantity_required: Number(i.quantity_required),
        unit: i.unit.trim() || "unit",
        is_optional: Boolean(i.is_optional),
        alternative_product_ids: (i.alternative_product_ids || []).filter(
          (pid) => pid !== Number(i.product_id)
        ),
      })),
    };

    setSavingRecipe(true);
    setRecipeFormError("");
    try {
      if (editingRecipeId) {
        await api.updateRecipe(editingRecipeId, payload);
        setSuccess(`Updated recipe "${payload.name}".`);
      } else {
        await api.createRecipe(payload);
        setSuccess(`Created recipe "${payload.name}".`);
      }
      setShowRecipeModal(false);
      await api.generateRecipeCombos(windowDays);
      await loadAll();
    } catch (err) {
      setRecipeFormError(err.message);
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleConfirmDeleteRecipe = async () => {
    if (!deleteRecipeTarget) return;
    setDeletingRecipe(true);
    setError("");
    try {
      await api.deleteRecipe(deleteRecipeTarget.id);
      setSuccess(`Deleted recipe "${deleteRecipeTarget.name}".`);
      setDeleteRecipeTarget(null);
      await loadAll();
    } catch (err) {
      setError(err.message);
      setDeleteRecipeTarget(null);
    } finally {
      setDeletingRecipe(false);
    }
  };

  const allCombos = combosData?.combos || [];
  const filteredCombos = useMemo(() => {
    if (statusFilter === "all") return allCombos;
    return allCombos.filter((c) => c.status === statusFilter);
  }, [allCombos, statusFilter]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: allCombos.length,
      recommended: 0,
      pending_approval: 0,
      approved: 0,
      active: 0,
      rejected: 0,
      expired: 0,
    };
    for (const c of allCombos) {
      if (counts[c.status] !== undefined) counts[c.status] += 1;
    }
    return counts;
  }, [allCombos]);

  const summary = combosData?.summary || {
    expiry_risk_products: 0,
    potential_recipe_combos: 0,
    recommended_combos: 0,
    estimated_expiry_loss_avoided: 0,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expiry-Based Recipe Combo Optimization"
        subtitle="Convert near-expiry stock into profitable recipe combos with Scenario A vs B profit & loss optimization."
        actions={
          <>
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">
              <Clock className="h-3.5 w-3.5 text-orange-500" />
              <span className="text-slate-500 dark:text-slate-400">Expiry window:</span>
              <select
                value={windowDays}
                onChange={(e) => setWindowDays(Number(e.target.value))}
                aria-label="Expiry window days"
                className="bg-transparent font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
              >
                <option value={1}>1 day</option>
                <option value={2}>2 days</option>
                <option value={3}>3 days</option>
                <option value={7}>7 days</option>
              </select>
            </div>
            <button
              type="button"
              disabled={optimizing}
              onClick={handleRegenerateCombos}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${optimizing ? "animate-spin" : ""}`} />
              {optimizing ? "Optimizing..." : "Optimize Combos"}
            </button>
            <button
              type="button"
              onClick={openCreateRecipeModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 dark:hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              Add Recipe
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadAll} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      {/* 4 Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Expiry-Risk Products"
          value={summary.expiry_risk_products}
          hint={`Expiring within ${windowDays} day(s) · Non-expired only`}
          icon={AlertTriangle}
          tone="amber"
        />
        <StatCard
          label="Potential Recipe Combos"
          value={summary.potential_recipe_combos}
          hint="Stock & batch availability verified"
          icon={Layers}
          tone="indigo"
        />
        <StatCard
          label="Recommended Combos"
          value={summary.recommended_combos}
          hint="Beat baseline separate sales"
          icon={Sparkles}
          tone="emerald"
        />
        <StatCard
          label="Estimated Expiry Loss Avoided"
          value={formatINR(summary.estimated_expiry_loss_avoided)}
          hint="Projected waste cost prevented"
          icon={IndianRupee}
          tone="emerald"
        />
      </section>

      {/* Main View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab("combos")}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === "combos"
                ? "bg-emerald-600 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Combo Recommendations ({allCombos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("recipes")}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === "recipes"
                ? "bg-emerald-600 text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            }`}
          >
            Recipe Database ({recipes.length})
          </button>
        </div>

        {activeTab === "combos" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: "All" },
              { id: "recommended", label: "Recommended" },
              { id: "pending_approval", label: "Pending Approval" },
              { id: "approved", label: "Approved" },
              { id: "active", label: "Active" },
              { id: "rejected", label: "Rejected" },
              { id: "expired", label: "Expired" },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-slate-900 text-white dark:bg-emerald-600"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-nums opacity-80">{statusCounts[tab.id]}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <LoadingSpinner label="Analyzing batch expiry dates, sales velocity, and recipe combos..." />
      ) : activeTab === "combos" ? (
        filteredCombos.length === 0 ? (
          <EmptyState
            title="No recipe combos match this filter"
            description="Try expanding the expiry window to 7 days, clicking Optimize Combos, or switching status filters."
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {filteredCombos.map((combo) => (
              <article
                key={combo.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <ComboStatusBadge status={combo.status} />
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <ChefHat className="h-3 w-3" />
                          {combo.recipe_name}
                        </span>
                      </div>
                      <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                        {combo.combo_name}
                      </h3>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="inline-flex rounded-lg bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-800">
                        {combo.discount_pct.toFixed(1)}% OFF
                      </span>
                      <p className="mt-1 text-xs text-slate-400 line-through tabular-nums">
                        {formatINR(combo.normal_selling_price)}
                      </p>
                      <p className="text-xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {formatINR(combo.effective_combo_price)}
                      </p>
                    </div>
                  </div>

                  {/* Included Products & Expiry Dates */}
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Included Products & Batch Expiry
                    </p>
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/60 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/40">
                      {combo.items.map((item) => (
                        <div
                          key={`${item.product_id}-${item.batch_id}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                item.is_expiry_risk ? "bg-orange-500" : "bg-emerald-500"
                              }`}
                            />
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {item.product_name}
                            </span>
                            <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                              {item.quantity} {item.unit}
                            </span>
                            {item.is_alternative_used && (
                              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                                Approved Alt
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span className="text-slate-500 dark:text-slate-400">
                              Exp: {formatDateIN(item.expiry_date)}
                            </span>
                            <span
                              className={`font-semibold ${
                                item.is_expiry_risk
                                  ? "text-orange-700 dark:text-orange-400"
                                  : "text-emerald-700 dark:text-emerald-400"
                              }`}
                            >
                              {item.days_until_expiry === 0
                                ? "Today"
                                : `${item.days_until_expiry}d left`}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Profit & Loss Financial Grid */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Cost</p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(combo.total_cost)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Normal Price</p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(combo.normal_selling_price)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Combo Price</p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatINR(combo.effective_combo_price)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Expected Profit
                      </p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{formatINR(combo.expected_profit)}/combo
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Loss Avoided
                      </p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {formatINR(combo.expected_expiry_loss_avoided)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Net Benefit (vs Sep.)
                      </p>
                      <p
                        className={`mt-0.5 text-sm font-bold tabular-nums ${
                          combo.expected_financial_benefit >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {combo.expected_financial_benefit >= 0 ? "+" : ""}
                        {formatINR(combo.expected_financial_benefit)}
                      </p>
                    </div>
                  </div>

                  {/* AI Recommendation Reason */}
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-xs leading-relaxed text-slate-700 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-slate-200">
                    <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                      AI Recommendation Reason:{" "}
                    </span>
                    {combo.recommendation_reason}
                  </div>
                </div>

                {/* Action Bar */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDetailCombo(combo)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View Details
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {combo.status !== "expired" && (
                      <button
                        type="button"
                        onClick={() => openEditComboModal(combo)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    )}

                    {(combo.status === "recommended" || combo.status === "pending_approval") && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleComboStatusChange(combo, "rejected")}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleComboStatusChange(combo, "approved")}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                      </>
                    )}

                    {combo.status === "approved" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleComboStatusChange(combo, "rejected")}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleComboStatusChange(combo, "active")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Activate Offer
                        </button>
                      </>
                    )}

                    {combo.status === "active" && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Live Offer
                      </span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        /* Tab 2: Recipe Database Admin Management */
        <div className="space-y-6">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Filter Recipes & Find Companion Products by Ingredient:
            </label>
            <select
              value={filterPid}
              onChange={(e) => setFilterPid(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm sm:w-80 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">All Recipes</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.category})
                </option>
              ))}
            </select>
          </div>

          {pairings && pairings.paired_products?.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
              <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                Companion Products Paired With {pairings.product.name}
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {pairings.paired_products.map((pp) => (
                  <span
                    key={pp.product_id}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-xs ring-1 ring-emerald-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-emerald-800"
                  >
                    {pp.product_name} ({formatINR(pp.unit_price)}) · {pp.recipes.join(", ")}
                  </span>
                ))}
              </div>
            </div>
          )}

          {recipes.length === 0 ? (
            <EmptyState
              title="No recipes found"
              description="Try clearing the ingredient filter or add a new recipe."
            />
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {recipes.map((rec) => (
                <article
                  key={rec.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <ChefHat className="h-3 w-3" />
                          {rec.cuisine}
                        </span>
                        <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                          {rec.name}
                        </h3>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                          {formatINR(rec.bundle_price)}
                        </p>
                        <p className="flex items-center justify-end gap-1 text-xs text-slate-400 dark:text-slate-500">
                          <Clock className="h-3 w-3" />
                          {rec.prep_time_minutes} min
                        </p>
                      </div>
                    </div>

                    {rec.description && (
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                        {rec.description}
                      </p>
                    )}

                    <div className="mt-4 space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Ingredients ({rec.readiness_pct}% required in stock)
                      </p>
                      <div className="space-y-1.5">
                        {rec.ingredients.map((ing) => (
                          <div
                            key={ing.product_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs dark:bg-slate-800/50"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-semibold ${
                                  ing.in_stock
                                    ? "text-slate-900 dark:text-slate-100"
                                    : "text-rose-700 dark:text-rose-400"
                                }`}
                              >
                                {ing.product_name}
                              </span>
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                ({ing.quantity_required} {ing.unit})
                              </span>
                              {ing.is_optional && (
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                  Optional
                                </span>
                              )}
                              {ing.alternatives?.length > 0 && (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                                  Alt: {ing.alternatives.map((a) => a.product_name).join(", ")}
                                </span>
                              )}
                            </div>
                            <span
                              className={`tabular-nums font-medium ${
                                ing.in_stock
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {ing.available_stock} in stock
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {rec.instructions || "No preparation notes"}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditRecipeModal(rec)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteRecipeTarget(rec)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal 1: Combo Details & Scenario A vs B Breakdown */}
      {detailCombo && (
        <ModalDialog
          title={detailCombo.combo_name}
          subtitle={`Recipe: ${detailCombo.recipe_name} · ${detailCombo.estimated_sellable_combos} feasible combo set(s)`}
          onClose={() => setDetailCombo(null)}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
              <div className="flex items-center gap-2">
                <ComboStatusBadge status={detailCombo.status} />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Earliest expiry: {formatDateIN(detailCombo.earliest_expiry_date)}
                </span>
              </div>
              <div className="text-right text-xs">
                <span className="text-slate-500 dark:text-slate-400">Sales Probability: </span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {(detailCombo.expected_sales_probability * 100).toFixed(0)}%
                </strong>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-slate-200">
              {detailCombo.recommendation_reason}
            </div>

            {/* Scenario A vs Scenario B Comparison */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Scenario A: Sell Separately
                </p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                  Expected Unsold Expiry-Risk Units:{" "}
                  <strong className="tabular-nums">{detailCombo.expected_unsold_qty}</strong>
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Expected Expiry Loss:{" "}
                  <strong className="tabular-nums text-rose-700 dark:text-rose-400">
                    {formatINR(detailCombo.analysis?.scenario_a_expiry_loss || 0)}
                  </strong>
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Baseline Net Profit:{" "}
                  <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                    {formatINR(detailCombo.baseline_expected_profit)}
                  </strong>
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Scenario B: Recipe Combo ({detailCombo.discount_pct.toFixed(1)}% off)
                </p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                  Combo Price:{" "}
                  <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatINR(detailCombo.effective_combo_price)}
                  </strong>{" "}
                  (Profit {formatINR(detailCombo.expected_profit)}/combo)
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Expiry Loss Avoided:{" "}
                  <strong className="tabular-nums text-indigo-700 dark:text-indigo-400">
                    {formatINR(detailCombo.expected_expiry_loss_avoided)}
                  </strong>
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Net Benefit vs Baseline:{" "}
                  <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">
                    +{formatINR(detailCombo.expected_financial_benefit)}
                  </strong>
                </p>
              </div>
            </div>

            {/* Batch-Level Items */}
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Batch Allocation Breakdown
              </h4>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2">Batch</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Cost</th>
                      <th className="px-3 py-2 text-right">Normal Price</th>
                      <th className="px-3 py-2">Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {detailCombo.items.map((item) => (
                      <tr key={`${item.product_id}-${item.batch_id}`}>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {item.product_name}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                          {item.batch_code}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatINR(item.unit_cost * item.quantity)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatINR(item.unit_price * item.quantity)}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {formatDateIN(item.expiry_date)} ({item.days_until_expiry}d)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {detailCombo.notes && (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <strong>Owner Notes:</strong> {detailCombo.notes}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {detailCombo.status !== "expired" && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailCombo;
                    setDetailCombo(null);
                    openEditComboModal(target);
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Edit Combo
                </button>
              )}
              {(detailCombo.status === "recommended" ||
                detailCombo.status === "pending_approval") && (
                <button
                  type="button"
                  onClick={() => handleComboStatusChange(detailCombo, "approved")}
                  className="rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  Approve Combo
                </button>
              )}
              {detailCombo.status === "approved" && (
                <button
                  type="button"
                  onClick={() => handleComboStatusChange(detailCombo, "active")}
                  className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Activate Offer
                </button>
              )}
            </div>
          </div>
        </ModalDialog>
      )}

      {/* Modal 2: Edit Combo */}
      {editCombo && (
        <ModalDialog
          title={`Edit Combo · ${editCombo.combo_name}`}
          subtitle={`Cost: ${formatINR(editCombo.total_cost)} · Normal Selling Price: ${formatINR(editCombo.normal_selling_price)}`}
          onClose={() => setEditCombo(null)}
          maxWidth="max-w-lg"
        >
          {editComboError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{editComboError}</span>
            </div>
          )}
          <form onSubmit={handleSaveEditCombo} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Combo Name *
              </label>
              <input
                type="text"
                value={editComboForm.combo_name}
                onChange={(e) =>
                  setEditComboForm({ ...editComboForm, combo_name: e.target.value })
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Combo Selling Price (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={editComboForm.custom_combo_price}
                  onChange={(e) =>
                    setEditComboForm({ ...editComboForm, custom_combo_price: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700"
                />
                {editComboForm.custom_combo_price &&
                  !Number.isNaN(Number(editComboForm.custom_combo_price)) && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Est. Profit:{" "}
                      {formatINR(
                        Number(editComboForm.custom_combo_price) - editCombo.total_cost
                      )}
                    </p>
                  )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Review Status
                </label>
                <select
                  value={editComboForm.status}
                  onChange={(e) =>
                    setEditComboForm({ ...editComboForm, status: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="recommended">Recommended</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="approved">Approved</option>
                  {editCombo.status === "approved" || editCombo.status === "active" ? (
                    <option value="active">Active</option>
                  ) : null}
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Shop Owner Notes
              </label>
              <input
                type="text"
                value={editComboForm.notes}
                onChange={(e) => setEditComboForm({ ...editComboForm, notes: e.target.value })}
                placeholder="Display placement or weekend bundle notes..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditCombo(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCombo}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingCombo ? "Saving..." : "Save Combo"}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Modal 3: Create / Edit Recipe */}
      {showRecipeModal && (
        <ModalDialog
          title={editingRecipeId ? "Edit Recipe" : "Add New Recipe"}
          subtitle="Define ingredients, required quantities, units, and approved alternatives."
          onClose={() => setShowRecipeModal(false)}
          maxWidth="max-w-3xl"
        >
          {recipeFormError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{recipeFormError}</span>
            </div>
          )}
          <form onSubmit={handleSaveRecipe} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Recipe Name *
                </label>
                <input
                  type="text"
                  value={recipeForm.name}
                  onChange={(e) => setRecipeForm({ ...recipeForm, name: e.target.value })}
                  placeholder="e.g. Homemade Cake"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cuisine
                </label>
                <input
                  type="text"
                  value={recipeForm.cuisine}
                  onChange={(e) => setRecipeForm({ ...recipeForm, cuisine: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Prep Time (min)
                </label>
                <input
                  type="number"
                  min="1"
                  value={recipeForm.prep_time_minutes}
                  onChange={(e) =>
                    setRecipeForm({ ...recipeForm, prep_time_minutes: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  type="text"
                  value={recipeForm.description}
                  onChange={(e) => setRecipeForm({ ...recipeForm, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Preparation Instructions
                </label>
                <input
                  type="text"
                  value={recipeForm.instructions}
                  onChange={(e) => setRecipeForm({ ...recipeForm, instructions: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
                />
              </div>
            </div>

            {/* Structured Ingredients & Approved Alternatives */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Ingredients ({recipeForm.ingredients.length})
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setRecipeForm((prev) => ({
                      ...prev,
                      ingredients: [...prev.ingredients, createEmptyIngredientRow()],
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Ingredient
                </button>
              </div>

              <div className="space-y-3">
                {recipeForm.ingredients.map((ing, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label className="mb-1 block text-[11px] text-slate-500">Product *</label>
                        <select
                          value={ing.product_id}
                          onChange={(e) => {
                            const prod = products.find(
                              (p) => String(p.id) === String(e.target.value)
                            );
                            updateIngredientRow(idx, {
                              product_id: e.target.value,
                              unit: prod?.unit || ing.unit,
                              alternative_product_ids: (ing.alternative_product_ids || []).filter(
                                (id) => String(id) !== String(e.target.value)
                              ),
                            });
                          }}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.unit})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] text-slate-500">Quantity *</label>
                        <input
                          type="number"
                          step="0.05"
                          min="0.05"
                          value={ing.quantity_required}
                          onChange={(e) =>
                            updateIngredientRow(idx, { quantity_required: e.target.value })
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] text-slate-500">Unit</label>
                        <select
                          value={ing.unit}
                          onChange={(e) => updateIngredientRow(idx, { unit: e.target.value })}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {Array.from(new Set([ing.unit, ...INDIAN_UNITS])).map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-end justify-between gap-2 sm:col-span-3">
                        <label className="inline-flex items-center gap-1.5 pb-1.5 text-xs text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={ing.is_optional}
                            onChange={(e) =>
                              updateIngredientRow(idx, { is_optional: e.target.checked })
                            }
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          Optional
                        </label>
                        {recipeForm.ingredients.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRecipeForm((prev) => ({
                                ...prev,
                                ingredients: prev.ingredients.filter((_, rIdx) => rIdx !== idx),
                              }))
                            }
                            className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900"
                            title="Remove ingredient"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Approved Alternatives */}
                    <div className="mt-2.5 border-t border-slate-200/70 pt-2 dark:border-slate-700/60">
                      <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Approved Alternative Products (Optional):
                      </p>
                      <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
                        {products
                          .filter((p) => String(p.id) !== String(ing.product_id))
                          .slice(0, 18)
                          .map((p) => {
                            const selected = (ing.alternative_product_ids || []).includes(p.id);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => toggleAlternativeProduct(idx, p.id)}
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  selected
                                    ? "bg-sky-600 text-white"
                                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                                }`}
                              >
                                {p.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowRecipeModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRecipe}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingRecipe
                  ? "Saving..."
                  : editingRecipeId
                  ? "Save Recipe Changes"
                  : "Create Recipe"}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Modal 4: Confirm Delete Recipe */}
      {deleteRecipeTarget && (
        <ModalDialog
          title="Delete Recipe?"
          subtitle="This removes the recipe and any generated combos linked to it."
          onClose={() => !deletingRecipe && setDeleteRecipeTarget(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              <strong>{deleteRecipeTarget.name}</strong> ({deleteRecipeTarget.cuisine}) ·{" "}
              {deleteRecipeTarget.ingredients.length} ingredient(s)
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingRecipe}
                onClick={() => setDeleteRecipeTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRecipe}
                onClick={handleConfirmDeleteRecipe}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingRecipe ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
