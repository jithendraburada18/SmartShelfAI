import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Layers,
  Lightbulb,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  ModalDialog,
  PageHeader,
  StatCard,
  StatusBadge,
  SuccessBanner,
} from "../components/UiStates";
import { formatDateIN, formatINR, ILLUSTRATIVE_SUPPLIERS } from "../utils/format";

const EXPIRING_SOON_DAYS = 7;

const todayStr = () => new Date().toISOString().slice(0, 10);
const plusDaysStr = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

function getBatchCategory(daysUntilExpiry) {
  if (daysUntilExpiry < 0) return "expired";
  if (daysUntilExpiry <= EXPIRING_SOON_DAYS) return "expiring_soon";
  return "healthy";
}

function BatchStatusBadge({ daysUntilExpiry, showPriorityHint = false, priorityStatus = "" }) {
  const category = getBatchCategory(daysUntilExpiry);
  const label =
    category === "expired"
      ? "Expired"
      : category === "expiring_soon"
      ? "Expiring Soon"
      : "Healthy";
  return (
    <div className="inline-flex flex-col items-start gap-0.5">
      <StatusBadge status={category} label={label} />
      {showPriorityHint && category === "expiring_soon" && priorityStatus && (
        <span className="pl-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {priorityStatus}
        </span>
      )}
    </div>
  );
}

function formatDaysRemaining(days) {
  if (days < 0) {
    const abs = Math.abs(days);
    return `${abs} day${abs === 1 ? "" : "s"} overdue`;
  }
  if (days === 0) return "Today (0 days)";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

function daysTextClass(days) {
  if (days < 0) return "text-rose-700 dark:text-rose-400 font-semibold";
  if (days <= EXPIRING_SOON_DAYS) return "text-orange-700 dark:text-orange-400 font-semibold";
  return "text-emerald-700 dark:text-emerald-400 font-medium";
}

function getPurchasePrice(batch) {
  const cpu = Number(batch.cost_per_unit || 0);
  if (cpu > 0) return cpu;
  return Number(batch.purchase_cost || 0);
}

function ModalShell({ title, subtitle, onClose, maxWidth = "max-w-lg", children }) {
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
            aria-label="Close dialog"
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

export default function InventoryPage() {
  const [batches, setBatches] = useState([]);
  const [products, setProducts] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Search, filter, sort, and grouping state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("nearest_expiry");
  const [viewMode, setViewMode] = useState("grouped"); // "grouped" | "flat"
  const [expandedProducts, setExpandedProducts] = useState({});
  const [showInsights, setShowInsights] = useState(false);

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    product_id: "",
    batch_code: "",
    manufacturer_batch_number: "",
    quantity: "12",
    manufacturing_date: "",
    arrival_date: todayStr(),
    expiry_date: plusDaysStr(7),
    supplier: ILLUSTRATIVE_SUPPLIERS[0],
    cost_per_unit: "",
    notes: "",
  });
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [detailBatch, setDetailBatch] = useState(null);
  const [editBatch, setEditBatch] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [qtyBatch, setQtyBatch] = useState(null);
  const [targetQty, setTargetQty] = useState("");
  const [qtyReason, setQtyReason] = useState("pos_sale");
  const [qtyError, setQtyError] = useState("");
  const [savingQty, setSavingQty] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [batchList, prodList, recList] = await Promise.all([
        api.listBatches(),
        api.listProducts(),
        api.getInventoryRecommendations(),
      ]);
      const active = batchList.filter((b) => b.quantity > 0);
      setBatches(active);
      setProducts(prodList);
      setRecommendations(recList);

      setCreateForm((prev) => {
        if (prev.product_id || prodList.length === 0) return prev;
        return {
          ...prev,
          product_id: String(prodList[0].id),
          cost_per_unit: prodList[0].cost_price > 0 ? String(prodList[0].cost_price) : "",
        };
      });

      // Initialize expanded state: expand products with urgent (expired or expiring soon) batches by default
      setExpandedProducts((prev) => {
        const next = { ...prev };
        for (const b of active) {
          if (next[b.product_id] === undefined) {
            next[b.product_id] = b.days_until_expiry <= EXPIRING_SOON_DAYS;
          } else if (b.days_until_expiry <= EXPIRING_SOON_DAYS && prev[b.product_id] === undefined) {
            next[b.product_id] = true;
          }
        }
        return next;
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Dashboard summary counts across all active batches
  const summary = useMemo(() => {
    let expiringSoon = 0;
    let expired = 0;
    let healthy = 0;
    let totalUnits = 0;
    const productIds = new Set();

    for (const b of batches) {
      totalUnits += Number(b.quantity || 0);
      productIds.add(b.product_id);
      const cat = getBatchCategory(b.days_until_expiry);
      if (cat === "expired") expired += 1;
      else if (cat === "expiring_soon") expiringSoon += 1;
      else healthy += 1;
    }

    return {
      totalBatches: batches.length,
      expiringSoon,
      expired,
      healthy,
      totalUnits,
      productCount: productIds.size,
    };
  }, [batches]);

  // Filtered and sorted batches
  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = batches.filter((b) => {
      const cat = getBatchCategory(b.days_until_expiry);
      if (statusFilter !== "all" && cat !== statusFilter) return false;

      if (!q) return true;
      return (
        b.product_name.toLowerCase().includes(q) ||
        b.product_sku.toLowerCase().includes(q) ||
        b.batch_code.toLowerCase().includes(q) ||
        (b.manufacturer_batch_number || "").toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === "product_name") {
        const cmp = a.product_name.localeCompare(b.product_name);
        return cmp !== 0 ? cmp : a.days_until_expiry - b.days_until_expiry;
      }
      if (sortBy === "quantity_desc") {
        const cmp = b.quantity - a.quantity;
        return cmp !== 0 ? cmp : a.days_until_expiry - b.days_until_expiry;
      }
      // Default: nearest_expiry (ascending days remaining, then expiry date, then name)
      if (a.days_until_expiry !== b.days_until_expiry) {
        return a.days_until_expiry - b.days_until_expiry;
      }
      if (a.expiry_date !== b.expiry_date) {
        return a.expiry_date.localeCompare(b.expiry_date);
      }
      return a.product_name.localeCompare(b.product_name);
    });

    return sorted;
  }, [batches, searchQuery, statusFilter, sortBy]);

  // Product groups for grouped display
  const productGroups = useMemo(() => {
    const map = new Map();
    for (const b of filteredBatches) {
      if (!map.has(b.product_id)) {
        map.set(b.product_id, {
          product_id: b.product_id,
          product_name: b.product_name,
          product_sku: b.product_sku,
          category: b.category,
          unit: b.unit,
          batches: [],
          totalQuantity: 0,
          nearestDays: b.days_until_expiry,
          nearestExpiryDate: b.expiry_date,
        });
      }
      const group = map.get(b.product_id);
      group.batches.push(b);
      group.totalQuantity += b.quantity;
      if (b.days_until_expiry < group.nearestDays) {
        group.nearestDays = b.days_until_expiry;
        group.nearestExpiryDate = b.expiry_date;
      }
    }

    const groups = Array.from(map.values());
    groups.sort((a, b) => {
      if (sortBy === "product_name") {
        return a.product_name.localeCompare(b.product_name);
      }
      if (sortBy === "quantity_desc") {
        return b.totalQuantity - a.totalQuantity;
      }
      if (a.nearestDays !== b.nearestDays) {
        return a.nearestDays - b.nearestDays;
      }
      return a.product_name.localeCompare(b.product_name);
    });
    return groups;
  }, [filteredBatches, sortBy]);

  const isFilteringOrSearching =
    searchQuery.trim().length > 0 || statusFilter !== "all";

  const isGroupExpanded = (productId) => {
    if (expandedProducts[productId] !== undefined) {
      return expandedProducts[productId];
    }
    return isFilteringOrSearching;
  };

  const toggleProductGroup = (productId) => {
    setExpandedProducts((prev) => ({
      ...prev,
      [productId]: !isGroupExpanded(productId),
    }));
  };

  const setAllGroupsExpanded = (expanded) => {
    const next = {};
    for (const g of productGroups) {
      next[g.product_id] = expanded;
    }
    setExpandedProducts((prev) => ({ ...prev, ...next }));
  };

  // --- Handlers: Create ---
  const openCreateModal = () => {
    const defaultProd = products[0];
    setCreateForm({
      product_id: defaultProd ? String(defaultProd.id) : "",
      batch_code: "",
      manufacturer_batch_number: "",
      quantity: "12",
      manufacturing_date: "",
      arrival_date: todayStr(),
      expiry_date: plusDaysStr(defaultProd?.default_shelf_life_days || 7),
      supplier: ILLUSTRATIVE_SUPPLIERS[0],
      cost_per_unit: defaultProd && defaultProd.cost_price > 0 ? String(defaultProd.cost_price) : "",
      notes: "",
    });
    setCreateError("");
    setShowCreateModal(true);
  };

  const handleProductSelectionInCreate = (productId) => {
    const selected = products.find((p) => String(p.id) === String(productId));
    setCreateForm((prev) => ({
      ...prev,
      product_id: productId,
      cost_per_unit:
        selected && selected.cost_price > 0 ? String(selected.cost_price) : prev.cost_per_unit,
      expiry_date: selected
        ? plusDaysStr(selected.default_shelf_life_days || 7)
        : prev.expiry_date,
    }));
  };

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!createForm.product_id) return setCreateError("Select a product.");
    if (createForm.batch_code.trim().length < 2) {
      return setCreateError("Batch number must be at least 2 characters.");
    }
    if (Number(createForm.quantity) <= 0) {
      return setCreateError("Quantity must be greater than 0.");
    }
    if (!createForm.arrival_date || !createForm.expiry_date) {
      return setCreateError("Received date and expiry date are required.");
    }
    if (createForm.expiry_date < createForm.arrival_date) {
      return setCreateError("Expiry date cannot be earlier than received date.");
    }
    if (
      createForm.manufacturing_date &&
      createForm.expiry_date < createForm.manufacturing_date
    ) {
      return setCreateError("Expiry date cannot be earlier than manufacturing date.");
    }

    setCreating(true);
    setCreateError("");
    try {
      const payload = {
        product_id: Number(createForm.product_id),
        batch_code: createForm.batch_code.trim().toUpperCase(),
        manufacturer_batch_number: createForm.manufacturer_batch_number.trim(),
        quantity: Number(createForm.quantity),
        manufacturing_date: createForm.manufacturing_date || null,
        arrival_date: createForm.arrival_date,
        expiry_date: createForm.expiry_date,
        supplier: createForm.supplier.trim() || ILLUSTRATIVE_SUPPLIERS[4],
        notes: createForm.notes.trim(),
      };
      if (createForm.cost_per_unit !== "" && !Number.isNaN(Number(createForm.cost_per_unit))) {
        payload.cost_per_unit = Number(createForm.cost_per_unit);
      }

      const created = await api.createBatch(payload);
      setSuccess(`Received batch ${created.batch_code} for ${created.product_name}.`);
      setShowCreateModal(false);
      setExpandedProducts((prev) => ({ ...prev, [created.product_id]: true }));
      await loadData();
    } catch (err) {
      setCreateError(err.message);
    } finally {
      setCreating(false);
    }
  };

  // --- Handlers: Edit ---
  const openEditModal = (batch) => {
    setEditBatch(batch);
    setEditForm({
      batch_code: batch.batch_code || "",
      manufacturer_batch_number: batch.manufacturer_batch_number || "",
      quantity: String(batch.quantity),
      manufacturing_date: batch.manufacturing_date || "",
      arrival_date: batch.arrival_date || todayStr(),
      expiry_date: batch.expiry_date || todayStr(),
      supplier: batch.supplier || "",
      cost_per_unit: String(getPurchasePrice(batch) || ""),
      notes: batch.notes || "",
    });
    setEditError("");
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editBatch) return;
    if (editForm.batch_code.trim().length < 2) {
      return setEditError("Batch number must be at least 2 characters.");
    }
    const parsedQty = Number(editForm.quantity);
    if (Number.isNaN(parsedQty) || parsedQty < 0) {
      return setEditError("Quantity must be 0 or greater.");
    }
    if (editForm.expiry_date < editForm.arrival_date) {
      return setEditError("Expiry date cannot be earlier than received date.");
    }
    if (editForm.manufacturing_date && editForm.expiry_date < editForm.manufacturing_date) {
      return setEditError("Expiry date cannot be earlier than manufacturing date.");
    }

    setSavingEdit(true);
    setEditError("");
    try {
      const payload = {
        batch_code: editForm.batch_code.trim().toUpperCase(),
        manufacturer_batch_number: editForm.manufacturer_batch_number.trim(),
        quantity: parsedQty,
        manufacturing_date: editForm.manufacturing_date || null,
        arrival_date: editForm.arrival_date,
        expiry_date: editForm.expiry_date,
        supplier: editForm.supplier.trim() || ILLUSTRATIVE_SUPPLIERS[4],
        cost_per_unit:
          editForm.cost_per_unit === "" ? 0 : Math.max(0, Number(editForm.cost_per_unit)),
        notes: editForm.notes.trim(),
      };
      const updated = await api.updateBatch(editBatch.id, payload);
      setSuccess(`Updated batch ${updated.batch_code}.`);
      setEditBatch(null);
      if (detailBatch?.id === updated.id) {
        setDetailBatch(updated);
      }
      await loadData();
    } catch (err) {
      setEditError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  // --- Handlers: Update Quantity ---
  const openQuantityModal = (batch) => {
    setQtyBatch(batch);
    setTargetQty(String(batch.quantity));
    setQtyReason(batch.days_until_expiry < 0 ? "expired_disposal" : "pos_sale");
    setQtyError("");
  };

  const handleSaveQuantity = async (e) => {
    e.preventDefault();
    if (!qtyBatch) return;
    const nextQty = Number(targetQty);
    if (Number.isNaN(nextQty) || nextQty < 0 || !Number.isInteger(nextQty)) {
      return setQtyError("Enter a valid whole number (0 or greater).");
    }
    const delta = nextQty - qtyBatch.quantity;
    if (delta === 0) {
      setQtyBatch(null);
      return;
    }

    setSavingQty(true);
    setQtyError("");
    try {
      const updated = await api.adjustBatch(qtyBatch.id, {
        delta,
        reason: qtyReason || "manual_adjustment",
      });
      setSuccess(
        `Updated ${updated.batch_code} quantity to ${updated.quantity} ${updated.unit} (${
          delta > 0 ? `+${delta}` : delta
        }).`
      );
      setQtyBatch(null);
      if (detailBatch?.id === updated.id) {
        setDetailBatch(updated.quantity > 0 ? updated : null);
      }
      await loadData();
    } catch (err) {
      setQtyError(err.message);
    } finally {
      setSavingQty(false);
    }
  };

  // --- Handlers: Delete Batch ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    try {
      await api.deleteBatch(deleteTarget.id);
      setSuccess(`Removed batch ${deleteTarget.batch_code} (${deleteTarget.product_name}).`);
      if (detailBatch?.id === deleteTarget.id) {
        setDetailBatch(null);
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filterTabs = [
    { id: "all", label: "All", count: summary.totalBatches },
    { id: "expiring_soon", label: "Expiring Soon", count: summary.expiringSoon },
    { id: "expired", label: "Expired", count: summary.expired },
    { id: "healthy", label: "Healthy", count: summary.healthy },
  ];

  const renderActionButtons = (batch) => (
    <div
      className="inline-flex items-center justify-end gap-1"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setDetailBatch(batch)}
        title="View batch details"
        aria-label={`View details for ${batch.batch_code}`}
        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
      >
        <Eye className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => openEditModal(batch)}
        title="Edit batch information"
        aria-label={`Edit batch ${batch.batch_code}`}
        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => openQuantityModal(batch)}
        title="Update batch quantity"
        aria-label={`Update quantity for ${batch.batch_code}`}
        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
      >
        Qty
      </button>
      <button
        type="button"
        onClick={() => setDeleteTarget(batch)}
        title="Remove batch"
        aria-label={`Remove batch ${batch.batch_code}`}
        className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900/70 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-950/60"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const renderBatchRow = (b, indented = false) => (
    <tr
      key={b.id}
      onClick={() => setDetailBatch(b)}
      className="cursor-pointer transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/50"
    >
      <td className={`py-3.5 pr-3 ${indented ? "pl-10" : "pl-4"}`}>
        <p className="font-medium text-slate-900 dark:text-slate-100">{b.product_name}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {b.category}
          {b.supplier ? ` · ${b.supplier}` : ""}
        </p>
      </td>
      <td className="px-3 py-3.5">
        <span className="inline-block whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {b.product_sku}
        </span>
      </td>
      <td className="px-3 py-3.5">
        <div className="flex flex-col">
          <span className="whitespace-nowrap font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            {b.batch_code}
          </span>
          <span className="whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {b.manufacturer_batch_number
              ? `Mfr: ${b.manufacturer_batch_number}`
              : `ID #${b.id}`}
          </span>
        </div>
      </td>
      <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums">
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          {b.quantity} {b.unit}
        </span>
        {b.initial_quantity > 0 && b.initial_quantity !== b.quantity && (
          <span className="block text-[11px] text-slate-400 dark:text-slate-500">
            of {b.initial_quantity} {b.unit}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-3.5 text-xs tabular-nums text-slate-600 dark:text-slate-300">
        {formatDateIN(b.arrival_date)}
      </td>
      <td className="whitespace-nowrap px-3 py-3.5 text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
        {formatDateIN(b.expiry_date)}
      </td>
      <td className={`whitespace-nowrap px-3 py-3.5 text-xs tabular-nums ${daysTextClass(b.days_until_expiry)}`}>
        {formatDaysRemaining(b.days_until_expiry)}
      </td>
      <td className="px-3 py-3.5">
        <BatchStatusBadge
          daysUntilExpiry={b.days_until_expiry}
          showPriorityHint
          priorityStatus={b.priority_status}
        />
      </td>
      <td className="py-3.5 pl-3 pr-4 text-right">{renderActionButtons(b)}</td>
    </tr>
  );

  const renderMobileBatchCard = (b) => (
    <div
      key={b.id}
      onClick={() => setDetailBatch(b)}
      className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
            {b.product_name}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {b.product_sku}
            </span>
            <span>·</span>
            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
              {b.batch_code}
            </span>
          </div>
        </div>
        <BatchStatusBadge daysUntilExpiry={b.days_until_expiry} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
        <div>
          <span className="text-slate-500 dark:text-slate-400">Quantity</span>
          <p className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {b.quantity} {b.unit}
          </p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Days Remaining</span>
          <p className={`tabular-nums ${daysTextClass(b.days_until_expiry)}`}>
            {formatDaysRemaining(b.days_until_expiry)}
          </p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Received</span>
          <p className="tabular-nums text-slate-700 dark:text-slate-200">
            {formatDateIN(b.arrival_date)}
          </p>
        </div>
        <div>
          <span className="text-slate-500 dark:text-slate-400">Expiry</span>
          <p className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
            {formatDateIN(b.expiry_date)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
          Tap card for full details
        </span>
        {renderActionButtons(b)}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Batches"
        subtitle="Track stock lots by product, monitor expiry dates (FEFO), and manage batch quantities."
        actions={
          <>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 dark:hover:bg-emerald-500"
            >
              <Plus className="h-4 w-4" />
              Receive Batch
            </button>
          </>
        }
      />

      <ErrorBanner message={error} onRetry={loadData} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      {/* 1. Dashboard Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Batches"
          value={summary.totalBatches}
          hint={`${summary.productCount} products · ${summary.totalUnits} units`}
          icon={Layers}
          tone="blue"
          active={statusFilter === "all"}
          onClick={() => setStatusFilter("all")}
        />
        <StatCard
          label="Healthy Batches"
          value={summary.healthy}
          hint={`More than ${EXPIRING_SOON_DAYS} days remaining`}
          icon={PackageCheck}
          tone="emerald"
          active={statusFilter === "healthy"}
          onClick={() => setStatusFilter("healthy")}
        />
        <StatCard
          label="Expiring Soon"
          value={summary.expiringSoon}
          hint={`Within ${EXPIRING_SOON_DAYS} days · Prioritize FEFO`}
          icon={Clock}
          tone="amber"
          active={statusFilter === "expiring_soon"}
          onClick={() => setStatusFilter("expiring_soon")}
        />
        <StatCard
          label="Expired Batches"
          value={summary.expired}
          hint="Do not sell · Remove from shelf"
          icon={ShieldAlert}
          tone="rose"
          active={statusFilter === "expired"}
          onClick={() => setStatusFilter("expired")}
        />
      </section>

      {/* Collapsible Loss Prevention Insights (preserves backend recommendation logic cleanly) */}
      {!loading && recommendations.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setShowInsights((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
          >
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-amber-50 p-1.5 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <Lightbulb className="h-4 w-4" />
              </div>
              <div>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Loss Prevention Insights
                </span>
                <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  {recommendations.length} suggestion{recommendations.length === 1 ? "" : "s"}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              {showInsights ? "Hide" : "View"}
              {showInsights ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </span>
          </button>
          {showInsights && (
            <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
              <ul className="space-y-2">
                {recommendations.map((rec, idx) => (
                  <li
                    key={idx}
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                      rec.severity === "critical"
                        ? "border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200"
                        : rec.severity === "warning"
                        ? "border-orange-200 bg-orange-50/60 text-orange-950 dark:border-orange-900/60 dark:bg-orange-950/30 dark:text-orange-200"
                        : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200"
                    }`}
                  >
                    {rec.severity === "critical" ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    ) : (
                      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    )}
                    <span>{rec.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* 2. Search, Filter & Grouping Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Search Input */}
          <div className="relative flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by product name, SKU, or batch number..."
              aria-label="Search batches by product name, SKU, or batch number"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Sort & View Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span className="text-slate-500 dark:text-slate-400">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort batches"
                className="bg-transparent font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
              >
                <option value="nearest_expiry">Nearest Expiry Date</option>
                <option value="product_name">Product Name (A–Z)</option>
                <option value="quantity_desc">Available Quantity</option>
              </select>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode("grouped")}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  viewMode === "grouped"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                Grouped
              </button>
              <button
                type="button"
                onClick={() => setViewMode("flat")}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  viewMode === "flat"
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100"
                    : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                All Rows
              </button>
            </div>
          </div>
        </div>

        {/* Status Filter Pills + Expand/Collapse All */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-slate-900 text-white dark:bg-emerald-600 dark:text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {viewMode === "grouped" && productGroups.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setAllGroupsExpanded(true)}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Expand all
              </button>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <button
                type="button"
                onClick={() => setAllGroupsExpanded(false)}
                className="font-medium text-slate-600 hover:underline dark:text-slate-400"
              >
                Collapse all
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 3 & 5. Batch Display (Grouped by Product or Flat Table + Mobile Cards) */}
      {loading ? (
        <LoadingSpinner label="Loading live inventory batches..." />
      ) : batches.length === 0 ? (
        <EmptyState
          title="No active inventory batches found"
          description="Click 'Receive Batch' above to record your first incoming stock batch."
        />
      ) : filteredBatches.length === 0 ? (
        <EmptyState
          title="No matching batches"
          description="Try clearing your search or switching the status filter to All."
        />
      ) : (
        <>
          {/* Desktop / Tablet Table View */}
          <section className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs md:block dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>
                Showing <strong className="text-slate-800 dark:text-slate-200">{filteredBatches.length}</strong>{" "}
                batch{filteredBatches.length === 1 ? "" : "es"} across{" "}
                <strong className="text-slate-800 dark:text-slate-200">{productGroups.length}</strong>{" "}
                product{productGroups.length === 1 ? "" : "s"}
              </span>
              <span>Click any batch row to view full details</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="py-3 pl-4 pr-3">Product Name</th>
                    <th className="px-3 py-3">Product SKU</th>
                    <th className="px-3 py-3">Batch Number</th>
                    <th className="px-3 py-3 text-right">Available Qty</th>
                    <th className="px-3 py-3">Received Date</th>
                    <th className="px-3 py-3">Expiry Date</th>
                    <th className="px-3 py-3">Days Remaining</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {viewMode === "flat"
                    ? filteredBatches.map((b) => renderBatchRow(b, false))
                    : productGroups.map((group) => {
                        const expanded = isGroupExpanded(group.product_id);
                        return (
                          <React.Fragment key={group.product_id}>
                            <tr
                              onClick={() => toggleProductGroup(group.product_id)}
                              className="cursor-pointer bg-slate-50/70 transition-colors hover:bg-slate-100/80 dark:bg-slate-800/35 dark:hover:bg-slate-800/70"
                            >
                              <td className="py-3 pl-4 pr-3">
                                <div className="flex items-center gap-2">
                                  <span className="rounded p-0.5 text-slate-500 dark:text-slate-400">
                                    {expanded ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                                      {group.product_name}
                                    </span>
                                    <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                                      {group.batches.length} batch
                                      {group.batches.length === 1 ? "" : "es"}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3">
                                <span className="inline-block whitespace-nowrap rounded-md bg-white px-2 py-0.5 font-mono text-xs font-medium text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                                  {group.product_sku}
                                </span>
                              </td>
                              <td className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                                {expanded ? "Showing batches below" : "Click to expand batches"}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {group.totalQuantity} {group.unit}
                              </td>
                              <td className="px-3 py-3 text-xs text-slate-400 dark:text-slate-500">
                                —
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
                                {formatDateIN(group.nearestExpiryDate)}
                              </td>
                              <td
                                className={`whitespace-nowrap px-3 py-3 text-xs tabular-nums ${daysTextClass(
                                  group.nearestDays
                                )}`}
                              >
                                {formatDaysRemaining(group.nearestDays)}
                              </td>
                              <td className="px-3 py-3">
                                <BatchStatusBadge daysUntilExpiry={group.nearestDays} />
                              </td>
                              <td className="py-3 pl-3 pr-4 text-right text-xs font-medium text-slate-500 dark:text-slate-400">
                                {expanded ? "Collapse" : "Expand"}
                              </td>
                            </tr>
                            {expanded && group.batches.map((b) => renderBatchRow(b, true))}
                          </React.Fragment>
                        );
                      })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mobile Card View */}
          <section className="space-y-4 md:hidden">
            {viewMode === "flat"
              ? filteredBatches.map((b) => renderMobileBatchCard(b))
              : productGroups.map((group) => {
                  const expanded = isGroupExpanded(group.product_id);
                  return (
                    <div
                      key={group.product_id}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => toggleProductGroup(group.product_id)}
                        className="flex w-full items-center justify-between gap-3 bg-slate-50/80 px-4 py-3 text-left dark:bg-slate-800/50"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {expanded ? (
                            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {group.product_name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {group.product_sku} · {group.batches.length} batch
                              {group.batches.length === 1 ? "" : "es"} · {group.totalQuantity}{" "}
                              {group.unit}
                            </p>
                          </div>
                        </div>
                        <BatchStatusBadge daysUntilExpiry={group.nearestDays} />
                      </button>
                      {expanded && (
                        <div className="space-y-3 p-3">
                          {group.batches.map((b) => renderMobileBatchCard(b))}
                        </div>
                      )}
                    </div>
                  );
                })}
          </section>
        </>
      )}

      {/* Modal 1: Receive New Batch */}
      {showCreateModal && (
        <ModalShell
          title="Receive New Stock Batch"
          subtitle="Record incoming inventory lot with expiry and purchase details."
          onClose={() => setShowCreateModal(false)}
          maxWidth="max-w-2xl"
        >
          {createError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{createError}</span>
            </div>
          )}
          <form onSubmit={handleCreateBatch} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Product *
              </label>
              <select
                value={createForm.product_id}
                onChange={(e) => handleProductSelectionInCreate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku} · {p.unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Batch Number *
              </label>
              <input
                type="text"
                value={createForm.batch_code}
                onChange={(e) => setCreateForm({ ...createForm, batch_code: e.target.value })}
                placeholder="e.g. B-VJA-001"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Manufacturer Batch Number (Optional)
              </label>
              <input
                type="text"
                value={createForm.manufacturer_batch_number}
                onChange={(e) =>
                  setCreateForm({ ...createForm, manufacturer_batch_number: e.target.value })
                }
                placeholder="e.g. MFG-2026-441"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Quantity *
              </label>
              <input
                type="number"
                min="1"
                value={createForm.quantity}
                onChange={(e) => setCreateForm({ ...createForm, quantity: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Purchase Price per Unit (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={createForm.cost_per_unit}
                onChange={(e) => setCreateForm({ ...createForm, cost_per_unit: e.target.value })}
                placeholder="Auto from product cost if blank"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Manufacturing Date (Optional)
              </label>
              <input
                type="date"
                value={createForm.manufacturing_date}
                onChange={(e) =>
                  setCreateForm({ ...createForm, manufacturing_date: e.target.value })
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Received Date *
              </label>
              <input
                type="date"
                value={createForm.arrival_date}
                onChange={(e) => setCreateForm({ ...createForm, arrival_date: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Expiry Date *
              </label>
              <input
                type="date"
                value={createForm.expiry_date}
                onChange={(e) => setCreateForm({ ...createForm, expiry_date: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Supplier
              </label>
              <input
                type="text"
                list="indian-suppliers"
                value={createForm.supplier}
                onChange={(e) => setCreateForm({ ...createForm, supplier: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
              <datalist id="indian-suppliers">
                {ILLUSTRATIVE_SUPPLIERS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notes
              </label>
              <input
                type="text"
                value={createForm.notes}
                onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                placeholder="Shelf bay, chiller location, or handling instructions..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 sm:col-span-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {creating ? "Saving..." : "Save Batch"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal 2: Batch Details */}
      {detailBatch && (
        <ModalShell
          title={`Batch Details · ${detailBatch.batch_code}`}
          subtitle={`${detailBatch.product_name} (${detailBatch.product_sku})`}
          onClose={() => setDetailBatch(null)}
          maxWidth="max-w-xl"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Current Batch Status
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <BatchStatusBadge daysUntilExpiry={detailBatch.days_until_expiry} />
                  <span className={`text-xs ${daysTextClass(detailBatch.days_until_expiry)}`}>
                    {formatDaysRemaining(detailBatch.days_until_expiry)}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-500 dark:text-slate-400">FEFO Priority</span>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {detailBatch.priority_status}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Internal Batch ID</dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                  #{detailBatch.id} ({detailBatch.batch_code})
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  Manufacturer Batch Number
                </dt>
                <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {detailBatch.manufacturer_batch_number || "Not available"}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Product Name</dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {detailBatch.product_name}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Quantity</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {detailBatch.quantity} {detailBatch.unit}
                  {detailBatch.initial_quantity > 0 && (
                    <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                      (initial: {detailBatch.initial_quantity} {detailBatch.unit})
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Manufacturing Date</dt>
                <dd className="mt-0.5 tabular-nums text-slate-900 dark:text-slate-100">
                  {detailBatch.manufacturing_date
                    ? formatDateIN(detailBatch.manufacturing_date)
                    : "Not recorded"}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Received Date</dt>
                <dd className="mt-0.5 tabular-nums text-slate-900 dark:text-slate-100">
                  {formatDateIN(detailBatch.arrival_date)}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Expiry Date</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatDateIN(detailBatch.expiry_date)}
                </dd>
              </div>

              <div className="rounded-lg border border-slate-100 p-3 dark:border-slate-800">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Purchase Price</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {getPurchasePrice(detailBatch) > 0
                    ? `${formatINR(getPurchasePrice(detailBatch))} / ${detailBatch.unit}`
                    : "Not recorded"}
                </dd>
              </div>
            </dl>

            {(detailBatch.supplier || detailBatch.notes) && (
              <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                {detailBatch.supplier && (
                  <p>
                    <span className="font-semibold">Supplier:</span> {detailBatch.supplier}
                  </p>
                )}
                {detailBatch.notes && (
                  <p className="mt-1">
                    <span className="font-semibold">Notes:</span> {detailBatch.notes}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const target = detailBatch;
                  setDetailBatch(null);
                  setDeleteTarget(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Batch
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = detailBatch;
                    setDetailBatch(null);
                    openQuantityModal(target);
                  }}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Update Quantity
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailBatch;
                    setDetailBatch(null);
                    openEditModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Batch
                </button>
              </div>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal 3: Edit Batch Information */}
      {editBatch && (
        <ModalShell
          title={`Edit Batch · ${editBatch.batch_code}`}
          subtitle={`${editBatch.product_name} (${editBatch.product_sku})`}
          onClose={() => setEditBatch(null)}
          maxWidth="max-w-2xl"
        >
          {editError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{editError}</span>
            </div>
          )}
          <form onSubmit={handleSaveEdit} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Batch Number *
              </label>
              <input
                type="text"
                value={editForm.batch_code}
                onChange={(e) => setEditForm({ ...editForm, batch_code: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Manufacturer Batch Number
              </label>
              <input
                type="text"
                value={editForm.manufacturer_batch_number}
                onChange={(e) =>
                  setEditForm({ ...editForm, manufacturer_batch_number: e.target.value })
                }
                placeholder="Optional"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Available Quantity ({editBatch.unit}) *
              </label>
              <input
                type="number"
                min="0"
                value={editForm.quantity}
                onChange={(e) => setEditForm({ ...editForm, quantity: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Purchase Price per {editBatch.unit} (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={editForm.cost_per_unit}
                onChange={(e) => setEditForm({ ...editForm, cost_per_unit: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Manufacturing Date
              </label>
              <input
                type="date"
                value={editForm.manufacturing_date}
                onChange={(e) => setEditForm({ ...editForm, manufacturing_date: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Received Date *
              </label>
              <input
                type="date"
                value={editForm.arrival_date}
                onChange={(e) => setEditForm({ ...editForm, arrival_date: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Expiry Date *
              </label>
              <input
                type="date"
                value={editForm.expiry_date}
                onChange={(e) => setEditForm({ ...editForm, expiry_date: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Supplier
              </label>
              <input
                type="text"
                list="indian-suppliers-edit"
                value={editForm.supplier}
                onChange={(e) => setEditForm({ ...editForm, supplier: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
              <datalist id="indian-suppliers-edit">
                {ILLUSTRATIVE_SUPPLIERS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notes
              </label>
              <input
                type="text"
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 sm:col-span-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditBatch(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal 4: Update Batch Quantity */}
      {qtyBatch && (
        <ModalShell
          title={`Update Quantity · ${qtyBatch.batch_code}`}
          subtitle={`${qtyBatch.product_name} · Current stock: ${qtyBatch.quantity} ${qtyBatch.unit}`}
          onClose={() => setQtyBatch(null)}
          maxWidth="max-w-md"
        >
          {qtyError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{qtyError}</span>
            </div>
          )}
          <form onSubmit={handleSaveQuantity} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Quick Adjustments
              </label>
              <div className="flex flex-wrap gap-2">
                {[-5, -1, 1, 5, 10].map((step) => {
                  const currentVal = Number(targetQty || 0);
                  const nextVal = Math.max(0, currentVal + step);
                  return (
                    <button
                      key={step}
                      type="button"
                      onClick={() => setTargetQty(String(nextVal))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {step < 0 ? (
                        <Minus className="h-3 w-3 text-rose-600" />
                      ) : (
                        <Plus className="h-3 w-3 text-emerald-600" />
                      )}
                      {step > 0 ? `+${step}` : step}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                New Quantity ({qtyBatch.unit}) *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={targetQty}
                onChange={(e) => setTargetQty(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold tabular-nums dark:border-slate-700"
              />
              {targetQty !== "" && !Number.isNaN(Number(targetQty)) && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Change:{" "}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {Number(targetQty) - qtyBatch.quantity >= 0
                      ? `+${Number(targetQty) - qtyBatch.quantity}`
                      : Number(targetQty) - qtyBatch.quantity}{" "}
                    {qtyBatch.unit}
                  </strong>
                  {Number(targetQty) === 0 && " (Batch will be marked depleted/sold out)"}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Adjustment Reason
              </label>
              <select
                value={qtyReason}
                onChange={(e) => setQtyReason(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="pos_sale">POS Sale / Sold</option>
                <option value="restock">Restock / Additional Units</option>
                <option value="stock_count_correction">Stock Count Correction</option>
                <option value="damaged_writeoff">Damaged / Shrinkage</option>
                <option value="expired_disposal">Expired Disposal</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setQtyBatch(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingQty}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingQty ? "Updating..." : "Update Quantity"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal 5: Confirm Batch Removal */}
      {deleteTarget && (
        <ModalShell
          title="Remove Inventory Batch?"
          subtitle="This permanently deletes the batch record from inventory."
          onClose={() => !deleting && setDeleteTarget(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              <p className="font-semibold">
                {deleteTarget.product_name} ({deleteTarget.product_sku})
              </p>
              <p className="mt-1">
                Batch <span className="font-mono font-semibold">{deleteTarget.batch_code}</span> ·{" "}
                {deleteTarget.quantity} {deleteTarget.unit} · Expires{" "}
                {formatDateIN(deleteTarget.expiry_date)}
              </p>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              If you only sold or disposed of units, consider using <strong>Update Quantity</strong>{" "}
              instead to preserve batch history.
            </p>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleting ? "Removing..." : "Confirm Remove"}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
