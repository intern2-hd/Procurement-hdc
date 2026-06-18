import os
import io
import pandas as pd
from datetime import datetime
from flask import Blueprint, request
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.helpers import get_ist_now_aware

# Import models
from core.models.product.product import Product
from core.models.warehouse.cycle_count import ProductBinStock, CycleCountBatch, CycleCountBatchItem

cycle_count_resources = Blueprint("cycle_count_resources", __name__)

def get_column_mapping(df):
    cols = [str(c).lower().strip() for c in df.columns]
    mapping = {}
    
    sku_options = ['sku', 'product sku', 'sku code', 'item code', 'product_sku', 'sku_code', 'item_code']
    style_options = ['style', 'style code', 'style_code']
    desc_options = ['sku desc', 'sku_desc', 'sku description', 'description', 'product name', 'name', 'product_description']
    mfg_options = ['mfg sku code', 'mfg_sku_code', 'mfg code', 'mfg_code']
    hierarchy_options = ['hierarchy code', 'hierarchy_code', 'category', 'hierarchy']
    size_options = ['size']
    zone_options = ['zone']
    bin_options = ['bin', 'location', 'bin name', 'bin_name']
    bucket_options = ['inv bucket', 'inv_bucket', 'bucket', 'inventory bucket', 'inventory_bucket']
    qty_options = ['total qty', 'total_qty', 'qty', 'quantity', 'total quantity']
    
    for orig_col in df.columns:
        c = orig_col.lower().strip()
        if c in sku_options:
            mapping['sku'] = orig_col
        elif c in style_options:
            mapping['style'] = orig_col
        elif c in desc_options:
            mapping['sku_desc'] = orig_col
        elif c in mfg_options:
            mapping['mfg_sku_code'] = orig_col
        elif c in hierarchy_options:
            mapping['hierarchy_code'] = orig_col
        elif c in size_options:
            mapping['size'] = orig_col
        elif c in zone_options:
            mapping['zone'] = orig_col
        elif c in bin_options:
            mapping['bin'] = orig_col
        elif c in bucket_options:
            mapping['inv_bucket'] = orig_col
        elif c in qty_options:
            mapping['total_qty'] = orig_col
            
    return mapping


@cycle_count_resources.route("/upload-main-stock", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])  # Admin, Manager, Warehouse
def upload_main_stock(user_id, user_role):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "No file provided"}, 400)

    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in [".xlsx", ".xls", ".csv"]:
        return APIResponse.respond({"message": "Invalid file format. Please upload .xlsx, .xls or .csv"}, 400)

    try:
        file_content = file.read()
        in_memory_file = io.BytesIO(file_content)

        if ext == ".csv":
            df = pd.read_csv(in_memory_file)
        else:
            df = pd.read_excel(in_memory_file, engine="openpyxl")

        # Strip spaces from column names
        df.columns = [str(c).strip() for c in df.columns]

        mapping = get_column_mapping(df)

        # Validate required columns
        required = ['sku', 'bin', 'inv_bucket', 'total_qty']
        missing = [r for r in required if r not in mapping]
        if missing:
            return APIResponse.respond({
                "message": f"Missing required columns in spreadsheet. Identified mappings: {mapping}. Missing: {missing}"
            }, 400)

        # Standardize columns
        sku_col = mapping['sku']
        bin_col = mapping['bin']
        bucket_col = mapping['inv_bucket']
        qty_col = mapping['total_qty']

        df['clean_sku'] = df[sku_col].astype(str).str.strip()
        df['clean_bin'] = df[bin_col].astype(str).str.strip()
        df['clean_bucket'] = df[bucket_col].astype(str).str.strip()
        df['clean_qty'] = pd.to_numeric(df[qty_col], errors='coerce').fillna(0).astype(int)

        # Group and aggregate to handle duplicate rows in Excel
        groupby_cols = ['clean_sku', 'clean_bin', 'clean_bucket']
        agg_rules = {'clean_qty': 'sum'}
        
        optional_keys = ['style', 'sku_desc', 'mfg_sku_code', 'hierarchy_code', 'size', 'zone']
        for key in optional_keys:
            if key in mapping:
                agg_rules[mapping[key]] = 'first'

        grouped = df.groupby(groupby_cols).agg(agg_rules).reset_index()

        # Bulk fetch existing products
        excel_skus = grouped['clean_sku'].unique().tolist()
        products = Product.query.filter(Product.sku.in_(excel_skus)).all()
        product_map = {p.sku.strip().upper(): p.id for p in products}

        unmatched_skus = []
        updated_count = 0
        inserted_count = 0
        now = get_ist_now_aware()

        for _, row in grouped.iterrows():
            sku_val = str(row['clean_sku']).strip()
            bin_val = str(row['clean_bin']).strip()
            bucket_val = str(row['clean_bucket']).strip()
            qty_val = int(row['clean_qty'])

            prod_id = product_map.get(sku_val.upper())
            if not prod_id:
                unmatched_skus.append(sku_val)
                continue

            style_val = str(row[mapping['style']]).strip() if 'style' in mapping and pd.notna(row[mapping['style']]) else None
            desc_val = str(row[mapping['sku_desc']]).strip() if 'sku_desc' in mapping and pd.notna(row[mapping['sku_desc']]) else None
            mfg_val = str(row[mapping['mfg_sku_code']]).strip() if 'mfg_sku_code' in mapping and pd.notna(row[mapping['mfg_sku_code']]) else None
            hier_val = str(row[mapping['hierarchy_code']]).strip() if 'hierarchy_code' in mapping and pd.notna(row[mapping['hierarchy_code']]) else None
            size_val = str(row[mapping['size']]).strip() if 'size' in mapping and pd.notna(row[mapping['size']]) else None
            zone_val = str(row[mapping['zone']]).strip() if 'zone' in mapping and pd.notna(row[mapping['zone']]) else None

            # Upsert into ProductBinStock
            existing = ProductBinStock.query.filter_by(
                product_id=prod_id,
                bin=bin_val,
                inv_bucket=bucket_val
            ).first()

            if existing:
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
                    updated_at=now
                )
                db.session.add(new_bin_stock)
                inserted_count += 1

        db.session.commit()

        return APIResponse.respond({
            "message": f"Successfully processed main stock bin spreadsheet. Upserted {updated_count + inserted_count} items.",
            "updated": updated_count,
            "inserted": inserted_count,
            "unmatched_skus": list(set(unmatched_skus))
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/create-batch", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create_batch(user_id, user_role):
    batch_date_str = request.form.get("batch_date")
    if not batch_date_str:
        return APIResponse.respond({"message": "batch_date is required (YYYY-MM-DD)"}, 400)

    try:
        batch_date = datetime.strptime(batch_date_str, "%Y-%m-%d").date()
    except ValueError:
        return APIResponse.respond({"message": "Invalid date format. Use YYYY-MM-DD"}, 400)

    try:
        now = get_ist_now_aware()
        today_ist = now.date()

        # Enforce Stock Bin Upload timing constraint
        latest_stock_item = ProductBinStock.query.order_by(ProductBinStock.updated_at.desc()).first()
        if not latest_stock_item:
            return APIResponse.respond({
                "message": "No stock bin data exists in the database. Please upload the main stock bin spreadsheet first."
            }, 400)

        # Check if the date of latest stock item is today
        if latest_stock_item.updated_at.date() != today_ist:
            return APIResponse.respond({
                "message": f"Main stock bin master has not been uploaded today ({today_ist.strftime('%d-%m-%Y')}). Please upload today's stock bin Excel first."
            }, 400)

        # Guard batch recreation
        batch = CycleCountBatch.query.filter_by(batch_date=batch_date).first()
        if batch and batch.status == "Completed":
            return APIResponse.respond({
                "message": "A completed batch already exists for this date. You cannot overwrite a completed batch."
            }, 400)

        # Extract SKUs from the 3 files
        detected_skus = set()
        unmatched_skus = set()

        all_products = Product.query.with_entities(Product.id, Product.sku).all()
        db_sku_map = {p.sku.strip().upper(): p.id for p in all_products}
        db_sku_set = set(db_sku_map.keys())

        # Collect SKUs across uploaded files
        file_keys = ["sales_file", "movement_file", "adjustment_file"]
        for key in file_keys:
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

            df.columns = [str(c).lower().strip() for c in df.columns]

            # 1. Direct Column Check
            sku_col_options = ['sku', 'product sku', 'item code', 'sku code', 'product_sku', 'sku_code', 'item_code', 'material', 'style']
            sku_col = next((c for c in df.columns if c in sku_col_options), None)

            if sku_col:
                vals = df[sku_col].dropna().astype(str).str.strip().unique()
                for v in vals:
                    v_upper = v.upper()
                    if v_upper in db_sku_set:
                        detected_skus.add(v_upper)
                    elif v and v.lower() != "nan":
                        unmatched_skus.add(v)

            # 2. General cell-by-cell intersection check for maximum safety
            for col in df.columns:
                unique_vals = df[col].dropna().astype(str).str.strip().unique()
                for v in unique_vals:
                    v_upper = v.upper()
                    if v_upper in db_sku_set:
                        detected_skus.add(v_upper)

        if not detected_skus:
            return APIResponse.respond({
                "message": "No valid product SKUs were detected in the uploaded files. Please ensure the Excel contains a SKU, Item Code, or Style column with valid codes."
            }, 400)

        # Batch transaction management
        if batch:
            # Delete pending batch items to recreate
            CycleCountBatchItem.query.filter_by(batch_id=batch.id).delete()
        else:
            # Create new batch record
            batch_name = f"Batch - {batch_date.strftime('%d %B %Y')}"
            batch = CycleCountBatch(
                batch_date=batch_date,
                batch_name=batch_name,
                status="Pending",
                created_at=now
            )
            db.session.add(batch)
            db.session.flush()

        # Populate batch items from bin allocations
        db_skus_by_upper = {p.sku.upper(): p.sku for p in all_products}
        items_created = 0

        for sku_upper in detected_skus:
            prod_id = db_sku_map[sku_upper]
            db_sku = db_skus_by_upper[sku_upper]

            bins = ProductBinStock.query.filter_by(product_id=prod_id).all()
            if not bins:
                # Placeholder unassigned item
                item = CycleCountBatchItem(
                    batch_id=batch.id,
                    product_id=prod_id,
                    sku=db_sku,
                    bin="Unassigned",
                    inv_bucket="Unassigned",
                    system_qty=0,
                    status="Pending"
                )
                db.session.add(item)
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
                        status="Pending"
                    )
                    db.session.add(item)
                    items_created += 1

        db.session.commit()

        return APIResponse.respond({
            "message": f"Successfully created day batch '{batch.batch_name}'. Added {items_created} items for counting.",
            "batch_id": batch.id,
            "batch_name": batch.batch_name,
            "items_count": items_created,
            "unmatched_skus": list(unmatched_skus)
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)


@cycle_count_resources.route("/batches", methods=["GET"], strict_slashes=False)
@check_jwt
def list_batches(user_id, user_role):
    try:
        batches = CycleCountBatch.query.order_by(CycleCountBatch.batch_date.desc()).all()
        res = []
        for b in batches:
            total_items = CycleCountBatchItem.query.filter_by(batch_id=b.id).count()
            completed_items = CycleCountBatchItem.query.filter_by(batch_id=b.id, status='Completed').count()
            res.append({
                "id": b.id,
                "batch_date": b.batch_date.isoformat(),
                "batch_name": b.batch_name,
                "status": b.status,
                "created_at": b.created_at.isoformat(),
                "completed_at": b.completed_at.isoformat() if b.completed_at else None,
                "total_items": total_items,
                "completed_items": completed_items
            })
        return APIResponse.respond(res, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))


@cycle_count_resources.route("/batch/<int:batch_id>", methods=["GET"], strict_slashes=False)
@check_jwt
def get_batch_details(user_id, user_role, batch_id):
    try:
        batch = CycleCountBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        items = CycleCountBatchItem.query.filter_by(batch_id=batch.id).all()
        
        # Group items by SKU
        sku_groups = {}
        for item in items:
            sku = item.sku
            if sku not in sku_groups:
                sku_groups[sku] = {
                    "sku": sku,
                    "product_id": item.product_id,
                    "product_name": item.product.name if item.product else "Unknown SKU",
                    "image_url": item.product.image_url if item.product else None,
                    "status": "Completed", # Start with Completed, will change to Pending if any is Pending
                    "items": []
                }
            
            if item.status == "Pending":
                sku_groups[sku]["status"] = "Pending"

            sku_groups[sku]["items"].append({
                "id": item.id,
                "bin": item.bin,
                "inv_bucket": item.inv_bucket,
                "system_qty": item.system_qty,
                "physical_qty": item.physical_qty,
                "status": item.status,
                "counted_at": item.counted_at.isoformat() if item.counted_at else None,
                "counted_by": item.counter_user.email if item.counter_user else None
            })

        sku_list = list(sku_groups.values())
        
        return APIResponse.respond({
            "id": batch.id,
            "batch_date": batch.batch_date.isoformat(),
            "batch_name": batch.batch_name,
            "status": batch.status,
            "created_at": batch.created_at.isoformat(),
            "completed_at": batch.completed_at.isoformat() if batch.completed_at else None,
            "skus": sku_list
        }, 200)

    except Exception as e:
        return HDCoError.server_error(error=str(e))


@cycle_count_resources.route("/update-item", methods=["POST"], strict_slashes=False)
@check_jwt
def update_item(user_id, user_role):
    data = request.get_json() or {}
    item_id = data.get("item_id")
    physical_qty = data.get("physical_qty")

    if item_id is None or physical_qty is None:
        return APIResponse.respond({"message": "item_id and physical_qty are required"}, 400)

    try:
        physical_qty = int(physical_qty)
    except ValueError:
        return APIResponse.respond({"message": "physical_qty must be an integer"}, 400)

    try:
        item = CycleCountBatchItem.query.get(item_id)
        if not item:
            return APIResponse.respond({"message": "Item not found"}, 404)

        if item.batch.status == "Completed":
            return APIResponse.respond({"message": "Batch is already completed and locked"}, 400)

        item.physical_qty = physical_qty
        item.status = "Completed"
        item.counted_at = get_ist_now_aware()
        item.counted_by = user_id

        db.session.flush()

        # Check if all items in batch are completed
        pending_count = CycleCountBatchItem.query.filter_by(
            batch_id=item.batch_id,
            status="Pending"
        ).count()

        if pending_count == 0:
            item.batch.status = "Completed"
            item.batch.completed_at = get_ist_now_aware()

        db.session.commit()

        return APIResponse.respond({
            "message": "Item count updated successfully",
            "item": {
                "id": item.id,
                "sku": item.sku,
                "bin": item.bin,
                "inv_bucket": item.inv_bucket,
                "system_qty": item.system_qty,
                "physical_qty": item.physical_qty,
                "status": item.status
            },
            "batch_status": item.batch.status
        }, 200)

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
            return APIResponse.respond({"message": "No items found for this SKU in the batch"}, 404)

        if items[0].batch.status == "Completed":
            return APIResponse.respond({"message": "Batch is already completed and locked"}, 400)

        now = get_ist_now_aware()
        for item in items:
            if item.status == "Pending":
                item.status = "Completed"
                # If physical_qty is not set, default it to the system_qty (assumed correct by worker verification)
                if item.physical_qty is None:
                    item.physical_qty = item.system_qty
                item.counted_at = now
                item.counted_by = user_id

        db.session.flush()

        # Check if all items in batch are completed
        pending_count = CycleCountBatchItem.query.filter_by(
            batch_id=batch_id,
            status="Pending"
        ).count()

        if pending_count == 0:
            batch = CycleCountBatch.query.get(batch_id)
            batch.status = "Completed"
            batch.completed_at = now

        db.session.commit()

        return APIResponse.respond({
            "message": f"SKU {sku} verification completed successfully",
            "batch_status": items[0].batch.status
        }, 200)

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
        return APIResponse.respond({"message": "batch_id, sku, bin, and inv_bucket are required"}, 400)

    if physical_qty is not None:
        try:
            physical_qty = int(physical_qty)
        except ValueError:
            return APIResponse.respond({"message": "physical_qty must be an integer"}, 400)

    try:
        # Lookup product
        product = Product.query.filter_by(sku=sku).first()
        if not product:
            return APIResponse.respond({"message": f"Product SKU {sku} not found in database"}, 404)

        batch = CycleCountBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        if batch.status == "Completed":
            return APIResponse.respond({"message": "Batch is completed and locked"}, 400)

        now = get_ist_now_aware()

        # Check if this item is already in the batch
        existing_item = CycleCountBatchItem.query.filter_by(
            batch_id=batch_id,
            product_id=product.id,
            bin=bin_name,
            inv_bucket=inv_bucket
        ).first()

        if existing_item:
            # Update the existing one instead of duplicate
            if physical_qty is not None:
                existing_item.physical_qty = physical_qty
                existing_item.status = "Completed"
                existing_item.counted_at = now
                existing_item.counted_by = user_id
            db.session.flush()
        else:
            # Find system qty in ProductBinStock
            bin_stock = ProductBinStock.query.filter_by(
                product_id=product.id,
                bin=bin_name,
                inv_bucket=inv_bucket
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
                    updated_at=now
                )
                db.session.add(bin_stock)
                db.session.flush()

            # Create the batch item
            new_item = CycleCountBatchItem(
                batch_id=batch_id,
                product_id=product.id,
                sku=sku,
                bin=bin_name,
                inv_bucket=inv_bucket,
                system_qty=system_qty,
                physical_qty=physical_qty,
                status="Completed" if physical_qty is not None else "Pending",
                counted_at=now if physical_qty is not None else None,
                counted_by=user_id if physical_qty is not None else None
            )
            db.session.add(new_item)
            db.session.flush()

        # Check if all items in batch are completed
        pending_count = CycleCountBatchItem.query.filter_by(
            batch_id=batch_id,
            status="Pending"
        ).count()

        if pending_count == 0:
            batch.status = "Completed"
            batch.completed_at = now

        db.session.commit()

        return APIResponse.respond({
            "message": f"Successfully added bin {bin_name} to SKU {sku}."
        }, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e), rollback_db=True)

