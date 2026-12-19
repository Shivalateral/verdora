# Performance Test Report

## Test Environment
- **Host**: Local Windows workstation running Python 3.12.5, single-worker Uvicorn (`--workers 1`), SQLite WAL, in-memory TTL cache.
- **Tool**: `tests/load/async_load_test.py` (`httpx.AsyncClient` with 500 concurrent virtual users; `k6` binary not installed locally, k6 script provided at `tests/load/k6_baseline.js`).

## Measured 500-VU Baseline Results
- **Virtual Users**: 500 simultaneous VUs
- **Total Requests**: 2,000
- **Duration**: 26.00 s
- **Throughput**: 76.9 RPS
- **Errors**: 0 (**0.00% error rate**, 0 crashes)
- **Overall Latency**:
  - **P50**: 2,368.4 ms
  - **P95**: 16,223.6 ms
  - **P99**: 21,677.6 ms
- **Per-Endpoint Breakdown**:
  - `catalog_categories` (500 reqs): P50 = 6,059.1 ms | P95 = 20,135.9 ms | P99 = 24,258.1 ms
  - `catalog_products` (500 reqs): P50 = 2,021.6 ms | P95 = 14,913.5 ms | P99 = 20,363.8 ms
  - `product_detail` (500 reqs): P50 = 1,893.2 ms | P95 = 13,353.6 ms | P99 = 19,315.9 ms
  - `health` (500 reqs): P50 = 1,438.5 ms | P95 = 10,918.7 ms | P99 = 17,435.1 ms

## Concurrency & Correctness Under Contention
- **Concurrent Inventory Overselling Test** (`test_concurrent_inventory_overselling_prevention`): 6 simultaneous threads attempting to purchase 1 unit each of a product with `stock_quantity = 3` resulted in **strictly 3 HTTP 201 orders** and **3 HTTP 409 conflicts** (zero overselling).
- **Idempotency Retry Test**: Repeated checkout requests with the same `Idempotency-Key` returned the existing order without creating duplicates.

## Analysis of Latency Target Gap
- The initial engineering targets (Cached catalog P95 <= 250 ms, Browsing P95 <= 500 ms) were **not met** under the single-worker local Windows Uvicorn + SQLite setup because all 500 simultaneous TCP connections queued onto a single Python process and FastAPI's default 40-thread sync dependency pool.
- **Remediation for Staging/Production**: Deploy behind a load balancer with `uvicorn --workers 4+` (multi-process), Managed PostgreSQL connection pooling (`pool_size=20, max_overflow=40`), and Managed Redis (`REDIS_URL`), then re-run `tests/load/k6_baseline.js`.
