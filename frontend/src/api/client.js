/**
 * Centralized REST API client for SmartShelf AI FastAPI backend.
 * Never store secrets or GROQ_API_KEY in frontend code.
 */

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") || "http://127.0.0.1:8000";

function formatErrorDetail(data, status) {
  if (!data) return `Request failed with status ${status}`;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((err) => `${(err.loc || []).slice(-1)[0] || "field"}: ${err.msg}`)
      .join("; ");
  }
  return `Request failed with status ${status}`;
}

async function request(path, options = {}) {
  const url = `${API_BASE_URL}${path}`;
  const config = {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  };

  let response;
  try {
    response = await fetch(url, config);
  } catch {
    throw new Error(
      `Cannot reach SmartShelf backend at ${API_BASE_URL}. Start FastAPI or check VITE_API_BASE_URL.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    throw new Error(formatErrorDetail(isJson ? payload : null, response.status));
  }
  return payload;
}

export const api = {
  // Health
  health: () => request("/health"),

  // Module 1: Products
  listProducts: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set("category", params.category);
    if (params.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/products${suffix}`);
  },
  createProduct: (body) =>
    request("/api/products", { method: "POST", body: JSON.stringify(body) }),
  updateProduct: (id, body) =>
    request(`/api/products/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteProduct: (id) =>
    request(`/api/products/${id}`, { method: "DELETE" }),

  // Module 2: Inventory & Batches
  listBatches: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.product_id) qs.set("product_id", params.product_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/api/inventory/batches${suffix}`);
  },
  getInventoryRecommendations: () => request("/api/inventory/recommendations"),
  createBatch: (body) =>
    request("/api/inventory/batches", { method: "POST", body: JSON.stringify(body) }),
  updateBatch: (batchId, body) =>
    request(`/api/inventory/batches/${batchId}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  adjustBatch: (batchId, body) =>
    request(`/api/inventory/batches/${batchId}/adjust`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteBatch: (batchId) =>
    request(`/api/inventory/batches/${batchId}`, { method: "DELETE" }),

  // Module 3: Market Basket Analysis
  getBasketRules: ({ algorithm = "fpgrowth", min_support = 0.15, min_confidence = 0.5 } = {}) => {
    const qs = new URLSearchParams({
      algorithm,
      min_support: String(min_support),
      min_confidence: String(min_confidence),
    });
    return request(`/api/market-basket/rules?${qs.toString()}`);
  },
  listTransactions: (limit = 25) =>
    request(`/api/market-basket/transactions?limit=${limit}`),
  recordTransaction: (product_ids) =>
    request("/api/market-basket/transactions", {
      method: "POST",
      body: JSON.stringify({ product_ids }),
    }),

  // Module 4: Recipes & Expiry-Based Combo Optimization
  listRecipes: (productId = null) =>
    request(productId ? `/api/recipes?product_id=${productId}` : "/api/recipes"),
  createRecipe: (body) =>
    request("/api/recipes", { method: "POST", body: JSON.stringify(body) }),
  updateRecipe: (recipeId, body) =>
    request(`/api/recipes/${recipeId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteRecipe: (recipeId) =>
    request(`/api/recipes/${recipeId}`, { method: "DELETE" }),
  getRecipePairings: (productId) =>
    request(`/api/recipes/pairings/${productId}`),
  getRecipeCombos: ({ window_days = 3, status = "all", refresh = false } = {}) => {
    const qs = new URLSearchParams({
      window_days: String(window_days),
      refresh: String(refresh),
    });
    if (status && status !== "all") qs.set("status", status);
    return request(`/api/recipes/combos?${qs.toString()}`);
  },
  generateRecipeCombos: (window_days = 3) =>
    request("/api/recipes/combos/generate", {
      method: "POST",
      body: JSON.stringify({ window_days }),
    }),
  updateRecipeCombo: (comboId, body) =>
    request(`/api/recipes/combos/${comboId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // Module 5: Expiry & Wastage
  getExpirySummary: (warningDays = 3) =>
    request(`/api/expiry/summary?warning_days=${warningDays}`),

  // Module 6: Combined AI Recommendations
  getRecommendations: ({ product_id = null, query = "", limit = 6 } = {}) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (product_id) qs.set("product_id", String(product_id));
    if (query?.trim()) qs.set("query", query.trim());
    return request(`/api/recommendations?${qs.toString()}`);
  },

  // Module 7: Groq Assistant
  chatAssistant: (message, include_live_context = true) =>
    request("/api/assistant/chat", {
      method: "POST",
      body: JSON.stringify({ message, include_live_context }),
    }),

  // Module 8: Agentic Workflows
  listAgentRuns: (limit = 15) => request(`/api/agents/runs?limit=${limit}`),
  runAgentWorkflow: (body) =>
    request("/api/agents/run", { method: "POST", body: JSON.stringify(body) }),

  // Module 9: Alerts
  listAlerts: (status = "") =>
    request(status ? `/api/alerts?status=${status}` : "/api/alerts"),
  syncAlerts: (warningDays = 3) =>
    request(`/api/alerts/sync?warning_days=${warningDays}`, { method: "POST" }),
  updateAlertStatus: (alertId, status) =>
    request(`/api/alerts/${alertId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  // Module 10: Reports
  getReportsOverview: () => request("/api/reports/overview"),
  getInventoryCsvUrl: () => `${API_BASE_URL}/api/reports/export/inventory.csv`,
};
