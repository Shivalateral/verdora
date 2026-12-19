# VERDORA — Production Deployment Guide (Vercel + Render + PostgreSQL)

> **Status:** Prepared & build-verified locally. **No cloud service has been deployed yet** — follow the steps below after pushing the repo to GitHub. No live URLs or credentials are invented in this guide.

---

## 1. Actual Repository Structure

```text
verdora/
├── .gitignore                  # Blocks .env, *.db*, backend/uploads/*, node_modules, .venv, dist
├── render.yaml                 # Render Blueprint (FastAPI Web Service + Managed PostgreSQL)
├── backend/
│   ├── requirements.txt        # Production Python deps (includes qrcode[pil], pillow, websockets, psycopg2-binary)
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── alembic/env.py          # Uses settings.database_url_normalized (auto-fixes postgres://)
│   ├── .env.example            # Template only — no real secrets
│   └── app/main.py             # FastAPI ASGI entry point (app.main:app)
└── frontend/                   # Single pure-JavaScript React + Vite codebase (0 TypeScript files)
    ├── vercel.json             # SPA fallback rewrite (/(.*) -> /index.html) + security headers
    ├── .env.example            # Template only — no real secrets
    ├── package.json            # build, build:buyer, build:admin, build:delivery
    └── src/                    # Switches portal via VITE_PORTAL_MODE=buyer | admin | delivery
```

---

## 2. Step 1 — Push to GitHub Safely

From `c:\Users\kkshi\Downloads\AI\verdora`:

```powershell
git init
git add .
git status   # Confirm backend/.env, *.db, and backend/uploads/* are NOT staged!
git commit -m "Prepare Verdora for Vercel + Render production deployment"
git remote add origin https://github.com/<YOUR_USER>/<YOUR_REPO>.git
git branch -M main
git push -u origin main
```

---

## 3. Step 2 — Deploy FastAPI Backend + PostgreSQL on Render

You can either import **`render.yaml`** as a **Blueprint** in Render, or create the service manually with these exact settings:

| Setting | Value |
| :--- | :--- |
| **Root Directory** | `backend` |
| **Runtime** | `Python 3` (`PYTHON_VERSION=3.12.5`) |
| **Build Command** | `pip install --upgrade pip && pip install -r requirements.txt` |
| **Start Command** | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| **Health Check Path** | `/health` |
| **Health Check Response** | `{"status":"healthy","service":"Verdora Commerce Platform",...}` |

### Render Environment Variables (Backend-Only — Never Put in Vercel)

| Variable | Required? | Notes |
| :--- | :---: | :--- |
| `DATABASE_URL` | **Yes** | Render Managed PostgreSQL connection string (`postgres://` and `postgresql://` are auto-normalized to `postgresql+psycopg2://`) |
| `SECRET_KEY` | **Yes** | Random 64-char secret (`generateValue: true` in `render.yaml`) |
| `OWNER_PROVISION_KEY` | **Yes** | Strong secret key required to provision a new Store Owner |
| `APP_ENV` | **Yes** | `production` |
| `DEBUG` | **Yes** | `false` |
| `CORS_ORIGINS` | **Yes** | Comma-separated Vercel URLs with **no trailing slashes**, e.g. `https://shop.yourdomain.com,https://admin.yourdomain.com,https://delivery.yourdomain.com` |
| `REDIS_URL` | Optional | Managed Redis URL (falls back to in-memory cache/rate limiter if unset) |
| `RAZORPAY_KEY_ID` | Optional | Keep `RAZORPAY_MODE=test` until live KYC & webhooks are verified |
| `RAZORPAY_KEY_SECRET` | Optional | Backend-only |
| `RAZORPAY_WEBHOOK_SECRET` | Optional | Backend-only |
| `CLOUDINARY_CLOUD_NAME` | Optional | Recommended for persistent product/delivery uploads (Render disk is ephemeral!) |
| `CLOUDINARY_API_KEY` | Optional | Backend-only |
| `CLOUDINARY_API_SECRET` | Optional | Backend-only |
| `AI_API_KEY` | Optional | Backend-only (`VERDORA_ASSISTANT`) |
| `RESEND_API_KEY` | Optional | Backend-only (requires verified domain in Resend to send to any buyer email) |
| `RESEND_FROM_EMAIL` | Optional | e.g. `VERDORA <orders@yourdomain.com>` |
| `SMTP_USER` / `SMTP_PASSWORD` | Optional | Gmail App Password fallback if not using a verified Resend domain |

> **Database Initialization:** Tables are created automatically on startup (`Base.metadata.create_all`) and seeded idempotently. Note that `backend/alembic/versions/` currently has **no checked-in revision file**; run `alembic revision --autogenerate -m "initial"` against your staging PostgreSQL database before relying on `alembic upgrade head` for future schema changes.

---

## 4. Step 3 — Deploy Three Separate Vercel Projects

Import the **same GitHub repository** **three times** on Vercel — one project per portal. Every project uses the **same Root Directory (`frontend`)** and **Build Command (`npm run build`)**, differing only by `VITE_PORTAL_MODE` and domain.

`frontend/vercel.json` is already included so SPA client-side routes (`/owner`, `/orders/123`, `/products?category=fruits`) never return `404`.

### Project A — Buyer Storefront
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_PORTAL_MODE` = `buyer`
  - `VITE_API_BASE_URL` = `https://<YOUR_RENDER_SERVICE>.onrender.com/api/v1`

### Project B — Owner & Admin Command Center
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_PORTAL_MODE` = `admin`
  - `VITE_API_BASE_URL` = `https://<YOUR_RENDER_SERVICE>.onrender.com/api/v1`
  - `VITE_BUYER_URL` = `https://shop.yourdomain.com` (or Buyer `.vercel.app` URL)
  - `VITE_DELIVERY_URL` = `https://delivery.yourdomain.com` (or Delivery `.vercel.app` URL)

### Project C — Delivery Partner Mobile App
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**
  - `VITE_PORTAL_MODE` = `delivery`
  - `VITE_API_BASE_URL` = `https://<YOUR_RENDER_SERVICE>.onrender.com/api/v1`

> **WebSockets in Production:** `frontend/src/lib/useOrderSync.js` automatically converts `https://...` in `VITE_API_BASE_URL` to `wss://.../ws/orders?token=<JWT>`. If a corporate proxy blocks WebSockets, all three portals automatically fall back to 5s–8s HTTPS polling.

---

## 5. Step 4 — DNS Records (If Using a Custom Domain)

| Subdomain | Target Host | Record Type | Value |
| :--- | :--- | :---: | :--- |
| `shop.yourdomain.com` | Vercel Buyer Project | `CNAME` | `cname.vercel-dns.com` |
| `admin.yourdomain.com` | Vercel Admin Project | `CNAME` | `cname.vercel-dns.com` |
| `delivery.yourdomain.com` | Vercel Delivery Project | `CNAME` | `cname.vercel-dns.com` |
| `api.yourdomain.com` *(optional)* | Render Web Service | `CNAME` | `<YOUR_RENDER_SERVICE>.onrender.com` |

After attaching custom domains, update `CORS_ORIGINS` on Render to match those exact `https://` origins.

---

## 6. Local Verification Completed

- **Buyer production build** (`VITE_PORTAL_MODE=buyer npm run build`): **PASS** (`dist/assets/index-Dq6dJlag.js`, 602.90 kB)
- **Admin production build** (`VITE_PORTAL_MODE=admin npm run build`): **PASS** (`dist/assets/index-DfdQQtGF.js`, 966.65 kB)
- **Delivery production build** (`VITE_PORTAL_MODE=delivery npm run build`): **PASS** (`dist/assets/index-AUBSTwjJ.js`, 494.65 kB)
- **Backend pytest suite** (`tests/test_verdora_suite.py` + `tests/test_realtime_sync.py`): **10/10 PASSED** (`23.84s`) covering auth, RBAC, owner-only QR generation, delivery QR verification, Hyderabad-only validation, idempotent COD checkout, Razorpay signature verification, concurrent inventory locking, WebSocket real-time sync, and cross-customer isolation.

---

## 7. Honest Deployment Blockers & Unresolved Items

1. **No Git repository or GitHub remote exists yet** — initialize git, push to GitHub, and connect Vercel/Render.
2. **External services are not yet provisioned** — managed PostgreSQL, Render web service, Vercel projects, Redis, and Cloudinary accounts must be created by the owner.
3. **Ephemeral file uploads on Render** — product images and delivery partner KYC documents saved to `backend/uploads/` are lost on container restart unless wired to Cloudinary or a persistent disk.
4. **Resend sandbox email limit** — `onboarding@resend.dev` only sends to your verified Resend account email. Verify a custom domain at `resend.com/domains` (or configure Gmail SMTP `SMTP_USER` / `SMTP_PASSWORD`) to send order/QR invoices to any buyer.
5. **Single-worker WebSocket hub** — `order_ws_manager` is in-memory; for multi-instance horizontal scaling on Render, back it with Redis Pub/Sub.
6. **Multi-device cross-network test pending live URLs** — multi-buyer sync, idempotency, and isolation were verified via automated TestClient WebSocket/REST tests locally, not yet across two physical devices over separate public networks.
7. **Bundle size warning on Buyer/Admin builds** — Vite emitted a non-blocking chunk-size warning (>500 kB); code-splitting with `React.lazy` can reduce initial load size later.
