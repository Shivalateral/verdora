# Environment Configuration

Configure `backend/.env` (see `backend/.env.example`) and `frontend/.env` (optional `VITE_API_BASE_URL`).

| Variable | Required | Default | Description |
|---|---|---|---|
| `APP_ENV` | Yes | `development` | `development`, `test`, `staging`, `production` |
| `SECRET_KEY` | Yes (Prod/Staging) | Dev placeholder | 64-char cryptographic JWT signing secret |
| `DATABASE_URL` | Yes | `sqlite:///./verdora_dev.db` | PostgreSQL URL in staging/prod (`postgresql+psycopg2://...`) |
| `REDIS_URL` | Recommended | `""` | Redis connection URL for distributed cache & rate limiting |
| `CORS_ORIGINS` | Yes | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed frontend origins |
| `RAZORPAY_KEY_ID` | For live/sandbox gateway | `""` | Razorpay Test Key ID (`rzp_test_...`) |
| `RAZORPAY_KEY_SECRET` | For live/sandbox gateway | `""` | Razorpay Test Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | For webhooks | `""` | Razorpay Webhook HMAC secret |
| `RAZORPAY_MODE` | Yes | `test` | Keep `test` until client approves production launch |
| `DEFAULT_CURRENCY` | Yes | `INR` | Default platform currency |
| `DEFAULT_TIMEZONE` | Yes | `Asia/Kolkata` | Default timezone |
