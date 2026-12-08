import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Package,
  PackageCheck,
  PackageX,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import {
  CategoryIcon,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  ModalDialog,
  PageHeader,
  StatCard,
  StatusBadge,
  SuccessBanner,
} from "../components/UiStates";
import { formatINR, INDIAN_CATEGORIES, INDIAN_UNITS } from "../utils/format";

const INITIAL_FORM = {
  sku: "",
  name: "",
  category: "Rice and Grains",
  unit: "kg",
  unit_price: "",
  cost_price: "",
  reorder_level: "10",
  default_shelf_life_days: "14",
  description: "",
};

function getStockStatus(p) {
  if (p.total_stock <= 0) return "out_of_stock";
  if (p.total_stock <= p.reorder_level) return "low_stock";
  return "in_stock";
}

export default function ProductsPage() {
  const [allProducts, setAllProducts] = useState([]);
  const [categories, setCategories] = useState(INDIAN_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Filters, sorting, pagination
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name_asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.listProducts();
      setAllProducts(data);
      const merged = Array.from(
        new Set([...INDIAN_CATEGORIES, ...data.map((p) => p.category)])
      ).sort();
      setCategories(merged);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, stockFilter, sortBy, pageSize]);

  const counts = useMemo(() => {
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    for (const p of allProducts) {
      const s = getStockStatus(p);
      if (s === "out_of_stock") outOfStock += 1;
      else if (s === "low_stock") lowStock += 1;
      else inStock += 1;
    }
    return { total: allProducts.length, inStock, lowStock, outOfStock };
  }, [allProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = allProducts.filter((p) => {
      if (categoryFilter && p.category !== categoryFilter) return false;
      const s = getStockStatus(p);
      if (stockFilter !== "all" && s !== stockFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "stock_asc") return a.total_stock - b.total_stock;
      if (sortBy === "stock_desc") return b.total_stock - a.total_stock;
      if (sortBy === "price_desc") return b.unit_price - a.unit_price;
      if (sortBy === "price_asc") return a.unit_price - b.unit_price;
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [allProducts, search, categoryFilter, stockFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, safePage, pageSize]);

  const openCreate = () => {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setFormError("");
    setShowFormModal(true);
  };

  const openEdit = (p) => {
    setEditingId(p.id);
    setForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      unit: p.unit,
      unit_price: String(p.unit_price),
      cost_price: String(p.cost_price),
      reorder_level: String(p.reorder_level),
      default_shelf_life_days: String(p.default_shelf_life_days),
      description: p.description || "",
    });
    setFormError("");
    setShowFormModal(true);
  };

  const validateForm = () => {
    if (!editingId && form.sku.trim().length < 2) return "SKU must be at least 2 characters.";
    if (form.name.trim().length < 2) return "Product name must be at least 2 characters.";
    if (form.category.trim().length < 2) return "Category is required.";
    const price = Number(form.unit_price);
    const cost = Number(form.cost_price || 0);
    if (Number.isNaN(price) || price < 0) return "Selling price must be ₹0 or greater.";
    if (Number.isNaN(cost) || cost < 0) return "Purchase cost must be ₹0 or greater.";
    if (Number(form.default_shelf_life_days) <= 0) return "Shelf life must be at least 1 day.";
    return "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErr = validateForm();
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setSubmitting(true);
    setFormError("");
    try {
      if (editingId) {
        await api.updateProduct(editingId, {
          name: form.name.trim(),
          category: form.category.trim(),
          unit: form.unit.trim(),
          unit_price: Number(form.unit_price),
          cost_price: Number(form.cost_price || 0),
          reorder_level: Number(form.reorder_level || 0),
          default_shelf_life_days: Number(form.default_shelf_life_days),
          description: form.description.trim(),
        });
        setSuccess(`Updated product "${form.name.trim()}".`);
      } else {
        await api.createProduct({
          sku: form.sku.trim().toUpperCase(),
          name: form.name.trim(),
          category: form.category.trim(),
          unit: form.unit.trim(),
          unit_price: Number(form.unit_price),
          cost_price: Number(form.cost_price || 0),
          reorder_level: Number(form.reorder_level || 0),
          default_shelf_life_days: Number(form.default_shelf_life_days),
          description: form.description.trim(),
        });
        setSuccess(`Created product "${form.name.trim()}".`);
      }
      setShowFormModal(false);
      await loadProducts();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    try {
      await api.deleteProduct(deleteTarget.id);
      setSuccess(`Deleted product "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await loadProducts();
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Catalog"
        subtitle="Manage store SKUs, categories, selling & cost prices (₹ INR), reorder levels, and stock availability."
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 dark:hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        }
      />

      <ErrorBanner message={error} onRetry={loadProducts} />
      <SuccessBanner message={success} onDismiss={() => setSuccess("")} />

      {/* Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total SKUs"
          value={counts.total}
          hint={`${categories.length} active categories`}
          icon={Package}
          tone="blue"
          active={stockFilter === "all"}
          onClick={() => setStockFilter("all")}
        />
        <StatCard
          label="In Stock"
          value={counts.inStock}
          hint="Above reorder threshold"
          icon={PackageCheck}
          tone="emerald"
          active={stockFilter === "in_stock"}
          onClick={() => setStockFilter("in_stock")}
        />
        <StatCard
          label="Low Stock"
          value={counts.lowStock}
          hint="At or below reorder level"
          icon={AlertTriangle}
          tone="amber"
          active={stockFilter === "low_stock"}
          onClick={() => setStockFilter("low_stock")}
        />
        <StatCard
          label="Out of Stock"
          value={counts.outOfStock}
          hint="Zero active batch stock"
          icon={PackageX}
          tone="rose"
          active={stockFilter === "out_of_stock"}
          onClick={() => setStockFilter("out_of_stock")}
        />
      </section>

      {/* Search, Category, Stock Status & Sort Bar */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name, SKU, or category..."
              aria-label="Search products"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              aria-label="Filter by stock status"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">All Stock Status</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="out_of_stock">Out of Stock</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <div className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort products"
                className="w-full bg-transparent font-medium text-slate-700 focus:outline-none dark:text-slate-200"
              >
                <option value="name_asc">Name (A–Z)</option>
                <option value="stock_asc">Stock (Low–High)</option>
                <option value="stock_desc">Stock (High–Low)</option>
                <option value="price_desc">Price (High–Low)</option>
                <option value="price_asc">Price (Low–High)</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <LoadingSpinner label="Loading inventory catalog..." />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          title="No products match your filters"
          description="Clear search/filters or click Add Product to register a new SKU."
        />
      ) : (
        <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="py-3 pl-4 pr-3">Product</th>
                  <th className="px-3 py-3">SKU</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3 text-right">Available Qty</th>
                  <th className="px-3 py-3">Unit</th>
                  <th className="px-3 py-3 text-right">Selling Price</th>
                  <th className="px-3 py-3 text-right">Reorder Level</th>
                  <th className="px-3 py-3">Stock Status</th>
                  <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedProducts.map((p) => {
                  const stockState = getStockStatus(p);
                  const isLow = stockState !== "in_stock";
                  return (
                    <tr
                      key={p.id}
                      className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                        stockState === "out_of_stock"
                          ? "bg-rose-50/30 dark:bg-rose-950/15"
                          : stockState === "low_stock"
                          ? "bg-orange-50/25 dark:bg-orange-950/10"
                          : ""
                      }`}
                    >
                      <td className="py-3 pl-4 pr-3">
                        <div className="flex items-center gap-3">
                          <CategoryIcon category={p.category} />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {p.name}
                            </p>
                            {p.description && (
                              <p className="max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">
                                {p.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {p.sku}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {p.category}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums ${
                          isLow
                            ? "text-orange-700 dark:text-orange-400"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {p.total_stock}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {p.unit}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatINR(p.unit_price)}
                        </span>
                        <span className="block text-[11px] text-slate-400">
                          cost {formatINR(p.cost_price)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {p.reorder_level} {p.unit}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          status={stockState}
                          label={
                            stockState === "out_of_stock"
                              ? "Out of Stock"
                              : stockState === "low_stock"
                              ? "Low Stock"
                              : "In Stock"
                          }
                        />
                      </td>
                      <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            title="Edit product"
                            aria-label={`Edit ${p.name}`}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            title="Delete product"
                            aria-label={`Delete ${p.name}`}
                            className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span>
                Showing{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredProducts.length)}
                </strong>{" "}
                of <strong className="text-slate-800 dark:text-slate-200">{filteredProducts.length}</strong>{" "}
                products
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Rows per page"
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value={12}>12 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="px-2 font-medium tabular-nums">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Add / Edit Product Modal */}
      {showFormModal && (
        <ModalDialog
          title={editingId ? "Edit Grocery Product" : "Add New Grocery Product"}
          subtitle="Configure SKU identification, pricing in ₹ INR, and reorder thresholds."
          onClose={() => setShowFormModal(false)}
          maxWidth="max-w-2xl"
        >
          {formError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  SKU *
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingId)}
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="SKU-VJA-01"
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm disabled:bg-slate-100 dark:border-slate-700 dark:disabled:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Product Name *
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Pesarattu Batter"
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category *
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Unit
                </label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {Array.from(new Set([...INDIAN_UNITS, form.unit])).map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Selling Price (₹) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.unit_price}
                  onChange={(e) => setForm({ ...form, unit_price: e.target.value })}
                  placeholder="120.00"
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Purchase Cost (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                  placeholder="90.00"
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reorder Level
                </label>
                <input
                  type="number"
                  min="0"
                  value={form.reorder_level}
                  onChange={(e) => setForm({ ...form, reorder_level: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums dark:border-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Default Shelf Life (days)
                </label>
                <input
                  type="number"
                  min="1"
                  value={form.default_shelf_life_days}
                  onChange={(e) =>
                    setForm({ ...form, default_shelf_life_days: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Pack size or storage notes..."
                  className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm dark:border-slate-700"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-9 items-center rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? "Saving..." : editingId ? "Save Changes" : "Create Product"}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Delete Product Confirmation */}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete Grocery Product?"
          description="This deletes the product and its linked batches from the catalog."
          detail={
            <>
              <strong>{deleteTarget.name}</strong> ({deleteTarget.sku}) · Current Stock:{" "}
              {deleteTarget.total_stock} {deleteTarget.unit}
            </>
          }
          confirmLabel="Confirm Delete"
          busy={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
