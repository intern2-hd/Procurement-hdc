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
@role_required([1, 2, 7,4,3])  # Admin, Production Manager, etc.
def get_plan_details(user_id, user_role):
    """Retrieve details of a specific manufacturing plan."""
    plan_id = request.args.get("id")
    if not plan_id:
        return APIResponse.respond({"error": "Plan ID is required"}, 400)

    try:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if not plan:
            return APIResponse.respond({"error": "Plan not found"}, 404)

        # Build items list
        items_data = []
        for item in plan.items:
            items_data.append({
                "id": item.id,
                "sku_id": item.sku_id,
                "sku_code": item.product.sku,
                "image_url": item.product.image_url,
                "product_name": item.product.name,
                "raw_qty": item.raw_qty_requested,
                "adjusted_qty": item.batch_adjusted_qty,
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




from flask import make_response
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

