from core.models.Worker.ProductionTask import ProductionTask
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.product.product import Product
from core.models.user.user import User
from core import db
from flask import Blueprint, request, send_file
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json
from core.libs import helpers
from sqlalchemy.orm import joinedload
from datetime import datetime
from core.models.Worker.TaskSession import TaskSession
from sqlalchemy import func
from core.models.Worker.ProductionRemarks import ProductionRemark


Production_Task_Routes = Blueprint("ProductionTaskRoutes", __name__)


@Production_Task_Routes.route("/task-created", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def task_creation(user_id, user_role):
    try:
        data = request.get_json()

        worker_id = data.get("worker_id")
        tasks = data.get("tasks", [])

        if not worker_id:
            return APIResponse.respond({"error": "worker_id is required"}, 400)

        if not tasks:
            return APIResponse.respond({"error": "tasks required"}, 400)

        # Validate worker
        worker = db.session.get(User, worker_id)
        if not worker:
            return APIResponse.respond({"error": "Worker not found"}, 404)

        created_tasks = []

        for item in tasks:
            ticket_id = item.get("ticket_id")  # optional
            sku_id = item.get("sku_id")
            qty = item.get("qty")

            if not sku_id or not qty:
                return APIResponse.respond(
                    {"error": "sku_id and qty required"},
                    400
                )

            # Validate SKU exists
            product = db.session.get(Product, sku_id)
            if not product:
                return APIResponse.respond(
                    {"error": f"SKU {sku_id} not found"},
                    404
                )

            # ----------------------------
            # If ticket_id provided
            # ----------------------------
            if ticket_id:
                ticket = db.session.get(Ticket, ticket_id)
                if not ticket:
                    return APIResponse.respond(
                        {"error": f"Ticket {ticket_id} not found"},
                        404
                    )

                ticket_sku = db.session.query(TicketSku).filter_by(
                    ticket_id=ticket_id,
                    sku_id=sku_id
                ).first()

                if not ticket_sku:
                    return APIResponse.respond(
                        {"error": f"SKU not in ticket"},
                        400
                    )

                # Prevent over allocation
                total_assigned = db.session.query(
                    db.func.coalesce(db.func.sum(ProductionTask.assigned_qty), 0)
                ).filter_by(
                    ticket_id=ticket_id,
                    sku_id=sku_id
                ).scalar()

                available_qty = ticket_sku.qty - total_assigned

                if qty > available_qty:
                    return APIResponse.respond(
                        {
                            "error": "Over allocation",
                            "available_qty": available_qty
                        },
                        400
                    )

            # ----------------------------
            # Create Task (ticket optional)
            # ----------------------------
            new_task = ProductionTask(
                ticket_id=ticket_id if ticket_id else None,
                sku_id=sku_id,
                worker_id=worker_id,
                assigned_qty=qty,
                status="assigned"
            )

            db.session.add(new_task)
            created_tasks.append(new_task)

        db.session.commit()

        return APIResponse.respond({
            "message": "Tasks created",
            "count": len(created_tasks)
        }, 201)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)



@Production_Task_Routes.route("/my-tasks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def get_my_tasks(user_id, user_role):
    """
    Worker Dashboard Fetch:
    Retrieves tasks for the worker and includes the current session start time for the UI timer.
    """
    try:
        tasks = (
            db.session.query(ProductionTask)
            .options(joinedload(ProductionTask.sku)) 
            .filter(ProductionTask.worker_id == user_id)
            .filter(ProductionTask.status != "completed") 
            .order_by(ProductionTask.created_at.desc())
            .all()
        )

        if not tasks:
            return APIResponse.respond([], 200)

        result = []
        for task in tasks:
            # 🕵️ Find if there is an active session for this specific task
            # This provides the 'current_session_start' needed for your Next.js timer
            active_session = db.session.query(TaskSession).filter_by(
                task_id=task.id, 
                worker_id=user_id, 
                status='active'
            ).first()

            result.append({
                "task_id": task.id,
                "ticket_id": task.ticket_id,
                "sku_id": task.sku_id,
                "sku_code": task.sku.sku if task.sku else "N/A",
                "product_name": task.sku.name if task.sku else "Unknown",
                "image_url": task.sku.image_url if task.sku else None,
                "assigned_qty": task.assigned_qty,
                "completed_qty": task.completed_qty or 0,
                "status": task.status,
                "uom": task.sku.unit_of_measure if task.sku else "Nos",
                "created_at": task.created_at.isoformat() if task.created_at else None,
                # ✅ ADD THIS: Used by the frontend timer to calculate live elapsed time
                "current_session_start": active_session.start_time.isoformat() if active_session else None,
            })

        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
    


@Production_Task_Routes.route("/update-status/<int:task_id>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def update_task_status(user_id, user_role, task_id):
    try:
        data = request.get_json()
        new_status = data.get("status")
        remarks = data.get("remarks", "")
        
        # 🛠️ FIX: Ensure 'now' is a datetime object, not a string
        # If your helper returns a string, parse it or use datetime.now()
        now = datetime.now() 

        task = db.session.get(ProductionTask, task_id)
        if not task or task.worker_id != user_id:
            return APIResponse.respond({"error": "Unauthorized"}, 404)

        if new_status == "in_progress":
            # Auto-pause other sessions
            db.session.query(TaskSession).filter_by(worker_id=user_id, status='active').update({
                "status": "paused", "end_time": now
            })
            # Start new session
            db.session.add(TaskSession(task_id=task_id, worker_id=user_id, start_time=now, status='active'))
            task.status = "in_progress"

        elif new_status in ["paused", "completed"]:
            session = TaskSession.query.filter_by(task_id=task_id, worker_id=user_id, status='active').first()
            
            if session:
                session.end_time = now
                session.status = new_status
                session.worker_remarks = remarks
                
                # 🛠️ FIX: Ensure start_time is a datetime object for calculation
                start_time = session.start_time
                if isinstance(start_time, str):
                    # Adjust format string to match your DB storage format
                    start_time = datetime.fromisoformat(start_time.replace('Z', ''))

                # Calculate duration safely
                duration = now - start_time
                session.total_seconds = int(duration.total_seconds())
            
            task.status = new_status if new_status == "completed" else "paused"

        db.session.commit()
        return APIResponse.respond({"message": "Success"}, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route("/admin/all-tasks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10,4,7])
def get_admin_tasks(user_id, user_role):
    try:
        # 🟢 Get filter from query params
        worker_filter = request.args.get("worker_id")

        query = db.session.query(ProductionTask).options(
            joinedload(ProductionTask.sku), 
            joinedload(ProductionTask.worker)
        )

        if worker_filter:
            query = query.filter(ProductionTask.worker_id == worker_filter)

        tasks = query.order_by(ProductionTask.created_at.desc()).all()
        now = datetime.now() 

        result = []
        for task in tasks:
            total_time_seconds = db.session.query(
                func.sum(TaskSession.total_seconds)
            ).filter(TaskSession.task_id == task.id).scalar() or 0

            active_session = db.session.query(TaskSession).filter_by(
                task_id=task.id, status='active'
            ).first()

            if active_session:
                start_time = active_session.start_time
                if isinstance(start_time, str):
                    start_time = datetime.fromisoformat(start_time.replace('Z', ''))
                live_diff = (now - start_time).total_seconds()
                total_time_seconds += int(live_diff)

            result.append({
                "id": task.id,
                "worker_name": task.worker.name if task.worker else "Unknown",
                "sku_code": task.sku.sku if task.sku else "N/A",
                "product_name": task.sku.name if task.sku else "N/A",
                "image_url": task.sku.image_url if task.sku else None, # ✅ Added Image
                "assigned_qty": task.assigned_qty,
                "completed_qty": task.completed_qty or 0,
                "status": task.status,
                "total_time_formatted": helpers.format_seconds_to_hms(total_time_seconds),
                "is_currently_active": active_session is not None,
                "created_at": task.created_at.isoformat() if task.created_at else None
            })

        return APIResponse.respond(result, 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)



@Production_Task_Routes.route("/sku-remarks/<int:sku_id>", methods=["GET", "POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def handle_remarks(user_id, user_role, sku_id):
    try:
        # Check if the SKU exists before proceeding
        product = Product.query.get(sku_id)
        if not product:
            return APIResponse.respond({"message": f"SKU with ID {sku_id} not found"}, 404)

        if request.method == "GET":
            t_id = request.args.get("ticket_id")
            
            # Using joinedload for 'author' to make the query faster (avoids N+1)
            query = ProductionRemark.query.options(joinedload(ProductionRemark.author)).filter_by(sku_id=sku_id)
            
            if t_id:
                # Filter for ticket-specific OR general remarks
                query = query.filter((ProductionRemark.ticket_id == t_id) | (ProductionRemark.ticket_id == None))
            
            remarks = query.order_by(ProductionRemark.created_at.desc()).all()
            
            result = [{
                "id": r.id,
                "remark": r.remark,
                "is_general": r.ticket_id is None,
                "ticket_id": r.ticket_id,
                "author": r.author.name or r.author.email if r.author else "System",
                "created_at": r.created_at.strftime("%b %d, %Y %H:%M") # Full date for clarity
            } for r in remarks]

            
            
            return APIResponse.respond(result, 200)

        if request.method == "POST":
            data = request.get_json()
            if not data:
                return APIResponse.respond({"message": "No input data provided"}, 400)

            remark_text = data.get("remark", "").strip()
            target_ticket = data.get("ticket_id") 

            if not remark_text:
                return APIResponse.respond({"message": "Remark text is required and cannot be empty"}, 400)

            # Optional: Validate Ticket existence if target_ticket is provided
            if target_ticket:
                ticket_exists = Ticket.query.filter_by(project_id=target_ticket).first()
                if not ticket_exists:
                    return APIResponse.respond({"message": f"Ticket ID {target_ticket} not found"}, 404)

            new_entry = ProductionRemark(
                sku_id=sku_id,
                ticket_id=target_ticket,
                created_by=user_id,
                remark=remark_text
            )
            
            db.session.add(new_entry)
            print(f"Adding new remark: {new_entry.created_by}")
            db.session.commit()
            
            return APIResponse.respond({"message": "Remark saved successfully"}, 201) # 201 Created

    except Exception as e:
        db.session.rollback()
        # Log the error for internal tracking
        print(f"Error in handle_remarks: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)



@Production_Task_Routes.route("/worker/add-task-remark/<int:task_id>", methods=["POST"])
@check_jwt
@role_required([13]) 
def add_worker_task_remark(user_id, user_role, task_id):
    try:
        data = request.get_json()
        remark_text = data.get("remark", "").strip()
        print("worker remark data", data)

        if not remark_text:
            return APIResponse.respond({"message": "Remark cannot be empty"}, 400)

        # 1. Verify the task belongs to this worker and get SKU/Ticket details
        task = ProductionTask.query.filter_by(id=task_id, worker_id=user_id).first()
        if not task:
            return APIResponse.respond({"message": "Task not found or access denied"}, 404)

        # 2. Add to the central ProductionRemark table for Manager visibility
        new_remark = ProductionRemark(
            sku_id=task.sku_id,
            ticket_id=task.ticket_id,
            created_by=user_id,
            remark=f"[Worker Note]: {remark_text}"
        )
        db.session.add(new_remark)

        # 3. Update the latest active session with this note (Optional/Traceability)
        active_session = TaskSession.query.filter_by(
            task_id=task_id, 
            worker_id=user_id, 
            status='active'
        ).first()
        
        if active_session:
            active_session.worker_remarks = remark_text

        db.session.commit()
        return APIResponse.respond({"message": "Remark synced to production log"}, 201)

    except Exception as e:
        db.session.rollback()
        print(f"Worker Remark Error: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)



@Production_Task_Routes.route("/sku-allocation-details/<int:sku_id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 4]) # Admin / Dev / Production Manager
def get_sku_allocation_details(user_id, user_role, sku_id):
    try:
        # 1. Fetch all production tasks for this specific SKU
        # We include 'worker' and 'ticket' to show full context in the hover popup
        tasks = ProductionTask.query.filter_by(sku_id=sku_id).options(
            joinedload(ProductionTask.worker),
            joinedload(ProductionTask.ticket)
        ).order_by(ProductionTask.created_at.desc()).all()

        if not tasks:
            return APIResponse.respond([], 200)

        result = []
        for task in tasks:
            result.append({
                "task_id": task.id,
                "worker_name": task.worker.name if task.worker else "Unknown",
                "ticket_id": task.ticket_id,
                "ticket_name": task.ticket.project_name if task.ticket else "General",
                "assigned_qty": task.assigned_qty,
                "completed_qty": task.completed_qty or 0,
                "status": task.status,
                "assigned_date": task.created_at.strftime("%d %b, %Y"), # e.g., 27 Feb, 2026
                "is_active": task.status in ['assigned', 'in_progress']
            })

        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        print(f"Worker Remark Error: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)      