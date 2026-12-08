import React, { useEffect } from "react";
import {
  AlertCircle,
  Apple,
  Box,
  Carrot,
  CheckCircle2,
  Croissant,
  Flame,
  Info,
  Loader2,
  Milk,
  RefreshCw,
  Sprout,
  Wheat,
  X,
} from "lucide-react";

export function PageHeader({ title, subtitle, badge, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-slate-200/80 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            {title}
          </h1>
          {badge && (
            <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = "slate", onClick, active = false }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400",
    blue: "bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-400",
    amber: "bg-orange-50 text-orange-600 dark:bg-orange-950/70 dark:text-orange-400",
    rose: "bg-rose-50 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400",
    indigo: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400",
  };

  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      {...(onClick ? { type: "button", onClick } : {})}
      className={`w-full rounded-xl border bg-white p-4 text-left shadow-xs transition-colors dark:bg-slate-900 ${
        active
          ? "border-emerald-500 ring-2 ring-emerald-500/15 dark:border-emerald-500"
          : "border-slate-200/90 dark:border-slate-800"
      } ${onClick ? "cursor-pointer hover:border-slate-300 dark:hover:border-slate-700" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {value}
          </p>
          {hint && (
            <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>
          )}
        </div>
        {Icon && (
          <div className={`shrink-0 rounded-lg p-2.5 ${tones[tone] || tones.slate}`}>
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>
    </Tag>
  );
}

export function SectionCard({ title, subtitle, icon: Icon, action, children, noPadding = false, className = "" }) {
  return (
    <section
      className={`min-w-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {Icon && <Icon className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
              <span className="truncate">{title}</span>
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function LoadingSpinner({ label = "Loading data..." }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200/90 bg-white py-14 text-slate-500 shadow-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-600 dark:text-emerald-400" />
      <p className="mt-2.5 text-sm font-medium">{label}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 sm:flex-row sm:items-center sm:justify-between dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
        <p className="text-sm font-medium">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-rose-700 shadow-xs ring-1 ring-rose-200 hover:bg-rose-100 dark:bg-slate-900 dark:text-rose-300 dark:ring-rose-800 dark:hover:bg-rose-950"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200">
      <div className="flex items-center gap-2.5">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p className="text-sm font-medium">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
      <div className="rounded-full bg-slate-100 p-2.5 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <Info className="h-5 w-5" />
      </div>
      <h3 className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function StatusBadge({ status, label }) {
  const map = {
    healthy: {
      cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800",
      dot: "bg-emerald-500",
    },
    in_stock: {
      cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800",
      dot: "bg-emerald-500",
    },
    resolved: {
      cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800",
      dot: "bg-emerald-500",
    },
    completed: {
      cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800",
      dot: "bg-emerald-500",
    },
    info: {
      cls: "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-950/70 dark:text-sky-300 dark:ring-sky-800",
      dot: "bg-sky-500",
    },
    approved: {
      cls: "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-950/70 dark:text-sky-300 dark:ring-sky-800",
      dot: "bg-sky-500",
    },
    recommended: {
      cls: "bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-indigo-800",
      dot: "bg-indigo-500",
    },
    acknowledged: {
      cls: "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800",
      dot: "bg-orange-500",
    },
    pending_approval: {
      cls: "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800",
      dot: "bg-orange-500",
    },
    near_expiry: {
      cls: "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800",
      dot: "bg-orange-500",
    },
    expiring_soon: {
      cls: "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800",
      dot: "bg-orange-500",
    },
    warning: {
      cls: "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800",
      dot: "bg-orange-500",
    },
    low_stock: {
      cls: "bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800",
      dot: "bg-orange-500",
    },
    critical: {
      cls: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800",
      dot: "bg-rose-500",
    },
    expired: {
      cls: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800",
      dot: "bg-rose-500",
    },
    out_of_stock: {
      cls: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800",
      dot: "bg-rose-500",
    },
    active: {
      cls: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800",
      dot: "bg-rose-500",
    },
    active_offer: {
      cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:ring-emerald-800",
      dot: "bg-emerald-500",
    },
    rejected: {
      cls: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
      dot: "bg-slate-400",
    },
  };

  const style = map[status] || {
    cls: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
    dot: "bg-slate-400",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${style.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {label || status}
    </span>
  );
}

export function ModalDialog({ title, subtitle, onClose, maxWidth = "max-w-xl", children }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  description,
  detail,
  confirmLabel = "Confirm Delete",
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <ModalDialog title={title} subtitle={description} onClose={() => !busy && onCancel()} maxWidth="max-w-md">
      <div className="space-y-4">
        {detail && (
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {detail}
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex h-9 items-center rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

export function CategoryIcon({ category }) {
  const key = String(category || "").toLowerCase();
  let Icon = Box;
  let cls = "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";

  if (key.includes("rice") || key.includes("grain")) {
    Icon = Wheat;
    cls = "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300";
  } else if (key.includes("pulse") || key.includes("dal")) {
    Icon = Sprout;
    cls = "bg-yellow-50 text-yellow-700 dark:bg-yellow-950/60 dark:text-yellow-300";
  } else if (key.includes("vegetable")) {
    Icon = Carrot;
    cls = "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300";
  } else if (key.includes("fruit")) {
    Icon = Apple;
    cls = "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300";
  } else if (key.includes("dairy")) {
    Icon = Milk;
    cls = "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300";
  } else if (key.includes("cooking") || key.includes("essential") || key.includes("spice")) {
    Icon = Flame;
    cls = "bg-orange-50 text-orange-600 dark:bg-orange-950/60 dark:text-orange-300";
  } else if (key.includes("bakery") || key.includes("packaged")) {
    Icon = Croissant;
    cls = "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300";
  }

  return (
    <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${cls}`}>
      <Icon className="h-4 w-4" />
    </span>
  );
}

export function HorizontalBarList({ items, formatValue = (v) => String(v), barClass = "bg-emerald-600" }) {
  const maxVal = Math.max(1, ...items.map((i) => Number(i.value || 0)));
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.min(100, Math.round((Number(item.value || 0) / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                {item.label}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formatValue(item.value)}
                {item.subValue && (
                  <span className="ml-1.5 font-normal text-slate-400">{item.subValue}</span>
                )}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full ${item.barClass || barClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
