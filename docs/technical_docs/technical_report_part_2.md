# HairDrama-Internal: Comprehensive Engineering Report (Part 2/4)

> Historical source-analysis report. For current Azure deployments use
> [CI/CD](../../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../../Documentation/15-Expiry-and-Secret-Rotation.md), updated
> 2026-11-05. Hosting instructions/recommendations below are not the current runbook.

> [!NOTE]
> This is Part 2 of the 4-part comprehensive engineering report for the HairDrama-Internal project. This section covers deep dives into the Tech Stacks, the Request Lifecycle, Database schema logic, API structure, and State Management architectures.

---

## SECTION 7 — FRONTEND TECH STACK

### 1. Next.js (15.2.x) with App Router

- **What it does:** React framework handling Server-Side Rendering (SSR), API route shielding, and routing (`client/app/`).
- **Why used here:** Provides a robust file-based routing mechanism (`app/procurement/mrs/page.tsx`). Enables static generation of fast UI shells, while client-side fetches populate data tables.
- **Alternatives considered:** React Router (SPA only, bad SEO, worse initial load), Vite (no built-in SSR). Next.js chosen because it scales better for large enterprise dashboards and allows easy API proxying if needed.

### 2. TypeScript

- **What it does:** Adds static typing to JavaScript.
- **Where used:** Everywhere (`.tsx` and `.ts` files), prominently in `client/middleware/models/` to strongly type the expected JSON from the Flask backend (e.g., `interface Inventory`).
- **Pros in THIS project:** Prevents catastrophic bugs in procurement math (e.g., passing a string `"50"` instead of a number `50` to `amount_after_tax`).
- **Cons in THIS project:** Requires maintaining two sets of schemas (SQLAlchemy models on backend, TS interfaces on frontend).

### 3. Tailwind CSS & `shadcn/ui`

- **What it does:** Utility-first CSS framework and copy-paste unstyled UI components.
- **Where used:** Across all UI components (`className="flex flex-col min-h-screen"`).
- **Why used here:** Allows developers to build complex, responsive data tables and forms quickly without context-switching to CSS modules.
- **Maintainability:** Tailwind Merge (`tailwind-merge`) and `clsx` are used (e.g., in `client/components/ui/button.tsx`) to safely override classes without conflicts.

### 4. React Query (TanStack Query v5)

- **What it does:** Declarative server-state management.
- **Where used:** For every API call (e.g., fetching MRs, querying Inventory).
- **Pros in THIS project:** Automatically handles caching, background refetching (stale-while-revalidate), and loading/error states. Given the volatile nature of inventory, this prevents users from seeing outdated stock levels while minimizing API hammering.

### 5. Zustand

- **What it does:** Tiny, fast global client-state management.
- **Where used:** `client/stores/` (e.g., `authStore.ts`, `timestampStore.ts`, `dropdownStore.ts`).
- **Why used here:** Replaced Redux. Redux is too verbose. Context API triggers too many re-renders. Zustand allows isolated component subscriptions. For example, the `authStore.ts` holds the JWT and user role, allowing any component to instantly verify access without a full DOM re-render.

### 6. React Hook Form + Zod

- **What it does:** Performant form management and schema validation.
- **Where used:** Heavy data entry pages like `add-mr-form.tsx`.
- **Why used here:** The forms in this ERP are massive (dynamic arrays of SKUs, bifurcations, extra charges). React Hook Form uses uncontrolled inputs, preventing the whole page from lagging while typing. Zod allows complex conditional validation (e.g., "If advance payment is 'Percentage', value must be <= 100").

---

## SECTION 8 — BACKEND TECH STACK

### 1. Flask & Blueprint Routing

- **What it does:** Micro web framework acting as the core REST API.
- **Where used:** `server/core/apis/` uses Blueprints (e.g., `mr_resources = Blueprint("mr_resources", __name__)`) to modularize routes.
- **Pros in THIS project:** Extremely lightweight. Allows the team to structure the ERP exactly as needed without fighting framework opinions (unlike Django).

### 2. SQLAlchemy & Alembic

- **What it does:** SQLAlchemy is the ORM; Alembic handles migrations.
- **Where used:** `server/core/models/` (`mr.py`, `inventory.py`).
- **Why used here:** Manages complex PostgreSQL/MSSQL queries via Python objects. Supports easy relationship definitions (e.g., `MR.advances = db.relationship("POAdvance", cascade="all, delete-orphan")`).
- **Performance:** `selectinload` is actively used in `mr.py` to prevent N+1 query problems when fetching MRs and their related vendor data.

### 3. Flask-Caching (Redis)

- **What it does:** Caches API responses in Redis.
- **Where used:** `@cache.cached(timeout=900, key_prefix="all_mrs")` in `/apis/procurement/mr.py`.
- **Why used here:** Fetching the entire list of historical MRs involves complex joins. Caching the JSON response for 15 minutes drastically reduces DB CPU load. Cache invalidation (`cache.delete("all_mrs")`) is manually triggered upon creating/editing an MR.

### 4. Background Processing (RQ & Threading)

- **What it does:** Moves slow operations out of the HTTP request cycle.
- **Where used:** `send_mr_email_in_background` inside `mr.py`. Currently using Python `threading`, though `rq` is available in the stack for heavier tasks (like bulk file uploads).
- **Scaling constraint:** Threading works for simple emails, but for heavy file processing, moving fully to Redis Queue (RQ) workers is safer to prevent memory leaks in Gunicorn.

### 5. Document Extraction (pytesseract, pdfplumber, pillow)

- **What it does:** OCR (Optical Character Recognition) and PDF parsing.
- **Where used:** `extract_po_and_vendor_from_pdf` in `mr.py`.
- **Why used here:** To automate Gate Entries and Invoice matching. Instead of manually typing PO numbers, the server crops the uploaded PDF, extracts text via Tesseract, and checks if it matches an open PO in the database.

---

## SECTION 9 — REQUEST LIFECYCLE

**Example Trace: Submitting a new Material Requisition (MR)**

1. **Browser (Client):** The user fills out `add-mr-form.tsx`.
2. **Next.js Validation:** User clicks "Submit". `react-hook-form` triggers Zod validation. If a rate is negative, it blocks submission and shows red text.
3. **API Call (TanStack Query):** A `useMutation` fires a POST request to `NEXT_PUBLIC_API_BASE_URL/procurement/mr/create` with a JSON payload and a Bearer JWT in the `Authorization` header.
4. **Flask Routing:** Nginx/Gunicorn routes the request to the Flask app. The `/procurement/mr` blueprint intercepts it.
5. **Authentication Middleware:** `@check_jwt` decrypts the JWT. If expired, returns 401. If valid, extracts `user_id` and checks `@role_required([1, 2, 4, 7, 10])`. If the user lacks clearance, returns 403.
6. **Controller Logic (`mr.py` -> `create`):**
   - Validates existence of Foreign Keys (Vendor, Type, Department) via `.get_by_name()`.
   - Executes an optimized bulk DB query to verify requested SKUs.
7. **Database Transaction (SQLAlchemy):**
   - Instantiates the `MR` class. `db.session.add(mr)`.
   - `db.session.flush()` triggers an INSERT and retrieves the auto-generated `mr.id`.
   - Loops through `sku_bifurcation` data, inserting child records linked to `mr.id`.
   - `db.session.commit()` finalizes the transaction. If any DB constraint fails, an Exception block calls `db.session.rollback()`.
8. **Cache Invalidation:** Calls `cache.delete("all_mrs")` to clear stale lists.
9. **Background Task:** Spawns a background thread to generate a PDF and email it to stakeholders using `mrsendMail()`.
10. **Response:** Returns `200 OK` with the serialized `MR` object.
11. **Client Update:** TanStack Query invalidates the local `"mr_list"` query cache, forcing Next.js to fetch the latest list and re-render the Data Table.

---

## SECTION 10 — DATABASE

### Core Model Focus: `MR` (Material Requisition)

Found in `server/core/models/procurement/mr.py`.

#### Columns & Types

- `id`: Primary Key, Auto-increment.
- `owner`, `vendor_code`, `type`, `department`: Integer Foreign Keys to other tables, heavily indexed (`index=True`) for fast lookups.
- `date`, `po_due_date`: Python `datetime.date`.
- `total_amount`: Float for currency.

#### Relationships

- `vendor = db.relationship("User", foreign_keys=[vendor_code])`
- `advances = db.relationship("POAdvance", backref="mr", cascade="all, delete-orphan")`
  - _Why delete-orphan?_ If an MR is deleted, all its linked advance payments and bifurcations are automatically wiped from the database to prevent orphaned data.

#### Performance & Optimization

- **Eager Loading:** The `get_by_id()` class method uses `selectinload(cls.advances)` and `selectinload(cls.amount_bifurcations)`. This solves the N+1 problem. Instead of firing 1 query for the MR and 10 separate queries for 10 advances, it fires exactly 2 optimized SQL queries.
- **Boolean States:** Uses `vendor_informed = db.Column(db.Boolean)` instead of complex string statuses to quickly filter "New" vs "Closed" MRs.

---

## SECTION 11 — API ANALYSIS

### Example Endpoint: `/procurement/mr/all`

- **Purpose:** Fetches a lightweight list of all MRs.
- **Input:** None (GET request). Relies on JWT Header.
- **Output:** JSON array of serialized MR objects using `mr_light_schema.dump()`.
- **Authentication:** Bearer JWT required.
- **Authorization:** `role_required([1, 2, 3, 4, 7, 10])`. Only specific admin/procurement roles can view this.
- **Database Operations:** Calls `MR.get_all_with_priority()`. This executes a complex `GROUP BY` and `bool_or` aggregation in PostgreSQL to determine if any linked PRs are marked as a priority.
- **Performance/Caching:** Decorated with `@cache.cached(timeout=900)`. Subsequent requests within 15 minutes bypass the database entirely and serve from Redis memory (~2ms response time vs ~150ms DB time).

### Example Endpoint: `/procurement/mr/create`

- **Purpose:** Handles massive nested JSON payloads to create an MR, Sku bifurcations, advance rules, and extra charges.
- **Error Handling:** Wraps the entire block in `try...except Exception`. If it fails, calls `db.session.rollback()` and returns a standardized `HDCoError.server_error`.
- **Validation:** Implements strict business logic checks (e.g., ensuring advance payment percentages don't exceed 100%, and total advance doesn't exceed total PO amount) before ever hitting the database.

---

## SECTION 12 — STATE MANAGEMENT

HairDrama-Internal utilizes a strict boundary between "Client State" and "Server State".

### 1. Server State (React Query)

- **Concept:** Data that lives on the server (Flask/DB) and is temporarily borrowed by the client.
- **Implementation:** `@tanstack/react-query`. Every table, dropdown list, and data feed uses `useQuery`.
- **Why:** Replaces `useEffect` chaining. It handles loading spinners, background polling, and cache invalidation. For example, when a user completes a Gate Entry, the mutation invalidates the `inventory` query key, causing the inventory table to seamlessly update.

### 2. Client State (Zustand)

- **Concept:** Ephemeral UI state (e.g., is the sidebar open? what's the selected date range filter?).
- **Implementation:** `client/stores/`.
- **Example (`authStore.ts`):** Stores the decoded JWT profile. Persists to `localStorage` (or cookies) so the user doesn't lose session on page refresh.

### 3. Local State (React `useState` & `useMemo`)

- **Implementation:** Used for extremely localized UI behaviors (e.g., toggling an accordion, typing in a search box before debounce).

### Why this specific combination?

Prior to React Query, complex SPAs dumped API data into Redux, requiring hundreds of lines of boilerplate to track `isLoading`, `isError`, and `data`. By delegating API caching to React Query, and UI toggles to Zustand, the codebase remains remarkably clean and highly performant, preventing unnecessary DOM re-renders on unrelated components.

---

_(End of Part 2. Please ask to proceed to Part 3 to cover Authentication, Realtime Sockets, Background Tasks, Performance Analysis, Security Audit, and Scalability.)_
