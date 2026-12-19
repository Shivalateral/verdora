# Security Test Report

## Scope & Methodology
Executed automated security test cases in `backend/tests/test_verdora_suite.py` (`pytest`) and manual browser verification across roles.

## Results Summary

| Security Control | Test Case | Result |
|---|---|---|
| Cross-Customer Data Isolation | Customer 2 (`priya@verdora.in`) requesting Customer 1's order ID | **PASS** — Returned HTTP `404` |
| Unauthorized Dashboard Access | Customer requesting `/api/v1/owner/overview` | **PASS** — Returned HTTP `403 FORBIDDEN` |
| Delivery Partner Scope Restriction | Delivery Partner requesting `/api/v1/owner/orders` & `/owner/transactions` | **PASS** — Returned HTTP `403 FORBIDDEN`; `/delivery/my-assignments` allowed |
| Staff Privilege Escalation Prevention | Support Staff attempting `POST /api/v1/admin/users/1/role` | **PASS** — Returned HTTP `403 FORBIDDEN` |
| Inventory Manager Financial Isolation | Inventory Manager requesting `/api/v1/owner/transactions` | **PASS** — Returned HTTP `403 FORBIDDEN` |
| Payment Signature Tampering | Submitting invalid HMAC signature to `/payments/razorpay/verify` | **PASS** — Rejected with HTTP `400 SIGNATURE_INVALID` |
| Duplicate Webhook Replay | Sending identical `event_id` twice to `/payments/razorpay/webhook` | **PASS** — Second request returned `duplicate_ignored` |
| Unverified Online Payment Reconciliation | Owner attempting to reconcile `PENDING` online payment | **PASS** — Rejected with HTTP `400 UNVERIFIED_ONLINE_PAYMENT` |
| Invalid Order State Transition | Owner attempting `ORDER_CONFIRMED -> DELIVERED` directly | **PASS** — Rejected with HTTP `400 INVALID_STATUS_TRANSITION` |

## Remaining Risks
1. **Local Dev Secret Key**: `backend/.env.example` contains a placeholder `SECRET_KEY`; staging/production must inject a 64-character cryptographic secret via environment variables.
2. **Razorpay Test-Mode Fallback**: When `RAZORPAY_KEY_SECRET` is unset, signature verification uses the documented test-mode secret (`verdora_razorpay_test_secret`). Production must never run without real `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
