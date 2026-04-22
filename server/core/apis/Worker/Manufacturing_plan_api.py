from datetime import datetime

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
import uuid
from flask import make_response
from core.models.Worker.Mra_mfg_plan import ManufacturingPlanMRA
from core.models.Worker.DailyProductionBatch import DailyProductionPlan, RawMaterialIssueNote
from core.models.Worker.ProductionDailyPlan import ProductionDispatch, DispatchManifest, MaterialIssueLine
from core.models.Worker.ProductionTask import ProductionTask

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
    plan_id = request.args.get("id")
    if not plan_id:
        return APIResponse.respond({"error": "Plan ID is required"}, 400)

    try:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if not plan:
            return APIResponse.respond({"error": "Plan not found"}, 404)

        items_data = []
        for item in plan.items:
            # 🚀 SUM of quantities already assigned to Daily Batches/Dispatches
            # Replace 'DispatchManifest' with your daily batch table name if different
            already_batched = db.session.query(
                db.func.sum(DispatchManifest.planned_qty)
            ).join(ProductionDispatch).filter(
                ProductionDispatch.plan_id == plan.id,
                DispatchManifest.product_id == item.sku_id
            ).scalar() or 0.0

            # Calculate remaining
            remaining_to_batch = max(0, item.batch_adjusted_qty - already_batched)
            
            # 🚩 FLAG: Is it currently active in a daily batch?
            is_active_daily = already_batched > 0

            items_data.append({
                "id": item.id,
                "sku_id": item.sku_id,
                "sku_code": item.product.sku,
                "image_url": item.product.image_url,
                "product_name": item.product.name,
                "raw_qty": item.raw_qty_requested,
                "adjusted_qty": item.batch_adjusted_qty, 
                "already_batched": already_batched,      
                "remaining_qty": remaining_to_batch,     
                "is_fully_assigned": remaining_to_batch <= 0,
                "is_active_daily": is_active_daily, # New flag for UI indicator
                "min_batch": item.product.min_batch_qty,
                "remark": item.remark
            })

        return APIResponse.respond({
            "id": plan.id,
            "plan_name": plan.plan_name,
            "month": plan.plan_month,
            "year": plan.plan_year,
            "status": plan.status,
            "items": items_data
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=str(e))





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
def create_production_dispatch(user_id, user_role):
    try:
        data = request.get_json()
        plan_id = data.get("plan_id")
        # 🚀 NEW: Get the custom name from the user
        custom_plan_name = data.get("daily_plan_name") 
        items_to_process = data.get("items", []) # List of {sku_id, batch_qty}

        if not plan_id or not items_to_process:
            return APIResponse.respond({"error": "Missing Plan ID or Items list"}, 400)

        # Generate Dispatch Number
        current_time = helpers.get_ist_now()
        date_str = datetime.now().strftime('%Y%m%d') if isinstance(current_time, str) else current_time.strftime('%Y%m%d')
        dispatch_no = f"DISP-{date_str}-{str(uuid.uuid4())[:4].upper()}"
        
        # 1. Create the Main Dispatch Folder (Level 1)
        new_dispatch = ProductionDispatch(
            plan_id=plan_id,
            dispatch_no=dispatch_no,
            # 🚀 SAVE: The custom name provided by the user
            daily_plan_name=custom_plan_name, 
            status='draft',
            created_by=user_id
        )
        db.session.add(new_dispatch)
        db.session.flush() 

        processed_count = 0

        # 2. Loop through selected SKUs (Level 2)
        for item in items_to_process:
            sku_id = item.get("sku_id")
            # 🚀 USER INPUT: This is the manual qty the user entered in the UI
            batch_qty = float(item.get("batch_qty", 0))

            if not sku_id or batch_qty <= 0:
                continue

            # Fetch the Monthly Plan Item to verify target and get recipe divisor
            monthly_item = ManufacturingPlanItem.query.filter_by(
                plan_id=plan_id, sku_id=sku_id
            ).first()

            if not monthly_item:
                continue

            # Create the Manifest Item
            manifest_item = DispatchManifest(
                dispatch_id=new_dispatch.id,
                product_id=sku_id,
                planned_qty=batch_qty, # Saving the manual user qty
                status='pending'
              )
            db.session.add(manifest_item)
            db.session.flush() 

            # 3. Create Material Issue Lines from MRA (Level 3)
            mra_requirements = ManufacturingPlanMRA.query.filter_by(
                plan_id=plan_id, parent_product_id=sku_id
            ).all()

            for mra in mra_requirements:
                # 📐 MATH: (Total MRA Qty / Total Monthly Plan Qty) * Manual Batch Qty
                divisor = monthly_item.batch_adjusted_qty if monthly_item.batch_adjusted_qty > 0 else 1
                theoretical_qty = (mra.required_qty / divisor) * batch_qty

                issue_line = MaterialIssueLine(
                    manifest_id=manifest_item.id,
                    parent_id=sku_id,
                    component_id=mra.component_id,
                    theoretical_req_qty=theoretical_qty,
                    issued_qty=0.0,
                    returned_qty=0.0,
                    line_status='allocated'
                )
                db.session.add(issue_line)
            
            processed_count += 1

        if processed_count == 0:
            db.session.rollback()
            return APIResponse.respond({"error": "No valid items with quantities were processed"}, 400)

        db.session.commit()
        return APIResponse.respond({
            "message": f"Dispatch {dispatch_no} created successfully.",
            "dispatch_id": new_dispatch.id
        }, 201)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/list-production-dispatches", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def list_production_dispatches(user_id, user_role):
    try:
        # Fetching all dispatch folders that aren't closed yet
        dispatches = ProductionDispatch.query.filter(
            ProductionDispatch.status != 'closed'
        ).order_by(ProductionDispatch.created_at.desc()).all()

        results = []
        for d in dispatches:
            # We calculate a quick summary for the UI card
            sku_count = len(d.manifest_items)
            
            # Extracting a few images for the "Avatar Pile" in your UI
            preview_images = [m.product.image_url for m in d.manifest_items[:3]]

            results.append({
                "id": d.id,
                "dispatch_no": d.dispatch_no,
                "plan_id": d.plan_id,
                "plan_name": d.plan.plan_name if d.plan else "N/A",
                "status": d.status,
                "sku_count": sku_count,
                "preview_images": preview_images,
                "created_at": d.created_at.strftime("%Y-%m-%d %H:%M") if hasattr(d.created_at, 'strftime') else d.created_at
            })
            
        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))
    

@Manufacturing_Plan_Routes.route("/get-dispatch-details/<int:dispatch_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_dispatch_details(user_id, user_role, dispatch_id):
    try:
        # 1. Fetch the Top-Level Dispatch (The Folder)
        dispatch = db.session.get(ProductionDispatch, dispatch_id)
        if not dispatch:
            return APIResponse.respond({"error": "Dispatch folder not found"}, 404)

        # 2. Fetch all SKUs (Manifest Items) in this dispatch
        manifests = DispatchManifest.query.filter_by(dispatch_id=dispatch_id).all()
        print(f"Found {len(manifests)} manifest items for Dispatch ID {dispatch_id}")
        
        sku_list = []
        for sku in manifests:
            # --- Safety Check for Product ---
            if not sku.product:
                print(f"CRITICAL: Manifest ID {sku.id} points to missing Product ID {sku.product_id}")
                continue # Skip or handle orphaned manifest records

            # 3. Fetch Material Lines for each SKU (Level 3)
            material_lines = []
            for line in sku.material_lines:
                # 🚀 SAFETY CHECK: Prevent 'NoneType' has no attribute 'sku'
                if line.component:
                    c_sku = line.component.sku
                    c_name = line.component.name
                    c_img = line.component.image_url
                    c_uom = line.component.unit_of_measure or "Nos"
                else:
                    # Fallback data so the UI doesn't break
                    c_sku = "MISSING"
                    c_name = f"Unknown Component (ID: {line.component_id})"
                    c_img = None
                    c_uom = "Nos"

                required = line.theoretical_req_qty or 0
                issued = line.issued_qty or 0
                returned = line.returned_qty or 0
                
                # 🧮 Calculations
                actual_consumption = issued - returned
                variance = actual_consumption - required    

                material_lines.append({
                    "line_id": line.id,
                    "component_sku": c_sku,
                    "component_name": c_name,
                    "component_image": c_img,
                    "required": required,
                    "issued": issued,
                    "returned": returned,
                    "actual_consumption": actual_consumption,
                    "variance": variance,
                    "uom": c_uom,
                    "status": line.line_status
                })

            sku_list.append({
                "manifest_id": sku.id,
                "dispatch_id": dispatch_id,
                "product_name": sku.product.name,
                "product_sku": sku.product.sku,
                "product_image": sku.product.image_url,
                "planned_qty": sku.planned_qty,
                "status": sku.status,
                "materials": material_lines 
            })

        return APIResponse.respond({
            "dispatch_info": {
                "id": dispatch.id,
                "dispatch_no": dispatch.dispatch_no,
                "status": dispatch.status,
                "plan_name": dispatch.plan.plan_name if dispatch.plan else "N/A",
                "created_at": dispatch.created_at.strftime("%Y-%m-%d %H:%M") if dispatch.created_at else None
            },
            "manifest_items": sku_list
        }, 200)

    except Exception as e:
        # Logging the exact line and error for faster debugging
        import traceback
        print(f"DATABASE ERROR at get_dispatch_details: {str(e)}")
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))
    


@Manufacturing_Plan_Routes.route("/update-material-allocation", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def update_material_allocation(user_id, user_role):
    data = request.get_json()
    manifest_id = data.get("manifest_id")
    allocations = data.get("allocations", [])

    if not manifest_id or not allocations:
        return APIResponse.respond({"error": "Manifest ID and allocations are required"}, 400)

    try:
        # 1. Update each material line
        for entry in allocations:
            line_id = entry.get("line_id")
            issued_val = entry.get("issued_qty")
            returned_val = entry.get("returned_qty")

            line = db.session.get(MaterialIssueLine, line_id)
            if line:
                # Update Issued Qty if provided in the payload
                if issued_val is not None:
                    line.issued_qty = issued_val
                    line.added_at = helpers.get_ist_now()
                
                # Update Returned Qty if provided in the payload
                if returned_val is not None:
                    line.returned_qty = returned_val
                    line.returned_at = helpers.get_ist_now()

                # Logic: If any material is issued, mark line as 'active' or 'partial'
                line.line_status = 'issued' if line.issued_qty > 0 else 'pending'

        # 2. Check if the entire Manifest should change status
        manifest = db.session.get(DispatchManifest, manifest_id)
        if manifest:
            # If all materials are handled, you might mark it as 'in_production'
            manifest.status = 'in_production'

        db.session.commit()
        return APIResponse.respond({"message": "Inventory allocation updated successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=str(e))



@Manufacturing_Plan_Routes.route("/get-plan-batches/<int:plan_id>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 7])
def get_plan_batches(user_id, user_role, plan_id):
    try:
        # Fetch dispatches linked to this plan
        batches = ProductionDispatch.query.filter_by(plan_id=plan_id).order_by(ProductionDispatch.created_at.desc()).all()
        
        results = []
        for b in batches:
            results.append({
                "id": b.id,
                "dispatch_no": b.dispatch_no,
                "daily_plan_name": b.daily_plan_name or "Unnamed Batch",
                "status": b.status,
                "sku_count": len(b.manifest_items),
                "created_at": b.created_at.strftime("%Y-%m-%d %H:%M")
            })
            
        return APIResponse.respond(results, 200)
    except Exception as e:
        return HDCoError.server_error(error=str(e))



@Manufacturing_Plan_Routes.route("/get-batch-skus-for-allocation", methods=["GET"])
@check_jwt
@role_required([1, 2, 7])
def get_batch_skus_for_allocation(user_id, user_role):
    try:
        # 1. Fetch active manifest items (Daily Batches)
        # We join with Product to get the stock details
        active_manifests = DispatchManifest.query.join(ProductionDispatch).filter(
            ProductionDispatch.status != 'closed'
        ).order_by(ProductionDispatch.created_at.desc()).all()

        grouped_data = {}

        for m in active_manifests:
            sku_code = m.product.sku
            sku_id = m.product_id

            # Initialize SKU group if not present
            if sku_code not in grouped_data:
                # Calculate TOTAL actually assigned to karigars for this SKU (Production only)
                total_assigned_to_karigars = db.session.query(
                    db.func.sum(ProductionTask.assigned_qty)
                ).filter(
                    ProductionTask.sku_id == sku_id,
                    ProductionTask.work_type == 'production',
                    ProductionTask.ticket_id == None
                ).scalar() or 0

                grouped_data[sku_code] = {
                    "sku_id": sku_id,
                    "sku_code": sku_code,
                    "product_name": m.product.name,
                    "image_url": m.product.image_url,
                    "total_planned": 0,
                    "total_completed": 0, # Total produced across all batches
                    "total_assigned": total_assigned_to_karigars,
                    "current_stock": m.product.available_stock or 0, # Real-time stock from Product table
                    "batches": []
                }
            
            # Batch-specific progress
            # 'produced_qty' is what's actually finished in this batch
            grouped_data[sku_code]["total_planned"] += m.planned_qty
            grouped_data[sku_code]["total_completed"] += m.produced_qty or 0
            
            grouped_data[sku_code]["batches"].append({
                "manifest_id": m.id,
                "dispatch_no": m.dispatch_header.dispatch_no,
                "daily_plan_name": m.dispatch_header.daily_plan_name,
                "created_at": m.dispatch_header.created_at.strftime("%d-%m-%Y") if m.dispatch_header.created_at else "N/A",
                "planned_qty": m.planned_qty,
                "completed_qty": m.produced_qty or 0,
                "remaining_to_assign": max(0, m.planned_qty - (m.produced_qty or 0)) # Logic for the cell badge
            })

        # 3. Filter out SKUs where all work is done
        final_results = []
        for sku_code, data in grouped_data.items():
            # Total remaining across all active batches for this SKU
            data["total_remaining"] = max(0, data["total_planned"] - data["total_completed"])
            
            if data["total_remaining"] > 0:
                final_results.append(data)

        return APIResponse.respond(final_results, 200)

    except Exception as e:
        import traceback
        traceback.print_exc()
        return HDCoError.server_error(error=str(e))


@Manufacturing_Plan_Routes.route("/scan-and-issue-material", methods=["POST"])
@check_jwt
@role_required([1, 2, 8, 7, 3, 4])
def scan_and_issue_material(user_id, user_role):
    try:
        data = request.get_json()
        # Clean the input: treat the scanned value as the SKU
        scanned_val = data.get('barcode', '')
        sku_to_find = str(scanned_val).strip() 
        manifest_id = data.get('manifest_id')

        if not sku_to_find or not manifest_id:
            return APIResponse.respond({"message": "SKU and Manifest ID required"}, 400)

        # 1. Identify the Raw Material using the SKU column
        material = Product.query.filter_by(sku=sku_to_find).first()
        
        if not material:
            print(f"DEBUG: SKU '{sku_to_find}' not found in Product table.")
            return APIResponse.respond({"message": f"SKU {sku_to_find} not recognized"}, 404)

        # 2. Identify the Finished Good Batch (Manifest)
        manifest = DispatchManifest.query.get(manifest_id)
        if not manifest:
            return APIResponse.respond({"message": "Target SKU Batch not found"}, 404)

        # 3. Upsert into MaterialIssueLine
        # Check if this component is already linked to this specific manifest
        line = MaterialIssueLine.query.filter_by(
            manifest_id=manifest_id, 
            component_id=material.id
        ).first()

        if not line:
            line = MaterialIssueLine(
                manifest_id=manifest_id,
                parent_id=manifest.product_id,
                component_id=material.id,
                theoretical_req_qty=0.0,  # Placeholder for BOM calculation
                line_status='allocated',
                added_by=user_id
            )
            db.session.add(line)
        
        db.session.commit()

        return APIResponse.respond({
            "message": f"Material {material.sku} linked successfully",
            "line_details": {
                "id": line.id,
                "material_name": material.name,
                "material_sku": material.sku,
                "uom": material.unit_of_measure,
                "theoretical": line.theoretical_req_qty
            }
        }, 200)

    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc() # Helps see the exact line of failure in logs
        return HDCoError.server_error(error=str(e))
    


