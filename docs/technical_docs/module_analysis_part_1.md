# Complete Module Analysis Report (Part 1/3)

> Historical source-analysis report. For current Azure deployments use
> [CI/CD](../../Documentation/14-CI-CD-Deployment-Guide.md) and
> [expiry/rotation](../../Documentation/15-Expiry-and-Secret-Rotation.md), updated
> 2026-11-05. Hosting instructions/recommendations below are not the current runbook.

This report identifies and deeply analyzes every functional/business module in the HairDrama-Internal codebase, satisfying all 20 requested data points per module.

---

## 1. Procurement Module

**Purpose:** Manages the entire purchasing lifecycle, from identifying a material need (MR) to requesting vendor quotes (RFQ), creating Purchase Orders (PO), receiving goods (Gate Entry), and processing invoices.

- **Frontend pages:**
  - `/procurement/overview`
  - `/procurement/mrs`, `/procurement/add-mr`
  - `/procurement/rfqs`, `/procurement/add-rfq`
  - `/procurement/prs`, `/procurement/add-pr`
  - `/procurement/purchase-order`, `/procurement/po-processing`
  - `/procurement/add-gate-entry`, `/procurement/invoice`
- **Backend routes/APIs:**
  - `/procurement/mr`, `/procurement/mr-type`, `/procurement/mr-reason`, `/procurement/mr-location`, `/procurement/mr-department`
  - `/procurement/rfq`, `/procurement/pr`, `/procurement/opr` (Open Purchase Orders)
  - `/procurement/gate-entry`, `/procurement/po_processing_invoice`, `/procurement/payments`
  - `/procurement/sku-bifurcation`, `/procurement/amount-bifurcation`
- **Database tables/models:**
  - `MR`, `MRType`, `MRReason`, `MRLocation`, `MRDepartment`
  - `RFQ`, `PR`, `OpenPurchaseOrder`, `GateEntry`, `Invoice`
  - `SkuBifurcation`, `AmountBifurcation`, `ExtraChargesBifurcation`, `POAdvance`
- **Services used:**
  - Client: `MRService.ts`, `RFQService.ts`, `GateEntryService.ts`
  - Server: `core.libs.mr_email` (SMTP), `core.libs.one_drive`
- **Components used:**
  - `mr-table.tsx`, `add-mr-form.tsx`, `MrSkuBifurcationRow.tsx`
  - `gate-entry-list.tsx`, `invoice-upload-dialog.tsx`
  - `OptimizedCombobox`, `DatePicker`
- **Hooks used:**
  - `useQuery`, `useMutation` (TanStack Query)
  - `useForm`, `useFieldArray` (React Hook Form)
  - `useState`, `useEffect`, `useMemo`, `useDebounce`
- **State management used:**
  - Server State: React Query caching (`['mrs']`, `['rfqs']`)
  - Form State: React Hook Form
  - UI State: Zustand (`authStore.ts` for current user ID injection)
- **Dependencies used:** `zod`, `lucide-react`, `papaparse` (CSV upload for Gate Entry), `pytesseract` / `pdfplumber` (Backend invoice parsing), `SQLAlchemy`
- **External integrations:**
  - OneDrive (Uploads PO PDFs and Invoices to specific folder IDs)
  - SMTP (Sends approval emails)
- **Authentication/Authorization involved:** `@check_jwt` and `@role_required([1, 2, 4, 7, 10])`
- **Background jobs:** Spawns `threading.Thread` for `send_mr_email_in_background` to prevent HTTP blocking.
- **Socket events:** None currently active.
- **Relationships with other modules:**
  - Heavily relies on **Product Master** (for SKU definitions).
  - Feeds into **Warehouse** (Gate Entry converts to Inventory).
  - Feeds into **User/Auth** (Vendors respond to RFQs).
- **Entry point in the application:** `client/app/procurement/overview/page.tsx`
- **Module Classification:** Core Business Module

### Workflow Diagram

```mermaid
graph TD
    A[Procurement Staff] -->|Creates MR| B(Material Requisition)
    B -->|Approved| C(Request For Quotation - RFQ)
    C -->|Vendors Quote| D(Purchase Requisition - PR)
    D -->|Approved| E(Purchase Order - PO)
    E -->|Sent via OneDrive/Email| F[Vendor]
    F -->|Delivers Goods| G(Gate Entry)
    G -->|Scans Invoice OCR| H(Invoice Processing)
    H --> I[Inventory Updated in Warehouse]
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor User
    participant NextJS as Next.js Frontend
    participant API as Flask API
    participant DB as PostgreSQL
    participant OD as OneDrive API
    participant Mail as SMTP Server

    User->>NextJS: Submits Add MR Form
    NextJS->>NextJS: Zod Validation
    NextJS->>API: POST /procurement/mr/create
    API->>API: @check_jwt & @role_required
    API->>DB: Check Foreign Keys & SKUs
    API->>DB: INSERT MR & SkuBifurcations
    DB-->>API: Returns mr.id
    API->>API: Spawn Background Thread
    API-->>NextJS: 200 OK (MR Object)
    NextJS-->>User: Show Success Toast

    rect rgb(200, 200, 200)
    Note over API, Mail: Background Thread
    API->>OD: Upload MR PDF
    OD-->>API: Return Shared Link
    API->>Mail: Send Email with Link
    end
```

---

## 2. Product Master (PIM) Module

**Purpose:** Serves as the central repository for all items bought, sold, or manufactured by the company. It defines taxonomies, barcodes, and Bill of Materials (BOM).

- **Frontend pages:**
  - `/product-master/categories`, `/product-master/subcategories`
  - `/product-master/product-type`, `/product-master/raw-materials`
  - `/product-master/products`, `/product-master/sizes`, `/product-master/fabrics`, `/product-master/hsn`
- **Backend routes/APIs:**
  - `/product`, `/product/size`, `/product/category`, `/product/category_sub`
  - `/product/image`, `/product/fabric`, `/product/tag`, `/product/classification`
  - `/product/barcode`, `/product/procurement-type`, `/product/main-type`, `/product/bombing`
- **Database tables/models:**
  - `Product`, `ProductSize`, `ProductCategory`, `ProductSubCategory`
  - `ProductFabric`, `ProductTag`, `ProductClassification`, `ProductBarcode`
  - `ProcurementType`, `HSN`
  - `ProductBOM` (or equivalent association table for bombing)
- **Services used:** `ProductService.ts`, `CategoryService.ts`
- **Components used:**
  - `product-table.tsx`, `product-create-dialog.tsx`
  - `product-creation-boming.tsx` (Handles linking raw materials to finished goods)
  - `productTypeSkeleton.tsx`
- **Hooks used:** `useQuery`, `useMutation`, `useForm`
- **State management used:** React Query (heavy usage to cache taxonomies so dropdowns load instantly across the app).
- **Dependencies used:** `lucide-react`, `zod`, `SQLAlchemy`, `Marshmallow`
- **External integrations:** None directly.
- **Authentication/Authorization involved:** `@check_jwt`, limited to Admin/Catalog manager roles.
- **Background jobs:** None.
- **Socket events:** None.
- **Relationships with other modules:**
  - Master data provider for **Procurement** (cannot buy an SKU if it doesn't exist).
  - Master data provider for **Worker/Production** (Manufacturing plans rely on BOM definitions).
- **Entry point in the application:** `client/app/product-master/products/page.tsx`
- **Module Classification:** Core Supporting Module

### Workflow Diagram

```mermaid
graph TD
    A[Catalog Manager] --> B{Create New Item?}
    B -->|Yes| C[Define Taxonomies: HSN, Fabric, Size]
    C --> D[Create Raw Material or Product]
    D --> E[Generate Barcode]
    D --> F{Is Manufactured?}
    F -->|Yes| G[Define BOM - Link Raw Materials to Finished Good]
    F -->|No| H[Ready for Procurement]
    G --> H
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor CatalogManager
    participant UI as Next.js Client
    participant API as Flask API (/product/bombing)
    participant DB as PostgreSQL (Products Table)

    CatalogManager->>UI: Defines Finished Good
    CatalogManager->>UI: Selects Raw Materials & Quantities (BOM)
    UI->>API: POST /product/bombing
    API->>API: Validate Parent Product Exists
    API->>API: Validate Child Raw Materials Exist
    API->>DB: INSERT into BOM mapping table
    DB-->>API: Success
    API-->>UI: 200 OK
    UI-->>CatalogManager: "BOM Created Successfully"
```

---

## 3. Warehouse Module

**Purpose:** Manages the physical location, quality control, picking, packing, and auditing of inventory within the facility.

- **Frontend pages:**
  - `/warehouse/cycle-count`
  - `/warehouse/pick`
  - `/warehouse/qc-pack`
  - `/warehouse/manifest`
  - `/warehouse/enquiry`
- **Backend routes/APIs:**
  - `/warehouse/packing`
  - `/warehouse/cycle-count`
  - `/procurement/inventory` (Shared access for stock levels)
- **Database tables/models:**
  - `Inventory`
  - `Packing`, `CycleCount`, `PickList`, `Manifest` (or variations mapping to physical processes)
- **Services used:** `WarehouseService.ts`, `InventoryService.ts`
- **Components used:**
  - `PickView.tsx`, `Qc_Batch_Manager.tsx`
  - `GapTicketCreatorModal.tsx` (For inventory discrepancies)
  - `print-label-dialog.tsx`, `blinkitPrintLabelDialog.tsx`, `amazonPrintLabel.tsx`
- **Hooks used:** `useQuery` (for stock lists), `useMutation` (for moving stock states).
- **State management used:** React Query. `zustand` might be used for barcode scanner focus states if implemented.
- **Dependencies used:** `framer-motion` (for smooth UI shifts during packing), `react-barcode` / `canvas` (for label generation), `SQLAlchemy`.
- **External integrations:** Interfaces with label printers (via frontend browser print APIs).
- **Authentication/Authorization involved:** `@check_jwt` with Warehouse Staff specific roles.
- **Background jobs:** Generating large manifests might spawn threads.
- **Socket events:** None currently active.
- **Relationships with other modules:**
  - Receives data from **Procurement** (Gate Entries become pending putaways).
  - Sends discrepancies to **Issues/Tickets** (Gap Ticket Creator).
  - Uses specific logic from **Project/Pendency** to print labels formatted specifically for Amazon vs Blinkit.
- **Entry point in the application:** `/warehouse/qc-pack/page.tsx`
- **Module Classification:** Core Business Module

### Workflow Diagram

```mermaid
graph TD
    A[Goods Arrive via Gate Entry] --> B[Putaway to Location]
    B --> C[Inventory Updated]
    C --> D{Order Received?}
    D -->|Yes| E[Generate Pick List]
    E --> F[Picker Scans Bin & Item]
    F --> G[Quality Control Batch Manager]
    G --> H[Packer Generates Platform-Specific Label]
    H --> I[Manifest Generated for Dispatch]

    J[Warehouse Manager] --> K[Initiate Cycle Count]
    K --> L[Scan Location]
    L --> M{Discrepancy?}
    M -->|Yes| N[Generate Gap Ticket]
    M -->|No| C
```

### Sequence Diagram

```mermaid
sequenceDiagram
    actor Packer
    participant UI as Next.js Client
    participant API as Flask API
    participant DB as Database

    Packer->>UI: Scans Item Barcode at Packing Station
    UI->>API: POST /warehouse/packing/verify
    API->>DB: Check Order Items vs Scanned Item
    alt Item Matches
        DB-->>API: Verified
        API-->>UI: 200 OK (Item Checked)
        UI->>UI: Framer Motion Animation (Move item to packed list)
    else Item Mismatch
        API-->>UI: 400 Error (Wrong Item)
        UI-->>Packer: Audio Alert & Red Screen
    end

    Packer->>UI: Click "Print Label"
    UI->>UI: Open `amazonPrintLabel.tsx`
    UI->>Packer: Trigger Browser Print Dialog
```

---

_Note: Due to output limits, I will continue with Modules 4, 5, and 6 in Part 2._
