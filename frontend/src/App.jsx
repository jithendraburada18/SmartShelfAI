import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import { Layout } from "./components/Layout";
import { LoadingSpinner } from "./components/UiStates";
import { useAuth } from "./context/AuthContext";
import AgentsPage from "./pages/AgentsPage";
import AlertsPage from "./pages/AlertsPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import AssistantPage from "./pages/AssistantPage";
import AuthPages, { StoreSetupPage } from "./pages/AuthPages";
import DashboardPage from "./pages/DashboardPage";
import ExpiryPage from "./pages/ExpiryPage";
import InventoryPage from "./pages/InventoryPage";
import MarketBasketPage from "./pages/MarketBasketPage";
import ProductsPage from "./pages/ProductsPage";
import RecipesPage from "./pages/RecipesPage";
import RecommendationsPage from "./pages/RecommendationsPage";

export default function App() {
  const { firebaseUser, user, store, needsStoreSetup, authLoading, logout } = useAuth();
  const [activePage, setActivePage] = useState("dashboard");
  const [backendStatus, setBackendStatus] = useState("checking");
  const [alertCount, setAlertCount] = useState(0);
  const [lang, setLang] = useState("en");

  const storeId = store?.id ?? null;

  const refreshShellStatus = useCallback(async () => {
    try {
      await api.health();
      setBackendStatus("online");
      if (storeId) {
        const activeAlerts = await api.listAlerts("active");
        setAlertCount(activeAlerts.length);
      } else {
        setAlertCount(0);
      }
    } catch {
      setBackendStatus("offline");
    }
  }, [storeId]);

  useEffect(() => {
    refreshShellStatus();
  }, [refreshShellStatus]);

  useEffect(() => {
    setActivePage("dashboard");
  }, [storeId]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-sm font-extrabold text-white shadow-sm">
          SS
        </div>
        <LoadingSpinner label="Verifying SmartShelf session..." />
      </div>
    );
  }

  if (!firebaseUser || !user) {
    return <AuthPages />;
  }

  if (needsStoreSetup || !store) {
    return <StoreSetupPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case "dashboard":
        return <DashboardPage onNavigate={setActivePage} />;
      case "analytics":
        return <AnalyticsPage onNavigate={setActivePage} />;
      case "products":
        return <ProductsPage />;
      case "inventory":
        return <InventoryPage />;
      case "expiry":
        return <ExpiryPage onNavigate={setActivePage} />;
      case "basket":
        return <MarketBasketPage />;
      case "recipes":
        return <RecipesPage />;
      case "recommendations":
        return <RecommendationsPage onNavigate={setActivePage} />;
      case "assistant":
        return <AssistantPage />;
      case "agents":
        return <AgentsPage />;
      case "alerts":
        return <AlertsPage onAlertsChanged={refreshShellStatus} lang={lang} />;
      default:
        return <DashboardPage onNavigate={setActivePage} />;
    }
  };

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      backendStatus={backendStatus}
      alertCount={alertCount}
      lang={lang}
      onToggleLang={() => setLang((prev) => (prev === "en" ? "te" : "en"))}
      store={store}
      user={user}
      onLogout={logout}
    >
      {renderPage()}
    </Layout>
  );
}
