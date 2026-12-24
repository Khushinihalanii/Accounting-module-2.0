# FIDS Accounting ERP — Production Deployment Guide

This guide covers deploying **FIDS Accounting ERP** (including Accounting, Inventory, and the integrated Breeder Module) across **Vercel** (Frontend), **Render** (Backend), and your **existing MongoDB Atlas cluster** without altering existing schemas or application data.

---

## 1. Project Deployment Architecture

```text
Browser (User)
   │
   ▼  HTTPS (React SPA + React Router)
Vercel (`client/`)
   │  VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api
   ▼  HTTPS + CORS + Bearer JWT / Cross-Site Cookie (`SameSite=None; Secure`)
Render (`server/` — Node.js >= 22 Express HTTP Server on 0.0.0.0:$PORT)
   │  MONGODB_URI=mongodb+srv://.../<existing_database_name>
   ▼  TLS / SRV
Existing MongoDB Atlas Cluster
```

### Repository Structure
- **Frontend Root**: `client/` (Vite 8 + React 19 + React Router 7)
- **Backend Root**: `server/` (Node.js ESM + Express 4 + Mongoose 8)
- **Backend Entrypoint**: `server/src/server.js` (imports Express app from `server/src/app.js`)

---

## 2. Frontend Deployment Instructions (Vercel)

1. Push your latest approved branch (for example `breeder` or `main`) to GitHub.
2. Open **Vercel Dashboard** → **Add New…** → **Project** and import your GitHub repository.
3. Configure **Project Settings**:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `client` *(Recommended; if you leave Root Directory empty at repo root, the root `vercel.json` is configured to build `client/` into `client/dist` automatically)*
   - **Build Command**: `npm run build` *(when Root Directory is `client`)* or `npm run build --prefix client` *(when Root Directory is repo root)*
   - **Output Directory**: `dist` *(when Root Directory is `client`)* or `client/dist` *(when Root Directory is repo root)*
4. Add the Environment Variable in Vercel **Settings → Environment Variables**:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com/api`
   - Enable it for **Production** (and **Preview** if testing preview branches).
5. Deploy.
   - SPA route rewrites are preconfigured in both [client/vercel.json](client/vercel.json) and [vercel.json](vercel.json) so refreshing deep routes like `/breeder/breeds` or `/login` serves `index.html` instead of `404`.
6. Copy your live Vercel URL (e.g. `https://fids-erp.vercel.app`) — you will set this in Render's `CLIENT_ORIGIN` variable.

> **Important:** After changing `VITE_API_BASE_URL` in Vercel, you **must redeploy** the frontend because Vite bakes `VITE_*` variables into the bundle at build time.

---

## 3. Backend Deployment Instructions (Render)

1. Open **Render Dashboard** → **New +** → **Web Service** and connect the same GitHub repository.
2. Configure the Web Service:
   - **Branch**: your deployment branch (`breeder` or `main`)
   - **Root Directory**: `server`
   - **Runtime**: `Node` (Node.js `>= 22.0.0`, defined in `server/package.json`)
   - **Build Command**: `npm install`
   - **Start Command**: `npm start` *(executes `node src/server.js`)*
   - **Health Check Path**: `/api/health`
3. Configure all required **Environment Variables** under Render **Environment** (see Section 4).
4. Deploy the service. Render injects `PORT` automatically, and `server/src/server.js` binds to `0.0.0.0:$PORT`.
5. Once live, note your Render URL (e.g. `https://fids-erp-api.onrender.com`) and verify:
   - `https://<your-render-service>.onrender.com/api/health` returns `200` (`status: "healthy"`)
   - `https://<your-render-service>.onrender.com/api/health/db` returns `200` (`database: "connected"`)

---

## 4. Required Environment Variables

> Never commit `.env` files. Both `server/.env` and any local `.env` files are excluded by `.gitignore`. Use [server/.env.example](server/.env.example) and [client/.env.example](client/.env.example) as templates.

### Backend (`server/` on Render)

| Variable | Required | Production Value / Example | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | **Yes** | `production` | Enables secure cross-origin cookies, trust proxy, production CORS, and redacted error responses. |
| `PORT` | **Yes** | *(Auto-set by Render)* | Fallback in code is `5000`; Render injects its port automatically. |
| `MONGODB_URI` | **Yes** | `mongodb+srv://<user>:<pass>@<host>/<db_name>?retryWrites=true&w=majority` | Must explicitly include your existing Atlas database name. |
| `CLIENT_ORIGIN` | **Yes** | `https://<your-vercel-app>.vercel.app` | No trailing slash. Supports comma-separated multiple origins. |
| `CORS_ALLOWED_ORIGINS` | Optional | `https://erp.yourdomain.com,https://preview.vercel.app` | Optional additional allowed browser origins (comma-separated). |
| `JWT_SECRET` | **Yes** | *(64+ char random secret)* | Signing secret for JWT authentication tokens. |
| `JWT_EXPIRES_IN` | Optional | `24h` | JWT expiry duration. |
| `SESSION_SECRET` | **Recommended** | *(64+ char random secret)* | Cookie parser signing secret. |
| `SUPER_ADMIN_SETUP_KEY` | Optional | *(Random setup key)* | Set only while running `npm run setup:admin` on the server for the very first Super Admin (see README), then remove it. There is no web setup page. |
| `BREEDER_ALLOW_TEST_MASTERS` | **Yes** | `false` | Keeps temporary Breeder `TEST` masters disabled in production. |

### Frontend (`client/` on Vercel)

| Variable | Required | Production Value / Example | Notes |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | **Yes** | `https://<your-render-service>.onrender.com/api` | Must point to your live Render backend `/api` base URL. |

---

## 5. MongoDB Atlas Configuration

To preserve your existing database and allow Render to connect reliably:

1. **Preserve Existing Database & Data**:
   - Keep the exact existing database name at the end of `MONGODB_URI` (e.g. `...mongodb.net/<existing_database_name>?retryWrites=true&w=majority`).
   - Do **not** run destructive seed/drop scripts against production Atlas.
   - `server/src/config/env.js` validates at startup that `MONGODB_URI` includes an explicit database name.
2. **Database User Permissions**:
   - Ensure the Atlas Database User in `MONGODB_URI` has `readWrite` permissions on your existing database (`Database Access` in Atlas).
   - Special characters in the database password (`@`, `:`, `/`, `#`, `?`, `%`) must be URL-encoded.
3. **Network Access (IP Whitelisting)**:
   - Render outbound IPs are dynamic unless you configure static outbound IPs on a paid Render plan.
   - **Recommended with Static Outbound IPs (Paid Render)**: Copy Render's static outbound IP addresses from your Render service's **Connect / Outbound** panel and add those exact IPs in MongoDB Atlas **Security → Network Access**.
   - **Dynamic Outbound IPs (Render Free / Starter)**: Add `0.0.0.0/0` in Atlas **Network Access** and enforce strong database user credentials + TLS (`mongodb+srv://`).

---

## 6. CORS, Cookies & API URL Configuration

- **Frontend API Client** (`client/src/api/client.js`, `client/src/api/receivableInvoices.js`):
  - Uses `resolveApiBaseUrl()` reading `import.meta.env.VITE_API_BASE_URL` (trailing slashes stripped; falls back to `/api` only in local Vite dev).
  - Sends `Authorization: Bearer <token>`, `X-Company-Id`, `X-Branch-Id`, `X-Active-Role-Context`, and `credentials: 'include'`.
- **Backend CORS** (`server/src/app.js`):
  - Only allows origins listed in `CLIENT_ORIGIN` and `CORS_ALLOWED_ORIGINS` when `NODE_ENV=production` (localhost origins are disabled in production).
  - Enables `credentials: true`, required custom headers (`Authorization`, `X-Branch-Id`, `X-Company-Id`, `X-Active-Role-Context`), and exposes `Content-Disposition` for PDF invoice downloads.
- **Cross-Origin Cookies & Proxy** (`server/src/app.js`, `server/src/controllers/authController.js`):
  - Enables `app.set('trust proxy', 1)` in production/Render so `express-rate-limit` tracks real client IPs from `X-Forwarded-For`.
  - Sets `fids_token` cookie with `httpOnly: true`, `secure: true`, `sameSite: 'none'` in `NODE_ENV=production` so cross-domain auth between `*.vercel.app` and `*.onrender.com` works properly.

---

## 7. Build and Start Commands

| Target | Working Directory | Install Command | Build Command | Start / Output |
| --- | --- | --- | --- | --- |
| **Backend (Render)** | `server` | `npm install` | `npm install` | `npm start` (`node src/server.js`) |
| **Frontend (Vercel, Root = `client`)** | `client` | `npm install` | `npm run build` (`vite build`) | Output directory: `dist` |
| **Frontend (Vercel, Root = repo root)** | `.` | `npm install --prefix client` | `npm run build --prefix client` | Output directory: `client/dist` |

---

## 8. Post-Deployment Testing Checklist

1. **Backend Health**: Visit `https://<render-url>/api/health` → expect `200` with `success: true`, `status: "healthy"`.
2. **Atlas DB Connection**: Visit `https://<render-url>/api/health/db` → expect `200` with `database: "connected"` (with internal `databaseName`/`host` redacted).
3. **Frontend Load & Deep Link Refresh**: Open `https://<vercel-url>/login`, then navigate to a nested route (e.g. `/breeder/breeds` after login) and press **F5** refresh → should render cleanly without Vercel `404`.
4. **Authentication & Role Context**:
   - Sign in with an active ERP or Breeder Supervisor user.
   - Verify `POST /api/auth/login` returns `200` and browser DevTools Network tab shows `Access-Control-Allow-Origin: https://<vercel-url>`.
   - Verify logout clears the session cleanly.
5. **Multi-Company & Branch Operations**:
   - Switch active company and branch in the top bar and reload data in Accounting (Ledgers, Vouchers) and Breeder (Sheds, Flocks, Daily Shed Performance, Reports).
6. **PDF Download**: Generate a Receivable Invoice PDF and confirm browser download works with filename preserved.
7. **Breeder Security Check**: Confirm `BREEDER_ALLOW_TEST_MASTERS=false` is active in Render and `/feed-details/master-options` does not expose `TEST - ...` options in production.

---

## 9. Common Deployment Errors & Solutions

| Error | Cause | Solution |
| --- | --- | --- |
| **`"Request failed"` on Login (404 / 405)** | `VITE_API_BASE_URL` is missing in Vercel, so `/api/auth/login` hits Vercel static hosting instead of Render. | Set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api` in Vercel Environment Variables and **Redeploy**. |
| **`CORS origin ... not allowed by policy`** | `CLIENT_ORIGIN` on Render does not exactly match your Vercel domain (or has a trailing `/` or wrong protocol). | Set `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app` in Render (no trailing slash). Include any custom/preview URL in `CORS_ALLOWED_ORIGINS`. |
| **`ATLAS_IP_NOT_WHITELISTED` / `503`** | MongoDB Atlas Network Access blocks Render's outbound IP. | Whitelist Render's static outbound IPs (or `0.0.0.0/0` for dynamic IPs) in MongoDB Atlas **Network Access**. |
| **`404 NOT_FOUND` on Page Refresh in Vercel** | Missing SPA rewrite rules for React Router client routes. | Keep `client/vercel.json` (or root `vercel.json`) with rewrite `"/(.*)" -> "/index.html"`. |
| **`FATAL CONFIGURATION ERROR` on Render Boot** | Missing `MONGODB_URI`, missing DB name in `MONGODB_URI`, or missing `JWT_SECRET`. | Verify `MONGODB_URI` ends with `/<existing_db_name>` and `JWT_SECRET` is set in Render Environment Variables. |
| **Slow First Login / `503` on Render Free Plan** | Render free web services spin down after inactivity (~30–50s cold wake-up). | Wait briefly and retry (client automatically retries `502`/`503`/`504`), or upgrade to an always-on Render instance for zero cold starts. |
| **`429 AUTH_RATE_LIMIT_EXCEEDED`** | More than 20 login requests in 15 minutes from the same IP. | Wait 15 minutes before retrying; `trust proxy` is enabled so users don't share one global rate-limit bucket behind Render's proxy. |
