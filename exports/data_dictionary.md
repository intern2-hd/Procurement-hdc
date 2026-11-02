# Data Dictionary: Closed Purchase-Goods Gate-Entries Extract (Enhanced)

| Column Name | Snowflake Type | Target Meaning | Source System Table & Column | Example Value |
| :--- | :--- | :--- | :--- | :--- |
| `gate_entry_no` | `VARCHAR(50)` | Unique gate entry sequence number | `gate_entries.gate_entry_no` | `'GI-A-3066'` |
| `gate_entry_date` | `TIMESTAMP_TZ` | Timestamp when goods arrived at warehouse gate (UTC+05:30) | `gate_entries.in_time` | `'2026-09-23T17:30:42+05:30'` |
| `entry_type` | `VARCHAR(50)` | Material entry classification (Filtered: purchase_goods) | `gate_entries.process_type` | `'purchase_goods'` |
| `status` | `VARCHAR(50)` | Terminal status of the gate entry | `gate_entries.status` | `'closed'` |
| `closed_at` | `TIMESTAMP_TZ` | Timestamp when gate entry / purchase booking was completed | `gate_entries.closed_at` | `'2026-10-12T16:20:44+05:30'` |
| `vehicle_no` | `VARCHAR(100)` | Vehicle registration number (Field not stored in ERP) | `NULL` | `NULL` |
| `vendor_code` | `VARCHAR(50)` | Vendor master identifier | `mr.vendor_code` / `users.id` | `'285'` |
| `vendor_name` | `VARCHAR(255)` | Registered business name of the vendor | `users.name` / `gate_entries.vendor_name` | `'DAYARAM PREMCHAND'` |
| `vendor_gstin` | `VARCHAR(50)` | Vendor GST Identification Number (Not maintained in ERP users) | `NULL` | `NULL` |
| `po_no` | `VARCHAR(100)` | Purchase Order number | `gate_entries.po_number` / `mr.po_number` | `'PO/G/26-27/SEP171'` |
| `po_date` | `DATE` | Date Purchase Order was created / released | `COALESCE(mr.po_created_date, mr.date)` | `'2026-09-28'` |
| `po_type` | `VARCHAR(100)` | PO Type classification (Raw Material, Finished Goods, Packaging, etc.) | `mr_types.name` via `mr.type` | `'Raw Material'` |
| `po_status` | `VARCHAR(50)` | Current status of the Purchase Order | `mr.purchase_state` | `'same'` |
| `po_payment_terms` | `VARCHAR(200)` | Agreed commercial credit/payment terms from PO | `mr.payment_terms` | `'7 DAYS'` |
| `po_line_no` | `NUMBER(38,0)` | Line item sequence number on the Purchase Order | `sku_bifurcation.id` | `4944` |
| `po_sku_code` | `VARCHAR(100)` | Item SKU code agreed on Purchase Order | `products.sku` | `'RFBY0696'` |
| `po_sku_name` | `VARCHAR(255)` | Item master description from Purchase Order | `products.name` | `'RM-BUTTER YELLOW-JAPAN SATIN-RM-FABRIC'` |
| `po_qty` | `NUMBER(18,3)` | Quantity ordered on the Purchase Order line | `sku_bifurcation.qty` | `50.000` |
| `po_rate_inr` | `NUMBER(18,2)` | Unit purchase rate agreed on the Purchase Order (INR) | `sku_bifurcation.rate` | `65.00` |
| `po_line_taxable_amt_inr` | `NUMBER(18,2)` | Taxable base value for PO line (`po_qty * po_rate_inr`) | Calculated | `3250.00` |
| `po_tax_pct` | `NUMBER(5,2)` | GST tax rate percentage configured on PO | `sku_bifurcation.tax` | `5.00` |
| `po_line_tax_amt_inr` | `NUMBER(18,2)` | GST tax amount on PO line (`taxable * tax_pct / 100`) | Calculated | `162.50` |
| `po_line_total_amt_inr` | `NUMBER(18,2)` | Gross total value of PO line including GST | Calculated | `3412.50` |
| `po_header_total_amt_inr` | `NUMBER(18,2)` | Grand total gross value of the entire Purchase Order | `mr.total_amount` | `10305.75` |
| `grn_no` | `VARCHAR(200)` | Goods Receipt Note reference number | `gate_entries.grn_number` | `'GRN/26-27/SEP/008'` |
| `grn_date` | `DATE` | Date Goods Receipt Note was generated | `COALESCE(po_invoice.grn_date, gate_entries.grn_done_at)` | `'2026-10-01'` |
| `grn_sku_code` | `VARCHAR(100)` | Item SKU master code physically received at gate | `gate_entries.identified_items.sku` / `products.sku` | `'RFBY0696'` |
| `grn_sku_name` | `VARCHAR(255)` | Item name/description physically received at gate | `gate_entries.identified_items.product_name` / `products.name` | `'RM-BUTTER YELLOW-JAPAN SATIN-RM-FABRIC'` |
| `uom` | `VARCHAR(50)` | Unit of measurement | `products.unit_of_measure` | `'Mtr'` |
| `hsn_code` | `VARCHAR(50)` | Harmonized System of Nomenclature code | `hsn_code.code` | `NULL` |
| `grn_received_qty` | `NUMBER(18,3)` | Quantity physically received at warehouse for this SKU line | `gate_entries.identified_items.received_qty` | `50.000` |
| `grn_rate_inr` | `NUMBER(18,2)` | Gate-entry verified item unit rate in INR | `gate_entries.identified_items.rate` | `65.00` |
| `grn_line_taxable_amt_inr` | `NUMBER(18,2)` | Taxable base value for GRN line (`received_qty * rate`) | Calculated | `3250.00` |
| `grn_tax_pct` | `NUMBER(5,2)` | Applicable GST tax percentage | `sku_bifurcation.tax` / `hsn_code.tax` | `5.00` |
| `grn_tax_amt_inr` | `NUMBER(18,2)` | GST tax amount on GRN line (`taxable * tax_pct / 100`) | Calculated | `162.50` |
| `grn_line_total_amt_inr` | `NUMBER(18,2)` | Gross total value of GRN line including GST | Calculated | `3412.50` |
| `grn_header_total_amt_inr` | `NUMBER(18,2)` | Grand total gross value of the entire GRN | Calculated SUM | `10305.75` |
| `extra_charges_inr` | `NUMBER(18,2)` | Extra charges captured on invoice / gate entry (freight, packaging, etc.) | `po_invoice.extra_charges` / `identified_items` | `0.00` |
| `extra_charges_remarks` | `VARCHAR(500)` | Remarks / justification for extra charges | `po_invoice.extra_charges_remarks` / `identified_items` | `NULL` |
| `additional_charges_inr` | `NUMBER(18,2)` | Additional charges (legacy column alias) | `po_invoice.extra_charges` | `0.00` |
| `additional_charges_remarks` | `VARCHAR(500)` | Additional charges remarks (legacy column alias) | `po_invoice.extra_charges_remarks` | `NULL` |
| `invoice_no` | `VARCHAR(100)` | Vendor invoice / bill number recorded at gate | `gate_entries.bill_no` | `'1115'` |
| `invoice_date` | `DATE` | Date invoice document was uploaded/booked in ERP | `po_invoice.created_at` | `'2026-09-30'` |
| `invoice_amount_inr` | `NUMBER(18,2)` | Total value of the invoice in INR recorded in ERP | `SUM(identified_items.total_amount)` | `9815.00` |
| `invoice_qty` | `NUMBER(18,3)` | Quantity billed on invoice entered during gate entry | `gate_entries.identified_items.qty` | `50.000` |
| `invoice_rate_inr` | `NUMBER(18,2)` | Unit rate billed on invoice entered during gate entry | `gate_entries.identified_items.rate` | `65.00` |
| `invoice_file_name` | `VARCHAR(1000)` | Original filename of the uploaded invoice document | `po_invoice.file_name` | `'GE-3066 DAYARAM PREMCHAND INV NO 1115.pdf'` |
| `invoice_file_url` | `VARCHAR(4000)` | 90-Day Azure SAS URL for viewing invoice PDF in browser | Azure Blob SAS | `'https://hairdramastorageaccount.blob.core.windows.net/...'` |
| `invoice_download_url` | `VARCHAR(4000)` | 90-Day Azure SAS URL for direct one-click download | Azure Blob SAS | `'https://hairdramastorageaccount.blob.core.windows.net/...&download=1'` |
| `batch_no` | `VARCHAR(100)` | QC inspection batch reference sequence | `qc_batches.batch_no` | `'N/A'` |
| `qc_status` | `VARCHAR(50)` | Inspection status (`completed`, `NOT_INSPECTED`, `pending`) | `qc_batches.status` | `'NOT_INSPECTED'` |
| `qc_date` | `TIMESTAMP_TZ` | Timestamp when QC was completed (UTC+05:30) | `qc_batches.end_time` | `NULL` |
| `qc_inspector` | `VARCHAR(255)` | User who conducted quality check | `users.name` via `qc_batches.created_by` | `NULL` |
| `sample_qty` | `NUMBER(18,3)` | Quantity inspected in the QC batch | `qc_batch_items.received_qty` | `NULL` |
| `passed_qty` | `NUMBER(18,3)` | Quantity passed quality parameters | `qc_batch_items.passed_qty` | `NULL` |
| `failed_qty` | `NUMBER(18,3)` | Quantity rejected during quality check | `qc_batch_items.failed_qty` | `NULL` |
| `pending_qty` | `NUMBER(18,3)` | Quantity pending inspection | `received_qty - passed - failed` | `NULL` |
| `rejection_reason` | `VARCHAR(1000)` | Notes or reason for quality rejection | `qc_batch_items.item_remarks` | `NULL` |
| `accepted_qty_to_stock` | `NUMBER(18,3)` | Final quantity accepted to stock | `qc_batch_items.passed_qty` | `NULL` |
