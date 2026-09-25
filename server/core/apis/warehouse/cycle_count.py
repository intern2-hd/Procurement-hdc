import os
import io
import pandas as pd
from datetime import datetime
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.helpers import get_ist_now_aware

# Import models
from core.models.product.product import Product
from core.models.warehouse.cycle_count import (
    ProductBinStock,
    CycleCountBatch,
    CycleCountBatchItem,
)

cycle_count_resources = Blueprint("cycle_count_resources", __name__)


def get_column_mapping(df):
    cols = [str(c).lower().strip() for c in df.columns]
    mapping = {}

    sku_options = [
        "sku",
        "product sku",
        "sku code",
        "item code",
        "product_sku",
        "sku_code",
        "item_code",
    ]
    style_options = ["style", "style code", "style_code"]
    desc_options = [
        "sku desc",
        "sku_desc",
        "sku description",
        "description",
        "product name",
        "name",
        "product_description",
    ]
    mfg_options = ["mfg sku code", "mfg_sku_code", "mfg code", "mfg_code"]
    hierarchy_options = ["hierarchy code", "hierarchy_code", "category", "hierarchy"]
    size_options = ["size"]
    zone_options = ["zone"]
    bin_options = ["bin", "location", "bin name", "bin_name"]
    bucket_options = [
        "inv bucket",
        "inv_bucket",
        "bucket",
        "inventory bucket",
        "inventory_bucket",
    ]
    qty_options = ["total qty", "total_qty", "qty", "quantity", "total quantity"]
    available_options = [
        "available qty",
        "available_qty",
        "available",
        "available quantity",
        "avail qty",
    ]
    committed_options = [
        "committed qty",
        "committed_qty",
        "committed",
        "committed quantity",
        "comm qty",
    ]

    for orig_col in df.columns:
        c = orig_col.lower().strip()
        if c in sku_options:
            mapping["sku"] = orig_col
        elif c in style_options:
            mapping["style"] = orig_col
        elif c in desc_options:
            mapping["sku_desc"] = orig_col
        elif c in mfg_options:
            mapping["mfg_sku_code"] = orig_col
        elif c in hierarchy_options:
            mapping["hierarchy_code"] = orig_col
        elif c in size_options:
            mapping["size"] = orig_col
        elif c in zone_options:
            mapping["zone"] = orig_col
        elif c in bin_options:
            mapping["bin"] = orig_col
        elif c in bucket_options:
            mapping["inv_bucket"] = orig_col
        elif c in qty_options:
            mapping["total_qty"] = orig_col
        elif c in available_options:
            mapping["available_qty"] = orig_col
        elif c in committed_options:
            mapping["committed_qty"] = orig_col
    return mapping


def parse_date_value(val):
    if pd.isna(val):
        return None
    if isinstance(val, (datetime, pd.Timestamp)):
        return val.date()
    val_str = str(val).strip()
    # Try common formats: DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY, MM/DD/YYYY, YYYY/MM/DD
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(val_str, fmt).date()
        except ValueError:
            continue
    try:
        # Fallback to general parsing
        return pd.to_datetime(val_str).date()
    except Exception:
        return None


@cycle_count_resources.route(
    "/upload-main-stock", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])  # Admin, Manager, Warehouse
def upload_main_stock(user_id, user_role):
    import time

    start_time = time.time()
    print("[DEBUG] /upload-main-stock: Starting main stock bin upload processing...")

    file = request.files.get("file")
    if not file:
        print("[DEBUG] /upload-main-stock: No file provided")
        return APIResponse.respond({"message": "No file provided"}, 400)

    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in [".xlsx", ".xls", ".csv"]:
        print(f"[DEBUG] /upload-main-stock: Invalid file format {ext}")
        return APIResponse.respond(
            {"message": "Invalid file format. Please upload .xlsx, .xls or .csv"}, 400
        )

    try:
        file_content = file.read()
        in_memory_file = io.BytesIO(file_content)

        print("[DEBUG] /upload-main-stock: Reading spreadsheet...")
        if ext == ".csv":
            df = pd.read_csv(in_memory_file)
        else:
            df = pd.read_excel(in_memory_file, engine="openpyxl")

        t_read = time.time()
        print(
            f"[DEBUG] /upload-main-stock: Loaded file in {t_read - start_time:.4f}s. Total rows in file: {len(df)}"
        )

        # Strip spaces from column names
        df.columns = [str(c).strip() for c in df.columns]

        mapping = get_column_mapping(df)

        # Validate required columns
        required = ["sku", "bin", "inv_bucket"]
        missing = [r for r in required if r not in mapping]
        if missing:
            print(f"[DEBUG] /upload-main-stock: Missing required columns {missing}")
            return APIResponse.respond(
                {
                    "message": f"Missing required columns in spreadsheet. Identified mappings: {mapping}. Missing: {missing}"
                },
                400,
            )

        # Quantity validation: check for 'total_qty' OR both 'available_qty' and 'committed_qty'
        has_single_qty = "total_qty" in mapping
        has_split_qty = "available_qty" in mapping and "committed_qty" in mapping

        if not (has_single_qty or has_split_qty):
            print(
                f"[DEBUG] /upload-main-stock: Missing quantity columns. Mappings: {mapping}"
            )
            return APIResponse.respond(
                {
                    "message": "Missing quantity column in spreadsheet. We need either a 'Total Qty' column OR both 'Available Qty' and 'Committed Qty' columns."
                },
                400,
            )

        # Standardize columns
        sku_col = mapping["sku"]
        bin_col = mapping["bin"]
        bucket_col = mapping["inv_bucket"]

        df["clean_sku"] = df[sku_col].astype(str).str.strip()
        df["clean_bin"] = df[bin_col].astype(str).str.strip()
        df["clean_bucket"] = df[bucket_col].astype(str).str.strip()

        if has_split_qty:
            avail_col = mapping["available_qty"]
            comm_col = mapping["committed_qty"]
            print(
                f"[DEBUG] /upload-main-stock: Calculating total quantity as Available Qty ('{avail_col}') + Committed Qty ('{comm_col}')"
            )
            df["clean_qty"] = pd.to_numeric(df[avail_col], errors="coerce").fillna(
                0
            ).astype(int) + pd.to_numeric(df[comm_col], errors="coerce").fillna(
                0
            ).astype(
                int
            )
        else:
            qty_col = mapping["total_qty"]
            print(
                f"[DEBUG] /upload-main-stock: Using single Qty column ('{qty_col}') for stock quantity"
            )
            df["clean_qty"] = (
                pd.to_numeric(df[qty_col], errors="coerce").fillna(0).astype(int)
            )

        # Group and aggregate to handle duplicate rows in Excel
        groupby_cols = ["clean_sku", "clean_bin", "clean_bucket"]
        agg_rules = {"clean_qty": "sum"}

        optional_keys = [
            "style",
            "sku_desc",
            "mfg_sku_code",
            "hierarchy_code",
            "size",
            "zone",
        ]
        for key in optional_keys:
            if key in mapping:
                agg_rules[mapping[key]] = "first"

        grouped = df.groupby(groupby_cols).agg(agg_rules).reset_index()
        t_group = time.time()
        print(
            f"[DEBUG] /upload-main-stock: Grouped spreadsheet into {len(grouped)} unique items in {t_group - t_read:.4f}s"
        )

        # Bulk fetch existing products
        excel_skus = grouped["clean_sku"].unique().tolist()
        t_prod_start = time.time()
        products = Product.query.filter(Product.sku.in_(excel_skus)).all()
        product_map = {p.sku.strip().upper(): p.id for p in products}
        t_prod_end = time.time()
        print(
            f"[DEBUG] /upload-main-stock: Bulk fetched {len(products)} products in {t_prod_end - t_prod_start:.4f}s"
        )

        # Fetch all existing ProductBinStock records to compare and sync obsolete records
        t_stock_start = time.time()
        existing_stocks = ProductBinStock.query.all()
        t_stock_end = time.time()
        print(
            f"[DEBUG] /upload-main-stock: Fetched all {len(existing_stocks)} existing stocks in {t_stock_end - t_stock_start:.4f}s"
        )

        # Build in-memory lookup map: {(product_id, bin_val, bucket_val): record}
        existing_stock_map = {
            (s.product_id, s.bin.strip(), s.inv_bucket.strip()): s
            for s in existing_stocks
        }

        unmatched_skus = []
        updated_count = 0
        inserted_count = 0
        now = get_ist_now_aware()

        new_stocks_to_insert = []

        t_loop_start = time.time()
        for _, row in grouped.iterrows():
            sku_val = str(row["clean_sku"]).strip()
            bin_val = str(row["clean_bin"]).strip()
            bucket_val = str(row["clean_bucket"]).strip()
            qty_val = int(row["clean_qty"])

            prod_id = product_map.get(sku_val.upper())
            if not prod_id:
                unmatched_skus.append(sku_val)
                continue

            style_val = (
                str(row[mapping["style"]]).strip()
                if "style" in mapping and pd.notna(row[mapping["style"]])
                else None
            )
            desc_val = (
                str(row[mapping["sku_desc"]]).strip()
                if "sku_desc" in mapping and pd.notna(row[mapping["sku_desc"]])
                else None
            )
            mfg_val = (
                str(row[mapping["mfg_sku_code"]]).strip()
                if "mfg_sku_code" in mapping and pd.notna(row[mapping["mfg_sku_code"]])
                else None
            )
            hier_val = (
                str(row[mapping["hierarchy_code"]]).strip()
                if "hierarchy_code" in mapping
                and pd.notna(row[mapping["hierarchy_code"]])
                else None
            )
            size_val = (
                str(row[mapping["size"]]).strip()
                if "size" in mapping and pd.notna(row[mapping["size"]])
                else None
            )
            zone_val = (
                str(row[mapping["zone"]]).strip()
                if "zone" in mapping and pd.notna(row[mapping["zone"]])
                else None
            )

            # Look up from the in-memory dictionary
            key = (prod_id, bin_val, bucket_val)
            existing = existing_stock_map.get(key)

            if existing:
                # Perform a dirty check: only update if fields actually changed
                changed = (
                    existing.sku != sku_val
                    or existing.total_qty != qty_val
                    or existing.style != style_val
                    or existing.sku_desc != desc_val
                    or existing.mfg_sku_code != mfg_val
                    or existing.hierarchy_code != hier_val
                    or existing.size != size_val
                    or existing.zone != zone_val
                )
                if changed:
                    existing.sku = sku_val
                    existing.total_qty = qty_val
                    existing.style = style_val
                    existing.sku_desc = desc_val
                    existing.mfg_sku_code = mfg_val
                    existing.hierarchy_code = hier_val
                    existing.size = size_val
                    existing.zone = zone_val
                    existing.updated_at = now
                    updated_count += 1
            else:
                new_bin_stock = ProductBinStock(
                    product_id=prod_id,
                    sku=sku_val,
                    style=style_val,
                    sku_desc=desc_val,
                    mfg_sku_code=mfg_val,
                    hierarchy_code=hier_val,
                    size=size_val,
                    zone=zone_val,
                    bin=bin_val,
                    inv_bucket=bucket_val,
                    total_qty=qty_val,
                    updated_at=now,
                )
                new_stocks_to_insert.append(new_bin_stock)
                existing_stock_map[key] = new_bin_stock
                inserted_count += 1

        t_loop_end = time.time()
        print(
            f"[DEBUG] /upload-main-stock: In-memory mapping check completed in {t_loop_end - t_loop_start:.4f}s. Updates to perform: {updated_count}. Inserts to perform: {inserted_count}."
        )

        if new_stocks_to_insert:
            t_bulk_start = time.time()
            db.session.bulk_save_objects(new_stocks_to_insert)
            t_bulk_end = time.time()
            print(
                f"[DEBUG] /upload-main-stock: Bulk saved new insert objects in {t_bulk_end - t_bulk_start:.4f}s"
            )

        # Identify and delete obsolete stock bin allocations
        spreadsheet_keys = set()
        for _, row in grouped.iterrows():
            sku_val = str(row["clean_sku"]).strip()
            bin_val = str(row["clean_bin"]).strip()
            bucket_val = str(row["clean_bucket"]).strip()
            prod_id = product_map.get(sku_val.upper())
            if prod_id:
                spreadsheet_keys.add((prod_id, bin_val, bucket_val))

        obsolete_ids = []
        for s in existing_stocks:
            key = (s.product_id, s.bin.strip(), s.inv_bucket.strip())
            if key not in spreadsheet_keys:
                obsolete_ids.append(s.id)

        if obsolete_ids:
            t_del_start = time.time()
            chunk_size = 1000
            for i in range(0, len(obsolete_ids), chunk_size):
                chunk = obsolete_ids[i : i + chunk_size]
                ProductBinStock.query.filter(ProductBinStock.id.in_(chunk)).delete(
                    synchronize_session=False
                )
            print(
                f"[DEBUG] /upload-main-stock: Deleted {len(obsolete_ids)} obsolete stock bin records in {time.time() - t_del_start:.4f}s"
            )

        t_commit_start = time.time()
        db.session.commit()
        t_commit_end = time.time()
        print(
            f"[DEBUG] /upload-main-stock: Database committed in {t_commit_end - t_commit_start:.4f}s. Total execution time: {t_commit_end - start_time:.4f}s"
        )

        untouched_count = (
            len(grouped) - len(unmatched_skus) - updated_count - inserted_count
        )

        return APIResponse.respond(
            {
                "message": f"Successfully processed main stock bin spreadsheet. Total: {len(grouped)}, Updated: {updated_count}, Inserted: {inserted_count}, Already up-to-date: {untouched_count}, Unmatched SKUs: {len(set(unmatched_skus))}.",
                "updated": updated_count,
                "inserted": inserted_count,
                "untouched": untouched_count,
                "unmatched_skus": list(set(unmatched_skus)),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        print(f"[DEBUG] /upload-main-stock ERROR: {str(e)}")
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/create-batch", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create_batch(user_id, user_role):
    import time

    start_time = time.time()
    print("[DEBUG] /create-batch: Starting batch creation...")

    batch_date_str = request.form.get("batch_date")
    if not batch_date_str:
        print("[DEBUG] /create-batch: Missing batch_date")
        return APIResponse.respond(
            {"message": "batch_date is required (YYYY-MM-DD)"}, 400
        )

    try:
        batch_date = datetime.strptime(batch_date_str, "%Y-%m-%d").date()
    except ValueError:
        print(f"[DEBUG] /create-batch: Invalid date format {batch_date_str}")
        return APIResponse.respond(
            {"message": "Invalid date format. Use YYYY-MM-DD"}, 400
        )

    try:
        now = get_ist_now_aware()
        today_ist = now.date()

        # Enforce Stock Bin Upload timing constraint
        latest_stock_item = ProductBinStock.query.order_by(
            ProductBinStock.updated_at.desc()
        ).first()
        if not latest_stock_item:
            print("[DEBUG] /create-batch: No stock bin data in DB")
            return APIResponse.respond(
                {
                    "message": "No stock bin data exists in the database. Please upload the main stock bin spreadsheet first."
                },
                400,
            )

        # Check if the date of latest stock item is today
        if latest_stock_item.updated_at.date() != today_ist:
            print(
                f"[DEBUG] /create-batch: Main stock bin has not been uploaded today. Latest date: {latest_stock_item.updated_at.date()}"
            )
            return APIResponse.respond(
                {
                    "message": f"Main stock bin master has not been uploaded today ({today_ist.strftime('%d-%m-%Y')}). Please upload today's stock bin Excel first."
                },
                400,
            )

        # Guard batch recreation (only FinishedGoods batches or legacy NULL batches)
        batch = CycleCountBatch.query.filter(
            CycleCountBatch.batch_date == batch_date,
            db.or_(
                CycleCountBatch.batch_type == "FinishedGoods",
                CycleCountBatch.batch_type.is_(None),
            ),
        ).first()
        if batch and batch.status == "Completed":
            print(
                f"[DEBUG] /create-batch: Completed batch already exists for {batch_date}"
            )
            return APIResponse.respond(
                {
                    "message": "A completed batch already exists for this date. You cannot overwrite a completed batch."
                },
                400,
            )

        # Extract SKUs from the 3 files
        detected_skus = set()
        unmatched_skus = set()

        t_db_skus_start = time.time()
        all_products = Product.query.with_entities(Product.id, Product.sku).all()
        db_sku_map = {p.sku.strip().upper(): p.id for p in all_products}
        db_sku_set = set(db_sku_map.keys())
        t_db_skus_end = time.time()
        print(
            f"[DEBUG] /create-batch: Loaded {len(all_products)} products from DB in {t_db_skus_end - t_db_skus_start:.4f}s"
        )

        # Collect SKUs across uploaded files
        transaction_file = request.files.get("transaction_file")
        if transaction_file and transaction_file.filename != "":
            t_file_start = time.time()
            ext = os.path.splitext(transaction_file.filename)[1].lower()
            file_content = transaction_file.read()
            in_memory = io.BytesIO(file_content)

            if ext == ".csv":
                df = pd.read_csv(in_memory)
            else:
                df = pd.read_excel(in_memory, engine="openpyxl")

            df.columns = [str(c).strip() for c in df.columns]

            # Find SKU column
            sku_col_options = [
                "sku",
                "product sku",
                "item code",
                "sku code",
                "product_sku",
                "sku_code",
                "item_code",
                "material",
                "style",
            ]
            sku_col = next(
                (c for c in df.columns if c.lower().strip() in sku_col_options), None
            )

            # Find Transaction Date column
            date_col_options = [
                "transaction date",
                "transaction_date",
                "date",
                "tx_date",
                "tr_date",
                "tx date",
                "tr date",
                "date of transaction",
            ]
            date_col = next(
                (c for c in df.columns if c.lower().strip() in date_col_options), None
            )

            cols_lower = [str(c).lower().strip() for c in df.columns]
            has_bin_col = any(c in ["bin", "bin location", "bin_location", "bin name"] for c in cols_lower)
            has_bucket_col = any(c in ["inv bucket", "inv_bucket", "bucket", "inventory bucket"] for c in cols_lower)

            if has_bin_col and has_bucket_col and not date_col:
                return APIResponse.respond(
                    {
                        "message": "It appears you uploaded the Main Stock Bin Master spreadsheet instead of a daily Movement/Transaction report. Please upload the transaction/movement report file containing transactions for the selected batch date."
                    },
                    400,
                )

            if not sku_col:
                print(
                    f"[DEBUG] /create-batch: Missing SKU column in transaction file. Columns: {df.columns.tolist()}"
                )
                return APIResponse.respond(
                    {
                        "message": "Missing SKU/Item Code column in the uploaded transaction file."
                    },
                    400,
                )

            if not date_col:
                return APIResponse.respond(
                    {
                        "message": "Missing Transaction Date column in the uploaded file. A transaction/movement report must include a date column (e.g. 'Transaction Date' or 'Date') to filter transactions for the selected batch date."
                    },
                    400,
                )

            print(
                f"[DEBUG] /create-batch: Processing transaction file. SKU column: '{sku_col}', Date column: '{date_col}'"
            )

            rows_processed = 0
            date_matched_rows = 0

            for _, row in df.iterrows():
                sku_val = str(row[sku_col]).strip() if pd.notna(row[sku_col]) else None
                if not sku_val or sku_val.lower() == "nan":
                    continue

                rows_processed += 1

                # Validate date matches batch_date
                row_date = parse_date_value(row[date_col])
                if row_date != batch_date:
                    continue

                date_matched_rows += 1
                sku_upper = sku_val.upper()
                if sku_upper in db_sku_set:
                    detected_skus.add(sku_upper)
                else:
                    unmatched_skus.add(sku_val)

            print(
                f"[DEBUG] /create-batch: Finished single file processing in {time.time() - t_file_start:.4f}s. Rows processed: {rows_processed}, Date matched: {date_matched_rows}, Detected SKUs: {len(detected_skus)}"
            )

        else:
            # Legacy 3-file upload
            file_keys = ["sales_file", "movement_file", "adjustment_file"]
            for key in file_keys:
                t_file_start = time.time()
                file = request.files.get(key)
                if not file or file.filename == "":
                    continue

                ext = os.path.splitext(file.filename)[1].lower()
                file_content = file.read()
                in_memory = io.BytesIO(file_content)

                if ext == ".csv":
                    df = pd.read_csv(in_memory)
                else:
                    df = pd.read_excel(in_memory, engine="openpyxl")

                df.columns = [str(c).strip() for c in df.columns]

                # Find SKU column
                sku_col_options = [
                    "sku",
                    "product sku",
                    "item code",
                    "sku code",
                    "product_sku",
                    "sku_code",
                    "item_code",
                    "material",
                    "style",
                ]
                sku_col = next(
                    (c for c in df.columns if c.lower().strip() in sku_col_options),
                    None,
                )

                # Check if there is a transaction date column in the legacy file too
                date_col_options = [
                    "transaction date",
                    "transaction_date",
                    "date",
                    "tx_date",
                    "tr_date",
                    "tx date",
                    "tr date",
                    "date of transaction",
                ]
                date_col = next(
                    (c for c in df.columns if c.lower().strip() in date_col_options),
                    None,
                )

                cols_lower = [str(c).lower().strip() for c in df.columns]
                has_bin_col = any(c in ["bin", "bin location", "bin_location", "bin name"] for c in cols_lower)
                has_bucket_col = any(c in ["inv bucket", "inv_bucket", "bucket", "inventory bucket"] for c in cols_lower)

                if has_bin_col and has_bucket_col and not date_col:
                    return APIResponse.respond(
                        {
                            "message": f"File '{file.filename}' (Key: {key}) appears to be the Main Stock Bin Master spreadsheet instead of a daily Movement/Sales report."
                        },
                        400,
                    )

                if sku_col:
                    for _, row in df.iterrows():
                        sku_val = (
                            str(row[sku_col]).strip()
                            if pd.notna(row[sku_col])
                            else None
                        )
                        if not sku_val or sku_val.lower() == "nan":
                            continue

                        # If there is a date column, validate it matches batch_date
                        if date_col:
                            row_date = parse_date_value(row[date_col])
                            if row_date != batch_date:
                                continue

                        sku_upper = sku_val.upper()
                        if sku_upper in db_sku_set:
                            detected_skus.add(sku_upper)
                        else:
                            unmatched_skus.add(sku_val)

                print(
                    f"[DEBUG] /create-batch: Processed file '{file.filename}' (Key: {key}) in {time.time() - t_file_start:.4f}s. Detected total unique SKUs so far: {len(detected_skus)}"
                )

        if not detected_skus:
            print(
                "[DEBUG] /create-batch: No valid product SKUs detected in uploaded files matching the batch date"
            )
            return APIResponse.respond(
                {
                    "message": "No valid product SKUs were detected in the uploaded files for the selected batch date. Please ensure the Excel contains a transaction matching the batch date."
                },
                400,
            )

        confirm_large_batch = (
            str(request.form.get("confirm_large_batch", "")).lower() in ["true", "1", "yes"]
        )

        if len(detected_skus) > 400 and not confirm_large_batch:
            print(
                f"[DEBUG] /create-batch: SKU count exceeds 400 ({len(detected_skus)} SKUs), confirmation required"
            )
            return APIResponse.respond(
                {
                    "message": f"Large batch detected: {len(detected_skus)} unique SKUs found in uploaded file(s). Daily cycle count batches typically contain under 300 SKUs. Please confirm if you wish to proceed.",
                    "requires_confirmation": True,
                    "sku_count": len(detected_skus),
                },
                400,
            )
        elif len(detected_skus) > 400 and confirm_large_batch:
            print(
                f"[DEBUG] /create-batch: Large batch confirmed by user ({len(detected_skus)} SKUs). Proceeding with creation."
            )

        # 7-day restriction rule (only consider FinishedGoods or legacy batches)
        from datetime import timedelta

        seven_days_ago = batch_date - timedelta(days=7)
        recently_counted_items = (
            CycleCountBatchItem.query.join(CycleCountBatch)
            .filter(
                CycleCountBatch.batch_date >= seven_days_ago,
                CycleCountBatch.batch_date < batch_date,
                db.or_(
                    CycleCountBatch.batch_type == "FinishedGoods",
                    CycleCountBatch.batch_type.is_(None),
                ),
                CycleCountBatchItem.physical_qty.isnot(None),
            )
            .with_entities(CycleCountBatchItem.sku)
            .all()
        )
        recently_counted_skus = {
            item.sku.strip().upper() for item in recently_counted_items
        }

        excluded_skus_list = []
        filtered_detected_skus = set()
        for sku in detected_skus:
            if sku in recently_counted_skus:
                excluded_skus_list.append(sku)
            else:
                filtered_detected_skus.add(sku)

        print(
            f"[DEBUG] /create-batch: Out of {len(detected_skus)} detected SKUs, excluded {len(excluded_skus_list)} SKUs counted in the last 7 days (since {seven_days_ago})"
        )
        detected_skus = filtered_detected_skus

        if not detected_skus:
            print(
                "[DEBUG] /create-batch: No SKUs remaining after applying 7-day constraint filtering"
            )
            return APIResponse.respond(
                {
                    "message": "All detected SKUs were already counted in another batch in the last 7 days. No new items need to be verified.",
                    "unmatched_skus": list(unmatched_skus),
                    "excluded_skus": excluded_skus_list,
                },
                200,
            )

        # Batch transaction management
        t_batch_start = time.time()
        if batch:
            # Delete pending batch items to recreate
            CycleCountBatchItem.query.filter_by(batch_id=batch.id).delete()
            print(
                f"[DEBUG] /create-batch: Deleted existing pending batch items in {time.time() - t_batch_start:.4f}s"
            )
        else:
            # Create new batch record
            batch_name = f"Batch - {batch_date.strftime('%d %B %Y')}"
            batch = CycleCountBatch(
                batch_date=batch_date,
                batch_name=batch_name,
                batch_type="FinishedGoods",
                location="Ahmedabad",
                status="Pending",
                created_at=now,
            )
            db.session.add(batch)
            db.session.flush()
            print(
                f"[DEBUG] /create-batch: Created batch '{batch.batch_name}' in {time.time() - t_batch_start:.4f}s"
            )

        # Populate batch items from bin allocations
        db_skus_by_upper = {p.sku.upper(): p.sku for p in all_products}
        items_created = 0

        # Bulk fetch all relevant ProductBinStock records for the detected products
        t_bins_start = time.time()
        detected_prod_ids = [db_sku_map[s] for s in detected_skus if s in db_sku_map]
        bins_by_prod = {}
        if detected_prod_ids:
            chunk_size = 1000
            all_bins = []
            for i in range(0, len(detected_prod_ids), chunk_size):
                chunk = detected_prod_ids[i : i + chunk_size]
                all_bins.extend(
                    ProductBinStock.query.filter(
                        ProductBinStock.product_id.in_(chunk)
                    ).all()
                )
            for b in all_bins:
                if b.product_id not in bins_by_prod:
                    bins_by_prod[b.product_id] = []
                bins_by_prod[b.product_id].append(b)
        t_bins_end = time.time()
        print(
            f"[DEBUG] /create-batch: Bulk fetched {len(bins_by_prod)} product bin allocations in {t_bins_end - t_bins_start:.4f}s"
        )

        batch_items_to_create = []

        t_loop_start = time.time()
        for sku_upper in detected_skus:
            prod_id = db_sku_map[sku_upper]
            db_sku = db_skus_by_upper[sku_upper]

            bins = bins_by_prod.get(prod_id, [])
            if not bins:
                # Placeholder unassigned item
                item = CycleCountBatchItem(
                    batch_id=batch.id,
                    product_id=prod_id,
                    sku=db_sku,
                    bin="Unassigned",
                    inv_bucket="Unassigned",
                    system_qty=0,
                    status="Pending",
                )
                batch_items_to_create.append(item)
                items_created += 1
            else:
                for b in bins:
                    item = CycleCountBatchItem(
                        batch_id=batch.id,
                        product_id=prod_id,
                        sku=db_sku,
                        bin=b.bin,
                        inv_bucket=b.inv_bucket,
                        system_qty=b.total_qty,
                        status="Pending",
                    )
                    batch_items_to_create.append(item)
                    items_created += 1
        t_loop_end = time.time()
        print(
            f"[DEBUG] /create-batch: Prepared {items_created} batch items in memory in {t_loop_end - t_loop_start:.4f}s"
        )

        t_commit_start = time.time()
        if batch_items_to_create:
            db.session.bulk_save_objects(batch_items_to_create)
        db.session.commit()
        t_commit_end = time.time()
        print(
            f"[DEBUG] /create-batch: Database committed in {t_commit_end - t_commit_start:.4f}s. Total execution time: {t_commit_end - start_time:.4f}s"
        )

        return APIResponse.respond(
            {
                "message": f"Successfully created day batch '{batch.batch_name}'. Added {items_created} items for counting.",
                "batch_id": batch.id,
                "batch_name": batch.batch_name,
                "items_count": items_created,
                "unmatched_skus": list(unmatched_skus),
                "excluded_skus": excluded_skus_list,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        print(f"[DEBUG] /create-batch ERROR: {str(e)}")
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/batches", methods=["GET"], strict_slashes=False)
@check_jwt
def list_batches(user_id, user_role):
    try:
        # Only return Finished Goods batches — RawMaterial batches have their own dashboard.
        # Also include legacy NULL batch_type rows (created before RawMaterial type existed —
        # those are all finished goods batches).
        batches = CycleCountBatch.query.filter(
            db.or_(
                CycleCountBatch.batch_type == "FinishedGoods",
                CycleCountBatch.batch_type.is_(None),
            )
        ).order_by(
            CycleCountBatch.batch_date.desc()
        ).all()
        batch_ids = [b.id for b in batches]
        stats_map = {}
        if batch_ids:
            from sqlalchemy import func, case

            stats_rows = (
                db.session.query(
                    CycleCountBatchItem.batch_id,
                    func.count(CycleCountBatchItem.id).label("total_items"),
                    func.count(
                        case((CycleCountBatchItem.status != "Pending", 1), else_=None)
                    ).label("completed_items"),
                    func.count(func.distinct(CycleCountBatchItem.sku)).label("total_skus"),
                )
                .filter(CycleCountBatchItem.batch_id.in_(batch_ids))
                .group_by(CycleCountBatchItem.batch_id)
                .all()
            )
            for row in stats_rows:
                stats_map[row.batch_id] = {
                    "total_items": row.total_items,
                    "completed_items": row.completed_items,
                    "total_skus": row.total_skus,
                }

        res = []
        for b in batches:
            stats = stats_map.get(
                b.id, {"total_items": 0, "completed_items": 0, "total_skus": 0}
            )
            res.append(
                {
                    "id": b.id,
                    "batch_date": b.batch_date.isoformat(),
                    "batch_name": b.batch_name,
                    "status": b.status,
                    "created_at": b.created_at.isoformat(),
                    "completed_at": (
                        b.completed_at.isoformat() if b.completed_at else None
                    ),
                    "total_items": stats["total_items"],
                    "completed_items": stats["completed_items"],
                    "total_skus": stats["total_skus"],
                }
            )
        return APIResponse.respond(res, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))


def _get_batch_data_by_status(batch, statuses):
    from sqlalchemy.orm import aliased
    from core.models.user.user import User

    User_counter = aliased(User)
    User_rectifier = aliased(User)

    query = (
        db.session.query(
            CycleCountBatchItem.id,
            CycleCountBatchItem.sku,
            CycleCountBatchItem.product_id,
            Product.name.label("product_name"),
            Product.image_url.label("image_url"),
            CycleCountBatchItem.bin,
            CycleCountBatchItem.inv_bucket,
            CycleCountBatchItem.system_qty,
            CycleCountBatchItem.physical_qty,
            CycleCountBatchItem.status,
            CycleCountBatchItem.counted_at,
            User_counter.email.label("counter_email"),
            CycleCountBatchItem.rectified_physical_qty,
            CycleCountBatchItem.remarks,
            CycleCountBatchItem.rectification_reason,
            User_rectifier.email.label("rectifier_email"),
            CycleCountBatchItem.rectified_at,
        )
        .outerjoin(Product, CycleCountBatchItem.product_id == Product.id)
        .outerjoin(User_counter, CycleCountBatchItem.counted_by == User_counter.id)
        .outerjoin(
            User_rectifier, CycleCountBatchItem.rectified_by == User_rectifier.id
        )
        .filter(CycleCountBatchItem.batch_id == batch.id)
    )

    if statuses:
        query = query.filter(CycleCountBatchItem.status.in_(statuses))

    query = query.order_by(CycleCountBatchItem.bin.asc(), CycleCountBatchItem.sku.asc())
    items = query.all()

    # Group items by SKU
    sku_groups = {}
    for row in items:
        sku = row.sku
        if sku not in sku_groups:
            sku_groups[sku] = {
                "sku": sku,
                "product_id": row.product_id,
                "product_name": row.product_name if row.product_name else "Unknown SKU",
                "image_url": (
                    safe_image_url(row.image_url)
                    if safe_image_url(row.image_url)
                    else None
                ),
                "items": [],
            }

        sku_groups[sku]["items"].append(
            {
                "id": row.id,
                "bin": row.bin,
                "inv_bucket": row.inv_bucket,
                "system_qty": row.system_qty,
                "physical_qty": row.physical_qty,
                "status": row.status,
                "counted_at": row.counted_at.isoformat() if row.counted_at else None,
                "counted_by": row.counter_email if row.counter_email else None,
                "rectified_physical_qty": row.rectified_physical_qty,
                "remarks": row.remarks,
                "rectification_reason": row.rectification_reason,
                "rectified_by": row.rectifier_email if row.rectifier_email else None,
                "rectified_at": (
                    row.rectified_at.isoformat() if row.rectified_at else None
                ),
            }
        )

    for group in sku_groups.values():
        statuses_list = []
        for it in group["items"]:
            status = it["status"]
            if status == "Completed" and it["physical_qty"] == it["system_qty"]:
                status = "Matched"
                it["status"] = "Matched"
            statuses_list.append(status)

        if "Pending" in statuses_list:
            group["status"] = "Pending"
        elif "Completed" in statuses_list:
            group["status"] = "Completed"
        elif "Closed" in statuses_list:
            group["status"] = "Closed"
        else:
            group["status"] = "Matched"

    sku_list = list(sku_groups.values())

    from sqlalchemy import func, case

    sku_statuses = (
        db.session.query(
            CycleCountBatchItem.sku,
            func.max(case((CycleCountBatchItem.status == "Pending", 1), else_=0)).label(
                "has_pending"
            ),
            func.max(
                case(
                    (
                        (CycleCountBatchItem.status == "Completed")
                        & (
                            CycleCountBatchItem.physical_qty
                            != CycleCountBatchItem.system_qty
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("has_rectification"),
            func.max(case((CycleCountBatchItem.status == "Closed", 1), else_=0)).label(
                "has_closed"
            ),
        )
        .filter(CycleCountBatchItem.batch_id == batch.id)
        .group_by(CycleCountBatchItem.sku)
        .all()
    )

    tab_counts = {"PENDING": 0, "RECTIFICATION": 0, "COMPLETED": 0, "CLOSED": 0}

    for row in sku_statuses:
        if row.has_pending:
            tab_counts["PENDING"] += 1
        elif row.has_rectification:
            tab_counts["RECTIFICATION"] += 1
        elif row.has_closed:
            tab_counts["CLOSED"] += 1
        else:
            tab_counts["COMPLETED"] += 1

    total_skus = len(sku_statuses)
    total_bins = db.session.query(CycleCountBatchItem.id).filter_by(batch_id=batch.id).count()
    counted_bins = db.session.query(CycleCountBatchItem.id).filter(
        CycleCountBatchItem.batch_id == batch.id,
        CycleCountBatchItem.status != "Pending",
    ).count()

    return {
        "id": batch.id,
        "batch_date": batch.batch_date.isoformat(),
        "batch_name": batch.batch_name,
        "status": batch.status,
        "created_at": batch.created_at.isoformat(),
        "completed_at": batch.completed_at.isoformat() if batch.completed_at else None,
        "skus": sku_list,
        "tab_counts": tab_counts,
        "total_skus": total_skus,
        "total_bins": total_bins,
        "counted_bins": counted_bins,
    }


@cycle_count_resources.route(
    "/batch/<int:batch_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_batch_details(user_id, user_role, batch_id):
    try:
        batch = CycleCountBatch.query.filter(
            CycleCountBatch.id == batch_id,
            db.or_(
                CycleCountBatch.batch_type == "FinishedGoods",
                CycleCountBatch.batch_type.is_(None),
            ),
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        # Pending and Rectification tabs need "Pending" and "Completed" statuses
        data = _get_batch_data_by_status(batch, ["Pending", "Completed"])
        return APIResponse.respond(data, 200)

    except Exception as e:
        return HDCoError.server_error(error=str(e))


@cycle_count_resources.route(
    "/batch/<int:batch_id>/completed", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_batch_completed(user_id, user_role, batch_id):
    try:
        batch = CycleCountBatch.query.filter(
            CycleCountBatch.id == batch_id,
            db.or_(
                CycleCountBatch.batch_type == "FinishedGoods",
                CycleCountBatch.batch_type.is_(None),
            ),
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        data = _get_batch_data_by_status(batch, ["Matched"])
        return APIResponse.respond(data, 200)

    except Exception as e:
        return HDCoError.server_error(error=str(e))


@cycle_count_resources.route(
    "/batch/<int:batch_id>/closed", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_batch_closed(user_id, user_role, batch_id):
    try:
        batch = CycleCountBatch.query.filter(
            CycleCountBatch.id == batch_id,
            db.or_(
                CycleCountBatch.batch_type == "FinishedGoods",
                CycleCountBatch.batch_type.is_(None),
            ),
        ).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        data = _get_batch_data_by_status(batch, ["Closed"])
        return APIResponse.respond(data, 200)

    except Exception as e:
        return HDCoError.server_error(error=str(e))


@cycle_count_resources.route("/update-item", methods=["POST"], strict_slashes=False)
@check_jwt
def update_item(user_id, user_role):
    data = request.get_json() or {}
    item_id = data.get("item_id")
    physical_qty = data.get("physical_qty")

    if item_id is None or physical_qty is None:
        return APIResponse.respond(
            {"message": "item_id and physical_qty are required"}, 400
        )

    try:
        physical_qty = int(physical_qty)
    except ValueError:
        return APIResponse.respond({"message": "physical_qty must be an integer"}, 400)

    try:
        item = CycleCountBatchItem.query.get(item_id)
        if not item:
            return APIResponse.respond({"message": "Item not found"}, 404)

        if item.status == "Closed":
            return APIResponse.respond(
                {"message": "Item is already closed/rectified and locked"}, 400
            )

        item.physical_qty = physical_qty
        if physical_qty == item.system_qty:
            item.status = "Matched"
        else:
            item.status = "Completed"
        item.counted_at = get_ist_now_aware()
        item.counted_by = user_id

        db.session.flush()

        # Check if all items in batch are Matched or Closed (meaning counting and rectifications are complete)
        pending_or_completed_count = CycleCountBatchItem.query.filter(
            CycleCountBatchItem.batch_id == item.batch_id,
            CycleCountBatchItem.status.in_(["Pending", "Completed"]),
        ).count()

        if pending_or_completed_count == 0:
            item.batch.status = "Completed"
            item.batch.completed_at = get_ist_now_aware()
        else:
            # If we were Completed, but now have Pending or Completed items, revert batch status to Pending
            item.batch.status = "Pending"
            item.batch.completed_at = None

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Item count updated successfully",
                "item": {
                    "id": item.id,
                    "sku": item.sku,
                    "bin": item.bin,
                    "inv_bucket": item.inv_bucket,
                    "system_qty": item.system_qty,
                    "physical_qty": item.physical_qty,
                    "status": item.status,
                },
                "batch_status": item.batch.status,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/complete-sku", methods=["POST"], strict_slashes=False)
@check_jwt
def complete_sku(user_id, user_role):
    data = request.get_json() or {}
    batch_id = data.get("batch_id")
    sku = data.get("sku")

    if not batch_id or not sku:
        return APIResponse.respond({"message": "batch_id and sku are required"}, 400)

    try:
        items = CycleCountBatchItem.query.filter_by(batch_id=batch_id, sku=sku).all()
        if not items:
            return APIResponse.respond(
                {"message": "No items found for this SKU in the batch"}, 404
            )

        if items[0].batch.status == "Completed":
            # Wait, even if the batch is Completed (which means all are Matched or Closed), we lock it
            return APIResponse.respond(
                {"message": "Batch is already completed and locked"}, 400
            )

        now = get_ist_now_aware()
        for item in items:
            if item.status == "Pending":
                # If physical_qty is not set, default it to the system_qty (assumed correct by worker verification)
                if item.physical_qty is None:
                    item.physical_qty = item.system_qty

                if item.physical_qty == item.system_qty:
                    item.status = "Matched"
                else:
                    item.status = "Completed"
                item.counted_at = now
                item.counted_by = user_id

        db.session.flush()

        # Check if all items in batch are Matched or Closed (meaning counting and rectifications are complete)
        pending_or_completed_count = CycleCountBatchItem.query.filter(
            CycleCountBatchItem.batch_id == batch_id,
            CycleCountBatchItem.status.in_(["Pending", "Completed"]),
        ).count()

        if pending_or_completed_count == 0:
            batch = CycleCountBatch.query.get(batch_id)
            if batch:
                batch.status = "Completed"
                batch.completed_at = now

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"SKU {sku} verification completed successfully",
                "batch_status": items[0].batch.status,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/add-batch-bin", methods=["POST"], strict_slashes=False)
@check_jwt
def add_batch_bin(user_id, user_role):
    data = request.get_json() or {}
    batch_id = data.get("batch_id")
    sku = data.get("sku")
    bin_name = data.get("bin")
    inv_bucket = data.get("inv_bucket")
    physical_qty = data.get("physical_qty")

    if not all([batch_id, sku, bin_name, inv_bucket]):
        return APIResponse.respond(
            {"message": "batch_id, sku, bin, and inv_bucket are required"}, 400
        )

    if physical_qty is not None:
        try:
            physical_qty = int(physical_qty)
        except ValueError:
            return APIResponse.respond(
                {"message": "physical_qty must be an integer"}, 400
            )

    try:
        # Lookup product
        product = Product.query.filter_by(sku=sku).first()
        if not product:
            return APIResponse.respond(
                {"message": f"Product SKU {sku} not found in database"}, 404
            )

        batch = CycleCountBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        if batch.status == "Completed":
            return APIResponse.respond(
                {"message": "Batch is completed and locked"}, 400
            )

        now = get_ist_now_aware()

        # Check if this item is already in the batch
        existing_item = CycleCountBatchItem.query.filter_by(
            batch_id=batch_id,
            product_id=product.id,
            bin=bin_name,
            inv_bucket=inv_bucket,
        ).first()

        if existing_item:
            if existing_item.status == "Closed":
                return APIResponse.respond(
                    {"message": "Item is already closed/rectified and locked"}, 400
                )
            # Update the existing one instead of duplicate
            if physical_qty is not None:
                existing_item.physical_qty = physical_qty
                if physical_qty == existing_item.system_qty:
                    existing_item.status = "Matched"
                else:
                    existing_item.status = "Completed"
                existing_item.counted_at = now
                existing_item.counted_by = user_id
            db.session.flush()
        else:
            # Find system qty in ProductBinStock
            bin_stock = ProductBinStock.query.filter_by(
                product_id=product.id, bin=bin_name, inv_bucket=inv_bucket
            ).first()

            system_qty = bin_stock.total_qty if bin_stock else 0

            # If not in ProductBinStock, add it
            if not bin_stock:
                bin_stock = ProductBinStock(
                    product_id=product.id,
                    sku=sku,
                    bin=bin_name,
                    inv_bucket=inv_bucket,
                    total_qty=0,
                    updated_at=now,
                )
                db.session.add(bin_stock)
                db.session.flush()

            # Create the batch item
            status_val = "Pending"
            if physical_qty is not None:
                status_val = "Matched" if physical_qty == system_qty else "Completed"

            new_item = CycleCountBatchItem(
                batch_id=batch_id,
                product_id=product.id,
                sku=sku,
                bin=bin_name,
                inv_bucket=inv_bucket,
                system_qty=system_qty,
                physical_qty=physical_qty,
                status=status_val,
                counted_at=now if physical_qty is not None else None,
                counted_by=user_id if physical_qty is not None else None,
            )
            db.session.add(new_item)
            db.session.flush()

        # Check if all items in batch are Matched or Closed (meaning counting and rectifications are complete)
        pending_or_completed_count = CycleCountBatchItem.query.filter(
            CycleCountBatchItem.batch_id == batch_id,
            CycleCountBatchItem.status.in_(["Pending", "Completed"]),
        ).count()

        if pending_or_completed_count == 0:
            batch.status = "Completed"
            batch.completed_at = now

        db.session.commit()

        return APIResponse.respond(
            {"message": f"Successfully added bin {bin_name} to SKU {sku}."}, 200
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/rectify-sku", methods=["POST"], strict_slashes=False)
@check_jwt
def rectify_sku(user_id, user_role):
    data = request.get_json() or {}
    batch_id = data.get("batch_id")
    sku = data.get("sku")
    rectified_physical_qty = data.get("rectified_physical_qty")
    rectified_qty_map = data.get("rectified_qty_map") or {}
    rectification_reason = data.get("rectification_reason")
    remarks = data.get("remarks")

    if not batch_id or not sku:
        return APIResponse.respond({"message": "batch_id and sku are required"}, 400)

    # Standardize reason options
    valid_reasons = ["System Count Mistake", "Physical Count Mistake"]
    if rectification_reason not in valid_reasons:
        return APIResponse.respond(
            {"message": f"rectification_reason must be one of {valid_reasons}"}, 400
        )

    try:
        # Fetch items of this SKU in the batch
        items = CycleCountBatchItem.query.filter_by(batch_id=batch_id, sku=sku).all()
        if not items:
            return APIResponse.respond(
                {"message": "No items found for this SKU in the batch"}, 404
            )

        now = get_ist_now_aware()

        for item in items:
            # We rectify unmatched items (status == "Completed")
            if item.status == "Completed":
                qty_val = None
                # Check item-specific rectified qty
                if str(item.id) in rectified_qty_map or item.id in rectified_qty_map:
                    qty_val = rectified_qty_map.get(
                        str(item.id)
                    ) or rectified_qty_map.get(item.id)
                elif rectified_physical_qty is not None:
                    qty_val = rectified_physical_qty

                if qty_val is not None:
                    try:
                        item.rectified_physical_qty = int(qty_val)
                    except ValueError:
                        return APIResponse.respond(
                            {"message": "rectified_physical_qty must be an integer"},
                            400,
                        )

                item.status = "Closed"
                item.remarks = remarks
                item.rectification_reason = rectification_reason
                item.rectified_by = user_id
                item.rectified_at = now

        db.session.flush()

        # Check if all items in batch are Matched or Closed (meaning counting and rectifications are complete)
        pending_or_completed_count = CycleCountBatchItem.query.filter(
            CycleCountBatchItem.batch_id == batch_id,
            CycleCountBatchItem.status.in_(["Pending", "Completed"]),
        ).count()

        batch = CycleCountBatch.query.get(batch_id)
        if pending_or_completed_count == 0 and batch:
            batch.status = "Completed"
            if not batch.completed_at:
                batch.completed_at = now

        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"SKU {sku} successfully rectified and closed.",
                "batch_status": batch.status if batch else "Completed",
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)
