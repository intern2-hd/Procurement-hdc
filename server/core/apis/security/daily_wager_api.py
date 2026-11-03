from flask import Blueprint, request, send_file
import io
import calendar
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core import db
from core.libs import helpers
from core.models.security.daily_wager import Worker, WorkerAttendance
from sqlalchemy import func
from sqlalchemy.orm import joinedload
from datetime import datetime, date as date_type, timedelta

daily_wager_resources = Blueprint("daily_wager_resources", __name__)

@daily_wager_resources.route("/daily-workers", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])  # Assuming security/admin roles
def get_daily_workers(user_id, user_role):
    try:
        workers = Worker.query.filter_by(is_daily=True).order_by(Worker.name.asc()).all()
        result = []
        for w in workers:
            result.append({
                "id": w.id,
                "name": w.name,
                "mobile_number": w.mobile_number,
                "is_daily": w.is_daily,
                "worker_type": w.worker_type or "HDC"
            })
        return APIResponse.respond({"workers": result}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/today", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def get_today_entries(user_id, user_role):
    try:
        # joinedload avoids N+1: fetches worker in same query
        attendances = (
            WorkerAttendance.query
            .options(joinedload(WorkerAttendance.worker))
            .filter(WorkerAttendance.clock_out == None)
            .all()
        )
        
        result = []
        for a in attendances:
            w = a.worker
            result.append({
                "id": a.id,
                "worker_id": w.id,
                "worker_name": w.name,
                "mobile_number": w.mobile_number,
                "is_daily": w.is_daily,
                "worker_type": w.worker_type or "HDC",
                "date": a.date.isoformat() if a.date else (a.clock_in.date().isoformat() if a.clock_in else None),
                "clock_in": a.clock_in.isoformat() if a.clock_in else None,
                "clock_out": a.clock_out.isoformat() if a.clock_out else None,
            })
        return APIResponse.respond({"entries": result}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/add-worker", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def add_worker(user_id, user_role):
    try:
        data = request.get_json()
        name = data.get("name")
        mobile = data.get("mobile_number")
        add_to_daily = data.get("add_to_daily", False)
        worker_type = (data.get("worker_type") or "HDC").strip()

        if not name or not mobile:
            return APIResponse.respond({"message": "Name and mobile number are required"}, 400)

        worker = Worker.query.filter_by(mobile_number=mobile).first()
        if worker:
            worker.name = name
            worker.worker_type = worker_type
            if add_to_daily:
                worker.is_daily = True
        else:
            worker = Worker(name=name, mobile_number=mobile, is_daily=add_to_daily, worker_type=worker_type)
            db.session.add(worker)
            
        db.session.commit()
        return APIResponse.respond({
            "message": "Worker saved successfully",
            "worker": {
                "id": worker.id,
                "name": worker.name,
                "mobile_number": worker.mobile_number,
                "is_daily": worker.is_daily,
                "worker_type": worker.worker_type
            }
        }, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/clock-in", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def clock_in(user_id, user_role):
    try:
        data = request.get_json()
        worker_id = data.get("worker_id")
        
        # If worker_id is missing but we have name/mobile, handle it
        if not worker_id:
            name = data.get("name")
            mobile = data.get("mobile_number")
            worker_type = (data.get("worker_type") or "HDC").strip()
            if not name or not mobile:
                return APIResponse.respond({"message": "worker_id or name/mobile is required"}, 400)
                
            worker = Worker.query.filter_by(mobile_number=mobile).first()
            if not worker:
                worker = Worker(name=name, mobile_number=mobile, is_daily=False, worker_type=worker_type)
                db.session.add(worker)
                db.session.flush() # get ID
            else:
                worker.name = name
                if "worker_type" in data:
                    worker.worker_type = worker_type
            worker_id = worker.id

        # Check if already clocked in today without clock out
        active_attendance = WorkerAttendance.query.filter_by(worker_id=worker_id, clock_out=None).first()
        if active_attendance:
            return APIResponse.respond({"message": "Worker is already clocked in"}, 400)
            
        now_dt = helpers.get_ist_now_datetime()
        attendance = WorkerAttendance(
            worker_id=worker_id,
            date=now_dt.date(),
            clock_in=now_dt
        )
        db.session.add(attendance)
        db.session.commit()
        
        return APIResponse.respond({"message": "Clocked in successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

def _handle_worker_clock_out_tasks(worker_id, clock_out_time):
    """
    Auto-close worker task session and auto-pause group if leader clocks out.
    """
    try:
        from core.models.Project.DailyWorkerTask import (
            TaskGroupWorker,
            TaskWorkerGroup,
            DailyTaskActivityLog,
        )

        active_assignments = (
            TaskGroupWorker.query
            .join(TaskWorkerGroup, TaskGroupWorker.task_worker_group_id == TaskWorkerGroup.id)
            .filter(
                TaskGroupWorker.worker_id == worker_id,
                TaskGroupWorker.left_at.is_(None),
                TaskWorkerGroup.status.in_(["ASSIGNED", "IN_PROGRESS", "PAUSED"]),
            )
            .all()
        )

        for gw in active_assignments:
            grp = gw.group
            gw.left_at = clock_out_time
            worker_name = gw.worker.name if gw.worker else f"Worker #{worker_id}"
            is_leader = gw.is_leader or (grp.leader_worker_id == worker_id)

            if is_leader:
                if grp.status == "IN_PROGRESS":
                    if grp.started_at:
                        elapsed = int((clock_out_time - grp.started_at).total_seconds())
                        grp.duration_seconds = (grp.duration_seconds or 0) + max(elapsed, 0)
                    grp.started_at = None
                    grp.status = "PAUSED"
                    grp.remarks = f"{grp.remarks or ''} [Auto-paused: Leader {worker_name} clocked out at {clock_out_time.strftime('%I:%M %p')}]".strip()

                    log = DailyTaskActivityLog(
                        task_id=grp.daily_task_id,
                        worker_id=worker_id,
                        actor_name=worker_name,
                        event_type="TASK_PAUSED",
                        old_status="IN_PROGRESS",
                        new_status="PAUSED",
                        remarks=f"Auto-paused: Leader {worker_name} clocked out at {clock_out_time.strftime('%I:%M %p')}.",
                    )
                    db.session.add(log)
            else:
                worked_mins = 0
                if gw.joined_at:
                    worked_mins = max(int((clock_out_time - gw.joined_at).total_seconds()), 0) // 60

                log = DailyTaskActivityLog(
                    task_id=grp.daily_task_id,
                    worker_id=worker_id,
                    actor_name=worker_name,
                    event_type="MEMBER_LEFT",
                    remarks=f"Member {worker_name} left group '{grp.group_name}' (Clocked out at {clock_out_time.strftime('%I:%M %p')}). Session: {worked_mins} mins.",
                )
                db.session.add(log)

                active_remaining = (
                    TaskGroupWorker.query
                    .filter(
                        TaskGroupWorker.task_worker_group_id == grp.id,
                        TaskGroupWorker.left_at.is_(None),
                        TaskGroupWorker.id != gw.id,
                    )
                    .count()
                )
                if active_remaining == 0 and grp.status == "IN_PROGRESS":
                    if grp.started_at:
                        elapsed = int((clock_out_time - grp.started_at).total_seconds())
                        grp.duration_seconds = (grp.duration_seconds or 0) + max(elapsed, 0)
                    grp.started_at = None
                    grp.status = "PAUSED"
                    grp.remarks = f"{grp.remarks or ''} [Auto-paused: All members clocked out]".strip()
    except Exception as exc:
        print(f"[DailyWager] Error handling clock-out task sessions: {exc}")


@daily_wager_resources.route("/clock-out/<int:attendance_id>", methods=["POST", "PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def clock_out(user_id, user_role, attendance_id):
    try:
        attendance = WorkerAttendance.query.get(attendance_id)
        if not attendance:
            return APIResponse.respond({"message": "Attendance record not found"}, 404)
            
        now = helpers.get_ist_now_datetime()
        attendance.clock_out = now
        _handle_worker_clock_out_tasks(attendance.worker_id, now)
        db.session.commit()
        
        return APIResponse.respond({"message": "Clocked out successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/history", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def get_history(user_id, user_role):
    try:
        search = request.args.get('search', '').strip()
        month = request.args.get('month')
        year = request.args.get('year')
        page = int(request.args.get('page', 1))
        limit_str = request.args.get('limit', '10')
        limit = int(limit_str) if limit_str.lower() != 'all' else 999999
        offset = (page - 1) * limit

        query = (
            WorkerAttendance.query
            .join(Worker)
            .options(joinedload(WorkerAttendance.worker))
            .filter(WorkerAttendance.clock_out != None)
        )
        
        date_col = func.coalesce(WorkerAttendance.date, func.cast(WorkerAttendance.clock_in, db.Date))

        if month and month.isdigit():
            query = query.filter(func.extract('month', date_col) == int(month))
        if year and year.isdigit():
            query = query.filter(func.extract('year', date_col) == int(year))

        if search:
            query = query.filter(
                db.or_(
                    Worker.name.ilike(f"%{search}%"),
                    Worker.mobile_number.ilike(f"%{search}%"),
                    db.func.cast(WorkerAttendance.date, db.String).ilike(f"%{search}%")
                )
            )

        query = query.order_by(WorkerAttendance.id.desc())
        
        total = query.count()
        attendances = query.offset(offset).limit(limit).all()

        result = []
        for a in attendances:
            is_night = False
            if a.clock_in and a.clock_out:
                diff_sec = (a.clock_out - a.clock_in).total_seconds()
                if diff_sec < 0 or (a.clock_out.date() > a.clock_in.date()) or (a.clock_in.hour >= 18 and a.clock_out.hour <= 10):
                    is_night = True

            result.append({
                "id": a.id,
                "worker_id": a.worker.id,
                "worker_name": a.worker.name,
                "mobile_number": a.worker.mobile_number,
                "is_daily": a.worker.is_daily,
                "date": a.date.isoformat() if a.date else (a.clock_in.date().isoformat() if a.clock_in else None),
                "clock_in": a.clock_in.isoformat() if a.clock_in else None,
                "clock_out": a.clock_out.isoformat() if a.clock_out else None,
                "is_night_shift": is_night,
            })
        
        return APIResponse.respond({
            "entries": result,
            "total": total,
            "page": page,
            "limit": limit
        }, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/worker/<int:worker_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def edit_worker(user_id, user_role, worker_id):
    try:
        worker = Worker.query.get(worker_id)
        if not worker:
            return APIResponse.respond({"message": "Worker not found"}, 404)
        
        data = request.get_json()
        if "name" in data:
            worker.name = data["name"]
        if "mobile_number" in data:
            worker.mobile_number = data["mobile_number"]
        if "worker_type" in data:
            worker.worker_type = (data["worker_type"] or "HDC").strip()
            
        db.session.commit()
        return APIResponse.respond({
            "message": "Worker updated successfully",
            "worker": {
                "id": worker.id,
                "name": worker.name,
                "mobile_number": worker.mobile_number,
                "is_daily": worker.is_daily,
                "worker_type": worker.worker_type
            }
        }, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/worker/<int:worker_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def delete_worker(user_id, user_role, worker_id):
    try:
        worker = Worker.query.get(worker_id)
        if not worker:
            return APIResponse.respond({"message": "Worker not found"}, 404)
        
        worker.is_daily = False
        db.session.commit()
        return APIResponse.respond({"message": "Worker removed from daily list successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/history/<int:attendance_id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def edit_history(user_id, user_role, attendance_id):
    try:
        attendance = WorkerAttendance.query.get(attendance_id)
        if not attendance:
            return APIResponse.respond({"message": "Attendance record not found"}, 404)
            
        data = request.get_json()
        
        # Update worker name/phone if provided
        if "worker_name" in data and data["worker_name"]:
            attendance.worker.name = data["worker_name"]
        if "mobile_number" in data and data["mobile_number"]:
            attendance.worker.mobile_number = data["mobile_number"]
        
        # Update date
        if "date" in data and data["date"]:
            attendance.date = datetime.strptime(data["date"], "%Y-%m-%d").date()
        
        # For clock_in: accept time-only string like "HH:MM" and merge with existing date
        if "clock_in_time" in data and data["clock_in_time"]:
            base_date = attendance.date or (attendance.clock_in.date() if attendance.clock_in else datetime.today().date())
            h, m = map(int, data["clock_in_time"].split(":"))
            attendance.clock_in = datetime.combine(base_date, datetime.min.time().replace(hour=h, minute=m))
        
        # For clock_out: accept time-only string like "HH:MM" and merge with existing date
        if "clock_out_time" in data and data["clock_out_time"]:
            base_date = attendance.date or (attendance.clock_in.date() if attendance.clock_in else datetime.today().date())
            h, m = map(int, data["clock_out_time"].split(":"))
            attendance.clock_out = datetime.combine(base_date, datetime.min.time().replace(hour=h, minute=m))
            is_night = data.get("is_night_shift", False)
            if attendance.clock_in and (attendance.clock_out < attendance.clock_in or is_night):
                attendance.clock_out += timedelta(days=1)
            _handle_worker_clock_out_tasks(attendance.worker_id, attendance.clock_out)
            
        db.session.commit()
        return APIResponse.respond({"message": "Attendance record updated successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/history/<int:attendance_id>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def delete_history(user_id, user_role, attendance_id):
    try:
        attendance = WorkerAttendance.query.get(attendance_id)
        if not attendance:
            return APIResponse.respond({"message": "Attendance record not found"}, 404)
            
        db.session.delete(attendance)
        db.session.commit()
        return APIResponse.respond({"message": "Attendance record deleted successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/all-workers", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def get_all_workers(user_id, user_role):
    try:
        workers = Worker.query.order_by(Worker.name.asc()).all()
        result = [
            {
                "id": w.id,
                "name": w.name,
                "mobile_number": w.mobile_number,
                "is_daily": w.is_daily,
                "worker_type": w.worker_type or "HDC"
            }
            for w in workers
        ]
        return APIResponse.respond({"workers": result}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/batch-attendance", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def batch_attendance(user_id, user_role):
    """
    Backfill or batch-save attendance records for a worker across one or multiple dates.
    Upserts existing attendance records for the worker on each given date.
    """
    try:
        data = request.get_json() or {}
        worker_id = data.get("worker_id")
        name = (data.get("name") or "").strip()
        mobile = (data.get("mobile_number") or "").strip()
        entries = data.get("entries") or []

        if not entries:
            return APIResponse.respond({"message": "At least one attendance entry is required"}, 400)

        # Resolve or create worker
        worker = None
        if worker_id:
            worker = Worker.query.get(worker_id)
        if not worker and mobile:
            worker = Worker.query.filter_by(mobile_number=mobile).first()
        if not worker and name:
            worker = Worker(name=name, mobile_number=mobile or None, is_daily=True)
            db.session.add(worker)
            db.session.flush()
        elif worker and name and not worker.name:
            worker.name = name

        if not worker:
            return APIResponse.respond({"message": "Valid worker profile is required"}, 400)

        saved_count = 0
        for item in entries:
            date_str = item.get("date")
            clock_in_str = item.get("clock_in_time")
            clock_out_str = item.get("clock_out_time")

            if not date_str:
                continue

            entry_date = datetime.strptime(date_str, "%Y-%m-%d").date()

            clock_in_dt = None
            if clock_in_str:
                h_in, m_in = map(int, clock_in_str.split(":"))
                clock_in_dt = datetime.combine(entry_date, datetime.min.time().replace(hour=h_in, minute=m_in))

            clock_out_dt = None
            is_night = item.get("is_night_shift", False)
            if clock_out_str:
                h_out, m_out = map(int, clock_out_str.split(":"))
                clock_out_dt = datetime.combine(entry_date, datetime.min.time().replace(hour=h_out, minute=m_out))
                if clock_in_dt and (clock_out_dt < clock_in_dt or is_night):
                    clock_out_dt += timedelta(days=1)

            # Check if attendance already exists for this worker on this date
            existing_att = WorkerAttendance.query.filter(
                WorkerAttendance.worker_id == worker.id,
                func.coalesce(WorkerAttendance.date, func.cast(WorkerAttendance.clock_in, db.Date)) == entry_date
            ).first()

            if existing_att:
                existing_att.date = entry_date
                if clock_in_dt:
                    existing_att.clock_in = clock_in_dt
                if clock_out_dt:
                    existing_att.clock_out = clock_out_dt
            else:
                new_att = WorkerAttendance(
                    worker_id=worker.id,
                    date=entry_date,
                    clock_in=clock_in_dt,
                    clock_out=clock_out_dt
                )
                db.session.add(new_att)

            saved_count += 1

        db.session.commit()
        return APIResponse.respond({
            "message": f"Successfully saved {saved_count} attendance record(s) for {worker.name}",
            "saved_count": saved_count,
            "worker_id": worker.id,
            "worker_name": worker.name
        }, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)

@daily_wager_resources.route("/monthly-report", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def get_monthly_report(user_id, user_role):
    """
    Get full attendance records for a specific month and year, pre-grouped/sorted
    worker-by-worker and row-by-row with working hours and summary aggregates.
    """
    try:
        now_dt = helpers.get_ist_now_datetime()
        month = int(request.args.get("month", now_dt.month))
        year = int(request.args.get("year", now_dt.year))
        worker_id = request.args.get("worker_id")

        date_col = func.coalesce(WorkerAttendance.date, func.cast(WorkerAttendance.clock_in, db.Date))

        query = (
            WorkerAttendance.query
            .join(Worker)
            .options(joinedload(WorkerAttendance.worker))
            .filter(
                func.extract("month", date_col) == month,
                func.extract("year", date_col) == year
            )
        )

        if worker_id and worker_id.isdigit():
            query = query.filter(WorkerAttendance.worker_id == int(worker_id))

        # Order by worker name ascending, then date ascending
        query = query.order_by(Worker.name.asc(), date_col.asc(), WorkerAttendance.clock_in.asc())

        attendances = query.all()

        entries = []
        worker_summary = {}

        for a in attendances:
            w = a.worker
            att_date = a.date if a.date else (a.clock_in.date() if a.clock_in else None)
            date_str = att_date.isoformat() if att_date else ""
            day_name = att_date.strftime("%A") if att_date else ""

            hours_worked = 0.0
            is_night = False
            clock_out_formatted = a.clock_out.strftime("%I:%M %p") if a.clock_out else "--"

            if a.clock_in and a.clock_out:
                diff_sec = (a.clock_out - a.clock_in).total_seconds()
                # Cross-midnight healing if saved with same calendar date
                if diff_sec < 0 and diff_sec > -86400:
                    diff_sec += 86400
                    is_night = True
                elif (a.clock_out.date() > a.clock_in.date()) or (a.clock_in.hour >= 18 and a.clock_out.hour <= 10):
                    is_night = True

                hours_worked = round(max(diff_sec, 0) / 3600.0, 2)
                if is_night and a.clock_out:
                    clock_out_formatted += " (+1 Day)"

            entries.append({
                "id": a.id,
                "worker_id": w.id,
                "worker_name": w.name,
                "mobile_number": w.mobile_number,
                "is_daily": w.is_daily,
                "date": date_str,
                "day_of_week": day_name,
                "clock_in": a.clock_in.isoformat() if a.clock_in else None,
                "clock_out": a.clock_out.isoformat() if a.clock_out else None,
                "clock_in_time": a.clock_in.strftime("%I:%M %p") if a.clock_in else "--",
                "clock_out_time": clock_out_formatted,
                "total_hours": hours_worked,
                "is_night_shift": is_night,
                "shift_type": "Night Shift 🌙" if is_night else "Day Shift ☀️",
                "status": "Completed" if a.clock_out else ("Clocked In" if a.clock_in else "Absent")
            })

            # Aggregate per worker
            if w.id not in worker_summary:
                worker_summary[w.id] = {
                    "worker_id": w.id,
                    "worker_name": w.name,
                    "mobile_number": w.mobile_number,
                    "is_daily": w.is_daily,
                    "total_days": 0,
                    "full_days": 0,
                    "half_days": 0,
                    "credited_days": 0.0,
                    "extra_hours": 0.0,
                    "total_hours": 0.0,
                }
            worker_summary[w.id]["total_days"] += 1
            worker_summary[w.id]["total_hours"] = round(worker_summary[w.id]["total_hours"] + hours_worked, 2)
            if hours_worked > 0:
                if hours_worked < 4.5:
                    worker_summary[w.id]["half_days"] += 1
                    worker_summary[w.id]["credited_days"] = round(worker_summary[w.id]["credited_days"] + 0.5, 1)
                else:
                    worker_summary[w.id]["full_days"] += 1
                    worker_summary[w.id]["credited_days"] = round(worker_summary[w.id]["credited_days"] + 1.0, 1)
                if hours_worked > 8.0:
                    worker_summary[w.id]["extra_hours"] = round(worker_summary[w.id]["extra_hours"] + (hours_worked - 8.0), 2)

        summary_list = list(worker_summary.values())
        for s in summary_list:
            s["avg_hours_per_day"] = round(s["total_hours"] / s["total_days"], 2) if s["total_days"] > 0 else 0.0

        return APIResponse.respond({
            "month": month,
            "year": year,
            "total_entries": len(entries),
            "entries": entries,
            "summary": summary_list
        }, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@daily_wager_resources.route("/export-monthly-summary-excel", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 12])
def export_monthly_summary_excel(user_id, user_role):
    """
    Generate and download the formatted Monthly Worker Summary Excel spreadsheet with:
    - Sr No
    - Worker Name (Yellow Highlighted #FFFF00)
    - Total Days Present (full days + half days * 0.5)
    - Half Days (<4:30 Hrs) (highlighted #FFF2CC when > 0)
    - Extra Hours (>8 Hrs) (highlighted #E2EFDA)
    """
    try:
        now_dt = helpers.get_ist_now_datetime()
        month = int(request.args.get("month", now_dt.month))
        year = int(request.args.get("year", now_dt.year))
        worker_id = request.args.get("worker_id")

        date_col = func.coalesce(WorkerAttendance.date, func.cast(WorkerAttendance.clock_in, db.Date))

        query = (
            WorkerAttendance.query
            .join(Worker)
            .options(joinedload(WorkerAttendance.worker))
            .filter(
                func.extract("month", date_col) == month,
                func.extract("year", date_col) == year
            )
        )

        if worker_id and worker_id.isdigit():
            query = query.filter(WorkerAttendance.worker_id == int(worker_id))

        query = query.order_by(Worker.name.asc(), date_col.asc(), WorkerAttendance.clock_in.asc())
        attendances = query.all()

        from collections import defaultdict
        worker_groups = defaultdict(list)
        worker_type_map = {}
        for a in attendances:
            worker_groups[(a.worker_id, a.worker.name)].append(a)
            worker_type_map[a.worker_id] = (a.worker.worker_type or "HDC").strip().upper()

        # Build summary records sorted alphabetically by worker name
        summary_rows = []
        for (wid, wname), att_list in sorted(worker_groups.items(), key=lambda x: x[0][1].lower()):
            half_days = 0
            full_days = 0
            extra_hrs = 0.0

            for a in att_list:
                if not (a.clock_in and a.clock_out):
                    continue
                diff_sec = (a.clock_out - a.clock_in).total_seconds()
                if diff_sec < 0 and diff_sec > -86400:
                    diff_sec += 86400
                hrs = round(max(0.0, diff_sec / 3600.0), 2)
                if hrs <= 0:
                    continue

                if hrs < 4.5:
                    half_days += 1
                else:
                    full_days += 1

                if hrs > 8.0:
                    extra_hrs += (hrs - 8.0)

            total_days_present = full_days + (half_days * 0.5)
            extra_hrs = round(extra_hrs, 2)
            summary_rows.append({
                "worker_name": wname,
                "worker_type": worker_type_map.get(wid, "HDC"),
                "total_days_present": total_days_present,
                "half_days": half_days,
                "extra_hours": extra_hrs,
            })

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Monthly Summary"
        ws.views.sheetView[0].showGridLines = True

        headers = [
            "Sr No",
            "Worker Name",
            "Total Days Present",
            "Half Days (<4:30 Hrs)",
            "Extra Hours (>8 Hrs)"
        ]
        ws.append(headers)
        ws.row_dimensions[1].height = 26

        header_fill = PatternFill(start_color="1E4D2B", end_color="1E4D2B", fill_type="solid")
        header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
        border_thin = Border(
            left=Side(style='thin', color='D9D9D9'),
            right=Side(style='thin', color='D9D9D9'),
            top=Side(style='thin', color='D9D9D9'),
            bottom=Side(style='thin', color='D9D9D9')
        )

        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            cell.border = border_thin

        yellow_fill = PatternFill(start_color="FFFF00", end_color="FFFF00", fill_type="solid")
        half_day_fill = PatternFill(start_color="FFF2CC", end_color="FFF2CC", fill_type="solid")
        extra_hrs_fill = PatternFill(start_color="E2EFDA", end_color="E2EFDA", fill_type="solid")
        data_font = Font(name="Calibri", size=11)

        for idx, item in enumerate(summary_rows, start=1):
            row_idx = idx + 1
            ws.row_dimensions[row_idx].height = 20

            # 1: Sr No
            c1 = ws.cell(row=row_idx, column=1, value=idx)
            c1.alignment = Alignment(horizontal="center", vertical="center")
            c1.font = data_font
            c1.border = border_thin

            # 2: Worker Name (Yellow only for HDC worker_type)
            c2 = ws.cell(row=row_idx, column=2, value=item["worker_name"])
            c2.alignment = Alignment(horizontal="left", vertical="center")
            c2.font = data_font
            if (item.get("worker_type") or "").strip().upper() == "HDC":
                c2.fill = yellow_fill
            c2.border = border_thin

            # 3: Total Days Present
            c3 = ws.cell(row=row_idx, column=3, value=round(item["total_days_present"], 1))
            c3.alignment = Alignment(horizontal="center", vertical="center")
            c3.font = data_font
            c3.number_format = "0.0"
            c3.border = border_thin

            # 4: Half Days (<4:30 Hrs)
            c4 = ws.cell(row=row_idx, column=4, value=int(item["half_days"]))
            c4.alignment = Alignment(horizontal="center", vertical="center")
            c4.font = data_font
            c4.number_format = "0"
            if item["half_days"] > 0:
                c4.fill = half_day_fill
            c4.border = border_thin

            # 5: Extra Hours (>8 Hrs)
            c5 = ws.cell(row=row_idx, column=5, value=round(item["extra_hours"], 2))
            c5.alignment = Alignment(horizontal="center", vertical="center")
            c5.font = data_font
            c5.number_format = "0.00"
            c5.fill = extra_hrs_fill
            c5.border = border_thin

        ws.column_dimensions['A'].width = 8
        ws.column_dimensions['B'].width = 28
        ws.column_dimensions['C'].width = 22
        ws.column_dimensions['D'].width = 24
        ws.column_dimensions['E'].width = 24

        output = io.BytesIO()
        wb.save(output)
        output.seek(0)

        month_name = calendar.month_name[month] if (1 <= month <= 12) else str(month)
        filename = f"Monthly_Worker_Summary_{month_name}_{year}.xlsx"

        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename
        )
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


