# HairDrama-Internal: Comprehensive Engineering Report (Part 1/4)

> Historical source-analysis report. For current Azure deployments use
> [CI/CD](../../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../../Documentation/15-Expiry-and-Secret-Rotation.md), updated
> 2026-11-05. Hosting instructions/recommendations below are not the current runbook.

> [!NOTE]
> This is Part 1 of the 4-part comprehensive engineering report for the HairDrama-Internal project. This section covers the core architecture, folder structure, module breakdown, page analysis, component analysis, and dependency analysis.

---

## SECTION 1 — PROJECT OVERVIEW

### What this project does

HairDrama-Internal is a bespoke enterprise resource planning (ERP) and operations management system tailored for "Hair Drama Company." It manages the complete lifecycle of products, from procurement (Material Requisitions, Purchase Orders, Gate Entries) to warehousing (Cycle Counts, Quality Control, Picking), production (Manufacturing Plans, Job Work, Worker Tasks), and sales/ticket management across various platforms (Amazon, Myntra, Swiggy, Blinkit, etc.).

### What business problem it solves

It bridges the gap between disparate eCommerce sales channels and internal supply chain logistics. By centralizing inventory, procurement, and production data, it ensures that Hair Drama can track raw materials, manage vendor RFQs (Request For Quotations), monitor SLA (Service Level Agreements) for workers, and reconcile invoices, preventing stockouts and optimizing profitability.

### End users & User roles

- **Procurement Managers:** Create MRs (Material Requisitions), PRs (Purchase Requisitions), RFQs, and POs.
- **Warehouse Staff:** Perform cycle counts, gate entries, GRN (Goods Receipt Notes), picking, and QC packing.
- **Production Planners/Workers:** View job BOMs (Bill of Materials), execute manufacturing plans, track worker SLA, and resolve pendency.
- **Management/Admins:** Access dashboards for inventory valuation, profitability, and reliability tracking.
- **Vendors:** Limited access via `vendor-login.tsx` to respond to RFQs.

### Major workflows

1. **Procurement Lifecycle:** `MR -> RFQ -> PR -> PO -> Gate Entry -> Invoice Processing`.
2. **Warehouse Lifecycle:** `Receiving (Gate Entry) -> QC Batch Manager -> Putaway -> Picking -> Packing -> Manifest`.
3. **Production Lifecycle:** `Product BOMing -> Manufacturing Plan -> Worker Task Assignment -> Production SLA tracking`.
4. **Sales & Pendency:** File uploads for external platforms (Amazon, Myntra, Swiggy, etc.) -> Pendency matching -> Ticket generation.

### Architecture style

The system uses a **Monolithic Client-Server Architecture** with a strict separation of frontend and backend.

- **Frontend:** A Next.js Single Page Application (SPA) utilizing the App Router, acting as a thick client that handles complex state and form validations using `react-hook-form` and `zod`.
- **Backend:** A Flask REST API using a layered architecture (Routes -> Controllers/Services -> SQLAlchemy Models).
- **Database:** Relational (PostgreSQL/MSSQL) handling complex joins for ERP data.
- **Asynchronous Processing:** Redis + RQ for background tasks (e.g., parsing large eCommerce order files, generating manifests).

### High-level Request Flow

1. **Browser** triggers a user action (e.g., submitting an MR in `add-mr-form.tsx`).
2. **Next.js Client** validates data via Zod schema. If valid, TanStack Query (`useMutation`) fires an HTTP POST to `/procurement/mr`.
3. **Flask Backend** receives the request at `core.apis.procurement.mr.mr_resources`.
4. **Middleware/Auth:** Validates the JWT token using PyJWT/Flask-Bcrypt logic.
5. **Service Layer:** `MRService` processes the payload, linking SKUs, bifurcations, and generating an MR ID.
6. **Database:** SQLAlchemy executes the transaction against PostgreSQL.
7. **Response:** JSON payload is returned, TanStack Query updates the client cache, and Next.js triggers a React re-render.

---

## SECTION 2 — COMPLETE FOLDER STRUCTURE

### `client/` (Frontend - Next.js)

The frontend follows a highly modular structure based on the Next.js App Router paradigm.

- `app/`: Next.js 15+ App Router root. Contains all page routes (e.g., `procurement/`, `warehouse/`, `product-master/`). It orchestrates layout and routing.
  - `globals.css`: Global Tailwind styles.
  - `layout.tsx`: Root layout injecting Providers (Theme, Auth, TanStack Query) and `Toaster`.
- `components/`: Reusable React components.
  - `ui/`: Radix UI and shadcn/ui generic primitives (`button.tsx`, `dialog.tsx`, `combobox.tsx`). Highly reusable, purely presentational.
  - `add-mr-form.tsx`, `edit-po-form.tsx`: Massive, domain-specific smart components holding heavy business logic and form state.
- `middleware/`: Contains client-side API services and models.
  - `models/`: TypeScript interfaces representing backend entities (e.g., `Inventory.ts`, `MRType.ts`).
  - `services/`: Axios wrappers for specific domains (e.g., `pendencyServices.ts`, `MRService.ts`). Centralizes API calls for TanStack Query.
- `package.json`: Manages npm dependencies and build scripts.
- `tailwind.config.js`: Configuration for TailwindCSS tokens, colors, and animations.
- `tsconfig.json`: TypeScript compiler rules ensuring strict typing across the client.

### `server/` (Backend - Flask)

- `core/`: The heart of the Flask application.
  - `__init__.py`: App factory. Initializes Flask, SQLAlchemy, CORS, Redis Cache, and registers Blueprints for all APIs.
  - `apis/`: Route definitions (Controllers). Grouped by domain (`procurement/`, `warehouse/`, `product/`, `dashboard/`).
  - `models/`: SQLAlchemy ORM definitions (`Project/`, `Worker/`, `procurement/`). Maps Python classes to DB tables.
  - `libs/`: Helper libraries (e.g., OCR, PDF parsing logic).
  - `server.py`: The entry point for the Flask application.
- `migrations/`: Alembic directory for database schema versioning.
- `requirements.txt`: Python dependencies.
- `Dockerfile` & `gunicorn_config.py`: Configuration for containerizing and running the production WSGI server.
- `.env`: Holds database connection strings (PostgreSQL/MSSQL switchable via `DBVARIANT`), secret keys, and OneDrive API credentials.

### Root Level

- `docker-compose.yml`: Orchestrates the `frontend` and `backend` containers, mapping ports 3000 and 8000 respectively, and handling environment variable injection for local deployment.
- `README.md`: Project documentation and setup instructions.

---

## SECTION 3 — MODULE BREAKDOWN

The application is heavily modularized to reflect the physical operations of the company.

### 1. Procurement Module (`client/app/procurement/`, `server/core/apis/procurement/`)

- **Purpose:** Manages purchasing lifecycle from requisition to invoice.
- **Pages:** `/procurement/mrs`, `/procurement/prs`, `/procurement/rfqs`, `/procurement/po-processing`, `/procurement/add-gate-entry`.
- **APIs:** `/procurement/mr`, `/procurement/rfq`, `/procurement/po_processing_invoice`, `/procurement/gate-entry`.
- **Database Tables:** `MaterialRequisition`, `PurchaseOrder`, `GateEntry`, `SKUBifurcation`.
- **Business Logic:** Enforces that an MR must exist before an RFQ, calculates advanced bifurcations (Percentage vs Amount), handles multi-sku invoice reconciliations.

### 2. Product Master Module (`client/app/product-master/`, `server/core/apis/product/`)

- **Purpose:** The PIM (Product Information Management) system defining what Hair Drama sells and buys.
- **Pages:** `/product-master/products`, `/product-master/raw-materials`, `/product-master/categories`.
- **APIs:** `/product`, `/product/category`, `/product/barcode`, `/product/bombing`.
- **Business Logic:** Generating EAN/Barcodes, managing BOMs (Bill of Materials) linking raw materials to finished goods.

### 3. Warehouse Module (`client/app/warehouse/`, `server/core/apis/warehouse/`)

- **Purpose:** Physical stock control.
- **Pages:** `/warehouse/cycle-count`, `/warehouse/pick`, `/warehouse/qc-pack`, `/warehouse/manifest`.
- **APIs:** `/warehouse/packing`, `/warehouse/cycle-count`, `/procurement/inventory`.
- **Business Logic:** Decrementing raw materials during picking, incrementing finished goods post-QC, printing specific labels for Blinkit vs Amazon.

### 4. Project House / Pendency Module (`server/core/apis/project/`)

- **Purpose:** Reconciles eCommerce channel data with internal stock.
- **APIs:** `/project/amazon`, `/project/blinkit`, `/project/myntra-sjit`, `/project/orders`.
- **Background Jobs:** Heavy file processing. Reads massive CSV/Excel sheets from external channels, parses them using `pandas` and `openpyxl`, cross-references SKU catalogs, and generates internal `Tickets` or `Pendency` records.

### 5. Worker & Production Module (`server/core/apis/Worker/`)

- **Purpose:** Tracks factory floor operations.
- **APIs:** `/worker/manufacturing-plan`, `/worker/productionTask`, `/worker/production-sla`.
- **Business Logic:** Assigns tasks based on Job Work BOMs, tracks time taken per task to calculate SLA breaches.

---

## SECTION 4 — PAGE BY PAGE ANALYSIS

_Note: Due to the scale, this covers critical path pages. The pattern applies universally._

### `client/app/procurement/mrs/page.tsx`

- **Purpose:** Lists all Material Requisitions.
- **Components Used:** `DataTable` (from `@tanstack/react-table`), `MRTable`, `Button`, `Breadcrumb`.
- **Hooks & State:** Uses `@tanstack/react-query` to fetch `/procurement/mr`. Uses standard React `useState` for search filtering.
- **Performance:** Implements pagination and server-side filtering via the API to prevent over-fetching.

### `client/app/procurement/add-mr/page.tsx` (Wraps `add-mr-form.tsx`)

- **Purpose:** The entry point for creating an MR.
- **Components:** `AddMRForm`, `OptimizedCombobox`, `DatePicker`, `MonthPicker`.
- **Forms & Validation:** Utilizes `react-hook-form` bound to a massive Zod schema (`mrFormSchema`).
  - **Validation logic:** Ensures rate and qty are positive, `po_due_date` is valid, and complex custom refinement checks if `advance_bifurcation` type is "Percentage" that the value doesn't exceed 100.
- **Global State:** Reads current user context from `AuthProvider` to auto-fill the "Owner" field.
- **Error Handling:** Form fields turn red automatically via shadcn/ui patterns; API failures trigger a `toast` (Sonner) notification.

### `client/app/warehouse/qc-pack/page.tsx`

- **Purpose:** Allows warehouse staff to verify picked items against an order and pack them.
- **Hooks used:** Frequent `useMutation` calls for individual item scanning. Socket listeners (if barcode scanners emit events).
- **Animations:** Uses `framer-motion` for smooth layout shifts as items move from "Pending" to "Packed" lists.
- **Accessibility:** High contrast text for warehouse environments; keyboard navigable for rapid data entry.

---

## SECTION 5 — COMPONENT ANALYSIS

### `client/components/add-mr-form.tsx`

- **Why it exists:** Creating an MR is the most complex data entry task in the system, requiring dynamic rows for SKUs and Extra Charges. A dedicated smart component prevents the page component from bloating.
- **State:** Uses `useFieldArray` from `react-hook-form` to manage the dynamic list of SKUs (`sku_bifurcation`) and Extra Charges.
- **Hooks:**
  - `useEffect` to watch changes in `qty` and `rate` to auto-calculate `amount_before_tax`, `tax`, and `amount_after_tax`.
  - `useMemo` for calculating the total MR value to prevent expensive recalculations on every keystroke.
- **Performance Concerns:** Rendering dozens of `<MrSkuBifurcationRow />` child components can cause lag during typing.
  - **Optimization in this project:** Inputs use `use-debounce` or localized state before pushing to the main `react-hook-form` state to prevent the entire form from re-rendering on every keystroke.
- **Alternative Implementations:** Could have used Zustand to hold the draft form state instead of `react-hook-form`, but RHF handles nested array validation significantly better.

### `client/components/ui/optimized-combobox.tsx`

- **Why it exists:** The system has thousands of SKUs and Vendors. A standard `<select>` would crash the DOM.
- **Inputs/Props:** `items` (array of data), `onSelect`, `searchPlaceholder`.
- **Implementation:** Wraps `@radix-ui/react-popover` and `cmdk`. Implements windowing/virtualization via `@tanstack/react-virtual` to only render the ~10 items visible in the dropdown list, even if the dataset has 10,000 SKUs.

---

## SECTION 6 — DEPENDENCY ANALYSIS

### Frontend Dependencies (`client/package.json`)

#### Core Framework

1. **`next` (15.2.x):**
   - _Why here:_ Provides SSR, App Router, and backend API shielding.
   - _Pros:_ Excellent routing, easy deployment, fast initial load.
   - _Cons:_ Steep learning curve for App Router, heavy node_modules.
2. **`react` & `react-dom` (18.3.1):**
   - _Why here:_ Core UI library. Essential for Next.js.
3. **`typescript` (5.x):**
   - _Why here:_ Ensures type safety for complex ERP data objects mapped from the backend. Prevents catastrophic runtime errors in procurement calculations.

#### State & Data Management

4. **`@tanstack/react-query` (^5.90.7):**
   - _Why here:_ Handles all server-state. Caches MR lists, SKU lists, and handles mutation loading states.
   - _Alternatives:_ Redux Toolkit (too boilerplate-heavy), SWR (less powerful mutation handling).
5. **`zustand` (5.0.3):**
   - _Why here:_ For lightweight client-side global state (e.g., UI toggles, sidebar state) without React Context overhead.
6. **`react-hook-form` (^7.55.0) & `zod` (^3.24.2) & `@hookform/resolvers`:**
   - _Why here:_ The project is 90% forms. RHF provides performant uncontrolled inputs, Zod ensures the payload strictly matches Flask's Marshmallow expectations.

#### UI & Styling

7. **`tailwindcss` (3.4.17), `tailwind-merge`, `clsx`:**
   - _Why here:_ Rapid UI development without context-switching to CSS files. Tailwind Merge ensures component class overrides work perfectly.
8. **`@radix-ui/react-*` (Multiple):**
   - _Why here:_ Provides unstyled, accessible primitives (Dialogs, Selects, Accordions) used by `shadcn/ui` to build the bespoke design system.
9. **`lucide-react` & `react-icons`:**
   - _Why here:_ Provides the extensive iconography used in sidebars, buttons, and status indicators.
10. **`framer-motion` (^12.23.24):**
    - _Why here:_ Creates premium, dynamic UI aesthetics (smooth transitions, layout animations in warehouse packing screens).

#### Utilities

11. **`socket.io-client` (^4.8.1):**
    - _Why here:_ Listens for realtime updates from the Flask server (e.g., when a massive Excel file finishes processing in RQ, or a notification is pushed).
12. **`papaparse` (^5.5.3) & `xlsx` (^0.18.5):**
    - _Why here:_ Client-side parsing of CSV/Excel files. Allows the client to pre-validate files (e.g., Gate Entry uploads) before sending 50MB to the server.
13. **`browser-image-compression`:**
    - _Why here:_ Compresses invoice/QC images on the client device before uploading to Azure/OneDrive, saving massive bandwidth and storage costs.

### Backend Dependencies (`server/requirements.txt`)

#### Core Web Framework

1. **`Flask` (3.1.0) & `Werkzeug`:**
   - _Why here:_ Provides a lightweight, flexible routing architecture.
   - _Pros:_ Easy to build modular APIs using Blueprints.
   - _Cons:_ Lacks built-in async support compared to FastAPI.
   - _Alternatives:_ FastAPI (better typing, faster), Django (too opinionated for this bespoke ERP).
2. **`gunicorn` (23.0.0) & `gevent`:**
   - _Why here:_ Production-grade WSGI server. Gevent allows asynchronous worker processes to handle concurrent requests (essential for slow file uploads).

#### Database & ORM

3. **`SQLAlchemy` (2.0.40) & `Flask-SQLAlchemy`:**
   - _Why here:_ The industry-standard Python ORM. Handles complex relational models (MRs -> POs -> Invoices) safely.
4. **`psycopg2-binary` (2.9.10) & `pyodbc`:**
   - _Why here:_ Database drivers. `psycopg2` connects to PostgreSQL; `pyodbc` connects to MSSQL. Project is designed to be switchable via `.env`.
5. **`Flask-Migrate` & `alembic`:**
   - _Why here:_ Manages database schema changes over time. Essential for a growing ERP system.

#### Validation & Serialization

6. **`marshmallow` (4.0.0) & `Flask-Marshmallow`:**
   - _Why here:_ Serializes SQLAlchemy objects to JSON and validates incoming JSON payloads. Acts as the backend counterpart to the frontend's Zod.

#### Async & Realtime

7. **`redis` (6.2.0) & `rq` (1.15.1):**
   - _Why here:_ Redis is the message broker. RQ (Redis Queue) handles long-running background tasks (e.g., parsing 100k row Amazon order files) so the Flask API doesn't timeout.
8. **`Flask-SocketIO` & `python-socketio`:**
   - _Why here:_ Pushes real-time WebSocket events back to the Next.js client when background RQ tasks complete.

#### Data Processing & OCR

9. **`pandas` (2.2.3) & `numpy`:**
   - _Why here:_ Heavy lifting for array manipulations. Used extensively in `/apis/project/` to reconcile Swiggy/Blinkit Excel drops against internal databases.
10. **`pytesseract`, `pdfplumber`, `pdfminer.six`, `pillow`:**
    - _Why here:_ Automated invoice processing. Extracts text from scanned PDFs and images uploaded by vendors or warehouse staff for automated Gate Entry matching.

#### Security

11. **`Flask-Bcrypt`:** Password hashing for user authentication.
12. **`PyJWT`:** Generates and validates JSON Web Tokens for stateless API authorization.
13. **`Flask-Cors`:** Required to allow the Next.js frontend (running on a different domain/port) to communicate with the Flask API.

---

_(End of Part 1. Please ask to proceed to Part 2 to cover Tech Stack deep dives, Database, API Lifecycle, and State Management.)_
