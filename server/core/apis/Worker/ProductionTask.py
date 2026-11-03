from operator import and_

from core.models.Worker.ProductionTask import ProductionTask
from core.models.Worker.ProductionQc import ProductionQcLine
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.product.product import Product
from core.models.user.user import User
from core import db
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, jsonify, request, send_file
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json
from core.libs import helpers
from sqlalchemy.orm import joinedload, aliased
from datetime import datetime, timedelta
from core.models.Worker.TaskSession import TaskSession
from sqlalchemy import func, Date, cast, case, or_, and_, not_
from core.models.Worker.ProductionRemarks import ProductionRemark
from core.models.product.bombing import ProductBombing
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink
import pandas as pd

from io import BytesIO

from flask import send_file, request


Production_Task_Routes = Blueprint("ProductionTaskRoutes", __name__)


from core.libs.helpers import send_rm_request_email
from core.models.Worker.ManufacturingPlan import ManufacturingPlan
from core.models.Worker.ProductionDailyPlan import ProductionDispatch, DispatchManifest
from core.libs.helpers import async_task
from collections import defaultdict
import traceback


@async_task
def send_production_completed_email_async(app, link_id, task_id=None):
    with app.app_context():
        try:
            link = db.session.get(ManufacturingTicketLink, link_id)
            if not link:
                return

            plan = db.session.get(ManufacturingPlan, link.plan_id) if link.plan_id else None
            product = db.session.get(Product, link.sku_id) if link.sku_id else None
            dispatch = (
                db.session.get(ProductionDispatch, link.daily_plan_id)
                if link.daily_plan_id
                else None
            )

            # Fetch tasks for this link
            tasks = (
                ProductionTask.query.filter(
                    ProductionTask.mfg_link_id == link.id,
                    ProductionTask.status != "cancelled",
                    ProductionTask.is_replaced != True,
                )
                .options(joinedload(ProductionTask.worker))
                .all()
            )

            recipients = ["bhuvi@hairdramacompany.com", "inv.ahmd@hairdramacompany.com"]

            sku_code = product.sku if product else "N/A"
            product_name = product.name if product else "N/A"
            plan_id = link.plan_id if link.plan_id else (plan.id if plan else "N/A")
            plan_name = plan.plan_name if plan and plan.plan_name else f"Plan #{plan_id}"
            batch_identifier = (
                dispatch.daily_plan_name
                or dispatch.dispatch_no
                or (f"Batch #{link.daily_plan_id}" if link.daily_plan_id else "Batch N/A")
            )
            target_qty = (
                link.qty if link.qty is not None else (link.Adjusted_batch_qty or 0)
            )
            completed_qty = link.completed_qty or 0
            completed_time = helpers.get_ist_now_datetime().strftime("%d %b %Y, %I:%M %p")

            subject = f"Production Completed: Plan #{plan_id} - {plan_name} | {product_name} ({sku_code}) - Batch: {batch_identifier}"

            worker_rows_html = ""
            for t in tasks:
                w_name = t.worker.name if t.worker else "Unknown"
                w_role = (
                    f"Sequential (Step {t.step_number})"
                    if t.flow_type == "sequential"
                    else "Parallel"
                )
                status_color = "#15803d" if t.status == "completed" else "#b45309"
                status_bg = "#dcfce7" if t.status == "completed" else "#fef3c7"
                worker_rows_html += f"""
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 10px 12px; font-size: 13px; color: #1e293b; font-weight: 600;">{w_name}</td>
                    <td style="padding: 10px 12px; font-size: 12px; color: #64748b;">{w_role}</td>
                    <td style="padding: 10px 12px; font-size: 13px; text-align: center; color: #1e293b; font-weight: 700;">{t.assigned_qty}</td>
                    <td style="padding: 10px 12px; font-size: 13px; text-align: center; color: #16a34a; font-weight: 700;">{t.completed_qty or 0}</td>
                    <td style="padding: 10px 12px; font-size: 12px; text-align: right;"><span style="background-color: {status_bg}; color: {status_color}; padding: 4px 8px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase;">{t.status}</span></td>
                </tr>
                """

            html = f"""
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="utf-8">
            </head>
            <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px;">
              <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
                <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); padding: 24px 32px; color: #ffffff;">
                  <span style="display: inline-block; background-color: #22c55e; color: #ffffff; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 9999px; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 8px;">Production Completed</span>
                  <h1 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff;">Manufacturing Batch Finished</h1>
                </div>
                <div style="padding: 28px 32px;">
                  <p style="margin-top: 0; font-size: 14px; color: #475569; line-height: 1.5;">
                    Production tasks for batch <strong>{batch_identifier}</strong> under manufacturing plan <strong>#{plan_id} - {plan_name}</strong> have been completed.
                  </p>
                  
                  <table style="width: 100%; margin-bottom: 24px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; border-collapse: collapse;">
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; width: 35%; text-transform: uppercase;">Plan ID</td>
                      <td style="padding: 8px 12px; font-size: 13px; color: #4f46e5; font-weight: 800;">#{plan_id}</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase;">Plan Name</td>
                      <td style="padding: 8px 12px; font-size: 13px; color: #0f172a; font-weight: 700;">{plan_name}</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase;">Batch / Dispatch</td>
                      <td style="padding: 8px 12px; font-size: 13px; color: #0f172a; font-weight: 700;">{batch_identifier}</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase;">SKU Code</td>
                      <td style="padding: 8px 12px; font-size: 13px; color: #4f46e5; font-weight: 800;">{sku_code}</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase;">Product Name</td>
                      <td style="padding: 8px 12px; font-size: 13px; color: #0f172a; font-weight: 700;">{product_name}</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase;">Completed / Target</td>
                      <td style="padding: 8px 12px; font-size: 14px; color: #16a34a; font-weight: 800;">{completed_qty} / {target_qty} PCS</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 12px; font-size: 11px; color: #64748b; font-weight: 700; text-transform: uppercase;">Completed At</td>
                      <td style="padding: 8px 12px; font-size: 13px; color: #0f172a; font-weight: 600;">{completed_time}</td>
                    </tr>
                  </table>

                  <h3 style="font-size: 12px; font-weight: 800; text-transform: uppercase; color: #334155; margin-bottom: 8px; letter-spacing: 0.05em;">Assigned Personnel Breakdown</h3>
                  <div style="border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                    <table style="width: 100%; border-collapse: collapse;">
                      <thead>
                        <tr style="background-color: #f1f5f9;">
                          <th style="padding: 10px 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #475569; text-align: left;">Karigar</th>
                          <th style="padding: 10px 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #475569; text-align: left;">Flow</th>
                          <th style="padding: 10px 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #475569; text-align: center;">Assigned</th>
                          <th style="padding: 10px 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #475569; text-align: center;">Completed</th>
                          <th style="padding: 10px 12px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #475569; text-align: right;">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {worker_rows_html}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div style="padding: 20px 32px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #94a3b8;">
                  This is an automated notification from HairDrama Internal ERP system.
                </div>
              </div>
            </body>
            </html>
            """

            helpers.send_email(
                subject=subject,
                recipients=recipients,
                html=html,
                body=f"Production Completed for Plan #{plan_id} - {plan_name} | SKU: {sku_code} ({product_name}). Batch: {batch_identifier}. Total Completed: {completed_qty}/{target_qty} PCS."
            )
            print(f"[EMAIL] Production completion email sent to {recipients} for link #{link_id}")
        except Exception as e:
            print(f"[EMAIL] Failed to send production completed email for link #{link_id}: {str(e)}")
            traceback.print_exc()


def check_and_trigger_production_completion(link, triggering_task_id=None):
    """
    Checks if production is complete for this batch/link:
    1. Either all active tasks for this link are completed
    2. Or link.completed_qty >= target_qty
    If complete:
    - Marks link.is_production_complete = True
    - Sets link.completed_at
    - Updates associated DispatchManifest to Completed
    Returns True if batch completion condition is satisfied.
    """
    if not link:
        return False

    active_tasks = ProductionTask.query.filter(
        ProductionTask.mfg_link_id == link.id,
        ProductionTask.status != "cancelled",
        ProductionTask.is_replaced != True,
    ).all()

    target_qty = (
        link.qty if link.qty is not None else (link.Adjusted_batch_qty or 0.0)
    )
    qty_reached = target_qty > 0 and (link.completed_qty or 0) >= target_qty

    all_tasks_completed = False
    if active_tasks:
        all_tasks_completed = all(
            t.status == "completed" or (triggering_task_id and t.id == triggering_task_id)
            for t in active_tasks
        )

    if qty_reached or all_tasks_completed:
        link.is_production_complete = True
        if not link.completed_at:
            link.completed_at = helpers.get_ist_now()

        # Also complete associated DispatchManifest if any
        if link.daily_plan_id:
            manifests = DispatchManifest.query.filter_by(
                dispatch_id=link.daily_plan_id, product_id=link.sku_id
            ).all()
            for manifest in manifests:
                manifest.status = "Completed"
                if link.completed_qty:
                    manifest.produced_qty = link.completed_qty

        return True

    return False


@Production_Task_Routes.route("/task-created", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def task_creation(user_id, user_role):
    try:
        data = request.get_json()
        # 🚀 Now accepting a list of workers from the UI
        worker_ids = data.get("worker_ids", [])
        tasks_input = data.get("tasks", [])
        priority = data.get("priority", "medium")
        work_type = data.get("work_type", "production")

        # 🚀 NEW: Capture the Magic Link ID from the UI

        # 🚀 UI passes 'parallel' or 'sequential'
        flow_type = data.get("flow_type", "parallel")

        if not worker_ids or not tasks_input:
            return APIResponse.respond({"error": "worker_ids and tasks required"}, 400)

        created_tasks_count = 0
        mail_payload = []

        for item in tasks_input:
            sku_id = item.get("sku_id")
            qty = item.get("qty")
            ticket_id = item.get("ticket_id")
            mfg_link_id = item.get("mfg_link_id")
            if mfg_link_id:
                link_obj = db.session.get(ManufacturingTicketLink, mfg_link_id)
                # If the passed link is an unbatched leftover (daily_plan_id is None), resolve to the batched link
                if link_obj and not link_obj.daily_plan_id:
                    batched_link = (
                        ManufacturingTicketLink.query.filter(
                            ManufacturingTicketLink.plan_id == link_obj.plan_id,
                            ManufacturingTicketLink.sku_id == link_obj.sku_id,
                            ManufacturingTicketLink.daily_plan_id.isnot(None),
                        )
                        .order_by(
                            ManufacturingTicketLink.is_material_issued.desc(),
                            ManufacturingTicketLink.daily_plan_id.desc(),
                            ManufacturingTicketLink.id.desc(),
                        )
                        .first()
                    )
                    if batched_link:
                        mfg_link_id = batched_link.id
            qc_line_id = item.get("qc_line_id")

            if not sku_id or not qty:
                continue

            product = db.session.get(Product, sku_id)
            if not product:
                continue

            if qc_line_id:
                qc_line = db.session.get(ProductionQcLine, qc_line_id)
                if qc_line:
                    qc_line.status = "rework_created"

            task_work_type = work_type
            # Check allocation if ticket exists
            if ticket_id:
                ticket_sku = (
                    db.session.query(TicketSku)
                    .filter_by(ticket_id=ticket_id, sku_id=sku_id)
                    .first()
                )
                if not ticket_sku:
                    return APIResponse.respond(
                        {"error": f"SKU {product.sku} not in ticket"}, 400
                    )

                total_assigned = (
                    db.session.query(
                        db.func.coalesce(db.func.sum(ProductionTask.assigned_qty), 0)
                    )
                    .filter_by(ticket_id=ticket_id, sku_id=sku_id)
                    .scalar()
                )

                if qty > (ticket_sku.qty - total_assigned):
                    return APIResponse.respond(
                        {"error": f"Over allocation for {product.sku}"}, 400
                    )

                ticket_obj = db.session.get(Ticket, ticket_id)
                if ticket_obj and ticket_obj.ticket_type == "Repair-Maintenance":
                    task_work_type = "maintenance"

            # Check allocation if manufacturing batch link exists
            if mfg_link_id and task_work_type != "qc_rework":
                link_obj = db.session.get(ManufacturingTicketLink, mfg_link_id)
                if link_obj and link_obj.plan_id:
                    batched_qty = (
                        db.session.query(
                            db.func.coalesce(db.func.sum(DispatchManifest.planned_qty), 0)
                        )
                        .join(ProductionDispatch)
                        .filter(
                            ProductionDispatch.plan_id == link_obj.plan_id,
                            DispatchManifest.product_id == sku_id,
                        )
                        .scalar()
                    ) or 0.0

                    if batched_qty > 0:
                        plan_links = ManufacturingTicketLink.query.filter_by(
                            plan_id=link_obj.plan_id
                        ).all()
                        plan_link_ids = [l.id for l in plan_links]
                        existing_tasks = ProductionTask.query.filter(
                            ProductionTask.mfg_link_id.in_(plan_link_ids),
                            ProductionTask.sku_id == sku_id,
                            ProductionTask.status != "cancelled",
                            ProductionTask.is_replaced != True,
                            ProductionTask.work_type != "qc_rework",
                        ).all()

                        already_assigned = 0.0
                        seq_groups = defaultdict(list)
                        for t in existing_tasks:
                            if t.flow_type == "sequential":
                                gid = t.group_id or f"single_{t.id}"
                                seq_groups[gid].append(t.assigned_qty or 0)
                            else:
                                already_assigned += float(t.assigned_qty or 0)
                        for gid, qtys in seq_groups.items():
                            already_assigned += float(max(qtys) if qtys else 0)

                        demand_qty = qty * len(worker_ids) if flow_type == "parallel" else qty
                        remaining_avail = max(0.0, float(batched_qty) - already_assigned)
                        # Over-allocation lock removed: user can assign additional tasks if desired

            # Get BOM Recipe
            bombing_records = ProductBombing.get_by_product(sku_id)
            task_bom_list = [
                {
                    "material_sku": b.sku,
                    "total_required": round(b.quantity * qty, 4),
                    "uom": b.unit_of_measure or "pcs",
                    "material_image": safe_image_url(b.image_url),
                }
                for b in bombing_records
            ]

            # 🚀 Logic to link tasks together using the first Task ID
            current_group_reference = None

            for index, w_id in enumerate(worker_ids):
                worker_obj = db.session.get(User, w_id)
                if not worker_obj:
                    continue

                # Parallel: Everyone is a final stage.
                # Sequential: Only the last worker in the list is the final stage.
                is_last = (
                    True if flow_type == "parallel" else (index == len(worker_ids) - 1)
                )

                new_task = ProductionTask(
                    ticket_id=ticket_id,
                    sku_id=sku_id,
                    worker_id=w_id,
                    mfg_link_id=(
                        mfg_link_id if mfg_link_id else None
                    ),  # 🚀 Link to the Magic Link ID
                    assigned_qty=qty,
                    status="assigned",
                    priority=priority,
                    work_type=task_work_type,
                    flow_type=flow_type,
                    step_number=index + 1 if flow_type == "sequential" else 0,
                    is_last_stage=is_last,
                )

                db.session.add(new_task)
                # 🚀 Flush to generate the ID for the current_group_reference
                db.session.flush()

                if flow_type == "sequential":
                    if index == 0:
                        current_group_reference = str(new_task.id)
                    new_task.group_id = current_group_reference
                else:
                    # For parallel, we can use a unique code or leave as is
                    new_task.group_id = f"P-{new_task.id}"

                created_tasks_count += 1

                worker_name = worker_obj.name if worker_obj else "Unknown"

                # 🚀 Add to Mail Payload (Usually only for the first person in sequential
                # or everyone in parallel)
                if flow_type == "parallel" or index == 0:
                    mail_payload.append(
                        {
                            "sku_code": product.sku,
                            "product_name": product.name,
                            "image_url": safe_image_url(
                                product.image_url
                            ),  # 🚀 Ensure this matches the email function
                            "qty": qty,
                            "components": task_bom_list,
                        }
                    )

        db.session.commit()

        # Notify warehouse
        if mail_payload:
            # You can loop through or send a bulk email depending on your helper
            send_rm_request_email(worker_name, mail_payload)

        return APIResponse.respond(
            {
                "message": f"Successfully created {created_tasks_count} tasks ({flow_type})",
                "count": created_tasks_count,
            },
            201,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route("/my-tasks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def get_my_tasks(user_id, user_role):
    try:

        now = datetime.utcnow()

        tasks = (
            db.session.query(ProductionTask)
            .options(joinedload(ProductionTask.sku), joinedload(ProductionTask.worker))
            .filter(ProductionTask.worker_id == user_id)
            .filter(ProductionTask.status != "completed")
            .order_by(ProductionTask.created_at.desc())
            .all()
        )

        if not tasks:
            return APIResponse.respond([], 200)

        # =====================================================
        # 🚀 BATCH FETCHING FOR OPTIMIZATION (O(1) lookups)
        # =====================================================
        task_ids = [t.id for t in tasks]

        # 1. Fetch all active sessions
        active_sessions = (
            db.session.query(TaskSession)
            .filter(
                TaskSession.task_id.in_(task_ids),
                TaskSession.worker_id == user_id,
                TaskSession.status == "active",
            )
            .all()
        )
        active_session_map = {s.task_id: s for s in active_sessions}

        # 2. Fetch all accumulated seconds
        accumulated_data = (
            db.session.query(
                TaskSession.task_id, func.sum(TaskSession.total_seconds).label("total")
            )
            .filter(TaskSession.task_id.in_(task_ids))
            .group_by(TaskSession.task_id)
            .all()
        )
        accumulated_map = {row.task_id: (row.total or 0) for row in accumulated_data}

        # 3. Fetch all sequence steps
        group_ids = list(
            set(
                [
                    t.group_id
                    for t in tasks
                    if t.flow_type == "sequential" and t.group_id
                ]
            )
        )
        group_steps_map = {}
        if group_ids:
            all_group_steps = (
                db.session.query(ProductionTask)
                .options(joinedload(ProductionTask.worker))
                .filter(ProductionTask.group_id.in_(group_ids))
                .order_by(ProductionTask.step_number.asc())
                .all()
            )
            for step in all_group_steps:
                if step.group_id not in group_steps_map:
                    group_steps_map[step.group_id] = []
                group_steps_map[step.group_id].append(step)

        result = []

        for task in tasks:

            # =====================================================
            # 🟢 ACTIVE SESSION
            # =====================================================

            active_session = active_session_map.get(task.id)

            # =====================================================
            # 🟢 TOTAL EFFORT CALCULATION
            # =====================================================

            accumulated_seconds = accumulated_map.get(task.id, 0)

            live_effort_seconds = 0

            if active_session:
                live_diff = (now - active_session.start_time).total_seconds()

                live_effort_seconds = int(live_diff)

            total_seconds = int(accumulated_seconds + live_effort_seconds)

            # =====================================================
            # 🟢 SEQUENTIAL FLOW INFORMATION
            # =====================================================

            sequence_info = None

            if task.flow_type == "sequential" and task.group_id:

                all_steps = group_steps_map.get(task.group_id, [])

                total_steps = len(all_steps)

                previous_task = next(
                    (x for x in all_steps if x.step_number == task.step_number - 1),
                    None,
                )

                next_task = next(
                    (x for x in all_steps if x.step_number == task.step_number + 1),
                    None,
                )

                sequence_info = {
                    "group_id": task.group_id,
                    "current_step": task.step_number,
                    "total_steps": total_steps,
                    "is_last_stage": task.is_last_stage,
                    # ===================================
                    # PREVIOUS STEP
                    # ===================================
                    "previous_step": (
                        {
                            "task_id": previous_task.id,
                            "worker_id": previous_task.worker_id,
                            "worker_name": (
                                previous_task.worker.name
                                if previous_task.worker
                                else "Unknown"
                            ),
                            "status": previous_task.status,
                            "completed_qty": previous_task.completed_qty or 0,
                            "assigned_qty": previous_task.assigned_qty or 0,
                        }
                        if previous_task
                        else None
                    ),
                    # ===================================
                    # NEXT STEP
                    # ===================================
                    "next_step": (
                        {
                            "task_id": next_task.id,
                            "worker_id": next_task.worker_id,
                            "worker_name": (
                                next_task.worker.name if next_task.worker else "Unknown"
                            ),
                            "status": next_task.status,
                            "completed_qty": next_task.completed_qty or 0,
                            "assigned_qty": next_task.assigned_qty or 0,
                        }
                        if next_task
                        else None
                    ),
                }

            # =====================================================
            # 🟢 RESPONSE
            # =====================================================

            result.append(
                {
                    "task_id": task.id,
                    "ticket_id": task.ticket_id,
                    "sku_id": task.sku_id,
                    "sku_code": task.sku.sku if task.sku else "N/A",
                    "product_name": task.sku.name if task.sku else "Unknown",
                    "image_url": (
                        safe_image_url(task.sku.image_url) if task.sku else None
                    ),
                    "assigned_qty": task.assigned_qty,
                    "completed_qty": task.completed_qty or 0,
                    "status": task.status,
                    "priority": task.priority if task.priority else "medium",
                    "work_type": task.work_type if task.work_type else "production",
                    "flow_type": task.flow_type if task.flow_type else "parallel",
                    "group_id": task.group_id,
                    "step_number": task.step_number,
                    "is_last_stage": task.is_last_stage,
                    "uom": task.sku.unit_of_measure if task.sku else "Nos",
                    "created_at": (
                        task.created_at.isoformat() if task.created_at else None
                    ),
                    "current_session_start": (
                        f"{active_session.start_time.isoformat()}Z"
                        if active_session and active_session.start_time
                        else None
                    ),
                    "accumulated_effort_seconds": accumulated_seconds,
                    "total_effort_seconds": total_seconds,
                    "total_effort_formatted": helpers.format_seconds_to_hms(
                        total_seconds
                    ),
                    # 🟢 NEW SEQUENCE DATA
                    "sequence_info": sequence_info,
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


def _is_sample_or_exempt_task(task):
    """
    Checks if a task is a sample, customization, rework, or maintenance task
    which does not require raw material store issuance.
    """
    if not task:
        return False

    # 1. Non-production / exempted work types
    exempt_work_types = {
        "qc_rework",
        "repair_maintenance",
        "repair-maintenance",
        "maintenance",
        "sampling",
        "sample",
        "customization",
    }
    if (task.work_type or "").strip().lower() in exempt_work_types:
        return True

    # 2. Legacy sample SKU (ID 11820)
    if task.sku_id == 11820:
        return True

    # 3. Check SKU attributes
    sku = task.sku or db.session.get(Product, task.sku_id)
    if sku:
        # main_product_type_id == 7 is Sample, 3 is Customization
        if sku.main_product_type_id in [3, 7]:
            return True

        sku_code = (sku.sku or "").strip().upper()
        sku_name = (sku.name or "").strip().upper()

        if "SAMPLE" in sku_code or "SAMPLE" in sku_name:
            return True

        if sku_code.startswith("SMP") or sku_code.startswith("S-") or sku_code.startswith("SAM-"):
            return True

    return False


@Production_Task_Routes.route(
    "/update-status/<int:task_id>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def update_task_status(user_id, user_role, task_id):
    try:
        data = request.get_json()
        new_status = data.get("status")
        remarks = data.get("remarks", "")

        # 🛠️ FIX: Ensure 'now' is a datetime object, not a string
        # If your helper returns a string, parse it or use datetime.now()
        now = datetime.utcnow()

        task = db.session.get(ProductionTask, task_id)
        if not task or task.worker_id != user_id:
            return APIResponse.respond({"error": "Unauthorized or task not found"}, 404)

        batch_completion_link_id = None

        if new_status == "in_progress":
            # 🚀 Auto-heal mfg_link_id if missing
            if not task.mfg_link_id and task.ticket_id and task.sku_id:
                matched_link = ManufacturingTicketLink.query.filter_by(
                    ticket_id=task.ticket_id, sku_id=task.sku_id
                ).first()
                if matched_link:
                    task.mfg_link_id = matched_link.id

            # 🚀 NEW LOCK: Prevent starting or resuming production tasks if RM is not issued
            # Sample SKUs, sampling work, and maintenance/rework do NOT require material to be issued
            if not _is_sample_or_exempt_task(task):
                if task.mfg_link_id:
                    link = db.session.get(ManufacturingTicketLink, task.mfg_link_id)
                    if link and not link.is_material_issued:
                        # 🔍 Check if material was issued on another link for the same plan & SKU (e.g. batched link vs unbatched leftover link)
                        issued_link = (
                            ManufacturingTicketLink.query.filter(
                                ManufacturingTicketLink.plan_id == link.plan_id,
                                ManufacturingTicketLink.sku_id == link.sku_id,
                                ManufacturingTicketLink.is_material_issued == True,
                            )
                            .order_by(
                                ManufacturingTicketLink.daily_plan_id.desc().nullslast(),
                                ManufacturingTicketLink.id.desc(),
                            )
                            .first()
                        )
                        if issued_link:
                            # Auto-heal: re-link task to the active batched & issued link
                            task.mfg_link_id = issued_link.id
                            if task.group_id:
                                ProductionTask.query.filter(
                                    ProductionTask.group_id == task.group_id,
                                    ProductionTask.mfg_link_id == link.id,
                                ).update({"mfg_link_id": issued_link.id}, synchronize_session=False)
                            link = issued_link
                        else:
                            action_name = "resume" if task.status == "paused" else "start"
                            return APIResponse.respond({
                                "error": f"Raw material not issued. Please tell Prahlad to issue material before you can {action_name} this task.",
                                "error_type": "RAW_MATERIAL_NOT_ISSUED",
                                "material_pending": True,
                            }, 403)

            # 🛠️ FIX: Instead of a bulk update, find the active session to calculate time
            active_sessions = TaskSession.query.filter_by(
                worker_id=user_id, status="active"
            ).all()
            for old_session in active_sessions:
                old_session.status = "paused"
                old_session.end_time = now
                # Calculate duration before pausing
                if old_session.start_time:
                    st = old_session.start_time.replace(tzinfo=None) if hasattr(old_session.start_time, 'tzinfo') and old_session.start_time.tzinfo else old_session.start_time
                    duration = now - st
                    old_session.total_seconds = max(int(duration.total_seconds()), 0)

            # Start new session
            db.session.add(
                TaskSession(
                    task_id=task_id, worker_id=user_id, start_time=now, status="active"
                )
            )
            task.status = "in_progress"

        elif new_status in ["paused", "completed"]:
            session = TaskSession.query.filter_by(
                task_id=task_id,
                worker_id=user_id,
                status="active",
            ).first()

            if session:
                session.end_time = now
                session.status = new_status
                session.worker_remarks = remarks

                # Calculate duration
                if session.start_time:
                    st = session.start_time.replace(tzinfo=None) if hasattr(session.start_time, 'tzinfo') and session.start_time.tzinfo else session.start_time
                    duration = now - st
                    session.total_seconds = max(int(duration.total_seconds()), 0)
            if new_status == "completed":
                # Ensure the quantity is transferred
                task.completed_qty = task.assigned_qty

                # Auto-heal mfg_link_id if missing
                if not task.mfg_link_id and task.ticket_id and task.sku_id:
                    matched_link = ManufacturingTicketLink.query.filter_by(
                        ticket_id=task.ticket_id, sku_id=task.sku_id
                    ).first()
                    if matched_link:
                        task.mfg_link_id = matched_link.id

                if task.mfg_link_id:
                    link = db.session.get(ManufacturingTicketLink, task.mfg_link_id)

                    if link:
                        if task.flow_type == "parallel" or task.is_last_stage:

                            # Add this worker's work to the total dashboard qty
                            link.completed_qty = (
                                link.completed_qty or 0
                            ) + task.completed_qty

                        # Auto-check production complete
                        is_complete = check_and_trigger_production_completion(link, triggering_task_id=task.id)
                        if is_complete:
                            batch_completion_link_id = link.id

                if task.work_type == "qc_rework":
                    qc_line = (
                        ProductionQcLine.query.filter(
                            db.or_(
                                ProductionQcLine.component_id == task.sku_id,
                                ProductionQcLine.product_id == task.sku_id,
                            ),
                            ProductionQcLine.status.in_(["open", "rework_created"]),
                            ProductionQcLine.action_required == "rework",
                        )
                        .order_by(ProductionQcLine.created_at.asc())
                        .first()
                    )
                    if qc_line:
                        qc_line.status = "completed"

            task.status = new_status

        db.session.commit()

        # Trigger email after successful commit so background thread sees committed data
        if batch_completion_link_id:
            send_production_completed_email_async(batch_completion_link_id, task_id)

        return APIResponse.respond({"message": "Success"}, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


def _get_admin_tasks_impl(user_id, user_role, is_completed_view=False):
    try:
        worker_filter = request.args.get("worker_id")
        now = datetime.utcnow()

        # 1. Subquery for Time Stats & Active Session
        stats_query = (
            db.session.query(
                TaskSession.task_id,
                func.sum(TaskSession.total_seconds).label("total_seconds"),
                func.max(
                    case(
                        (TaskSession.status == "active", TaskSession.start_time),
                        else_=None,
                    )
                ).label("active_start"),
            )
            .group_by(TaskSession.task_id)
            .subquery()
        )

        # 2. Correlated Subquery for Latest Worker Remark
        # This looks for the newest remark in ProductionRemark matching this task's SKU and Ticket
        latest_remark_subquery = (
            db.session.query(ProductionRemark.remark)
            .filter(
                ProductionRemark.sku_id == ProductionTask.sku_id,
                # Handle null ticket_id if it's a general task
                or_(
                    ProductionRemark.ticket_id == ProductionTask.ticket_id,
                    and_(
                        ProductionRemark.ticket_id == None,
                        ProductionTask.ticket_id == None,
                    ),
                ),
            )
            .order_by(ProductionRemark.created_at.desc())
            .limit(1)
            .correlate(ProductionTask)
            .as_scalar()
        )

        # 3. Main Query with joins and the new Remark subquery
        query = (
            db.session.query(
                ProductionTask,
                stats_query.c.total_seconds,
                stats_query.c.active_start,
                latest_remark_subquery.label("latest_remark"),  # ✅ Added this
            )
            .outerjoin(stats_query, ProductionTask.id == stats_query.c.task_id)
            .join(User, ProductionTask.worker_id == User.id)
            .options(joinedload(ProductionTask.sku), joinedload(ProductionTask.worker))
        )

        # 4. Partition by completed status
        PT_sub = aliased(ProductionTask)
        completed_group_subquery = (
            db.session.query(PT_sub.id)
            .filter(
                PT_sub.group_id == ProductionTask.group_id,
                PT_sub.is_last_stage == True,
                PT_sub.status == "completed"
            )
            .exists()
        )

        is_completed_cond = or_(
            and_(ProductionTask.flow_type != "sequential", ProductionTask.status == "completed"),
            and_(ProductionTask.flow_type == "sequential", completed_group_subquery)
        )

        if is_completed_view:
            query = query.filter(is_completed_cond)
        else:
            query = query.filter(not_(is_completed_cond))

        req_user = User.get_by_id(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = (
                req_user.location
                if getattr(req_user, "location", None)
                else "Ahmedabad"
            )

        if location == "Ahmedabad":
            query = query.filter(
                or_(User.location == "Ahmedabad", User.location.is_(None))
            )
        elif location:
            query = query.filter(User.location == location)

        if worker_filter:
            query = query.filter(ProductionTask.worker_id == worker_filter)

        tasks_with_stats = query.order_by(ProductionTask.created_at.desc()).all()

        result = []
        for task, finished_seconds, active_start, latest_remark in tasks_with_stats:
            total_time = finished_seconds or 0
            is_active = active_start is not None

            if is_active:
                start_time = active_start
                if isinstance(start_time, str):
                    start_time = datetime.fromisoformat(start_time.replace("Z", ""))

                live_diff = (now - start_time).total_seconds()
                total_time += int(live_diff)

            result.append(
                {
                    "id": task.id,
                    "worker_id": task.worker_id,
                    "worker_name": task.worker.name if task.worker else "Unknown",
                    "sku_code": task.sku.sku if task.sku else "N/A",
                    "product_name": task.sku.name if task.sku else "N/A",
                    "image_url": (
                        safe_image_url(task.sku.image_url) if task.sku else None
                    ),
                    "assigned_qty": task.assigned_qty,
                    "completed_qty": task.completed_qty or 0,
                    "status": task.status,
                    "total_time_formatted": helpers.format_seconds_to_hms(total_time),
                    "work_type": task.work_type if task.work_type else "production",
                    "priority": task.priority if task.priority else "medium",
                    "is_currently_active": is_active,
                    "latest_worker_remark": latest_remark or "",  # ✅ Added this
                    "created_at": (
                        task.created_at.isoformat() if task.created_at else None
                    ),
                    "flow_type": task.flow_type,
                    "group_id": task.group_id,
                    "step_number": task.step_number,
                    "is_last_stage": task.is_last_stage,
                    "total_seconds": total_time,
                    "is_replaced": task.is_replaced or False,
                    "replaced_at": task.replaced_at.isoformat() if task.replaced_at else None,
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route("/admin/all-tasks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 4])
def get_admin_tasks(user_id, user_role):
    return _get_admin_tasks_impl(user_id, user_role, is_completed_view=False)


@Production_Task_Routes.route("/admin/completed-tasks", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7, 10, 4])
def get_completed_tasks(user_id, user_role):
    return _get_admin_tasks_impl(user_id, user_role, is_completed_view=True)


@Production_Task_Routes.route(
    "/admin/production-summary", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10, 4])
def get_production_summary(user_id, user_role):
    try:
        now = helpers.get_ist_now_datetime()
        time_range = request.args.get("range", "week")
        today_midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)

        if time_range == "today":
            start_date = today_midnight
        elif time_range == "week":
            start_date = today_midnight - timedelta(days=7)
        elif time_range == "month":
            start_date = start_date = today_midnight - timedelta(days=30)
        else:
            start_date = today_midnight - timedelta(days=90)

        req_user = User.get_by_id(user_id)
        location = request.args.get("location")
        if user_role not in [1, 7] or not location:
            location = (
                req_user.location
                if getattr(req_user, "location", None)
                else "Ahmedabad"
            )

        # 🚀 1. SUBQUERY: Sum seconds per task first to avoid duplicating 'assigned_qty' in joins
        time_subquery = (
            db.session.query(
                TaskSession.task_id,
                func.sum(func.coalesce(TaskSession.total_seconds, 0)).label(
                    "task_total_seconds"
                ),
            )
            .group_by(TaskSession.task_id)
            .subquery()
        )

        # 🚀 2. MAIN QUERY: Fetch tasks (Excluding Maintenance)

        filter_conditions = [
            User.department.isnot(None),
            User.department != "",
            ProductionTask.created_at >= start_date,
            ProductionTask.work_type != "maintenance",  # 👈 NO MAINTENANCE SKUS
        ]

        if location == "Ahmedabad":
            filter_conditions.append(
                or_(User.location == "Ahmedabad", User.location.is_(None))
            )
        elif location:
            filter_conditions.append(User.location == location)

        summary_query = (
            db.session.query(
                User.department.label("dept"),
                Product.sku.label("sku_code"),
                Product.name.label("sku_name"),
                Product.image_url.label("image"),
                ProductionTask.status.label("task_status"),
                ProductionTask.assigned_qty.label("units_volume"),
                func.coalesce(time_subquery.c.task_total_seconds, 0).label(
                    "total_seconds_spent"
                ),
            )
            .select_from(ProductionTask)
            .join(Product, ProductionTask.sku_id == Product.id)
            .join(User, ProductionTask.worker_id == User.id)
            .outerjoin(time_subquery, ProductionTask.id == time_subquery.c.task_id)
            .filter(*filter_conditions)
            .all()
        )

        dept_data = {}
        sku_details = {}

        # 3. Process the Data
        for row in summary_query:
            dept = row.dept
            sku_code = row.sku_code
            status = row.task_status
            volume = int(row.units_volume or 0)
            seconds = int(row.total_seconds_spent or 0)

            if dept not in dept_data:
                dept_data[dept] = {
                    "total_units": 0,
                    "completed_units": 0,
                    "completed_seconds": 0,
                }

            # Department Goal (Total assigned)
            dept_data[dept]["total_units"] += volume

            if status == "completed":
                dept_data[dept]["completed_units"] += volume
                dept_data[dept]["completed_seconds"] += seconds

                # SKU Logic: Only Completed + Not Maintenance
                sku_key = f"{dept}_{sku_code}"
                if sku_key not in sku_details:
                    sku_details[sku_key] = {
                        "name": row.sku_name,
                        "code": sku_code,
                        "image": safe_image_url(row.image),
                        "volume": 0,
                        "department": dept,
                    }
                sku_details[sku_key]["volume"] += volume

        # 4. Format Department & Worker Metrics
        formatted_depts = []
        for d_name, d_val in dept_data.items():
            # Get unique workers and their stats for this period
            # We use distinct sum logic here too to prevent duplication
            dept_workers = (
                db.session.query(
                    User.name,
                    func.sum(ProductionTask.assigned_qty).label("worker_total_units"),
                    func.sum(
                        case(
                            (
                                ProductionTask.status == "completed",
                                func.coalesce(time_subquery.c.task_total_seconds, 0),
                            ),
                            else_=0,
                        )
                    ).label("worker_completed_seconds"),
                    func.sum(
                        case(
                            (
                                ProductionTask.status == "completed",
                                ProductionTask.assigned_qty,
                            ),
                            else_=0,
                        )
                    ).label("worker_completed_units"),
                )
                .select_from(User)
                .join(ProductionTask, User.id == ProductionTask.worker_id)
                .outerjoin(time_subquery, ProductionTask.id == time_subquery.c.task_id)
                .filter(
                    User.department == d_name,
                    ProductionTask.created_at >= start_date,
                    ProductionTask.work_type != "maintenance",  # 👈 NO MAINTENANCE
                )
                .group_by(User.name)
                .all()
            )

            comp_units = d_val["completed_units"]
            comp_seconds = d_val["completed_seconds"]
            avg_speed_dept = int(comp_seconds / comp_units) if comp_units > 0 else 0

            formatted_depts.append(
                {
                    "department": d_name,
                    "total_units": d_val["total_units"],
                    "avg_time_per_unit": (
                        helpers.format_seconds_to_hms(avg_speed_dept)
                        if avg_speed_dept > 0
                        else "N/A"
                    ),
                    "efficiency_score": (
                        round((comp_units / d_val["total_units"] * 100), 1)
                        if d_val["total_units"] > 0
                        else 0
                    ),
                    "workers": [
                        {
                            "name": w.name,
                            "units": int(w.worker_total_units or 0),
                            "speed": (
                                helpers.format_seconds_to_hms(
                                    int(
                                        w.worker_completed_seconds
                                        / w.worker_completed_units
                                    )
                                )
                                if (w.worker_completed_units or 0) > 0
                                else "Counting..."
                            ),
                        }
                        for w in dept_workers
                    ],
                }
            )

        sorted_skus = sorted(
            sku_details.values(), key=lambda x: x["volume"], reverse=True
        )

        return APIResponse.respond(
            {
                "department_metrics": formatted_depts,
                "top_skus": sorted_skus,
                "last_updated": now.isoformat(),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(error=e)


@Production_Task_Routes.route("/sku-remarks/<int:sku_id>", methods=["GET", "POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def handle_remarks(user_id, user_role, sku_id):
    try:
        # Check if the SKU exists before proceeding
        product = Product.query.get(sku_id)
        if not product:
            return APIResponse.respond(
                {"message": f"SKU with ID {sku_id} not found"}, 404
            )

        if request.method == "GET":
            t_id = request.args.get("ticket_id")

            # Using joinedload for 'author' to make the query faster (avoids N+1)
            query = ProductionRemark.query.options(
                joinedload(ProductionRemark.author)
            ).filter_by(sku_id=sku_id)

            if t_id:
                # Filter for ticket-specific OR general remarks
                query = query.filter(
                    (ProductionRemark.ticket_id == t_id)
                    | (ProductionRemark.ticket_id == None)
                )

            remarks = query.order_by(ProductionRemark.created_at.desc()).all()

            result = [
                {
                    "id": r.id,
                    "remark": r.remark,
                    "is_general": r.ticket_id is None,
                    "ticket_id": r.ticket_id,
                    "author": r.author.name or r.author.email if r.author else "System",
                    "created_at": r.created_at.strftime(
                        "%b %d, %Y %H:%M"
                    ),  # Full date for clarity
                }
                for r in remarks
            ]

            return APIResponse.respond(result, 200)

        if request.method == "POST":
            data = request.get_json()
            if not data:
                return APIResponse.respond({"message": "No input data provided"}, 400)

            remark_text = data.get("remark", "").strip()
            target_ticket = data.get("ticket_id")

            if not remark_text:
                return APIResponse.respond(
                    {"message": "Remark text is required and cannot be empty"}, 400
                )

            # Optional: Validate Ticket existence if target_ticket is provided
            if target_ticket:
                ticket_exists = Ticket.query.filter_by(project_id=target_ticket).first()
                if not ticket_exists:
                    return APIResponse.respond(
                        {"message": f"Ticket ID {target_ticket} not found"}, 404
                    )

            new_entry = ProductionRemark(
                sku_id=sku_id,
                ticket_id=target_ticket,
                created_by=user_id,
                remark=remark_text,
            )

            db.session.add(new_entry)
            print(f"Adding new remark: {new_entry.created_by}")
            db.session.commit()

            return APIResponse.respond(
                {"message": "Remark saved successfully"}, 201
            )  # 201 Created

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
            return APIResponse.respond(
                {"message": "Task not found or access denied"}, 404
            )

        # 2. Add to the central ProductionRemark table for Manager visibility
        new_remark = ProductionRemark(
            sku_id=task.sku_id,
            ticket_id=task.ticket_id,
            created_by=user_id,
            remark=f"[Worker Note]: {remark_text}",
        )
        db.session.add(new_remark)

        # 3. Update the latest active session with this note (Optional/Traceability)
        active_session = TaskSession.query.filter_by(
            task_id=task_id, worker_id=user_id, status="active"
        ).first()

        if active_session:
            active_session.worker_remarks = remark_text

        db.session.commit()
        return APIResponse.respond({"message": "Remark synced to production log"}, 201)

    except Exception as e:
        db.session.rollback()
        print(f"Worker Remark Error: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/sku-allocation-details/<int:sku_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10, 4])  # Admin / Dev / Production Manager
def get_sku_allocation_details(user_id, user_role, sku_id):
    try:
        # 1. Fetch all production tasks for this specific SKU
        # We include 'worker' and 'ticket' to show full context in the hover popup
        tasks = (
            ProductionTask.query.filter_by(sku_id=sku_id)
            .options(
                joinedload(ProductionTask.worker), joinedload(ProductionTask.ticket)
            )
            .order_by(ProductionTask.created_at.desc())
            .all()
        )

        if not tasks:
            return APIResponse.respond([], 200)

        result = []
        for task in tasks:
            result.append(
                {
                    "task_id": task.id,
                    "worker_name": task.worker.name if task.worker else "Unknown",
                    "ticket_id": task.ticket_id,
                    "ticket_name": (
                        task.ticket.project_name if task.ticket else "General"
                    ),
                    "assigned_qty": task.assigned_qty,
                    "completed_qty": task.completed_qty or 0,
                    "status": task.status,
                    "assigned_date": task.created_at.strftime(
                        "%d %b, %Y"
                    ),  # e.g., 27 Feb, 2026
                    "is_active": task.status in ["assigned", "in_progress"],
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        print(f"Worker Remark Error: {str(e)}")
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route("/admin/karigar-productivity-report", methods=["GET"])
@check_jwt
@role_required([1, 2, 7])
def get_karigar_productivity_report(user_id, user_role):
    try:
        # Get optional filters from query params
        target_worker = request.args.get("worker_id")
        target_date = request.args.get("date")  # Format: YYYY-MM-DD

        # Core Query: Sum seconds and count tasks per worker per day
        query = db.session.query(
            User.name.label("karigar_name"),
            cast(TaskSession.start_time, Date).label("work_date"),
            func.sum(TaskSession.total_seconds).label("total_seconds"),
            func.count(func.distinct(TaskSession.task_id)).label("tasks_started"),
        ).join(User, TaskSession.worker_id == User.id)

        if target_worker:
            query = query.filter(User.id == target_worker)
        if target_date:
            query = query.filter(cast(TaskSession.start_time, Date) == target_date)

        # Group by Date and Worker
        report_data = (
            query.group_by("work_date", "karigar_name")
            .order_by(db.desc("work_date"))
            .all()
        )

        result = []
        for r in report_data:
            result.append(
                {
                    "karigar": r.karigar_name,
                    "date": r.work_date.isoformat(),
                    "tasks_count": r.tasks_started,
                    "total_seconds": r.total_seconds or 0,
                    "formatted_hours": helpers.format_seconds_to_hms(
                        r.total_seconds or 0
                    ),
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:

        return HDCoError.server_error(error=e)


@Production_Task_Routes.route(
    "/tv-production-summary", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_tv_dashboard_data(user_id, user_role):
    try:
        current_user = User.query.get(user_id)

        location = current_user.location if current_user else None

        # 1. Get Today's Boundary in IST (UTC + 5:30)
        utc_now = datetime.utcnow()
        now_ist = utc_now + timedelta(hours=5, minutes=30)
        today_start_ist = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
        today_start_utc = today_start_ist - timedelta(hours=5, minutes=30)

        # ---------------------------------------------------------
        # 1. BATCH: ASSIGNED (Waiting to start)
        # ---------------------------------------------------------
        assigned_query = (
            db.session.query(
                ProductionTask.id,
                User.name,
                Product.sku,
                ProductionTask.assigned_qty,
                Product.image_url,
            )
            .join(User, ProductionTask.worker_id == User.id)
            .join(Product, ProductionTask.sku_id == Product.id)
            .filter(ProductionTask.status == "assigned")
        )

        if location and location.lower() != "all":
            assigned_query = assigned_query.filter(User.location.ilike(f"%{location}%"))

        assigned_data = assigned_query.all()

        # ---------------------------------------------------------
        # 2. BATCH: IN PROGRESS (Optimized)
        # ---------------------------------------------------------
        # First get all active sessions
        in_progress_base_query = (
            db.session.query(
                ProductionTask.id,
                User.name,
                Product.sku,
                TaskSession.start_time,
                Product.image_url,
            )
            .join(TaskSession, ProductionTask.id == TaskSession.task_id)
            .join(User, ProductionTask.worker_id == User.id)
            .join(Product, ProductionTask.sku_id == Product.id)
            .filter(TaskSession.status == "active")
        )

        if location and location.lower() != "all":
            in_progress_base_query = in_progress_base_query.filter(
                User.location.ilike(f"%{location}%")
            )

        in_progress_query = in_progress_base_query.all()

        active_task_ids = [r.id for r in in_progress_query]

        # Bulk fetch accumulated seconds
        accumulated_map = {}
        if active_task_ids:
            acc_data = (
                db.session.query(
                    TaskSession.task_id, func.sum(TaskSession.total_seconds)
                )
                .filter(TaskSession.task_id.in_(active_task_ids))
                .group_by(TaskSession.task_id)
                .all()
            )
            accumulated_map = {r[0]: (r[1] or 0) for r in acc_data}

        in_progress_results = []
        for r in in_progress_query:
            st = r.start_time
            if isinstance(st, str):
                st = datetime.fromisoformat(st.replace("Z", ""))

            live_seconds = (utc_now - st).total_seconds()
            acc_seconds = accumulated_map.get(r.id, 0)
            total_seconds = int(acc_seconds + live_seconds)

            st_ist = st + timedelta(hours=5, minutes=30)

            in_progress_results.append(
                {
                    "id": r.id,
                    "worker": r.name,
                    "sku": r.sku,
                    "started_at": st_ist.strftime("%I:%M %p"),
                    "image": safe_image_url(r.image_url),
                    "total_effort_formatted": helpers.format_seconds_to_hms(
                        total_seconds
                    ),
                }
            )

        # ---------------------------------------------------------
        # 3. BATCH: COMPLETED TODAY (Optimized Filter)
        # ---------------------------------------------------------
        # We look for tasks where the status is 'completed' AND
        # the session actually ended today. Filtering BEFORE group_by is critical.
        completed_base_query = db.session.query(
            ProductionTask.id, 
            User.name, 
            Product.sku, 
            Product.image_url,
            func.max(TaskSession.end_time).label("finished_at"),
            func.sum(TaskSession.total_seconds).label("total_seconds")
        ).join(User, ProductionTask.worker_id == User.id)\
         .join(Product, ProductionTask.sku_id == Product.id)\
         .join(TaskSession, ProductionTask.id == TaskSession.task_id)\
         .filter(ProductionTask.status == 'completed')\
         .filter(TaskSession.end_time >= today_start_utc)
         
        if location and location.lower() != 'all':
            completed_base_query = completed_base_query.filter(User.location.ilike(f"%{location}%"))
            
        completed_data = completed_base_query\
         .group_by(ProductionTask.id, User.name, Product.sku, Product.image_url)\
         .order_by(func.max(TaskSession.end_time).desc()).all()

        response_payload = {
            "status": "success",
            "data": {
                "server_time": now_ist.strftime("%I:%M %p"),
                "assigned": [
                    {
                        "id": r[0],
                        "worker": r[1],
                        "sku": r[2],
                        "qty": r[3],
                        "image": safe_image_url(r[4]),
                    }
                    for r in assigned_data
                ],
                "in_progress": in_progress_results,
                "completed": []
            }
        }

        for r in completed_data:
            f_at = r.finished_at
            if f_at:
                if isinstance(f_at, str):
                    f_at = datetime.fromisoformat(f_at.replace("Z", ""))
                f_at = (f_at + timedelta(hours=5, minutes=30)).strftime("%I:%M %p")
            else:
                f_at = "Today"

            response_payload["data"]["completed"].append(
                {
                    "id": r.id,
                    "worker": r.name,
                    "sku": r.sku,
                    "image": safe_image_url(r.image_url),
                    "finished_at": f_at,
                    "total_effort_formatted": helpers.format_seconds_to_hms(
                        int(r.total_seconds or 0)
                    ),
                }
            )

        return jsonify(response_payload), 200

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route("/admin/export-productivity-excel", methods=["GET"])
def export_productivity_excel():
    try:
        start_date = request.args.get("start_date")
        end_date = request.args.get("end_date")

        # 1. Define the live seconds calculation (Handles 'active' tasks)
        live_seconds = case(
            (
                TaskSession.status == "active",
                func.extract("epoch", func.now() - TaskSession.start_time),
            ),
            else_=func.coalesce(TaskSession.total_seconds, 0),
        )

        # 2. Query the data
        query_results = (
            db.session.query(
                User.name.label("Worker Name"),
                cast(TaskSession.start_time, Date).label("Work Date"),
                func.count(func.distinct(TaskSession.task_id)).label("Tasks Count"),
                func.sum(live_seconds).label("total_secs"),
            )
            .join(User, TaskSession.worker_id == User.id)
            .filter(cast(TaskSession.start_time, Date).between(start_date, end_date))
            .group_by("Work Date", "Worker Name")
            .order_by("Work Date")
            .all()
        )

        # 3. Process data into a List of Dicts for Pandas
        data = []
        for r in query_results:
            # Calculate hours from the result object using dot notation
            # Note: SQLAlchemy labels with spaces usually become underscores or stay as is
            # depending on the driver, but dot notation is the safest.
            total_secs = r.total_secs or 0
            hours = round(total_secs / 3600, 2)

            data.append(
                {
                    "Worker Name": r[0],  # Access by index 0 (Worker Name)
                    "Date": r[1],  # Access by index 1 (Work Date)
                    "Tasks Completed": r[2],  # Access by index 2 (Tasks Count)
                    "Total Hours": hours,
                    "Status": "Shift Complete" if hours >= 8 else "Short Hours",
                }
            )

        # 4. Create Excel file in memory
        df = pd.DataFrame(data)
        output = BytesIO()
        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="Productivity_Report")

        output.seek(0)

        # 5. Send file to browser
        filename = f"Productivity_Report_{start_date}_to_{end_date}.xlsx"
        return send_file(
            output,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/sku-efficiency-benchmark/<int:sku_id>", methods=["GET"], strict_slashes=False
)
def get_sku_efficiency_benchmark(sku_id):
    try:
        # We calculate the average time it takes for 1 unit (1 / units_per_second)
        # Using the data from ProductionTask and TaskSession
        efficiency_data = (
            db.session.query(
                User.name.label("worker_name"),
                # Average of (total_seconds / completed_qty) gives us "Seconds per Unit"
                func.avg(TaskSession.total_seconds / ProductionTask.assigned_qty).label(
                    "seconds_per_unit"
                ),
            )
            .join(ProductionTask, ProductionTask.id == TaskSession.task_id)
            .join(User, ProductionTask.worker_id == User.id)
            .filter(
                ProductionTask.sku_id == sku_id,
                ProductionTask.status == "completed",
                ProductionTask.assigned_qty > 0,
                TaskSession.total_seconds > 0,
            )
            .group_by(User.id, User.name)
            .order_by(
                func.avg(TaskSession.total_seconds / ProductionTask.assigned_qty).asc()
            )
            .all()
        )

        rankings = []
        for row in efficiency_data:
            sec_per_unit = float(row.seconds_per_unit)

            rankings.append(
                {
                    "worker": row.worker_name,
                    "seconds_per_unit": round(sec_per_unit, 2),
                    "formatted_time_per_unit": helpers.format_seconds_to_hms(
                        int(sec_per_unit)
                    ),
                    "units_per_hour": round(3600 / sec_per_unit, 2),
                }
            )

        return (
            jsonify(
                {
                    "status": "success",
                    "sku_id": sku_id,
                    "benchmark_qty": 1,
                    "best_option": rankings[0] if rankings else None,
                    "rankings": rankings,
                }
            ),
            200,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route("/sku-completion-analysis", methods=["GET"])
def get_sku_completion_analysis():
    try:
        # We want to see all COMPLETED tasks grouped by SKU
        # Joining Tasks -> Sessions -> Users (to get department)
        query = (
            db.session.query(
                Product.sku.label("sku_code"),
                User.name.label("worker_name"),
                User.department.label("department"),
                TaskSession.total_seconds,
                ProductionTask.assigned_qty,
            )
            .join(TaskSession, ProductionTask.id == TaskSession.task_id)
            .join(User, ProductionTask.worker_id == User.id)
            .join(Product, ProductionTask.sku_id == Product.id)
            .filter(ProductionTask.status == "completed")
            .all()
        )

        # Grouping in Python for the UI
        analysis = {}
        for r in query:
            if r.sku_code not in analysis:
                analysis[r.sku_code] = {
                    "sku": r.sku_code,
                    "departments": {
                        "Embroidery": [],
                        "Stitching": [],
                        "Handladies": [],
                    },
                    "total_time": 0,
                }

            entry = {
                "worker": r.worker_name,
                "time": helpers.format_seconds_to_hms(
                    r.total_seconds or 0
                ),  # Safety here
                "seconds": r.total_seconds or 0,  # Safety here
                "qty": r.assigned_qty or 0,  # Safety here
            }

            if r.department in analysis[r.sku_code]["departments"]:
                analysis[r.sku_code]["departments"][r.department].append(entry)
                # Use (r.total_seconds or 0) to handle NoneType values safely
                analysis[r.sku_code]["total_time"] += r.total_seconds or 0

        return jsonify({"status": "success", "data": list(analysis.values())}), 200

    except Exception as e:

        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/admin/manage-task/<int:task_id>",
    methods=["PATCH", "DELETE"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 4, 7, 10])  # Restricted to Admin/Management roles
def admin_manage_task(user_id, user_role, task_id):
    try:
        # 1. Fetch the target task
        task = db.session.get(ProductionTask, task_id)
        if not task:
            return APIResponse.respond({"error": "Task not found"}, 404)

        # 🗑️ HANDLE DELETE REQUEST
        if request.method == "DELETE":
            # Delete child sessions first to satisfy Foreign Key constraints
            TaskSession.query.filter_by(task_id=task_id).delete()
            # Delete the parent task
            db.session.delete(task)
            db.session.commit()
            return APIResponse.respond(
                {
                    "status": "success",
                    "message": f"Task {task_id} and all related history deleted successfully.",
                },
                200,
            )

        # 📝 HANDLE PATCH REQUEST (Update Qty or Status)
        if request.method == "PATCH":
            data = request.get_json()
            new_status = data.get("status")
            new_assigned_qty = data.get("assigned_qty")
            new_completed_qty = data.get("completed_qty")

            # Update Quantities if provided (with basic type validation)
            if new_assigned_qty is not None:
                task.assigned_qty = int(new_assigned_qty)

            if new_completed_qty is not None:
                task.completed_qty = int(new_completed_qty)

            batch_completion_link_id = None
            # Handle Status Change & Session Management
            if new_status and new_status != task.status:
                now = datetime.utcnow()

                # If an Admin forces a status change, we must close any "active" sessions
                if new_status in ["completed", "paused", "raised"]:
                    active_session = TaskSession.query.filter_by(
                        task_id=task_id, status="active"
                    ).first()
                    if active_session:
                        active_session.status = (
                            "completed" if new_status == "completed" else "paused"
                        )
                        active_session.end_time = now
                        # Calculate time elapsed before closing
                        duration = now - active_session.start_time
                        active_session.total_seconds = int(duration.total_seconds())

                    # If admin completes task, perform finalization logic (mirror worker route)
                    if new_status == "completed":
                        # Ensure the quantity is transferred
                        task.completed_qty = task.assigned_qty

                        # Auto-heal mfg_link_id if missing
                        if not task.mfg_link_id and task.ticket_id and task.sku_id:
                            matched_link = ManufacturingTicketLink.query.filter_by(
                                ticket_id=task.ticket_id, sku_id=task.sku_id
                            ).first()
                            if matched_link:
                                task.mfg_link_id = matched_link.id

                        if task.mfg_link_id:
                            link = db.session.get(
                                ManufacturingTicketLink, task.mfg_link_id
                            )

                            if link:
                                if task.flow_type == "parallel" or task.is_last_stage:
                                    # Add this worker's work to the total dashboard qty
                                    link.completed_qty = (
                                        link.completed_qty or 0
                                    ) + task.completed_qty

                                # Auto-check production complete and trigger email notification
                                is_complete = check_and_trigger_production_completion(link, triggering_task_id=task.id)
                                if is_complete:
                                    batch_completion_link_id = link.id

                        if task.work_type == "qc_rework":
                            qc_line = (
                                ProductionQcLine.query.filter(
                                    db.or_(
                                        ProductionQcLine.component_id == task.sku_id,
                                        ProductionQcLine.product_id == task.sku_id,
                                    ),
                                    ProductionQcLine.status.in_(
                                        ["open", "rework_created"]
                                    ),
                                    ProductionQcLine.action_required == "rework",
                                )
                                .order_by(ProductionQcLine.created_at.asc())
                                .first()
                            )
                            if qc_line:
                                qc_line.status = "completed"

                # If Admin changes status to in_progress, start the session
                elif new_status == "in_progress" and task.worker_id:
                    # First, pause any other active sessions for this worker
                    active_sessions = TaskSession.query.filter_by(
                        worker_id=task.worker_id, status="active"
                    ).all()
                    for old_session in active_sessions:
                        old_session.status = "paused"
                        old_session.end_time = now
                        duration = now - old_session.start_time
                        old_session.total_seconds = int(duration.total_seconds())

                    # Start new session for this task and worker
                    existing_active = TaskSession.query.filter_by(
                        task_id=task_id, worker_id=task.worker_id, status="active"
                    ).first()
                    if not existing_active:
                        db.session.add(
                            TaskSession(
                                task_id=task_id,
                                worker_id=task.worker_id,
                                start_time=now,
                                status="active",
                            )
                        )

                task.status = new_status

            db.session.commit()

            # Trigger email after successful commit so background thread sees committed data
            if batch_completion_link_id:
                send_production_completed_email_async(batch_completion_link_id, task_id)
            return APIResponse.respond(
                {
                    "status": "success",
                    "message": "Task updated successfully",
                    "data": {
                        "id": task.id,
                        "status": task.status,
                        "assigned_qty": task.assigned_qty,
                        "completed_qty": task.completed_qty,
                    },
                },
                200,
            )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)




@Production_Task_Routes.route(
    "/admin/replace-worker/<int:task_id>",
    methods=["PATCH"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def admin_replace_worker(user_id, user_role, task_id):
    """Replace the assigned worker for a production task.
    No progress: simple worker_id swap.
    Partial progress: old task flagged is_replaced=True, new task created with remaining qty.
    """
    try:
        task = db.session.get(ProductionTask, task_id)
        if not task:
            return APIResponse.respond({"error": "Task not found"}, 404)

        data = request.get_json()
        new_worker_id = data.get("new_worker_id")
        if not new_worker_id:
            return APIResponse.respond({"error": "new_worker_id is required"}, 400)

        new_worker = db.session.get(User, new_worker_id)
        if not new_worker:
            return APIResponse.respond({"error": "New worker not found"}, 404)

        now = datetime.utcnow()

        if task.status == "assigned" and (task.completed_qty or 0) == 0:
            task.worker_id = new_worker_id
            db.session.commit()
            return APIResponse.respond(
                {"status": "success", "message": f"Worker updated to {new_worker.name}"},
                200,
            )

        active_session = TaskSession.query.filter_by(task_id=task_id, status="active").first()
        if active_session:
            active_session.status = "paused"
            active_session.end_time = now
            duration = now - active_session.start_time
            active_session.total_seconds = int(duration.total_seconds())
            task.status = "paused"

        task.is_replaced = True
        task.replaced_at = now

        remaining_qty = max((task.assigned_qty or 0) - (task.completed_qty or 0), 0)

        new_task = ProductionTask(
            mfg_link_id=task.mfg_link_id,
            ticket_id=task.ticket_id,
            sku_id=task.sku_id,
            worker_id=new_worker_id,
            assigned_qty=remaining_qty if remaining_qty > 0 else task.assigned_qty,
            completed_qty=0,
            status="assigned",
            priority=task.priority,
            work_type=task.work_type,
            flow_type=task.flow_type,
            group_id=task.group_id,
            step_number=task.step_number,
            is_last_stage=task.is_last_stage,
            is_replaced=False,
        )
        db.session.add(new_task)
        db.session.commit()

        return APIResponse.respond(
            {
                "status": "success",
                "message": f"Worker replaced with {new_worker.name}. Old progress preserved.",
                "new_task_id": new_task.id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/admin/convert-to-sequential/<int:task_id>",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def admin_convert_to_sequential(user_id, user_role, task_id):
    """
    Convert a normal/parallel task (in any state: pending, in_progress, paused, completed)
    to a sequential flow or add additional sequential worker steps to an existing sequential flow.
    Preserves same mfg_link_id for all newly created worker tasks.
    """
    try:
        task = db.session.get(ProductionTask, task_id)
        if not task:
            return APIResponse.respond({"error": "Task not found"}, 404)

        data = request.get_json() or {}
        worker_ids = data.get("worker_ids", [])
        if not worker_ids or not isinstance(worker_ids, list):
            return APIResponse.respond({"error": "worker_ids list is required"}, 400)

        # 1. Determine group_id and current max step number
        if task.flow_type == "sequential" and task.group_id:
            group_id = task.group_id
            existing_tasks = ProductionTask.query.filter_by(group_id=group_id).all()
            max_step = max([t.step_number or 1 for t in existing_tasks], default=1)
            # Set all existing tasks in group to is_last_stage = False
            for t in existing_tasks:
                t.is_last_stage = False
        else:
            # Converting a parallel/normal task to sequential
            group_id = str(task.id)
            task.flow_type = "sequential"
            task.group_id = group_id
            task.step_number = 1
            task.is_last_stage = False
            max_step = 1

        # 2. Create new sequential worker tasks
        created_tasks = []
        for idx, w_id in enumerate(worker_ids):
            worker_obj = db.session.get(User, w_id)
            if not worker_obj:
                continue

            step_num = max_step + idx + 1
            is_last = (idx == len(worker_ids) - 1)

            new_task = ProductionTask(
                mfg_link_id=task.mfg_link_id,  # Requirement: use the same mfg_link_id for all new workers
                ticket_id=task.ticket_id,
                sku_id=task.sku_id,
                worker_id=w_id,
                assigned_qty=task.assigned_qty,
                completed_qty=0,
                status="assigned",
                priority=task.priority,
                work_type=task.work_type,
                flow_type="sequential",
                group_id=group_id,
                step_number=step_num,
                is_last_stage=is_last,
                is_replaced=False,
            )
            db.session.add(new_task)
            created_tasks.append(new_task)

        db.session.commit()

        return APIResponse.respond(
            {
                "status": "success",
                "message": f"Successfully converted task to sequential and added {len(created_tasks)} worker(s).",
                "group_id": group_id,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/worker/update-progress-qty/<int:task_id>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def update_progress_qty(user_id, user_role, task_id):

    try:

        data = request.get_json()

        progress_qty = data.get("progress_qty")

        # =====================================================
        # VALIDATE INPUT
        # =====================================================

        if progress_qty is None:
            return APIResponse.respond({"error": "Progress qty required"}, 400)

        try:
            progress_qty = int(progress_qty)
        except:
            return APIResponse.respond({"error": "Progress qty must be number"}, 400)

        # =====================================================
        # FETCH TASK
        # =====================================================

        task = db.session.get(ProductionTask, task_id)

        if not task or task.worker_id != user_id:
            return APIResponse.respond({"error": "Task not found"}, 404)

        # =====================================================
        # VALIDATIONS
        # =====================================================

        if progress_qty < 0:
            return APIResponse.respond({"error": "Qty cannot be negative"}, 400)

        if progress_qty > (task.assigned_qty or 0):
            return APIResponse.respond({"error": "Qty exceeds assigned quantity"}, 400)

        # Prevent rollback
        if progress_qty < (task.completed_qty or 0):
            return APIResponse.respond({"error": "Qty cannot decrease"}, 400)

        # =====================================================
        # UPDATE PROGRESS
        # =====================================================

        task.completed_qty = progress_qty

        db.session.commit()

        return APIResponse.respond(
            {"message": "Progress updated", "completed_qty": task.completed_qty}, 200
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/worker-dashboard", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def worker_dashboard(user_id, user_role):

    try:

        worker_id = request.args.get("worker_id", type=int)

        from_date = request.args.get("from_date")
        to_date = request.args.get("to_date")

        if not worker_id:
            return APIResponse.respond({"error": "worker_id required"}, 400)

        if not from_date or not to_date:
            return APIResponse.respond({"error": "from_date and to_date required"}, 400)

        from_date = datetime.strptime(from_date, "%Y-%m-%d")

        to_date = datetime.strptime(to_date, "%Y-%m-%d") + timedelta(days=1)

        from_date_utc = from_date - timedelta(hours=5, minutes=30)
        to_date_utc = to_date - timedelta(hours=5, minutes=30)

        worker = db.session.get(User, worker_id)

        if not worker:
            return APIResponse.respond({"error": "Worker not found"}, 404)

        # --------------------------------------------------
        # FETCH SESSIONS
        # --------------------------------------------------
        sessions = TaskSession.query.filter(
            TaskSession.worker_id == worker_id,
            TaskSession.start_time >= from_date_utc,
            TaskSession.start_time < to_date_utc,
        ).all()

        # Group by IST date
        daily_groups = (
            {}
        )  # maps d_str -> {"first_start": datetime, "last_end": datetime, "worked_seconds": float, "has_active": bool}
        now_utc = datetime.utcnow()

        for s in sessions:
            # Shift to IST day
            ist_start = s.start_time + timedelta(hours=5, minutes=30)
            d_str = ist_start.strftime("%Y-%m-%d")

            # Calculate duration
            if s.status == "active" or s.end_time is None:
                duration = (now_utc - s.start_time).total_seconds()
                if duration < 0:
                    duration = 0
                is_active = True
            else:
                duration = s.total_seconds or 0
                is_active = False

            if d_str not in daily_groups:
                daily_groups[d_str] = {
                    "first_start": s.start_time,
                    "last_end": s.end_time if not is_active else None,
                    "worked_seconds": duration,
                    "has_active": is_active,
                }
            else:
                group = daily_groups[d_str]
                if s.start_time < group["first_start"]:
                    group["first_start"] = s.start_time

                if is_active:
                    group["has_active"] = True
                    group["last_end"] = None
                elif not group["has_active"]:
                    if s.end_time and (
                        group["last_end"] is None or s.end_time > group["last_end"]
                    ):
                        group["last_end"] = s.end_time

                group["worked_seconds"] += duration

        # --------------------------------------------------
        # GENERATE ALL DATES SEQUENTIALLY
        # --------------------------------------------------
        actual_end_date = to_date - timedelta(days=1)
        delta_days = (actual_end_date - from_date).days + 1

        daily_timesheet = []
        daily_hours_chart = []

        sla_met_days = 0
        sla_missed_days = 0

        for i in range(delta_days):
            d = from_date + timedelta(days=i)
            d_str = d.strftime("%Y-%m-%d")
            group = daily_groups.get(d_str)

            if group:
                worked_seconds = int(group["worked_seconds"])
                worked_hours = round(worked_seconds / 3600, 2)
                first_start = (
                    group["first_start"].strftime("%Y-%m-%dT%H:%M:%SZ")
                    if group["first_start"]
                    else None
                )

                if group["has_active"]:
                    last_end = None
                else:
                    last_end = (
                        group["last_end"].strftime("%Y-%m-%dT%H:%M:%SZ")
                        if group["last_end"]
                        else None
                    )

                sla_status = "met" if worked_seconds >= 28800 else "missed"

                if sla_status == "met":
                    sla_met_days += 1
                else:
                    sla_missed_days += 1
            else:
                worked_seconds = 0
                worked_hours = 0.0
                first_start = None
                last_end = None
                sla_status = "absent"

            daily_timesheet.append(
                {
                    "date": d_str,
                    "first_start": first_start,
                    "last_end": last_end,
                    "worked_seconds": worked_seconds,
                    "worked_hours": worked_hours,
                    "sla_status": sla_status,
                }
            )

            daily_hours_chart.append({"date": d_str, "hours": worked_hours})

        total_seconds = int(sum(day["worked_seconds"] for day in daily_timesheet))

        # --------------------------------------------------
        # TASK STATS
        # --------------------------------------------------

        tasks = ProductionTask.query.filter(
            ProductionTask.worker_id == worker_id,
            ProductionTask.created_at >= from_date_utc,
            ProductionTask.created_at < to_date_utc,
        ).all()

        tasks_completed = len([x for x in tasks if x.status == "completed"])

        assigned_qty = sum(x.assigned_qty or 0 for x in tasks)

        completed_qty = sum(x.completed_qty or 0 for x in tasks)

        # --------------------------------------------------
        # PRODUCTIVITY
        # --------------------------------------------------

        units_per_hour = 0

        if total_seconds > 0:
            units_per_hour = round(completed_qty / (total_seconds / 3600), 2)

        # --------------------------------------------------
        # TASK HISTORY
        # --------------------------------------------------

        task_history = []

        for task in tasks:

            task_seconds = (
                db.session.query(func.sum(TaskSession.total_seconds))
                .filter(TaskSession.task_id == task.id)
                .scalar()
            ) or 0

            task_history.append(
                {
                    "task_id": task.id,
                    "ticket_id": task.ticket_id,
                    "sku_id": task.sku_id,
                    "sku_code": task.sku.sku if task.sku else None,
                    "product_name": task.sku.name if task.sku else None,
                    "assigned_qty": task.assigned_qty,
                    "completed_qty": task.completed_qty,
                    "status": task.status,
                    "time_spent_seconds": task_seconds,
                    "created_at": (
                        task.created_at.strftime("%Y-%m-%dT%H:%M:%S+05:30")
                        if task.created_at
                        else None
                    ),
                }
            )

        # --------------------------------------------------
        # RESPONSE
        # --------------------------------------------------

        return APIResponse.respond(
            {
                "summary": {
                    "worker_id": worker.id,
                    "worker_name": worker.name,
                    "total_seconds": total_seconds,
                    "total_hours": round(total_seconds / 3600, 2),
                    "tasks_completed": tasks_completed,
                    "assigned_qty": assigned_qty,
                    "completed_qty": completed_qty,
                    "units_per_hour": units_per_hour,
                    "sla_hours": 8,
                    "sla_met_days": sla_met_days,
                    "sla_missed_days": sla_missed_days,
                },
                # Timesheet shows newest first (descending)
                "daily_timesheet": list(reversed(daily_timesheet)),
                "task_history": task_history,
                "charts": {
                    # Chart shows oldest first (ascending chronological)
                    "daily_hours": daily_hours_chart
                },
            },
            200,
        )

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)


@Production_Task_Routes.route(
    "/worker-performance-summary", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 13])
def worker_performance_summary(user_id, user_role):

    try:

        from_date = request.args.get("from_date")
        to_date = request.args.get("to_date")

        if not from_date or not to_date:

            return APIResponse.respond({"error": "from_date and to_date required"}, 400)

        from_date = datetime.strptime(from_date, "%Y-%m-%d")

        to_date = datetime.strptime(to_date, "%Y-%m-%d") + timedelta(days=1)

        from_date_utc = from_date - timedelta(hours=5, minutes=30)
        to_date_utc = to_date - timedelta(hours=5, minutes=30)

        # ==========================================
        # GET ALL WORKERS WHO HAVE SESSIONS
        # ==========================================

        workers = (
            db.session.query(User.id, User.name)
            .join(TaskSession, TaskSession.worker_id == User.id)
            .filter(
                TaskSession.start_time >= from_date_utc,
                TaskSession.start_time < to_date_utc,
            )
            .distinct()
            .all()
        )

        # ==========================================
        # FETCH ALL SESSIONS IN RANGE TO PROCESS
        # ==========================================
        sessions = TaskSession.query.filter(
            TaskSession.start_time >= from_date_utc,
            TaskSession.start_time < to_date_utc,
        ).all()

        from collections import defaultdict

        worker_sessions = defaultdict(list)
        for s in sessions:
            worker_sessions[s.worker_id].append(s)

        results = []
        now_utc = datetime.utcnow()

        for worker in workers:

            # Shift each session start time to IST, compute duration, group by IST date
            daily_seconds = defaultdict(float)
            for s in worker_sessions[worker.id]:
                ist_start = s.start_time + timedelta(hours=5, minutes=30)
                d_str = ist_start.strftime("%Y-%m-%d")

                if s.status == "active" or s.end_time is None:
                    duration = (now_utc - s.start_time).total_seconds()
                    if duration < 0:
                        duration = 0
                else:
                    duration = s.total_seconds or 0

                daily_seconds[d_str] += duration

            total_seconds = int(sum(daily_seconds.values()))
            total_hours = round(total_seconds / 3600, 2)
            working_days = len(daily_seconds)
            avg_hours_per_day = (
                round(total_hours / working_days, 2) if working_days else 0
            )

            sla_met_days = sum(
                1 for seconds in daily_seconds.values() if seconds >= 28800
            )
            sla_missed_days = working_days - sla_met_days

            # ======================================
            # COMPLETED TASKS
            # ======================================

            tasks_completed = ProductionTask.query.filter(
                ProductionTask.worker_id == worker.id,
                ProductionTask.status == "completed",
                ProductionTask.created_at >= from_date_utc,
                ProductionTask.created_at < to_date_utc,
            ).count()

            # ======================================
            # UNITS PRODUCED
            # ======================================

            units_produced = (
                db.session.query(func.sum(ProductionTask.completed_qty))
                .filter(
                    ProductionTask.worker_id == worker.id,
                    ProductionTask.created_at >= from_date_utc,
                    ProductionTask.created_at < to_date_utc,
                )
                .scalar()
            ) or 0

            # ======================================
            # PRODUCTIVITY
            # ======================================

            units_per_hour = 0

            if total_seconds > 0:

                units_per_hour = round(units_produced / (total_seconds / 3600), 2)

            results.append(
                {
                    "worker_id": worker.id,
                    "worker_name": worker.name,
                    "total_hours": total_hours,
                    "total_seconds": total_seconds,
                    "working_days": working_days,
                    "avg_hours_per_day": avg_hours_per_day,
                    "tasks_completed": tasks_completed,
                    "units_produced": units_produced,
                    "units_per_hour": units_per_hour,
                    "sla_met_days": sla_met_days,
                    "sla_missed_days": sla_missed_days,
                    "sla_percentage": (
                        round((sla_met_days / working_days) * 100, 2)
                        if working_days
                        else 0
                    ),
                }
            )

        # ==========================================
        # SORT BEST TO WORST
        # Compound key sorting:
        # 1. sla_percentage (descending)
        # 2. working_days (descending)
        # 3. total_hours (descending)
        # ==========================================

        results.sort(
            key=lambda x: (x["sla_percentage"], x["working_days"], x["total_hours"]),
            reverse=True,
        )

        return APIResponse.respond({"workers": results}, 200)

    except Exception as e:

        db.session.rollback()

        return HDCoError.server_error(rollback_db=True, error=e)
