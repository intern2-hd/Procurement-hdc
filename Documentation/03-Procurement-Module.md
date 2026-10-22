# Procurement Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Procurement Module is the largest and most complex module in HairDrama Internal. It manages the complete purchasing lifecycle — from the initial identification of a material need, through vendor quotation and purchase order creation, to physical goods receipt, quality control, invoice processing, and final payment.

**URL prefix:** `/procurement`
**Access:** Roles 1, 2, 4, 5, 7, 9, 10, 12 (varies by sub-page — see individual sections)

Every procurement record is interconnected. A Purchase Request links to SKUs, which link to an RFQ, which links to an MR, which links to a Gate Entry, which links to an Invoice, which links to a Payment. This chain provides a full audit trail for every rupee spent.

---

## 2. Full Procurement Lifecycle

```
[Team member identifies material need]
              │
              ▼
    ┌─────────────────────┐
    │  Purchase Request   │  ← PR: lists SKUs + quantities needed
    │        (PR)         │
    └──────────┬──────────┘
               │
               ▼
    ┌─────────────────────┐
    │ Request for Quote   │  ← RFQ: sent to vendor(s) for pricing
    │        (RFQ)        │
    └──────────┬──────────┘
               │
               ▼
    ┌─────────────────────┐
    │Material Requisition │  ← MR / PO-REQ: consolidates vendor + amount + terms
    │     (MR / PO)       │
    └──────────┬──────────┘
               │ PO Released (document uploaded to OneDrive, vendor informed)
               ▼
    ┌─────────────────────┐
    │     Gate Entry      │  ← Goods arrive at facility; parcel logged
    └──────────┬──────────┘
               │
               ├── Physical invoice checked
               ├── QC Batches created (pass / fail per SKU)
               ├── GRN number assigned
               └── Challan flow (if applicable)
               │
               ▼
    ┌─────────────────────┐
    │  Invoice Processing │  ← Invoice uploaded, verified, and approved
    └──────────┬──────────┘
               │
               ▼
    ┌─────────────────────┐
    │  Purchase Booking   │  ← Final booking reference recorded
    └──────────┬──────────┘
               │
               ▼
    ┌─────────────────────┐
    │      Payment        │  ← Advance or final payment; UTR recorded; status = Paid
    └─────────────────────┘
```

---

## 3. Procurement Overview Page

**URL:** `/procurement/overview`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

A decision-support dashboard that surfaces the health of the procurement pipeline at a glance. It shows:

- SLA tracking across all active procurement records
- Gate entry bottlenecks — which entries are stuck and at which stage
- Stage-wise progress for open PRs, MRs, Gate Entries
- Personnel assignments and accountability per stage

**Data source:** `GET /procurement/dashboard/*`

---

## 4. Purchase Requests (PRs)

**URL:** `/procurement/prs`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

### What It Is

A Purchase Request (PR) is the starting point of every procurement. It is raised when a department identifies a material need. A PR captures which SKUs are needed, in what quantity, by what date, and why.

### What the Page Shows

- Paginated, searchable list of all PRs across three tabs: **New**, **Approved**, and **Closed**
- Per-PR pipeline status indicators: PR Reviewed, PR Approved, RFQ Raised, PO Raised, PO Released
- **URGENT** priority badges for priority-flagged PRs
- PR lifecycle dialog showing timestamps for every stage

### Actions Available

| Action | Who Can Perform | Description |
|---|---|---|
| Create PR | Roles 1, 2, 5, 7, 9 | Add a new PR with SKU list, quantities, delivery dates, type, department, and reason |
| Edit PR | Roles 1, 2, 7 | Modify a PR's metadata or SKU list |
| View PR lifecycle | All with page access | See a timeline of every stage with timestamps |
| Mark priority | Roles 1, 7 | Flag a PR as urgent — cascades to linked MRs |

### PR Form Fields

| Field | Description |
|---|---|
| SKUs (line items) | One or more products with quantity and required delivery date |
| Type | Procurement type (e.g., Direct, Indirect) — from `MRType` lookup |
| Department | Requesting department — from `MRDepartment` lookup |
| Reason | Why it's needed — from `MRReason` lookup |
| Is Priority | Urgent flag — surfaced prominently on MR and Gate Entry views |

### Data Sources

- List: `GET /procurement/pr/` (paginated with `limit`, `offset`, `search`, `is_new` params)
- Create: `POST /procurement/pr/`
- Edit: `PATCH /procurement/pr/`
- SKU line items: `sku_pr_bifurcation` table — links each SKU + quantity to the PR

---

## 5. Requests for Quotation (RFQs)

**URL:** `/procurement/rfqs`
**Access:** Roles 1, 2, 7

### What It Is

An RFQ is raised when a vendor needs to be asked to quote a price for one or more SKUs from a PR. The vendor receives a link or notification to submit their rates.

### What the Page Shows

- List of all RFQs with vendor name, due date, and SKU count
- Status of vendor's quote submission

### Actions Available

| Action | Description |
|---|---|
| Create RFQ | Select vendor, set due date, add SKUs with suggested rates drawn from the linked PR |
| Edit RFQ | Add or remove SKUs, update suggested rates |
| Record vendor response | Fill in the vendor's submitted rates per SKU via `sku_vendor_rfq_bifurcation` |

### Data Sources

- `GET/POST/PATCH /procurement/rfq/`
- `GET/POST /procurement/sku-rfq-bifurcation/`
- `GET/POST /procurement/sku-vendor-rfq-bifurcation/` (vendor's quoted rates)

---

## 6. Material Requisitions / PO-REQs (MRs)

**URL:** `/procurement/mrs`
**Access:** Roles 1, 2, 7, 10

### What It Is

A Material Requisition (MR), also referred to as a PO-REQ, consolidates one or more PRs into a formal purchase instruction to a vendor. Once created, the MR leads to the generation of a Purchase Order (PO) document.

### What the Page Shows

Two tabs:
- **New MRs** — vendor has not yet been informed
- **All MRs** — all MRs including vendor-informed ones

Each row shows: Vendor name, total amount, PO number, purchase state, linked SKUs, and priority indicators from the source PRs.

### Actions Available

| Action | Who Can Perform | Description |
|---|---|---|
| Create MR | Roles 1, 2, 7 | Select vendor, set amount, payment terms, due date, and link SKU rows from PRs |
| Edit MR | Roles 1, 2, 7 | Add/remove SKU rows, update amounts, upload PO document link |
| Upload PO Document | Roles 1, 2, 7 | Attach the PO PDF via OneDrive link (`po_drive_id`) |
| Mark Vendor Informed | Roles 1, 2, 7 | Sets `vendor_informed = true`; moves MR to the All tab |
| Add MR Remarks | Roles 1, 2, 7, 10 | Add notes to an MR |
| View bifurcations | All with page access | View SKU breakdown, amount breakdown, and extra charges |

### MR Form Fields

| Field | Description |
|---|---|
| Vendor | FK to a registered vendor user |
| Total Amount | Total PO value |
| Payment Terms | Advance percentage, final payment terms |
| PO Due Date | Expected delivery date |
| PO Number | Assigned once PO document is generated |
| PO Drive ID | OneDrive file ID for the PO document |
| Amount Bifurcation | Line-by-line cost breakdown (type: Percentage or Amount) |
| Extra Charges | Additional charges like freight, taxes |
| Advance Split | Pre-payment milestones with percentages and due dates |

### Background Processing

When an MR is created or updated, a background thread is spawned to:
1. Generate the MR PDF.
2. Upload it to the configured OneDrive folder.
3. Send an email notification to stakeholders via SMTP.

This happens asynchronously so the API returns immediately and the user is not left waiting.

### Data Sources

- `GET/POST/PATCH /procurement/mr/`
- `GET/POST /procurement/sku-pr-bifurcation/`
- `GET/POST /procurement/amount-bifurcation/`
- `GET/POST /procurement/extra-charges-bifurcation/`

---

## 7. Open Purchase Orders (OPR)

**URL:** `/procurement/add-new-purchse-order`
**Access:** Roles 1, 2, 4, 7, 10

### What It Is

Open Purchase Orders are imported from the external ERP system (Vinculum / Tally) and represent orders that have been placed with vendors but whose goods have not yet been received in full.

### What the Page Shows

A table of all open PO line items with:
- Order number and item name
- Party (vendor) name
- Ordered quantity, delivered quantity, balance remaining
- Due date and overdue status
- Actionable date — the next expected action date
- Remarks added by the team

### Actions Available

| Action | Description |
|---|---|
| Add remark | Attach a note to a specific PO line item |
| Set actionable date | Record the next follow-up date |
| Mark open/closed | Toggle PO line item between open and closed |

### Data Sources

- `GET/POST/PATCH /procurement/opr/`
- Model: `OpenPurchaseOrder` (composite PK: `order_number` + `item_name`)

---

## 8. Gate Entry & Inward Processing

**URL:** `/procurement/process`
**Access:** Roles 1, 2, 4, 7, 12

### What It Is

Gate Entry is the physical receiving process. Every time goods arrive at the facility — whether from a vendor, as a free sample, as job work, or as a document delivery — a Gate Entry record is created. This page manages the entire inward pipeline.

### What the Page Shows

Tab-grouped entries by stage:

| Tab | Description |
|---|---|
| Parcel Identification Pending | Received but SKUs not yet identified |
| GRN Pending | SKUs identified, GRN number not yet assigned |
| QC Pending | GRN done, quality check not yet started/completed |
| Invoice Pending | QC passed, physical invoice not yet verified or uploaded |
| Purchase Booking Pending | Invoice approved, final purchase booking not yet done |
| Closed | Fully processed |

Each entry shows full stage status: Invoice Status, GRN Status, QC Status, Purchase Booking Status, and QC pass/fail quantities.

### Gate Entry Process Flow

```
Goods arrive at gate
        │
        ▼
Create Gate Entry
(gate_entry_no, parcel_name, no_of_packets, bill_no, process_type)
        │
        ▼
Identify SKUs on arrival
(link SKUs to the gate entry record)
        │
        ▼
Physical invoice received?
  ├── Yes → Mark is_physical_invoice_checked = true
  └── Challan flow? → is_challan_flow = true (invoice arrives separately later)
        │
        ▼
Is QC required? (is_qc_required)
  ├── Yes → Create QC Batch
  │         For each SKU: record received_qty, passed_qty, failed_qty
  │         Mark qc_completed = true when done
  └── No  → Skip to GRN
        │
        ▼
GRN Number assigned (grn_number field)
        │
        ▼
Invoice uploaded → Invoice record created → Approved
        │
        ▼
Purchase Booking completed
(purchase_booking_ref_number and purchase_booking_date set)
        │
        ▼
Status → Closed
```

### Gate Entry Types

| Process Type | Description |
|---|---|
| `purchase_goods` | Standard purchase — full pipeline applies |
| `document` | Document delivery — no QC or GRN needed |
| `free_sample` | Sample from vendor — simplified flow |
| `job_work` | Goods sent out for processing and returned |

### Actions Available

| Action | Description |
|---|---|
| Create Gate Entry | Enter gate no, parcel name, packets, bill number, process type |
| Identify SKUs | Link SKUs to the gate entry on arrival |
| Mark invoice checked | Confirm the physical invoice has been verified |
| Upload challan | If challan flow, attach challan document |
| Initiate QC Batch | Start quality control — record pass/fail per SKU |
| Record GRN | Enter GRN number once goods are accepted |
| Link to Purchase List | For provisional vendor inward flow, link to a Purchase List |
| Mark purchase booking | Record the final booking reference number |

### QC Batch Details

Each QC batch (`qc_batches` table) contains:
- Reference to the Gate Entry
- One or more `qc_batch_items` — one per SKU, recording `received_qty`, `passed_qty`, `failed_qty`

### Data Sources

- `GET/POST/PATCH /procurement/gate-entry/`
- `GET/POST /procurement/qc-batch/`
- `GET/POST /procurement/qc-batch-items/`

---

## 9. Automated PO Document Validation (OCR Engine)

When a PO document (PDF) is uploaded against an MR, the system does not simply store the file. It runs an **automated validation pipeline** that extracts the PO number and vendor name from the PDF and cross-checks them against what is recorded in the MR. This prevents wrong documents from being attached to an MR and creates an audit trail for every upload.

### How It Works — Multi-Stage Extraction

The function `extract_po_and_vendor_from_pdf()` in `server/core/apis/procurement/mr.py` runs two extraction stages in sequence:

**Stage 1 — Digital Text Extraction (fast path)**

Uses `pypdf` to read text directly from the PDF without any OCR binaries. If the PO document was generated digitally (typed, not scanned), this is instant and sufficient.

```
Upload PO PDF
      │
      ▼
pypdf reads all pages → extracts raw text
      │
      ▼
Regex: extract PO number (pattern: PO/G/26-27/OCT011 or G/26-27/OCT011)
       extract supplier name (named entity extraction)
      │
  Both found? → Stage 2 skipped entirely
  Missing one? → Fall through to OCR
```

**Stage 2 — OCR Fallback (for scanned / image-based PDFs)**

If digital extraction did not yield both fields, the system converts the first page of the PDF to a grayscale image and applies Tesseract OCR — but only on **precisely cropped regions**:

| Region | Crop coordinates | What it reads |
|---|---|---|
| Voucher / PO Number area | Top-right: 45%–92% width, 4%–18% height | PO reference number |
| Supplier / Vendor area | Top-left: 4%–48% width, 20%–35% height | Vendor / bill-from name |

Cropping prevents noise from the rest of the document from interfering with OCR accuracy.

**PDF-to-image rendering strategy (two fallbacks):**
1. `pypdfium2` — renders PDF to image natively, zero external binary requirement. Preferred.
2. `pdf2image` + Poppler — fallback if `pypdfium2` is unavailable. Poppler path read from `POPPLERPATH` env variable.

Tesseract binary path is resolved from `TESSERACTPATH` env variable, or auto-discovered from 4 default Windows install locations if not set.

After extraction, images and crops are explicitly freed from memory using `gc.collect()` to prevent memory leaks in long-running Gunicorn workers.

### Validation Outcomes

After extraction, the system compares the extracted values against the MR's recorded `po_number` and vendor name. There are **five possible outcomes**:

| Outcome | Condition | HTTP Response |
|---|---|---|
| **Auto-accepted** | PO number AND vendor name both match exactly | `200` — proceeds silently, file is saved |
| **Hard blocked** | High-confidence extraction, but one or both fields clearly mismatch | `400` — returns exact diff (expected vs found); regular users cannot proceed |
| **Needs confirmation** | Partial mismatch or low-confidence extraction (fields too short, suspect) | `409` — returns extracted vs expected; requires `force_submit: true` to proceed |
| **Missing fields** | Extraction failed to produce one or both fields | `409` — returns partial data; Admin/Dev can override |
| **Force submit** | `force_submit: true` sent by Admin (Role 1) or Dev (Role 7) | Bypasses all blocks; regular users receive `403` if they attempt this |

### Partial Vendor Name Matching

Real vendor names in documents often differ slightly from what is stored in the database — "ABC LLP" vs "ABC PRIVATE LIMITED", or "XYZ TEXTILES" vs "XYZ TEXTILES PVT LTD". The `is_partial_vendor_match()` function handles these cases:

- Checks if the **first word** of both names matches (brand name match)
- Checks if the **last word** of both names matches (entity suffix: LLP, PVT, MSME)
- If either matches, the vendor is considered a partial match and the block is softened to a `needs_confirmation` response rather than a hard block

### Environment Variables Required

| Variable | Purpose |
|---|---|
| `TESSERACTPATH` | Full path to the `tesseract.exe` binary. Auto-discovered from default Windows paths if not set. |
| `POPPLERPATH` | Full path to the Poppler `bin/` directory. Only needed if `pypdfium2` is unavailable. |

### Where This Runs

This validation runs inside the **MR PO upload endpoint** — triggered when a user uploads a PO document to an existing MR record. It is not a background job; it runs synchronously during the upload request and returns the validation result (or confirmation prompt) immediately to the frontend.

---

## 10. Invoice Management

**URL:** `/procurement/invoice`
**Access:** Roles 1, 2, 7

### What It Is

Invoice records are created when a vendor's physical invoice is uploaded against an MR. This step bridges the Gate Entry and Payment stages.

### Actions Available

| Action | Description |
|---|---|
| View invoices | Browse by MR or by vendor |
| Upload invoice image | Attach scanned invoice to a Gate Entry/MR |
| Approve invoice | Mark invoice as verified and approved |
| Reject invoice | Reject with reason |

### Data Sources

- `GET/POST/PATCH /procurement/invoice/`
- `GET/POST /procurement/po_processing_invoice/`

---

## 10. Payments

**URL:** `/procurement/pay`
**Access:** Roles 1, 2, 7, 10

### What It Is

The Payments page manages all financial disbursements against MRs — both advance payments (pre-delivery milestones) and final purchase booking payments.

### What the Page Shows

Two sections:

**Advance Payments:** Pre-delivery milestone payments linked to MR advance split records.

**Purchase Booking Payments:** Final payments after goods are received, QC passed, and invoice approved.

Each payment record shows: Party name, amount, due date, payment status (Pending / Paid), and UTR number.

### Actions Available

| Action | Description |
|---|---|
| Add payment | Create a new payment record against an MR |
| Mark as Paid | Record the payment with UTR number |
| Approve payment | Finance approval step before disbursement |

### Data Sources

- `GET/POST/PATCH /procurement/payments/`
- Model: `payments` table with `type` field: `Advance` or `PurchaseBooking`

---

## 11. Procurement Configuration (Lookup Data)

The following lookup tables power the dropdowns across all procurement forms. They are managed from the **Update Data** section on the Home Page (Admin/Dev only).

| Lookup | API Endpoint | Used In |
|---|---|---|
| MR Types | `/procurement/mr-type/` | PR creation, MR creation |
| MR Departments | `/procurement/mr-department/` | PR creation |
| MR Reasons | `/procurement/mr-reason/` | PR creation |
| MR Locations | `/procurement/mr-location/` | Purchase List creation |

---

## 12. Key Database Relationships

```
PR (Purchase Request)
 └── sku_pr_bifurcation  ──► Product (SKU)
      └── sku_rfq_bifurcation  ──► RFQ
           └── sku_vendor_rfq_bifurcation  (vendor's quoted rate)
      └── sku_pr_bifurcation.mrid  ──► MR (Material Requisition)
           └── amount_bifurcation  (cost breakdown)
           └── extra_charges_bifurcation  (freight, taxes)
           └── po_advance  (advance milestones)
           └── invoice  ──► payments

MR.vendor_code  ──► User (Vendor)
Gate Entry  ──► MR (via po_number link)
Gate Entry  ──► qc_batches  ──► qc_batch_items
Gate Entry  ──► purchase_list  (if provisional vendor inward)
```

---

## 13. Workflow Diagram

```mermaid
graph TD
    A[Team Member] -->|Identifies Need| B[Create PR]
    B -->|Select SKUs + Qty| C[PR Created]
    C -->|Optional| D[Create RFQ]
    D -->|Vendor Quotes| E[Rates Recorded]
    C --> F[Create MR]
    E --> F
    F -->|PO Document Uploaded| G[PO Released to Vendor]
    G -->|Goods Delivered| H[Gate Entry Created]
    H --> I{QC Required?}
    I -->|Yes| J[QC Batch — Pass/Fail per SKU]
    I -->|No| K[GRN Assigned]
    J --> K
    K --> L[Invoice Uploaded & Approved]
    L --> M[Purchase Booking Recorded]
    M --> N[Payment Released]
    N -->|UTR Recorded| O[Status: Paid — Closed]
```

---

## 14. Sequence Diagram — Creating an MR

```mermaid
sequenceDiagram
    actor User
    participant UI as Next.js Frontend
    participant API as Flask API
    participant DB as PostgreSQL
    participant OD as OneDrive
    participant Mail as SMTP

    User->>UI: Fills Add MR Form
    UI->>UI: Zod validates payload
    UI->>API: POST /procurement/mr/
    API->>API: @check_jwt + @role_required
    API->>DB: Validate vendor, SKUs, foreign keys
    API->>DB: INSERT MR record
    API->>DB: INSERT sku_pr_bifurcation rows
    API->>DB: INSERT amount_bifurcation rows
    DB-->>API: Returns mr.id
    API->>API: Spawn background thread
    API-->>UI: 200 OK (MR object)
    UI-->>User: Success toast shown

    rect rgb(220,220,220)
        Note over API,Mail: Background Thread (async)
        API->>OD: Upload MR PDF
        OD-->>API: Shared link URL
        API->>Mail: Send email with link to stakeholders
    end
```

---

## 15. API Reference — Procurement

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/procurement/pr/` | 1,2,3,4,5,7,9,10 | Paginated PR list. Params: `limit`, `offset`, `search`, `is_new` |
| `POST` | `/procurement/pr/` | 1,2,5,7,9 | Create new PR with SKU bifurcation |
| `PATCH` | `/procurement/pr/` | 1,2,7 | Edit a PR |
| `GET` | `/procurement/rfq/` | 1,2,7 | All RFQs |
| `POST` | `/procurement/rfq/` | 1,2,7 | Create RFQ |
| `PATCH` | `/procurement/rfq/` | 1,2,7 | Edit RFQ |
| `GET` | `/procurement/mr/` | 1,2,7,10 | All MRs (new and informed) |
| `POST` | `/procurement/mr/` | 1,2,7 | Create MR |
| `PATCH` | `/procurement/mr/` | 1,2,7 | Edit MR |
| `GET` | `/procurement/gate-entry/` | 1,2,4,7,12 | All gate entries |
| `POST` | `/procurement/gate-entry/` | 1,2,4,7,12 | Create gate entry |
| `PATCH` | `/procurement/gate-entry/` | 1,2,4,7,12 | Update gate entry status or fields |
| `GET` | `/procurement/qc-batch/` | 1,2,4,7 | QC batches |
| `POST` | `/procurement/qc-batch/` | 1,2,4,7 | Create QC batch |
| `PATCH` | `/procurement/qc-batch/` | 1,2,4,7 | Update QC batch items |
| `GET` | `/procurement/invoice/` | 1,2,7 | Invoices |
| `POST` | `/procurement/invoice/` | 1,2,7 | Upload/create invoice |
| `PATCH` | `/procurement/invoice/` | 1,2,7 | Approve/reject invoice |
| `GET` | `/procurement/payments/` | 1,2,7,10 | All payments |
| `POST` | `/procurement/payments/` | 1,2,7,10 | Record payment |
| `PATCH` | `/procurement/payments/` | 1,2,7,10 | Update payment (mark paid, add UTR) |
| `GET` | `/procurement/opr/` | 1,2,4,7,10 | Open purchase orders (ERP import) |
| `POST` | `/procurement/opr/` | 1,2,7 | Add/update open PO remarks |
| `PATCH` | `/procurement/opr/` | 1,2,7 | Set actionable date, mark open/closed |
| `GET` | `/procurement/dashboard/` | 1,2,3,4,5,7,9,10 | Procurement pipeline health dashboard |
| `GET` | `/procurement/mr-type/` | All authenticated | MR type lookup list |
| `GET` | `/procurement/mr-department/` | All authenticated | Department lookup list |
| `GET` | `/procurement/mr-reason/` | All authenticated | Reason lookup list |
| `GET` | `/procurement/mr-location/` | All authenticated | Location lookup list |
