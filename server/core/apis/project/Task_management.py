from flask import Blueprint, jsonify, request
from core.models.Project.Task import TaskGroup, TaskAssignment
from core.models.Project.Ticket import Ticket
from core.models.security.daily_wager import Worker, WorkerAttendance
from core.libs.jwt import check_jwt
from core import db
import datetime

task_management_api = Blueprint("task_management_api", __name__)

@task_management_api.route("/pending-skus", methods=["GET"])
@check_jwt
def get_pending_skus(user_id, user_role):
    """Get all SKUs from active Assembly/Packaging tickets"""
    try:
        # Show SKUs that meet the assembling ticket criteria directly from Tickets
        tickets = Ticket.query.filter(
            Ticket.ticket_type.in_(["Assembling", "assembling"]),
            Ticket.is_component_sheet_downloaded == True,
            Ticket.is_production_issue_confirmed == True,
            Ticket.tally_voucher_number.isnot(None),
            Ticket.tally_voucher_number != ""
        ).all()
        
        result = []
        for t in tickets:
            completed = 0
            for tg in t.task_groups:
                if not tg.is_subtask:
                    for a in tg.assignments:
                        if a.status == 'COMPLETED':
                            completed += a.completed_qty
            assigned = t.qty or 0
            pending = assigned - completed
            result.append({
                "ticket_id": t.project_id,
                "sku_code": t.sku.sku_code if t.sku else None,
                "sku_name": t.sku.name if t.sku else f"Ticket #{t.project_id}",
                "assigned_qty": assigned,
                "completed_qty": completed,
                "pending_qty": max(pending, 0)
            })
        return jsonify({"data": result}), 200
    except Exception as e:
        return jsonify({"message": str(e)}), 500

@task_management_api.route("/available-workers", methods=["GET"])
@check_jwt
def get_available_workers(user_id, user_role):
    """Get workers who have clocked in today"""
    try:
        today = datetime.date.today()
        # Find workers who have attendance today and are currently clocked in
        attendances = WorkerAttendance.query.filter(
            WorkerAttendance.date == today,
            WorkerAttendance.clock_in.isnot(None),
            WorkerAttendance.clock_out.is_(None)
        ).all()
        worker_ids = [a.worker_id for a in attendances]
        
        workers = Worker.query.filter(Worker.id.in_(worker_ids)).all() if worker_ids else []
            
        result = [{"id": w.id, "name": w.name} for w in workers]
        return jsonify({"data": result}), 200
    except Exception as e:
        return jsonify({"message": str(e)}), 500

@task_management_api.route("/", methods=["GET", "POST"])
@check_jwt
def handle_tasks(user_id, user_role):
    if request.method == "GET":
        try:
            groups = TaskGroup.query.all()
            return jsonify({"data": [g.to_dict() for g in groups]}), 200
        except Exception as e:
            return jsonify({"message": str(e)}), 500
            
    elif request.method == "POST":
        try:
            data = request.json
            ticket_id = data.get("ticket_id")
            
            # Create or find main task group
            main_group = TaskGroup.query.filter_by(ticket_id=ticket_id, is_subtask=False).first()
            if not main_group:
                main_group = TaskGroup(
                    ticket_id=ticket_id,
                    name="Main Task",
                    is_subtask=False
                )
                db.session.add(main_group)
                db.session.flush()
            
            for assignment in data.get("main_assignments", []):
                wid = assignment.get("worker_id")
                if wid:
                    existing = TaskAssignment.query.filter_by(task_group_id=main_group.id, worker_id=wid).first()
                    if existing:
                        existing.assigned_qty = assignment.get("assigned_qty")
                    else:
                        new_assignment = TaskAssignment(
                            task_group_id=main_group.id,
                            worker_id=wid,
                            assigned_qty=assignment.get("assigned_qty")
                        )
                        db.session.add(new_assignment)
                
            # Create or find subtasks
            for subtask in data.get("subtasks", []):
                sub_name = subtask.get("name")
                if not sub_name:
                    continue
                sub_group = TaskGroup.query.filter_by(ticket_id=ticket_id, name=sub_name, is_subtask=True).first()
                if not sub_group:
                    sub_group = TaskGroup(
                        ticket_id=ticket_id,
                        name=sub_name,
                        is_subtask=True
                    )
                    db.session.add(sub_group)
                    db.session.flush()
                
                for assignment in subtask.get("assignments", []):
                    wid = assignment.get("worker_id")
                    if wid:
                        existing = TaskAssignment.query.filter_by(task_group_id=sub_group.id, worker_id=wid).first()
                        if existing:
                            existing.assigned_qty = assignment.get("assigned_qty")
                        else:
                            new_assignment = TaskAssignment(
                                task_group_id=sub_group.id,
                                worker_id=wid,
                                assigned_qty=assignment.get("assigned_qty")
                            )
                            db.session.add(new_assignment)
            
            db.session.commit()
            return jsonify({"message": "Task assigned successfully", "data": main_group.to_dict()}), 201
        except Exception as e:
            db.session.rollback()
            return jsonify({"message": str(e)}), 500

@task_management_api.route("/<int:task_id>/update-qty", methods=["PUT"])
@check_jwt
def update_task_qty(user_id, user_role, task_id):
    try:
        data = request.json
        assignment = TaskAssignment.query.get(task_id)
        if not assignment:
            return jsonify({"message": "Task assignment not found"}), 404
            
        qty = int(data.get("completed_qty", 0))
        assignment.completed_qty = qty
        
        if qty == 0:
            assignment.status = "PENDING"
        else:
            assignment.status = "IN_PROGRESS"
            
        db.session.commit()
        return jsonify({"message": "Quantity updated successfully", "data": assignment.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"message": str(e)}), 500

@task_management_api.route("/<int:task_id>/send-to-approve", methods=["PUT"])
@check_jwt
def send_to_approve(user_id, user_role, task_id):
    try:
        assignment = TaskAssignment.query.get(task_id)
        if not assignment:
            return jsonify({"message": "Task assignment not found"}), 404
            
        assignment.status = "UNDER_REVIEW"
        db.session.commit()
        return jsonify({"message": "Task sent for review", "data": assignment.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"message": str(e)}), 500

@task_management_api.route("/<int:task_id>/approve", methods=["PUT"])
@check_jwt
def approve_task(user_id, user_role, task_id):
    from core.models.Project.Ticket_sku import TicketSku
    try:
        assignment = TaskAssignment.query.get(task_id)
        if not assignment:
            return jsonify({"message": "Task assignment not found"}), 404
            
        assignment.status = "COMPLETED"
        
        # Only sync to TicketSku if it's a main task
        if not assignment.task_group.is_subtask:
            ts = TicketSku.query.filter_by(ticket_id=assignment.task_group.ticket_id).first()
            if ts:
                # Add the completed qty to the ticket sku
                ts.completion_qty = (ts.completion_qty or 0) + assignment.completed_qty
                
        db.session.commit()
        return jsonify({"message": "Task approved successfully", "data": assignment.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"message": str(e)}), 500

@task_management_api.route("/<int:task_id>/reject", methods=["PUT"])
@check_jwt
def reject_task(user_id, user_role, task_id):
    try:
        assignment = TaskAssignment.query.get(task_id)
        if not assignment:
            return jsonify({"message": "Task assignment not found"}), 404
            
        assignment.status = "IN_PROGRESS"
        db.session.commit()
        return jsonify({"message": "Task rejected", "data": assignment.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"message": str(e)}), 500

