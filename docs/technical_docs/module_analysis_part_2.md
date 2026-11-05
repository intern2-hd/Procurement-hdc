# Complete Module Analysis Report (Part 2/3)

> Historical source-analysis report. For current Azure deployments use
> [CI/CD](../../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../../Documentation/15-Expiry-and-Secret-Rotation.md), updated
> 2026-11-05. Hosting instructions/recommendations below are not the current runbook.

This section continues the deep-dive analysis of functional modules.

---

## 4. Project House / Pendency Module

**Purpose:** This module acts as the integration and reconciliation layer between external e-commerce platforms (Amazon, Myntra, Swiggy, Blinkit, etc.) and internal inventory. It processes massive vendor order files, maps their SKUs to internal SKUs, checks stock availability (Pendency), and generates fulfillment tickets.

- **Frontend pages:**
  - `/project-house`
  - Interfaces heavily rely on upload dialogs (`pendency-upload.tsx`, `bulk-upload.tsx`).
- **Backend routes/APIs:**
  - `/project/ticket`, `/project/subproject`, `/project/orders` (Pendency)
  - `/project/amazon`, `/project/blinkit`, `/project/myntra-sjit`, `/project/swiggy`, `/project/pmn`, `/project/hamleys`
  - `/project/socialTicket`, `/project/exportOrder`, `/project/npd-ticket`
- **Database tables/models:**
  - `Project`, `SubProject`, `Ticket`, `TicketNotification`
  - `BlinkitFile`, `BlinkitFileItem` (and equivalents for other platforms)
  - `ExportOrder`
- **Services used:** `pendencyServices.ts`
- **Components used:**
  - `pendency-table.tsx`, `TicketDetailsTable.tsx`
  - `vinculum-hierarchy-dialog.tsx`
- **Hooks used:** `useDropzone` (for file uploads), `useMutation` (for triggering parsing).
- **State management used:** React Query.
- **Dependencies used:** `pandas`, `openpyxl`, `numpy` (Backend heavy lifting for Excel parsing); `react-dropzone` (Frontend file handling).
- **External integrations:** Parses exported files directly from Amazon/Myntra/Blinkit portals. Integrates logic to format labels explicitly for Vinculum or E-Way bills.
- **Authentication/Authorization involved:** `@check_jwt` limited to sales operations and fulfillment managers.
- **Background jobs:** File parsing uses asynchronous threads/RQ (e.g., `send_approval_mail_async`, `send_ewaybill_dispatch_approval_mail` in `Blinkit_file_processing.py`) to prevent server timeouts on 10MB+ Excel sheets.
- **Socket events:** None.
- **Relationships with other modules:**
  - Queries **Warehouse/Inventory** to calculate "Pendency" (Items ordered vs Items actually in stock).
  - Triggers **Warehouse** picking logic by generating Tickets.
- **Entry point in the application:** `/project-house` -> Upload Excel File.
- **Module Classification:** Core Business Integration Module

### Workflow Diagram

```mermaid
graph TD
    A[Sales Ops] -->|Uploads Excel| B(Blinkit/Amazon API Route)
    B --> C[Pandas parses rows]
    C --> D[Normalize GSTIN & Validate Format]
    C --> E[Map Vendor SKU to Internal SKU]
    E --> F{Check Internal Inventory}
    F -->|Stock Available| G[Generate Fulfillment Ticket]
    F -->|Stock Missing| H[Generate Pendency Record]
    H --> I[Trigger Production/Procurement Alert]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor SalesOps
    participant UI as Next.js
    participant API as Flask API
    participant Pandas as Pandas Engine
    participant DB as PostgreSQL

    SalesOps->>UI: Drops Myntra_Orders.xlsx
    UI->>API: POST /project/myntra-sjit (Multipart FormData)
    API->>Pandas: Load Excel into DataFrame
    Pandas->>Pandas: Filter valid rows, drop NA
    Pandas-->>API: Return Dict of Items
    loop Over Items
        API->>DB: Query Internal SKU match
        API->>DB: Query Current Inventory
        API->>DB: INSERT into Ticket/Pendency Table
    end
    API-->>UI: 200 OK (Processed Summary)
    UI-->>SalesOps: Show Pendency Table
```

---

## 5. Worker / Production Module

**Purpose:** Manages the factory floor. It tracks manufacturing plans, job works given to external vendors, assigns specific tasks to factory workers, and monitors Service Level Agreements (SLAs) for task completion.

- **Frontend pages:**
  - `/worker-task-master`, `/workers`
- **Backend routes/APIs:**
  - `/worker/productionTask`
  - `/worker/production-sla`
  - `/worker/manufacturing-plan`
  - `/procurement/job-work` (Closely tied to external production)
- **Database tables/models:**
  - `Worker`, `ProductionTask`, `ManufacturingPlan`, `ProductionSLA`
  - `JobWork`
- **Services used:** `WorkerService.ts`
- **Components used:**
  - `job_work_bom.tsx` (For defining external assembly)
  - `TargetInventoryTable.tsx`
- **Hooks used:** `useQuery` to fetch assigned tasks.
- **State management used:** React Query.
- **Dependencies used:** `SQLAlchemy` for complex relationships between Plans, Tasks, and Workers.
- **External integrations:** None.
- **Authentication/Authorization involved:** `@check_jwt` with roles mapping to Floor Managers and individual Workers.
- **Background jobs:** SLA monitoring scripts (likely cron jobs or scheduled queries) that flag overdue tasks.
- **Socket events:** None.
- **Relationships with other modules:**
  - Pulls BOMs from **Product Master** to generate Manufacturing Plans.
  - Consumes Raw Materials from **Warehouse** when tasks are marked complete.
  - Generates Finished Goods back into **Warehouse**.
- **Entry point in the application:** `/workers` (Dashboard for floor managers)
- **Module Classification:** Core Business Module

### Workflow Diagram

```mermaid
graph TD
    A[Pendency/Demand Detected] --> B[Create Manufacturing Plan]
    B --> C[Fetch BOM from Product Master]
    C --> D[Generate Production Tasks]
    D --> E[Assign Task to Worker]
    E --> F[Worker Starts Timer]
    F --> G{SLA Breached?}
    G -->|Yes| H[Alert Floor Manager]
    G -->|No| I[Task Completed]
    I --> J[Raw Materials Deducted]
    I --> K[Finished Good Added to Inventory]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor Worker
    participant UI as Next.js App
    participant API as Flask API
    participant DB as PostgreSQL

    Worker->>UI: Clicks "Start Task"
    UI->>API: PATCH /worker/productionTask/start/{id}
    API->>DB: Update Status='In Progress', StartTime=Now
    DB-->>API: Success
    API-->>UI: 200 OK
    UI-->>Worker: Show Timer UI

    Note over Worker, DB: Later...
    Worker->>UI: Clicks "Complete Task"
    UI->>API: PATCH /worker/productionTask/complete/{id}
    API->>API: Calculate Duration vs SLA limit
    API->>DB: Update Status='Completed', Log SLA Breach if applicable
    API->>DB: Deduct Raw Materials from Inventory
    API->>DB: Add Finished Goods to Inventory
    API-->>UI: 200 OK
```

---

## 6. Dashboard / Analytics Module

**Purpose:** Provides a high-level overview of the company's operational health, covering inventory valuation, profitability, reliability (SLA adherence), and sales velocity.

- **Frontend pages:**
  - `/dashboard`
- **Backend routes/APIs:**
  - `/api/dashboard` (Blueprint handles multiple metrics)
  - Modules: `inventory_dashboard_bp`, `profitability_dashboard_bp`, `reliability_dashboard_bp`, `combined_dashboard_bp`, `sales_resources`
  - `/procurement/dashboard`
- **Database tables/models:** Does not have unique tables; aggregates data across `Inventory`, `Invoices`, `Sales`, and `ProductionTask` tables.
- **Services used:** `DashboardService.ts`
- **Components used:**
  - `DashboardQuadrantCard.tsx`
  - `InventoryDashboardTable.tsx`, `ProfitabilityDashboardTable.tsx`, `ReliabilityDashboardTable.tsx`, `SalesDashboardTable.tsx`, `CombinedDashboardTable.tsx`
  - Charts built with `recharts` (`chart.tsx`)
- **Hooks used:** `useQuery` (often with `refetchInterval` for live feel).
- **State management used:** React Query.
- **Dependencies used:** `recharts` for data visualization, `SQLAlchemy` (heavy use of aggregations: `db.func.sum`, `db.func.count`, `GROUP BY`).
- **External integrations:** None.
- **Authentication/Authorization involved:** Strictly Executive/Admin roles.
- **Background jobs:** Caching queries via `Flask-Caching` to prevent expensive aggregations from locking the database.
- **Socket events:** None.
- **Relationships with other modules:** A pure read-only consumer of all other modules.
- **Entry point in the application:** `/dashboard`
- **Module Classification:** Core Supporting Module

### Workflow Diagram

```mermaid
graph TD
    A[Executive logs in] --> B[/dashboard route]
    B --> C[Fetch Combined Dashboard API]
    C --> D{Cache hit?}
    D -->|Yes| E[Serve from Redis]
    D -->|No| F[Execute Heavy SQL Aggregations]
    F --> G[Aggregate Inventory Valuations]
    F --> H[Aggregate Profitability margins]
    F --> I[Aggregate Worker SLAs]
    G & H & I --> J[Cache Result]
    J --> E
    E --> K[Render Recharts & Quadrant Cards]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor Exec
    participant UI as Next.js Dashboard
    participant API as Flask API
    participant Cache as Redis
    participant DB as PostgreSQL

    Exec->>UI: Navigate to /dashboard
    UI->>API: GET /api/dashboard/profitability
    API->>Cache: Check Key
    alt Found in Cache
        Cache-->>API: Return JSON
    else Not Found
        API->>DB: SELECT sum(revenue) - sum(cost) ... GROUP BY month
        DB-->>API: Return Raw Data
        API->>Cache: SET Key (TTL 1 hour)
    end
    API-->>UI: 200 OK
    UI->>UI: Recharts processes data into visual graph
    UI-->>Exec: Show Profitability Chart
```

---

_Note: Due to output limits, I will continue with Modules 7, 8, and 9, plus the final classification table, in Part 3._
