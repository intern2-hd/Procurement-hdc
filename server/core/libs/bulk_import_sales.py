# core/libs/bulk_import_sales.py

import logging
import uuid
import pandas as pd
from flask import request
from core import db
from core.models.sales.sales_data import (
    SalesData,
)  # Assuming your SalesData model is here
from .response import APIResponse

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
def bulk_import_sales_data(user_id: int):
    """
    Handles the entire process of uploading and importing sales data from a CSV/Excel file.
    """
    import_id = str(uuid.uuid4())[:8]
    _audit("sales_import_start", import_id=import_id, user_id=user_id)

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
    """Reads an uploaded .csv or .xlsx file into a DataFrame."""
    filename = file.filename.lower()
    if filename.endswith(".xlsx"):
        return pd.read_excel(file)
    if filename.endswith(".csv"):
        return pd.read_csv(file)
    raise ValueError("Unsupported file type (please use .csv or .xlsx)")


def _validate_and_prepare_dataframe(df: pd.DataFrame):
    """
    Validates that the required columns exist and renames them for the database.
    """
    # Normalize column headers (e.g., "  Column Name  " -> "column name")
    df.columns = [c.strip().lower() for c in df.columns]

    # Define required columns and their target database names
    required_cols = {
        "order no": "order_no",
        "channel name": "channel_name",
        "order date": "order_date",
        "item code": "item_code",
        "orderqty": "order_quantity",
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
