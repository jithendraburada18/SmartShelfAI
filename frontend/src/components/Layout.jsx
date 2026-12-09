import React, { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  Bot,
  Boxes,
  Clock,
  Languages,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ShoppingBasket,
  Sparkles,
  Store,
  Sun,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { NAV_TELUGU } from "../utils/format";

export const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", group: "Overview", icon: LayoutDashboard },
  { id: "analytics", label: "Analytics & Reports", group: "Overview", icon: BarChart3 },
  { id: "products", label: "Inventory Catalog", group: "Catalog & Stock", icon: Package },
  { id: "inventory", label: "Inventory Batches", group: "Catalog & Stock", icon: Boxes },
  { id: "expiry", label: "Expiry Monitoring", group: "Catalog & Stock", icon: Clock },
  { id: "recommendations", label: "AI Recommendations", group: "Intelligence", icon: Sparkles },
  { id: "recipes", label: "Recipe Combo AI", group: "Intelligence", icon: UtensilsCrossed },
  { id: "basket", label: "Market Basket AI", group: "Intelligence", icon: ShoppingBasket },
  { id: "assistant", label: "Groq AI Assistant", group: "Operations", icon: Bot },
  { id: "agents", label: "Agentic Workflows", group: "Operations", icon: Layers },
  { id: "alerts", label: "Alerts & Notifications", group: "Operations", icon: Bell },
];

const SIDEBAR_COLLAPSE_KEY = "smartshelf_sidebar_collapsed";

function getInitialCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
  } catch {
    return false;
  }
}

export function Layout({
  activePage,
  onNavigate,
  backendStatus,
  alertCount,
  lang = "en",
  onToggleLang,
  store,
  user,
  onLogout,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(getInitialCollapsed);
  const { theme, isDark, toggleTheme } = useTheme();
  const mainScrollRef = useRef(null);

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activePage]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const handleNav = (id) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const getLabel = (item) =>
    lang === "te" ? `${NAV_TELUGU[item.id] || item.label}` : item.label;

  const activeNav = NAV_ITEMS.find((n) => n.id === activePage);
  const activeTitle = activeNav ? getLabel(activeNav) : "SmartShelf AI";

  const groups = ["Overview", "Catalog & Stock", "Intelligence", "Operations"];

  const renderNavContent = (isCollapsed = false) => (
    <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-2.5 py-4">
      {groups.map((group) => {
        const items = NAV_ITEMS.filter((item) => item.group === group);
        return (
          <div key={group}>
            {!isCollapsed && (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                {group}
              </p>
            )}
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                const label = getLabel(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    title={isCollapsed ? label : undefined}
                    aria-label={label}
                    className={`group relative flex w-full items-center ${
                      isCollapsed ? "justify-center px-2" : "justify-between px-2.5"
                    } h-9 rounded-lg text-left text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-emerald-600/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/30"
                        : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-emerald-400" : "text-slate-400 group-hover:text-slate-200"
                        }`}
                      />
                      {!isCollapsed && <span className="truncate">{label}</span>}
                    </span>
                    {!isCollapsed && item.id === "alerts" && alertCount > 0 && (
                      <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                        {alertCount}
                      </span>
                    )}
                    {isCollapsed && item.id === "alerts" && alertCount > 0 && (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  const storeName = store?.store_name || "SmartShelf Store";
  const storeAddress = store?.address || "IST · ₹ INR";
  const userLabel = user?.full_name || user?.email || "Store Owner";

  const renderStatusFooter = (isCollapsed = false, showCollapseBtn = false) => (
    <div className="shrink-0 space-y-2 border-t border-slate-800 p-3 text-xs text-slate-400">
      {user && (
        <div
          className={`flex items-center ${isCollapsed ? "justify-center" : "justify-between"} gap-2 rounded-lg bg-slate-800/70 px-2.5 py-2`}
        >
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-white">{userLabel}</p>
              <p className="truncate text-[10px] text-slate-400">{user.email}</p>
            </div>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex shrink-0 items-center gap-1 rounded-md p-1 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
      <div className={`flex items-center ${isCollapsed ? "justify-center" : "justify-between"} gap-2`}>
        <div className="flex items-center gap-2 min-w-0" title="Backend API status">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              backendStatus === "online"
                ? "bg-emerald-400"
                : backendStatus === "checking"
                ? "bg-amber-400"
                : "bg-rose-400"
            }`}
          />
          {!isCollapsed && (
            <span className="truncate text-[11px] font-medium text-slate-300">
              {backendStatus === "online"
                ? "Connected · SQLite3"
                : backendStatus === "checking"
                ? "Connecting..."
                : "API Offline"}
            </span>
          )}
        </div>
        {showCollapseBtn && (
          <button
            type="button"
            onClick={toggleCollapsed}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
      {!isCollapsed && (
        <p className="truncate text-[11px] text-slate-500">{storeAddress}</p>
      )}
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Fixed Desktop Sidebar */}
      <aside
        className={`hidden h-screen shrink-0 flex-col overflow-hidden border-r border-slate-800 bg-slate-900 text-white transition-[width] duration-200 lg:flex ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-slate-800 ${
            collapsed ? "justify-center px-2" : "gap-2.5 px-4"
          }`}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-xs font-extrabold text-slate-950">
            SS
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">SmartShelf AI</p>
              <p className="truncate text-[11px] text-emerald-400" title={storeName}>
                {storeName}
              </p>
            </div>
          )}
        </div>
        {renderNavContent(collapsed)}
        {renderStatusFooter(collapsed, true)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full max-h-screen w-72 flex-col overflow-hidden bg-slate-900 text-white">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800 px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-xs font-extrabold text-slate-950">
                  SS
                </div>
                <div className="min-w-0">
                  <span className="text-sm font-bold text-white">SmartShelf AI</span>
                  <p className="truncate text-[11px] text-emerald-400">{storeName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavContent(false)}
            {renderStatusFooter(false, false)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex h-screen min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-16 shrink-0 items-center justify-between border-b border-slate-200/90 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0 truncate">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeTitle}
              </span>
              <span className="hidden items-center gap-1 pl-2 text-xs text-slate-500 md:inline-flex dark:text-slate-400">
                · <Store className="inline h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> {storeName} · ₹ INR
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Active theme: ${isDark ? "Dark" : "Light"} Mode. Click to switch.`}
              title={`Active: ${isDark ? "Dark" : "Light"} Mode (click to switch)`}
              data-theme={theme}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {isDark ? (
                <>
                  <Moon className="h-3.5 w-3.5 text-sky-400" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </button>
            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                title="Switch navigation & alert language (English / తెలుగు)"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Languages className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {lang === "te" ? "EN" : "తెలుగు"}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleNav("alerts")}
              className="hidden h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {lang === "te" ? "హెచ్చరికలు" : "Alerts"} {alertCount > 0 ? `(${alertCount})` : ""}
            </button>
            <button
              type="button"
              onClick={() => handleNav("assistant")}
              className="inline-flex h-8 items-center rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 dark:hover:bg-emerald-500"
            >
              Ask AI
            </button>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title={`Sign out (${userLabel})`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Logout</span>
              </button>
            )}
          </div>
        </header>

        <div
          ref={mainScrollRef}
          data-scroll-container="main"
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
        >
          <main className="mx-auto w-full max-w-7xl min-w-0 p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
