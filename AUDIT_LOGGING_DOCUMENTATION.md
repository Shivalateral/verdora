# Audit Logging Documentation

## Overview
Verdora records immutable audit events in the `audit_logs` table (`backend/app/models/operations.py`) via `log_audit(...)` in `backend/app/api/deps.py`.

## Logged Events
- **Authentication**: `CUSTOMER_REGISTER`, `USER_LOGIN`, `FAILED_LOGIN` (`outcome="FAILURE"`), `USER_LOGOUT`, `PASSWORD_CHANGED`, `PROFILE_UPDATE`.
- **Staff & Access Control**: `STAFF_USER_CREATED`, `ROLE_ASSIGNED`, `ROLE_REVOKED`, `USER_STATUS_CHANGED`.
- **Commerce & Inventory**: `ORDER_CREATED`, `ORDER_STATUS_UPDATED`, `CANCELLATION_REJECTED`, `PRODUCT_CREATED`, `PRODUCT_UPDATED`, `INVENTORY_ADJUSTED`.
- **Financials**: `PAYMENT_VERIFIED`, `PAYMENT_VERIFY_COD_COLLECTION`, `PAYMENT_RECONCILE_PROVIDER`, `PAYMENT_FLAG_DISCREPANCY`, `REFUND_APPROVE_AND_PROCESS`, `REFUND_REJECT`.
- **Governance & Support**: `SETTINGS_UPDATED`, `COUPON_CREATED`, `COMPLAINT_UPDATED`.

## Audit Log Fields
- `id`: Event ID
- `actor_user_id` & `actor_email`: Authenticated actor (or attempted identifier on failed login)
- `action`: Event type
- `entity_type` & `entity_id`: Target resource
- `outcome`: `SUCCESS` or `FAILURE`
- `correlation_id`: Optional request correlation ID
- `details_json`: Relevant structured context (before/after status, reason)
- `ip_address`: Client IP address
- `created_at`: UTC timestamp (rendered in `Asia/Kolkata` in the Admin UI)

## Access & Privacy Controls
- Only `OWNER` and `SUPER_ADMIN` can query `/api/v1/owner/audit-logs`.
- Passwords, JWT tokens, and raw payment credentials are never written to `audit_logs`.
