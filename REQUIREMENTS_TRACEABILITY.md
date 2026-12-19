# Requirements Traceability Matrix

| Section | Specification Area | Implementation Artifacts | Verification |
|---|---|---|---|
| Sec 02-03 | Verdora Brand, Palette, Typography, Motion | `frontend/tailwind.config.js`, `HomePage.tsx`, `ProductCard.tsx` | Verified in desktop & mobile browser |
| Sec 05 | Customer App (Auth, Catalog, Cart, Checkout, Orders, Profile) | `auth.py`, `catalog.py`, `cart.py`, `orders.py`, `addresses.py`, `coupons.py`, frontend pages | Verified via pytest & browser |
| Sec 06 | Owner Control Center (Overview, Orders, Transactions, Analytics, Settings) | `owner.py`, `OwnerDashboardPage.tsx` | Verified via pytest & browser |
| Sec 07 | 7 Staff/Admin/Partner Roles & Strict RBAC | `deps.py`, `staff.py`, `StaffPortals.tsx` | Verified via `test_cross_customer_isolation_and_rbac` |
| Sec 08 | Inventory Reservation & Order State Machine | `order_service.py`, `inventory.py` | Verified via `test_concurrent_inventory_overselling_prevention` |
| Sec 09 | COD & Razorpay Test Mode + Webhooks + Refunds | `payments.py` | Verified via `test_razorpay_signature_verification_and_webhook_idempotency` |
| Sec 11 | 33-Entity Relational Database Schema | `backend/app/models/*.py`, `backend/alembic/` | Verified `Base.metadata.create_all` (33 tables) |
| Sec 13 | 500-VU Baseline Load Test | `tests/load/async_load_test.py`, `tests/load/k6_baseline.js` | Executed 500-VU test (0% error, 76.9 RPS) |
| Sec 16 | Responsive Design (360/390/768/1024/1440) | Tailwind responsive classes | Verified 1440x900 & 390x844 zero overflow |
