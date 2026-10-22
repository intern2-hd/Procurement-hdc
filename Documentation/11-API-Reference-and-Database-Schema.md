# API Reference & Database Schema

> **Version:** 2.0 | **Last Updated:** October 2026

---

## 1. API Conventions

**Production Base URL:** `https://hairdrama-internal.onrender.com`
**Local Base URL:** `http://localhost:8000`

### Authentication

Every protected endpoint requires a JWT in the `Authorization` header:

```
Authorization: Bearer <JWT_TOKEN>
```

Tokens are obtained from any of the four login flows described in `02-Authentication-and-Access-Control.md`. The token encodes `user_id`, `role`, and `exp` (expiry).

### Standard Response Envelope

All API responses follow a consistent JSON structure:

```json
{
  "data": <response_payload>,
  "message": "Success",
  "status": 200
}
```

Error responses follow the same envelope with an appropriate HTTP status code and an error message.

### Pagination

List endpoints that support pagination accept `limit` and `offset` query parameters:

```
GET /procurement/pr/?limit=50&offset=0&search=hairclip
```

### HTTP Status Codes

| Code | Meaning |
|---|---|
| `200` | Success |
| `201` | Created |
| `400` | Bad Request — validation error or missing required field |
| `401` | Unauthorized — missing or invalid JWT |
| `403` | Forbidden — valid JWT but insufficient role |
| `404` | Not Found |
| `500` | Internal Server Error — unexpected exception, DB rolled back |

---

## 2. Complete API Reference

### 2.1 Authentication & User Management

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `POST` | `/user/login` | None | Public | Email/phone + password login. Returns JWT. |
| `POST` | `/user/checkjwt` | JWT | All | Validates token. Returns `{ id, email, role }`. |
| `POST` | `/user/magic-link/request` | None | Public | Send magic link to email or WhatsApp. |
| `POST` | `/user/magic-link/verify` | None | Public | Verify magic link token. Returns JWT. |
| `POST` | `/user/vendor/send-otp` | None | Public | Send OTP to vendor's phone number. |
| `POST` | `/user/vendor/verify-otp` | None | Public | Verify OTP. Returns vendor JWT. |
| `POST` | `/user/microsoft/callback` | None | Public | Redeem Entra authorization code. Returns JWT or access request status. |
| `GET` | `/user/list` | JWT | 1,2,3,4,5,7,9 | All internal users. Cached 15 min. |
| `GET` | `/user/vendor/list` | JWT | 1,2,3,4,5,6,7,9 | All vendors. Cached 15 min. |
| `POST` | `/user/create` | JWT | 1, 7 | Create new internal user. |
| `POST` | `/user/vendor/create` | JWT | 1, 7 | Create new vendor account. |
| `PATCH` | `/user/edit` | JWT | 1, 7 | Edit existing user. |
| `GET` | `/user/role/list` | JWT | 1, 7 | List all roles. |
| `GET` | `/user/worker-list` | JWT | 1,2,7,10 | All worker accounts. |
| `GET` | `/user/access-requests` | JWT | Super Admin | List all Entra access requests. |
| `POST` | `/user/access-requests/{id}/approve` | JWT | Super Admin | Approve request with selected role. |
| `POST` | `/user/access-requests/{id}/block` | JWT | Super Admin | Block access request. |
| `GET` | `/healthz` | None | Public | API liveness. Returns `{"status":"healthy"}`. |

---

### 2.2 Procurement

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/procurement/pr/` | JWT | 1,2,3,4,5,7,9,10 | Paginated PR list. Params: `limit`, `offset`, `search`, `is_new` |
| `POST` | `/procurement/pr/` | JWT | 1,2,5,7,9 | Create PR with SKU bifurcation |
| `PATCH` | `/procurement/pr/` | JWT | 1,2,7 | Edit PR |
| `GET` | `/procurement/rfq/` | JWT | 1,2,7 | All RFQs |
| `POST` | `/procurement/rfq/` | JWT | 1,2,7 | Create RFQ |
| `PATCH` | `/procurement/rfq/` | JWT | 1,2,7 | Edit RFQ |
| `GET` | `/procurement/sku-rfq-bifurcation/` | JWT | 1,2,7 | SKUs linked to an RFQ |
| `POST` | `/procurement/sku-rfq-bifurcation/` | JWT | 1,2,7 | Add SKU to RFQ |
| `GET` | `/procurement/sku-vendor-rfq-bifurcation/` | JWT | 1,2,6,7 | Vendor's quoted rates |
| `POST` | `/procurement/sku-vendor-rfq-bifurcation/` | JWT | 1,2,6,7 | Submit vendor quote |
| `GET` | `/procurement/mr/` | JWT | 1,2,7,10 | All MRs |
| `POST` | `/procurement/mr/` | JWT | 1,2,7 | Create MR |
| `PATCH` | `/procurement/mr/` | JWT | 1,2,7 | Edit MR |
| `GET` | `/procurement/sku-pr-bifurcation/` | JWT | 1,2,7,10 | SKU-PR links |
| `POST` | `/procurement/sku-pr-bifurcation/` | JWT | 1,2,7 | Add SKU-PR link |
| `GET` | `/procurement/amount-bifurcation/` | JWT | 1,2,7,10 | Amount breakdown per MR |
| `POST` | `/procurement/amount-bifurcation/` | JWT | 1,2,7 | Add amount breakdown |
| `GET` | `/procurement/extra-charges-bifurcation/` | JWT | 1,2,7,10 | Extra charge lines |
| `POST` | `/procurement/extra-charges-bifurcation/` | JWT | 1,2,7 | Add extra charges |
| `GET` | `/procurement/gate-entry/` | JWT | 1,2,4,7,12 | All gate entries |
| `POST` | `/procurement/gate-entry/` | JWT | 1,2,4,7,12 | Create gate entry |
| `PATCH` | `/procurement/gate-entry/` | JWT | 1,2,4,7,12 | Update gate entry |
| `GET` | `/procurement/qc-batch/` | JWT | 1,2,4,7 | QC batches |
| `POST` | `/procurement/qc-batch/` | JWT | 1,2,4,7 | Create QC batch |
| `PATCH` | `/procurement/qc-batch/` | JWT | 1,2,4,7 | Update QC batch items |
| `GET` | `/procurement/invoice/` | JWT | 1,2,7 | All invoices |
| `POST` | `/procurement/invoice/` | JWT | 1,2,7 | Upload/create invoice |
| `PATCH` | `/procurement/invoice/` | JWT | 1,2,7 | Approve/reject invoice |
| `GET` | `/procurement/payments/` | JWT | 1,2,7,10 | All payments |
| `POST` | `/procurement/payments/` | JWT | 1,2,7,10 | Record payment |
| `PATCH` | `/procurement/payments/` | JWT | 1,2,7,10 | Update payment (UTR, mark paid) |
| `GET` | `/procurement/opr/` | JWT | 1,2,4,7,10 | Open purchase orders |
| `POST` | `/procurement/opr/` | JWT | 1,2,7 | Add open PO remark |
| `PATCH` | `/procurement/opr/` | JWT | 1,2,7 | Set actionable date / open/close |
| `GET` | `/procurement/dashboard/` | JWT | 1,2,3,4,5,7,9,10 | Procurement pipeline health |
| `GET` | `/procurement/mr-type/` | JWT | All | MR type lookup |
| `GET` | `/procurement/mr-department/` | JWT | All | Department lookup |
| `GET` | `/procurement/mr-reason/` | JWT | All | Reason lookup |
| `GET` | `/procurement/mr-location/` | JWT | All | Location lookup |

---

### 2.3 Purchase List & Shopping

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/purchase-list/` | JWT | 1,2,4,7,10 | All purchase lists |
| `POST` | `/purchase-list/` | JWT | 1,2,4,7,10 | Create purchase list |
| `GET` | `/purchase-list/{id}` | JWT | 1,2,4,7,10 | List detail with items |
| `PATCH` | `/purchase-list/{id}` | JWT | 1,2,4,7,10 | Update metadata/items (Pending only) |
| `POST` | `/purchase-list/{id}/approve` | JWT | Dev/special | Approve the list |
| `POST` | `/purchase-list/{id}/token` | JWT | 1,2,4,7,10 | Generate shopping token |
| `POST` | `/purchase-list/{id}/complete` | JWT | 1,2,7 | Mark Completed, expire tokens |
| `GET` | `/purchase-list/{id}/transactions` | JWT | 1,2,4,7,10 | All transactions |
| `PATCH` | `/purchase-list/transaction/{id}` | JWT | 1,2,4,7,10 | Edit transaction |
| `POST` | `/purchase-list/raise-prs` | JWT | 1,2,7 | Raise PRs from reviewed transactions |
| `GET` | `/purchase-list/shop/{token}` | **None** | Public | Get list details by token |
| `POST` | `/purchase-list/shop/{token}/submit` | **None** | Public | Submit shopping transaction |

---

### 2.4 Dashboards

| Method | Endpoint | Auth | Roles | Cache | Description |
|---|---|---|---|---|---|
| `GET` | `/api/dashboard/combined/items` | JWT | 1,2,3,7 | 30 min | Combined product metrics |
| `GET` | `/api/dashboard/inventory/items` | JWT | 1,2,3,5,7,10 | 15 min | Inventory dashboard |
| `GET` | `/api/dashboard/profitability/` | JWT | 1,2,3,7,10 | 60 min | Profitability data |
| `GET` | `/api/dashboard/reliability/` | JWT | 1,2,3,7,10 | 60 min | Reliability data |
| `GET` | `/sales/` | JWT | All | 15 min | Sales data by platform |
| `GET` | `/procurement/dashboard/` | JWT | 1,2,3,4,5,7,9,10 | — | Procurement pipeline |

---

### 2.5 Product Master

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/product/` | JWT | All | Full product/SKU list |
| `POST` | `/product/` | JWT | 1,2,4,7 | Create product |
| `PATCH` | `/product/` | JWT | 1,2,4,7 | Edit product |
| `POST` | `/product/image/` | JWT | 1,2,4,7 | Upload product image |
| `POST` | `/product/barcode/bulk-print` | JWT | 1,2,4,7 | Generate bulk label PDF |
| `GET` | `/product/brand/` | JWT | All | All brands |
| `POST` | `/product/brand/` | JWT | 1,2,4,7 | Create brand |
| `GET` | `/product/category/` | JWT | All | All categories |
| `POST` | `/product/category/` | JWT | 1,2,4,7 | Create category |
| `GET` | `/product/category_sub/` | JWT | All | Sub-categories |
| `GET` | `/product/size/` | JWT | All | All sizes |
| `GET` | `/product/fabric/` | JWT | All | All fabrics |
| `GET` | `/product/hsn/` | JWT | All | All HSN codes |
| `GET` | `/product/procurement-type/` | JWT | All | Procurement types |
| `POST` | `/product/bombing` | JWT | 1,2,7 | Create/update BOM |
| `GET` | `/product/tag/` | JWT | All | Product tags |

---

### 2.6 Project House & Pendency

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/project/ticket/` | JWT | 1,2,3,4,5,7,9,10 | All tickets |
| `POST` | `/project/ticket/` | JWT | 1,2,3,4,5,7,9,10 | Create ticket |
| `PATCH` | `/project/ticket/` | JWT | 1,2,3,4,5,7,9,10 | Edit ticket |
| `GET` | `/project/subproject/` | JWT | 1,2,3,4,5,7,9,10 | Sub-projects |
| `POST` | `/project/subproject/` | JWT | 1,2,3,4,5,7,9,10 | Create sub-project |
| `GET` | `/project/socialTicket/` | JWT | 1,2,3,5,7,9 | Social/content tickets |
| `POST` | `/project/socialTicket/` | JWT | 1,2,3,5,7,9 | Create social ticket |
| `GET` | `/project/orders/` | JWT | 1,2,3,5,7,9,10 | Pendency orders |
| `POST` | `/project/blinkit/` | JWT | 1,2,3,7 | Upload Blinkit file |
| `POST` | `/project/amazon/` | JWT | 1,2,3,7 | Upload Amazon file |
| `POST` | `/project/myntra-sjit/` | JWT | 1,2,3,7 | Upload Myntra SJIT file |
| `POST` | `/project/swiggy/` | JWT | 1,2,3,7 | Upload Swiggy file |
| `POST` | `/project/pmn/` | JWT | 1,2,3,7 | Upload PMN file |
| `POST` | `/project/hamleys/` | JWT | 1,2,3,7 | Upload Hamleys file |
| `POST` | `/project/exportOrder/` | JWT | 1,2,3,7 | Upload export orders |
| `POST` | `/project/npd-ticket/` | JWT | 1,2,7 | Create NPD ticket |
| `GET` | `/project/orders/last-stock-upload-time` | JWT | All | Last Vinculum sync time |
| `POST` | `/project/orders/sync-vinculum-stock` | JWT | 1,7 | Trigger Vinculum sync |

---

### 2.7 Production & Workers

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/worker/productionTask/` | JWT | 1,2,3,4,5,7,10 | All production tasks |
| `POST` | `/worker/productionTask/` | JWT | 1,2,7 | Create task |
| `PATCH` | `/worker/productionTask/start/{id}` | JWT | 13 | Worker starts task |
| `PATCH` | `/worker/productionTask/complete/{id}` | JWT | 13 | Worker completes task |
| `GET` | `/worker/taskSessions/` | JWT | 1,2,7 | All task sessions |
| `GET` | `/worker/manufacturing-plan/` | JWT | 1,2,3,4,5,7,10 | Manufacturing plans |
| `POST` | `/worker/manufacturing-plan/` | JWT | 1,2,7 | Create plan entry |
| `PATCH` | `/worker/manufacturing-plan/` | JWT | 1,2,7 | Edit plan entry |
| `GET` | `/worker/production-sla/` | JWT | 1,2,7 | SLA metrics |

---

### 2.8 Warehouse

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/warehouse/packing/` | JWT | 1,2,3,4,5,7,9,10 | Packing queue |
| `POST` | `/warehouse/packing/verify` | JWT | 1,2,4,7 | Verify scanned item |
| `PATCH` | `/warehouse/packing/` | JWT | 1,2,4,7 | Update packing status |
| `GET` | `/warehouse/manifest/` | JWT | 1,2,3,4,5,7,9,10 | All manifests |
| `POST` | `/warehouse/manifest/` | JWT | 1,2,4,7 | Create manifest |
| `PATCH` | `/warehouse/manifest/` | JWT | 1,2,4,7 | Finalize manifest |
| `GET` | `/warehouse/cycle-count/` | JWT | 1,2,4,7 | Cycle count records |
| `POST` | `/warehouse/cycle-count/` | JWT | 1,2,4,7 | Create cycle count |
| `GET` | `/procurement/inventory/` | JWT | 1,2,3,4,5,7,9,10 | Current stock levels |

---

### 2.9 Issues

| Method | Endpoint | Auth | Roles | Description |
|---|---|---|---|---|
| `GET` | `/issues/` | JWT | All | All issues (filterable) |
| `POST` | `/issues/` | JWT | All | Create issue |
| `PATCH` | `/issues/` | JWT | All | Update issue |
| `GET` | `/issues/overview` | JWT | All | Summary stats |

---

## 3. Database Schema

### 3.1 Users & Authentication

**`users`**

| Column | Type | Description |
|---|---|---|
| `id` | Integer PK | Auto-increment |
| `email` | String(255) | Login identifier (optional for vendors) |
| `name` | String(500) | Display name |
| `phone_number` | String(100) | Used for vendor OTP |
| `password` | String(500) | Bcrypt-hashed password (null for vendors) |
| `role` | Integer FK → `user_role.id` | Role assignment |
| `department` | String(100) | Optional department |
| `is_super_admin` | Boolean | Controls Access Requests tab and API access |
| `created_at` | DateTime | IST timestamp |

**`user_role`**

| Column | Type | Description |
|---|---|---|
| `id` | Integer PK | Role ID (1–13) |
| `role` | String(100) | Role name |

**`access_requests`**

| Column | Type | Description |
|---|---|---|
| `id` | Integer PK | Auto-increment |
| `email` | String | Email from Entra identity |
| `display_name` | String | Name from Entra |
| `entra_tenant_id` | String | Microsoft tenant ID |
| `entra_object_id` | String | Microsoft object ID (unique per identity) |
| `status` | Enum | `pending`, `approved`, `blocked` |
| `reviewed_by_id` | Integer FK → User | Super Admin who reviewed |
| `assigned_role_id` | Integer FK → user_role | Role assigned on approval |
| `created_at` | DateTime | When first created |
| `updated_at` | DateTime | When last updated |

---

### 3.2 Procurement

**`pr` (Purchase Request)**

| Column | Description |
|---|---|
| `id` | Primary Key |
| `owner` | FK → User (who raised the PR) |
| `date` | Date of PR creation |
| `is_new` | Boolean — unprocessed flag |
| `is_priority` | Boolean — urgent flag |
| `type` | FK → MRType |
| `department` | FK → MRDepartment |
| `reason` | FK → MRReason |
| `pr_reviewed_by` / `pr_reviewed_date` | Review stage tracking |
| `pr_approved_by` / `pr_approved_date` | Approval stage tracking |

**`mr` (Material Requisition)**

| Column | Description |
|---|---|
| `id` | Primary Key |
| `vendor_code` | FK → User (vendor) |
| `details` | Description |
| `purchase_state` | Current state in PO process |
| `total_amount` | Total value (Float) |
| `po_due_date` | Expected delivery date |
| `po_number` | Assigned PO number |
| `po_drive_id` | OneDrive file ID for PO document |
| `po_released_date` / `po_released_by` | PO release tracking |
| `purchase_booking_ref_number` / `purchase_booking_date` | Final booking tracking |
| `vendor_informed` | Boolean |
| `grn` | Boolean — GRN required flag |

**`rfq` (Request for Quotation)**

| Column | Description |
|---|---|
| `id` | Primary Key |
| `vendor_code` | FK → User (vendor) |
| `owner` | FK → User (internal creator) |
| `due_date` | Deadline for vendor response |

**`sku_pr_bifurcation`** — Links SKUs to a PR

| Column | Description |
|---|---|
| `prid` | FK → PR |
| `skuid` | FK → Product |
| `qty` | Quantity requested |
| `rfqid` | FK → RFQ (once raised) |
| `mrid` | FK → MR (once created) |
| `delivery_date` | Required delivery date |

**`gate_entries`**

| Column | Description |
|---|---|
| `id` | Primary Key |
| `gate_entry_no` | Manual sequence number |
| `parcel_name` | Vendor/parcel identifier |
| `no_of_packets` | Number of packets received |
| `bill_no` | Vendor invoice/bill number |
| `po_number` | Optional link to PO |
| `process_type` | `document`, `free_sample`, `purchase_goods`, `job_work` |
| `status` | Current pipeline stage |
| `is_physical_invoice_checked` | Boolean |
| `is_grn_required` | Boolean |
| `grn_number` | GRN reference |
| `is_challan_flow` | Boolean |
| `is_qc_required` | Boolean |
| `qc_completed` | Boolean |
| `purchase_list_id` | FK → PurchaseList (provisional inward) |

**`qc_batches`** — QC inspection batches per gate entry

**`qc_batch_items`** — Per-SKU pass/fail quantities in a batch

**`invoice`** — Physical invoice linked to an MR

**`po_advance`** — Advance payment milestones per MR

**`payments`** — Payment records (type: `Advance` or `PurchaseBooking`)

---

### 3.3 Purchase List & Shopping

| Table | Description |
|---|---|
| `purchase_lists` | Master list record (status, type, department, reason, location) |
| `purchase_list_items` | Each SKU + quantity in a list |
| `purchase_list_access_tokens` | UUID tokens with expiry per list |
| `purchase_list_transactions` | One transaction per vendor shopping trip (status: `PENDING_REVIEW` → `REVIEWED` → `PR_RAISED` / `INWARDED`) |
| `purchase_list_transaction_items` | Each item in a transaction (qty, rate, UOM, conversion) |
| `provisional_vendors` | Unregistered vendors used during shopping |

---

### 3.4 Product Master

| Table | Description |
|---|---|
| `products` | Core SKU catalog — all attributes, ASP, COP, stock, type |
| `product_daily_metrics` | Daily sales rate per product (drives DRR) |
| `product_preferred_vendors` | Preferred vendors per SKU |
| `product_procurement_types` | Procurement type tags per SKU |
| `product_tags` / `tags` | Collection and owner tags |
| `ProductCategory` / `ProductSubCategory` | Category hierarchy |
| `ProductBrand`, `ProductFabric`, `ProductSize` | Lookup tables |
| `HSN` | HSN tax code lookup |
| `ProductBOM` | BOM — raw material ↔ finished good mappings with quantities |

---

### 3.5 Project, Production & Warehouse

| Table | Description |
|---|---|
| `tickets` | Project/task tickets |
| `sub_projects` | Sub-tasks under tickets |
| `social_tickets` | Content/marketing tickets |
| `production_tasks` | Worker task assignments |
| `task_sessions` | Work session timestamps per task |
| `manufacturing_plan` | Planned production schedule |
| `OpenPurchaseOrder` | ERP-imported PO line items (composite PK: order_number + item_name) |
| `purchase_order_remarks` | Remarks on open PO line items |

---

### 3.6 Issues

| Table | Description |
|---|---|
| `issues` | Issue records — type, reference, description, status, priority, owner, report count |

---

## 4. Key Data Flow Diagrams

### Full Procurement Lifecycle

```
PR ──(sku_pr_bifurcation)──► SKU ──(sku_rfq_bifurcation)──► RFQ
                                                              │
                                         (sku_vendor_rfq_bifurcation)
                                              (vendor rates)
PR ──(sku_pr_bifurcation.mrid)──────────────────────────────► MR
                                                              │
                                                   (amount_bifurcation)
                                                   (extra_charges)
                                                   (po_advance)
                                                              │
                                                         Gate Entry
                                                              │
                                                         QC Batch
                                                              │
                                                          Invoice
                                                              │
                                                         Payments
```

### Purchase List Shopping Flow

```
PurchaseList ──(items)──► Product (SKUs)
     │
     └──(tokens)──► purchase_list_access_tokens
                              │
                           /shop/{token}
                              │
                    PurchaseListTransaction
                              │
                    PurchaseListTransactionItems
                              │
              ┌───────────────┴──────────────────┐
         Registered                          Provisional
         Vendor                              Vendor
              │                                  │
         Raise PR                           Gate Entry
              │                            (purchase_list_id)
     PR → MR pipeline                      Inward flow
```

### Dashboard Data Aggregation

```
products ──────────────────────────────────────────────► Combined Dashboard
product_daily_metrics (avg/max DRR subquery) ──────────►
product_preferred_vendors (count) ─────────────────────►
product_tags + tags (collection) ───────────────────────►
product_procurement_types ─────────────────────────────►
TopSalesData (top sellers view) ───────────────────────►
                                                         Redis Cache (30 min)
                                                                │
                                                         Frontend table
```
