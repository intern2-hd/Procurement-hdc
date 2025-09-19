import pandas as pd
from flask import request
from sqlalchemy import text
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError


from core.models.product.product import Product
from datetime import datetime

import logging

logger = logging.getLogger(__name__)


def bulk_update_stock_levels():
    """
    Handles the bulk update of product stock levels from an uploaded CSV file.
    """
    if "file" not in request.files:
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = request.files["file"]

    try:
        # 1. Read the uploaded file with pandas
        df = pd.read_csv(file)

        # 2. Validate that the required columns exist (UPDATED with your new column names)
        required_columns = [
            "sku",
            "min_stock_level",
            "max_stock_level",
            "Available Qty",
            "SALE_RATE",
        ]
        if not all(col in df.columns for col in required_columns):
            return APIResponse.respond(
                {"message": f"Missing one of the required columns: {required_columns}"},
                400,
            )

        # 3. Select and rename columns to match the database (UPDATED with your new column names)
        update_df = df[required_columns].copy()
        update_df.rename(
            columns={
                "sku": "sku",
                "min_stock_level": "min_stock",
                "max_stock_level": "max_stock",
                "Available Qty": "available_stock",
                "SALE_RATE": "daily_run_rate",
            },
            inplace=True,
        )

        # 4. Clean the data
        update_df["sku"] = update_df["sku"].astype(str).str.strip()
        numeric_cols = ["min_stock", "max_stock", "available_stock", "daily_run_rate"]
        for col in numeric_cols:
            update_df[col] = pd.to_numeric(update_df[col], errors="coerce")

        # Remove rows where SKU is missing or numeric conversion failed
        update_df.dropna(subset=["sku"] + numeric_cols, inplace=True)

        if update_df.empty:
            return APIResponse.respond(
                {"message": "The uploaded file contains no valid data to update."}, 200
            )

        # 5. Prepare data for the single, powerful SQL query
        update_tuples = [tuple(x) for x in update_df.to_numpy()]

        # This SQL statement is for PostgreSQL (used by Supabase)
        sql_query = text(
            """
            UPDATE products AS p SET
                min_stock = new_data.min_stock,
                max_stock = new_data.max_stock,
                available_stock = new_data.available_stock,
                daily_run_rate = new_data.daily_run_rate,
                stock_updated_at = NOW()
            FROM (VALUES %s) AS new_data(sku, min_stock, max_stock, available_stock, daily_run_rate)
            WHERE p.sku = new_data.sku;
            """
        )

        # 6. Execute the query safely and efficiently
        from psycopg2.extras import execute_values

        with db.engine.connect() as connection:
            with connection.begin():  # Begins a transaction
                execute_values(
                    connection.connection.cursor(),
                    sql_query.text,
                    update_tuples,
                    template=None,
                    page_size=len(update_tuples),
                )

                skus = update_df["sku"].tolist()
                products = (
                    db.session.query(Product.id, Product.sku)
                    .filter(Product.sku.in_(skus))
                    .all()
                )
                sku_to_id_map = {sku: id for id, sku in products}

                # Prepare tuples for the INSERT
                today = datetime.utcnow().date()
                historical_data = []
                for _, row in update_df.iterrows():
                    product_id = sku_to_id_map.get(row["sku"])
                    if product_id:
                        historical_data.append(
                            (
                                product_id,
                                today,
                                row["available_stock"],
                                row["min_stock"],
                                row["max_stock"],
                                row["daily_run_rate"],
                            )
                        )

                # --- NEW STEP: INSERT INTO product_daily_metrics ---
                if historical_data:
                    sql_insert = text(
                        """
                        INSERT INTO product_daily_metrics (product_id, date, available_stock, min_stock, max_stock, sales_rate)
                        VALUES %s
                        ON CONFLICT (product_id, date) DO UPDATE SET
                            available_stock = EXCLUDED.available_stock,
                            min_stock = EXCLUDED.min_stock,
                            max_stock = EXCLUDED.max_stock,
                            sales_rate = EXCLUDED.sales_rate;
                    """
                    )
                    execute_values(
                        connection.connection.cursor(), sql_insert.text, historical_data
                    )

                skus = update_df["sku"].tolist()
                products = (
                    db.session.query(Product.id, Product.sku)
                    .filter(Product.sku.in_(skus))
                    .all()
                )
                sku_to_id_map = {sku: id for id, sku in products}

                # Prepare tuples for the INSERT
                today = datetime.utcnow().date()
                historical_data = []
                for _, row in update_df.iterrows():
                    product_id = sku_to_id_map.get(row["sku"])
                    if product_id:
                        historical_data.append(
                            (
                                product_id,
                                today,
                                row["available_stock"],
                                row["min_stock"],
                                row["max_stock"],
                                row["daily_run_rate"],
                            )
                        )

                # --- NEW STEP: INSERT INTO product_daily_metrics ---
                if historical_data:
                    sql_insert = text(
                        """
                        INSERT INTO product_daily_metrics (product_id, date, available_stock, min_stock, max_stock, sales_rate)
                        VALUES %s
                        ON CONFLICT (product_id, date) DO UPDATE SET
                            available_stock = EXCLUDED.available_stock,
                            min_stock = EXCLUDED.min_stock,
                            max_stock = EXCLUDED.max_stock,
                            sales_rate = EXCLUDED.sales_rate;
                    """
                    )
                    execute_values(
                        connection.connection.cursor(), sql_insert.text, historical_data
                    )

        logger.info(
            f"Successfully updated stock for {len(update_tuples)} products and created historical records."
        )
        return APIResponse.respond(
            {
                "message": f"Successfully updated stock levels for {len(update_tuples)} products."
            },
            200,
        )

    except Exception as e:
        logger.error(f"Error during stock level update: {e}")
        return HDCoError.server_error(rollback_db=False, error=e)
