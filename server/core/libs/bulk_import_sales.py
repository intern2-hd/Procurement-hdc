# core/libs/bulk_import_sales.py

import logging
import uuid
import pandas as pd
from flask import request
from core import db, cache
from core.models.sales.sales_data import (
    SalesData,
    TopSalesData,
)  # Assuming your SalesData model is here
from .response import APIResponse
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy import delete

# --- Logger Setup ---
logger = logging.getLogger("hdco.bulk_import.sales")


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


def _read_file_to_dataframe(file):
    """Reads an uploaded .csv or .xlsx file into a DataFrame with encoding fallback."""
    filename = file.filename.lower()

    if filename.endswith(".xlsx"):
        return pd.read_excel(file)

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

    if "file" not in request.files:
        _audit("import_abort", import_id=import_id, reason="file_missing")
        return APIResponse.respond({"message": "No file uploaded"}, 400)

    file = request.files["file"]
    try:
        # 1. Read and Clean Column Names
        df = _read_file_to_dataframe(file)
        df.columns = (
            df.columns.str.strip()
            .str.upper()
            .str.replace(r"\(.*?\)", "", regex=True)  # remove (₹)
            .str.replace(" ", "_")
            .str.replace(r"_+", "_", regex=True)  # collapse multiple _
            .str.strip("_")  # remove leading/trailing _
        )

        # 2. Pre-process Numeric Columns for aggregation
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

        # 3. Aggregation Logic (Sum duplicates in the file)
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

        df = df.dropna(subset=["PRODUCT_ID"])
        df_aggregated = (
            df.groupby(["CHANNEL_NAME", "PRODUCT_ID"]).agg(agg_map).reset_index()
        )

        # 4. EMPTY THE TABLE BEFORE INSERTING NEW DATA
        # This removes all existing rows to ensure a fresh start
        db.session.execute(delete(TopSalesData))
        db.session.flush()  # Sync the deletion with the transaction
        _audit("top_80_table_cleared", import_id=import_id)

        # 5. Prepare Payload
        payload = []
        for _, row in df_aggregated.iterrows():
            payload.append(
                {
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

        # 6. Batch Insert
        if payload:
            for i in range(0, len(payload), 200):
                batch = payload[i : i + 200]
                # Simple insert since table is now empty
                db.session.execute(insert(TopSalesData).values(batch))
                db.session.commit()
                cache.clear()

        _audit("top_80_import_complete", import_id=import_id, count=len(payload))
        return APIResponse.respond(
            {
                "message": f"Table cleared and {len(payload)} aggregated records imported",
                "import_id": import_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        logger.exception(f"Top 80 Import Failed: {str(e)}")
        return APIResponse.respond({"message": f"Import failed: {str(e)}"}, 500)
