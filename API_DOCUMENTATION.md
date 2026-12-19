# API Documentation (`/api/v1`)

Interactive OpenAPI/Swagger documentation is available at `/api/docs` when the backend is running.

## Route Groups

| Prefix | Auth / Role | Key Endpoints |
|---|---|---|
| `/api/v1/auth` | Public / Bearer | `POST /register`, `POST /login`, `POST /refresh`, `GET /me`, `PATCH /profile`, `POST /change-password`, `POST /logout` |
| `/api/v1` | Public | `GET /categories`, `GET /products`, `GET /products/{slug_or_id}`, `GET /storefront/settings`, `GET /coupons` |
| `/api/v1/cart` | `CUSTOMER` | `GET /`, `POST /items`, `PATCH /items/{product_id}`, `DELETE /items/{product_id}`, `DELETE /` |
| `/api/v1/addresses` | `CUSTOMER` | `GET /`, `POST /`, `PATCH /{id}`, `DELETE /{id}` |
| `/api/v1/coupons` | `CUSTOMER` | `POST /validate` |
| `/api/v1/orders` | `CUSTOMER` | `POST /checkout` (supports `Idempotency-Key`), `GET /`, `GET /{id}`, `POST /{id}/cancel-request` |
| `/api/v1/reviews` | `CUSTOMER` | `POST /` (verified purchase required) |
| `/api/v1/complaints` | `CUSTOMER` | `GET /`, `POST /` |
| `/api/v1/payments` | `CUSTOMER` / Webhook | `POST /razorpay/create-order`, `POST /razorpay/verify`, `POST /razorpay/webhook`, `GET /my-history`, `POST /refunds/request` |
| `/api/v1/owner` | `OWNER` / `SUPER_ADMIN` | `GET /overview`, `GET /orders`, `POST /orders/{id}/status`, `POST /orders/{id}/cancellation-decision`, `GET /transactions`, `POST /transactions/{id}/reconcile`, `POST /refunds/{id}/decision`, `POST /products`, `PATCH /products/{id}`, `GET /customers`, `GET /analytics`, `PUT /settings`, `POST /coupons`, `GET /audit-logs` |
| `/api/v1/inventory` | `INVENTORY_MANAGER` / `OWNER` | `GET /`, `POST /adjust`, `GET /movements` |
| `/api/v1/delivery` | `DELIVERY_MANAGER` / `DELIVERY_PARTNER` | `GET /partners`, `POST /assign`, `GET /my-assignments`, `POST /my-assignments/{id}/update` |
| `/api/v1/support` | `SUPPORT_STAFF` / `OPERATIONS_MANAGER` | `GET /complaints`, `PATCH /complaints/{id}` |
| `/api/v1/admin` | `SUPER_ADMIN` | `GET /users`, `POST /users/{id}/role` |
| `/api/v1/notifications` | Authenticated | `GET /`, `POST /{id}/read` |
