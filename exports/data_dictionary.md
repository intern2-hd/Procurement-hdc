# Data Dictionary: Closed Purchase-Goods Gate-Entries Extract

| Column Name | Snowflake Type | Target Meaning | Source System Table & Column | Example Value |
| :--- | :--- | :--- | :--- | :--- |
| `gate_entry_no` | `VARCHAR(50)` | Unique gate entry sequence number | `gate_entries.gate_entry_no` | `'GI-A-2614'` |
| `gate_entry_date` | `TIMESTAMP_TZ` | Timestamp when goods arrived at warehouse gate (UTC+05:30) | `gate_entries.in_time` | `'2026-07-13T12:09:00+05:30'` |
| `entry_type` | `VARCHAR(50)` | Material entry classification (Filtered: purchase_goods) | `gate_entries.process_type` | `'purchase_goods'` |
| `status` | `VARCHAR(50)` | Terminal status of the gate entry | `gate_entries.status` | `'closed'` |
| `closed_at` | `TIMESTAMP_TZ` | Timestamp when gate entry / purchase booking was completed | `gate_entries.closed_at` | `'2026-08-10T11:57:05+05:30'` |
| `vehicle_no` | `VARCHAR(100)` | Vehicle registration number (Field not stored in ERP) | `NULL` | `NULL` |
| `invoice_no` | `VARCHAR(100)` | Vendor invoice / bill number | `gate_entries.bill_no` | `'TLC-009'` |
| `invoice_date` | `DATE` | Date of invoice submission / receipt | `COALESCE(po_invoice.created_at, gate_entries.in_time)` | `'2026-07-13'` |
| `invoice_amount_inr` | `NUMBER(18,2)` | Total value of the invoice in INR | `SUM(identified_items.total_amount)` | `22970.00` |
| `grn_no` | `VARCHAR(200)` | Goods Receipt Note reference number | `gate_entries.grn_number` | `'GRN/26-27/JUL/062'` |
| `grn_date` | `DATE` | Date Goods Receipt Note was generated | `COALESCE(po_invoice.grn_date, gate_entries.grn_done_at)` | `'2026-07-13'` |
| `vendor_code` | `VARCHAR(50)` | Vendor master identifier | `mr.vendor_code` / `users.id` | `'431'` |
| `vendor_name` | `VARCHAR(255)` | Registered business name of the vendor | `users.name` / `gate_entries.vendor_name` | `'The Lush Crochet-MSME'` |
| `vendor_gstin` | `VARCHAR(50)` | Vendor GST Identification Number (Not maintained in ERP users) | `NULL` | `NULL` |
| `po_no` | `VARCHAR(100)` | Purchase Order number | `gate_entries.po_number` / `mr.po_number` | `'PO/G/26-27/JUNE032'` |
| `po_date` | `DATE` | Date Purchase Order was created / released | `COALESCE(mr.po_created_date, mr.date)` | `'2026-06-05'` |
| `po_status` | `VARCHAR(50)` | Current status of the Purchase Order | `mr.purchase_state` | `'same'` |
| `po_line_no` | `NUMBER(38,0)` | Line item sequence number on the Purchase Order | `sku_bifurcation.id` | `3333` |
| `po_qty` | `NUMBER(18,3)` | Quantity ordered on the Purchase Order line | `sku_bifurcation.qty` | `100.000` |
| `po_rate_inr` | `NUMBER(18,2)` | Unit purchase rate agreed on the Purchase Order (INR) | `sku_bifurcation.rate` | `200.00` |
| `po_line_amount_inr` | `NUMBER(18,2)` | Total ordered value for the PO line item (`po_qty * po_rate`) | `sku_bifurcation.qty * sku_bifurcation.rate` | `20000.00` |
| `sku_code` | `VARCHAR(100)` | Item SKU master code | `products.sku` | `'RMCCS0049'` |
| `sku_name` | `VARCHAR(255)` | Item master description | `products.name` | `'RM-BROWN-CROCHET HANDMADE-SMALL'` |
| `uom` | `VARCHAR(50)` | Unit of measurement | `products.unit_of_measure` | `'PCS'` |
| `hsn_code` | `VARCHAR(50)` | Harmonized System of Nomenclature code | `hsn_code.code` | `NULL` |
| `received_qty` | `NUMBER(18,3)` | Quantity physically received at warehouse for this SKU line | `gate_entries.identified_items.received_qty` | `46.000` |
| `invoice_qty` | `NUMBER(18,3)` | Quantity billed by vendor on the invoice | `gate_entries.identified_items.qty` | `46.000` |
| `invoice_rate_inr` | `NUMBER(18,2)` | Billed unit rate from vendor invoice | `gate_entries.identified_items.rate` | `200.00` |
| `gst_pct` | `NUMBER(5,2)` | GST percentage applied on this SKU | `sku_bifurcation.tax` / `hsn_code.tax` | `5.00` |
| `line_total_inr` | `NUMBER(18,2)` | Line total billed amount (`received_qty * invoice_rate_inr`) | `identified_items.total_amount` | `9200.00` |
| `batch_no` | `VARCHAR(100)` | QC inspection batch reference sequence | `qc_batches.batch_no` | `'BATCH-GE-1115-1'` |
| `qc_status` | `VARCHAR(50)` | Inspection status (`completed`, `NOT_INSPECTED`, `pending`) | `qc_batches.status` | `'completed'` |
| `qc_date` | `TIMESTAMP_TZ` | Timestamp when QC was completed (UTC+05:30) | `qc_batches.end_time` | `'2026-07-14T11:41:32+05:30'` |
| `qc_inspector` | `VARCHAR(255)` | User who conducted quality check | `users.name` via `qc_batches.created_by` | `'mamta ben'` |
| `sample_qty` | `NUMBER(18,3)` | Quantity inspected in the QC batch | `qc_batch_items.received_qty` | `46.000` |
| `passed_qty` | `NUMBER(18,3)` | Quantity passed quality parameters | `qc_batch_items.passed_qty` | `36.000` |
| `failed_qty` | `NUMBER(18,3)` | Quantity rejected during quality check | `qc_batch_items.failed_qty` | `10.000` |
| `pending_qty` | `NUMBER(18,3)` | Quantity pending inspection | `received_qty - passed - failed` | `0.000` |
| `rejection_reason` | `VARCHAR(1000)` | Notes or reason for quality rejection | `qc_batch_items.item_remarks` | `NULL` |
| `accepted_qty_to_stock` | `NUMBER(18,3)` | Final quantity accepted to stock | `qc_batch_items.passed_qty` | `36.000` |
