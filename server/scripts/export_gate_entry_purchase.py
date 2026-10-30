#!/usr/bin/env python3
"""
Export Script for HDC Accounts Team:
Includes PO Type from MR (mr_types), Extra Charges from po_invoice & gate_entries,
and all enhanced GRN/PO/QC columns.

Generates:
  1. Excel Spreadsheet (.xlsx) with styled sections, color codes, and clickable invoice hyperlinks
  2. Flat CSV (.csv) for Snowflake
  3. Hierarchical JSON (.json)
  4. Validation Report (.md)
"""

import os
import sys
import json
import csv
import urllib.parse
from datetime import datetime, date, timedelta, timezone
from decimal import Decimal
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from sqlalchemy import create_engine, text
from azure.storage.blob import generate_blob_sas, BlobSasPermissions

EXPORT_DIR = r"c:\Users\Utsav\HairDrama_internal\exports"
os.makedirs(EXPORT_DIR, exist_ok=True)
DATE_STR = "20261029"
LIMIT = 150

live_user = "postgres.uyfrpqqmvqrszfwugbcs"
live_pass = "5hw9qPorfOW20axl"
live_host = "aws-1-ap-south-1.pooler.supabase.com"
live_port = "6543"
live_db = "postgres"

search_path_option = "-c search_path=public"
quoted_option = urllib.parse.quote_plus(search_path_option)
uri = f"postgresql://{live_user}:{live_pass}@{live_host}:{live_port}/{live_db}?options={quoted_option}"
engine = create_engine(uri)

AZURE_ACCOUNT_NAME = "hairdramastorageaccount"
AZURE_ACCOUNT_KEY = "jQIAi7/ZNebeyvEHrnT2fuRI7lhX12+L2e2ohnM/XuKtxcBedNHjJlE6m/HRbq31qhxOpkoVv/IR+ASth5tbSg=="
AZURE_CONTAINER_NAME = "hairdrama"

def generate_live_sas_url(blob_path, is_download=False):
    if not blob_path:
        return None
    if blob_path.startswith("http://") or blob_path.startswith("https://"):
        return blob_path

    try:
        clean_path = blob_path.strip().lstrip("/")
        now_utc = datetime.now(timezone.utc)
        expiry_utc = now_utc + timedelta(days=90)
        
        sas_token = generate_blob_sas(
            account_name=AZURE_ACCOUNT_NAME,
            container_name=AZURE_CONTAINER_NAME,
            blob_name=clean_path,
            account_key=AZURE_ACCOUNT_KEY,
            permission=BlobSasPermissions(read=True),
            expiry=expiry_utc,
        )
        url = f"https://{AZURE_ACCOUNT_NAME}.blob.core.windows.net/{AZURE_CONTAINER_NAME}/{clean_path}?{sas_token}"
        if is_download:
            url += "&download=1"
        return url
    except Exception as e:
        print(f"Error generating SAS URL for {blob_path}: {e}")
        return f"https://{AZURE_ACCOUNT_NAME}.blob.core.windows.net/{AZURE_CONTAINER_NAME}/{blob_path}"

CSV_COLS = [
    # 1. Gate Entry
    "gate_entry_no",
    "gate_entry_date",
    "entry_type",
    "status",
    "closed_at",
    "vehicle_no",

    # 2. Vendor
    "vendor_code",
    "vendor_name",
    "vendor_gstin",

    # 3. PO Details
    "po_no",
    "po_date",
    "po_type",
    "po_status",
    "po_payment_terms",
    "po_line_no",
    "po_sku_code",
    "po_sku_name",
    "po_qty",
    "po_rate_inr",
    "po_line_taxable_amt_inr",
    "po_tax_pct",
    "po_line_tax_amt_inr",
    "po_line_total_amt_inr",
    "po_header_total_amt_inr",

    # 4. GRN Details
    "grn_no",
    "grn_date",
    "grn_sku_code",
    "grn_sku_name",
    "uom",
    "hsn_code",
    "grn_received_qty",
    "grn_rate_inr",
    "grn_line_taxable_amt_inr",
    "grn_tax_pct",
    "grn_tax_amt_inr",
    "grn_line_total_amt_inr",
    "grn_header_total_amt_inr",

    # 5. Extra & Additional Charges
    "extra_charges_inr",
    "extra_charges_remarks",
    "additional_charges_inr",
    "additional_charges_remarks",

    # 6. Invoice Details
    "invoice_no",
    "invoice_date",
    "invoice_amount_inr",
    "invoice_qty",
    "invoice_rate_inr",
    "invoice_file_name",
    "invoice_file_url",
    "invoice_download_url",

    # 7. QC Batch Inspection
    "batch_no",
    "qc_status",
    "qc_date",
    "qc_inspector",
    "sample_qty",
    "passed_qty",
    "failed_qty",
    "pending_qty",
    "rejection_reason",
    "accepted_qty_to_stock"
]

SQL_QUERY = """
WITH recent_gate_entries AS (
    SELECT 
        ge.id AS ge_id,
        ge.gate_entry_no,
        ge.in_time AS gate_entry_date,
        ge.process_type AS entry_type,
        ge.status AS ge_status,
        ge.closed_at,
        ge.bill_no AS invoice_no,
        ge.invoice_received_at,
        ge.grn_number AS grn_no,
        ge.grn_done_at,
        ge.po_number,
        ge.vendor_name AS ge_vendor_name,
        ge.material_type AS ge_material_type,
        ge.total_grn_qty,
        ge.identified_items,
        ge.created_at AS ge_created_at
    FROM gate_entries ge
    WHERE ge.process_type = 'purchase_goods'
      AND (ge.status = 'closed' OR ge.closed_at IS NOT NULL)
      AND ge.identified_items IS NOT NULL
      AND json_array_length(ge.identified_items) > 0
      AND EXISTS (SELECT 1 FROM po_invoice pi WHERE pi.gate_entry_id = ge.id AND (pi.is_challan IS FALSE OR pi.is_challan IS NULL))
    ORDER BY COALESCE(ge.closed_at, ge.updated_at, ge.created_at) DESC
    LIMIT :limit
),
expanded_items AS (
    SELECT 
        rge.ge_id,
        (item_elem->>'skuid')::int AS item_skuid,
        item_elem->>'sku' AS item_sku,
        item_elem->>'product_name' AS item_product_name,
        item_elem->>'uom' AS item_uom,
        COALESCE((item_elem->>'received_qty')::numeric, (item_elem->>'qty')::numeric, 0) AS received_qty,
        COALESCE((item_elem->>'qty')::numeric, 0) AS invoice_qty,
        COALESCE((item_elem->>'rate')::numeric, 0) AS invoice_rate_inr,
        COALESCE((item_elem->>'total_amount')::numeric, (COALESCE((item_elem->>'received_qty')::numeric, 0) * COALESCE((item_elem->>'rate')::numeric, 0))) AS item_total_amount,
        COALESCE((item_elem->>'is_other_charge')::boolean, false) AS is_other_charge
    FROM recent_gate_entries rge,
    json_array_elements(rge.identified_items) AS item_elem
    WHERE item_elem->>'sku' IS NOT NULL OR item_elem->>'skuid' IS NOT NULL
),
other_charges_summary AS (
    SELECT 
        ge_id,
        COALESCE(SUM(item_total_amount), 0) AS total_other_charges,
        string_agg(item_product_name, '; ') AS other_charges_details
    FROM expanded_items
    WHERE is_other_charge = true
    GROUP BY ge_id
)
SELECT 
    -- 1. Gate Entry
    rge.gate_entry_no,
    to_char(rge.gate_entry_date, 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS gate_entry_date,
    rge.entry_type,
    rge.ge_status AS status,
    to_char(rge.closed_at, 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS closed_at,
    NULL::text AS vehicle_no,

    -- 2. Vendor
    COALESCE(m.vendor_code, u.id) AS vendor_code,
    COALESCE(u.name, rge.ge_vendor_name) AS vendor_name,
    NULL::text AS vendor_gstin,

    -- 3. PO Details
    rge.po_number AS po_no,
    to_char(COALESCE(m.po_created_date, m.date::timestamp), 'YYYY-MM-DD') AS po_date,
    COALESCE(mt.name, rge.ge_material_type, 'N/A') AS po_type,
    COALESCE(m.purchase_state, 'CLOSED') AS po_status,
    COALESCE(m.payment_terms, 'N/A') AS po_payment_terms,
    COALESCE(sb.id, row_number() OVER (PARTITION BY rge.ge_id ORDER BY ei.item_sku)) AS po_line_no,
    COALESCE(p.sku, ei.item_sku) AS po_sku_code,
    COALESCE(p.name, ei.item_product_name, p.sku, ei.item_sku) AS po_sku_name,
    COALESCE(sb.qty, 0) AS po_qty,
    COALESCE(sb.rate, 0) AS po_rate_inr,
    ROUND((COALESCE(sb.qty, 0) * COALESCE(sb.rate, 0))::numeric, 2) AS po_line_taxable_amt_inr,
    COALESCE(sb.tax, 0)::numeric AS po_tax_pct,
    ROUND((COALESCE(sb.qty, 0) * COALESCE(sb.rate, 0) * COALESCE(sb.tax, 0) / 100.0)::numeric, 2) AS po_line_tax_amt_inr,
    ROUND((COALESCE(sb.qty, 0) * COALESCE(sb.rate, 0) * (1 + COALESCE(sb.tax, 0) / 100.0))::numeric, 2) AS po_line_total_amt_inr,
    COALESCE(m.total_amount, 0) AS po_header_total_amt_inr,

    -- 4. GRN Details
    rge.grn_no,
    COALESCE(to_char(pi.grn_date, 'YYYY-MM-DD'), to_char(rge.grn_done_at, 'YYYY-MM-DD')) AS grn_date,
    COALESCE(p.sku, ei.item_sku) AS grn_sku_code,
    COALESCE(p.name, ei.item_product_name, p.sku, ei.item_sku) AS grn_sku_name,
    COALESCE(p.unit_of_measure, ei.item_uom) AS uom,
    h.code AS hsn_code,
    ei.received_qty AS grn_received_qty,
    ei.invoice_rate_inr AS grn_rate_inr,
    ROUND((ei.received_qty * ei.invoice_rate_inr)::numeric, 2) AS grn_line_taxable_amt_inr,
    COALESCE(sb.tax, h.tax, 0)::numeric AS grn_tax_pct,
    ROUND((ei.received_qty * ei.invoice_rate_inr * (COALESCE(sb.tax, h.tax, 0)::numeric / 100.0))::numeric, 2) AS grn_tax_amt_inr,
    ROUND((ei.received_qty * ei.invoice_rate_inr * (1 + COALESCE(sb.tax, h.tax, 0)::numeric / 100.0))::numeric, 2) AS grn_line_total_amt_inr,
    ROUND(SUM((ei.received_qty * ei.invoice_rate_inr * (1 + COALESCE(sb.tax, h.tax, 0)::numeric / 100.0))::numeric) OVER(PARTITION BY rge.ge_id), 2) AS grn_header_total_amt_inr,

    -- 5. Extra & Additional Charges
    COALESCE(pi.extra_charges, ocs.total_other_charges, 0) AS extra_charges_inr,
    COALESCE(pi.extra_charges_remarks, ocs.other_charges_details) AS extra_charges_remarks,
    COALESCE(pi.extra_charges, ocs.total_other_charges, 0) AS additional_charges_inr,
    COALESCE(pi.extra_charges_remarks, ocs.other_charges_details) AS additional_charges_remarks,

    -- 6. Invoice Details
    rge.invoice_no,
    COALESCE(to_char(pi.created_at, 'YYYY-MM-DD'), to_char(rge.gate_entry_date, 'YYYY-MM-DD')) AS invoice_date,
    ROUND(SUM(ei.item_total_amount) OVER(PARTITION BY rge.ge_id), 2) AS invoice_amount_inr,
    ei.invoice_qty,
    ei.invoice_rate_inr,
    pi.file_name AS invoice_file_name,
    pi.file_url AS raw_file_url,

    -- 7. QC Batch Inspection
    COALESCE(qb.batch_no, 'N/A') AS batch_no,
    COALESCE(qb.status, 'NOT_INSPECTED') AS qc_status,
    to_char(COALESCE(qb.end_time, qb.created_at), 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS qc_date,
    COALESCE(inspector.name, inspector.email) AS qc_inspector,
    qbi.received_qty AS sample_qty,
    qbi.passed_qty,
    qbi.failed_qty,
    CASE 
        WHEN qb.id IS NOT NULL THEN (COALESCE(qbi.received_qty, 0) - COALESCE(qbi.passed_qty, 0) - COALESCE(qbi.failed_qty, 0))
        ELSE NULL 
    END AS pending_qty,
    qbi.item_remarks AS rejection_reason,
    qbi.passed_qty AS accepted_qty_to_stock

FROM recent_gate_entries rge
JOIN expanded_items ei ON ei.ge_id = rge.ge_id AND ei.is_other_charge = false
LEFT JOIN other_charges_summary ocs ON ocs.ge_id = rge.ge_id
LEFT JOIN products p ON (
    p.id = ei.item_skuid 
    OR (ei.item_skuid IS NULL AND (UPPER(p.sku) = UPPER(ei.item_sku) OR REPLACE(UPPER(p.sku), '-', '') = REPLACE(UPPER(ei.item_sku), '-', '')))
)
LEFT JOIN hsn_code h ON h.id = p.hsn
LEFT JOIN mr m ON m.po_number = rge.po_number
LEFT JOIN mr_types mt ON mt.id = m.type
LEFT JOIN users u ON u.id = m.vendor_code
LEFT JOIN sku_bifurcation sb ON sb.mrid = m.id AND sb.skuid = COALESCE(ei.item_skuid, p.id)
LEFT JOIN (
    SELECT DISTINCT ON (gate_entry_id) *
    FROM po_invoice
    WHERE gate_entry_id IS NOT NULL 
      AND (is_challan IS FALSE OR is_challan IS NULL)
    ORDER BY gate_entry_id, id DESC
) pi ON pi.gate_entry_id = rge.ge_id
LEFT JOIN qc_batches qb ON qb.gate_entry_id = rge.ge_id
LEFT JOIN qc_batch_items qbi ON qbi.batch_id = qb.id AND qbi.sku_id = COALESCE(ei.item_skuid, p.id)
LEFT JOIN users inspector ON inspector.id = qb.created_by
ORDER BY rge.closed_at DESC, rge.gate_entry_no, ei.item_sku, qb.batch_no;
"""

def clean_val(val):
    if val is None:
        return None
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, Decimal):
        return float(val)
    return val

def run_export():
    print(f"[*] Connecting to LIVE Supabase database ({live_host} / {live_user})...")
    print(f"[*] Extracting the {LIMIT} most recently closed Purchase-Goods gate-entries...")
    
    with engine.connect() as conn:
        results = conn.execute(text(SQL_QUERY), {"limit": LIMIT}).fetchall()
        raw_rows = [dict(r._mapping) for r in results]

    print(f"[+] Total flat rows extracted from live database: {len(raw_rows)}")
    unique_ge = len(set(r["gate_entry_no"] for r in raw_rows))
    print(f"[+] Across {unique_ge} distinct closed gate-entries.")

    # Generate Azure SAS URLs
    print("[*] Generating signed 90-day Azure SAS URLs for uploaded invoice documents...")
    rows = []
    for r in raw_rows:
        raw_url = r.pop("raw_file_url", None)
        if raw_url:
            r["invoice_file_url"] = generate_live_sas_url(raw_url, is_download=False)
            r["invoice_download_url"] = generate_live_sas_url(raw_url, is_download=True)
        else:
            r["invoice_file_url"] = None
            r["invoice_download_url"] = None
        rows.append(r)

    # 1. WRITE FLAT CSV (both standard and 150-tagged filename)
    csv_paths = [
        os.path.join(EXPORT_DIR, f"gate_entry_purchase_closed_150_{DATE_STR}.csv"),
        os.path.join(EXPORT_DIR, f"gate_entry_purchase_closed_{DATE_STR}.csv")
    ]
    for cp in csv_paths:
        with open(cp, mode="w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(CSV_COLS)
            for r in rows:
                row_data = []
                for col in CSV_COLS:
                    val = r.get(col)
                    if val is None:
                        row_data.append("")
                    elif isinstance(val, Decimal):
                        row_data.append(str(float(val)))
                    else:
                        row_data.append(str(val))
                writer.writerow(row_data)
        print(f"[+] Exported CSV to: {cp}")

    # 2. WRITE ENHANCED EXCEL (.XLSX)
    xlsx_paths = [
        os.path.join(EXPORT_DIR, f"gate_entry_purchase_closed_150_{DATE_STR}.xlsx"),
        os.path.join(EXPORT_DIR, f"gate_entry_purchase_closed_{DATE_STR}.xlsx")
    ]

    print("[*] Formatting and writing Excel (.xlsx) with styled sections, PO Type, Extra Charges, and hyperlinks...")
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Closed Gate Entries (150)"
    ws.views.sheetView[0].showGridLines = True

    fill_ge = PatternFill(start_color="1F4E79", end_color="1F4E79", fill_type="solid")      # Navy
    fill_vendor = PatternFill(start_color="2E5B82", end_color="2E5B82", fill_type="solid")  # Steel Blue
    fill_po = PatternFill(start_color="3B4F6B", end_color="3B4F6B", fill_type="solid")      # Slate Blue
    fill_grn = PatternFill(start_color="1B5E50", end_color="1B5E50", fill_type="solid")     # Forest Green
    fill_charges = PatternFill(start_color="8C531B", end_color="8C531B", fill_type="solid") # Copper Amber
    fill_inv = PatternFill(start_color="324B66", end_color="324B66", fill_type="solid")     # Dark Slate
    fill_qc = PatternFill(start_color="4A4A4A", end_color="4A4A4A", fill_type="solid")      # Charcoal

    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    data_font = Font(name="Calibri", size=10)
    link_font = Font(name="Calibri", size=10, color="0563C1", underline="single")
    border_thin = Border(
        left=Side(style='thin', color='D9D9D9'),
        right=Side(style='thin', color='D9D9D9'),
        top=Side(style='thin', color='D9D9D9'),
        bottom=Side(style='thin', color='D9D9D9')
    )

    # Header Row
    for col_idx, col_name in enumerate(CSV_COLS, 1):
        cell = ws.cell(row=1, column=col_idx, value=col_name)
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

        if col_name.startswith("gate_entry") or col_name in ["entry_type", "status", "closed_at", "vehicle_no"]:
            cell.fill = fill_ge
        elif col_name.startswith("vendor"):
            cell.fill = fill_vendor
        elif col_name.startswith("po_"):
            cell.fill = fill_po
        elif col_name.startswith("grn_") or col_name in ["uom", "hsn_code"]:
            cell.fill = fill_grn
        elif "charges" in col_name:
            cell.fill = fill_charges
        elif col_name.startswith("invoice_"):
            cell.fill = fill_inv
        else:
            cell.fill = fill_qc

    ws.row_dimensions[1].height = 30

    # Data Rows
    for row_idx, r in enumerate(rows, 2):
        ws.row_dimensions[row_idx].height = 20
        for col_idx, col_name in enumerate(CSV_COLS, 1):
            val = r.get(col_name)
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.border = border_thin

            if col_name in ["invoice_file_url", "invoice_download_url"] and val:
                label = "View Invoice" if col_name == "invoice_file_url" else "Download File"
                cell.value = f'=HYPERLINK("{val}", "{label}")'
                cell.font = link_font
                cell.alignment = Alignment(horizontal="center", vertical="center")
            elif isinstance(val, (int, float, Decimal)):
                cell.value = float(val)
                cell.font = data_font
                if any(x in col_name for x in ["amount", "rate", "total", "amt", "charges"]):
                    cell.number_format = "#,##0.00"
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                elif "qty" in col_name or "pct" in col_name:
                    cell.number_format = "#,##0.00"
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                else:
                    cell.alignment = Alignment(horizontal="center", vertical="center")
            else:
                cell.value = val if val is not None else ""
                cell.font = data_font
                cell.alignment = Alignment(horizontal="left", vertical="center")

    # Column Widths
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or "")
            if val_str.startswith("=HYPERLINK"):
                val_str = "Download File"
            max_len = max(max_len, len(val_str))
        ws.column_dimensions[col_letter].width = max(max_len + 3, 13)

    ws.freeze_panes = "A2"
    for xp in xlsx_paths:
        wb.save(xp)
        print(f"[+] Exported Excel (.xlsx) to: {xp}")

    # 3. WRITE NESTED JSON
    from collections import OrderedDict
    ge_map = OrderedDict()
    for r in rows:
        ge_no = r["gate_entry_no"]
        if ge_no not in ge_map:
            ge_map[ge_no] = {
                "gate_entry_no": r["gate_entry_no"],
                "gate_entry_date": r["gate_entry_date"],
                "entry_type": r["entry_type"],
                "status": r["status"],
                "closed_at": r["closed_at"],
                "vehicle_no": r["vehicle_no"],
                "vendor": {
                    "vendor_code": r["vendor_code"],
                    "vendor_name": r["vendor_name"],
                    "vendor_gstin": r["vendor_gstin"]
                },
                "invoices": OrderedDict()
            }

        inv_no = r["invoice_no"] or "UNKNOWN"
        if inv_no not in ge_map[ge_no]["invoices"]:
            ge_map[ge_no]["invoices"][inv_no] = {
                "invoice_no": r["invoice_no"],
                "invoice_date": r["invoice_date"],
                "invoice_amount_inr": clean_val(r["invoice_amount_inr"]),
                "invoice_file_name": r["invoice_file_name"],
                "invoice_file_url": r["invoice_file_url"],
                "invoice_download_url": r["invoice_download_url"],
                "extra_charges": {
                    "amount_inr": clean_val(r["extra_charges_inr"]),
                    "remarks": r["extra_charges_remarks"]
                },
                "grn": {
                    "grn_no": r["grn_no"],
                    "grn_date": r["grn_date"],
                    "grn_header_total_amt_inr": clean_val(r["grn_header_total_amt_inr"])
                },
                "purchase_order": {
                    "po_no": r["po_no"],
                    "po_date": r["po_date"],
                    "po_type": r["po_type"],
                    "po_status": r["po_status"],
                    "po_payment_terms": r["po_payment_terms"],
                    "po_header_total_amt_inr": clean_val(r["po_header_total_amt_inr"])
                },
                "skus": OrderedDict()
            }

        sku_code = r["grn_sku_code"]
        if sku_code not in ge_map[ge_no]["invoices"][inv_no]["skus"]:
            ge_map[ge_no]["invoices"][inv_no]["skus"][sku_code] = {
                "sku_code": r["grn_sku_code"],
                "sku_name": r["grn_sku_name"],
                "uom": r["uom"],
                "hsn_code": r["hsn_code"],
                "po_line": {
                    "po_line_no": clean_val(r["po_line_no"]),
                    "po_qty": clean_val(r["po_qty"]),
                    "po_rate_inr": clean_val(r["po_rate_inr"]),
                    "po_line_taxable_amt_inr": clean_val(r["po_line_taxable_amt_inr"]),
                    "po_tax_pct": clean_val(r["po_tax_pct"]),
                    "po_line_tax_amt_inr": clean_val(r["po_line_tax_amt_inr"]),
                    "po_line_total_amt_inr": clean_val(r["po_line_total_amt_inr"])
                },
                "grn_line": {
                    "grn_received_qty": clean_val(r["grn_received_qty"]),
                    "grn_rate_inr": clean_val(r["grn_rate_inr"]),
                    "grn_line_taxable_amt_inr": clean_val(r["grn_line_taxable_amt_inr"]),
                    "grn_tax_pct": clean_val(r["grn_tax_pct"]),
                    "grn_tax_amt_inr": clean_val(r["grn_tax_amt_inr"]),
                    "grn_line_total_amt_inr": clean_val(r["grn_line_total_amt_inr"])
                },
                "invoice_line": {
                    "invoice_qty": clean_val(r["invoice_qty"]),
                    "invoice_rate_inr": clean_val(r["invoice_rate_inr"])
                },
                "qc_batches": []
            }

        ge_map[ge_no]["invoices"][inv_no]["skus"][sku_code]["qc_batches"].append({
            "batch_no": r["batch_no"],
            "qc_status": r["qc_status"],
            "qc_date": r["qc_date"],
            "qc_inspector": r["qc_inspector"],
            "sample_qty": clean_val(r["sample_qty"]),
            "passed_qty": clean_val(r["passed_qty"]),
            "failed_qty": clean_val(r["failed_qty"]),
            "pending_qty": clean_val(r["pending_qty"]),
            "rejection_reason": r["rejection_reason"],
            "accepted_qty_to_stock": clean_val(r["accepted_qty_to_stock"])
        })

    nested_list = []
    for ge_item in ge_map.values():
        inv_list = []
        for inv_item in ge_item["invoices"].values():
            inv_item["skus"] = list(inv_item["skus"].values())
            inv_list.append(inv_item)
        ge_item["invoices"] = inv_list
        nested_list.append(ge_item)

    json_paths = [
        os.path.join(EXPORT_DIR, f"gate_entry_purchase_closed_150_{DATE_STR}.json"),
        os.path.join(EXPORT_DIR, f"gate_entry_purchase_closed_{DATE_STR}.json")
    ]
    for jp in json_paths:
        with open(jp, mode="w", encoding="utf-8") as f:
            json.dump(nested_list, f, indent=2, default=clean_val)
        print(f"[+] Exported JSON to: {jp}")

    # 4. WRITE VALIDATION REPORT
    val_report_path = os.path.join(EXPORT_DIR, f"validation_report_150_{DATE_STR}.md")
    lines = []
    lines.append(f"# Validation Report: 150 Closed Purchase-Goods Gate-Entries Extract (LIVE)")
    lines.append(f"\n- **Generated At:** {datetime.now().strftime('%Y-%m-%d %H:%M:%S UTC+05:30')}")
    lines.append(f"- **Source Environment:** LIVE Supabase PostgreSQL (`aws-1-ap-south-1.pooler.supabase.com`)")
    lines.append(f"- **Total Closed Gate Entries Analyzed:** {len(nested_list)}")
    lines.append(f"- **Total Flat Records (GRN Line x QC Batch):** {len(rows)}")
    lines.append("\n---\n")

    lines.append("## Summary Statistics\n")
    lines.append(f"- **Total Purchase Order Value:** ₹{sum(float(inv.get('purchase_order', {}).get('po_header_total_amt_inr', 0) or 0) for ge in nested_list for inv in ge.get('invoices', [])):,.2f}")
    lines.append(f"- **Total Invoice Value Recorded:** ₹{sum(float(inv.get('invoice_amount_inr', 0) or 0) for ge in nested_list for inv in ge.get('invoices', [])):,.2f}")
    lines.append(f"- **Total Extra Charges Recorded:** ₹{sum(float(inv.get('extra_charges', {}).get('amount_inr', 0) or 0) for ge in nested_list for inv in ge.get('invoices', [])):,.2f}")
    
    # Financial reconciliation summary
    from collections import defaultdict
    ge_totals = defaultdict(float)
    ge_inv_amt = {}
    ge_inv_no = {}
    ge_terms = {}
    ge_types = {}
    for r in rows:
        ge_no = r["gate_entry_no"]
        ge_totals[ge_no] += float(r["grn_line_taxable_amt_inr"] or 0)
        ge_inv_amt[ge_no] = float(r["invoice_amount_inr"] or 0)
        ge_inv_no[ge_no] = r["invoice_no"]
        ge_terms[ge_no] = r["po_payment_terms"]
        ge_types[ge_no] = r["po_type"]

    passed_count = sum(1 for ge_no, sum_tot in ge_totals.items() if abs(sum_tot - ge_inv_amt[ge_no]) <= 1.0)
    lines.append(f"- **Financial Reconciliation Pass Rate:** {passed_count} / {len(ge_totals)} ({passed_count / len(ge_totals) * 100:.1f}%)")
    lines.append("\n---\n")

    lines.append("## Financial Reconciliation Samples (First 25 of 150)\n")
    lines.append("| Gate Entry No | Invoice No | PO Type | Sum Line Taxable (INR) | Invoice Amount (INR) | Discrepancy (INR) | Payment Terms | Audit Status |")
    lines.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
    for idx, (ge_no, sum_total) in enumerate(ge_totals.items()):
        if idx >= 25:
            break
        inv_amt = ge_inv_amt[ge_no]
        diff = abs(sum_total - inv_amt)
        status = "✅ PASS" if diff <= 1.0 else "⚠️ VARIANCE"
        lines.append(f"| {ge_no} | {ge_inv_no[ge_no]} | {ge_types[ge_no]} | {sum_total:,.2f} | {inv_amt:,.2f} | {diff:.2f} | {ge_terms[ge_no]} | {status} |")

    with open(val_report_path, mode="w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"[+] Exported Validation Report to: {val_report_path}")
    print("[*] All 150 live exports generated successfully!")

if __name__ == "__main__":
    run_export()
