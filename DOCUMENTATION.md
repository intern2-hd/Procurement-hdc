# HairDrama Internal — Official Technical Documentation

> **Version:** 1.0 | **Last Updated:** April 2026

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [System Architecture](#2-system-architecture)
3. [Technology Stack](#3-technology-stack)
4. [Deployment & Infrastructure](#4-deployment--infrastructure)
5. [Environment Variables](#5-environment-variables)
6. [Roles & Access Control](#6-roles--access-control)
7. [Authentication Flow](#7-authentication-flow)
8. [Database Models (Schema)](#8-database-models-schema)
9. [Module-by-Module Breakdown](#9-module-by-module-breakdown)
   - [Home Page](#91-home-page)
   - [Procurement Module](#92-procurement-module)
   - [Purchase List & Shopping Module](#93-purchase-list--shopping-module)
   - [Dashboard Module](#94-dashboard-module)
   - [Product Master Module](#95-product-master-module)
   - [Project Management Module](#96-project-management-module)
   - [Production Management Module](#97-production-management-module)
   - [Warehouse Module](#98-warehouse-module)
   - [Workers Module](#99-workers-module)
   - [Issues Module](#910-issues-module)
10. [API Reference](#10-api-reference)
11. [Data Flow Diagrams](#11-data-flow-diagrams)
12. [Frontend Architecture](#12-frontend-architecture)
13. [Error Handling](#13-error-handling)
14. [Local Setup Instructions](#14-local-setup-instructions)
15. [Folder Structure](#15-folder-structure)
16. [UI Screenshots](#16-ui-screenshots)

---

## 1. Project Overview

**HairDrama Internal** is a full-stack, internal ERP (Enterprise Resource Planning) application built for the Hair Drama company. It centralizes and digitizes operations across multiple departments — Procurement, Production, Warehouse, Sales, and Finance.

### What Problem Does It Solve?

Before this system, operations like raising purchase requests, tracking vendor quotations, managing gate entries, and monitoring inventory were either manual. This platform puts everything in one place, with proper role-based access so each department only sees and does what they need to.

### Core Capabilities

| Capability               | Description                                                                         |
| ------------------------ | ----------------------------------------------------------------------------------- |
| Procurement Pipeline     | Full PR → MR → RFQ → PO → Gate Entry → QC → Invoice → Payment lifecycle             |
| Purchase List & Shopping | Field-buying workflow where vendors can view & submit items via a secure token link |
| Dashboards & Analytics   | Sales, Inventory, Profitability, Reliability, and Combined product-level dashboards |
| Product Catalog          | Manage SKUs, BOMs, brands, categories, HSN codes, and vendor preferences            |
| Project Management       | Ticket-based task tracking for production and packaging workflows                   |
| Production Management    | Worker task assignment, daily production targets, and manufacturing plans           |
| Warehouse Operations     | QC packing, manifest tracking, order enquiry                                        |
| Issues Tracker           | Internal bug/issue reporting with priority and SLA tracking                         |
| Vendor Portal            | Separate login for vendors to view RFQs and submit shopping data                    |

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT (Browser)                        │
│                                                                  │
│   Next.js 15 App (TypeScript)                                   │
│   ┌──────────┐  ┌────────────┐  ┌──────────────┐               │
│   │  Pages   │  │ Components │  │ Zustand Store│               │
│   │ (App     │  │ (Radix UI/ │  │ (authStore + │               │
│   │ Router)  │  │ TailwindCSS│  │ searchStore) │               │
│   └──────────┘  └────────────┘  └──────────────┘               │
│         │                │                                       │
│   ┌─────────────────────────────────┐                           │
│   │  Middleware / API Services      │ ← OpenAPI-generated +     │
│   │  (Axios-based fetch calls)      │   manual TypeScript       │
│   └────────────────┬────────────────┘                           │
└────────────────────│────────────────────────────────────────────┘
                     │  HTTPS REST API Calls
                     │  (JWT in Authorization Header)
                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                        SERVER (Render)                           │
│                                                                  │
│   Python Flask Application                                      │
│   ┌──────────┐  ┌───────────┐  ┌──────────────┐               │
│   │  Routes  │  │ Blueprints│  │  Marshmallow  │               │
│   │ (APIs)   │  │ (Modules) │  │  Schemas      │               │
│   └──────────┘  └───────────┘  └──────────────┘               │
│         │                                                        │
│   ┌─────────────────┐   ┌────────────────────┐                 │
│   │  SQLAlchemy ORM │   │  Redis Cache        │                 │
│   │  (Models)       │   │  (OTP, Magic Links, │                 │
│   └────────┬────────┘   │   API Caching)      │                 │
│            │            └────────────────────┘                 │
└────────────│────────────────────────────────────────────────────┘
             │
             ▼
┌─────────────────────────────────────────────────────────────────┐
│               DATABASE (Supabase — PostgreSQL)                   │
│   Tables: users, pr, mr, rfq, gate_entries, purchase_lists,     │
│   products, issues, production_tasks, payments, invoices, ...   │
└─────────────────────────────────────────────────────────────────┘
```

### How a Typical Request Works

1. User clicks something on the frontend (e.g., "Load PRs").
2. The Next.js page calls a **TypeScript API service** (`middleware/services/`).
3. That service sends an **HTTPS request** to the Flask backend on Render.
4. The Flask route checks the **JWT token** and the user's **role**.
5. If authorized, a **SQLAlchemy query** runs against **Supabase PostgreSQL**.
6. The result is serialized by **Marshmallow** and returned as JSON.
7. The frontend receives the JSON and renders it.

---

## 3. Technology Stack

### Frontend (`/client`)

| Tool                   | Version | Purpose                                              |
| ---------------------- | ------- | ---------------------------------------------------- |
| Next.js                | 15.2.x  | App framework (App Router)                           |
| React                  | 18.3.1  | UI rendering                                         |
| TypeScript             | 5.x     | Type safety                                          |
| Tailwind CSS           | 3.4.17  | Utility-first styling                                |
| Radix UI               | Latest  | Accessible UI primitives (dialogs, popovers, tables) |
| Zustand                | 5.0.3   | Global state management (auth, search)               |
| TanStack React Query   | 5.x     | Server state & data fetching                         |
| TanStack React Table   | 8.x     | Advanced data tables                                 |
| TanStack React Virtual | 3.x     | Virtualized long lists                               |
| React Hook Form        | 7.x     | Form state management                                |
| Zod                    | 3.x     | Schema validation                                    |
| Recharts               | 2.15.0  | Charts on dashboards                                 |
| Lucide React           | 0.454.0 | Icons                                                |
| Framer Motion          | 12.x    | Animations                                           |
| Sonner                 | 1.7.1   | Toast notifications                                  |
| date-fns               | 2.30.0  | Date formatting utilities                            |
| jwt-decode             | 4.0.0   | Decode JWT on the client side                        |
| xlsx                   | 0.18.5  | Export data to Excel                                 |
| PapaParse              | 5.x     | CSV parsing                                          |

### Backend (`/server`)

| Tool                    | Version | Purpose                               |
| ----------------------- | ------- | ------------------------------------- |
| Python                  | 3.10+   | Language                              |
| Flask                   | 3.1.0   | HTTP framework                        |
| Flask-RESTful           | 0.3.10  | REST API helpers                      |
| Flask-SQLAlchemy        | 3.1.1   | ORM                                   |
| SQLAlchemy              | 2.0.40  | Database queries                      |
| Alembic / Flask-Migrate | 4.1.0   | Database migrations                   |
| Flask-Marshmallow       | 1.3.0   | Serialization/deserialization         |
| Flask-Bcrypt            | 1.0.1   | Password hashing                      |
| PyJWT                   | 2.10.1  | JWT generation & validation           |
| Flask-Caching           | 2.3.1   | Redis-based API caching               |
| Redis                   | 6.2.0   | Caching, OTP storage, magic links     |
| psycopg2-binary         | 2.9.10  | PostgreSQL driver                     |
| Gunicorn                | 23.0.0  | Production WSGI server                |
| Flask-CORS              | 5.0.1   | Cross-origin requests                 |
| ReportLab               | 4.4.0   | PDF generation (label printing)       |
| OpenPyXL / Pandas       | Latest  | Excel file processing                 |
| Google API Client       | Latest  | Google Drive integration (PO uploads) |

### Infrastructure

| Service       | Provider                         | What It Hosts              |
| ------------- | -------------------------------- | -------------------------- |
| Frontend      | **Vercel**                       | Next.js application        |
| Backend API   | **Render**                       | Flask application (Python) |
| Database      | **Supabase**                     | PostgreSQL database        |
| Cache / Queue | **Redis** (configured via env)   | OTP storage, API caching   |
| File Uploads  | Local `/upload` folder on server | Invoice images, documents  |

---

## 4. Deployment & Infrastructure

### Frontend on Vercel

- **Build command:** `npm run build`
- **Environment variable set in Vercel:** `NEXT_PUBLIC_API_BASE_URL=https://hairdrama-internal.onrender.com`
- Vercel automatically deploys on push to the main branch.

### Backend on Render

- **Start command:** Gunicorn with `start.sh` (runs `gunicorn` from `gunicorn_config.py`)
- Connects to Supabase PostgreSQL using the `PG_*` environment variables.
- **API URL:** `https://hairdrama-internal.onrender.com`

### Database on Supabase

- **Engine:** PostgreSQL
- **Host:** `aws-0-ap-southeast-1.pooler.supabase.com` (pooler for connection management)
- **Port:** `6543`
- **Schema:** `public`
- Migrations are managed using Flask-Migrate (Alembic).

### Docker (for local or alternative deployment)

A `docker-compose.yml` is provided that spins up both frontend and backend locally:

```bash
docker-compose up --build
# Backend: http://localhost:8000
# Frontend: http://localhost:3000
```

---

## 5. Environment Variables

### Backend (`server/.env`)

```ini
# Core Flask
FLASK_ENV=development          # "production" on Render
FLASK_SECRET_KEY=<your_secret_key>
UPLOAD_FOLDER=uploads

# Database (use "postgres" for Supabase)
DB_VARIANT=postgres
PG_HOST=aws-0-ap-southeast-1.pooler.supabase.com
PG_PORT=6543
PG_DATABASE=postgres
PG_USER=postgres
PG_PASSWORD=<your_supabase_password>

# Redis
REDIS_URL=redis://localhost:6379/0
```

### Frontend (`client/.env.local`)

```ini
# The full URL of the Flask backend
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

---

## 6. Roles & Access Control

Roles are stored in the `user_role` database table and referenced by ID number throughout both backend and frontend.

| Role ID | Name                    | Description                                                                                           |
| ------- | ----------------------- | ----------------------------------------------------------------------------------------------------- |
| `1`     | **Admin**               | Full access to everything. Can create/delete users.                                                   |
| `2`     | **Production**          | Manages production tasks, manufacturing plans, procurement PRs.                                       |
| `3`     | **Sales**               | Access to dashboards, project tickets, warehouse.                                                     |
| `4`     | **Warehouse**           | Manages gate entries, QC, packing, manifests.                                                         |
| `5`     | **Marketing**           | Access to procurement PRs, projects, warehouse.                                                       |
| `6`     | **Vendor**              | External vendor. No password — logs in via OTP or magic link only. Restricted to shopping/RFQ portal. |
| `7`     | **Dev**                 | Same as Admin. Full access plus system-level overrides.                                               |
| `8`     | **Dummy**               | Placeholder/test account.                                                                             |
| `9`     | **Merchandise**         | Access to procurement, project management, warehouse.                                                 |
| `10`    | **Finance**             | Access to dashboards, procurement payments, purchase lists.                                           |
| `11`    | **None**                | No meaningful access. Restricted placeholder.                                                         |
| `12`    | **Security**            | Access to procurement processing/gate area.                                                           |
| `13`    | **Worker (Production)** | Access to the Worker Dashboard only — view their assigned tasks.                                      |

### How Access Control Works

**Backend:** Every protected API route uses two decorators:

```python
@check_jwt           # Verifies the JWT token is valid
@role_required([1, 7])  # Checks if the user's role is in the allowed list
```

**Frontend:** Navigation links and page buttons are filtered by role using `config/permissions.ts`. Each page also uses a `withAuth(Component, [allowedRoles])` higher-order component to redirect unauthorized users.

---

## 7. Authentication Flow

### Standard User Login (Roles 1–5, 7–13)

```
User enters email/password
        │
        ▼
POST /user/login
        │
        ▼
Backend: User.get_by_identifier(email OR phone) → bcrypt.check_password()
        │
        ▼
If valid → create_jwt(user_id, role) → returns { token }
        │
        ▼
Frontend (authStore.ts): stores token in localStorage
        │
        ▼
validationToken() called → POST /user/checkjwt
        │
        ▼
Backend returns { id, email, user_role }
        │
        ▼
Zustand stores { user: { id, email, role }, token }
        │
        ▼
User lands on Home Page with correct role-based navigation
```

### Vendor Login (Role 6) — OTP Method

```
Vendor enters phone number
        │
        ▼
POST /user/vendor/send-otp
        │
        ▼
Backend: generates OTP → stores in Redis for 15 min (key = phone number)
         → sends OTP via SMS/WhatsApp
        │
        ▼
Vendor enters OTP
        │
        ▼
POST /user/vendor/verify-otp
        │
        ▼
Backend: reads OTP from Redis → validates → deletes key → creates JWT
        │
        ▼
Frontend: stores token → validates → vendor sees /shop or RFQ pages only
```

### Magic Link Login (Internal Users)

```
User enters email or phone
        │
        ▼
POST /user/magic-link/request
        │
        ▼
Backend: generates a random token → stores in Redis (key = "magic_link:{token}")
         → sends email/WhatsApp link: https://procure.hairdrama.in/auth/login/verify?token={token}
        │
        ▼
User clicks link → frontend calls POST /user/magic-link/verify with token
        │
        ▼
Backend: reads user ID from Redis → deletes key (one-time use) → returns JWT
        │
        ▼
User is logged in
```

**Token Expiry Handling:** On every page load, `authStore.ts` calls `validationToken()`. If the token is expired or invalid, the user is silently logged out and redirected to `/auth/login`.

---

## 8. Database Models (Schema)

### Users & Auth

**`users` table**
| Column | Type | Description |
|---|---|---|
| `id` | Integer PK | Auto-increment |
| `email` | String(255) | Login identifier (optional for vendors) |
| `name` | String(500) | Display name (required for vendors) |
| `phone_number` | String(100) | Used for vendor OTP login |
| `password` | String(500) | Bcrypt hashed |
| `role` | Integer FK → `user_role.id` | Role ID |
| `department` | String(100) | Optional department tag |
| `created_at` | DateTime | IST timestamp |

**`user_role` table**
| Column | Type | Description |
|---|---|---|
| `id` | Integer PK | Role ID (1–13) |
| `role` | String(100) | Role name (e.g. "Admin", "Vendor") |

---

### Procurement

**`pr` (Purchase Request)**
| Column | Description |
|---|---|
| `owner` | FK → User who raised the PR |
| `date` | Date of PR |
| `is_new` | Boolean — new/unprocessed |
| `is_priority` | Boolean — marks urgent PRs |
| `type/department/reason` | FK → MRType, MRDepartment, MRReason |
| `pr_reviewed_by/date` | Tracks review step |
| `pr_approved_by/date` | Tracks approval step |

**`mr` (Material Requisition / Purchase Order Request)**
| Column | Description |
|---|---|
| `vendor_code` | FK → User (vendor) |
| `details` | Description of what's being procured |
| `purchase_state` | State in the PO process |
| `total_amount` | Total value |
| `po_due_date` | Expected delivery date |
| `po_number` | Purchase Order number (filled once PO is created) |
| `po_drive_id` | Google Drive file ID for the PO document |
| `po_released_date/by` | When/who released the PO to vendor |
| `purchase_booking_ref_number/date` | Final booking reference |
| `vendor_informed` | Boolean — whether vendor was notified |
| `grn` | Boolean — GRN required flag |

**`rfq` (Request for Quotation)**
| Column | Description |
|---|---|
| `vendor_code` | Vendor receiving the RFQ |
| `owner` | Internal user who created it |
| `due_date` | Deadline for vendor response |

**`sku_pr_bifurcation`** — Links a PR to individual SKUs
| Column | Description |
|---|---|
| `prid` | FK → PR |
| `skuid` | FK → Product |
| `qty` | Quantity requested |
| `rfqid` | FK → RFQ (once raised) |
| `mrid` | FK → MR (once created) |
| `delivery_date` | Required by date |

**`sku_rfq_bifurcation`** — SKUs in an RFQ
**`sku_vendor_rfq_bifurcation`** — Vendor's response to an RFQ with pricing
**`amount_bifurcation`** — Cost breakdowns per MR
**`extra_charges_bifurcation`** — Extra charge lines (freight, taxes) per PR

---

### Gate Entry & Inwarding

**`gate_entries`**
| Column | Description |
|---|---|
| `gate_entry_no` | Manual sequence number (e.g., 1000, 1001) |
| `parcel_name` | Name on the parcel / vendor delivering |
| `no_of_packets` | Number of packets received |
| `bill_no` | Vendor's bill/invoice number |
| `po_number` | Optional link to PO |
| `process_type` | `document`, `free_sample`, `purchase_goods`, `job_work` |
| `status` | `received`, `in_progress`, `closed`, etc. |
| `is_physical_invoice_checked` | Has the paper invoice been verified? |
| `is_grn_required` | GRN needed? |
| `grn_number` | GRN reference once done |
| `is_challan_flow` | Boolean — challan-only flow (no invoice wait needed) |
| `is_qc_required` | QC needed? |
| `qc_completed` | QC done? |
| `purchase_list_id` | Links to Purchase List (for shopping workflow) |
| `is_provisional_vendor` | Links to provisional vendor |

**`qc_batches`** — QC inspection batch
**`qc_batch_items`** — Each SKU's passed/failed qty in a batch

**`invoice`** — Physical invoice linked to an MR
**`po_advance`** — Advance payment milestone linked to an MR
**`payments`** — Final payment records (type: Advance or PurchaseBooking)

---

### Purchase List (Shopping Flow)

**`purchase_lists`**
| Column | Description |
|---|---|
| `title` | Optional name for the list |
| `status` | `Pending → Approved → Shopping → Completed` |
| `type_id/reason_id/location_id/department_id` | Classification |
| `created_by_id/approved_by_id` | FK → User |

**`purchase_list_items`** — Each product (SKU + requested qty) in a list
**`purchase_list_access_tokens`** — UUID token with expiry for vendor shopping link
**`purchase_list_transactions`** — A vendor's purchase submission (status: `PENDING_REVIEW → REVIEWED → PR_RAISED/INWARDED`)
**`purchase_list_transaction_items`** — Each item in a transaction with qty, rate, UOM, conversion factor
**`provisional_vendors`** — Unofficial/unregistered vendors used during shopping

---

### Products

**`products`** — Core SKU catalog (name, sku, images, category, brand, size, HSN, ASP, COP, max_stock, available_stock, value, utilization, type)
**`product_daily_metrics`** — Daily sales rate per product (drives dashboard DRR calculations)
**`product_preferred_vendors`** — Preferred vendors per product
**`product_procurement_types`** — Procurement type tags per product (e.g. "Import", "Local")
**`product_tags` / `tags`** — Collection/owner tagging for products

---

### Projects & Issues

**`tickets` (Project Tickets)** — Production & packaging workflow tickets
**`sub_projects`** — Sub-tasks or sub-projects under a ticket
**`social_tickets`** — Content/marketing ticket tracking
**`issues`** — Internal issue tracker (status: `open → in_progress → resolved → closed`, priority: `low/medium/high/urgent`)

---

### Production / Workers

**`production_tasks`** — Task assignments for workers
**`task_sessions`** — Work session timestamps for production tracking
**`manufacturing_plan`** — Manufacturing plan entries

---

### Open Purchase Orders

**`OpenPurchaseOrder`** — Imported from external ERP (composite PK: order_number + item_name)
**`purchase_order_remarks`** — Remarks added per PO line item

---

## 9. Module-by-Module Breakdown

---

### 9.1 Home Page

**URL:** `/`
**Access:** All authenticated roles (role 6 = Vendor is redirected to shopping)

**What it shows:**

- Role-based card grid linking to all modules the user can access (driven by `mainActionCards` in `config/permissions.ts`)
- An **"Update Data"** expandable section for Admin/Dev to access master data management (Users, Vendors, Workers, MR Departments/Types/Reasons/Locations)
- **Sync Live Stock** button — triggers a Vinculum stock sync via `OrderSkuService.syncVinculumStock()`. Has a 15-minute cooldown. Shows "Updated X minutes ago" based on last sync time.

**Data Source:** `OrderSkuService.getLastStockUploadTime()` → GET `/project/orders/last-stock-upload-time`

---

### 9.2 Procurement Module

**URL prefix:** `/procurement`

This is the largest and most complex module of the application. It manages the full purchase lifecycle.

---

#### 9.2.1 Overview Page

**URL:** `/procurement/overview`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10
**What it shows:** A procurement decision dashboard with SLA tracking, gate entry bottlenecks, and stage-wise progress.
**Data Source:** `GET /procurement/dashboard/*`

---

#### 9.2.2 PRs (Purchase Requests) Page

**URL:** `/procurement/prs`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

**What it shows:**

- Paginated, searchable list of all PRs
- Status indicators: whether RFQ is raised, MR is created, PO is released
- Priority flag for urgent PRs
- PR lifecycle dialog showing timestamps for each stage

**Actions Available:**

- Create new PR (`Add PR` form) — pick SKUs with qty, delivery date, type/department/reason
- Edit existing PR
- View PR lifecycle timeline with dates for RFQ raised, MR created, PO released

**Data Sources:**

- List: `GET /procurement/pr/` (paginated)
- RFQ/MR/PO status computed from `sku_pr_bifurcation` joins
- Create/Edit: `POST /procurement/pr/`, `PATCH /procurement/pr/`
- Dropdown data: MR Types, Departments, Reasons, all Products (SKUs)

---

#### 9.2.3 RFQs (Request for Quotation) Page

**URL:** `/procurement/rfqs`
**Access:** Roles 1, 2, 7

**What it shows:**

- List of all RFQs with vendor name and due date
- Link to edit and view vendor's quote responses

**Actions Available:**

- Create new RFQ — select vendor, set due date, add SKUs with suggested rates
- Edit RFQ — add/remove SKUs, update suggested rates
- Vendor RFQ response form (separate form for vendor-side edits)

**Data Sources:** `GET/POST/PATCH /procurement/rfq/`, `/procurement/sku-rfq-bifurcation/`, `/procurement/sku-vendor-rfq-bifurcation/`

---

#### 9.2.4 PO-REQs / MRs (Material Requisitions) Page

**URL:** `/procurement/mrs`
**Access:** Roles 1, 2, 7, 10

**What it shows:**

- Two tabs: **New MRs** (vendor not yet informed) and **All MRs** (vendor informed)
- Each MR shows vendor, total amount, PO number, purchase state, SKUs linked
- Priority override from linked PRs shown

**Actions Available:**

- Create MR — select vendor, amount, payment terms, due date, link to PRs via SKU bifurcation
- Edit MR — add/remove SKU rows, update amounts, upload PO drive link
- Mark vendor as informed
- Upload PO document (Google Drive link)
- Add MR remarks

**Data Sources:** `GET/POST/PATCH /procurement/mr/`, `/procurement/sku-pr-bifurcation/`, `/procurement/amount-bifurcation/`

---

#### 9.2.5 PO (Purchase Order) Page

**URL:** `/procurement/add-new-purchse-order`
**Access:** Roles 1, 2, 4, 7, 10

**What it shows:** Open Purchase Orders imported from external ERP system (Vinculum/Tally). Shows order number, item name, party, qty, balance, due date, overdue status, and actionable date.

**Actions Available:**

- Add remarks to PO line items
- Mark POs as open/closed
- Set actionable date

**Data Sources:** `GET/POST/PATCH /procurement/opr/`

---

#### 9.2.6 Process Page (Gate Entry)

**URL:** `/procurement/process`
**Access:** Roles 1, 2, 4, 7, 12

**What it shows:**

- List of all inward gate entries
- Status pipeline for each entry: Received → Invoice Checked → GRN Done → QC Done → Purchase Booking → Closed
- SLA monitor showing time spent at each stage

**Actions Available:**

- Create new Gate Entry — enter gate entry number, parcel name, no. of packets, bill number, process type
- Add/identify SKUs on arrival
- Mark physical invoice as checked
- Upload challan if challan flow
- Initiate and manage QC Batches — record received, passed, failed quantities per SKU
- Record GRN number
- Mark purchase booking complete
- Link to a Purchase List (for provisonal vendor inward flow)

**Data Sources:** `GET/POST/PATCH /procurement/gate-entry/`, `/procurement/qc-batch/`

---

#### 9.2.7 Invoice / PO Processing Page

**URL:** `/procurement/invoice`
**Access:** Roles 1, 2, 7

**What it shows:** Invoice management — vendor invoices submitted against MRs.

**Actions Available:**

- View invoices by MR or by vendor
- Approve/Reject invoices
- Upload invoice images

**Data Sources:** `GET/POST/PATCH /procurement/invoice/`, `/procurement/po_processing_invoice/`

---

#### 9.2.8 Pay (Payments) Page

**URL:** `/procurement/pay`
**Access:** Roles 1, 2, 7, 10

**What it shows:**

- Two sections: **Advance Payments** and **Purchase Booking Payments**
- Each payment shows party name, amount, due date, status (Pending/Paid), UTR number

**Actions Available:**

- Add new payment
- Mark payment as paid (with UTR)
- Approve payments

**Data Sources:** `GET/POST/PATCH /procurement/payments/`

---

### 9.3 Purchase List & Shopping Module

This module enables a **field-buying workflow** — creating a shopping list, approving it, generating a shareable link, and then allowing anyone (internal user or vendor) to record purchases against it.

---

#### 9.3.1 Purchase List Index Page

**URL:** `/procurement/purchase-list`
**Access:** Roles 1, 2, 4, 7, 10

**What it shows:** All purchase lists with status badges:

- `Pending` (created, not yet approved)
- `Approved` / `Ready` (approved, can go shopping)
- `Shopping in Progress`
- `Completed`

**Actions:** Create new purchase list (select type, department, reason, location, title, and add SKUs with quantities).

**Data Source:** `GET /purchase-list/` (via `PurchaseListService`)

---

#### 9.3.2 Purchase List Detail Page

**URL:** `/procurement/purchase-list/[id]`
**Access:** Roles 1, 2, 4, 7, 10

**What it shows:**

- Header info cards: Title, Type, Department, Location, Reason, Created On
- **Items Tab** — all SKUs in the list with requested qty, purchased qty, and product image
- **Transactions Review Tab** — all vendor transactions submitted via the shopping link

**Actions Available:**

- **Edit List** — change metadata and add/remove SKU items (available in `Pending` status only, for roles 1, 2, 4, 7, 10)
- **Approve List** — changes status to `Approved` (available to Dev/special user IDs)
- **Go Shopping** — generates a secure token → opens `/shop/{token}` directly
- **Share Link** — generates token → copies `https://.../shop/{token}` to clipboard
- **Print List** — browser print dialog
- **Complete List** — marks list as Completed, expires tokens, blocks further shopping

**Transactions Review Features:**

- Filter transactions: All / Pending / Ready for PR / Ready for Inward / Processed
- View stats: how many pending, ready, processed
- Edit a transaction — set vendor details, UOM, rate, conversion factor, then mark as `REVIEWED`
- Raise PR from selected reviewed transactions (from registered vendors)
- Unregistered/provisional vendor transactions are marked for Gate Entry inward instead

**Data Sources:**

- List details: `GET /purchase-list/{id}`
- Transactions: `GET /purchase-list/{id}/transactions`
- Edit: `PATCH /purchase-list/{id}`
- Approve: `POST /purchase-list/{id}/approve`
- Generate token: `POST /purchase-list/{id}/token`
- Complete: `POST /purchase-list/{id}/complete`
- Raise PRs: `POST /purchase-list/raise-prs`

---

#### 9.3.3 Shop Page (Vendor/Field Shopping)

**URL:** `/shop/[token]`
**Access:** Anyone with a valid token (no login required)

**What it shows:** A simplified, mobile-friendly shopping interface showing all SKUs in the purchase list with:

- Product image, name, UOM
- Input fields for: Qty bought, Rate, Vendor UOM, Conversion factor
- Vendor selection (registered vendors from dropdown, or enter provisional vendor name)

**How it works:**

1. A purchase list is approved and a token is generated.
2. The token URL is shared with the person doing the shopping (via copy/WhatsApp).
3. They open the link on their phone and fill in purchase details for each item.
4. On submit, a `PurchaseListTransaction` record is created with status `PENDING_REVIEW`.
5. Back at the office, the team reviews it in the Transactions Review tab.

**Data Sources:** `GET /purchase-list/shop/{token}`, `POST /purchase-list/shop/{token}/submit`

---

### 9.4 Dashboard Module

**URL prefix:** `/dashboard`
All dashboard pages support **server-side filtering and pagination**.

---

#### 9.4.1 Dashboard Overview

**URL:** `/dashboard`
**Access:** Roles 1, 2, 3, 5, 7, 10

Shows 4 summary cards as entry points: Inventory/Availability, Profitability, Reliability, Combined.

---

#### 9.4.2 Availability (Inventory) Dashboard

**URL:** `/dashboard/inventory`
**Access:** Roles 1, 2, 3, 5, 7, 10

**What it shows:** Product-level inventory data — available stock, max stock, DRR (Daily Run Rate), days of stock remaining, stock gap.

**Filters available:** Product type, value, utilization, owner, collection, procurement type.

**Data Source:** `GET /api/dashboard/inventory/items` — Computes average DRR from `product_daily_metrics`, compares against `products.available_stock` and `products.max_stock`.

---

#### 9.4.3 Combined Dashboard

**URL:** `/dashboard/combined`
**Access:** Roles 1, 2, 3, 7

**What it shows:** The most comprehensive product view — combines inventory, sales, and vendor data in one table:

- SKU, Name, Collection, Procurement Types
- Live Stock, Max Stock
- Average DRR (over last 30 days from selected end date)
- Highest DRR (peak selling day)
- No. of Vendors (preferred vendors)
- X-Factor (ASP ÷ COP — profit multiplier)

**Filters:** End date, Special View (Top Sellers / Packaging Items), Product Type, Value, Utilization, Owner, Collection, Procurement Type (multi-select)

**Column-level Filters (in the table itself):** Number of vendors, X-Factor range

**Sorting:** By Live Stock, Average DRR, or X-Factor

**Data Source:** `GET /api/dashboard/combined/items`
Backend joins: `Product` + `ProductDailyMetrics` (avg/max DRR subqueries) + `ProductPreferredVendor` (vendor count) + `ProductTag/Tag` (collection name) + `ProductProcurementType` (procurement types) + `TopSalesData` (for top sellers view)

**Caching:** Results cached in Redis for 30 minutes per unique filter/sort combination.

---

#### 9.4.4 Sales Dashboard

**URL:** `/dashboard/sales`
**Access:** Roles 1, 2, 3, 7, 10

**What it shows:** Sales performance data by SKU — top selling products, sales quantity, revenue.

**Data Source:** `GET /sales/*` — reads from `TopSalesData` model populated from platform file imports (Blinkit, Amazon, Hamleys, etc.)

---

#### 9.4.5 Profitability Dashboard

**URL:** `/dashboard/profitability`
**Access:** Roles 1, 2, 3, 7, 10

**What it shows:** Profitability metrics per product — ASP, COP, X-factor, margin analysis.

**Data Source:** `GET /api/dashboard/profitability/*`

---

#### 9.4.6 Reliability Dashboard

**URL:** `/dashboard/reliability`
**Access:** Roles 1, 2, 3, 7, 10

**What it shows:** Vendor/procurement reliability metrics — on-time delivery tracking, SLA compliance.

**Data Source:** `GET /api/dashboard/reliability/*`

---

#### 9.4.7 Procurement Dashboard

**URL:** `/dashboard/procurement`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

**What it shows:** Procurement pipeline health — pending PRs, gate entry SLA stages, stage-wise bottleneck identification with personnel assignments.

**Data Source:** `GET /procurement/dashboard/*`

---

### 9.5 Product Master Module

**URL prefix:** `/product-master`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10 (full), Roles 9 on Products only; Categories/Brands/etc. restricted to 1, 2, 4, 7

---

#### Products Page

**URL:** `/product-master/products`

**What it shows:** Full SKU catalog with images, names, categories, sizes, brands, prices (ASP/COP), stock info.

**Actions:**

- Create product: name, SKU, category, sub-category, brand, fabric, size, HSN, type (finished goods, raw material, packaging), ASP, COP, max stock
- Upload product images
- Print labels (single or bulk PDF via `/product/barcode/bulk-print`)
- Manage BOM (Bill of Materials) for each product
- Set preferred vendors per product

**Data Source:** `GET/POST/PATCH /product/` + `/product/image/` + `/product/barcode/`

---

#### Other Product Master Sub-pages

| Page           | URL                             | What it manages                                |
| -------------- | ------------------------------- | ---------------------------------------------- |
| Categories     | `/product-master/categories`    | Product categories                             |
| Sub-categories | `/product-master/subcategories` | Sub-categories under categories                |
| Product Types  | `/product-master/product-type`  | Product types (e.g. finished goods, packaging) |
| Brands         | `/product-master/brands`        | Brand names                                    |
| Fabrics        | `/product-master/fabrics`       | Fabric types                                   |
| Sizes          | `/product-master/sizes`         | Size options                                   |
| HSN            | `/product-master/hsn`           | HSN tax codes                                  |
| RM Categories  | `/product-master/rm-categories` | Raw material categories                        |
| Raw Materials  | `/product-master/raw-materials` | Raw material tracking                          |

---

### 9.6 Project Management Module

**URL prefix:** `/project-house`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

---

#### Tickets (Project Tickets)

**URL:** `/project-house/Tickets`

**What it shows:** List of all project/task tickets (production, packaging, content).

**Actions:**

- Create ticket — title, description, assignee, due date, status
- View ticket details with history

**Data Source:** `GET/POST/PATCH /project/ticket/`

---

#### Sub-Projects

**URL:** `/project-house/sub_project`

Sub-tasks linked to main project tickets.

---

#### Project Review

**URL:** `/project-house/project-review`

Review stage for completed or ongoing projects.

---

#### Social Tickets (Content Tickets)

**URL:** `/project-house/Social-Ticket`

Content and marketing related tickets. Data from: `GET /project/socialTicket/`

---

#### Pendency Orders

**URL:** `/project-house/pendency`

**What it shows:** Pendency by platform (Blinkit, Amazon, PMN, Hamleys, Exports) — orders placed but not yet fulfilled.

**Actions:**

- Upload platform order files (Blinkit CSV, Amazon, Hamleys, PMN, Export)
- Sync Vinculum live stock

**Data Source:** `GET /project/orders/`, file upload via `/project/blinkit/`, `/project/amazon/`, etc.

---

#### Project Overview

**URL:** `/project-house/overview`

High-level project summary view.

---

### 9.7 Production Management Module

**URL prefix:** `/worker-task-master`
**Access:** Roles 1, 2, 3, 4, 5, 7, 10

---

#### Production Tasks

**URL:** `/worker-task-master/production-task`

**What it shows:** Tasks assigned to production workers — which worker, which product, target qty, completed qty, status.

**Actions:** Create/edit tasks, assign to workers.

**Data Source:** `GET/POST /worker/productionTask/`

---

#### Admin Dashboard (Production)

**URL:** `/worker-task-master/production-dashboard`

**What it shows:** Summary of all workers' performance, completion rates, task status breakdown.

---

#### Daily Display Board (TV View)

**URL:** `/worker-task-master/production-tv-view`

**What it shows:** A large-screen display view showing today's production targets vs actuals — designed to be shown on a TV on the production floor.

---

#### SKU Summary

**URL:** `/worker-task-master/production-sku-summary`

**What it shows:** Per-SKU production summary — how much has been produced, pending target.

---

#### Manufacturing Plan

**URL:** `/worker-task-master/Prodcution_mfg_plan`

**What it shows:** Planned manufacturing schedule. Create and manage manufacturing plans.

**Data Source:** `GET/POST /worker/manufacturing-plan/`

---

### 9.8 Warehouse Module

**URL prefix:** `/warehouse`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

---

#### Manifest

**URL:** `/warehouse/manifest`

**What it shows:** Outgoing shipment manifests — orders grouped by carrier/delivery.

---

#### QC & Pack

**URL:** `/warehouse/qc-pack`

**What it shows:** Quality check and packing operations for outgoing orders.

**Data Source:** `GET/POST /warehouse/packing/`

---

#### Enquiry

**URL:** `/warehouse/enquiry`

**What it shows:** Order status enquiry — look up specific order status.

---

#### Pick

**URL:** `/warehouse/pick` _(internal subpage)_

Picking operations for warehouse staff.

---

### 9.9 Workers Module

**URL prefix:** `/workers`
**Access for dashboard:** Role 13 (Worker — Production) only

---

#### Worker Dashboard

**URL:** `/workers/workers_page`

**What it shows:** A simplified personal dashboard for production floor workers showing:

- Their assigned tasks for today
- Completed vs target quantities
- Start/stop work session controls (tracked via `TaskSession`)

**Data Source:** `GET /user/worker-list`, `/worker/productionTask/` filtered by worker ID

---

#### Workers Management

**URL:** `/workers` (Admin/Dev only — Roles 1, 7, 10)

**What it shows:** Full list of all workers with their details.

**Actions:** Create, edit, delete worker accounts (these create `User` records with role `Worker(Production)`).

---

### 9.10 Issues Module

**URL prefix:** `/issues`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

---

#### Issues List

**URL:** `/issues/list`

**What it shows:** All reported issues with type, reference, description, status, priority, owner, report count.

**Issue Fields:**

- `issue_type` — category of issue (e.g. "procurement", "system")
- `reference_type` & `reference_id` — links the issue to a specific record
- `status` — `open → in_progress → resolved → closed`
- `priority` — `low / medium / high / urgent`
- `report_count` — how many times this issue has been reported
- `owner` — person responsible for resolving it

**Actions:** Create issue, update status/priority, assign owner, add remarks.

**Data Source:** `GET/POST/PATCH /issues/`

---

#### Issues Overview

**URL:** `/issues/overview`

Summary stats — total open, in progress, resolved. Breakdown by priority and issue type.

---

## 10. API Reference

**Base URL (Production):** `https://hairdrama-internal.onrender.com`
**Base URL (Local):** `http://localhost:8000`
**Auth Header:** `Authorization: Bearer <JWT_TOKEN>`

All responses follow the structure:

```json
{ "data": <response_data>, "message": "...", "status": 200 }
```

### Auth Endpoints

| Method | Endpoint                   | Roles           | Description                                          |
| ------ | -------------------------- | --------------- | ---------------------------------------------------- |
| POST   | `/user/login`              | Public          | Email or phone + password login. Returns JWT.        |
| POST   | `/user/checkjwt`           | All             | Validates current JWT. Returns user id, email, role. |
| POST   | `/user/magic-link/request` | Public          | Send login link via email/WhatsApp.                  |
| POST   | `/user/magic-link/verify`  | Public          | Verify magic link token. Returns JWT.                |
| POST   | `/user/vendor/send-otp`    | Public          | Send OTP to vendor's phone.                          |
| POST   | `/user/vendor/verify-otp`  | Public          | Verify OTP and return vendor JWT.                    |
| GET    | `/user/list`               | 1,2,3,4,5,7,9   | All internal users. Cached 15 min.                   |
| GET    | `/user/vendor/list`        | 1,2,3,4,5,6,7,9 | All vendors. Cached 15 min.                          |
| POST   | `/user/create`             | 1, 7            | Create a new user.                                   |
| POST   | `/user/vendor/create`      | 1, 7            | Create a new vendor.                                 |
| PATCH  | `/user/edit`               | 1, 7            | Edit an existing user.                               |
| GET    | `/user/role/list`          | 1, 7            | List all roles.                                      |

### Procurement Endpoints

| Method | Endpoint                   | Description                                                             |
| ------ | -------------------------- | ----------------------------------------------------------------------- |
| GET    | `/procurement/pr/`         | Paginated PR list. Query params: `limit`, `offset`, `search`, `is_new`. |
| POST   | `/procurement/pr/`         | Create new PR with SKU bifurcation.                                     |
| PATCH  | `/procurement/pr/`         | Edit a PR.                                                              |
| GET    | `/procurement/mr/`         | New/all MRs.                                                            |
| POST   | `/procurement/mr/`         | Create MR.                                                              |
| PATCH  | `/procurement/mr/`         | Edit MR.                                                                |
| GET    | `/procurement/rfq/`        | All RFQs.                                                               |
| POST   | `/procurement/rfq/`        | Create RFQ.                                                             |
| GET    | `/procurement/gate-entry/` | All gate entries.                                                       |
| POST   | `/procurement/gate-entry/` | Create gate entry.                                                      |
| PATCH  | `/procurement/gate-entry/` | Update gate entry status or fields.                                     |
| GET    | `/procurement/inventory/`  | Inventory records.                                                      |
| GET    | `/procurement/opr/`        | Open purchase orders.                                                   |
| POST   | `/procurement/payments/`   | Record payment.                                                         |
| PATCH  | `/procurement/payments/`   | Update payment status.                                                  |

### Dashboard Endpoints

| Method | Endpoint                         | Roles             | Description                                                      |
| ------ | -------------------------------- | ----------------- | ---------------------------------------------------------------- |
| GET    | `/api/dashboard/combined/items`  | 1,2,3,7           | Combined product metrics (paginated, filterable). Cached 30 min. |
| GET    | `/api/dashboard/inventory/items` | 1,2,3,5,7,10      | Inventory dashboard data.                                        |
| GET    | `/api/dashboard/profitability/*` | 1,2,3,7,10        | Profitability data.                                              |
| GET    | `/api/dashboard/reliability/*`   | 1,2,3,7,10        | Reliability data.                                                |
| GET    | `/api/dashboard/sales/*`         | All authenticated | Sales data.                                                      |
| GET    | `/procurement/dashboard/*`       | 1,2,3,4,5,7,9,10  | Procurement decision dashboard.                                  |

### Purchase List Endpoints

| Method | Endpoint                             | Description                               |
| ------ | ------------------------------------ | ----------------------------------------- |
| GET    | `/purchase-list/`                    | All purchase lists.                       |
| POST   | `/purchase-list/`                    | Create new purchase list.                 |
| GET    | `/purchase-list/{id}`                | Purchase list detail with items.          |
| PATCH  | `/purchase-list/{id}`                | Update list metadata and items.           |
| POST   | `/purchase-list/{id}/approve`        | Approve the list.                         |
| POST   | `/purchase-list/{id}/token`          | Generate shopping access token.           |
| POST   | `/purchase-list/{id}/complete`       | Mark list as Completed.                   |
| GET    | `/purchase-list/{id}/transactions`   | All transactions for this list.           |
| PATCH  | `/purchase-list/transaction/{id}`    | Edit transaction (set vendor, UOM, rate). |
| POST   | `/purchase-list/raise-prs`           | Raise PRs from reviewed transactions.     |
| GET    | `/purchase-list/shop/{token}`        | Public — get list details by token.       |
| POST   | `/purchase-list/shop/{token}/submit` | Public — submit shopping transaction.     |

### Product Endpoints

| Method | Endpoint                      | Description                          |
| ------ | ----------------------------- | ------------------------------------ |
| GET    | `/product/`                   | All products (SKU catalog).          |
| POST   | `/product/`                   | Create product.                      |
| PATCH  | `/product/`                   | Edit product.                        |
| GET    | `/product/brand/`             | All brands.                          |
| GET    | `/product/category/`          | All categories.                      |
| GET    | `/product/size/`              | All sizes.                           |
| GET    | `/product/hsn/`               | All HSN codes.                       |
| POST   | `/product/barcode/bulk-print` | Generate bulk PDF of barcode labels. |
| GET    | `/product/procurement-type/`  | All procurement types.               |

---

## 11. Data Flow Diagrams

### Full Procurement Lifecycle

```
[Team member identifies need]
          │
          ▼
    Create PR (Purchase Request)
    (selecting SKUs + quantities needed)
          │
          ▼
    PR gets RFQ raised?
    ── Yes → Create RFQ → Vendor receives link or is notified
    │         Vendor submits quotes (rate per SKU)
    │         ── via sku_vendor_rfq_bifurcation
    │
    ▼
    Create MR (Material Requisition / PO-REQ)
    (consolidating vendor + amount + payment terms)
          │
          ▼
    PO Released (po_drive_id set, document uploaded to Drive)
    Vendor Informed (vendor_informed = True)
          │
          ▼
    Goods arrive at gate → Gate Entry created
          │
          ▼
    Physical Invoice Checked → is_physical_invoice_checked = True
          │
          ├── Challan Flow? ─── Yes → Wait for invoice separately
          │
          ▼
    QC Started → QC Batches created per SKU
    (recorded received_qty, passed_qty, failed_qty)
          │
          ▼
    GRN Done (grn_number assigned)
          │
          ▼
    Invoice uploaded → Invoice record created → Approved
          │
          ▼
    Purchase Booking done (purchase_booking_ref_number set)
          │
          ▼
    Payment recorded (Advance or PurchaseBooking type)
    ── Approved by Finance → UTR updated → Status = Paid
```

### Purchase List Shopping Flow

```
[Create Purchase List with SKUs + quantities]
          │
          ▼
[Approve List] → Status: Approved
          │
          ▼
[Generate Token] → UUID token stored in purchase_list_access_tokens
          │
          ▼
[Share Link] → URL: /shop/{token} sent to shopper
          │
          ▼
[Shopper opens URL on phone] → Sees all SKUs with input fields
          │
          ▼
[Shopper fills qty, rate, UOM, vendor name] → Submits
          │
          ▼
[PurchaseListTransaction created] → Status: PENDING_REVIEW
          │
          ▼
[Office team reviews Transactions tab]
          │
          ├── Registered Vendor → Select transactions → Raise PR
          │   └─── PR created automatically → Transaction: PR_RAISED
          │
          └── Provisional (unregistered) Vendor → Gate Entry inward flow
              └─── GateEntry links to purchase_list_id → Transaction: INWARDED
```

---

## 12. Frontend Architecture

### Directory Structure

```
client/
├── app/                        # Next.js App Router pages
│   ├── page.tsx                # Home page
│   ├── layout.tsx              # Root layout (theme, auth provider)
│   ├── auth/                   # Login, vendor login, magic link verify
│   ├── dashboard/              # Dashboard views
│   ├── procurement/            # All procurement pages
│   ├── product-master/         # Product catalog management
│   ├── project-house/          # Project & ticket management
│   ├── worker-task-master/     # Production management
│   ├── warehouse/              # Warehouse operations
│   ├── workers/                # Worker dashboard + management
│   ├── issues/                 # Internal issue tracker
│   ├── shop/[token]/           # Public shopping page (no login needed)
│   └── users/                  # User & vendor management
│
├── components/                 # Reusable React components
│   ├── ui/                     # Base UI components (Button, Dialog, Table, etc.)
│   ├── auth/                   # withAuth HOC, auth-provider
│   ├── navigation.tsx          # Top navbar (role-based links, search, logout)
│   ├── add-pr-form.tsx         # PR creation form
│   ├── edit-pr-form.tsx        # PR edit form
│   ├── add-mr-form.tsx         # MR creation form
│   ├── edit-mr-form.tsx        # MR edit form
│   ├── add-rfq-form.tsx        # RFQ creation form
│   ├── gate-entry-list.tsx     # Gate entry management
│   ├── gate_process_Bifurcation.tsx  # Gate entry detail/QC flow
│   ├── CombinedDashboardTable.tsx    # Combined dashboard table
│   ├── InventoryDashboardTable.tsx   # Inventory dashboard table
│   └── ... (many more)
│
├── config/
│   └── permissions.ts          # Central RBAC config — all nav links and roles
│
├── stores/
│   ├── authStore.ts            # Auth state (user, token, login/logout)
│   ├── searchStore.ts          # Global search term
│   └── dropdownStore.ts        # Cached dropdown data (MR types, SKUs, etc.)
│
├── middleware/                 # API client layer
│   ├── core/                   # OpenAPI core (request handling, auth headers)
│   ├── services/               # Per-module API service classes
│   │   ├── UsersService.ts
│   │   ├── procurement/        # MRService, PRService, PurchaseListService, etc.
│   │   ├── product-master/     # ProductsService, BrandsService, etc.
│   │   ├── dashboard/          # DashboardService, SalesServices
│   │   ├── project-house/      # PendencyServices
│   │   └── issueService.ts
│   └── index.ts                # Exports all services
│
└── lib/
    └── utils.ts                # Shared helpers (date formatting, cn(), etc.)
```

### State Management

| Store           | What it holds                                          | How it persists                        |
| --------------- | ------------------------------------------------------ | -------------------------------------- |
| `authStore`     | `user` (id, email, role), `token`, loading, error      | `localStorage` via Zustand persist     |
| `searchStore`   | Global search term for current page                    | In-memory only (cleared on navigation) |
| `dropdownStore` | Cached MR types, departments, reasons, locations, SKUs | In-memory per session                  |

### Navigation System

The `Navigation` component reads the current URL path and dynamically switches the sub-navigation bar:

| URL starts with       | Sub-nav shown                                                                    |
| --------------------- | -------------------------------------------------------------------------------- |
| `/procurement`        | PRs, RFQs, MRs, PO, Process, Pay                                                 |
| `/project-house`      | Overview, Tickets, Sub-Projects, Social, Pendency                                |
| `/product-master`     | Products, Categories, Brands, Fabrics, Sizes, HSN                                |
| `/dashboard`          | Overview, Availability, Profitability, Reliability, Combined, Sales, Procurement |
| `/worker-task-master` | Production Tasks, Admin Dashboard, TV View, SKU Summary, Mfg Plan                |
| `/warehouse`          | Manifest, QC & Pack, Enquiry                                                     |
| `/issues`             | Overview, Issues List                                                            |
| Everything else       | Main nav (all modules)                                                           |

---

## 13. Error Handling

### Backend

- All API handlers are wrapped in `try/except`.
- On unhandled exceptions: `HDCoError.server_error(rollback_db=True, error=e)` rolls back any partial database writes and returns a `500` response.
- JWT validation failures return `401`.
- Role access violations return `403`.

### Frontend

- Invalid/expired JWT: `authStore.validationToken()` runs on every page load. If it fails, `clearAuth()` is called (removes from `localStorage`) and user is redirected to `/auth/login`.
- API errors: `sonner` toast notifications show user-friendly error messages.
- Form validation: `react-hook-form` + `zod` schemas validate before any API call is made.
- Vendor-specific routing: If `role === 6` (Vendor), the logo is non-clickable and navigation is restricted. On logout, vendor is sent to `/auth/vendor` instead of `/auth/login`.

---

## 14. Local Setup Instructions

### Prerequisites

- Node.js 18+
- Python 3.10+
- Git
- Access to Supabase database credentials and Redis

### Option A: Run with Docker (Recommended)

```bash
git clone <repo-url>
cd HairDrama-Internal

# Make sure docker-compose.yml has correct DB and Redis credentials
docker-compose up --build

# Frontend: http://localhost:3000
# Backend:  http://localhost:8000
```

### Option B: Run Manually

**Step 1 — Backend**

```bash
cd server

# Create virtual environment
python -m venv .venv

# Activate
# Windows:
.venv\Scripts\activate
# Mac/Linux:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Create .env file with your credentials (see Section 5)

# Run database migrations
flask --app core/server.py db upgrade

# Start development server
flask --app core/server.py run --port=8000 --debug
```

**Step 2 — Frontend**

```bash
cd client

# Install dependencies
npm install

# Create .env.local file (see Section 5)

# Start development server
npm run dev

# App runs at http://localhost:3000
```

### Verify It's Working

1. Open `http://localhost:3000`
2. You should see the login page.
3. Log in with an existing user from your Supabase database.
4. The nav bar will show only the modules your role can access.

---

## 15. Folder Structure

Below is the complete directory structure for both the frontend (Next.js) and backend (Flask) codebases. This helps new developers quickly find the right file.

### Frontend (`/client`)

```
client/
├── app/                            # All pages (Next.js App Router)
│   ├── page.tsx                    # Home page — module card grid
│   ├── layout.tsx                  # Root layout (theme, fonts, toaster)
│   ├── globals.css                 # Global CSS variables and base styles
│   ├── auth/                       # Login pages
│   │   ├── login/                  # Standard email+password login
│   │   ├── vendor/                 # Vendor phone+OTP login
│   │   └── login/verify/           # Magic link verification handler
│   ├── dashboard/                  # Analytics dashboards
│   │   ├── page.tsx                # Dashboard overview (4 entry cards)
│   │   ├── combined/               # Combined inventory+sales+vendor view
│   │   ├── inventory/              # Availability / stock dashboard
│   │   ├── profitability/          # ASP vs COP margin analysis
│   │   ├── reliability/            # Vendor delivery reliability
│   │   ├── sales/                  # Sales performance by platform
│   │   └── procurement/            # Procurement pipeline health
│   ├── procurement/                # Procurement module
│   │   ├── overview/               # SLA + bottleneck dashboard
│   │   ├── prs/                    # Purchase Requests list
│   │   ├── rfqs/                   # RFQ list
│   │   ├── mrs/                    # Material Requisitions / PO-REQs
│   │   ├── add-new-purchse-order/  # Open Purchase Orders (ERP import)
│   │   ├── process/                # Gate Entry / Inward Processing
│   │   ├── invoice/                # Invoice management
│   │   ├── pay/                    # Payments (Advance + Final)
│   │   └── purchase-list/          # Purchase Lists index
│   │       └── [id]/               # Purchase List detail + Transactions Review
│   ├── product-master/             # Product catalog management
│   │   ├── products/               # SKU list — create, edit, bulk print
│   │   ├── categories/             # Product categories
│   │   ├── subcategories/          # Sub-categories
│   │   ├── product-type/           # Product types (finished/raw/packaging)
│   │   ├── brands/                 # Brands
│   │   ├── fabrics/                # Fabric types
│   │   ├── sizes/                  # Sizes
│   │   ├── hsn/                    # HSN tax codes
│   │   ├── rm-categories/          # Raw material categories
│   │   └── raw-materials/          # Raw materials
│   ├── project-house/              # Project & ticket management
│   │   ├── overview/               # Project summary view
│   │   ├── Tickets/                # Production & packaging tickets
│   │   ├── Social-Ticket/          # Content/marketing tickets
│   │   ├── add-ticket/             # New ticket form
│   │   ├── add-social-ticket/      # New social ticket form
│   │   ├── add-sub-ticket/         # New sub-ticket form
│   │   ├── sub_project/            # Sub-projects view
│   │   ├── pendency/               # Platform order pendency (Blinkit/Amazon)
│   │   └── project-review/         # Project review stage
│   ├── worker-task-master/         # Production management (Admin view)
│   │   ├── production-task/        # Task creation and assignment
│   │   ├── production-dashboard/   # Worker performance dashboard
│   │   ├── production-tv-view/     # TV board for production floor
│   │   ├── production-sku-summary/ # Per-SKU production summary
│   │   └── Prodcution_mfg_plan/    # Manufacturing plan
│   ├── warehouse/                  # Warehouse operations
│   │   ├── manifest/               # Outgoing shipment manifests
│   │   ├── qc-pack/                # QC & packing
│   │   ├── enquiry/                # Order status enquiry
│   │   └── pick/                   # Picking operations
│   ├── workers/                    # Worker-facing pages
│   │   └── workers_page/           # Worker task dashboard (Role 13 only)
│   ├── issues/                     # Internal issues tracker
│   │   ├── list/                   # Issue list
│   │   └── overview/               # Issue summary stats
│   ├── shop/                       # Public vendor shopping page
│   │   └── [token]/                # Shopping page (no login required)
│   └── users/                      # User management (Admin/Dev only)
│
├── components/                     # Reusable React components
│   ├── ui/                         # Base UI primitives (Button, Dialog, Table, etc.)
│   ├── auth/
│   │   ├── withAuth.tsx             # HOC — redirects unauthorized users
│   │   └── auth-provider.tsx        # Hydration-safe auth wrapper
│   ├── navigation.tsx               # Top navbar (role-aware, search, theme toggle)
│   ├── CombinedDashboardTable.tsx   # Combined dashboard data table
│   ├── InventoryDashboardTable.tsx  # Availability dashboard table
│   ├── add-pr-form.tsx              # Purchase Request creation form
│   ├── edit-pr-form.tsx             # Purchase Request edit form
│   ├── add-mr-form.tsx              # Material Requisition creation form
│   ├── edit-mr-form.tsx             # Material Requisition edit form
│   ├── add-rfq-form.tsx             # RFQ creation form
│   ├── gate-entry-list.tsx          # Gate Entry list + filter tabs
│   └── gate_process_Bifurcation.tsx # Gate Entry detail / QC processing panel
│
├── config/
│   └── permissions.ts              # SINGLE SOURCE OF TRUTH for role-based nav
│
├── stores/
│   ├── authStore.ts                # Zustand: user session, token, login/logout
│   ├── searchStore.ts              # Zustand: global search term
│   └── dropdownStore.ts            # Zustand: cached dropdown data (MR types, SKUs)
│
├── middleware/                     # API client layer
│   ├── core/                       # OpenAPI internals (request, auth headers, errors)
│   ├── models/                     # TypeScript type definitions for API responses
│   ├── services/                   # Per-module API service classes
│   │   ├── UsersService.ts
│   │   ├── TokenService.ts
│   │   ├── UserRolesService.ts
│   │   ├── issueService.ts
│   │   ├── procurement/
│   │   │   ├── MRDepartmentService.ts
│   │   │   ├── MRTypeService.ts
│   │   │   ├── MRReasonService.ts
│   │   │   ├── MRLocationService.ts
│   │   │   └── PurchaseListService.ts
│   │   ├── product-master/
│   │   │   ├── ProductsService.ts
│   │   │   ├── ProductBrandsService.ts
│   │   │   ├── ProductCategoriesService.ts
│   │   │   ├── ProductSizesService.ts
│   │   │   ├── ProductFabricsService.ts
│   │   │   ├── HsnCodesService.ts
│   │   │   └── ProcurementTypesService.ts
│   │   ├── dashboard/
│   │   │   ├── dashboardService.ts
│   │   │   └── SalesServices.ts
│   │   └── project-house/
│   │       └── pendencyServices.ts
│   └── index.ts                    # Exports all services
│
├── lib/
│   └── utils.ts                    # Shared helpers (cn(), formatCustomDate, etc.)
│
├── public/                         # Static assets
├── package.json                    # Project dependencies
├── tailwind.config.ts              # Tailwind configuration
├── tsconfig.json                   # TypeScript configuration
├── next.config.ts                  # Next.js configuration
└── Dockerfile                      # Docker image for frontend
```

---

### Backend (`/server`)

```
server/
├── core/
│   ├── __init__.py                 # App factory — Flask init, DB, Redis, CORS config
│   ├── server.py                   # Entry point — creates the app
│   ├── apis/                       # All REST API route handlers (blueprints)
│   │   ├── __init__.py             # Master blueprint registry (all routes registered here)
│   │   ├── user/
│   │   │   ├── user.py             # Auth: login, JWT, OTP, magic link, create/edit users
│   │   │   └── role.py             # Role CRUD (Admin only)
│   │   ├── procurement/
│   │   │   ├── mr.py               # Material Requisition endpoints
│   │   │   ├── pr.py               # Purchase Request endpoints
│   │   │   ├── rfq.py              # RFQ endpoints
│   │   │   ├── gate_entry_point.py # Gate Entry + QC batch endpoints
│   │   │   ├── invoice.py          # Invoice endpoints
│   │   │   ├── payments.py         # Payment endpoints
│   │   │   ├── open_purchase_order.py # ERP-imported PO endpoints
│   │   │   ├── inventory.py        # Inventory data endpoints
│   │   │   ├── overview.py         # Procurement decision dashboard
│   │   │   ├── job_work.py         # Job work orders
│   │   │   ├── mr_department.py    # MR Department CRUD
│   │   │   ├── mr_type.py          # MR Type CRUD
│   │   │   ├── mr_reason.py        # MR Reason CRUD
│   │   │   ├── mr_location.py      # MR Location CRUD
│   │   │   ├── amount_bifurcation.py
│   │   │   ├── extra_charges_bifurcation.py
│   │   │   ├── sku_bifurcation.py
│   │   │   ├── sku_pr_bifurcation.py
│   │   │   ├── sku_rfq_bifurcation.py
│   │   │   ├── sku_vendor_rfq_bifurcation.py
│   │   │   ├── po_processing_invoice.py
│   │   │   └── schemas.py          # Marshmallow serialization schemas
│   │   ├── purchase_list/          # Purchase List + Shopping API endpoints
│   │   ├── dashboard/
│   │   │   ├── combined.py         # Combined product+inventory+vendor dashboard
│   │   │   └── ...                 # Other dashboard endpoints
│   │   ├── product/                # Product catalog CRUD (SKU, brands, sizes, HSN, etc.)
│   │   ├── project/                # Project management, tickets, pendency, sales data
│   │   ├── Worker/                 # Production tasks, manufacturing plans
│   │   ├── warehouse/              # Warehouse operations (packing, manifests)
│   │   └── issue/                  # Issues tracker endpoints
│   │
│   ├── models/                     # SQLAlchemy ORM models (database tables)
│   │   ├── user/
│   │   │   ├── user.py             # User model (employees + vendors unified)
│   │   │   └── role.py             # Role model (integer ID → role name)
│   │   ├── procurement/
│   │   │   ├── pr.py               # Purchase Request
│   │   │   ├── mr.py               # Material Requisition
│   │   │   ├── rfq.py              # Request for Quotation
│   │   │   ├── gate_entry_point.py # Gate Entry
│   │   │   ├── QC_Batch.py         # QC Batch + QC Batch Items
│   │   │   ├── invoice.py          # Invoice
│   │   │   ├── payment.py          # Payments
│   │   │   ├── open_purchase_order.py # Open PO (ERP import)
│   │   │   ├── sku_pr_bifurcation.py  # SKU ↔ PR links
│   │   │   └── ...                 # Other bifurcation models
│   │   ├── purchase_list/
│   │   │   └── purchase_list.py    # PurchaseList, Items, Tokens, Transactions
│   │   ├── product/
│   │   │   ├── product.py          # Product (SKU catalog)
│   │   │   ├── daily_metrics.py    # ProductDailyMetrics (DRR data)
│   │   │   └── tag.py              # Product tags / collections
│   │   ├── Project/                # Ticket, SubProject, SocialTicket models
│   │   ├── Worker/                 # ProductionTask, TaskSession, ManufacturingPlan
│   │   ├── warehouse/              # Warehouse operation models
│   │   ├── issue/
│   │   │   └── issue.py            # Issue model (status, priority, reporter, owner)
│   │   └── sales/
│   │       └── sales_data.py       # TopSalesData (from platform file imports)
│   │
│   └── libs/                       # Shared utility helpers
│       ├── jwt.py                  # check_jwt decorator + JWT create/validate
│       ├── user_helper.py          # role_required decorator
│       ├── response.py             # APIResponse standard JSON wrapper
│       ├── helpers.py              # get_ist_now(), date utilities
│       └── error.py               # HDCoError — standard error + DB rollback handler
│
├── migrations/                     # Alembic migration files (Flask-Migrate)
├── uploads/                        # Invoice images and uploaded documents
├── requirements.txt                # Python dependencies
├── gunicorn_config.py              # Production server config
├── start.sh                        # Production start script (used by Render)
└── Dockerfile                      # Docker image for backend
```

---

## 16. UI Screenshots

> _Screenshots taken from the live local development environment (April 2026)._

### Home Page — Module Navigation

The home page shows role-based module cards. Each card links to a different section of the app. The **Sync Live Stock** button on the top-right triggers a Vinculum stock sync. Only roles that can see data see the sync button (vendors do not).

![Home Page — Module Cards](docs/screenshots/01_home_page.png)

---

### Procurement — Purchase Requests (PRs)

Shows all PRs in three tabs: New, Approved, and Closed. Each row shows the PR ID, owner, location, date, and pipeline status (PR Reviewed, PR Approved, RFQ Raised, PO Raised, PO Released). Priority badges like **URGENT** are prominently displayed.

![Procurement — PRs Page](docs/screenshots/02_procurement_prs.png)

---

### Procurement — Material Requisitions (PO-REQs)

Shows all MRs with vendor name, total amount, PO number, and purchase state. Split into tabs for MRs where the vendor has and has not been informed.

![Procurement — PO-REQs Page](docs/screenshots/03_procurement_mrs.png)

---

### Procurement — Inward Processing (Gate Entry)

Tracks all inbound parcels through a full QC/GRN pipeline. Tab-grouped by stage: Parcel Identification Pending, GRN Pending, QC Pending, Invoice Pending, Purchase Booking Pending, and Closed. Each row shows full stage status (Invoice Status, GRN Status, QC Status, PB Status, QC Results P/F).

![Procurement — Gate Entry / Process Page](docs/screenshots/04_procurement_process.png)

---

### Procurement — Purchase Lists

Shows all purchase lists with status badges (Pending, Approved, Shopping, Completed). Lists are organized in tabs (Active, Completed). Each list can be opened to see its items and vendor transactions.

![Procurement — Purchase Lists](docs/screenshots/05_purchase_list.png)

---

### Dashboard — Combined Operations Overview

The most detailed dashboard view. Combines live inventory stock, average DRR (Daily Run Rate over last 30 days), highest DRR, max stock, number of preferred vendors, and X-Factor (ASP ÷ COP profitability ratio) for every product. Supports extensive filtering and column-level filters.

![Dashboard — Combined View](docs/screenshots/06_combined_dashboard.png)

---

### Dashboard — Overview Page

The entry point to all dashboards. Shows four summary cards for Product Availability, Convertability, Profitability, and Reliability — each linking to its dedicated analytics view.

![Dashboard — Overview](docs/screenshots/07_dashboard_overview.png)

---

### Product Master — Products

The full SKU catalog. Shows each product's SKU code, name, brand, category, available stock, MRP, and ASP. Supports grid and list views. Bulk actions: Export to Excel, Bulk Upload, Bulk Print Labels, and Create Product.

![Product Master — Products Page](docs/screenshots/08_products.png)

---

### Production Management — Production Tasks

Task assignment view for production managers. Shows worker allocations, task targets, completion status, and session-based time tracking.

![Production — Production Tasks](docs/screenshots/09_production_tasks.png)

---

### Internal Issues Tracker — Issues List

All reported system and operational issues with type, reference, status (Open / In Progress / Resolved / Closed), priority (Low / Medium / High / Urgent), owner assignment, and report count.

![Issues — Issues List](docs/screenshots/10_issues_list.png)

---

### Project Management — Tickets

Production and packaging workflow tickets. Each ticket tracks a task from creation through assignment and review.

![Project Management — Tickets](docs/screenshots/11_project_tickets.png)

---

_End of Documentation — HairDrama Internal v1.0_
