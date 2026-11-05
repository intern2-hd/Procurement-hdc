# Complete Module Analysis Report (Part 3/3)

> Historical source-analysis report. For current Azure deployments use
> [CI/CD](../../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../../Documentation/15-Expiry-and-Secret-Rotation.md), updated
> 2026-11-05. Hosting instructions/recommendations below are not the current runbook.

This section concludes the deep-dive analysis of functional modules and provides the final classification summary table.

---

## 7. Authentication & User Management Module

**Purpose:** Manages system access, robust role-based access control (RBAC), user profiles, and JWT issuance.

- **Frontend pages:**
  - `/login` (Implied, via `login-form.tsx`)
  - `/vendor-login` (`vendor-login.tsx`)
  - `/users` (`users-page.tsx`)
- **Backend routes/APIs:**
  - `/user`
  - `/user/role`
- **Database tables/models:**
  - `User`, `UserRole`
- **Services used:** `UsersService.ts`
- **Components used:**
  - `auth-provider.tsx` (Context wrapper)
  - `login-form.tsx`, `vendor-login.tsx`
  - `user-role-access.tsx` (HOC for showing/hiding UI elements based on role)
- **Hooks used:** `useContext`, `useRouter`, `useForm`
- **State management used:** Zustand (`authStore.ts` stores JWT payload).
- **Dependencies used:** `PyJWT`, `Flask-Bcrypt`, `zod`.
- **External integrations:** None.
- **Authentication/Authorization involved:** Core to this module. Generates the tokens used by everyone else.
- **Background jobs:** None.
- **Socket events:** None.
- **Relationships with other modules:**
  - Injects `user_id` into every API request as `created_by` or `updated_by`.
  - Determines view logic across the entire frontend via `user-role-access.tsx`.
- **Entry point in the application:** `/` (Redirects to `/login` if unauthenticated).
- **Module Classification:** Infrastructure Module

### Workflow Diagram

```mermaid
graph TD
    A[User] --> B[Submit Login Form]
    B --> C{Flask-Bcrypt Verify}
    C -->|Invalid| D[Return 401]
    C -->|Valid| E[Generate PyJWT Token]
    E --> F[Return Token & Role ID]
    F --> G[Zustand authStore saves Token]
    G --> H[Redirect to Dashboard / Next Route]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor User
    participant NextJS as Next.js Client
    participant Auth as authStore.ts
    participant API as Flask API
    participant DB as PostgreSQL

    User->>NextJS: Inputs email & pass
    NextJS->>API: POST /user/login
    API->>DB: Query User by email
    DB-->>API: Return User Hash
    API->>API: Bcrypt.check_password_hash
    API->>API: PyJWT encode payload (user_id, role, exp)
    API-->>NextJS: 200 OK (JWT)
    NextJS->>Auth: setToken(JWT)
    NextJS->>NextJS: Decode JWT to get Role
    NextJS-->>User: Route to /procurement/overview
```

---

## 8. Issue Tracking Module

**Purpose:** A generalized ticketing system to track internal discrepancies, vendor complaints, or warehouse gap reports.

- **Frontend pages:**
  - `/issues`
- **Backend routes/APIs:**
  - `/issues`
- **Database tables/models:**
  - `Issue` (Likely tracks status, creator, resolver, descriptions).
- **Services used:** Implicit (via TanStack Query).
- **Components used:** Standard UI tables, `remarks-dialog.tsx`.
- **Hooks used:** `useQuery`, `useMutation`.
- **State management used:** React Query.
- **Dependencies used:** Standard stack (`SQLAlchemy`, `Tailwind`).
- **External integrations:** None.
- **Authentication/Authorization involved:** `@check_jwt`.
- **Background jobs:** None.
- **Socket events:** None.
- **Relationships with other modules:**
  - Linked from **Warehouse** via `GapTicketCreatorModal.tsx`.
  - Linked from **Project House** (Social Tickets).
- **Entry point in the application:** `/issues`
- **Module Classification:** Utility Module

### Workflow Diagram

```mermaid
graph TD
    A[Warehouse Scanner] --> B{Item missing?}
    B -->|Yes| C[Open GapTicketCreatorModal]
    C --> D[Submit Issue]
    D --> E[Issue appears in /issues queue]
    E --> F[Manager Reviews & Resolves]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor Staff
    participant UI as Next.js
    participant API as Flask API

    Staff->>UI: Reports Discrepancy
    UI->>API: POST /issues/create
    API-->>UI: 200 OK
    Note over Staff, API: Later...
    actor Manager
    Manager->>UI: Views /issues
    UI->>API: GET /issues/all
    API-->>UI: Returns List
    Manager->>UI: Resolves Issue
    UI->>API: PATCH /issues/resolve/{id}
    API-->>UI: 200 OK
```

---

## 9. Planner Module

**Purpose:** Forecasting and scheduling. Likely uses historical sales data and current inventory to suggest what to procure or manufacture next (Hero Skus vs Beauty Skus).

- **Frontend pages:**
  - `/planners`
- **Backend routes/APIs:**
  - `/planner` (Beauty Planner)
  - `/hero` (Hero Planner)
- **Database tables/models:**
  - `Planner`, `HeroSkuTargets`
- **Services used:** Implicit.
- **Components used:** Massive data tables similar to `sku-summary.tsx`.
- **Hooks used:** `useQuery`.
- **State management used:** React Query.
- **Dependencies used:** `pandas` (Likely used for forecasting math).
- **External integrations:** None.
- **Authentication/Authorization involved:** Planners/Executive roles.
- **Background jobs:** Heavy forecasting queries likely cached.
- **Socket events:** None.
- **Relationships with other modules:**
  - Reads from **Dashboard/Sales**.
  - Outputs recommendations to **Procurement** (suggests creating an MR).
- **Entry point in the application:** `/planners`
- **Module Classification:** Core Business Module

### Workflow Diagram

```mermaid
graph TD
    A[Run Forecasting Job] --> B[Fetch Historical Sales]
    B --> C[Fetch Current Inventory]
    C --> D[Calculate Run Rate & Lead Times]
    D --> E{Stock falling below threshold?}
    E -->|Yes| F[Add to Hero/Beauty Planner Queue]
    F --> G[Planner reviews and clicks 'Procure']
    G --> H[Auto-generate Material Requisition]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor PlannerUser
    participant UI as Next.js
    participant API as Flask API
    participant Pandas as Forecasting Engine

    PlannerUser->>UI: Loads Planner Dashboard
    UI->>API: GET /hero/targets
    API->>Pandas: Calculate thresholds based on DB views
    Pandas-->>API: Target Array
    API-->>UI: 200 OK
    UI-->>PlannerUser: Displays Items needing Procurement
    PlannerUser->>UI: Selects items -> "Create MR"
    UI->>API: POST /procurement/mr/create (auto-filled)
```

---

## FINAL CLASSIFICATION SUMMARY

**Total Modules Discovered: 9**

| Module Name                  | Classification        | Primary Responsibility                                          |
| :--------------------------- | :-------------------- | :-------------------------------------------------------------- |
| **Procurement**              | Core Business Module  | Purchasing lifecycle (MR -> PO -> Invoice)                      |
| **Warehouse**                | Core Business Module  | Physical stock control, picking, QC packing                     |
| **Worker / Production**      | Core Business Module  | Factory floor task assignment, SLA tracking, Job Works          |
| **Project House (Pendency)** | Core Business Module  | E-commerce integration, massive file parsing, ticket generation |
| **Planner**                  | Core Business Module  | Forecasting, run-rate analysis, procurement suggestion          |
| **Product Master (PIM)**     | Shared/Core Module    | Centralized definition of SKUs, categories, Barcodes, BOMs      |
| **Dashboard / Analytics**    | Shared/Core Module    | Aggregated reporting (Profitability, Inventory, Reliability)    |
| **Authentication & Users**   | Infrastructure Module | JWT handling, RBAC, session management                          |
| **Issue Tracking**           | Utility Module        | Generalized ticketing for discrepancies across the facility     |

---

_End of Module Analysis Report._
