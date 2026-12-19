# Project Architecture

## High-Level Architecture

```
+-------------------------------------------------------------------+
|                     React 18 + TypeScript SPA                     |
|  Vite • Tailwind CSS • Framer Motion • TanStack Query • Recharts  |
+---------------------------------+---------------------------------+
                                  | HTTPS / JSON (/api/v1)
                                  v
+-------------------------------------------------------------------+
|                  FastAPI Stateless API Layer                      |
|  JWT Auth • RBAC Guards • Pydantic v2 • Rate Limiter • Audit Log  |
+----------------+----------------------------------+---------------+
                 |                                  |
                 v                                  v
+--------------------------------+   +------------------------------+
|  SQLAlchemy 2.0 + Alembic      |   |  Redis Cache / Rate Limiter  |
|  PostgreSQL (Prod/Staging)     |   |  (In-memory TTL fallback)    |
|  SQLite WAL (Local Dev/Test)   |   +------------------------------+
+--------------------------------+
                 |
                 v
+--------------------------------+
|  Razorpay Test Mode & Webhooks |
|  HMAC-SHA256 Signature Verify  |
+--------------------------------+
```

## Backend Module Layout (`backend/app/`)
- `core/config.py`: Pydantic-settings environment configuration.
- `core/database.py`: SQLAlchemy 2.0 engine, connection pooling (PostgreSQL), WAL + `critical_transaction` lock (SQLite).
- `core/security.py`: Bcrypt password hashing, HS256 JWT access & refresh tokens.
- `core/cache.py`: Redis-backed cache & sliding-window rate limiter with automatic in-memory fallback.
- `core/exceptions.py`: Centralized structured JSON error handlers.
- `models/`: 33 normalized relational entities across `auth.py`, `catalog.py`, `inventory.py`, `commerce.py`, `finance.py`, and `operations.py`.
- `services/order_service.py`: Transactional checkout, idempotency, atomic stock reservation, and validated order status state machine.
- `services/seed.py`: Staging/demo dataset (`DEMO_DATA`) for all 8 roles.
- `api/v1/`: Versioned REST routers (`auth`, `catalog`, `cart`, `addresses`, `coupons`, `orders`, `payments`, `owner`, `staff`).

## Frontend Module Layout (`frontend/src/`)
- `context/`: `AuthContext`, `CartContext`, `ToastContext`.
- `lib/`: `api.ts` (typed fetch wrapper + `Idempotency-Key`), `format.ts` (INR & IST formatters).
- `components/`: `Navbar`, `Footer`, `ProductCard`.
- `pages/`: Customer storefront, checkout, order tracking, Owner Control Center, and 6 role-specific staff portals.
