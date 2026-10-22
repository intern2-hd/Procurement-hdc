# HairDrama Internal — System Overview & Architecture

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. What Is HairDrama Internal?

HairDrama Internal (also referred to as **Procure**) is a full-stack, bespoke Enterprise Resource Planning (ERP) application built exclusively for Hair Drama Company. It centralizes and digitizes operations across every major department — Procurement, Production, Warehouse, Sales, Finance, and Marketing — replacing previously manual, fragmented workflows with a single, role-controlled platform.

The system is accessible to internal staff through a browser-based interface and to external vendors through a restricted portal, ensuring each party only sees and acts on what is relevant to their role.

---

## 2. Problem Statement

Before this platform, critical business operations at Hair Drama were either paper-based or spread across disconnected tools:

- Purchase requests were raised informally with no tracking or audit trail.
- Vendor quotations were managed over WhatsApp and email with no structured comparison.
- Gate entries, QC results, and GRN numbers were recorded in spreadsheets with no link to the underlying purchase order.
- Production targets for workers had no digital tracking, making SLA monitoring impossible.
- Inventory figures were manually maintained and frequently out of sync with actual stock.
- Sales data from platforms like Blinkit, Amazon, and Hamleys had no single place for reconciliation against internal inventory.

HairDrama Internal solves all of these by providing a single, unified system where every action is tracked, every record is linked, and every role has precisely the access it needs.

---

## 3. Core Capabilities at a Glance

| Capability | Description |
|---|---|
| **Procurement Pipeline** | Full PR → RFQ → MR → PO → Gate Entry → QC → Invoice → Payment lifecycle |
| **Purchase List & Shopping** | Field-buying workflow with shareable token links for vendors |
| **Dashboards & Analytics** | Inventory, Sales, Profitability, Reliability, and Combined product dashboards |
| **Product Master (PIM)** | Manage SKUs, BOMs, brands, categories, HSN codes, and vendor preferences |
| **Project Management** | Ticket-based task tracking for production and packaging workflows |
| **Production Management** | Worker task assignment, daily targets, TV board view, and manufacturing plans |
| **Warehouse Operations** | QC packing, manifest tracking, cycle counts, and order enquiry |
| **Issues Tracker** | Internal bug and issue reporting with priority, SLA, and owner tracking |
| **Vendor Portal** | Restricted login for vendors to view RFQs and submit shopping data |
| **Microsoft Entra SSO** | Single sign-on for internal users via Microsoft Entra (Azure AD) |
| **Access Request Management** | Controlled onboarding flow for new users authenticating via Entra |

---

## 4. System Architecture

The application is built on a **monolithic client-server architecture** with a strict separation between frontend and backend. Both layers are independently deployed and communicate exclusively over HTTPS REST APIs secured with JWT tokens.

```
┌──────────────────────────────────────────────────────────────────────┐
│                          CLIENT (Browser)                            │
│                                                                      │
│   Next.js 15 — App Router (TypeScript)                              │
│   ┌───────────┐  ┌────────────────┐  ┌──────────────────────┐       │
│   │   Pages   │  │  Components    │  │   Zustand Stores     │       │
│   │(App Router│  │(Radix UI +     │  │(authStore,           │       │
│   │  Routes)  │  │ TailwindCSS)   │  │ searchStore,         │       │
│   └───────────┘  └────────────────┘  │ dropdownStore)       │       │
│                                      └──────────────────────┘       │
│   ┌──────────────────────────────────────────────────────────┐       │
│   │            API Service Layer (middleware/services/)       │       │
│   │   TypeScript classes wrapping Axios — one per module     │       │
│   └─────────────────────────┬────────────────────────────────┘       │
└─────────────────────────────│────────────────────────────────────────┘
                              │  HTTPS REST API (JWT in Authorization header)
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│                         SERVER (Render)                              │
│                                                                      │
│   Python Flask — Blueprint-based REST API                           │
│   ┌────────────┐  ┌──────────────┐  ┌───────────────────────┐       │
│   │  Blueprints│  │  SQLAlchemy  │  │  Marshmallow Schemas   │       │
│   │  (Routes)  │  │  ORM Models  │  │  (Serialization)       │       │
│   └────────────┘  └──────────────┘  └───────────────────────┘       │
│                                                                      │
│   ┌─────────────────────┐   ┌──────────────────────────────┐        │
│   │   Redis Cache       │   │  Background Threads           │        │
│   │  (OTP, magic links, │   │  (Email dispatch, PDF gen)    │        │
│   │   API caching)      │   └──────────────────────────────┘        │
│   └─────────────────────┘                                            │
└──────────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   DATABASE (Supabase — PostgreSQL)                   │
│                                                                      │
│   Tables: users, pr, mr, rfq, gate_entries, purchase_lists,         │
│   products, issues, production_tasks, payments, invoices,            │
│   access_requests, tickets, manufacturing_plan, ...                  │
└──────────────────────────────────────────────────────────────────────┘
```

### How a Typical Request Works

1. A user performs an action on the frontend (e.g., submitting a Purchase Request).
2. The Next.js page calls a **TypeScript API service** in `middleware/services/`.
3. That service sends an **HTTPS request** to the Flask backend on Render, with the user's **JWT token** in the `Authorization` header.
4. The Flask route runs two decorator checks: `@check_jwt` (validates the token) and `@role_required([...])` (validates the user's role).
5. If authorized, a **SQLAlchemy query** executes against **Supabase PostgreSQL**.
6. The result is serialized by **Marshmallow** and returned as a standardized JSON response.
7. The frontend receives the JSON, updates its React Query cache, and re-renders the relevant components.

---

## 5. Technology Stack

### Frontend (`/client`)

| Tool | Version | Purpose |
|---|---|---|
| Next.js | 15.2.x | App framework with App Router |
| React | 18.3.1 | UI rendering |
| TypeScript | 5.x | Type safety across all components and API models |
| Tailwind CSS | 3.4.17 | Utility-first styling |
| Radix UI | Latest | Accessible, unstyled UI primitives (dialogs, popovers, tables) |
| shadcn/ui | Latest | Component system built on Radix + Tailwind |
| Zustand | 5.0.3 | Lightweight global state (auth, search, dropdowns) |
| TanStack React Query | 5.x | Server state management and data fetching |
| TanStack React Table | 8.x | Advanced, sortable data tables |
| TanStack React Virtual | 3.x | Virtualized rendering for long lists |
| React Hook Form | 7.x | Performant form state management |
| Zod | 3.x | Schema-based form and payload validation |
| Recharts | 2.15.0 | Charts and graphs on dashboard pages |
| Framer Motion | 12.x | Animations and layout transitions |
| Sonner | 1.7.1 | Toast notifications |
| Lucide React | 0.454.0 | Icon library |
| date-fns | 2.30.0 | Date formatting utilities |
| jwt-decode | 4.0.0 | Client-side JWT payload decoding |
| xlsx | 0.18.5 | Export data to Excel |
| PapaParse | 5.x | CSV file parsing |
| browser-image-compression | Latest | Client-side image compression before upload |
| socket.io-client | 4.8.1 | WebSocket client (infrastructure ready, events pending activation) |

### Backend (`/server`)

| Tool | Version | Purpose |
|---|---|---|
| Python | 3.10+ | Language |
| Flask | 3.1.0 | HTTP framework |
| Flask-SQLAlchemy | 3.1.1 | ORM |
| SQLAlchemy | 2.0.40 | Database queries and relationship management |
| Alembic / Flask-Migrate | 4.1.0 | Database schema migrations |
| Flask-Marshmallow | 1.3.0 | JSON serialization and deserialization |
| Flask-Bcrypt | 1.0.1 | Password hashing |
| PyJWT | 2.10.1 | JWT generation and validation |
| Flask-Caching | 2.3.1 | Redis-based API response caching |
| Redis | 6.2.0 | Cache, OTP storage, and magic link tokens |
| psycopg2-binary | 2.9.10 | PostgreSQL driver |
| Gunicorn | 23.0.0 | Production WSGI server |
| Flask-CORS | 5.0.1 | Cross-origin request support |
| ReportLab | 4.4.0 | PDF generation for barcode label printing |
| OpenPyXL / Pandas | Latest | Excel file processing for platform order imports |
| pytesseract / pdfplumber / pypdfium2 | Latest | PO document validation engine — extracts PO number and vendor name from uploaded PDFs (digital text first, Tesseract OCR fallback for scanned documents) with a 5-outcome gating system including hard-block, confirmation prompt, and Admin/Dev force-submit override |
| Flask-SocketIO | 5.5.1 | WebSocket server (infrastructure ready, pending activation) |
| rq | 1.15.1 | Redis Queue for background task workers (infrastructure ready) |

### Infrastructure

| Service | Provider | Purpose |
|---|---|---|
| Frontend | Vercel | Hosts and deploys the Next.js application |
| Backend API | Render | Hosts the Flask application (Python) |
| Database | Supabase | PostgreSQL database with connection pooling |
| Cache | Redis | OTP storage, magic links, and API response caching |
| File Storage | Azure Blob Storage | Invoice images, documents, product images |
| PO Documents | OneDrive (Microsoft Graph) | Purchase Order PDFs uploaded to a shared drive folder |

---

## 6. Deployment Overview

### Frontend on Vercel

- **Build command:** `npm run build`
- **Production URL:** `https://procure.hairdrama.in`
- **Environment variable:** `NEXT_PUBLIC_API_BASE_URL=https://hairdrama-internal.onrender.com`
- Vercel automatically deploys on push to the main branch.

### Backend on Render

- **Start command:** `gunicorn` (via `start.sh` and `gunicorn_config.py`)
- **API Base URL:** `https://hairdrama-internal.onrender.com`
- Connects to Supabase PostgreSQL using `PG_*` environment variables.

### Database on Supabase

- **Engine:** PostgreSQL
- **Host:** `aws-0-ap-southeast-1.pooler.supabase.com` (connection pooler)
- **Port:** `6543`
- Schema migrations managed with Flask-Migrate (Alembic).

### Docker (Local / Alternative Deployment)

A `docker-compose.yml` at the project root spins up both services locally:

```
docker-compose up --build
# Backend:  http://localhost:8000
# Frontend: http://localhost:3000
```

---

## 7. Module Overview Map

The following table summarizes every module in the system, its primary purpose, and which section of this documentation covers it in detail.

| Module | Primary Purpose | Documentation |
|---|---|---|
| Authentication & Access Control | Login, JWT, SSO, access requests, role management | `02-Authentication-and-Access-Control.md` |
| Procurement | Full purchase lifecycle from PR to payment | `03-Procurement-Module.md` |
| Purchase List & Shopping | Field-buying workflow with vendor token links | `04-Purchase-List-and-Shopping.md` |
| Dashboard & Analytics | Inventory, sales, profitability, reliability metrics | `05-Dashboard-and-Analytics.md` |
| Product Master (PIM) | SKU catalog, BOMs, categories, brands, HSN | `06-Product-Master.md` |
| Project Management & Pendency | Tickets, platform order reconciliation | `07-Project-Management-and-Pendency.md` |
| Production Management & Workers | Factory tasks, manufacturing plans, worker dashboard | `08-Production-and-Workers.md` |
| Warehouse | QC packing, manifests, cycle counts, enquiry | `09-Warehouse.md` |
| Issues Tracker | Internal issue reporting and resolution tracking | `10-Issues-Tracker.md` |
| API Reference | All endpoints, methods, auth requirements | `11-API-Reference.md` |
| Database Schema | All tables, columns, and relationships | `12-Database-Schema.md` |
| Frontend Architecture | Directory structure, state management, navigation | `13-Frontend-Architecture.md` |
| Deployment & Setup | Infrastructure, environment variables, local setup | `14-Deployment-and-Setup.md` |
