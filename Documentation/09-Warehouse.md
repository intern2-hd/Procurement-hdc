# Warehouse Module

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. Overview

The Warehouse Module manages all physical stock operations within the Hair Drama facility — receiving inbound goods (via Gate Entry in the Procurement module), quality checking and packing outbound orders, generating shipment manifests, and handling order status enquiries.

Warehouse staff interact primarily with the packing and manifest workflows. The module is tightly coupled with Procurement (Gate Entry creates inventory) and Project House (Pendency orders drive picking and packing).

**URL prefix:** `/warehouse`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

---

## 2. Sub-pages at a Glance

| Sub-page | URL | Purpose |
|---|---|---|
| Manifest | `/warehouse/manifest` | Outgoing shipment manifests |
| QC & Pack | `/warehouse/qc-pack` | Quality check and packing for outgoing orders |
| Enquiry | `/warehouse/enquiry` | Order status look-up |
| Pick | `/warehouse/pick` | Picking operations for warehouse staff |

---

## 3. QC & Pack

**URL:** `/warehouse/qc-pack`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

### What It Is

The QC & Pack page is the primary daily workflow for warehouse packers. They use it to verify that items picked from shelves match the order details, and then to generate platform-specific shipping labels.

### What It Shows

- List of orders awaiting packing
- Per-order: items expected, items scanned/verified, and packing status
- Visual feedback as items move from "Pending" to "Packed" (animated transitions using Framer Motion)

### Packing Workflow

```
Order arrives in packing queue
              │
              ▼
Packer scans item barcode
              │
              ▼
System checks: scanned item vs expected order item
              │
         ┌────┴────────────────────┐
         │                         │
    Item matches               Item mismatch
         │                         │
    Item checked off           Error shown
    from order list            (audio alert / red screen)
         │
         ▼ (all items verified)
Print shipping label
    │
    ├── Amazon: Amazon-format label (amazonPrintLabel.tsx)
    └── Blinkit: Blinkit-format label (blinkitPrintLabelDialog.tsx)
              │
              ▼
    Order marked as Packed
```

### Platform-Specific Label Printing

Different sales platforms require different label formats. The system supports:

| Platform | Label Type | Component |
|---|---|---|
| Amazon | Amazon fulfillment label format | `amazonPrintLabel.tsx` |
| Blinkit | Blinkit-specific label with item details | `blinkitPrintLabelDialog.tsx` |
| Generic | Standard barcode label | `print-label-dialog.tsx` |

Labels are generated using the browser's native print dialog. The system renders the label in a printable format and triggers the print dialog automatically.

### Actions Available

| Action | Description |
|---|---|
| Scan / verify item | Confirm an item against the order |
| Print label | Generate and print a platform-specific shipping label |
| Mark order packed | Close out the order once all items are verified |
| Flag discrepancy | If an item is wrong or missing, create a gap ticket (links to Issues module) |

### Data Sources

- `GET/POST /warehouse/packing/`

---

## 4. Manifest

**URL:** `/warehouse/manifest`
**Access:** Roles 1, 2, 3, 4, 5, 7, 9, 10

### What It Is

A manifest is a consolidated outgoing shipment record — a list of all orders handed off to a carrier or delivery partner in a single dispatch run. Manifests are generated when a batch of packed orders is ready to leave the facility.

### What It Shows

- All active and historical manifests
- Per-manifest: carrier/delivery partner, total order count, items, dispatch date, and status
- Drill-down into each manifest to see individual orders

### Actions Available

| Action | Description |
|---|---|
| Generate manifest | Create a new manifest and add packed orders to it |
| Finalize manifest | Close the manifest and mark it as dispatched |
| Print manifest | Generate a printable manifest document |
| View manifest | Review all orders in a manifest |

---

## 5. Enquiry

**URL:** `/warehouse/enquiry`
**Access:** Roles 1, 2, 3, 4, 5, 7, 8, 9, 10, 11

### What It Is

The Enquiry page provides a simple order status look-up interface. Any team member (including those without deep warehouse access) can search for a specific order and see its current status — whether it is pending, packed, dispatched, or delivered.

### What It Shows

- Search by order ID, customer name, or SKU
- Order status: Pending / Picked / QC Checked / Packed / Manifested / Dispatched
- Linked manifest details (if dispatched)

---

## 6. Pick

**URL:** `/warehouse/pick`
**Access:** Roles 1, 2, 4, 7

### What It Is

The picking page assists warehouse staff in locating and gathering items from the storage area for a batch of orders. A pick list tells the staff exactly which items to collect from which bin locations.

### What It Shows

- Active pick lists with items to collect
- Bin location for each item
- Checkbox to mark items as picked

---

## 7. Inventory Management

While the Warehouse module handles physical operations, inventory levels (available stock) are visible across the system and are updated through several mechanisms:

| Event | Effect on Inventory |
|---|---|
| Gate Entry + QC Passed | Increases available stock for received SKUs |
| Production Task Completed | Increases finished goods stock; decreases raw material stock according to BOM |
| Order Packed and Dispatched | Decreases available stock for dispatched SKUs |
| Vinculum Stock Sync | Overwrites available stock from external ERP data |

---

## 8. Cycle Count

The warehouse supports periodic **cycle counts** — physical inventory audits where staff count actual stock in a location and compare against the system record.

### What It Is

A cycle count is initiated by a warehouse manager. Staff physically count items in a location, scan or enter the quantities, and the system identifies discrepancies between the physical count and the system's recorded stock.

### Gap Ticket Creation

If a discrepancy is found during a cycle count or during the packing process (wrong item received, item missing), staff can create a **Gap Ticket** using the `GapTicketCreatorModal.tsx` component. The gap ticket is routed to the Issues module for investigation and resolution.

---

## 9. Key Database Tables

| Table | Purpose |
|---|---|
| `Packing` | Packing records per order |
| `Manifest` | Shipment manifests |
| `CycleCount` | Cycle count audit records |
| `PickList` | Pick list items for warehouse orders |
| `Inventory` | Stock levels per SKU per location |

---

## 10. Workflow Diagram

```mermaid
graph TD
    A[Goods Arrive] -->|Gate Entry + QC| B[Stock Added to Inventory]
    B --> C[Order Received from Platform]
    C --> D[Generate Pick List]
    D --> E[Picker scans bin and item]
    E --> F[QC & Pack Station]
    F --> G{Item correct?}
    G -->|Yes| H[Item verified and checked off]
    G -->|No| I[Flag discrepancy → Gap Ticket]
    H --> J{All items packed?}
    J -->|No| F
    J -->|Yes| K[Print Platform-Specific Label]
    K --> L[Add to Manifest]
    L --> M[Dispatch - Manifest Finalized]

    N[Warehouse Manager] -->|Periodic| O[Initiate Cycle Count]
    O --> P[Staff counts physical stock]
    P --> Q{Discrepancy?}
    Q -->|Yes| I
    Q -->|No| R[Count confirmed - no action]
```

---

## 11. Sequence Diagram — Packing an Order

```mermaid
sequenceDiagram
    actor Packer
    participant UI as Next.js QC-Pack Page
    participant API as Flask API
    participant DB as PostgreSQL

    Packer->>UI: Opens /warehouse/qc-pack
    UI->>API: GET /warehouse/packing/ (pending orders)
    API->>DB: Query unpacked order list
    DB-->>API: Orders array
    API-->>UI: 200 OK
    UI-->>Packer: Shows order queue

    Packer->>UI: Scans item barcode
    UI->>API: POST /warehouse/packing/verify {item_barcode, order_id}
    API->>DB: Check scanned item vs expected order items
    alt Item matches
        DB-->>API: Verified
        API-->>UI: 200 OK
        UI->>UI: Framer Motion: item moves to Packed list
    else Item mismatch
        API-->>UI: 400 (wrong item)
        UI-->>Packer: Audio alert + red screen
    end

    Packer->>UI: All items verified → Print Label
    UI->>UI: Open platform label component
    UI->>Packer: Browser print dialog triggers
    Packer->>UI: Mark order as Packed
    UI->>API: PATCH /warehouse/packing/ {order_id, status: packed}
    API->>DB: Update packing status
    DB-->>API: Success
    API-->>UI: 200 OK
```

---

## 12. API Reference — Warehouse

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/warehouse/packing/` | 1,2,3,4,5,7,9,10 | Pending packing orders |
| `POST` | `/warehouse/packing/verify` | 1,2,4,7 | Verify scanned item against order |
| `PATCH` | `/warehouse/packing/` | 1,2,4,7 | Update packing status |
| `GET` | `/warehouse/manifest/` | 1,2,3,4,5,7,9,10 | All manifests |
| `POST` | `/warehouse/manifest/` | 1,2,4,7 | Create manifest |
| `PATCH` | `/warehouse/manifest/` | 1,2,4,7 | Finalize / update manifest |
| `GET` | `/warehouse/cycle-count/` | 1,2,4,7 | Cycle count records |
| `POST` | `/warehouse/cycle-count/` | 1,2,4,7 | Create cycle count |
| `GET` | `/procurement/inventory/` | 1,2,3,4,5,7,9,10 | Current inventory levels |
