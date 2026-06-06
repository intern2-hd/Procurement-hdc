# core/libs/bulk_import_sales.py

import logging
import uuid
import pandas as pd
from flask import request
from core import db, cache
from core.models.sales.sales_data import (
    SalesData,
    TopSalesData,
    ProductMTDSales,
    ChannelKPIData,
)  # Assuming your SalesData model is here
from .response import APIResponse
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy import delete
import pytz
from datetime import datetime
from core.models.app_settings import AppSettings
from core.models.product.product import Product, ProductStatusEnum, TypeEnum
import re
from datetime import datetime, timedelta

# --- Logger Setup ---
logger = logging.getLogger("hdco.bulk_import.sales")


def update_last_upload_timestamp(key):
    """Updates or creates a timestamp in AppSettings for a specific key."""
    try:
        now = datetime.now(pytz.timezone("Asia/Kolkata")).isoformat()
        setting = AppSettings.query.filter_by(setting_key=key).first()

        if setting:
            setting.setting_value = now
        else:
            new_setting = AppSettings(setting_key=key, setting_value=now)
            db.session.add(new_setting)

        db.session.commit()
    except Exception as e:
        logger.error(f"Failed to update AppSetting {key}: {str(e)}")
        db.session.rollback()


def _audit(event: str, import_id: str = None, **kv):
    """A helper for structured logging."""
    extra = {"event": event, "feature": "sales_import"}
    if import_id:
        extra["import_id"] = import_id
    extra.update(kv)
    logger.info(f"{event} ({kv})", extra=extra)


# --- Main Entry Point ---
def bulk_import_sales_data():
    """
    Handles the entire process of uploading and importing sales data from a CSV/Excel file.
    """
    import_id = str(uuid.uuid4())[:8]
    _audit("sales_import_start", import_id=import_id)

    if "file" not in request.files:
        _audit("import_abort", import_id=import_id, reason="file_missing")
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = request.files["file"]

    try:
        # 1. Read file into a pandas DataFrame
        df = _read_file_to_dataframe(file)

        # 2. Validate columns and prepare data
        df, col_map = _validate_and_prepare_dataframe(df)

        # 3. Process the data in batches and insert into the database
        processed_count = _process_sales_in_batches(df, col_map, import_id)

        _audit("sales_import_complete", import_id=import_id, inserted=processed_count)
        return APIResponse.respond(
            {
                "message": f"Successfully imported {processed_count} sales records",
                "import_id": import_id,
            },
            200,
        )

    except ValueError as ve:
        _audit("validation_error", import_id=import_id, error=str(ve))
        return APIResponse.respond({"message": str(ve), "import_id": import_id}, 400)

    except Exception as exc:
        logger.exception(f"Import {import_id} unhandled error: {str(exc)}")
        db.session.rollback()
        _audit("import_failure", import_id=import_id, error=str(exc))
        return APIResponse.respond(
            {"message": f"An error occurred: {exc}", "import_id": import_id}, 500
        )


# --- Helper Functions ---


def _read_file_to_dataframe(file, sheet_name=0):
    """Reads an uploaded .csv or .xlsx file into a DataFrame with encoding fallback."""
    filename = file.filename.lower()

    if filename.endswith(".xlsx"):
        return pd.read_excel(file, sheet_name=sheet_name)

    if filename.endswith(".csv"):
        try:
            # Try standard UTF-8 first
            return pd.read_csv(file)
        except UnicodeDecodeError:
            # Fallback to 'latin1' (ISO-8859-1) which handles special characters
            # common in Excel exports like the non-breaking space (0xA0)
            file.seek(0)  # Reset file pointer after failed read
            return pd.read_csv(file, encoding="latin1", low_memory=False)

    raise ValueError("Unsupported file type (please use .csv or .xlsx)")


def _validate_and_prepare_dataframe(df: pd.DataFrame):
    """
    Validates that the required columns exist and renames them for the database.
    """
    # Normalize column headers (e.g., "  Column Name  " -> "column name")
    df.columns = [c.strip().lower() for c in df.columns]

    # Define required columns and their target database names
    required_cols = {
        "order_no": "order_no",
        "channel_name": "channel_name",
        "order_date": "order_date",
        "product_id": "item_code",
        "product_qty": "order_quantity",
    }

    # Check for missing columns
    missing_cols = [csv_col for csv_col in required_cols if csv_col not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required columns in file: {', '.join(missing_cols)}")

    # Create a mapping from original (lowercase) names to DB names
    col_map = {df_col: db_col for df_col, db_col in required_cols.items()}

    # Select and rename columns at the same time
    df_prepared = df[list(required_cols.keys())].rename(columns=col_map)

    return df_prepared, col_map


def _process_sales_in_batches(df: pd.DataFrame, col_map: dict, import_id: str):
    """
    Processes the DataFrame in batches to efficiently insert data.
    """
    BATCH_SIZE = 200  # Process 200 rows at a time
    total_rows = len(df)
    total_processed = 0

    _audit(
        "batch_processing_start",
        import_id=import_id,
        total=total_rows,
        batch_size=BATCH_SIZE,
    )

    for start in range(0, total_rows, BATCH_SIZE):
        batch_df = df.iloc[start : start + BATCH_SIZE]

        # Prepare the data payload for bulk insert
        payload = []
        for _, row in batch_df.iterrows():
            # Convert 'Order Date' to date object, ignoring time part
            order_date = pd.to_datetime(row["order_date"]).date()

            # Ensure quantity is a whole number
            order_quantity = int(row["order_quantity"])
            order_no = row["order_no"]

            payload.append(
                {
                    "channel_name": row["channel_name"],
                    "order_date": order_date,
                    "item_code": row["item_code"],
                    "order_quantity": order_quantity,
                    "order_no": order_no,
                }
            )

        # Insert the batch into the database
        if payload:
            from sqlalchemy.dialects.postgresql import insert

            stmt = insert(SalesData).values(payload).on_conflict_do_nothing()
            db.session.execute(stmt)
            db.session.commit()

        total_processed += len(batch_df)
        _audit(
            "batch_complete",
            import_id=import_id,
            processed=len(batch_df),
            total_processed=total_processed,
        )

    return total_processed


def bulk_import_top_80_sales_data():
    import_id = str(uuid.uuid4())[:8]
    _audit("top_80_import_start", import_id=import_id)

    # 1. File presence check
    if "file" not in request.files:
        _audit("import_abort", import_id=import_id, reason="file_missing")
        return APIResponse.respond({"message": "No file uploaded"}, 400)

    file = request.files["file"]
    filename = file.filename.lower()

    # 2. Enforce XLSX only
    if not filename.endswith(".xlsx"):
        return APIResponse.respond(
            {"message": "This import accepts only .xlsx files (Top 80 + KPI required)"},
            400,
        )

    # 3. Extract date from filename
    match = re.search(r"\d{4}-\d{2}-\d{2}", filename)
    if not match:
        return APIResponse.respond(
            {"message": "Filename must contain date like YYYY-MM-DD"},
            400,
        )

    file_date = datetime.strptime(match.group(), "%Y-%m-%d").date()

    try:
        # 4. Load Excel
        xl = pd.ExcelFile(file)

        target_top_80 = "Top n Products by channel"
        target_kpi = "KPIs by channel"

        # 5. Validate required sheets
        if target_top_80 not in xl.sheet_names or target_kpi not in xl.sheet_names:
            return APIResponse.respond(
                {
                    "message": (
                        "Excel must contain both sheets: "
                        "'Top n Products by channel' and 'KPIs by channel'"
                    )
                },
                400,
            )

        # 6. Parse sheets
        df_top_80 = xl.parse(target_top_80)
        df_kpi = xl.parse(target_kpi, header=0)

        # 7. Process BOTH inside same transaction
        _internal_process_top_80(df_top_80, file_date)
        _internal_process_kpis(df_kpi, file_date)

        # 8. Single atomic commit
        db.session.commit()

        # 9. Cleanup
        cache.clear()
        update_last_upload_timestamp("last_top_80_upload_time")
        update_last_upload_timestamp("last_kpi_upload_time")

        _audit("top_80_import_complete", import_id=import_id, date=str(file_date))

        return APIResponse.respond(
            {
                "message": "Top 80 and KPI imported successfully",
                "import_id": import_id,
                "metric_date": str(file_date),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        logger.exception(f"Top 80 + KPI Import Failed: {str(e)}")
        return APIResponse.respond(
            {"message": f"Import failed: {str(e)}"},
            500,
        )


def bulk_import_mtd_sales_data():
    import_id = str(uuid.uuid4())[:8]
    _audit("mtd_import_start", import_id=import_id)

    if "file" not in request.files:
        return APIResponse.respond({"message": "No file uploaded"}, 400)

    file = request.files["file"]
    filename = file.filename.lower()

    # Extract month from filename (e.g. "report-2026-06-01.xlsx" → "2026-06")
    date_match = re.search(r"\d{4}-\d{2}-\d{2}", filename)
    if date_match:
        file_date = datetime.strptime(date_match.group(), "%Y-%m-%d").date()
        month = file_date.strftime("%Y-%m")
    else:
        # Fallback to current month if no date in filename
        month = datetime.now().strftime("%Y-%m")

    try:
        target_sheet = "Top n Products by MTD"
        if filename.endswith(".xlsx"):
            xl = pd.ExcelFile(file)
            df = (
                xl.parse(target_sheet)
                if target_sheet in xl.sheet_names
                else xl.parse(0)
            )
        else:
            df = _read_file_to_dataframe(file)

        # 2. Aggressive Column Cleaning (Same as Top 80)
        df.columns = (
            df.columns.str.strip()
            .str.upper()
            .str.replace(r"\(.*?\)", "", regex=True)  # removes (?) or (₹)
            .str.replace(" ", "_")
            .str.replace(r"_+", "_", regex=True)
            .str.strip("_")
        )
        df.columns = [c.strip().upper() for c in df.columns]

        # Helper for numeric cleaning
        def clean_num(val):
            if pd.isna(val) or val == "" or str(val).strip().lower() == "nan":
                return 0.0
            try:
                return float(str(val).replace(",", "").strip())
            except:
                return 0.0

        # 1. Standardize and Aggregate
        df = df.dropna(subset=["PRODUCT_ID", "CHANNEL_NAME"])
        if "QTY_MTD" in df.columns:
            df["QTY_MTD"] = df["QTY_MTD"].apply(clean_num)

        # Check for the cleaned version of the amount column
        amt_col = "SALE_AMOUNT_MTD"
        if amt_col in df.columns:
            df[amt_col] = df[amt_col].apply(clean_num)
        else:
            # Fallback check if the column name is different
            found_amt_col = [c for c in df.columns if "SALE_AMOUNT" in c and "MTD" in c]
            if found_amt_col:
                amt_col = found_amt_col[0]
                df[amt_col] = df[amt_col].apply(clean_num)

        df_aggregated = (
            df.groupby(["CHANNEL_NAME", "PRODUCT_ID"])
            .agg({"QTY_MTD": "sum", amt_col: "sum"})
            .reset_index()
        )

        # 2. FIND MISSING SKUs (The Fix)
        unique_file_skus = set(df_aggregated["PRODUCT_ID"].unique())

        # Get SKUs that already exist
        existing_skus_rows = (
            db.session.query(Product.sku)
            .filter(Product.sku.in_(unique_file_skus))
            .all()
        )
        existing_skus = set(sku for (sku,) in existing_skus_rows)

        # SKUs in file but NOT in DB
        missing_skus = unique_file_skus - existing_skus

        # 3. AUTO-CREATE MISSING PRODUCTS
        if missing_skus:
            new_products = []
            for sku in missing_skus:
                new_products.append(
                    {
                        "sku": sku,
                        "name": f"Added via Sales Upload: {sku}",
                        "status": ProductStatusEnum.active,  # Keep it active so it shows in dashboard
                        "type": TypeEnum.finished_goods,
                        "description": "Auto-created due to missing SKU in sales import",
                    }
                )

            # Bulk insert new products
            db.session.execute(insert(Product).values(new_products))
            db.session.flush()  # Ensure they exist before we hit the FK in MTD table
            _audit("missing_skus_created", import_id=import_id, count=len(new_products))

        # 4. PREPARE MTD PAYLOAD
        payload = []
        for _, row in df_aggregated.iterrows():
            payload.append(
                {
                    "sku": str(row["PRODUCT_ID"]),
                    "channel_name": str(row["CHANNEL_NAME"]),
                    "month": month,
                    "qty_mtd": float(row["QTY_MTD"]),
                    "sale_amount_mtd": float(row[amt_col]),
                    "target_amount": 0.0,
                }
            )

        # 5. UPSERT MTD DATA
        if payload:
            for i in range(0, len(payload), 200):
                batch = payload[i : i + 200]
                stmt = insert(ProductMTDSales).values(batch)
                update_stmt = stmt.on_conflict_do_update(
                    constraint="unique_sku_channel_month_mtd",
                    set_={
                        "qty_mtd": stmt.excluded.qty_mtd,
                        "sale_amount_mtd": stmt.excluded.sale_amount_mtd,
                    },
                )
                db.session.execute(update_stmt)

            db.session.commit()
            update_last_upload_timestamp("last_mtd_upload_time")
            cache.clear()

        return APIResponse.respond(
            {
                "message": f"Updated {len(payload)} MTD records. Created {len(missing_skus)} new products.",
                "import_id": import_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        logger.exception(f"MTD Import Failed: {str(e)}")
        return APIResponse.respond({"message": f"Import failed: {str(e)}"}, 500)


def _internal_process_top_80(df, file_date):
    # Standardize columns
    df.columns = (
        df.columns.str.strip()
        .str.upper()
        .str.replace(r"\(.*?\)", "", regex=True)
        .str.replace(" ", "_")
        .str.replace(r"_+", "_", regex=True)
        .str.strip("_")
    )

    def clean_num(val):
        if pd.isna(val) or val == "" or val == "NaN":
            return 0
        try:
            return float(str(val).replace(",", ""))
        except:
            return 0

    numeric_cols = [
        "QTY_YESTERDAY",
        "SALE_AMOUNT_YESTERDAY",
        "QTY_LAST7D",
        "SALE_AMOUNT_LAST7D",
        "QTY_LAST30D",
        "SALE_AMOUNT_LAST30D",
    ]

    for col in numeric_cols:
        if col in df.columns:
            df[col] = df[col].apply(clean_num)

    df = df.dropna(subset=["PRODUCT_ID"])
    agg_map = {
        "PRODUCT_NAME": "first",
        "CATEGORY": "first",
        "QTY_YESTERDAY": "sum",
        "SALE_AMOUNT_YESTERDAY": "sum",
        "QTY_LAST7D": "sum",
        "SALE_AMOUNT_LAST7D": "sum",
        "QTY_LAST30D": "sum",
        "SALE_AMOUNT_LAST30D": "sum",
    }
    df_aggregated = (
        df.groupby(["CHANNEL_NAME", "PRODUCT_ID"]).agg(agg_map).reset_index()
    )

    cutoff_date = file_date - timedelta(days=7)

    db.session.execute(
        delete(TopSalesData).where(TopSalesData.metric_date <= cutoff_date)
    )
    db.session.flush()

    # Prepare and Insert
    payload = []
    for _, row in df_aggregated.iterrows():
        payload.append(
            {
                "metric_date": file_date,
                "channel_name": row["CHANNEL_NAME"],
                "product_id": str(row["PRODUCT_ID"]),
                "product_name": row["PRODUCT_NAME"],
                "qty_yesterday": int(row.get("QTY_YESTERDAY", 0)),
                "sale_amount_yesterday": row.get("SALE_AMOUNT_YESTERDAY", 0),
                "qty_last7d": int(row.get("QTY_LAST7D", 0)),
                "sale_amount_last7d": row.get("SALE_AMOUNT_LAST7D", 0),
                "qty_last30d": int(row.get("QTY_LAST30D", 0)),
                "sale_amount_last30d": row.get("SALE_AMOUNT_LAST30D", 0),
                "category": row.get("CATEGORY"),
            }
        )

    if payload:
        for i in range(0, len(payload), 200):
            batch = payload[i : i + 200]

            stmt = insert(TopSalesData).values(batch)

            upsert_stmt = stmt.on_conflict_do_update(
                constraint="unique_top_sales_day",
                set_={
                    "product_name": stmt.excluded.product_name,
                    "qty_yesterday": stmt.excluded.qty_yesterday,
                    "sale_amount_yesterday": stmt.excluded.sale_amount_yesterday,
                    "qty_last7d": stmt.excluded.qty_last7d,
                    "sale_amount_last7d": stmt.excluded.sale_amount_last7d,
                    "qty_last30d": stmt.excluded.qty_last30d,
                    "sale_amount_last30d": stmt.excluded.sale_amount_last30d,
                    "category": stmt.excluded.category,
                },
            )

            db.session.execute(upsert_stmt)


def _internal_process_mtd(df, import_id, month):
    # Standardize columns
    df.columns = (
        df.columns.str.strip()
        .str.upper()
        .str.replace(r"\(.*?\)", "", regex=True)
        .str.replace(" ", "_")
        .str.replace(r"_+", "_", regex=True)
        .str.strip("_")
    )

    def clean_num(val):
        if pd.isna(val) or val == "" or str(val).strip().lower() == "nan":
            return 0.0
        try:
            return float(str(val).replace(",", "").strip())
        except:
            return 0.0

    df = df.dropna(subset=["PRODUCT_ID", "CHANNEL_NAME"])
    df["QTY_MTD"] = df["QTY_MTD"].apply(clean_num)

    # Dynamically find the sale amount column since it was "SALE_AMOUNT_MTD (?)"
    amt_col = (
        "SALE_AMOUNT_MTD" if "SALE_AMOUNT_MTD" in df.columns else "SALE_AMOUNT_MTD"
    )
    df[amt_col] = df[amt_col].apply(clean_num)

    df_aggregated = (
        df.groupby(["CHANNEL_NAME", "PRODUCT_ID"])
        .agg({"QTY_MTD": "sum", amt_col: "sum"})
        .reset_index()
    )

    # Missing SKU Logic
    unique_file_skus = set(df_aggregated["PRODUCT_ID"].astype(str).unique())
    existing_skus_rows = (
        db.session.query(Product.sku).filter(Product.sku.in_(unique_file_skus)).all()
    )
    existing_skus = set(sku for (sku,) in existing_skus_rows)
    missing_skus = unique_file_skus - existing_skus

    if missing_skus:
        new_prods = [
            {
                "sku": sku,
                "name": f"Added via Sales Upload: {sku}",
                "status": ProductStatusEnum.active,
                "type": TypeEnum.finished_goods,
                "description": "Auto-created due to missing SKU",
            }
            for sku in missing_skus
        ]
        db.session.execute(insert(Product).values(new_prods))
        db.session.flush()  # Sync but don't commit

    # Upsert
    payload = []
    for _, row in df_aggregated.iterrows():
        payload.append(
            {
                "sku": str(row["PRODUCT_ID"]),
                "channel_name": str(row["CHANNEL_NAME"]),
                "month": month,
                "qty_mtd": float(row["QTY_MTD"]),
                "sale_amount_mtd": float(row[amt_col]),
                "target_amount": 0.0,
            }
        )

    if payload:
        for i in range(0, len(payload), 200):
            batch = payload[i : i + 200]
            stmt = insert(ProductMTDSales).values(batch)
            update_stmt = stmt.on_conflict_do_update(
                constraint="unique_sku_channel_month_mtd",
                set_={
                    "qty_mtd": stmt.excluded.qty_mtd,
                    "sale_amount_mtd": stmt.excluded.sale_amount_mtd,
                },
            )
            db.session.execute(update_stmt)

    # NOTE: No commit here!


def _internal_process_kpis(df, file_date):
    """
    Parses 'KPIs by channel' sheet.
    Reads the 'Daily' column section and maps metrics to the database.
    """
    # 1. Identify Channels from Row 0 (Section 'Daily')
    # According to the sheet structure, Daily channels are in cols 1-16
    channels = df.iloc[0, 1:17].tolist()

    # 2. Map sheet row labels to Database Column Names
    kpi_map = {
        "GMV": "gmv",
        "UNITS_SOLD": "units_sold",
        "TOTAL_ORDERS": "total_orders",
        "AVERAGE_ORDER_VALUE": "aov",
        "AVERAGE_SELLING_PRICE": "asp",
        "BASKET_SIZE": "basket_size",
        "MARKETING_SPEND": "marketing_spend",
        "MARKETING_ORDERS": "marketing_orders",
        "MARKETING_REVENUE": "marketing_revenue",
        "ROAS": "roas",
    }

    # 3. Initialize data structure
    # We skip NA channels or the 'Total' column if you don't want to store aggregated data
    channel_data_map = {
        ch: {
            "channel_name": ch,
            "metric_date": file_date,
        }
        for ch in channels
        if pd.notna(ch) and str(ch).lower() != "total"
    }

    # 4. Iterate through rows to extract metrics
    for i in range(len(df)):
        raw_label = str(df.iloc[i, 0]).strip()

        # Apply the exact same logic as your column cleaning:
        # 1. Remove anything in brackets (₹), (Qty), etc.
        # 2. Convert to Upper
        # 3. Replace spaces with underscores
        clean_label = (
            re.sub(r"\(.*?\)", "", raw_label).strip().upper().replace(" ", "_")
        )
        # Collapse multiple underscores if they exist
        metric_label = re.sub(r"_+", "_", clean_label).strip("_")

        if metric_label in kpi_map:
            db_field = kpi_map[metric_label]

            # Values for this metric across channels
            for col_idx, channel_name in enumerate(channels):
                if channel_name not in channel_data_map:
                    continue

                val = df.iloc[i, col_idx + 1]

                # Numeric cleaning (same logic as other sheets)
                if pd.isna(val) or val == "" or str(val).lower() == "nan":
                    val = 0.0
                else:
                    try:
                        val = float(str(val).replace(",", "").strip())
                    except:
                        val = 0.0

                channel_data_map[channel_name][db_field] = val

    payload = list(channel_data_map.values())

    # 5. Delete and Insert (Atomic)
    cutoff_date = file_date - timedelta(days=7)

    db.session.execute(
        delete(ChannelKPIData).where(ChannelKPIData.metric_date <= cutoff_date)
    )
    db.session.flush()

    if payload:
        stmt = insert(ChannelKPIData).values(payload)

        upsert_stmt = stmt.on_conflict_do_update(
            constraint="unique_channel_kpi_day",
            set_={
                "gmv": stmt.excluded.gmv,
                "units_sold": stmt.excluded.units_sold,
                "total_orders": stmt.excluded.total_orders,
                "aov": stmt.excluded.aov,
                "asp": stmt.excluded.asp,
                "basket_size": stmt.excluded.basket_size,
                "marketing_spend": stmt.excluded.marketing_spend,
                "marketing_orders": stmt.excluded.marketing_orders,
                "marketing_revenue": stmt.excluded.marketing_revenue,
                "roas": stmt.excluded.roas,
            },
        )

        db.session.execute(upsert_stmt)


def bulk_import_combined_sales_data():
    import_id = str(uuid.uuid4())[:8]
    _audit("combined_import_start", import_id=import_id)

    if "file" not in request.files:
        return APIResponse.respond({"message": "No file uploaded"}, 400)

    file = request.files["file"]
    filename = file.filename.lower()

    if not filename.endswith(".xlsx"):
        return APIResponse.respond(
            {"message": "Combined import requires an Excel (.xlsx) file"}, 400
        )
    match = re.search(r"\d{4}-\d{2}-\d{2}", filename)
    if not match:
        return APIResponse.respond(
            {"message": "Filename must contain date like YYYY-MM-DD"}, 400
        )

    file_date = datetime.strptime(match.group(), "%Y-%m-%d").date()

    try:
        xl = pd.ExcelFile(file)

        # Define required sheets
        req_top_80 = "Top n Products by channel"
        req_mtd = "Top n Products by MTD"
        req_kpi = "KPIs by channel"

        # 1. Execute Top 80 Logic
        if req_top_80 in xl.sheet_names:
            _internal_process_top_80(xl.parse(req_top_80), file_date)

        # 2. Execute MTD Logic
        mtd_month = file_date.strftime("%Y-%m")
        if req_mtd in xl.sheet_names:
            _internal_process_mtd(xl.parse(req_mtd), import_id, mtd_month)

        # 3. Execute KPI Logic (The new part)
        if req_kpi in xl.sheet_names:
            # We pass header=0 to capture the 'Channel' and 'Metric' rows for parsing
            _internal_process_kpis(xl.parse(req_kpi, header=0), file_date)

        # 4. Atomic Commit
        db.session.commit()

        # Clean up
        cache.clear()
        update_last_upload_timestamp("last_top_80_upload_time")
        update_last_upload_timestamp("last_mtd_upload_time")
        update_last_upload_timestamp("last_kpi_upload_time")  # New timestamp

        _audit("combined_import_complete", import_id=import_id)
        return APIResponse.respond(
            {
                "message": "Combined import successful. Top 80, MTD, and KPI tables updated.",
                "import_id": import_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        logger.exception(f"Combined Import Failed: {str(e)}")
        return APIResponse.respond(
            {"message": f"Combined import failed: {str(e)}"}, 500
        )
