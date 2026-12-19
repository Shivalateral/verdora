# Feature Completion Checklist

Allowed statuses: `PASS`, `FAIL`, `BLOCKED`, `NOT_IMPLEMENTED`.

| Req ID | Requirement Description | User Role | Frontend Page | Backend Endpoint | DB Entities | Acceptance Test | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| REQ-01 | Customer registration & email/mobile login | CUSTOMER | `/register`, `/login` | `/api/v1/auth/register`, `/login` | `users`, `customers`, `user_roles` | `test_customer_registration_and_mobile_login` | PASS | Pytest passed (201/200) |
| REQ-02 | Mobile OTP via external SMS provider | CUSTOMER | — | — | — | Requires verified SMS provider credentials | BLOCKED | External SMS provider not configured |
| REQ-03 | Public catalog, categories, search, filter, sort, pagination | PUBLIC | `/`, `/products`, `/products/:slug` | `/api/v1/categories`, `/products` | `product_categories`, `products`, `inventory` | `test_health_and_catalog` + Browser QA | PASS | 18 seeded products, 4 categories verified |
| REQ-04 | Shopping cart with stock validation & INR totals | CUSTOMER | `/cart` | `/api/v1/cart/*` | `carts`, `cart_items`, `inventory` | `test_cart_coupon_idempotent_cod_checkout_and_cancel` + Browser QA | PASS | Verified in browser & pytest |
| REQ-05 | Delivery address CRUD & default address | CUSTOMER | `/checkout`, `/profile` | `/api/v1/addresses/*` | `customer_addresses` | Pytest + Browser QA | PASS | Verified in checkout & profile |
| REQ-06 | Coupon validation & application | CUSTOMER | `/checkout`, `/offers` | `/api/v1/coupons/validate` | `coupons`, `coupon_redemptions` | Pytest + UI verification | PASS | `VERDORA15`, `FIRST100`, `FREEDEL` seeded |
| REQ-07 | Idempotent checkout & COD order creation | CUSTOMER | `/checkout` | `/api/v1/orders/checkout` | `orders`, `order_items`, `payments`, `stock_reservations` | `test_cart_coupon_idempotent_cod_checkout_and_cancel` | PASS | Retry returns same order ID |
| REQ-08 | Concurrent stock reservation (no overselling) | CUSTOMER | `/checkout` | `/api/v1/orders/checkout` | `inventory`, `stock_reservations` | `test_concurrent_inventory_overselling_prevention` | PASS | 6 concurrent buyers for 3 stock -> 3x201, 3x409 |
| REQ-09 | Razorpay test-mode signature & webhook verification | CUSTOMER | `/checkout` | `/api/v1/payments/razorpay/*` | `payments`, `payment_events`, `financial_ledger` | `test_razorpay_signature_verification_and_webhook_idempotency` | PASS | Tampered sig 400; valid HMAC 200; dup webhook ignored |
| REQ-10 | Live Razorpay gateway keys & external checkout | CUSTOMER | `/checkout` | `/api/v1/payments/razorpay/*` | `payments` | Requires `RAZORPAY_KEY_ID`/`SECRET` | BLOCKED | Test keys not supplied; deterministic test-mode fallback active |
| REQ-11 | 8-step order tracking & cancellation requests | CUSTOMER | `/orders`, `/orders/:id` | `/api/v1/orders/*` | `orders`, `order_status_history` | `test_cart_coupon_idempotent_cod_checkout_and_cancel` | PASS | Validated transitions & stock release |
| REQ-12 | Owner Control Center (KPIs, charts, orders, TXNs, settings, audit) | OWNER | `/owner` | `/api/v1/owner/*` | `orders`, `payments`, `financial_ledger`, `business_settings`, `audit_logs` | Browser QA + Pytest | PASS | Verified desktop & mobile previews |
| REQ-13 | RBAC for Admin, Ops, Inventory, Delivery Mgr, Partner, Support | STAFF | `/admin`, `/operations`, `/inventory`, `/delivery-manager`, `/delivery`, `/support` | `/api/v1/admin/*`, `/inventory/*`, `/delivery/*`, `/support/*` | `roles`, `permissions`, `delivery_assignments`, `customer_complaints` | `test_cross_customer_isolation_and_rbac` | PASS | Cross-customer & cross-role access denied (403/404) |
| REQ-14 | Responsive desktop (1440px) & mobile (390px) UI | ALL | All pages | — | — | Browser QA agent verification | PASS | Zero horizontal overflow confirmed |
| REQ-15 | 500-VU Load Test | SYSTEM | — | `/api/v1/categories`, `/products`, `/health` | — | `tests/load/async_load_test.py` | FAIL (Latency target) / PASS (0% Error) | 0.00% errors, 76.9 RPS; P95 16.2s on single-worker local Windows Uvicorn |
| REQ-16 | Public Cloud Staging Deployment URL | ALL | — | — | — | Public URL accessibility test | BLOCKED | External hosting credentials (Vercel/Render/Postgres) not provided |
