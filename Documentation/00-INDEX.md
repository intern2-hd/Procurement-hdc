# HairDrama Internal — Official Product Documentation

> **Version:** 2.0 | **Last Updated:** 2026-11-05
> **System:** HairDrama Internal (Procure)
> **Status:** Active — Production

---

## About This Documentation

This folder contains the complete, official technical and functional documentation for the **HairDrama Internal** platform. It covers every module, every feature, every API endpoint, and every deployment detail of the system — written for officials, developers, and operations teams alike.

Business-module documentation is source-based. Deployment sections were updated from workflow source and owner-confirmed Azure resource names on 2026-11-05; live configuration and release outcomes require portal verification.

---

## Documentation Structure

| File | Contents |
|---|---|
| **`01-Overview-and-Architecture.md`** | What the system is, what problem it solves, full architecture diagram, technology stack, infrastructure, and module map |
| **`02-Authentication-and-Access-Control.md`** | All four login flows (password, magic link, vendor OTP, Microsoft Entra SSO), access request management, roles and permissions, JWT lifecycle, user management |
| **`03-Procurement-Module.md`** | The full procurement lifecycle — Purchase Requests, RFQs, Material Requisitions, Open Purchase Orders, Gate Entry & QC, Invoice management, Payments |
| **`04-Purchase-List-and-Shopping.md`** | Field-buying workflow — creating lists, approvals, shareable token links, the public shop page, transaction review, and PR raising |
| **`05-Dashboard-and-Analytics.md`** | All analytics dashboards — Inventory/Availability, Combined, Sales, Profitability, Reliability, and Procurement pipeline health |
| **`06-Product-Master.md`** | SKU catalog management, BOM (Bill of Materials), barcode label printing, product images, categories, brands, HSN codes, Vinculum stock sync |
| **`07-Project-Management-and-Pendency.md`** | Internal ticket tracking, social/content tickets, sub-projects, and the platform order reconciliation (Pendency) feature for Blinkit, Amazon, Myntra, Hamleys, and more |
| **`08-Production-and-Workers.md`** | Factory floor management — production tasks, worker dashboard, task session time tracking, SLA monitoring, TV board display, and manufacturing plans |
| **`09-Warehouse.md`** | QC packing, platform-specific shipping label printing, outgoing manifests, order enquiry, picking, and cycle counts |
| **`10-Issues-Tracker.md`** | Internal issue reporting and resolution — statuses, priorities, owner assignment, reference linking, and integration with the Warehouse gap ticket flow |
| **`11-API-Reference-and-Database-Schema.md`** | Complete API endpoint reference for all modules with auth requirements and role access, plus full database schema for all tables with column descriptions and relationships |
| **`12-Frontend-Architecture.md`** | Full frontend directory structure, state management layers (React Query, Zustand, local state), role-based access control, navigation system, key component patterns, and the API service layer |
| **`13-Deployment-and-Setup.md`** | Azure runtime configuration, local development setup, migration boundaries, backend structure and security notes |
| **`14-CI-CD-Deployment-Guide.md`** | Branch/environment map, OIDC, environment secrets, GHCR, runtime aliases, upgrades, rollback and troubleshooting |
| **`15-Expiry-and-Secret-Rotation.md`** | Credential/domain/certificate expiry register, ownership, monitoring proposals, renewal and rotation procedures |

---

## System at a Glance

**HairDrama Internal** is a full-stack ERP platform that centralizes operations across procurement, production, warehouse, and sales for Hair Drama Company.

### Core Capabilities

| Capability | Description |
|---|---|
| Procurement Pipeline | PR → RFQ → MR → PO → Gate Entry → QC → Invoice → Payment |
| Purchase List & Shopping | Field-buying with shareable vendor token links |
| Dashboards & Analytics | Inventory, Sales, Profitability, Reliability, Combined |
| Product Master (PIM) | SKU catalog, BOMs, labels, vendor preferences |
| Project Management | Ticket-based task tracking for production and content |
| E-commerce Pendency | Platform order reconciliation (Blinkit, Amazon, Myntra, etc.) |
| Production Management | Worker task assignment, SLA tracking, TV board display |
| Warehouse Operations | QC packing, manifests, cycle counts, order enquiry |
| Issues Tracker | Internal reporting with priority, owner, and SLA tracking |
| Vendor Portal | OTP-based vendor login for shopping and RFQ responses |
| Microsoft Entra SSO | Single sign-on for internal staff via Microsoft organization accounts |
| Access Request Management | Controlled onboarding for new Entra-authenticated users |

### Technology Stack (Summary)

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, React 18, TypeScript, Tailwind CSS, Radix UI, Zustand, TanStack Query |
| Backend | Python Flask, SQLAlchemy, Marshmallow, PyJWT, Flask-Bcrypt, Redis |
| Database | Azure PostgreSQL Flexible Server |
| File Storage | Azure Blob Storage |
| Document Storage | Azure Blob-backed helpers; verify any remaining integration-specific paths |
| Frontend Hosting | Azure Container Apps |
| Backend Hosting | Azure Container Apps |

### Role Summary

| Role | Access |
|---|---|
| Admin (1) / Dev (7) | Full access to all modules |
| Production (2) | Procurement, Production, Dashboards |
| Sales (3) | Dashboards, Project, Warehouse |
| Warehouse (4) | Gate Entry, QC, Packing, Manifests |
| Marketing (5) | Procurement PRs, Projects, Warehouse |
| Vendor (6) | Shopping portal and RFQ responses only |
| Merchandise (9) | Procurement, Projects, Warehouse |
| Finance (10) | Dashboards, Payments, Purchase Lists |
| Security (12) | Gate Entry area |
| Worker (13) | Personal production task dashboard only |

---

## Key URLs

| Environment | Frontend | Backend API |
|---|---|---|
| Production | Current `prod` frontend/login URL | Current `prod` API URL |
| UAT | Current `uat` frontend/login URL | Current `uat` API URL |
| Local | `http://localhost:3000` | `http://localhost:8000` |

**API liveness check:** `GET /healthz` → `{"status":"healthy"}`

---

*HairDrama Internal — Confidential. All rights reserved. Hair Drama Company.*
