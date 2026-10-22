# Dashboard & Analytics Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Dashboard Module provides read-only, aggregated views of Hair Drama's operational and financial health. It draws data from across all other modules — inventory, sales, procurement, and production — and presents it in filterable, sortable tables and charts.

All dashboard data is served via dedicated backend endpoints that run complex SQL aggregations. Results are cached in Redis to prevent heavy database load on repeat views.

**URL prefix:** `/dashboard`
**Access:** Roles 1, 2, 3, 5, 7, 10 (varies by sub-dashboard — see individual sections)

---

## 2. Dashboard Overview Page

**URL:** `/dashboard`
**Access:** Roles 1, 2, 3, 5, 7, 10

The entry point to all analytics views. Shows four summary cards — each linking to a dedicated dashboard:

| Card | Links To | Description |
|---|---|---|
| Product Availability | `/dashboard/inventory` | Stock levels vs demand |
| Convertability / Profitability | `/dashboard/profitability` | ASP vs COP margin analysis |
| Reliability | `/dashboard/reliability` | Vendor delivery SLA compliance |
| Combined | `/dashboard/combined` | All metrics in one view |

---

## 3. Availability (Inventory) Dashboard

**URL:** `/dashboard/inventory`
**Access:** Roles 1, 2, 3, 5, 7, 10

### What It Shows

A product-level inventory table covering every active SKU. The core purpose is to identify which products are at risk of stockout and which have excess stock.

| Column | Description |
|---|---|
| SKU / Name | Product identifier and display name |
| Available Stock | Current units in warehouse |
| Max Stock | Target maximum stock level |
| DRR | Daily Run Rate — average daily sales (from `product_daily_metrics`) |
| Days of Stock | `Available Stock ÷ DRR` — how many days of stock remain |
| Stock Gap | Difference between current stock and max stock |

### Filters Available

| Filter | Options |
|---|---|
| Product Type | Finished Goods, Raw Material, Packaging, etc. |
| Value | Price band filters |
| Utilization | How actively the SKU is being used |
| Owner | Internal owner tag |
| Collection | Product collection/season tag |
| Procurement Type | Import, Local, etc. |

### Data Source

`GET /api/dashboard/inventory/items`

Backend computation: Average DRR is calculated from `product_daily_metrics` (rolling average). Compared against `products.available_stock` and `products.max_stock` to derive Days of Stock and Stock Gap.

---

## 4. Combined Dashboard

**URL:** `/dashboard/combined`
**Access:** Roles 1, 2, 3, 7

### What It Shows

The most comprehensive product view in the system. Combines live inventory, sales velocity, and vendor data for every SKU in a single table.

| Column | Description |
|---|---|
| SKU / Name | Product identifier |
| Collection | Product collection tag (from `ProductTag`) |
| Procurement Types | Comma-separated procurement type tags |
| Live Stock | Current available stock |
| Max Stock | Target maximum stock |
| Average DRR | Average daily sales over the selected period (last N days from end date) |
| Highest DRR | Peak single-day sales quantity |
| No. of Vendors | Count of preferred vendors for this SKU |
| X-Factor | `ASP ÷ COP` — profit multiplier / margin ratio |

### Filters Available

| Filter | Description |
|---|---|
| End Date | Reference date for DRR calculation window |
| Special View | Toggle: Top Sellers or Packaging Items |
| Product Type | Filter by type |
| Value | Price band |
| Utilization | Usage frequency |
| Owner | Internal owner |
| Collection | Season/collection |
| Procurement Type | Multi-select |

### In-Table Filters

- **Number of vendors:** Range filter applied directly on the table
- **X-Factor range:** Min/max X-Factor filter within the table

### Sorting

Sortable by: Live Stock, Average DRR, or X-Factor.

### Data Source

`GET /api/dashboard/combined/items`

Backend joins:
- `Product` — base SKU data
- `ProductDailyMetrics` — avg and max DRR subqueries
- `ProductPreferredVendor` — vendor count
- `ProductTag` + `Tag` — collection name
- `ProductProcurementType` — procurement type labels
- `TopSalesData` — for the Top Sellers special view

**Caching:** Results are cached in Redis for 30 minutes per unique filter/sort combination. Cache is keyed by the full query parameter set.

---

## 5. Sales Dashboard

**URL:** `/dashboard/sales`
**Access:** Roles 1, 2, 3, 7, 10

### What It Shows

Sales performance data by SKU across all platforms (Blinkit, Amazon, Hamleys, PMN, Exports, etc.).

| Column | Description |
|---|---|
| SKU / Name | Product |
| Platform | Sales channel |
| Sales Quantity | Units sold in the selected period |
| Revenue | Sales value |
| Rank | Relative performance rank |

### Data Source

`GET /sales/*` — reads from `TopSalesData` model, which is populated through platform file imports in the Project House / Pendency module.

---

## 6. Profitability Dashboard

**URL:** `/dashboard/profitability`
**Access:** Roles 1, 2, 3, 7, 10

### What It Shows

Margin analysis per product — how profitable each SKU is.

| Column | Description |
|---|---|
| SKU / Name | Product |
| ASP | Average Selling Price |
| COP | Cost of Production / Purchase |
| X-Factor | `ASP ÷ COP` — profitability multiplier |
| Margin % | `(ASP - COP) / ASP × 100` |

### Data Source

`GET /api/dashboard/profitability/*`

---

## 7. Reliability Dashboard

**URL:** `/dashboard/reliability`
**Access:** Roles 1, 2, 3, 7, 10

### What It Shows

Vendor and procurement reliability metrics — how consistently deliveries arrive on time.

| Metric | Description |
|---|---|
| On-time Delivery Rate | % of POs delivered by or before due date |
| Average Delay | Average days late across all deliveries |
| Per-vendor reliability | Drill down by vendor |
| SLA compliance | Whether procurement SLA thresholds are being met |

### Data Source

`GET /api/dashboard/reliability/*`

---

## 8. Procurement Dashboard

**URL:** `/dashboard/procurement`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

### What It Shows

Procurement pipeline health — where are things stuck and who is responsible.

- Pending PRs by stage (RFQ pending, MR pending, PO pending)
- Gate Entry SLA stages — which entries have been sitting too long
- Stage-wise bottleneck identification with responsible personnel
- Open PO aging — overdue POs by vendor

### Data Source

`GET /procurement/dashboard/*`

---

## 9. Caching Architecture

All dashboard endpoints are wrapped in Redis caching to handle the computational cost of large aggregations:

| Dashboard | Cache TTL | Cache Key Strategy |
|---|---|---|
| Combined | 30 minutes | Full query parameter hash |
| Inventory | 15 minutes | Per filter combination |
| Profitability | 60 minutes | Per filter combination |
| Reliability | 60 minutes | Per filter combination |
| Sales | 15 minutes | Per filter combination |

When product data is updated (stock sync, product edits), relevant cache keys are invalidated to ensure the dashboard reflects current data.

---

## 10. Workflow Diagram

```mermaid
graph TD
    A[User navigates to /dashboard] --> B[Select Dashboard]
    B --> C[Frontend calls API with filter params]
    C --> D{Cache hit in Redis?}
    D -->|Yes| E[Return cached JSON ~2ms]
    D -->|No| F[Run SQL aggregation queries]
    F --> G[Joins: Products + DailyMetrics + Vendors + Tags]
    G --> H[Compute DRR, X-Factor, Days of Stock]
    H --> I[Store result in Redis with TTL]
    I --> E
    E --> J[Frontend renders table / charts]
    J --> K[User applies filter or sort]
    K --> C
```

---

## 11. API Reference — Dashboards

| Method | Endpoint | Access | Cache TTL | Description |
|---|---|---|---|---|
| `GET` | `/api/dashboard/combined/items` | 1,2,3,7 | 30 min | Combined product metrics |
| `GET` | `/api/dashboard/inventory/items` | 1,2,3,5,7,10 | 15 min | Inventory dashboard |
| `GET` | `/api/dashboard/profitability/` | 1,2,3,7,10 | 60 min | Profitability data |
| `GET` | `/api/dashboard/reliability/` | 1,2,3,7,10 | 60 min | Reliability data |
| `GET` | `/sales/` | All authenticated | 15 min | Sales data by platform |
| `GET` | `/procurement/dashboard/` | 1,2,3,4,5,7,9,10 | None | Procurement pipeline health |
