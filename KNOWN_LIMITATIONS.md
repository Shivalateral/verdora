# Known Limitations & External Dependencies

1. **Public Cloud Staging URL**: External cloud hosting credentials (Vercel, Render, Netlify CLI auth, Managed PostgreSQL, Managed Redis) were not present in this environment. The full application was built, tested, and verified locally on `http://127.0.0.1:5173` (frontend) and `http://127.0.0.1:8000` (backend).
2. **Razorpay Live/Test API Keys**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are unset by default; the platform runs in deterministic test-mode verification until client Razorpay test keys are configured.
3. **Mobile OTP & Email/SMS Gateways**: Email/password and mobile-number/password login work end-to-end. External SMS OTP and SMTP email delivery require verified provider credentials (e.g., MSG91/Twilio/SendGrid).
4. **Media Uploads**: Product imagery uses curated high-resolution URLs; direct Cloudinary binary upload requires `CLOUDINARY_*` environment variables.
5. **Single-Worker Local Load Test Latency**: Under 500 simultaneous VUs on a single local Windows Uvicorn process + SQLite, error rate was 0.00% (76.9 RPS), but P95 latency (16.2s) exceeded the 250ms/500ms production target due to single-process threadpool saturation. Multi-worker deployment + PostgreSQL + Redis is required to meet production P95 targets.
