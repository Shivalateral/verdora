# VERDORA — Enterprise Grocery Commerce & Business Management Platform

**VERDORA** is a full-stack, multi-user grocery ordering and business operations platform built with **React + TypeScript + Vite + Tailwind CSS** on the frontend and **FastAPI + SQLAlchemy 2.0 + Alembic + PostgreSQL/SQLite** on the backend, localized for **INR (₹)**, **Asia/Kolkata**, and **en-IN**.

## Key Capabilities

- **Customer Storefront**: Botanical editorial storefront, category browsing (`Vegetables`, `Fresh Meat`, `Milk & Dairy`, `Groceries`), search/filtering/sorting/pagination, server-synced shopping basket, saved delivery addresses, coupon validation, COD & Razorpay test-mode checkout, 8-step order tracking, cancellation requests, verified-purchase reviews, and support tickets.
- **Owner Control Center**: Real-time DB-backed KPIs (distinguishing order value vs. actual collected money vs. pending receivables), Recharts analytics, full order management, transaction verification & reconciliation center, refund management, product/inventory management, customer oversight, configurable business settings, and immutable audit logs.
- **Role-Based Staff Portals**:
  - `SUPER_ADMIN`: User & role management, platform oversight, audit logs.
  - `OPERATIONS_MANAGER`: Order lifecycle & customer issue handling.
  - `INVENTORY_MANAGER`: Stock adjustments, low-stock alerts, movement history.
  - `DELIVERY_MANAGER`: Fleet management & delivery partner assignment.
  - `DELIVERY_PARTNER`: Strictly scoped assigned deliveries, status updates, COD collection reporting.
  - `SUPPORT_STAFF`: Customer complaint triage & resolution.

## Quick Start

See [INSTALLATION_GUIDE.md](./INSTALLATION_GUIDE.md) and [CLIENT_DEMO_GUIDE.md](./CLIENT_DEMO_GUIDE.md) for local setup and staging demo credentials.
