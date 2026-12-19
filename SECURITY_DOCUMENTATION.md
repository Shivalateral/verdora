# Security Documentation

## Controls Implemented
- **Password Hashing**: Bcrypt via `passlib` (`app/core/security.py`). Passwords are never logged or returned.
- **JWT Authentication**: HS256 signed access tokens (60m) and refresh tokens (7d).
- **Server-Side RBAC**: `require_roles(...)` and `require_permissions(...)` FastAPI dependencies on every protected endpoint.
- **Resource-Level Ownership Isolation**:
  - Customers (`CUSTOMER`) can only query/modify their own cart, addresses, orders, reviews, payments, and complaints.
  - Delivery partners (`DELIVERY_PARTNER`) can only view and update `DeliveryAssignment` rows linked to their `partner.id`.
- **Server-Side Price & Stock Authority**: Client-supplied prices, discounts, or payment statuses are ignored; checkout recalculates subtotal, coupon discount, delivery charge, GST, and total on the server inside `critical_transaction`.
- **Payment Security**: HMAC-SHA256 signature verification on `/payments/razorpay/verify` and `/payments/razorpay/webhook`, duplicate `provider_event_id` idempotency, and audit-logged reconciliation preventing unverified online payments from being marked reconciled.
- **Security Headers & Rate Limiting**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and per-IP sliding-window rate limiting.
