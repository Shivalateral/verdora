# Client Demo Guide

## Demo Credentials (Staging / Local `DEMO_DATA`)
All seeded demo accounts use password: **`Verdora@123`**

| Role | Email | Portal Route | Permissions Summary |
|---|---|---|---|
| **Customer** | `customer@verdora.in` | `/` | Browse, cart, addresses, checkout, order tracking, reviews, complaints |
| **Customer 2** | `priya@verdora.in` | `/` | Secondary customer for data isolation testing |
| **Store Owner** | `owner@verdora.in` | `/owner` | Full business command center, KPIs, orders, transaction center, settings, audit |
| **Super Admin** | `admin@verdora.in` | `/admin` | User & role management, audit logs |
| **Operations Manager** | `ops@verdora.in` | `/operations` | Order preparation & dispatch transitions |
| **Inventory Manager** | `inventory@verdora.in` | `/inventory` | Stock adjustments, low-stock alerts, movements |
| **Delivery Manager** | `deliverymgr@verdora.in` | `/delivery-manager` | Fleet list & delivery assignment |
| **Delivery Partner** | `partner1@verdora.in` | `/delivery` | Assigned deliveries only, status updates, COD collection |
| **Support Staff** | `support@verdora.in` | `/support` | Customer complaints triage & resolution |

## Recommended Demo Walkthrough
1. **Customer Checkout**: Sign in as `customer@verdora.in` (or use Quick Sign In on `/login`), browse `/products`, add items, go to `/cart` -> `/checkout`, apply coupon `VERDORA15`, select an address, and place a COD or Razorpay Test-Mode order.
2. **Owner Transaction Verification**: Sign in as `owner@verdora.in`, open `/owner`, inspect Revenue vs. Collected Money KPIs, switch to **Orders** to advance an order, and switch to **Transactions** to verify COD collection and inspect audit logs.
3. **Delivery Partner Flow**: Sign in as `partner1@verdora.in`, open `/delivery`, and mark an assigned order `OUT_FOR_DELIVERY` -> `DELIVERED`.
