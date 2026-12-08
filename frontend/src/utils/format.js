/**
 * Indian / Vijayawada localization utilities:
 * - Currency: INR (₹) with en-IN grouping
 * - Date format: DD-MM-YYYY (Asia/Kolkata)
 * - Optional Telugu labels for navigation & alerts (English default)
 */

const inrFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(value) {
  const num = Number(value || 0);
  return `₹${inrFormatter.format(Number.isNaN(num) ? 0 : num)}`;
}

export function formatDateIN(isoString) {
  if (!isoString) return "";
  const datePart = String(isoString).slice(0, 10);
  const parts = datePart.split("-");
  if (parts.length !== 3) return String(isoString);
  const [yyyy, mm, dd] = parts;
  return `${dd}-${mm}-${yyyy}`;
}

export const INDIAN_UNITS = [
  "kg",
  "g",
  "L",
  "ml",
  "Packet",
  "Pack",
  "Dozen",
  "Piece",
  "Box",
  "Bottle",
  "Bunch",
];

export const INDIAN_CATEGORIES = [
  "Rice and Grains",
  "Pulses and Dals",
  "Vegetables",
  "Fruits",
  "Dairy Products",
  "Cooking Essentials",
  "Bakery and Packaged Products",
  "Regional Products",
];

export const ILLUSTRATIVE_SUPPLIERS = [
  "Vijayawada Wholesale Rice Suppliers",
  "Krishna District Vegetable Suppliers",
  "Local Dairy Distributor",
  "Guntur Spice Suppliers",
  "Andhra Pradesh Grocery Distributors",
  "Local Fruit Wholesale Market",
];

export const NAV_TELUGU = {
  dashboard: "డ్యాష్‌బోర్డ్",
  analytics: "విశ్లేషణ & నివేదికలు",
  products: "కిరాణా సరుకులు",
  inventory: "స్టాక్ & బ్యాచ్‌లు",
  expiry: "గడువు & వృథా",
  basket: "కొనుగోలు జోడీలు",
  recipes: "వంటకాల జోడీలు",
  recommendations: "AI సూచనలు",
  assistant: "AI సహాయకుడు",
  agents: "ఆటోమేషన్ పనులు",
  alerts: "హెచ్చరికలు",
};

export const ALERT_TELUGU = {
  active: "సక్రియం",
  acknowledged: "చూడబడింది",
  resolved: "పరిష్కరించబడింది",
  critical: "అత్యవసరం",
  warning: "హెచ్చరిక",
  info: "సమాచారం",
};
