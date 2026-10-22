# Project Management & Pendency Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Project Management & Pendency Module (called **Project House** in the application) serves two related purposes:

1. **Internal task and ticket management** — tracking production, packaging, content, and marketing tasks through a ticket-based workflow.
2. **E-commerce order reconciliation (Pendency)** — importing order files from external platforms (Blinkit, Amazon, Myntra, Hamleys, PMN, Exports) and comparing them against live inventory to identify what can be fulfilled and what is pending.

**URL prefix:** `/project-house`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

---

## 2. Sub-pages at a Glance

| Sub-page | URL | Purpose |
|---|---|---|
| Overview | `/project-house/overview` | High-level project status summary |
| Tickets | `/project-house/Tickets` | Production and packaging task tickets |
| Sub-Projects | `/project-house/sub_project` | Sub-tasks under main tickets |
| Social Tickets | `/project-house/Social-Ticket` | Content and marketing tickets |
| Pendency | `/project-house/pendency` | Platform order vs. inventory reconciliation |
| Project Review | `/project-house/project-review` | Review stage for completed/ongoing projects |

---

## 3. Project Overview Page

**URL:** `/project-house/overview`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

A high-level summary view showing the health of ongoing projects — total tickets, tickets by status, overdue items, and assigned workload per team member.

---

## 4. Tickets

**URL:** `/project-house/Tickets`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

### What It Is

Tickets are the primary task unit in the project management system. Each ticket represents a discrete work item — a production run, a packaging batch, a content deliverable, or any operational task that needs to be tracked from creation to completion.

### What the Page Shows

- Searchable, filterable list of all tickets
- Per-ticket: title, description, assignee, due date, status, and creation date
- Ticket history — a timeline of all status changes and remarks

### Ticket Fields

| Field | Description |
|---|---|
| Title | Short descriptive name for the ticket |
| Description | Detailed description of the task |
| Assignee | Internal user responsible for completing it |
| Due Date | Target completion date |
| Status | Current state (e.g., Open, In Progress, Done, Closed) |
| Priority | Low / Medium / High |
| Linked Sub-projects | Any sub-tasks beneath this ticket |

### Actions Available

| Action | Description |
|---|---|
| Create Ticket | Raise a new ticket via `/project-house/add-ticket` |
| Edit Ticket | Update any field on an existing ticket |
| Update Status | Move ticket through its lifecycle |
| Add Remark | Post a note or update to the ticket history |
| View History | See full timeline of changes |

### Data Sources

- `GET/POST/PATCH /project/ticket/`

---

## 5. Sub-Projects

**URL:** `/project-house/sub_project`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

Sub-projects are sub-tasks beneath a main ticket. They allow a single ticket to be broken down into multiple distinct work items that can be tracked independently.

- Create sub-project: `POST /project/subproject/`
- Link to parent ticket via `ticket_id` FK

---

## 6. Social Tickets (Content Tickets)

**URL:** `/project-house/Social-Ticket`
**Access:** Roles 1, 2, 3, 5, 7, 9

Social Tickets track content creation and marketing deliverables — product photography, social media posts, campaign assets, influencer content, and similar tasks.

### What the Page Shows

- List of all content/marketing tickets with platform, content type, status, and assignee
- Content brief and reference materials per ticket

### Actions Available

- Create social ticket: via `/project-house/add-social-ticket`
- Edit, update status, add remarks

### Data Sources

- `GET/POST/PATCH /project/socialTicket/`

---

## 7. Pendency (Platform Order Reconciliation)

**URL:** `/project-house/pendency`
**Access:** Roles 1, 2, 3, 5, 7, 9, 10

### What It Is

The Pendency feature is the integration layer between external e-commerce platforms and Hair Drama's internal inventory. Sales operations teams upload order files exported from platform portals (Blinkit, Amazon, Hamleys, etc.). The system parses these files, maps external platform SKUs to internal HairDrama SKUs, and compares ordered quantities against available stock to generate a **pendency report** — items ordered that cannot yet be fulfilled.

### Supported Platforms

| Platform | Upload Type | Backend Route |
|---|---|---|
| Blinkit | CSV/Excel | `/project/blinkit/` |
| Amazon | Excel | `/project/amazon/` |
| Myntra | Excel (SJIT format) | `/project/myntra-sjit/` |
| Swiggy | Excel | `/project/swiggy/` |
| PMN | Excel | `/project/pmn/` |
| Hamleys | Excel | `/project/hamleys/` |
| Exports | Excel | `/project/exportOrder/` |

### What the Page Shows

After upload and processing, the pendency table shows:

| Column | Description |
|---|---|
| Platform | Source channel |
| SKU / Name | Internal product |
| Ordered Qty | How many units the platform ordered |
| Available Stock | Current inventory |
| Pendency Qty | `Ordered - Available` — units that cannot be fulfilled |
| Status | Fulfilled / Pending / Partially Fulfilled |

### How File Processing Works

```
Sales Ops uploads platform Excel/CSV file
              │
              ▼
Backend receives file via multipart form upload
              │
              ▼
Pandas loads file into DataFrame
              │
              ▼
Row normalization: validate format, drop empty rows,
normalize GSTIN, map platform SKU → internal SKU
              │
              ▼
For each line item:
  → Query internal SKU from Product Master
  → Query current inventory level
  → Compute pendency (ordered - available)
  → INSERT into platform-specific DB table
              │
              ▼
Return processed summary to frontend
              │
              ▼
Frontend renders pendency table
```

Heavy files (10MB+ Excel sheets with 10,000+ rows) are processed using background threads to prevent API timeout. For dispatch-related flows (e.g., Blinkit), approval emails are sent asynchronously via SMTP.

### Additional Actions

| Action | Description |
|---|---|
| Sync Vinculum Live Stock | Pull current stock from Vinculum ERP to get accurate available inventory before running pendency |
| Upload Blinkit file | Parse and process Blinkit order export |
| Upload Amazon file | Parse and process Amazon order export |
| Upload other platform files | Same pattern for each platform |

### NPD Tickets

Non-standard product orders can generate **NPD (New Product Development) tickets** via `POST /project/npd-ticket/`, which are tracked separately from regular production tickets.

### Data Sources

- Pendency data: `GET /project/orders/`
- Sync stock: `POST /project/orders/sync-vinculum-stock`
- Platform uploads: `POST /project/{platform}/`
- Vinculum hierarchy mapping: `GET /project/orders/vinculum-hierarchy`

---

## 8. Project Review

**URL:** `/project-house/project-review`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

A review stage for projects that are either completed or require a formal sign-off. Managers can mark projects as reviewed, add notes, and close them out.

---

## 9. Key Database Tables

| Table | Purpose |
|---|---|
| `tickets` | Main project/task tickets |
| `sub_projects` | Sub-tasks beneath a main ticket |
| `social_tickets` | Content and marketing tickets |
| `BlinkitFile` / `BlinkitFileItem` | Blinkit order file records (one file → many items) |
| `ExportOrder` | Export platform order records |
| `TopSalesData` | Aggregated sales data from platform imports (feeds Sales Dashboard) |

---

## 10. Workflow Diagram

```mermaid
graph TD
    A[Sales Ops] -->|Uploads Platform Excel| B[Flask API parses file]
    B --> C[Pandas normalizes rows]
    C --> D[Map Platform SKU → Internal SKU]
    D --> E[Query Live Inventory]
    E --> F{Ordered > Available?}
    F -->|Yes| G[Create Pendency Record]
    F -->|No| H[Mark as Fulfillable]
    G --> I[Surface in Pendency Table]
    I --> J{Action Required?}
    J -->|Production needed| K[Create Production Ticket]
    J -->|Procurement needed| L[Create PR in Procurement]
```

---

## 11. Sequence Diagram — Platform File Upload

```mermaid
sequenceDiagram
    actor SalesOps
    participant UI as Next.js
    participant API as Flask API
    participant Pandas as Pandas Engine
    participant DB as PostgreSQL

    SalesOps->>UI: Drops Amazon_Orders.xlsx on upload area
    UI->>API: POST /project/amazon/ (multipart FormData)
    API->>Pandas: Load Excel into DataFrame
    Pandas->>Pandas: Filter valid rows, normalize SKU codes
    Pandas-->>API: Return normalized items dict
    loop For each line item
        API->>DB: Query internal SKU match
        API->>DB: Query current inventory level
        API->>DB: INSERT into orders/pendency table
    end
    API-->>UI: 200 OK (processed summary)
    UI-->>SalesOps: Pendency table rendered
```

---

## 12. API Reference — Project House

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/project/ticket/` | 1,2,3,4,5,7,9,10 | All tickets |
| `POST` | `/project/ticket/` | 1,2,3,4,5,7,9,10 | Create ticket |
| `PATCH` | `/project/ticket/` | 1,2,3,4,5,7,9,10 | Edit ticket |
| `GET` | `/project/subproject/` | 1,2,3,4,5,7,9,10 | All sub-projects |
| `POST` | `/project/subproject/` | 1,2,3,4,5,7,9,10 | Create sub-project |
| `GET` | `/project/socialTicket/` | 1,2,3,5,7,9 | All social/content tickets |
| `POST` | `/project/socialTicket/` | 1,2,3,5,7,9 | Create social ticket |
| `GET` | `/project/orders/` | 1,2,3,5,7,9,10 | Pendency order data |
| `POST` | `/project/blinkit/` | 1,2,3,7 | Upload and process Blinkit file |
| `POST` | `/project/amazon/` | 1,2,3,7 | Upload and process Amazon file |
| `POST` | `/project/myntra-sjit/` | 1,2,3,7 | Upload and process Myntra SJIT file |
| `POST` | `/project/swiggy/` | 1,2,3,7 | Upload and process Swiggy file |
| `POST` | `/project/pmn/` | 1,2,3,7 | Upload and process PMN file |
| `POST` | `/project/hamleys/` | 1,2,3,7 | Upload and process Hamleys file |
| `POST` | `/project/exportOrder/` | 1,2,3,7 | Upload and process export orders |
| `POST` | `/project/npd-ticket/` | 1,2,7 | Create NPD ticket |
| `GET` | `/project/orders/last-stock-upload-time` | All authenticated | Last Vinculum sync timestamp |
| `POST` | `/project/orders/sync-vinculum-stock` | 1,7 | Trigger live stock sync from Vinculum |
