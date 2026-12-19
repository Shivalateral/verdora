"""500-Virtual-User Async Load Test Runner (Python httpx) for Verdora API."""
import asyncio
import statistics
import sys
import time
import httpx

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
VIRTUAL_USERS = 500
REQUESTS_PER_VU = 4


def percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, int(len(sorted_vals) * pct / 100.0))
    return sorted_vals[idx]


async def run_vu(client: httpx.AsyncClient, latencies: dict[str, list[float]], errors: list[str]):
    endpoints = [
        ("catalog_categories", "/api/v1/categories"),
        ("catalog_products", "/api/v1/products?page=1&page_size=12"),
        ("product_detail", "/api/v1/products/organic-baby-spinach"),
        ("health", "/health"),
    ]
    for _ in range(REQUESTS_PER_VU // len(endpoints)):
        for name, path in endpoints:
            t0 = time.perf_counter()
            try:
                r = await client.get(f"{BASE_URL}{path}", timeout=10.0)
                dt_ms = (time.perf_counter() - t0) * 1000.0
                latencies[name].append(dt_ms)
                if r.status_code >= 400:
                    errors.append(f"{path} -> {r.status_code}")
            except Exception as exc:
                errors.append(f"{path} -> {exc}")


async def main():
    latencies: dict[str, list[float]] = {
        "catalog_categories": [],
        "catalog_products": [],
        "product_detail": [],
        "health": [],
    }
    errors: list[str] = []

    limits = httpx.Limits(max_connections=200, max_keepalive_connections=100)
    async with httpx.AsyncClient(limits=limits) as client:
        # Warm up cache
        await client.get(f"{BASE_URL}/api/v1/categories")
        await client.get(f"{BASE_URL}/api/v1/products?page=1&page_size=12")

        t_start = time.perf_counter()
        await asyncio.gather(*(run_vu(client, latencies, errors) for _ in range(VIRTUAL_USERS)))
        total_time = time.perf_counter() - t_start

    all_lats = sorted(v for vals in latencies.values() for v in vals)
    total_reqs = len(all_lats) + len(errors)
    print(f"=== Verdora 500-VU Load Test Results ({BASE_URL}) ===")
    print(f"Virtual Users: {VIRTUAL_USERS} | Total Requests: {total_reqs} | Duration: {total_time:.2f}s | RPS: {total_reqs / total_time:.1f}")
    print(f"Errors: {len(errors)} ({(len(errors) / max(1, total_reqs)) * 100:.2f}%)")
    print(f"Overall P50: {percentile(all_lats, 50):.1f} ms | P95: {percentile(all_lats, 95):.1f} ms | P99: {percentile(all_lats, 99):.1f} ms")
    for k, vals in latencies.items():
        s = sorted(vals)
        print(f"  - {k}: count={len(s)}, P50={percentile(s, 50):.1f}ms, P95={percentile(s, 95):.1f}ms, P99={percentile(s, 99):.1f}ms")


if __name__ == "__main__":
    asyncio.run(main())
