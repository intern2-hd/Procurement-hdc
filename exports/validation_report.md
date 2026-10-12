# Validation Report: Closed Purchase-Goods Gate-Entries Extract (LIVE DATABASE)

- **Generated At:** 2026-10-12 16:51:18 UTC+05:30
- **Source Environment:** LIVE Supabase PostgreSQL (`aws-1-ap-south-1.pooler.supabase.com`)
- **Total Gate Entries Analyzed:** 10
- **Total Flat Records (GRN Line x QC Batch):** 15

---

## 1. QC Quantity Reconciliation: `received_qty = passed_qty + failed_qty + pending_qty`

| Gate Entry No | SKU Code | Batch No | QC Status | Received Qty | Passed | Failed | Pending | Balance Check |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| GI-A-3066 | RFBY0696 | N/A | NOT_INSPECTED | 50 | - | - | - | ℹ️ Bypassed |
| GI-A-3066 | RFSB0106 | N/A | NOT_INSPECTED | 51 | - | - | - | ℹ️ Bypassed |
| GI-A-3066 | RFSN0107 | N/A | NOT_INSPECTED | 50 | - | - | - | ℹ️ Bypassed |
| GI-A-3212 | None | N/A | NOT_INSPECTED | 2500 | - | - | - | ℹ️ Bypassed |
| GI-A-3204 | RMMB0002 | N/A | NOT_INSPECTED | 280 | - | - | - | ℹ️ Bypassed |
| GI-A-3203 | RMMB0002 | N/A | NOT_INSPECTED | 760 | - | - | - | ℹ️ Bypassed |
| GI-A-3211 | PHDC0022 | N/A | NOT_INSPECTED | 2000 | - | - | - | ℹ️ Bypassed |
| GI-A-3209 | PHDC035 | N/A | NOT_INSPECTED | 600 | - | - | - | ℹ️ Bypassed |
| GI-A-3194 | CLP-0356 | BATCH-GE-1695-1 | completed | 2000.0 | 2000.0 | 0.0 | 0.0 | ✅ BALANCED |
| GI-A-3187 | PSTK0001 | N/A | NOT_INSPECTED | 10000 | - | - | - | ℹ️ Bypassed |
| GI-A-3183 | PHDC0020 | N/A | NOT_INSPECTED | 50000 | - | - | - | ℹ️ Bypassed |
| GI-A-3093 | RMCS0020 | N/A | NOT_INSPECTED | 350 | - | - | - | ℹ️ Bypassed |
| GI-A-3093 | RMCS0026 | N/A | NOT_INSPECTED | 300 | - | - | - | ℹ️ Bypassed |
| GI-A-3093 | RMCS0085 | N/A | NOT_INSPECTED | 300 | - | - | - | ℹ️ Bypassed |
| GI-A-3093 | RMCS0090 | N/A | NOT_INSPECTED | 400 | - | - | - | ℹ️ Bypassed |

---

## 2. Financial Reconciliation: `SUM(line_total_inr) vs invoice_amount_inr`

| Gate Entry No | Invoice No | Sum of Line Total (INR) | Invoice Amount (INR) | Discrepancy (INR) | Audit Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| GI-A-3066 | 1115 | 9,815.00 | 9,815.00 | 0.00 | ✅ PASS |
| GI-A-3212 | AVFL/0421 | 137,250.00 | 137,250.00 | 0.00 | ✅ PASS |
| GI-A-3204 | 2600004 | 1,680.00 | 1,680.00 | 0.00 | ✅ PASS |
| GI-A-3203 | 2600005 | 4,560.00 | 4,560.00 | 0.00 | ✅ PASS |
| GI-A-3211 | EUP/16237 | 4,000.00 | 4,000.00 | 0.00 | ✅ PASS |
| GI-A-3209 | A103 | 22,800.00 | 22,800.00 | 0.00 | ✅ PASS |
| GI-A-3194 | 12 | 150,000.00 | 150,000.00 | 0.00 | ✅ PASS |
| GI-A-3187 | 0112 | 5,500.00 | 5,500.00 | 0.00 | ✅ PASS |
| GI-A-3183 | BNV/0111 | 27,500.00 | 27,500.00 | 0.00 | ✅ PASS |
| GI-A-3093 | TI/1219 | 5,850.00 | 5,850.00 | 0.00 | ✅ PASS |

---

## 3. Rate & Quantity Variance (Invoice vs PO)

| Gate Entry No | SKU Code | PO Rate (INR) | Inv Rate (INR) | Rate Variance | PO Qty | Invoice Qty | Delivery Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| GI-A-3066 | RFBY0696 | 65.00 | 65.00 | 0.00 | 50.0 | 50.0 | Full |
| GI-A-3066 | RFSB0106 | 65.00 | 65.00 | 0.00 | 51.0 | 51.0 | Full |
| GI-A-3066 | RFSN0107 | 65.00 | 65.00 | 0.00 | 50.0 | 50.0 | Full |
| GI-A-3212 | None | 0.00 | 54.90 | +54.90 | 0.0 | 2,500.0 | Excess |
| GI-A-3204 | RMMB0002 | 6.00 | 6.00 | 0.00 | 1,040.0 | 280.0 | Partial |
| GI-A-3203 | RMMB0002 | 6.00 | 6.00 | 0.00 | 1,040.0 | 760.0 | Partial |
| GI-A-3211 | PHDC0022 | 2.00 | 2.00 | 0.00 | 2,000.0 | 2,000.0 | Full |
| GI-A-3209 | PHDC035 | 38.00 | 38.00 | 0.00 | 2,000.0 | 600.0 | Partial |
| GI-A-3194 | CLP-0356 | 75.00 | 75.00 | 0.00 | 5,000.0 | 2,000.0 | Partial |
| GI-A-3187 | PSTK0001 | 0.55 | 0.55 | 0.00 | 10,000.0 | 10,000.0 | Full |
| GI-A-3183 | PHDC0020 | 0.55 | 0.55 | 0.00 | 57,000.0 | 50,000.0 | Partial |
| GI-A-3093 | RMCS0020 | 5.00 | 5.00 | 0.00 | 350.0 | 350.0 | Full |
| GI-A-3093 | RMCS0026 | 5.00 | 5.00 | 0.00 | 300.0 | 300.0 | Full |
| GI-A-3093 | RMCS0085 | 2.00 | 2.00 | 0.00 | 300.0 | 300.0 | Full |
| GI-A-3093 | RMCS0090 | 5.00 | 5.00 | 0.00 | 400.0 | 400.0 | Full |

---

## 4. Linkage & Completeness Audit

| Gate Entry No | PO Linked | GRN Generated | Invoice File Uploaded | QC Inspected | Remarks |
| :--- | :--- | :--- | :--- | :--- | :--- |
| GI-A-3066 | ✅ PO/G/26-27/SEP171 | ✅ GRN/26-27/SEP/008 | ✅ GE-3066 DAYARAM PREMCHAND INV NO 1115.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3212 | ✅ PO/G/26-27/SEP018 | ✅ GRN/26-27/SEP/046 | ✅ GE-3212 ARIHANT VACCUM FORMING PVT LTD INV NO 0421.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3204 | ✅ PO/G/26-27/OCT037 | ✅ GRN/26-27/SEP/063 | ✅ GE-3204 GUNIYA MALI INV NO 2600004.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3203 | ✅ PO/G/26-27/OCT037 | ✅ GRN/26-27/SEP/062 | ✅ GE-3203 GUNIYA MALI INV NO 2600005.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3211 | ✅ PO/G/26-27/SEP174 | ✅ GRN/26-27/SEP/031 | ✅ GE-3211 EUPHORIA PACKAGING PVT LTD INV NO 16137.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3209 | ✅ PO/G/26-27/SEP082 | ✅ GRN/26-27/SEP/050 | ✅ GE-3209 A V BROTHER INV NO A103.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3194 | ✅ PO/G/26-27/SEP083 | ✅ GRN/26-27/SEP/025 | ✅ WhatsApp Image 2026-10-04 at 11.47.25 AM.jpg | ✅ YES | All steps completed |
| GI-A-3187 | ✅ PO/G/26-27/OCT023 | ✅ GRN/26-27/SEP/040 | ✅ GE-3187 BRAND VISION INV NO 0112.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3183 | ✅ PO/G/26-27/OCT002 | ✅ GRN/26-27/SEP/037 | ✅ GE-3183 BRAND VISION INV NO 0111.pdf | ℹ️ NO | QC Bypassed |
| GI-A-3093 | ✅ PO/G/26-27/SEP170 | ✅ GRN/26-27/SEP/129 | ✅ GE-3093 KELVANI BROTHER INV NO 1219.pdf | ℹ️ NO | QC Bypassed |