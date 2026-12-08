# SmartShelf AI — Vijayawada Grocery Inventory, Expiry & Retail Intelligence

SmartShelf AI is a full-stack Generative AI and retail analytics platform localized for **Vijayawada, Andhra Pradesh, India** (`₹` INR currency, `Asia/Kolkata` IST timezone, `DD-MM-YYYY` dates, Indian grocery categories/units, and optional Telugu UI labels), built with **React + Vite + Tailwind CSS**, **FastAPI**, **SQLite3**, **mlxtend (Apriori / FP-Growth)**, and **Groq Cloud API**.

---

## Tech Stack

- **Frontend**: React.js (19), HTML5, CSS, JavaScript, Tailwind CSS v4, Vite 6, Lucide Icons
- **Backend**: Python 3.12, FastAPI, Pydantic v2, Uvicorn (local), Gunicorn + `UvicornWorker` (production)
- **Database**: Persistent SQLite3 (`backend/data/smartshelf.db`) with foreign keys enabled
- **Analytics & AI**:
  - Market Basket Analysis: `mlxtend` (`fpgrowth` and `apriori`)
  - Semantic Search: Hugging Face `sentence-transformers/all-MiniLM-L6-v2` + FAISS when installed, with TF-IDF cosine fallback
  - Conversational AI: Groq Cloud API (`GROQ_API_KEY` stored strictly in backend environment variables)
- **Testing & CI**: `pytest` + `FastAPI TestClient`, GitHub Actions CI, Vercel (frontend) & Gunicorn (backend)

---

## Project Modules (All 10 Implemented)

1. **Grocery Product Management** (`/api/products`) — SKU catalog CRUD, pricing, reorder levels, category & search filters
2. **Inventory & Batch Management** (`/api/inventory/batches`) — Batch tracking ordered by FEFO (First-Expired, First-Out) with stock adjustments
3. **Market Basket Analysis** (`/api/market-basket`) — Apriori & FP-Growth association rules + POS basket transaction recording
4. **Recipe-Based Product Pairing** (`/api/recipes`) — Recipe catalog, stock readiness %, bundle pricing, and companion product pairings
5. **Expiry Monitoring & Wastage Estimation** (`/api/expiry/summary`) — Near-expiry/expired detection, cost/retail wastage estimates, markdown suggestions
6. **Combined AI Recommendation Engine** (`/api/recommendations`) — Combines basket rules, recipe pairings, expiry urgency, and semantic matching
7. **Groq-Powered SmartShelf AI Assistant** (`/api/assistant/chat`) — Grounded in live SQLite3 telemetry (never exposes `GROQ_API_KEY` to frontend)
8. **Agentic AI Workflows** (`/api/agents`) — Multi-step `expiry_rescue`, `restock_planner`, and `wastage_mitigation` pipelines with persistent audit runs
9. **Alerts & Notifications** (`/api/alerts`) — Automatic alert sync + `active` / `acknowledged` / `resolved` workflow
10. **Reports & Analytics** (`/api/reports/overview`, `/api/reports/export/inventory.csv`) — Store KPIs, category valuation, and CSV export

---

## Local Setup & Run Instructions

### 1. Backend (FastAPI + SQLite3)

```powershell
cd c:\Users\admin\Desktop\SmartShelfAI
copy backend\.env.example backend\.env
# Optional: edit backend\.env and add your GROQ_API_KEY

backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

API docs available at `http://127.0.0.1:8000/docs`.

### 2. Frontend (React + Vite + Tailwind CSS)

```powershell
cd c:\Users\admin\Desktop\SmartShelfAI
copy frontend\.env.example frontend\.env
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173` in your browser.

---

## Automated Testing

### Backend (`pytest`)
```powershell
backend\.venv\Scripts\pytest.exe -c backend\pytest.ini -v
```

### Frontend Production Build
```powershell
npm --prefix frontend run build
```

---

## Deployment

### Frontend on Vercel
- Set **Root Directory** to `frontend`
- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variable: `VITE_API_BASE_URL=https://your-backend-host.example.com`
- `frontend/vercel.json` handles SPA rewrites.

### Backend on Gunicorn-Compatible Linux Hosting (Render / Railway / VPS)
- Set **Root Directory** to `backend`
- Start Command (also in `backend/Procfile`):
  ```bash
  gunicorn -c gunicorn.conf.py app.main:app
  ```
- Environment Variables:
  - `GROQ_API_KEY=<your_groq_key>`
  - `CORS_ORIGINS=https://your-vercel-app.vercel.app`
  - `DATABASE_PATH=./data/smartshelf.db`
