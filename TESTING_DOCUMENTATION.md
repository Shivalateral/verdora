# Testing Documentation

## Automated Test Suites

### 1. Backend Pytest Suite (`backend/tests/test_verdora_suite.py`)
Run:
```powershell
cd verdora/backend
.\.venv\Scripts\python.exe -m pytest -v
```
Covers:
- `test_health_and_catalog`
- `test_customer_registration_and_mobile_login`
- `test_cross_customer_isolation_and_rbac`
- `test_cart_coupon_idempotent_cod_checkout_and_cancel`
- `test_razorpay_signature_verification_and_webhook_idempotency`
- `test_concurrent_inventory_overselling_prevention`

### 2. Frontend Vitest Suite (`frontend/src/test/format.test.ts`)
Run:
```powershell
cd verdora/frontend
npm test
```

### 3. Load Testing (`tests/load/async_load_test.py` & `tests/load/k6_baseline.js`)
Run 500-VU Python async load test:
```powershell
.\.venv\Scripts\python.exe tests\load\async_load_test.py http://127.0.0.1:8000
```
Or with k6 (when installed):
```bash
k6 run tests/load/k6_baseline.js
```
