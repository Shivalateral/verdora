# Database Schema (33 Entities)

All tables are defined in `backend/app/models/` using SQLAlchemy 2.0 `DeclarativeBase` and managed via Alembic (`backend/alembic/`).

## Entity Groups

1. **Identity & RBAC (`auth.py`)**
   - `users`, `roles`, `permissions`, `user_roles`, `role_permissions`
   - `customers`, `customer_addresses`, `staff_profiles`
2. **Catalog (`catalog.py`)**
   - `product_categories`, `products`, `product_images`, `product_variants`
3. **Inventory (`inventory.py`)**
   - `inventory` (`stock_quantity`, `reserved_quantity`, `low_stock_threshold`)
   - `inventory_movements` (immutable ledger of `RESTOCK`, `RESERVE`, `RELEASE`, `DEDUCT`, `ADJUSTMENT`)
   - `stock_reservations`
4. **Commerce & Checkout (`commerce.py`)**
   - `carts`, `cart_items`
   - `coupons`, `coupon_redemptions`
   - `orders` (with `idempotency_key` unique constraint, `Numeric(12, 2)` INR totals, JSON address snapshot)
   - `order_items`, `order_status_history`
5. **Financials (`finance.py`)**
   - `payments` (`transaction_ref`, `provider`, `provider_order_id`, `provider_payment_id`, `reconciliation_status`)
   - `payment_events` (`provider_event_id` unique for webhook idempotency, `signature_verified`)
   - `refunds`, `financial_ledger`
6. **Operations & Governance (`operations.py`)**
   - `delivery_partners`, `delivery_assignments`
   - `product_reviews`, `customer_complaints`, `notifications`
   - `business_settings`, `audit_logs`

## Key Integrity Controls
- Foreign keys with `RESTRICT` on financial/order references and `CASCADE` on child line items.
- `Numeric(12, 2)` for all monetary amounts in INR.
- Soft deletion (`is_deleted`, `deleted_at`) on users, addresses, categories, and products.
