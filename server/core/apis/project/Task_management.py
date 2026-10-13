from flask import Blueprint, jsonify, request
from core import db
from core.libs import helpers
from core.libs.jwt import check_jwt
from core.models.user.user import User
from core.models.product.product import Product
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Task import TaskGroup, TaskAssignment
from core.models.security.daily_wager import Worker, WorkerAttendance
from core.models.Project.DailyWorkerTask import (
    WorkerWorkType,
    DailyTask,
    DailyTaskSku,
    TaskWorkerGroup,
    TaskGroupWorker,
    TaskGroupSku,
    DailyTaskActivityLog,
    TaskStatus,
)
import datetime
from sqlalchemy import or_, and_, desc, func

task_management_api = Blueprint("task_management_api", __name__)


def _ist_now():
    """Return current IST datetime as naive datetime object."""
    return helpers.get_ist_now_datetime()


def _ist_today():
    """Return current IST date as date object."""
    return helpers.get_ist_now_datetime().date()


def _get_actor_name(user_id):
    """Safely resolve user display name from User model."""
    if not user_id:
        return "System / Nagji Bhai"
    try:
        user = User.query.get(user_id)
        if user:
            return user.name or user.email or f"User #{user_id}"
    except Exception:
        pass
    return f"User #{user_id}"


_tables_initialized = False

def _ensure_tables_and_seed():
    """Ensure database tables exist and seed default work types."""
    global _tables_initialized
    if _tables_initialized:
        return
    try:
        models = [
            WorkerWorkType,
            DailyTask,
            DailyTaskSku,
            TaskWorkerGroup,
            TaskGroupWorker,
            TaskGroupSku,
            DailyTaskActivityLog,
        ]
        for model in models:
            model.__table__.create(db.engine, checkfirst=True)

        # Desired work types (single source of truth)
        DESIRED_TYPES = [
            {"name": "Cutting", "code": "CUT", "description": "Fabric and material cutting"},
            {"name": "Master-Carton-Packing", "code": "CARTON-PACK", "description": "Final product packaging & boxing"},
            {"name": "Finishing", "code": "FINISH", "description": "Ironing & finishing touches"},
            {"name": "Assembly", "code": "ASSM", "description": "Component and hardware assembly"},
            {"name": "Sku-Movement", "code": "SKU-MOVE", "description": "Sku movement from one place to another"},
        ]
        desired_codes = {d["code"] for d in DESIRED_TYPES}
        
        # Migrate legacy codes if present
        legacy_migrations = {
            "PACK": "CARTON-PACK",
            "BOX-PACK": "CARTON-PACK",
            "SKU_MOVE": "SKU-MOVE",
        }
        for old_code, new_code in legacy_migrations.items():
            existing = WorkerWorkType.query.filter_by(code=old_code).first()
            if existing:
                conflict = WorkerWorkType.query.filter_by(code=new_code).first()
                if conflict:
                    db.session.delete(existing)
                else:
                    existing.code = new_code
                    if new_code == "CARTON-PACK":
                        existing.name = "Master-Carton-Packing"
                    elif new_code == "SKU-MOVE":
                        existing.name = "Sku-Movement"
        db.session.commit()

        existing_codes = {wt.code for wt in WorkerWorkType.query.all()}
        # Remove any stale types not in our desired set
        stale = WorkerWorkType.query.filter(~WorkerWorkType.code.in_(desired_codes)).all()
        for s in stale:
            db.session.delete(s)
        # Add any missing desired types
        for item in DESIRED_TYPES:
            if item["code"] not in existing_codes:
                wt = WorkerWorkType(
                    name=item["name"],
                    code=item["code"],
                    description=item["description"],
                    is_active=True,
                )
                db.session.add(wt)
        db.session.commit()
        _tables_initialized = True
    except Exception as e:
        db.session.rollback()
        print(f"[DailyWorkerTask] Table init / seed notice: {e}", flush=True)


@task_management_api.before_request
def setup_on_request():
    _ensure_tables_and_seed()


DEFAULT_WORK_TYPES_DATA = [
    {"id": 1, "name": "Cutting", "code": "CUT", "description": "Fabric and material cutting", "is_active": True},
    {"id": 2, "name": "Master-Carton-Packing", "code": "CARTON-PACK", "description": "Final product packaging & boxing", "is_active": True},
    {"id": 3, "name": "Finishing", "code": "FINISH", "description": "Ironing & finishing touches", "is_active": True},
    {"id": 4, "name": "Assembly", "code": "ASSM", "description": "Component and hardware assembly", "is_active": True},
    {"id": 5, "name": "Sku-Movement", "code": "SKU-MOVE", "description": "Sku movement from one place to another", "is_active": True},
]


@task_management_api.route("/work-types", methods=["GET", "POST"])
def handle_work_types():
    """List or create worker work types (Cutting, Stitching, Packing, etc.)"""
    if request.method == "GET":
        try:
            include_inactive = request.args.get("include_inactive", "false").lower() == "true"
            query = WorkerWorkType.query
            if not include_inactive:
                query = query.filter_by(is_active=True)
            work_types = query.order_by(WorkerWorkType.id.asc()).all()
            if not work_types:
                return jsonify({"success": True, "data": DEFAULT_WORK_TYPES_DATA}), 200
            return jsonify({"success": True, "data": [wt.to_dict() for wt in work_types]}), 200
        except Exception as e:
            # Fallback to default work types if database table not yet populated or connecting
            return jsonify({"success": True, "data": DEFAULT_WORK_TYPES_DATA}), 200

    elif request.method == "POST":
        try:
            data = request.json or {}
            name = (data.get("name") or "").strip()
            code = (data.get("code") or "").strip().upper()
            description = (data.get("description") or "").strip()

            if not name or not code:
                return jsonify({"success": False, "message": "Work type name and code are required."}), 400

            existing = WorkerWorkType.query.filter(
                or_(WorkerWorkType.code == code, WorkerWorkType.name == name)
            ).first()
            if existing:
                return jsonify({"success": False, "message": f"Work type with name '{name}' or code '{code}' already exists."}), 400

            wt = WorkerWorkType(name=name, code=code, description=description, is_active=True)
            db.session.add(wt)
            db.session.commit()
            return jsonify({"success": True, "message": "Work type created successfully", "data": wt.to_dict()}), 201
        except Exception as e:
            db.session.rollback()
            return jsonify({"success": False, "message": str(e)}), 500


import os
import jwt

def _extract_user_id_optional():
    auth_header = request.headers.get("Authorization")
    if auth_header and "Bearer " in auth_header:
        try:
            token = auth_header.split(" ")[1]
            secret = os.getenv("FLASK_SECRET_KEY") or "hdco-secret-key"
            payload = jwt.decode(token, secret, algorithms=["HS256"])
            return payload.get("user_id", 1), payload.get("role", 1)
        except Exception:
            pass
    return 1, 1


# ==============================================================================
# 2. DAILY WORKERS & ATTENDANCE
# ==============================================================================

@task_management_api.route("/workers-attendance", methods=["GET"])
def get_workers_attendance():
    """
    Get all daily workers with attendance status, in-time, out-time,
    and active task assignments for a given date.
    """
    try:
        date_str = (request.args.get("date") or "").strip()
        if date_str and date_str.lower() not in ("undefined", "null", "none"):
            try:
                target_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
            except ValueError:
                target_date = _ist_today()
        else:
            target_date = _ist_today()

        # Fetch all workers
        workers = Worker.query.order_by(Worker.name.asc()).all()

        # Fetch attendance for target date
        attendances = WorkerAttendance.query.filter(WorkerAttendance.date == target_date).all()
        att_map = {att.worker_id: att for att in attendances}

        # Find active tasks for workers today (safe check)
        active_group_workers = []
        try:
            active_group_workers = (
                db.session.query(TaskGroupWorker, TaskWorkerGroup, DailyTask, WorkerWorkType)
                .join(TaskWorkerGroup, TaskGroupWorker.task_worker_group_id == TaskWorkerGroup.id)
                .join(DailyTask, TaskWorkerGroup.daily_task_id == DailyTask.id)
                .outerjoin(WorkerWorkType, DailyTask.work_type_id == WorkerWorkType.id)
                .filter(
                    or_(
                        DailyTask.date == target_date,
                        TaskWorkerGroup.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                    ),
                    TaskWorkerGroup.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                    TaskGroupWorker.left_at.is_(None),
                )
                .all()
            )
        except Exception:
            db.session.rollback()

        active_tasks_by_worker = {}
        for gw, grp, tsk, wt in active_group_workers:
            wid = gw.worker_id
            if wid not in active_tasks_by_worker:
                active_tasks_by_worker[wid] = []
            active_tasks_by_worker[wid].append({
                "task_id": tsk.id,
                "task_no": tsk.task_no,
                "task_name": tsk.task_name,
                "group_id": grp.id,
                "group_name": grp.group_name,
                "group_status": grp.status,
                "work_type": wt.name if wt else None,
                "is_leader": gw.is_leader,
            })

        workers_data = []
        present_count = 0
        working_count = 0

        for w in workers:
            att = att_map.get(w.id)
            is_present = False
            clock_in_str = None
            clock_out_str = None
            attendance_status = "ABSENT"

            if att and att.clock_in:
                clock_in_str = att.clock_in.strftime("%I:%M %p")
                if att.clock_out:
                    clock_out_str = att.clock_out.strftime("%I:%M %p")
                    attendance_status = "CLOCKED_OUT"
                    is_present = False
                else:
                    attendance_status = "PRESENT"
                    is_present = True
                    present_count += 1

            active_tasks = active_tasks_by_worker.get(w.id, [])
            is_currently_working = any(t["group_status"] == "IN_PROGRESS" for t in active_tasks)
            if is_currently_working:
                working_count += 1

            workers_data.append({
                "id": w.id,
                "name": w.name,
                "mobile_number": w.mobile_number,
                "is_daily": w.is_daily,
                "is_present": is_present,
                "attendance_status": attendance_status,
                "clock_in": clock_in_str,
                "clock_out": clock_out_str,
                "active_task_count": len(active_tasks),
                "is_currently_working": is_currently_working,
                "active_tasks": active_tasks,
            })

        summary = {
            "date": target_date.isoformat(),
            "total_workers": len(workers),
            "present_workers": present_count,
            "absent_workers": len(workers) - present_count,
            "currently_working": working_count,
        }

        return jsonify({
            "success": True,
            "summary": summary,
            "data": workers_data,
        }), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/available-workers", methods=["GET"])
def get_available_workers():
    """
    Returns list of workers available for assignment on selected date.
    Highlights present workers and flags workers already in active tasks.
    """
    try:
        date_str = request.args.get("date")
        if date_str:
            target_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
        else:
            target_date = _ist_today()

        workers = Worker.query.order_by(Worker.name.asc()).all()
        attendances = WorkerAttendance.query.filter(WorkerAttendance.date == target_date).all()
        att_map = {att.worker_id: att for att in attendances}

        # Find active tasks for workers today (safe check)
        active_group_workers = []
        try:
            active_group_workers = (
                db.session.query(TaskGroupWorker.worker_id, TaskWorkerGroup.group_name, TaskWorkerGroup.status)
                .join(TaskWorkerGroup, TaskGroupWorker.task_worker_group_id == TaskWorkerGroup.id)
                .join(DailyTask, TaskWorkerGroup.daily_task_id == DailyTask.id)
                .filter(
                    TaskWorkerGroup.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                    TaskGroupWorker.left_at.is_(None),
                )
                .all()
            )
        except Exception:
            db.session.rollback()

        active_worker_ids = {gw[0] for gw in active_group_workers}

        result = []
        for w in workers:
            att = att_map.get(w.id)
            is_present = bool(att and att.clock_in and not att.clock_out)
            result.append({
                "id": w.id,
                "name": w.name,
                "mobile_number": w.mobile_number,
                "is_present": is_present,
                "clock_in": att.clock_in.strftime("%I:%M %p") if (att and att.clock_in) else None,
                "clock_out": att.clock_out.strftime("%I:%M %p") if (att and att.clock_out) else None,
                "is_busy": w.id in active_worker_ids,
            })

        return jsonify({"success": True, "data": result}), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


# ==============================================================================
# 3. TICKETS & ASSOCIATED SKUS FOR TASK CREATION
# ==============================================================================

@task_management_api.route("/tickets-with-skus", methods=["GET"])
def get_tickets_with_skus():
    """
    Get active production/assembly/packing tickets with their associated SKUs,
    including total ticket qty, already planned task qty, and remaining qty.
    """
    try:
        search = (request.args.get("search") or "").strip()
        ticket_type = (request.args.get("ticket_type") or "").strip()

        # Sanitize literal JS undefined/null strings
        if search.lower() in ("undefined", "null", "none"):
            search = ""
        if ticket_type.lower() in ("undefined", "null", "none"):
            ticket_type = ""

        query = Ticket.query
        if ticket_type:
            query = query.filter(Ticket.ticket_type.ilike(f"%{ticket_type}%"))
        else:
            # Default to Assembling tickets (or Assembly)
            query = query.filter(
                or_(
                    Ticket.ticket_type.ilike("%assembling%"),
                    Ticket.ticket_type.ilike("%assembly%"),
                )
            )

        if search:
            query = query.filter(
                or_(
                    Ticket.project_name.ilike(f"%{search}%"),
                    Ticket.project_id.cast(db.String).ilike(f"%{search}%"),
                )
            )

        include_completed = (request.args.get("include_completed") or "").lower() == "true"
        if not include_completed:
            query = query.filter(
                or_(
                    Ticket.status.is_(None),
                    and_(
                        ~Ticket.status.ilike("%completed%"),
                        ~Ticket.status.ilike("%closed%"),
                        ~Ticket.status.ilike("%cancel%"),
                    ),
                )
            )

        # Most recent tickets first
        tickets = query.order_by(Ticket.project_id.desc()).limit(100).all()

        # Fallback if specific type search returned nothing and no explicit search was performed
        if not tickets and not search:
            fallback_query = Ticket.query.filter(
                or_(
                    Ticket.ticket_type.ilike("%assembling%"),
                    Ticket.ticket_type.ilike("%packaging%"),
                    Ticket.ticket_type.ilike("%production%"),
                )
            )
            if not include_completed:
                fallback_query = fallback_query.filter(
                    or_(
                        Ticket.status.is_(None),
                        and_(
                            ~Ticket.status.ilike("%completed%"),
                            ~Ticket.status.ilike("%closed%"),
                            ~Ticket.status.ilike("%cancel%"),
                        ),
                    )
                )
            tickets = fallback_query.order_by(Ticket.project_id.desc()).limit(50).all()

        ticket_ids = [t.project_id for t in tickets]
        ticket_skus_all = (
            TicketSku.query.filter(TicketSku.ticket_id.in_(ticket_ids)).all()
            if ticket_ids
            else []
        )
        skus_by_ticket = {}
        for ts in ticket_skus_all:
            if ts.ticket_id not in skus_by_ticket:
                skus_by_ticket[ts.ticket_id] = []
            skus_by_ticket[ts.ticket_id].append(ts)

        # Planned task quantities per ticket and sku (safe check)
        planned_map = {}
        if ticket_ids:
            try:
                planned_quantities = (
                    db.session.query(
                        DailyTask.ticket_id,
                        DailyTaskSku.sku_id,
                        func.sum(DailyTaskSku.planned_qty).label("total_planned"),
                    )
                    .join(DailyTaskSku, DailyTask.id == DailyTaskSku.daily_task_id)
                    .filter(
                        DailyTask.ticket_id.in_(ticket_ids),
                        DailyTask.status != "CANCELLED",
                    )
                    .group_by(DailyTask.ticket_id, DailyTaskSku.sku_id)
                    .all()
                )
                planned_map = {(row[0], row[1]): int(row[2] or 0) for row in planned_quantities}
            except Exception as pe:
                db.session.rollback()
                print(f"[TaskManagement] Planned qty query notice: {pe}", flush=True)

        result = []
        for t in tickets:
            skus_data = []
            ticket_sku_rows = skus_by_ticket.get(t.project_id, [])

            if ticket_sku_rows:
                for ts in ticket_sku_rows:
                    prod = ts.sku
                    planned = planned_map.get((t.project_id, ts.sku_id), 0)
                    ticket_qty = ts.qty or 0
                    remaining = max(ticket_qty - planned, 0)
                    skus_data.append({
                        "sku_id": ts.sku_id,
                        "sku_code": prod.sku if prod else f"SKU-{ts.sku_id}",
                        "sku_name": prod.name if prod else f"Product #{ts.sku_id}",
                        "sku_image": prod.image_url if prod else None,
                        "ticket_qty": ticket_qty,
                        "already_planned_qty": planned,
                        "remaining_qty": remaining,
                    })
            elif t.sku_id and t.sku:
                # Single SKU ticket
                planned = planned_map.get((t.project_id, t.sku_id), 0)
                ticket_qty = t.qty or 0
                remaining = max(ticket_qty - planned, 0)
                skus_data.append({
                    "sku_id": t.sku_id,
                    "sku_code": t.sku.sku,
                    "sku_name": t.sku.name,
                    "sku_image": t.sku.image_url,
                    "ticket_qty": ticket_qty,
                    "already_planned_qty": planned,
                    "remaining_qty": remaining,
                })

            result.append({
                "ticket_id": t.project_id,
                "project_name": t.project_name or f"Ticket #{t.project_id}",
                "ticket_type": t.ticket_type,
                "status": t.status,
                "total_qty": t.qty or sum(s["ticket_qty"] for s in skus_data),
                "target_date": t.deadline_date.isoformat() if t.deadline_date else None,
                "skus": skus_data,
            })

        return jsonify({"success": True, "data": result}), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


# ==============================================================================
# 4. DAILY TASKS CRUD & WORKFLOW
# ==============================================================================

def _generate_task_no(task_date):
    """Generate sequential task number: DT-YYYYMMDD-XXXX"""
    date_str = task_date.strftime("%Y%m%d")
    prefix = f"DT-{date_str}-"

    last_task = (
        DailyTask.query.filter(DailyTask.task_no.like(f"{prefix}%"))
        .order_by(DailyTask.task_no.desc())
        .first()
    )

    if last_task and last_task.task_no:
        try:
            last_seq = int(last_task.task_no.split("-")[-1])
            seq = last_seq + 1
        except Exception:
            seq = 1
    else:
        seq = 1

    return f"{prefix}{seq:04d}"


@task_management_api.route("/daily-tasks", methods=["GET", "POST"])
def handle_daily_tasks():
    """
    GET: List daily tasks with filters (date, status, work_type, ticket, search).
    POST: Create a daily task with SKUs, Worker Groups, and Group SKU Allocations.
    """
    user_id, user_role = _extract_user_id_optional()
    if request.method == "GET":
        try:
            date_str = (request.args.get("date") or "").strip()
            status = (request.args.get("status") or "").strip()
            work_type_id = (request.args.get("work_type_id") or "").strip()
            ticket_id = (request.args.get("ticket_id") or "").strip()
            search = (request.args.get("search") or "").strip()

            query = DailyTask.query

            if date_str and date_str.lower() not in ("undefined", "null", "none"):
                try:
                    task_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
                    today = _ist_today()
                    if task_date >= today:
                        # Today or future: include today's tasks + active rolled-over tasks from previous days
                        query = query.filter(
                            or_(
                                DailyTask.date == task_date,
                                and_(
                                    DailyTask.date < task_date,
                                    DailyTask.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                                ),
                            )
                        )
                    else:
                        # Historical past dates: strict filter to that date
                        query = query.filter(DailyTask.date == task_date)
                except ValueError:
                    pass
            if status and status.lower() not in ("all", "undefined", "null", "none"):
                query = query.filter(DailyTask.status == status)
            if work_type_id and work_type_id.isdigit():
                query = query.filter(DailyTask.work_type_id == int(work_type_id))
            if ticket_id and ticket_id.isdigit():
                query = query.filter(DailyTask.ticket_id == int(ticket_id))
            if search and search.lower() not in ("undefined", "null", "none"):
                query = query.filter(
                    or_(
                        DailyTask.task_no.ilike(f"%{search}%"),
                        DailyTask.task_name.ilike(f"%{search}%"),
                    )
                )

            tasks = query.order_by(DailyTask.id.desc()).all()
            return jsonify({
                "success": True,
                "count": len(tasks),
                "data": [t.to_dict(include_logs=False) for t in tasks],
            }), 200
        except Exception as e:
            return jsonify({"success": False, "message": str(e)}), 500

    elif request.method == "POST":
        try:
            data = request.json or {}
            task_date_str = data.get("date")
            task_name = (data.get("task_name") or "").strip()
            ticket_id = data.get("ticket_id")
            work_type_id = data.get("work_type_id")
            remarks = data.get("remarks")
            skus_input = data.get("skus", [])
            groups_input = data.get("groups", [])

            # -------------------------------------------------------------
            # Validations
            # -------------------------------------------------------------
            if not task_date_str:
                return jsonify({"success": False, "message": "Date is required."}), 400
            try:
                task_date = datetime.datetime.strptime(task_date_str, "%Y-%m-%d").date()
            except ValueError:
                return jsonify({"success": False, "message": "Invalid date format. Use YYYY-MM-DD."}), 400

            if not task_name:
                return jsonify({"success": False, "message": "Task name is required."}), 400

            if not ticket_id:
                return jsonify({"success": False, "message": "Ticket is required."}), 400

            ticket = Ticket.query.get(ticket_id)
            if not ticket:
                return jsonify({"success": False, "message": f"Ticket #{ticket_id} not found."}), 404

            if not work_type_id:
                return jsonify({"success": False, "message": "Work type is required."}), 400

            work_type = WorkerWorkType.query.get(work_type_id)
            if not work_type:
                # Fallback to default list if not in DB yet
                default_wt = next((w for w in DEFAULT_WORK_TYPES_DATA if w["id"] == int(work_type_id)), None)
                if default_wt:
                    work_type = WorkerWorkType.query.filter_by(code=default_wt["code"]).first()
                    if not work_type:
                        work_type = WorkerWorkType(
                            name=default_wt["name"],
                            code=default_wt["code"],
                            description=default_wt["description"],
                            is_active=True,
                        )
                        db.session.add(work_type)
                        db.session.flush()

            if not work_type or not work_type.is_active:
                return jsonify({"success": False, "message": "Selected work type is invalid or inactive."}), 400

            # Use resolved work type id
            work_type_id = work_type.id

            if not skus_input:
                return jsonify({"success": False, "message": "At least one SKU must be added to the task."}), 400

            # Validate SKUs
            task_skus_planned = {}
            for s in skus_input:
                sku_id = s.get("sku_id")
                qty = int(s.get("planned_qty") or 0)
                if not sku_id:
                    return jsonify({"success": False, "message": "Each task SKU must have a valid SKU ID."}), 400
                if qty <= 0:
                    return jsonify({"success": False, "message": "Planned quantity for each SKU must be greater than zero."}), 400
                task_skus_planned[sku_id] = qty

            if not groups_input:
                return jsonify({"success": False, "message": "At least one worker group must be created."}), 400

            # Validate Groups & Leaders
            all_assigned_worker_ids = set()
            for grp_idx, grp_data in enumerate(groups_input):
                grp_name = (grp_data.get("group_name") or f"Group {chr(65 + grp_idx)}").strip()
                leader_id = grp_data.get("leader_worker_id")
                worker_ids = grp_data.get("worker_ids", [])

                if not leader_id:
                    return jsonify({
                        "success": False,
                        "message": f"Group '{grp_name}' must have exactly one group leader selected.",
                    }), 400

                if leader_id not in worker_ids:
                    # Automatically ensure leader is in worker_ids
                    worker_ids.append(leader_id)

                if not worker_ids:
                    return jsonify({
                        "success": False,
                        "message": f"Group '{grp_name}' must have at least one worker.",
                    }), 400

                for wid in worker_ids:
                    all_assigned_worker_ids.add(wid)

            # Validate Group SKU Allocations
            # Group SKU allocations must not exceed task planned qty per SKU
            group_allocations_sum = {sku_id: 0 for sku_id in task_skus_planned}

            for grp_data in groups_input:
                for alloc in grp_data.get("sku_allocations", []):
                    sku_id = alloc.get("sku_id")
                    alloc_qty = int(alloc.get("planned_qty") or 0)
                    if alloc_qty < 0:
                        return jsonify({"success": False, "message": "Group SKU allocation quantity cannot be negative."}), 400
                    if sku_id in group_allocations_sum:
                        group_allocations_sum[sku_id] += alloc_qty

            for sku_id, total_group_qty in group_allocations_sum.items():
                max_allowed = task_skus_planned[sku_id]
                if total_group_qty > max_allowed:
                    prod = Product.query.get(sku_id)
                    prod_name = prod.sku if prod else f"SKU #{sku_id}"
                    return jsonify({
                        "success": False,
                        "message": (
                            f"Total group allocation ({total_group_qty}) for {prod_name} "
                            f"exceeds the task's planned quantity ({max_allowed})."
                        ),
                    }), 400

            # -------------------------------------------------------------
            # Create Task Records
            # -------------------------------------------------------------
            task_no = _generate_task_no(task_date)
            daily_task = DailyTask(
                task_no=task_no,
                date=task_date,
                task_name=task_name,
                ticket_id=ticket_id,
                work_type_id=work_type_id,
                status=TaskStatus.ASSIGNED.value,
                created_by=user_id,
                created_at=_ist_now(),
                remarks=remarks,
            )
            db.session.add(daily_task)
            db.session.flush()

            # Create DailyTaskSku records
            daily_task_sku_map = {}
            for s in skus_input:
                dts = DailyTaskSku(
                    daily_task_id=daily_task.id,
                    sku_id=s["sku_id"],
                    planned_qty=int(s["planned_qty"]),
                    completed_qty=0,
                    status="ASSIGNED",
                    remarks=s.get("remarks"),
                )
                db.session.add(dts)
                db.session.flush()
                daily_task_sku_map[s["sku_id"]] = dts.id

            # Create Worker Groups, Group Workers, and Group SKUs
            for grp_idx, grp_data in enumerate(groups_input):
                grp_name = (grp_data.get("group_name") or f"Group {chr(65 + grp_idx)}").strip()
                leader_id = grp_data.get("leader_worker_id")
                worker_ids = grp_data.get("worker_ids", [])
                if leader_id not in worker_ids:
                    worker_ids.append(leader_id)

                worker_group = TaskWorkerGroup(
                    daily_task_id=daily_task.id,
                    group_name=grp_name,
                    leader_worker_id=leader_id,
                    status="ASSIGNED",
                    remarks=grp_data.get("remarks"),
                )
                db.session.add(worker_group)
                db.session.flush()

                # Add group workers
                for wid in worker_ids:
                    gw = TaskGroupWorker(
                        task_worker_group_id=worker_group.id,
                        worker_id=wid,
                        is_leader=(wid == leader_id),
                        joined_at=_ist_now(),
                    )
                    db.session.add(gw)

                # Add group SKU allocations
                for alloc in grp_data.get("sku_allocations", []):
                    sku_id = alloc.get("sku_id")
                    alloc_qty = int(alloc.get("planned_qty") or 0)
                    dts_id = daily_task_sku_map.get(sku_id)
                    if dts_id:
                        tgs = TaskGroupSku(
                            task_worker_group_id=worker_group.id,
                            daily_task_sku_id=dts_id,
                            planned_qty=alloc_qty,
                            completed_qty=0,
                            remarks=alloc.get("remarks"),
                        )
                        db.session.add(tgs)

            # Audit Trail
            actor_name = _get_actor_name(user_id)
            activity_log = DailyTaskActivityLog(
                task_id=daily_task.id,
                user_id=user_id,
                actor_name=actor_name,
                event_type="TASK_CREATED",
                old_status=None,
                new_status=TaskStatus.ASSIGNED.value,
                remarks=f"Created task {task_no} with {len(groups_input)} worker groups.",
            )
            db.session.add(activity_log)

            db.session.commit()
            return jsonify({
                "success": True,
                "message": f"Task {task_no} created and assigned successfully.",
                "data": daily_task.to_dict(include_logs=True),
            }), 201
        except Exception as e:
            db.session.rollback()
            return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/daily-tasks/<int:task_id>", methods=["GET", "PUT", "DELETE"])
@check_jwt
def handle_daily_task_detail(user_id, user_role, task_id):
    """Get, update, or cancel a specific daily task."""
    daily_task = DailyTask.query.get(task_id)
    if not daily_task:
        return jsonify({"success": False, "message": "Daily task not found."}), 404

    if request.method == "GET":
        try:
            return jsonify({"success": True, "data": daily_task.to_dict(include_logs=True)}), 200
        except Exception as e:
            return jsonify({"success": False, "message": str(e)}), 500

    elif request.method == "PUT":
        try:
            data = request.json or {}
            # Only allow editing if task is in DRAFT or ASSIGNED status
            if daily_task.status not in ["DRAFT", "ASSIGNED"]:
                return jsonify({
                    "success": False,
                    "message": f"Cannot edit task in '{daily_task.status}' status.",
                }), 400

            if "task_name" in data and data["task_name"]:
                daily_task.task_name = data["task_name"].strip()
            if "remarks" in data:
                daily_task.remarks = data["remarks"]

            db.session.commit()
            return jsonify({"success": True, "message": "Task updated successfully.", "data": daily_task.to_dict()}), 200
        except Exception as e:
            db.session.rollback()
            return jsonify({"success": False, "message": str(e)}), 500

    elif request.method == "DELETE":
        try:
            if daily_task.status in ["IN_PROGRESS", "APPROVED"]:
                return jsonify({
                    "success": False,
                    "message": f"Cannot cancel/delete task in '{daily_task.status}' status.",
                }), 400

            old_status = daily_task.status
            daily_task.status = TaskStatus.CANCELLED.value
            actor_name = _get_actor_name(user_id)
            log = DailyTaskActivityLog(
                task_id=daily_task.id,
                user_id=user_id,
                actor_name=actor_name,
                event_type="TASK_CANCELLED",
                old_status=old_status,
                new_status=TaskStatus.CANCELLED.value,
                remarks="Task cancelled by administrator.",
            )
            db.session.add(log)
            db.session.commit()
            return jsonify({"success": True, "message": "Task cancelled successfully."}), 200
        except Exception as e:
            db.session.rollback()
            return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/daily-tasks/<int:task_id>/edit-full", methods=["PUT"])
def edit_daily_task_full(task_id):
    """
    Full task edit by Nagji Bhai (Administrator):
    Allows changing: task_name, work_type, skus (add/remove/update qty),
    groups (change leader, add/remove workers, update SKU allocations).
    Only allowed when task status is ASSIGNED or IN_PROGRESS.
    """
    # Optionally extract user_id from JWT — no hard requirement (admin page)
    user_id = None
    try:
        import jwt as _jwt, os as _os
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ", 1)[1]
            payload = _jwt.decode(token, _os.getenv("FLASK_SECRET_KEY"), algorithms=["HS256"])
            user_id = payload.get("user_id") or payload.get("id")
    except Exception:
        pass

    try:
        daily_task = DailyTask.query.get(task_id)
        if not daily_task:
            return jsonify({"success": False, "message": "Daily task not found."}), 404

        # Allow edit in ASSIGNED or IN_PROGRESS (not COMPLETED, APPROVED, CANCELLED)
        if daily_task.status in ["COMPLETED", "PENDING_APPROVAL", "APPROVED", "CANCELLED"]:
            return jsonify({
                "success": False,
                "message": f"Cannot edit task in '{daily_task.status}' status. Task must be ASSIGNED or IN_PROGRESS.",
            }), 400

        data = request.json or {}

        # --- Basic fields ---
        if "task_name" in data and data["task_name"]:
            daily_task.task_name = data["task_name"].strip()
        if "remarks" in data:
            daily_task.remarks = data["remarks"]

        # --- SKU Updates ---
        skus_input = data.get("skus")  # List of {sku_id, planned_qty, remarks}
        if skus_input is not None:
            existing_skus = {dts.sku_id: dts for dts in daily_task.skus}
            incoming_sku_ids = set()

            for s in skus_input:
                sku_id = s.get("sku_id")
                qty = int(s.get("planned_qty") or 0)
                if not sku_id or qty <= 0:
                    continue
                incoming_sku_ids.add(sku_id)
                if sku_id in existing_skus:
                    # Update existing
                    existing_skus[sku_id].planned_qty = qty
                    if "remarks" in s:
                        existing_skus[sku_id].remarks = s.get("remarks")
                else:
                    # Add new SKU
                    new_dts = DailyTaskSku(
                        daily_task_id=daily_task.id,
                        sku_id=sku_id,
                        planned_qty=qty,
                        completed_qty=0,
                        status="ASSIGNED",
                        remarks=s.get("remarks"),
                    )
                    db.session.add(new_dts)
                    db.session.flush()

            # Remove SKUs not in incoming list (only if not started)
            for sku_id, dts in existing_skus.items():
                if sku_id not in incoming_sku_ids:
                    if dts.started_at is None:
                        db.session.delete(dts)
                    # If already started, keep it but zero out — or just skip removal

            db.session.flush()

        # --- Group Updates ---
        groups_input = data.get("groups")  # List of {group_id (optional), group_name, leader_worker_id, worker_ids, sku_allocations}
        if groups_input is not None:
            # Refresh task sku map
            db.session.refresh(daily_task)
            task_sku_map = {dts.sku_id: dts.id for dts in daily_task.skus}

            existing_groups = {g.id: g for g in daily_task.groups}
            incoming_group_ids = set()

            for grp_data in groups_input:
                grp_id = grp_data.get("group_id") or grp_data.get("id")
                grp_name = (grp_data.get("group_name") or "Group").strip()
                leader_id = grp_data.get("leader_worker_id")
                worker_ids = grp_data.get("worker_ids", [])
                sku_allocations = grp_data.get("sku_allocations", [])

                if not leader_id:
                    continue

                if leader_id not in worker_ids:
                    worker_ids = list(worker_ids) + [leader_id]

                if grp_id and grp_id in existing_groups:
                    # Update existing group
                    grp = existing_groups[grp_id]
                    incoming_group_ids.add(grp_id)
                    grp.group_name = grp_name
                    grp.leader_worker_id = leader_id

                    # Update workers: remove old, add new
                    existing_worker_ids = {gw.worker_id: gw for gw in grp.workers}
                    for wid in worker_ids:
                        if wid not in existing_worker_ids:
                            new_gw = TaskGroupWorker(
                                task_worker_group_id=grp.id,
                                worker_id=wid,
                                is_leader=(wid == leader_id),
                                joined_at=_ist_now(),
                            )
                            db.session.add(new_gw)
                        else:
                            # Update leader flag and re-activate if previously left
                            existing_gw = existing_worker_ids[wid]
                            existing_gw.is_leader = (wid == leader_id)
                            if existing_gw.left_at:
                                existing_gw.left_at = None

                    for wid, gw in existing_worker_ids.items():
                        if wid not in worker_ids:
                            if grp.started_at or grp.status in ["IN_PROGRESS", "PAUSED", "COMPLETED"]:
                                if not gw.left_at:
                                    gw.left_at = _ist_now()
                            else:
                                db.session.delete(gw)

                    # Update SKU allocations
                    existing_group_skus = {gs.daily_task_sku_id: gs for gs in grp.group_skus}
                    for alloc in sku_allocations:
                        sku_id = alloc.get("sku_id")
                        qty = int(alloc.get("planned_qty") or 0)
                        dts_id = task_sku_map.get(sku_id)
                        if not dts_id:
                            continue
                        if dts_id in existing_group_skus:
                            existing_group_skus[dts_id].planned_qty = qty
                        else:
                            new_tgs = TaskGroupSku(
                                task_worker_group_id=grp.id,
                                daily_task_sku_id=dts_id,
                                planned_qty=qty,
                                completed_qty=0,
                            )
                            db.session.add(new_tgs)

                else:
                    # Create new group
                    new_grp = TaskWorkerGroup(
                        daily_task_id=daily_task.id,
                        group_name=grp_name,
                        leader_worker_id=leader_id,
                        status="ASSIGNED",
                    )
                    db.session.add(new_grp)
                    db.session.flush()
                    incoming_group_ids.add(new_grp.id)

                    for wid in worker_ids:
                        gw = TaskGroupWorker(
                            task_worker_group_id=new_grp.id,
                            worker_id=wid,
                            is_leader=(wid == leader_id),
                            joined_at=_ist_now(),
                        )
                        db.session.add(gw)

                    for alloc in sku_allocations:
                        sku_id = alloc.get("sku_id")
                        qty = int(alloc.get("planned_qty") or 0)
                        dts_id = task_sku_map.get(sku_id)
                        if dts_id:
                            tgs = TaskGroupSku(
                                task_worker_group_id=new_grp.id,
                                daily_task_sku_id=dts_id,
                                planned_qty=qty,
                                completed_qty=0,
                            )
                            db.session.add(tgs)

        # Audit log
        actor_name = _get_actor_name(user_id)
        log = DailyTaskActivityLog(
            task_id=daily_task.id,
            user_id=user_id,
            actor_name=actor_name,
            event_type="TASK_EDITED",
            old_status=daily_task.status,
            new_status=daily_task.status,
            remarks=f"Task edited by {actor_name}.",
        )
        db.session.add(log)
        db.session.commit()

        return jsonify({
            "success": True,
            "message": "Task updated successfully.",
            "data": daily_task.to_dict(include_logs=True),
        }), 200

    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


# ==============================================================================
# 5. GROUP LEADER WORKFLOW (MOBILE OPTIMIZED)
# ==============================================================================

@task_management_api.route("/leader/groups", methods=["GET"])
def get_leader_groups():
    """
    Get worker groups assigned to a group leader.
    Accessible on mobile by group leader (worker_id filter or all active).
    """
    try:
        worker_id = request.args.get("worker_id")
        date_str = request.args.get("date")

        query = (
            db.session.query(TaskWorkerGroup, DailyTask, WorkerWorkType, Ticket)
            .join(DailyTask, TaskWorkerGroup.daily_task_id == DailyTask.id)
            .outerjoin(WorkerWorkType, DailyTask.work_type_id == WorkerWorkType.id)
            .outerjoin(Ticket, DailyTask.ticket_id == Ticket.project_id)
        )

        if worker_id:
            query = query.filter(TaskWorkerGroup.leader_worker_id == int(worker_id))

        if date_str:
            target_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
            query = query.filter(
                or_(
                    DailyTask.date == target_date,
                    TaskWorkerGroup.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                )
            )
        else:
            # Show today's tasks and active tasks
            today = _ist_today()
            query = query.filter(
                or_(
                    DailyTask.date == today,
                    TaskWorkerGroup.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                )
            )

        groups = query.order_by(DailyTask.id.desc(), TaskWorkerGroup.id.asc()).all()

        # Pre-fetch attendance for today to handle clock-out time stopping
        today = _ist_today()
        leader_ids = [grp.leader_worker_id for grp, _, _, _ in groups]
        attendance_map = {}
        if leader_ids:
            try:
                attendances = WorkerAttendance.query.filter(
                    WorkerAttendance.worker_id.in_(leader_ids),
                    WorkerAttendance.date == today,
                ).all()
                attendance_map = {att.worker_id: att for att in attendances}
            except Exception:
                db.session.rollback()

        result = []
        for grp, task, wt, tkt in groups:
            duration = grp.duration_seconds or 0

            if grp.status == "IN_PROGRESS" and grp.started_at:
                # Check if leader has clocked out — if so, stop time at clock_out
                leader_att = attendance_map.get(grp.leader_worker_id)
                if leader_att and leader_att.clock_out:
                    # Leader has clocked out; cap the end time at clock_out
                    # Only cap if clock_out is after started_at
                    if leader_att.clock_out > grp.started_at:
                        end_time = leader_att.clock_out
                    else:
                        end_time = grp.started_at  # Avoid negative duration
                else:
                    end_time = _ist_now()

                # Guard against overnight runaway timers if task started on a previous date
                if grp.started_at.date() < today:
                    shift_cutoff = datetime.datetime.combine(grp.started_at.date(), datetime.time(20, 0))
                    if end_time > shift_cutoff:
                        end_time = shift_cutoff

                elapsed = int((end_time - grp.started_at).total_seconds())
                duration += max(elapsed, 0)
            elif grp.status == "PAUSED":
                # duration_seconds already accumulated up to pause time — don't add more
                pass
            elif grp.started_at and grp.completed_at:
                # Completed: use accumulated duration_seconds (most accurate)
                if grp.duration_seconds is not None:
                    duration = grp.duration_seconds
                else:
                    duration = int((grp.completed_at - grp.started_at).total_seconds())

            # Group SKUs with details
            skus_data = [gs.to_dict() for gs in grp.group_skus]
            workers_data = [w.to_dict() for w in grp.workers]
            total_planned = sum(s.get("planned_qty", 0) for s in skus_data)
            total_completed = sum(s.get("completed_qty", 0) for s in skus_data)

            # Clock-out status for the leader
            leader_att = attendance_map.get(grp.leader_worker_id)
            leader_clocked_out = bool(leader_att and leader_att.clock_out)

            is_rolled_over = bool(task and task.date and task.date < today and grp.status in ["ASSIGNED", "IN_PROGRESS", "PAUSED"])
            rolled_over_days = (today - task.date).days if (task and task.date and task.date < today) else 0

            result.append({
                "id": grp.id,
                "group_id": grp.id,
                "group_name": grp.group_name,
                "status": grp.status,
                "group_status": grp.status,
                "is_rolled_over": is_rolled_over,
                "rolled_over_days": rolled_over_days,
                "task_date": task.date.isoformat() if (task and task.date) else None,
                "task_id": task.id if task else None,
                "task_no": task.task_no if task else None,
                "task_name": task.task_name if task else None,
                "ticket_id": tkt.project_id if tkt else None,
                "ticket_name": (tkt.project_name or f"Ticket #{tkt.project_id}") if tkt else (f"Ticket #{task.ticket_id}" if task else None),
                "work_type": wt.name if wt else None,
                "work_type_name": wt.name if wt else None,
                "work_type_code": wt.code if wt else None,
                "leader_worker_id": grp.leader_worker_id,
                "leader_name": grp.leader.name if grp.leader else None,
                "leader_mobile": grp.leader.mobile_number if grp.leader else None,
                "leader_clocked_out": leader_clocked_out,
                "leader_clock_out_time": leader_att.clock_out.strftime("%I:%M %p") if (leader_att and leader_att.clock_out) else None,
                "worker_count": len([w for w in workers_data if not w.get("has_left")]),
                "total_worker_count": len(workers_data),
                "workers": workers_data,
                "started_at": grp.started_at.isoformat() if grp.started_at else None,
                "completed_at": grp.completed_at.isoformat() if grp.completed_at else None,
                "duration_seconds": duration,
                "remarks": grp.remarks,
                "planned_qty": total_planned,
                "completed_qty": total_completed,
                "skus": skus_data,
                "group_skus": skus_data,
            })

        return jsonify({"success": True, "data": result}), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/leader/start-task", methods=["POST"])
def leader_start_task():
    """
    Group leader clicks 'START TASK':
    1. Validates caller is the group leader.
    2. Records actual start timestamp on server (IST).
    3. Changes group status to IN_PROGRESS.
    4. Changes task status to IN_PROGRESS.
    5. Prevents duplicate starts.
    6. Logs activity audit trail.
    """
    try:
        data = request.json or {}
        group_id = data.get("task_worker_group_id") or data.get("group_id")
        leader_id = data.get("leader_worker_id")
        remarks = data.get("remarks")

        if not group_id:
            return jsonify({"success": False, "message": "Group ID is required."}), 400

        group = TaskWorkerGroup.query.get(group_id)
        if not group:
            return jsonify({"success": False, "message": "Worker group not found."}), 404

        # Verify leader authorization
        if leader_id and int(leader_id) != group.leader_worker_id:
            return jsonify({
                "success": False,
                "message": "Only the designated group leader can start this task.",
            }), 403

        # Prevent duplicate starts
        if group.status == "IN_PROGRESS":
            return jsonify({
                "success": False,
                "message": f"Task was already started at {group.started_at.strftime('%I:%M %p')}.",
            }), 400

        if group.status in ["COMPLETED", "PENDING_APPROVAL", "APPROVED"]:
            return jsonify({
                "success": False,
                "message": f"Cannot start task because it is already {group.status}.",
            }), 400

        now = _ist_now()
        group.started_at = now
        group.status = "IN_PROGRESS"
        if remarks:
            group.remarks = remarks

        # Update group SKUs
        for gs in group.group_skus:
            if not gs.started_at:
                gs.started_at = now

        # Update parent DailyTask
        parent_task = group.daily_task
        if parent_task and parent_task.status in ["ASSIGNED", "DRAFT"]:
            parent_task.status = "IN_PROGRESS"

        for dts in parent_task.skus:
            if not dts.started_at:
                dts.started_at = now
                dts.status = "IN_PROGRESS"

        # Activity Audit Trail
        leader_name = group.leader.name if group.leader else f"Worker #{group.leader_worker_id}"
        log = DailyTaskActivityLog(
            task_id=parent_task.id,
            worker_id=group.leader_worker_id,
            actor_name=leader_name,
            event_type="TASK_STARTED",
            old_status="ASSIGNED",
            new_status="IN_PROGRESS",
            remarks=f"Group '{group.group_name}' started work at {now.strftime('%I:%M %p')}.",
        )
        db.session.add(log)

        db.session.commit()
        return jsonify({
            "success": True,
            "message": f"Task started successfully at {now.strftime('%I:%M %p')}.",
            "data": group.to_dict(),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/leader/pause-task", methods=["POST"])
def leader_pause_task():
    """
    Group leader pauses work (e.g. lunch/tea break, material waiting):
    1. Validates caller is the group leader.
    2. Validates group is IN_PROGRESS.
    3. Freezes worked time into duration_seconds.
    4. Sets status = 'PAUSED'.
    5. Logs activity audit trail.
    """
    try:
        data = request.json or {}
        group_id = data.get("task_worker_group_id") or data.get("group_id")
        leader_id = data.get("leader_worker_id")
        reason = (data.get("remarks") or data.get("pause_reason") or "Paused by leader").strip()

        if not group_id:
            return jsonify({"success": False, "message": "Group ID is required."}), 400

        group = TaskWorkerGroup.query.get(group_id)
        if not group:
            return jsonify({"success": False, "message": "Worker group not found."}), 404

        if leader_id and int(leader_id) != group.leader_worker_id:
            return jsonify({
                "success": False,
                "message": "Only the designated group leader can pause this task.",
            }), 403

        if group.status != "IN_PROGRESS":
            return jsonify({
                "success": False,
                "message": f"Task cannot be paused because its current status is '{group.status}'.",
            }), 400

        now = _ist_now()
        # Accumulate worked time
        if group.started_at:
            elapsed = int((now - group.started_at).total_seconds())
            group.duration_seconds = (group.duration_seconds or 0) + max(elapsed, 0)
        group.started_at = None
        group.status = "PAUSED"
        if reason:
            group.remarks = reason

        parent_task = group.daily_task
        leader_name = group.leader.name if group.leader else f"Worker #{group.leader_worker_id}"
        log = DailyTaskActivityLog(
            task_id=parent_task.id if parent_task else None,
            worker_id=group.leader_worker_id,
            actor_name=leader_name,
            event_type="TASK_PAUSED",
            old_status="IN_PROGRESS",
            new_status="PAUSED",
            remarks=f"Group '{group.group_name}' paused: {reason}",
        )
        db.session.add(log)
        db.session.commit()

        return jsonify({
            "success": True,
            "message": "Task paused successfully.",
            "data": group.to_dict(),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/leader/resume-task", methods=["POST"])
def leader_resume_task():
    """
    Group leader resumes work after being paused:
    1. Validates caller is the group leader.
    2. Validates group is PAUSED.
    3. Sets started_at = now.
    4. Sets status = 'IN_PROGRESS'.
    5. Logs activity audit trail.
    """
    try:
        data = request.json or {}
        group_id = data.get("task_worker_group_id") or data.get("group_id")
        leader_id = data.get("leader_worker_id")
        remarks = (data.get("remarks") or "").strip()

        if not group_id:
            return jsonify({"success": False, "message": "Group ID is required."}), 400

        group = TaskWorkerGroup.query.get(group_id)
        if not group:
            return jsonify({"success": False, "message": "Worker group not found."}), 404

        if leader_id and int(leader_id) != group.leader_worker_id:
            return jsonify({
                "success": False,
                "message": "Only the designated group leader can resume this task.",
            }), 403

        if group.status != "PAUSED":
            return jsonify({
                "success": False,
                "message": f"Task cannot be resumed because its current status is '{group.status}'.",
            }), 400

        now = _ist_now()
        group.started_at = now
        group.status = "IN_PROGRESS"
        if remarks:
            group.remarks = remarks

        parent_task = group.daily_task
        if parent_task and parent_task.status in ["ASSIGNED", "DRAFT"]:
            parent_task.status = "IN_PROGRESS"

        leader_name = group.leader.name if group.leader else f"Worker #{group.leader_worker_id}"
        log = DailyTaskActivityLog(
            task_id=parent_task.id if parent_task else None,
            worker_id=group.leader_worker_id,
            actor_name=leader_name,
            event_type="TASK_RESUMED",
            old_status="PAUSED",
            new_status="IN_PROGRESS",
            remarks=f"Group '{group.group_name}' resumed work at {now.strftime('%I:%M %p')}.",
        )
        db.session.add(log)
        db.session.commit()

        return jsonify({
            "success": True,
            "message": f"Task resumed at {now.strftime('%I:%M %p')}.",
            "data": group.to_dict(),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/leader/member-left", methods=["POST"])
def leader_member_left():
    """
    Leader or Admin marks a worker as having left the group:
    1. Validates group and worker.
    2. Sets TaskGroupWorker.left_at = IST now().
    3. Calculates their session duration.
    4. Logs activity audit trail.
    5. If all members left, auto-pauses group.
    """
    try:
        data = request.json or {}
        group_id = data.get("task_worker_group_id") or data.get("group_id")
        worker_id = data.get("worker_id")
        remarks = (data.get("remarks") or "Member left group early").strip()

        if not group_id or not worker_id:
            return jsonify({"success": False, "message": "Group ID and Worker ID are required."}), 400

        gw = TaskGroupWorker.query.filter_by(
            task_worker_group_id=int(group_id),
            worker_id=int(worker_id),
            left_at=None,
        ).first()

        if not gw:
            return jsonify({"success": False, "message": "Worker is not currently active in this group."}), 404

        now = _ist_now()
        gw.left_at = now
        grp = gw.group
        worker_name = gw.worker.name if gw.worker else f"Worker #{worker_id}"
        worked_mins = max(int((now - gw.joined_at).total_seconds()), 0) // 60 if gw.joined_at else 0

        # Audit Log
        log = DailyTaskActivityLog(
            task_id=grp.daily_task_id,
            worker_id=int(worker_id),
            actor_name=worker_name,
            event_type="MEMBER_LEFT",
            remarks=f"{worker_name} left group '{grp.group_name}': {remarks}. Active session: {worked_mins} mins.",
        )
        db.session.add(log)

        # If leader left, pause group
        if gw.is_leader or (grp.leader_worker_id == int(worker_id)):
            if grp.status == "IN_PROGRESS":
                if grp.started_at:
                    elapsed = int((now - grp.started_at).total_seconds())
                    grp.duration_seconds = (grp.duration_seconds or 0) + max(elapsed, 0)
                grp.started_at = None
                grp.status = "PAUSED"
                grp.remarks = f"{grp.remarks or ''} [Leader {worker_name} left at {now.strftime('%I:%M %p')}: {remarks}]".strip()

        # If all members left
        remaining = TaskGroupWorker.query.filter(
            TaskGroupWorker.task_worker_group_id == int(group_id),
            TaskGroupWorker.left_at.is_(None),
            TaskGroupWorker.id != gw.id,
        ).count()

        if remaining == 0 and grp.status == "IN_PROGRESS":
            if grp.started_at:
                elapsed = int((now - grp.started_at).total_seconds())
                grp.duration_seconds = (grp.duration_seconds or 0) + max(elapsed, 0)
            grp.started_at = None
            grp.status = "PAUSED"
            grp.remarks = f"{grp.remarks or ''} [Auto-paused: All members left]".strip()

        db.session.commit()
        return jsonify({
            "success": True,
            "message": f"{worker_name} marked as left group. Worked session: {worked_mins} mins.",
            "data": grp.to_dict(),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/leader/complete-task", methods=["POST"])
def leader_complete_task():
    """
    Group leader clicks 'COMPLETE TASK':
    1. Validates caller is the group leader.
    2. Validates group is IN_PROGRESS or PAUSED.
    3. Records actual completed quantity per SKU.
    4. Validates completed qty >= 0 and <= planned qty (unless overproduction allowed).
    5. Records server completion timestamp (IST).
    6. Calculates exact duration.
    7. Changes group status to COMPLETED.
    8. Changes task status to PENDING_APPROVAL.
    9. Logs activity audit trail.
    """
    try:
        data = request.json or {}
        group_id = data.get("task_worker_group_id") or data.get("group_id")
        leader_id = data.get("leader_worker_id")
        sku_completions = data.get("sku_completions", [])
        remarks = (data.get("remarks") or "").strip()
        allow_overproduction = data.get("allow_overproduction", False)

        if not group_id:
            return jsonify({"success": False, "message": "Group ID is required."}), 400

        group = TaskWorkerGroup.query.get(group_id)
        if not group:
            return jsonify({"success": False, "message": "Worker group not found."}), 404

        if leader_id and int(leader_id) != group.leader_worker_id:
            return jsonify({
                "success": False,
                "message": "Only the designated group leader can submit task completion.",
            }), 403

        if group.status not in ["IN_PROGRESS", "PAUSED"]:
            return jsonify({
                "success": False,
                "message": f"Task cannot be completed because its current status is '{group.status}'.",
            }), 400

        now = _ist_now()
        group.completed_at = now
        duration_secs = group.duration_seconds or 0
        if group.started_at:
            duration_secs += int((now - group.started_at).total_seconds())
        group.duration_seconds = max(duration_secs, 0)

        # Update Group SKUs and validate quantities
        completion_map = {
            c.get("task_group_sku_id") or c.get("sku_id"): c
            for c in sku_completions
        }

        for gs in group.group_skus:
            # Check by task_group_sku id or parent sku_id
            c_info = completion_map.get(gs.id) or completion_map.get(gs.daily_task_sku.sku_id)
            if c_info:
                comp_qty = int(c_info.get("completed_qty") or 0)
                if comp_qty < 0:
                    return jsonify({"success": False, "message": "Completed quantity cannot be negative."}), 400
                if not allow_overproduction and comp_qty > gs.planned_qty:
                    parent_sku_name = gs.daily_task_sku.sku.sku if gs.daily_task_sku.sku else "SKU"
                    return jsonify({
                        "success": False,
                        "message": (
                            f"Completed quantity ({comp_qty}) for {parent_sku_name} cannot exceed "
                            f"the allocated quantity ({gs.planned_qty})."
                        ),
                    }), 400

                gs.completed_qty = comp_qty
                gs.completed_at = now
                if c_info.get("remarks"):
                    gs.remarks = c_info.get("remarks")

        # Sum completed quantities onto DailyTaskSku
        parent_task = group.daily_task
        for dts in parent_task.skus:
            total_sku_completed = (
                db.session.query(func.sum(TaskGroupSku.completed_qty))
                .filter(TaskGroupSku.daily_task_sku_id == dts.id)
                .scalar()
                or 0
            )
            dts.completed_qty = total_sku_completed
            dts.completed_at = now
            dts.status = "COMPLETED"

        group.status = "COMPLETED"
        if remarks:
            group.remarks = remarks

        # If all groups in task are completed, set task status to PENDING_APPROVAL
        all_groups = parent_task.groups
        all_completed = all(g.status in ["COMPLETED", "APPROVED"] for g in all_groups)
        if all_completed:
            parent_task.status = TaskStatus.PENDING_APPROVAL.value

        # Audit Trail
        leader_name = group.leader.name if group.leader else f"Worker #{group.leader_worker_id}"
        duration_mins = (group.duration_seconds or 0) // 60
        log = DailyTaskActivityLog(
            task_id=parent_task.id,
            worker_id=group.leader_worker_id,
            actor_name=leader_name,
            event_type="TASK_COMPLETED",
            old_status="IN_PROGRESS",
            new_status=parent_task.status,
            remarks=f"Group '{group.group_name}' completed work in {duration_mins} mins. {remarks}".strip(),
        )
        db.session.add(log)

        db.session.commit()
        return jsonify({
            "success": True,
            "message": "Task completion submitted successfully. Awaiting administrator approval.",
            "data": group.to_dict(),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


# ==============================================================================
# 6. ADMINISTRATOR APPROVAL & REJECTION WORKFLOW
# ==============================================================================

@task_management_api.route("/pending-approvals", methods=["GET"])
def get_pending_approvals():
    """
    Get all tasks and worker groups awaiting administrator approval.
    Displays: Task No, Task Name, Ticket, Work Type, Group Name, Leader,
    Worker Count, Start Time, End Time, Duration, Planned vs Completed Qty, Remarks.
    """
    try:
        tasks = (
            DailyTask.query.filter(
                DailyTask.status.in_(["PENDING_APPROVAL", "COMPLETED"])
            )
            .order_by(DailyTask.id.desc())
            .all()
        )

        approval_cards = []
        for t in tasks:
            for g in t.groups:
                duration_formatted = None
                if g.duration_seconds is not None:
                    h = g.duration_seconds // 3600
                    m = (g.duration_seconds % 3600) // 60
                    s = g.duration_seconds % 60
                    duration_formatted = f"{h:02d}h {m:02d}m {s:02d}s" if h > 0 else f"{m:02d}m {s:02d}s"

                skus_summary = [gs.to_dict() for gs in g.group_skus]
                planned_total = sum(s.get("planned_qty", 0) for s in skus_summary)
                completed_total = sum(s.get("completed_qty", 0) for s in skus_summary)

                approval_cards.append({
                    "task_id": t.id,
                    "task_no": t.task_no,
                    "task_name": t.task_name,
                    "ticket_id": t.ticket_id,
                    "ticket_name": t.ticket.project_name if t.ticket else f"Ticket #{t.ticket_id}",
                    "work_type": t.work_type.name if t.work_type else None,
                    "work_type_code": t.work_type.code if t.work_type else None,
                    "group_id": g.id,
                    "group_name": g.group_name,
                    "group_status": g.status,
                    "leader_name": g.leader.name if g.leader else None,
                    "leader_mobile": g.leader.mobile_number if g.leader else None,
                    "worker_count": len(g.workers),
                    "started_at": g.started_at.strftime("%d-%b-%Y %I:%M %p") if g.started_at else None,
                    "completed_at": g.completed_at.strftime("%d-%b-%Y %I:%M %p") if g.completed_at else None,
                    "duration_seconds": g.duration_seconds,
                    "duration_formatted": duration_formatted,
                    "planned_qty": planned_total,
                    "completed_qty": completed_total,
                    "variance_qty": completed_total - planned_total,
                    "remarks": g.remarks,
                    "skus": skus_summary,
                })

        return jsonify({"success": True, "count": len(approval_cards), "data": approval_cards}), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/daily-tasks/<int:task_id>/approve", methods=["PUT"])
def approve_daily_task(task_id):
    """
    Administrator approves completed task:
    1. Sets task status = APPROVED.
    2. Sets approved_by = user_id, approved_at = IST now.
    3. Sets worker groups status = APPROVED.
    4. Logs activity in audit trail.
    """
    user_id, user_role = _extract_user_id_optional()
    try:
        task = DailyTask.query.get(task_id)
        if not task:
            return jsonify({"success": False, "message": "Daily task not found."}), 404

        if task.status not in ["PENDING_APPROVAL", "COMPLETED", "IN_PROGRESS"]:
            return jsonify({
                "success": False,
                "message": f"Cannot approve task with status '{task.status}'.",
            }), 400

        data = request.json or {}
        remarks = data.get("remarks")

        now = _ist_now()
        task.status = TaskStatus.APPROVED.value
        task.approved_by = user_id
        task.approved_at = now

        for g in task.groups:
            if g.status in ["COMPLETED", "IN_PROGRESS"]:
                g.status = "APPROVED"

        # Log approval
        actor_name = _get_actor_name(user_id)
        log = DailyTaskActivityLog(
            task_id=task.id,
            user_id=user_id,
            actor_name=actor_name,
            event_type="TASK_APPROVED",
            old_status=task.status,
            new_status=TaskStatus.APPROVED.value,
            remarks=remarks or "Task approved by administrator.",
        )
        db.session.add(log)

        db.session.commit()
        return jsonify({
            "success": True,
            "message": f"Task {task.task_no} approved successfully.",
            "data": task.to_dict(include_logs=True),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/daily-tasks/<int:task_id>/reject", methods=["PUT"])
def reject_daily_task(task_id):
    """
    Administrator rejects completed task:
    1. Requires mandatory rejection remarks.
    2. Sets task status = REJECTED.
    3. Sets worker groups status = REJECTED.
    4. Logs activity in audit trail.
    """
    user_id, user_role = _extract_user_id_optional()
    try:
        task = DailyTask.query.get(task_id)
        if not task:
            return jsonify({"success": False, "message": "Daily task not found."}), 404

        data = request.json or {}
        rejection_remarks = (data.get("rejection_remarks") or data.get("remarks") or "").strip()

        if not rejection_remarks:
            return jsonify({
                "success": False,
                "message": "Rejection remarks are mandatory when rejecting a task.",
            }), 400

        task.status = TaskStatus.REJECTED.value
        task.rejection_remarks = rejection_remarks

        for g in task.groups:
            g.status = "REJECTED"

        actor_name = _get_actor_name(user_id)
        log = DailyTaskActivityLog(
            task_id=task.id,
            user_id=user_id,
            actor_name=actor_name,
            event_type="TASK_REJECTED",
            old_status=task.status,
            new_status=TaskStatus.REJECTED.value,
            remarks=f"Rejected: {rejection_remarks}",
        )
        db.session.add(log)

        db.session.commit()
        return jsonify({
            "success": True,
            "message": f"Task {task.task_no} rejected.",
            "data": task.to_dict(include_logs=True),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/daily-tasks/<int:task_id>/reopen", methods=["PUT"])
def reopen_daily_task(task_id):
    """
    Administrator reopens a rejected or cancelled task so workers can correct/continue it.
    """
    user_id, user_role = _extract_user_id_optional()
    """
    Administrator reopens a rejected or cancelled task so workers can correct/continue it.
    """
    try:
        task = DailyTask.query.get(task_id)
        if not task:
            return jsonify({"success": False, "message": "Daily task not found."}), 404

        data = request.json or {}
        remarks = data.get("remarks")

        old_status = task.status
        task.status = TaskStatus.IN_PROGRESS.value

        for g in task.groups:
            g.status = "IN_PROGRESS"

        actor_name = _get_actor_name(user_id)
        log = DailyTaskActivityLog(
            task_id=task.id,
            user_id=user_id,
            actor_name=actor_name,
            event_type="TASK_REOPENED",
            old_status=old_status,
            new_status=TaskStatus.IN_PROGRESS.value,
            remarks=remarks or "Task reopened by administrator for rework.",
        )
        db.session.add(log)

        db.session.commit()
        return jsonify({
            "success": True,
            "message": f"Task {task.task_no} reopened successfully.",
            "data": task.to_dict(include_logs=True),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({"success": False, "message": str(e)}), 500


# ==============================================================================
# 7. DASHBOARD SUMMARY & LEAD-TIME TRACKING
# ==============================================================================

@task_management_api.route("/dashboard-summary", methods=["GET"])
def get_dashboard_summary():
    """
    Dashboard KPIs for:
    - Today's Workers (Total, Present, Absent, Currently Working)
    - Today's Tasks (Counts by status)
    - Production (Planned qty, Completed qty, Completion %)
    - Lead Time (Averages by work type)
    """
    try:
        date_str = request.args.get("date")
        if date_str:
            target_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
        else:
            target_date = _ist_today()

        # Workers
        total_workers = Worker.query.count()
        present_attendances = WorkerAttendance.query.filter(
            WorkerAttendance.date == target_date,
            WorkerAttendance.clock_in.isnot(None),
            WorkerAttendance.clock_out.is_(None),
        ).count()
        absent_workers = max(total_workers - present_attendances, 0)

        # Workers currently working in an IN_PROGRESS group
        currently_working = 0
        try:
            currently_working = (
                db.session.query(func.count(func.distinct(TaskGroupWorker.worker_id)))
                .join(TaskWorkerGroup, TaskGroupWorker.task_worker_group_id == TaskWorkerGroup.id)
                .join(DailyTask, TaskWorkerGroup.daily_task_id == DailyTask.id)
                .filter(
                    TaskWorkerGroup.status == "IN_PROGRESS",
                    TaskGroupWorker.left_at.is_(None),
                )
                .scalar()
                or 0
            )
        except Exception:
            db.session.rollback()

        # Tasks today by status (including active rolled-over tasks from previous days)
        tasks_today = []
        try:
            tasks_today = DailyTask.query.filter(
                or_(
                    DailyTask.date == target_date,
                    and_(
                        DailyTask.date < target_date,
                        DailyTask.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
                    ),
                )
            ).all()
        except Exception:
            db.session.rollback()

        status_counts = {
            "DRAFT": 0,
            "ASSIGNED": 0,
            "IN_PROGRESS": 0,
            "COMPLETED": 0,
            "PENDING_APPROVAL": 0,
            "APPROVED": 0,
            "REJECTED": 0,
            "CANCELLED": 0,
        }
        total_planned = 0
        total_completed = 0
        rolled_over_count = 0

        for t in tasks_today:
            status_counts[t.status] = status_counts.get(t.status, 0) + 1
            if t.date and t.date < target_date:
                rolled_over_count += 1
            for s in t.skus:
                total_planned += s.planned_qty or 0
                total_completed += s.completed_qty or 0

        completion_pct = round((total_completed / total_planned * 100), 1) if total_planned > 0 else 0

        # Lead time by work type today
        lead_time_stats = []
        try:
            lead_time_stats = (
                db.session.query(
                    WorkerWorkType.name,
                    func.count(TaskWorkerGroup.id),
                    func.avg(TaskWorkerGroup.duration_seconds),
                )
                .join(DailyTask, DailyTask.work_type_id == WorkerWorkType.id)
                .join(TaskWorkerGroup, TaskWorkerGroup.daily_task_id == DailyTask.id)
                .filter(
                    DailyTask.date == target_date,
                    TaskWorkerGroup.duration_seconds.isnot(None),
                )
                .group_by(WorkerWorkType.name)
                .all()
            )
        except Exception:
            db.session.rollback()

        work_type_lead_times = []
        for name, count, avg_secs in lead_time_stats:
            avg_m = int(avg_secs // 60) if avg_secs else 0
            work_type_lead_times.append({
                "work_type": name,
                "completed_groups_count": count,
                "avg_duration_minutes": avg_m,
            })

        return jsonify({
            "success": True,
            "date": target_date.isoformat(),
            "workers": {
                "total": total_workers,
                "present": present_attendances,
                "absent": absent_workers,
                "currently_working": currently_working,
            },
            "tasks": status_counts,
            "rolled_over_tasks_count": rolled_over_count,
            "production": {
                "total_planned_qty": total_planned,
                "total_completed_qty": total_completed,
                "completion_percentage": completion_pct,
            },
            "lead_time_highlights": work_type_lead_times,
        }), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


@task_management_api.route("/lead-time-report", methods=["GET"])
def get_lead_time_report():
    """
    Lead-Time Reporting:
    Tracks SKU, Work Type, Group, Planned qty, Completed qty, Started at, Completed at,
    and calculates Lead Time (duration) and production velocity (units/hour).
    """
    try:
        from_date = request.args.get("from_date")
        to_date = request.args.get("to_date")
        work_type_id = request.args.get("work_type_id")
        sku_id = request.args.get("sku_id")

        query = (
            db.session.query(
                TaskGroupSku,
                TaskWorkerGroup,
                DailyTask,
                WorkerWorkType,
                DailyTaskSku,
                Product,
            )
            .join(TaskWorkerGroup, TaskGroupSku.task_worker_group_id == TaskWorkerGroup.id)
            .join(DailyTask, TaskWorkerGroup.daily_task_id == DailyTask.id)
            .join(WorkerWorkType, DailyTask.work_type_id == WorkerWorkType.id)
            .join(DailyTaskSku, TaskGroupSku.daily_task_sku_id == DailyTaskSku.id)
            .join(Product, DailyTaskSku.sku_id == Product.id)
            .filter(TaskGroupSku.completed_at.isnot(None), TaskGroupSku.started_at.isnot(None))
        )

        if from_date:
            f_date = datetime.datetime.strptime(from_date, "%Y-%m-%d").date()
            query = query.filter(DailyTask.date >= f_date)
        if to_date:
            t_date = datetime.datetime.strptime(to_date, "%Y-%m-%d").date()
            query = query.filter(DailyTask.date <= t_date)
        if work_type_id:
            query = query.filter(DailyTask.work_type_id == int(work_type_id))
        if sku_id:
            query = query.filter(DailyTaskSku.sku_id == int(sku_id))

        records = query.order_by(DailyTask.date.desc(), TaskGroupSku.completed_at.desc()).limit(200).all()

        report_data = []
        for tgs, grp, tsk, wt, dts, prod in records:
            lead_time_seconds = int((tgs.completed_at - tgs.started_at).total_seconds()) if (tgs.started_at and tgs.completed_at) else 0
            lead_time_mins = round(lead_time_seconds / 60, 1)

            # Units per hour rate
            units_per_hour = 0
            if lead_time_seconds > 0 and tgs.completed_qty > 0:
                units_per_hour = round((tgs.completed_qty / lead_time_seconds) * 3600, 1)

            h = lead_time_seconds // 3600
            m = (lead_time_seconds % 3600) // 60
            s = lead_time_seconds % 60
            formatted = f"{h:02d}h {m:02d}m" if h > 0 else f"{m:02d}m {s:02d}s"

            report_data.append({
                "task_no": tsk.task_no,
                "task_name": tsk.task_name,
                "date": tsk.date.isoformat(),
                "ticket_id": tsk.ticket_id,
                "work_type": wt.name,
                "group_name": grp.group_name,
                "leader_name": grp.leader.name if grp.leader else None,
                "worker_count": len(grp.workers),
                "sku_id": prod.id,
                "sku_code": prod.sku,
                "sku_name": prod.name,
                "sku_image": prod.image_url,
                "planned_qty": tgs.planned_qty,
                "completed_qty": tgs.completed_qty,
                "started_at": tgs.started_at.strftime("%d-%b %I:%M %p"),
                "completed_at": tgs.completed_at.strftime("%d-%b %I:%M %p"),
                "lead_time_seconds": lead_time_seconds,
                "lead_time_minutes": lead_time_mins,
                "lead_time_formatted": formatted,
                "units_per_hour": units_per_hour,
            })

        return jsonify({"success": True, "count": len(report_data), "data": report_data}), 200
    except Exception as e:
        return jsonify({"success": False, "message": str(e)}), 500


# ==============================================================================
# 8. LEGACY ENDPOINTS (Preserved for compatibility)
# ==============================================================================

@task_management_api.route("/pending-skus", methods=["GET"])
@check_jwt
def get_pending_skus(user_id, user_role):
    """Get all SKUs from active Assembly/Packaging tickets (legacy)"""
    try:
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
            for tg in getattr(t, "task_groups", []):
                if not tg.is_subtask:
                    for a in tg.assignments:
                        if a.status == 'COMPLETED':
                            completed += a.completed_qty
            assigned = t.qty or 0
            pending = assigned - completed
            result.append({
                "ticket_id": t.project_id,
                "sku_code": t.sku.sku if t.sku else None,
                "sku_name": t.sku.name if t.sku else f"Ticket #{t.project_id}",
                "assigned_qty": assigned,
                "completed_qty": completed,
                "pending_qty": max(pending, 0)
            })
        return jsonify({"data": result}), 200
    except Exception as e:
        return jsonify({"message": str(e)}), 500


@task_management_api.route("/", methods=["GET", "POST"])
@check_jwt
def handle_tasks_legacy(user_id, user_role):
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
            main_group = TaskGroup.query.filter_by(ticket_id=ticket_id, is_subtask=False).first()
            if not main_group:
                main_group = TaskGroup(ticket_id=ticket_id, name="Main Task", is_subtask=False)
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
        assignment.status = "PENDING" if qty == 0 else "IN_PROGRESS"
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
    try:
        assignment = TaskAssignment.query.get(task_id)
        if not assignment:
            return jsonify({"message": "Task assignment not found"}), 404
            
        assignment.status = "COMPLETED"
        if not assignment.task_group.is_subtask:
            ts = TicketSku.query.filter_by(ticket_id=assignment.task_group.ticket_id).first()
            if ts:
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
