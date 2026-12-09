import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import { Layout } from "./components/Layout";
import AgentsPage from "./pages/AgentsPage";
import AlertsPage from "./pages/AlertsPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import AssistantPage from "./pages/AssistantPage";
import DashboardPage from "./pages/DashboardPage";
import ExpiryPage from "./pages/ExpiryPage";
import InventoryPage from "./pages/InventoryPage";
import MarketBasketPage from "./pages/MarketBasketPage";
import ProductsPage from "./pages/ProductsPage";
import RecipesPage from "./pages/RecipesPage";
import RecommendationsPage from "./pages/RecommendationsPage";

export default function App() {
  const [activePage, setActivePage] = useState("dashboard");
  const [backendStatus, setBackendStatus] = useState("checking");
  const [alertCount, setAlertCount] = useState(0);
  const [lang, setLang] = useState("en");

  const refreshShellStatus = useCallback(async () => {
    try {
      await api.health();
      setBackendStatus("online");
      const activeAlerts = await api.listAlerts("active");
      setAlertCount(activeAlerts.length);
    } catch {
      setBackendStatus("offline");
    }
  }, []);

  useEffect(() => {
    refreshShellStatus();
  }, [refreshShellStatus]);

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
    >
      {renderPage()}
    </Layout>
  );
}
