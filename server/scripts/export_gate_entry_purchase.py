#!/usr/bin/env python3
"""
Reusable Export Script for Hair Drama Company (HDC) Accounts Team:
Extracts Closed Purchase-Goods Gate-Entries with Invoices, GRNs, POs, SKUs and QC Batches.
Generates:
  1. Flat CSV (.csv)
  2. Professional Excel Spreadsheet (.xlsx) with Clickable Invoice URLs
  3. Hierarchical JSON (.json)

Usage:
    python export_gate_entry_purchase.py --limit 10
    python export_gate_entry_purchase.py --limit 50 --from-date 2026-07-01 --to-date 2026-08-31 --location Ahmedabad
"""

import argparse
import csv
import json
import os
import sys
from datetime import datetime, date
from decimal import Decimal

# Server path discovery
script_dir = os.path.dirname(os.path.abspath(__file__))
possible_server_paths = [
    os.path.join(script_dir, "server"),
    os.path.abspath(os.path.join(script_dir, "..")),
    script_dir,
    r"c:\Users\Utsav\HairDrama_internal\server"
]
for p in possible_server_paths:
    if os.path.isdir(os.path.join(p, "core")):
        if p not in sys.path:
            sys.path.insert(0, p)
        break

try:
    from core import app, db
    from sqlalchemy import text
except ImportError as e:
    print(f"Error: Could not import Flask/SQLAlchemy app from 'core': {e}")
    print("Ensure you run this script within the Python virtual environment (.venv).")
    sys.exit(1)

try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter
    HAS_OPENPYXL = True
except ImportError:
    HAS_OPENPYXL = False

CSV_COLS = [
    "gate_entry_no",
    "gate_entry_date",
    "entry_type",
    "status",
    "closed_at",
    "vehicle_no",
    "invoice_no",
    "invoice_date",
    "invoice_amount_inr",
    "invoice_file_name",
    "invoice_file_url",
    "invoice_download_url",
    "grn_no",
    "grn_date",
    "vendor_code",
    "vendor_name",
    "vendor_gstin",
    "po_no",
    "po_date",
    "po_status",
    "po_line_no",
    "po_qty",
    "po_rate_inr",
    "po_line_amount_inr",
    "sku_code",
    "sku_name",
    "uom",
    "hsn_code",
    "received_qty",
    "invoice_qty",
    "invoice_rate_inr",
    "gst_pct",
    "line_total_inr",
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

def clean_val(val):
    if val is None:
        return None
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    if isinstance(val, Decimal):
        return float(val)
    return val

def build_query(from_date=None, to_date=None, location=None):
    where_clauses = [
        "ge.process_type = 'purchase_goods'",
        "(ge.status = 'closed' OR ge.closed_at IS NOT NULL)",
        "ge.identified_items IS NOT NULL",
        "json_array_length(ge.identified_items) > 0",
        "EXISTS (SELECT 1 FROM po_invoice pi WHERE pi.gate_entry_id = ge.id AND (pi.is_challan IS FALSE OR pi.is_challan IS NULL))"
    ]

    params = {}

    if from_date:
        where_clauses.append("ge.in_time >= :from_date")
        params["from_date"] = f"{from_date} 00:00:00"

    if to_date:
        where_clauses.append("ge.in_time <= :to_date")
        params["to_date"] = f"{to_date} 23:59:59"

    if location and location.lower() != "all":
        where_clauses.append("LOWER(ge.location) = LOWER(:location)")
        params["location"] = location

    where_sql = " AND ".join(where_clauses)

    query = f"""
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
            ge.total_grn_qty,
            ge.identified_items,
            ge.created_at AS ge_created_at
        FROM gate_entries ge
        WHERE {where_sql}
        ORDER BY COALESCE(ge.closed_at, ge.updated_at, ge.created_at) DESC
        LIMIT :limit
    ),
    expanded_items AS (
        SELECT 
            rge.ge_id,
            (item_elem->>'skuid')::int AS item_skuid,
            item_elem->>'sku' AS item_sku,
            (item_elem->>'qty')::numeric AS invoice_qty,
            (item_elem->>'received_qty')::numeric AS received_qty,
            (item_elem->>'rate')::numeric AS invoice_rate_inr,
            (item_elem->>'total_amount')::numeric AS item_total_amount,
            item_elem->>'uom' AS item_uom
        FROM recent_gate_entries rge,
        LATERAL json_array_elements(rge.identified_items) AS item_elem
        WHERE item_elem->>'sku' IS NOT NULL
    )
    SELECT 
        -- Gate-entry
        rge.gate_entry_no,
        to_char(rge.gate_entry_date, 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS gate_entry_date,
        rge.entry_type,
        rge.ge_status AS status,
        to_char(rge.closed_at, 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS closed_at,
        NULL::text AS vehicle_no,

        -- Invoice
        rge.invoice_no,
        COALESCE(to_char(pi.created_at, 'YYYY-MM-DD'), to_char(rge.gate_entry_date, 'YYYY-MM-DD')) AS invoice_date,
        ROUND(SUM(ei.item_total_amount) OVER(PARTITION BY rge.ge_id), 2) AS invoice_amount_inr,
        pi.file_name AS invoice_file_name,
        pi.file_url AS invoice_file_url,
        pi.download_url AS invoice_download_url,

        -- GRN
        rge.grn_no,
        COALESCE(to_char(pi.grn_date, 'YYYY-MM-DD'), to_char(rge.grn_done_at, 'YYYY-MM-DD')) AS grn_date,

        -- Vendor
        COALESCE(m.vendor_code, u.id) AS vendor_code,
        COALESCE(u.name, rge.ge_vendor_name) AS vendor_name,
        NULL::text AS vendor_gstin,

        -- PO header
        rge.po_number AS po_no,
        to_char(COALESCE(m.po_created_date, m.date::timestamp), 'YYYY-MM-DD') AS po_date,
        COALESCE(m.purchase_state, 'CLOSED') AS po_status,

        -- PO line
        COALESCE(sb.id, row_number() OVER (PARTITION BY rge.ge_id ORDER BY ei.item_sku)) AS po_line_no,
        sb.qty AS po_qty,
        sb.rate AS po_rate_inr,
        ROUND((COALESCE(sb.qty, 0) * COALESCE(sb.rate, 0))::numeric, 2) AS po_line_amount_inr,

        -- SKU
        p.sku AS sku_code,
        p.name AS sku_name,
        COALESCE(p.unit_of_measure, ei.item_uom) AS uom,
        h.code AS hsn_code,

        -- Received
        ei.received_qty,
        ei.invoice_qty,
        ei.invoice_rate_inr,
        COALESCE(sb.tax, h.tax, 0)::numeric AS gst_pct,
        ROUND((ei.received_qty * ei.invoice_rate_inr)::numeric, 2) AS line_total_inr,

        -- QC batch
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
    JOIN expanded_items ei ON ei.ge_id = rge.ge_id
    LEFT JOIN products p ON p.id = ei.item_skuid
    LEFT JOIN hsn_code h ON h.id = p.hsn
    LEFT JOIN mr m ON m.po_number = rge.po_number
    LEFT JOIN users u ON u.id = m.vendor_code
    LEFT JOIN sku_bifurcation sb ON sb.mrid = m.id AND sb.skuid = ei.item_skuid
    LEFT JOIN (
        SELECT DISTINCT ON (gate_entry_id) *
        FROM po_invoice
        WHERE gate_entry_id IS NOT NULL 
          AND (is_challan IS FALSE OR is_challan IS NULL)
        ORDER BY gate_entry_id, id DESC
    ) pi ON pi.gate_entry_id = rge.ge_id
    LEFT JOIN qc_batches qb ON qb.gate_entry_id = rge.ge_id
    LEFT JOIN qc_batch_items qbi ON qbi.batch_id = qb.id AND qbi.sku_id = ei.item_skuid
    LEFT JOIN users inspector ON inspector.id = qb.created_by
    ORDER BY rge.closed_at DESC, rge.gate_entry_no, ei.item_sku, qb.batch_no;
    """
    return query, params

def export_to_excel(rows, xlsx_path):
    if not HAS_OPENPYXL:
        print("[!] openpyxl is not installed. Skipping .xlsx export.")
        return

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Closed Gate Entries"
    ws.views.sheetView[0].showGridLines = True

    header_fill = PatternFill(start_color="1F4E79", end_color="1F4E79", fill_type="solid")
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
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    ws.row_dimensions[1].height = 28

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
                if "amount" in col_name or "rate" in col_name or "total" in col_name:
                    cell.number_format = "#,##0.00"
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                elif "qty" in col_name or "pct" in col_name:
                    cell.number_format = "#,##0.000"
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
        ws.column_dimensions[col_letter].width = max(max_len + 3, 12)

    ws.freeze_panes = "A2"
    wb.save(xlsx_path)
    print(f"[+] Professional Excel spreadsheet exported to: {xlsx_path}")

def main():
    parser = argparse.ArgumentParser(description="Export Closed Purchase-Goods Gate-Entries for Accounts / Snowflake.")
    parser.add_argument("--limit", type=int, default=10, help="Number of closed gate-entries to extract (default: 10)")
    parser.add_argument("--from-date", type=str, default=None, help="Filter from gate entry date (YYYY-MM-DD)")
    parser.add_argument("--to-date", type=str, default=None, help="Filter to gate entry date (YYYY-MM-DD)")
    parser.add_argument("--location", type=str, default=None, help="Filter by location (e.g. Ahmedabad)")
    parser.add_argument("--output-dir", type=str, default="./exports", help="Directory where files will be saved (default: ./exports)")
    args = parser.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    today_str = datetime.now().strftime("%Y%m%d")

    query, params = build_query(args.from_date, args.to_date, args.location)
    params["limit"] = args.limit

    print(f"[*] Connecting to database and running extract (Limit: {args.limit})...")
    with app.app_context():
        results = db.session.execute(text(query), params).fetchall()
        rows = [dict(r._mapping) for r in results]

    if not rows:
        print("[!] No records matched the specified filters.")
        return

    unique_ge = len(set(r["gate_entry_no"] for r in rows))
    print(f"[+] Retrieved {len(rows)} flat rows across {unique_ge} gate entries.")

    # 1. Write CSV
    csv_filename = f"gate_entry_purchase_closed_{today_str}.csv"
    csv_path = os.path.join(args.output_dir, csv_filename)
    with open(csv_path, mode="w", newline="", encoding="utf-8") as f:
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
    print(f"[+] Flat CSV exported to: {csv_path}")

    # 2. Write Excel (.xlsx)
    xlsx_filename = f"gate_entry_purchase_closed_{today_str}.xlsx"
    xlsx_path = os.path.join(args.output_dir, xlsx_filename)
    export_to_excel(rows, xlsx_path)

    # 3. Write Nested JSON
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
                "grn": {
                    "grn_no": r["grn_no"],
                    "grn_date": r["grn_date"]
                },
                "purchase_order": {
                    "po_no": r["po_no"],
                    "po_date": r["po_date"],
                    "po_status": r["po_status"]
                },
                "skus": OrderedDict()
            }

        sku_code = r["sku_code"]
        if sku_code not in ge_map[ge_no]["invoices"][inv_no]["skus"]:
            ge_map[ge_no]["invoices"][inv_no]["skus"][sku_code] = {
                "sku_code": r["sku_code"],
                "sku_name": r["sku_name"],
                "uom": r["uom"],
                "hsn_code": r["hsn_code"],
                "po_line": {
                    "po_line_no": clean_val(r["po_line_no"]),
                    "po_qty": clean_val(r["po_qty"]),
                    "po_rate_inr": clean_val(r["po_rate_inr"]),
                    "po_line_amount_inr": clean_val(r["po_line_amount_inr"])
                },
                "received": {
                    "received_qty": clean_val(r["received_qty"]),
                    "invoice_qty": clean_val(r["invoice_qty"]),
                    "invoice_rate_inr": clean_val(r["invoice_rate_inr"]),
                    "gst_pct": clean_val(r["gst_pct"]),
                    "line_total_inr": clean_val(r["line_total_inr"])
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

    json_filename = f"gate_entry_purchase_closed_{today_str}.json"
    json_path = os.path.join(args.output_dir, json_filename)
    with open(json_path, mode="w", encoding="utf-8") as f:
        json.dump(nested_list, f, indent=2, default=clean_val)
    print(f"[+] Nested JSON exported to: {json_path}")
    print("[*] Extraction completed successfully!")

if __name__ == "__main__":
    main()
