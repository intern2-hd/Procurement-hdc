from flask import Blueprint, request
from core import db
from core.models.product.product import Product
from core.models.Worker.ManufacturingPlan import ManufacturingPlan, ManufacturingPlanItem
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs import helpers
import math
from flask import send_file
import pandas as pd
from io import BytesIO
import os 
from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
    ensure_multi_folder,
)
import re
from uuid import uuid4
from flask import make_response
from core.models.Worker.Mra_mfg_plan import ManufacturingPlanMRA
from core.models.Worker.DailyProductionBatch import DailyProductionPlan, RawMaterialIssueNote

Manufacturing_Plan_Routes = Blueprint("ManufacturingPlanRoutes", __name__)

def calculate_batch_qty(requested_qty, min_batch):
    """Logic: Round UP to the nearest multiple of the batch size."""
    if not min_batch or min_batch <= 1:
        return requested_qty
    
    batches_needed = math.ceil(requested_qty / min_batch)
    return batches_needed * min_batch

@Manufacturing_Plan_Routes.route("/create-plan", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7,4,3])  # Admin, Production Manager, etc.
def create_mfg_plan(user_id, user_role):
    try:
        data = request.get_json()
        print("data mfg",data)
        plan_name = data.get("plan_name")
        plan_month = data.get("plan_month") # 1-12
        plan_year = data.get("plan_year")   # 2026
        items_input = data.get("items", []) # List of {sku_id, qty}

        if not plan_name or not items_input:
            return APIResponse.respond({"error": "Plan name and items are required"}, 400)

        # 1. Create the Header (DB-1)
        new_plan = ManufacturingPlan(
            plan_name=plan_name,
            plan_month=plan_month,
            plan_year=plan_year,
            status="Open",
            created_by=user_id
        )
        db.session.add(new_plan)
        db.session.flush() # Generate ID for foreign keys

        created_items_count = 0

        # 2. Process Line Items (DB-2)
        for item in items_input:
            sku_id = item.get("sku_id")
            raw_qty = item.get("qty")

            if not sku_id or not raw_qty:
                continue

            product = db.session.get(Product, sku_id)
            if not product:
                continue

            # 🚀 Apply the Batch Logic discussed
            # It uses the product.min_batch_qty we added to the model
            adjusted_qty = calculate_batch_qty(raw_qty, product.min_batch_qty)

            plan_item = ManufacturingPlanItem(
                plan_id=new_plan.id,
                sku_id=sku_id,
                raw_qty_requested=raw_qty,
                batch_adjusted_qty=adjusted_qty,
                remark=item.get("remark")
            )
            db.session.add(plan_item)
            created_items_count += 1

        db.session.commit()

        return APIResponse.respond({
            "message": "Manufacturing plan created successfully",
            "plan_id": new_plan.id,
            "items_processed": created_items_count
        }, 201)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
    


@Manufacturing_Plan_Routes.route("/list-plans", methods=["GET"], strict_slashes=False)
@check_jwt
def list_plans(user_id, user_role):
    """List all plans for the dashboard."""
    plans = ManufacturingPlan.query.order_by(ManufacturingPlan.created_at.desc()).all()
    return APIResponse.respond([{
        "id": p.id,
        "name": p.plan_name,
        "month": p.plan_month,
        "year": p.plan_year,
        "status": p.status,
        "created_at": p.created_at.strftime("%Y-%m-%d")
    } for p in plans], 200)




@Manufacturing_Plan_Routes.route("/get-plan-details", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 4, 3])
def get_plan_details(user_id, user_role):
    """Retrieve details of a specific plan with daily batch tracking."""
    plan_id = request.args.get("id")
    if not plan_id:
        return APIResponse.respond({"error": "Plan ID is required"}, 400)

    try:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if not plan:
            return APIResponse.respond({"error": "Plan not found"}, 404)

        items_data = []
        for item in plan.items:
            # 🚀 Calculate the sum of all Daily Batches created for this SKU in this Plan
            # Using db.func.sum for efficiency
            already_batched = db.session.query(
                db.func.sum(DailyProductionPlan.adjusted_batch_qty)
            ).filter(
                DailyProductionPlan.plan_id == plan.id,
                DailyProductionPlan.product_id == item.sku_id
            ).scalar() or 0.0

            # Calculate the remaining quantity available to be batched
            remaining_to_batch = max(0, item.batch_adjusted_qty - already_batched)

            items_data.append({
                "id": item.id,
                "sku_id": item.sku_id,
                "sku_code": item.product.sku,
                "image_url": item.product.image_url,
                "product_name": item.product.name,
                "raw_qty": item.raw_qty_requested,
                "adjusted_qty": item.batch_adjusted_qty, # Total Monthly Target
                "already_batched": already_batched,      # Progress so far
                "remaining_qty": remaining_to_batch,     # What's left to assign
                "is_fully_assigned": remaining_to_batch <= 0,
                "min_batch": item.product.min_batch_qty,
                "remark": item.remark
            })

        return APIResponse.respond({
            "id": plan.id,
            "plan_name": plan.plan_name,
            "month": plan.plan_month,
            "year": plan.plan_year,
            "status": plan.status,
            "tally_plan_number": plan.tally_plan_number,
            "items": items_data
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)





# --- 4. EXPORT EXCEL (PURE BINARY) ---
@Manufacturing_Plan_Routes.route("/export-plan-excel", methods=["GET"], strict_slashes=False)
def export_plan_excel():
    plan_id = request.args.get("id")
    try:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if not plan:
            return make_response("Plan not found", 404)

        # Prepare Data
        data = []
        for item in plan.items:
            data.append({
                "SKU Code": item.product.sku,
                "Product Name": item.product.name,
                "Requested Qty": item.raw_qty_requested,
                "Batch Size": item.product.min_batch_qty,
                "Planned Qty (Tally Export)": item.batch_adjusted_qty,
                "UOM": item.product.unit_of_measure or "Nos"
            })

        df = pd.DataFrame(data)
        output = BytesIO()
        
        # Using openpyxl engine for modern .xlsx
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, index=False, sheet_name='ProductionPlan')
        
        output.seek(0)
        excel_binary = output.getvalue()
        output.close()

        # Build Response
        response = make_response(excel_binary)
        response.headers['Content-Type'] = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        response.headers['Content-Disposition'] = f'attachment; filename=MFG_Plan_{plan_id}.xlsx'
        response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        
        return response

    except Exception as e:
        return str(e), 500  



@Manufacturing_Plan_Routes.route("/update-plan-items/<int:plan_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2,7,4,3])  # Admin, Production Manager, etc.
def update_plan_items(user_id, user_role, plan_id):
    data = request.json
    items_to_update = data.get("items", []) # List of {item_id, raw_qty, remark}

    try:
        for item_update in items_to_update:
            item = db.session.get(ManufacturingPlanItem, item_update['item_id'])
            if item:
                # Update the raw quantity
                item.raw_qty_requested = item_update['raw_qty']
                item.remark = item_update.get('remark')
                
                # RECALCULATE BATCH ADJUSTED QTY
                # Ensure you have min_batch_qty accessible via relationship
                batch_size = item.product.min_batch_qty or 1
                item.batch_adjusted_qty = math.ceil(item.raw_qty_requested / batch_size) * batch_size

        db.session.commit()
        return APIResponse.respond({"message": "Plan updated"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)



def find_column(df, keywords):
    """Searches headers for keywords, handling Tally's newlines and spaces."""
    for col in df.columns:
        clean_col = str(col).replace('\n', ' ').strip().lower()
        if any(key.lower() in clean_col for key in keywords):
            return col
    return None

def parse_tally_qty(value):
    """Splits '120.000 Mtr' into (120.0, 'Mtr')."""
    if pd.isna(value) or str(value).strip() in ["", "-"]:
        return 0.0, ""
    val_str = str(value).strip()
    match = re.match(r"^([0-9\.-]+)\s*(.*)$", val_str)
    if match:
        try:
            qty = float(match.group(1))
            uom = match.group(2).strip()
            return qty, uom
        except ValueError:
            return 0.0, ""
    return 0.0, ""

# --- MAIN ROUTE ---

@Manufacturing_Plan_Routes.route("/upload-mra/<int:plan_id>", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def upload_mra_excel(user_id, user_role, plan_id):
    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "No file received"}, 400)

    plan = db.session.get(ManufacturingPlan, plan_id)
    if not plan:
        return APIResponse.respond({"message": "Plan not found"}, 404)

    temp_path = None
    try:
        # 1. SAVE FILE
        token = get_token()
        folder_id = ensure_nested_folder(token, "Manufacturing_MRA", f"plan_{plan_id}")
        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, f"MRA_{plan_id}_{uuid4().hex[:6]}.xlsx")
        file.save(temp_path)

        # 2. UNIVERSAL SHEET & HEADER DETECTION
        header_row_index = None
        target_sheet = None
        df = None

        # 🚀 FIX: Use 'with' so the file handle is closed automatically
        with pd.ExcelFile(temp_path) as reader:
            for sheet in reader.sheet_names:
                temp_df = pd.read_excel(reader, sheet_name=sheet, header=None, nrows=20)
                for i, row in temp_df.iterrows():
                    row_str = " ".join([str(val).lower() for val in row.values if pd.notna(val)])
                    if "explode" in row_str and "material" in row_str:
                        header_row_index = i
                        target_sheet = sheet
                        break
                if header_row_index is not None: break

            if header_row_index is None:
                return APIResponse.respond({"message": "Could not find MRA data table."}, 400)

            # Reload with identified header while still inside the 'with' block
            df = pd.read_excel(reader, sheet_name=target_sheet, skiprows=header_row_index)

        # 🚀 Now that we are OUT of the 'with' block, the file is free to be deleted!
        
        df = df.dropna(how='all')
        df.columns = [str(c).replace('\n', ' ').strip() for c in df.columns]

        # 3. COLUMN MAPPING & PROCESSING
        products = Product.query.with_entities(Product.id, Product.sku, Product.unit_of_measure).all()
        sku_map = {str(p.sku).strip().upper(): p.id for p in products}
        uom_map = {str(p.sku).strip().upper(): p.unit_of_measure for p in products}

        mra_items_to_save = []
        current_fg_id = None
        detected_cols = {
            'lvl': find_column(df, ["Explode", "Level"]),
            'fg': find_column(df, ["FG Item", "Parent"]),
            'grp': find_column(df, ["Group Name", "Group"]),
            'comp': find_column(df, ["Raw Material", "Component"]),
            'req': find_column(df, ["Required", "Qty.1"]),
            'bal': find_column(df, ["Closing", "Balance"]),
        }

        for _, row in df.iterrows():
            level_raw = str(row.get(detected_cols['lvl'], '')).strip().upper()
            fg_sku_raw = str(row.get(detected_cols['fg'], '')).strip().upper()
            
            if fg_sku_raw and fg_sku_raw != 'NAN' and fg_sku_raw != '':
                potential_parent_id = sku_map.get(fg_sku_raw)
                if potential_parent_id: current_fg_id = potential_parent_id

            if not level_raw or "L-" not in level_raw: continue

            comp_sku_raw = str(row.get(detected_cols['comp'], '')).strip().upper()
            comp_id = sku_map.get(comp_sku_raw)
            req_qty, uom_req = parse_tally_qty(row.get(detected_cols['req']))
            close_bal, uom_bal = parse_tally_qty(row.get(detected_cols['bal']))

            final_uom = uom_req if uom_req else uom_bal
            if not final_uom and comp_sku_raw in uom_map: final_uom = uom_map[comp_sku_raw]
            if not final_uom: final_uom = "Nos"

            mra_items_to_save.append(ManufacturingPlanMRA(
                plan_id=plan.id,
                parent_product_id=current_fg_id,
                component_id=comp_id,
                explode_level=level_raw,
                group_name=str(row.get(detected_cols['grp'], 'Raw Materials')).strip(),
                required_qty=req_qty,
                closing_balance=close_bal,
                excel_uom=final_uom
            ))

        # 4. FINALIZE & SYNC
        if mra_items_to_save:
            item_id = upload_file_by_id(token, folder_id, temp_path, file.filename)
            view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
            
            plan.mra_excel_url = view_url
            plan.status = "mra_received"
            
            ManufacturingPlanMRA.query.filter_by(plan_id=plan.id).delete()
            db.session.bulk_save_objects(mra_items_to_save)
            db.session.commit()

        # 5. CLEANUP (Safe to remove now)
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception as cleanup_err:
                print(f"Cleanup warning: {cleanup_err}")

        return APIResponse.respond({"message": "Success", "items_count": len(mra_items_to_save)}, 201)

    except Exception as e:
        db.session.rollback()
        # 🚀 Double-safety: Always wrap the cleanup in an extra try-except block
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except:
                pass 
        return HDCoError.server_error(rollback_db=True, error=e)
    


@Manufacturing_Plan_Routes.route("/get-mra-details/<int:plan_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_mra_details(user_id, user_role, plan_id):
    try:
        mra_items = ManufacturingPlanMRA.query.filter_by(plan_id=plan_id).all()
        result = []
        for item in mra_items:
            result.append({
                "id": item.id,
                "level": item.explode_level,
                "group": item.group_name,
                # Parent Details
                "parent_sku": item.parent_product.sku if item.parent_product else "N/A",
                "parent_name": item.parent_product.name if item.parent_product else "N/A",
                "parent_image": item.parent_product.image_url if item.parent_product else None,
                # Component Details
                "component_sku": item.component.sku if item.component else "Unknown",
                "component_name": item.component.name if item.component else "N/A",
                "component_image": item.component.image_url if item.component else None,
                "component_description": item.component.description if item.component else "",
                # Quantities
                "required_qty": item.required_qty,
                "closing_balance": item.closing_balance,
                "uom": item.excel_uom,
                "shortage": max(0, item.required_qty - item.closing_balance)
            })
        return APIResponse.respond(result, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
    


# daily production batch APIs will go here, but I will implement them in the next phase after we finalize the MRA and plan details views.
@Manufacturing_Plan_Routes.route("/create-daily-production-batch", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def create_daily_production_batch(user_id, user_role):
    try:
        data = request.get_json()
        plan_id = data.get("plan_id")
        items_to_process = data.get("items", [])

        if not plan_id or not items_to_process:
            return APIResponse.respond({"error": "Missing Plan ID or Items list"}, 400)

        created_batches = []
        skipped_items = []

        for item in items_to_process:
            sku_id = item.get("sku_id")
            batch_qty = item.get("batch_qty")

            if not sku_id or not batch_qty:
                continue

            # 1. Fetch Monthly Item
            monthly_item = ManufacturingPlanItem.query.filter_by(
                plan_id=plan_id, sku_id=sku_id
            ).first()

            if not monthly_item:
                skipped_items.append(f"SKU {sku_id} not in monthly plan")
                continue

            # 2. Check already batched qty
            already_batched = db.session.query(
                db.func.sum(DailyProductionPlan.adjusted_batch_qty)
            ).filter_by(plan_id=plan_id, product_id=sku_id).scalar() or 0.0

            remaining_qty = monthly_item.batch_adjusted_qty - already_batched

            if remaining_qty <= 0 or batch_qty > remaining_qty:
                skipped_items.append(f"SKU {sku_id} exceeds plan (Rem: {remaining_qty})")
                continue

            # 3. Pull the 'Recipe' from MRA table
            # 🚀 CRITICAL: Check if this returns data in your console
            mra_requirements = ManufacturingPlanMRA.query.filter_by(
                plan_id=plan_id, parent_product_id=sku_id
            ).all()

            if not mra_requirements:
                print(f"FAILED: No MRA lines found for SKU {sku_id} in Plan {plan_id}")
                skipped_items.append(f"SKU {sku_id} has no MRA data")
                continue # If no recipe exists, we cannot issue materials!

            # 4. Create the Daily Production Plan
            new_daily_batch = DailyProductionPlan(
                plan_id=plan_id,
                product_id=sku_id,
                adjusted_batch_qty=batch_qty,
                status='pending',
                created_by=user_id
            )
            db.session.add(new_daily_batch)
            db.session.flush() 

            # 5. Create Issue Notes
            for mra in mra_requirements:
                # Calculate ratio based on monthly target
                # (MRA Req / Monthly Target) * Daily Batch
                divisor = monthly_item.batch_adjusted_qty if monthly_item.batch_adjusted_qty > 0 else 1
                unit_requirement = mra.required_qty / divisor
                daily_requirement = unit_requirement * batch_qty

                issue_note = RawMaterialIssueNote(
                    batch_id=new_daily_batch.id,
                    plan_id=plan_id,
                    parent_id=sku_id,
                    component_id=mra.component_id,
                    required_qty=daily_requirement,
                    issued_qty=0.0,
                    added_by=None # Set later by Allocator
                )
                db.session.add(issue_note)
            
            created_batches.append(new_daily_batch.id)

        if not created_batches:
            return APIResponse.respond({
                "error": "No batches created. Check MRA data availability.",
                "details": skipped_items
            }, 400)

        db.session.commit()
        return APIResponse.respond({
            "message": f"Created {len(created_batches)} batches",
            "batch_ids": created_batches,
            "skipped": skipped_items
        }, 201)

    except Exception as e:
        db.session.rollback()
        print(f"ERROR: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)



@Manufacturing_Plan_Routes.route("/list-daily-batches", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def list_daily_batches(user_id, user_role):
    try:
        # We fetch batches that are not yet 'completed'
        batches = DailyProductionPlan.query.filter(
            DailyProductionPlan.status != 'completed'
        ).order_by(DailyProductionPlan.created_at.desc()).all()

        results = []
        for b in batches:
            results.append({
                "id": b.id,
                "plan_id": b.plan_id,
                "plan_name": b.plan.plan_name if b.plan else "N/A",
                "sku_code": b.product.sku,
                "product_name": b.product.name,
                "image_url": b.product.image_url,
                "batch_qty": b.adjusted_batch_qty,
                "status": b.status,
                "created_at": b.created_at.strftime("%Y-%m-%d %H:%M")
            })
        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(error=e)
    


@Manufacturing_Plan_Routes.route("/get-batch-issue-notes/<int:batch_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_batch_issue_notes(user_id, user_role, batch_id):
    try:
        batch = db.session.get(DailyProductionPlan, batch_id)
        if not batch:
            return APIResponse.respond({"error": "Batch not found"}, 404)

        # 🚀 CHANGE: Use LEFT OUTER JOIN (.outerjoin) 
        # This ensures that even if MRA data is missing, we still see the material notes
        query = db.session.query(
            RawMaterialIssueNote,
            ManufacturingPlanMRA.explode_level,
            ManufacturingPlanMRA.group_name
        ).outerjoin(
            ManufacturingPlanMRA,
            db.and_(
                RawMaterialIssueNote.plan_id == ManufacturingPlanMRA.plan_id,
                RawMaterialIssueNote.parent_id == ManufacturingPlanMRA.parent_product_id,
                RawMaterialIssueNote.component_id == ManufacturingPlanMRA.component_id
            )
        ).filter(RawMaterialIssueNote.batch_id == batch_id).all()

        if not query:
            # If this still fails, it means RawMaterialIssueNote table itself is empty for this batch_id
            return APIResponse.respond({"message": "No issue notes found in DB for this batch"}, 404)

        component_list = []
        for note, level, group in query:
            component_list.append({
                "note_id": note.id,
                "sku": note.component.sku,
                "name": note.component.name,
                "image": note.component.image_url,
                "level": level or "N/A", # Handle nulls from outer join
                "group": group or "Raw Material", 
                "required_qty": note.required_qty,
                "issued_qty": note.issued_qty,
                "returned_qty": note.returned_qty,
                "uom": note.component.unit_of_measure or "Nos"
            })

        return APIResponse.respond({
            "batch_info": {
                "id": batch.id,
                "parent_sku": batch.product.sku,
                "parent_name": batch.product.name,
                "parent_image": batch.product.image_url,
                "target_qty": batch.adjusted_batch_qty,
                "status": batch.status
            },
            "components": component_list
        }, 200)
    except Exception as e:
        print(f"DB Error: {str(e)}") # Check your terminal for this!
        return HDCoError.server_error(error=e)

