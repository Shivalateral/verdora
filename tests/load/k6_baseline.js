import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '1m', target: 500 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:8000';

export default function () {
  const res1 = http.get(`${BASE_URL}/api/v1/categories`);
  check(res1, { 'categories 200': (r) => r.status === 200 });

  const res2 = http.get(`${BASE_URL}/api/v1/products?page=1&page_size=12`);
  check(res2, { 'products 200': (r) => r.status === 200 });

  sleep(0.5);
}
