from unicodedata import name

from core.models.user.user import User
from core import db
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, current_app, has_request_context, request
import threading
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json
import os
from core.libs import helpers
from core.models.procurement.gate_entry_point import GateEntry
from sqlalchemy import func, or_, and_, exists
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from datetime import date, datetime
from core.models.procurement.po_invoice import PoInvoice
from core.models.procurement.mr import MR
from core.libs.helpers import send_warehouse_email
import core.libs.helpers as helpers

from sqlalchemy.orm import joinedload
from dateutil import parser

gate_entry_resource = Blueprint("gate_entry_resource", __name__)
from core.models.procurement.sku_bifurcation import SkuBifurcation
from core.models.product import Product
from core.models.procurement.po_invoice import PoInvoice
from core.models.procurement.mr import MR

from core.models.procurement.QC_Batch import (
    QCBatch,
    QCBatchItem,
    QCWorkerSession,
    QCWorkerStatus,
)

from core.models.procurement.job_work import JobWork
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation


# on gate entry staus recived

# on invoice and challn uploded status pending_verification

# on checked physical invocie and is_grn_required = false than go to invocie tab staus = invocie_pending
# on checked physical invocie and is_grn_required = false and is not challn_flow than need to


def get_duration_text(start, end=None):
    """Safely calculates duration between two timestamps."""
    if not start:
        return "N/A"

    # Use current time if process is still in this stage
    finish_time = end if end else helpers.get_ist_now()

    try:
        # 1. Convert Start to Datetime if it's a string
        if isinstance(start, str):
            # Handles formats like '2026-03-21 11:33:52' or ISO strings
            start = datetime.fromisoformat(start.replace("Z", "").split("+")[0])

        # 2. Convert Finish to Datetime if it's a string
        if isinstance(finish_time, str):
            finish_time = datetime.fromisoformat(
                finish_time.replace("Z", "").split("+")[0]
            )

        # 3. Perform Math
        delta = finish_time - start
        total_seconds = int(delta.total_seconds())

        if total_seconds < 0:
            return "0m"
        if total_seconds < 3600:
            return f"{total_seconds // 60}m"
        if total_seconds < 86400:
            return f"{total_seconds // 3600}h {(total_seconds % 3600) // 60}m"
        return f"{total_seconds // 86400}d"
    except Exception as e:
        print(f"Timing Error: {e}")
        return "Error"


def sync_gate_entry_status(entry, user_id):
    """
    Recalculates and updates the status of a Gate Entry based on its current fields.
    Also handles EMAIL triggers for procurement flows.
    """
    from core.models.procurement.po_invoice import PoInvoice
    from core.models.procurement.mr import MR
    from core.models.user.user import User

    has_challan = (
        db.session.query(PoInvoice.id)
        .filter_by(gate_entry_id=entry.id, is_challan=True)
        .first()
        is not None
    )
    has_invoice = (
        db.session.query(PoInvoice.id)
        .filter_by(gate_entry_id=entry.id, is_challan=False)
        .first()
        is not None
    )
    is_challan = (has_challan and not has_invoice) or bool(
        entry.is_challan_flow and not has_invoice
    )

    old_status = entry.status

    if entry.process_type in ["document", "free_sample"]:
        entry.status = "closed"

    elif entry.process_type in [
        "purchase_goods",
        "job_work",
        "Service & Expense",
        "cash_purchase_unregistered",
    ]:
        if entry.process_type == "job_work" and entry.is_inward == False:
            entry.status = "closed"
            entry.is_physical_invoice_checked = True
            if not entry.physical_invoice_checked_at:
                entry.physical_invoice_checked_at = helpers.get_ist_now()
                entry.physical_invoice_checked_by = user_id

        # Check for Purchase Booking (Highest priority/Final step)
        elif entry.purchase_booking_number and entry.purchase_booking_number.strip():
            entry.status = "closed"

        # 🚨 Enforce Parcel / Invoice Identification: must be verified first!
        elif not entry.is_physical_invoice_checked:
            entry.status = "pending_verification"

        # Preserve active QC review or rejection statuses
        elif entry.status in ["qc_review_pending", "qc_rejected"]:
            pass

        # Check for GRN (Middle step - only after physical invoice is checked)
        elif entry.grn_number and entry.grn_number.strip():
            is_grn_skipped = "grn-skipped" in (entry.grn_number or "").lower()
            if (
                entry.is_qc_required is False
                and entry.material_type
                and not entry.is_received_by_owner
            ):
                entry.status = "pending_receipt_approval"
            elif entry.is_qc_required is False:
                entry.status = "pending_pb"
            elif entry.is_qc_required is True:
                if not entry.qc_completed:
                    if entry.status != "qc_receipient_pending":
                        entry.status = "grn_done"
                else:
                    # QC is completed!
                    completed_batches = [
                        b for b in (entry.qc_batches or []) if b.status == "completed"
                    ]
                    all_received = (
                        all(b.is_received_by_owner for b in completed_batches)
                        if completed_batches
                        else bool(entry.is_received_by_owner)
                    )
                    if not all_received:
                        entry.status = "qc_receipient_pending"
                    elif is_challan:
                        entry.status = "invoice_pending"
                    else:
                        entry.status = "pending_pb"
            elif is_challan:
                entry.status = "invoice_pending"
            elif entry.grn_number == "Not Required" or is_grn_skipped:
                entry.status = "pending_pb"
            else:
                entry.status = "grn_done"

        # Check for Physical Verification (Initial step)
        elif entry.is_physical_invoice_checked:
            if is_challan:
                entry.status = "processed"
            elif entry.is_grn_required:
                entry.status = "pending_grn"
            else:
                entry.status = "pending_pb"

        # Default fallback
        else:
            entry.status = "pending_verification"

    # --- SYNC STATUS TO LINKED MR_DELIVERY_TIMELINE ---
    try:
        from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline

        linked_dts = MRDeliveryTimeline.query.filter(
            (MRDeliveryTimeline.gate_entry_id == entry.id)
            | (
                (MRDeliveryTimeline.gate_entry_no == entry.gate_entry_no)
                & (MRDeliveryTimeline.gate_entry_no.isnot(None))
            )
        ).all()
        for l_dt in linked_dts:
            if entry.status == "closed" or entry.purchase_booking_number:
                l_dt.status = "Closed"
            elif entry.status in ["qc_review_pending", "qc_receipient_pending"]:
                l_dt.status = "QC Pending"
            elif entry.status in [
                "received",
                "pending_verification",
                "pending_grn",
                "pending_pb",
                "grn_done",
                "processed",
            ]:
                if l_dt.status != "Closed":
                    l_dt.status = "Inward Received"
    except Exception as e:
        print(f"Error syncing gate entry status to delivery timeline: {e}")

    # --- EMAIL TRIGGER LOGIC ---
    if entry.status != old_status:
        procurement_types = [
            "purchase_goods",
            "job_work",
            "Service & Expense",
            "cash_purchase_unregistered",
        ]
        if entry.process_type in procurement_types and entry.po_number:
            linked_mr = MR.query.filter_by(po_number=entry.po_number).first()
            owner_email = None
            if linked_mr:
                owner = User.get_by_id(linked_mr.owner)
                owner_email = owner.email if owner else None

            updater = User.get_by_id(user_id)
            updater_email = updater.email if updater else None

            accounts_team = [
                "inder@hairdramacompany.com",
                "abhishek.chavda@hairdramacompany.com",
            ]
            grn_team = [
                "abhishek.chavda@hairdramacompany.com",
                "warehouse.ahmd@hairdramacompany.com",
            ]

            recipients = []
            mail_subject = f"Gate Entry Update: PO {entry.po_number} is {entry.status.replace('_', ' ').upper()}"

            if entry.status == "closed":
                if owner_email:
                    recipients.append(owner_email)
            elif entry.status in ["grn_done", "pending_pb"]:
                if owner_email:
                    recipients.append(owner_email)
                recipients.extend(accounts_team)
            elif entry.status == "processed" and entry.is_grn_required:
                recipients.extend(grn_team)
            elif entry.status == "pending_verification":
                if owner_email:
                    recipients.append(owner_email)
                recipients.append("abhishek.chavda@hairdramacompany.com")

            if updater_email:
                recipients.append(updater_email)

            if recipients:
                unique_recipients = list(set(recipients))
                updater_name = updater.email if updater else "System"

                email_attachments = None

                if entry.status == "pending_verification":
                    # Fetch PR IDs if possible
                    pr_ids = []
                    if linked_mr:
                        from core.models.procurement.sku_pr_bifurcation import (
                            SkuPRBifurcation,
                        )

                        spbs = SkuPRBifurcation.query.filter_by(mrid=linked_mr.id).all()
                        pr_ids = list(set([str(s.prid) for s in spbs if s.prid]))

                    html_content = generate_gate_entry_received_html(
                        entry, updater_name, linked_mr, pr_ids
                    )
                    mail_subject = (
                        f"Gate Entry Materials Received against PO: {entry.po_number}"
                    )

                    # Fetch attachments physically
                    if entry.po_invoices:
                        import requests
                        from core.libs.azure_blob import get_sas_url

                        email_attachments = []
                        for inv in entry.po_invoices:
                            if inv.file_url:
                                try:
                                    sas_url = get_sas_url(inv.file_url, expiry_hours=1)
                                    resp = requests.get(sas_url, timeout=10)
                                    if resp.status_code == 200:
                                        content_type = resp.headers.get(
                                            "content-type", "application/octet-stream"
                                        )

                                        # Ensure filename extension matches the actual file_url extension
                                        import os

                                        actual_ext = (
                                            os.path.splitext(inv.file_url)[1]
                                            if inv.file_url
                                            else ""
                                        )
                                        filename = (
                                            inv.file_name or f"attachment_{inv.id}"
                                        )
                                        name_base, name_ext = os.path.splitext(filename)
                                        if (
                                            actual_ext
                                            and name_ext.lower() != actual_ext.lower()
                                        ):
                                            filename = f"{name_base}{actual_ext}"

                                        email_attachments.append(
                                            {
                                                "filename": filename,
                                                "content_type": content_type,
                                                "data": resp.content,
                                            }
                                        )
                                    else:
                                        print(
                                            f"Failed to download attachment {inv.file_name}: {resp.status_code} - URL: {sas_url}"
                                        )
                                except Exception as e:
                                    print(
                                        f"Error downloading attachment {inv.file_name}: {e}"
                                    )
                else:
                    html_content = generate_gate_status_html(entry, updater_name)

                send_warehouse_email(
                    subject=mail_subject,
                    recipients=unique_recipients,
                    html=html_content,
                    attachments=email_attachments,
                )


def get_pending_approval_details(entry):
    """
    Returns structured info about which owner needs to approve the mail
    for this Gate Entry, their email, role, and the current approval state.
    """
    if not entry:
        return None

    # Determine approver persona based on location and material_type
    approver_name = "Drashty (Warehouse)"
    approver_email = "sabina.shaikh@hairdramacompany.com"
    approver_role = "Warehouse Inward Confirmation"

    if entry.location == "Delhi":
        approver_name = "Veerendra Kumar (Delhi)"
        approver_email = "veerendra.kumar@hairdramacompany.com"
        approver_role = "Delhi Operations Inward Confirmation"
    elif entry.material_type:
        prefix = str(entry.material_type).split(":")[0].strip()
        if prefix in ["1", "3"]:
            approver_name = "Drashty (Warehouse)"
            approver_email = "sabina.shaikh@hairdramacompany.com"
            approver_role = "Warehouse Finished Goods Inward"
        elif prefix in ["2", "4"]:
            approver_name = "Inventory Team (Ahmedabad)"
            approver_email = "inv.ahmd@hairdramacompany.com"
            approver_role = (
                "Raw Material Inward" if prefix == "2" else "Job Work SFG Inward"
            )
        elif prefix == "5":
            approver_name = "Nagji (Packaging)"
            approver_email = "nagji@hairdramacompany.com"
            approver_role = "Packaging Material Inward"

    is_waiting = False
    message = ""
    stage = None
    unapproved_batches = []

    if entry.status == "pending_receipt_approval":
        is_waiting = True
        stage = "grn_receipt"
        message = f"GRN completed. Awaiting receipt approval from {approver_name} ({approver_email}) via mail."
    elif entry.status == "qc_receipient_pending":
        is_waiting = True
        stage = "qc_batch"
        try:
            unapproved_batches = [
                b.batch_no
                for b in (entry.qc_batches or [])
                if b.status == "completed" and not b.is_received_by_owner
            ]
        except Exception:
            unapproved_batches = []
        batch_text = (
            f" for {', '.join(unapproved_batches)}" if unapproved_batches else ""
        )
        message = f"QC completed{batch_text}. Awaiting batch approval from {approver_name} ({approver_email}) via mail."
    elif entry.is_received_by_owner:
        approved_time = (
            entry.is_received_by_owner_at.isoformat()
            if entry.is_received_by_owner_at
            else ""
        )
        message = f"Receipt confirmed by {approver_name}."

    return {
        "is_waiting": is_waiting,
        "approver_name": approver_name,
        "approver_email": approver_email,
        "approver_role": approver_role,
        "stage": stage,
        "pending_batches": unapproved_batches,
        "message": message,
        "is_approved": bool(entry.is_received_by_owner),
        "approved_at": (
            entry.is_received_by_owner_at.isoformat()
            if entry.is_received_by_owner_at
            else None
        ),
    }


def get_job_work_plan_info(g):
    """
    Resolves whether a gate entry is linked to an active Job Work Plan.
    Returns:
    {
        "has_job_work_plan": bool,
        "job_work_plan_id": int | None,
        "job_work_plan_name": str | None,
        "is_legacy_job_work": bool,
    }
    """
    try:
        from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt
        from core.models.Worker.JobWorkPlan import JobWorkPlan

        # 1. Check direct receipts
        rcpt = JobWorkGateReceipt.query.filter_by(gate_entry_id=g.id).first()
        if rcpt and rcpt.plan_id:
            p = JobWorkPlan.query.get(rcpt.plan_id)
            if p:
                return {
                    "has_job_work_plan": True,
                    "job_work_plan_id": p.id,
                    "job_work_plan_name": p.plan_name,
                    "is_legacy_job_work": False,
                }

        # 2. Check po_number link
        po_str = str(g.po_number or "").strip()
        if po_str:
            if po_str.isdigit():
                p = JobWorkPlan.query.filter(
                    or_(JobWorkPlan.id == int(po_str), JobWorkPlan.pr_id == int(po_str))
                ).first()
                if p:
                    return {
                        "has_job_work_plan": True,
                        "job_work_plan_id": p.id,
                        "job_work_plan_name": p.plan_name,
                        "is_legacy_job_work": False,
                    }

            from core.models.procurement.mr import MR
            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation

            mr_matches = MR.query.filter(
                or_(
                    func.lower(func.trim(MR.po_number)) == po_str.lower(),
                    MR.id == int(po_str) if po_str.isdigit() else False,
                )
            ).all()
            for m in mr_matches:
                bifs = SkuPRBifurcation.query.filter_by(mrid=m.id).all()
                pr_ids = [b.prid for b in bifs if b.prid]
                if pr_ids:
                    p = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).first()
                    if p:
                        return {
                            "has_job_work_plan": True,
                            "job_work_plan_id": p.id,
                            "job_work_plan_name": p.plan_name,
                            "is_legacy_job_work": False,
                        }
    except Exception as e:
        print(
            f"Error checking job work plan info for GE #{getattr(g, 'id', None)}: {e}"
        )

    is_legacy = getattr(g, "process_type", None) == "job_work"
    return {
        "has_job_work_plan": False,
        "job_work_plan_id": None,
        "job_work_plan_name": None,
        "is_legacy_job_work": is_legacy,
    }


def serialize_gate_entry(g):

    linked_invoice = None
    try:
        linked_invoice = g.invoices[0] if g.invoices else None
    except:
        pass

    grn_time = g.grn_done_at or (linked_invoice.grn_date if linked_invoice else None)
    pb_time = g.purchase_booking_done_at or (
        linked_invoice.purchase_booking_done_at if linked_invoice else None
    )

    # --- 2. QC TIMING FROM BATCHES ---
    qc_finish_time = None
    if g.qc_completed:
        try:
            # Find the latest end_time from completed batches
            completed_batches = [
                b.end_time
                for b in g.qc_batches
                if b.status == "completed" and b.end_time
            ]
            if completed_batches:
                qc_finish_time = max(completed_batches)
        except:
            pass
        # Fallback to entry update time if batches are missing
        if not qc_finish_time:
            qc_finish_time = g.updated_at

    total_passed = 0.0
    total_failed = 0.0
    qc_batches_count = 0

    if g.qc_batches:
        qc_batches_count = len(g.qc_batches)
        for batch in g.qc_batches:
            # Sum up passed/failed qty from items in each batch
            if batch.items:
                total_passed += sum(item.passed_qty or 0.0 for item in batch.items)
                total_failed += sum(item.failed_qty or 0.0 for item in batch.items)

    jw_info = get_job_work_plan_info(g)

    return {
        "id": g.id,
        "gate_entry_no": g.gate_entry_no,
        "has_job_work_plan": jw_info["has_job_work_plan"],
        "job_work_plan_id": jw_info["job_work_plan_id"],
        "job_work_plan_name": jw_info["job_work_plan_name"],
        "is_legacy_job_work": jw_info["is_legacy_job_work"],
        "timing": {
            # User 1: Gate -> Identification (Created -> Checked At)
            "identification": get_duration_text(
                g.created_at, g.physical_invoice_checked_at
            ),
            # User 2: Identification -> GRN (Checked At -> GRN Time)
            "grn": (
                get_duration_text(g.physical_invoice_checked_at, grn_time)
                if g.physical_invoice_checked_at
                else "Waiting"
            ),
            # User 3: GRN -> QC (GRN Time -> QC Finish)
            "qc": (
                get_duration_text(grn_time, qc_finish_time)
                if (g.is_qc_required and grn_time)
                else "N/A"
            ),
            # User 4: QC Finish/GRN -> Booking (Final Step)
            "booking": (
                get_duration_text(
                    (
                        g.is_received_by_owner_at
                        if g.is_received_by_owner_at
                        else (qc_finish_time if g.is_qc_required else grn_time)
                    ),
                    pb_time,
                )
                if (g.status in ["pending_pb", "closed"] or g.purchase_booking_number)
                else "Waiting"
            ),
            # User 5: Owner Receipt Time (QC Finish/GRN -> Owner Receipt)
            "owner_receipt": (
                get_duration_text(
                    (qc_finish_time if g.is_qc_required else grn_time),
                    g.is_received_by_owner_at,
                )
                if (
                    g.is_received_by_owner_at
                    or g.status in ["qc_receipient_pending", "pending_receipt_approval"]
                )
                and (qc_finish_time or (not g.is_qc_required and grn_time))
                else "N/A"
            ),
        },
        "location": g.location,
        "is_inward": g.is_inward,
        "parcel_name": g.parcel_name,
        "no_of_packets": g.no_of_packets,
        "bill_no": g.bill_no,
        "po_number": g.po_number,
        "status": g.status,
        "in_time": g.in_time.isoformat() if g.in_time else None,
        "created_at": g.created_at.isoformat(),
        "updated_at": g.updated_at.isoformat(),
        "owner": g.owner,
        "document_remarks": g.document_remarks,
        "process_type": g.process_type,
        "remarks": g.remarks,
        "vendor_name": g.vendor_name,
        "grn_number": g.grn_number,
        "purchase_booking_number": g.purchase_booking_number,
        "is_provisional_vendor": g.is_provisional_vendor,
        "provisional_vendor_id": g.provisional_vendor_id,
        "purchase_list_id": g.purchase_list_id,
        "identified_items": g.identified_items,
        "is_qc_required": g.is_qc_required,
        "qc_completed": g.qc_completed,
        "total_grn_qty": g.total_grn_qty,
        "material_type": g.material_type,
        "is_received_by_owner": g.is_received_by_owner,
        "is_received_by_owner_at": (
            g.is_received_by_owner_at.isoformat() if g.is_received_by_owner_at else None
        ),
        "pending_approval": get_pending_approval_details(g),
        "qc_stats": {
            "total_batches": qc_batches_count,
            "total_passed": total_passed,
            "total_failed": total_failed,
            "total_checked": total_passed + total_failed,
        },
    }


@gate_entry_resource.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def create_gate_entry(user_id, user_role):
    """Api to create a new gate entry record."""

    try:
        data = request.get_json()
        print(data)

        is_inward = data.get("is_inward", True)
        location = str(data.get("location") or "Ahmedabad").strip()
        if location not in ["Ahmedabad", "Delhi"]:
            location = "Ahmedabad"
        parcel_name = data.get("parcel_name")
        packet_count = data.get("packet_count")
        bill_no = data.get("bill_no")
        po_number = data.get("po_number")
        owner_id = data.get("owner")

        if not parcel_name:
            return APIResponse.respond({"message": "Vendor Name is required"}, 400)

        if not packet_count:
            return APIResponse.respond({"message": "Packet count is required"}, 400)

        last = GateEntry.query.order_by(GateEntry.id.desc()).first()
        next_no = 1500 if not last else last.id + 1500

        type_prefix = "GI" if is_inward else "GO"
        loc_prefix = "A" if location == "Ahmedabad" else "D"

        # 2. Get Sequence Number
        last = GateEntry.query.order_by(GateEntry.id.desc()).first()
        next_no = 1500 if not last else last.id + 1500

        # Result format: GI-A-1501 or GO-D-1501
        final_entry_no = f"{type_prefix}-{loc_prefix}-{next_no}"

        gate_entry = GateEntry(
            gate_entry_no=final_entry_no,
            is_inward=is_inward,
            location=location,
            parcel_name=parcel_name,
            no_of_packets=packet_count,
            bill_no=bill_no,
            po_number=po_number,
            owner=owner_id if owner_id else None,
            status="received",
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(gate_entry)
        db.session.commit()
        if po_number:
            try:
                from core.apis.planner.beauty_planner import (
                    sync_po_deliveries_to_planner,
                )

                sync_po_deliveries_to_planner()
            except Exception as pe:
                print(f"Warning: Failed to sync planner after Gate Entry create: {pe}")
        print("Gate Entry created:", gate_entry)

        return APIResponse.respond(
            {
                "message": "Gate Entry created successfully",
                "gate_entry": {
                    "id": gate_entry.id,
                    "gate_entry_no": gate_entry.gate_entry_no,
                },
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_po_pending_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        # NEW LOGIC: Must have no PO AND NOT be a Document or Free Sample
        # list_po_pending_entries
        # Fixed base_filter for list_po_pending_entries
        # NEW LOGIC: Must have no PO AND NOT be a Document or Free Sample
        # list_po_pending_entries
        # Fixed base_filter for list_po_pending_entries
        filter_conditions = [
            # 1. Exclude auto-closed types
            or_(
                GateEntry.process_type == None,
                GateEntry.process_type.notin_(["document", "free_sample"]),
            ),
            # 2. COMBINED PENDING LOGIC
            or_(
                # A: NEW DATA - Matches your new status update logic
                GateEntry.status == "pending_verification",
                # B: LEGACY/DEFAULT - No status yet
                and_(
                    or_(GateEntry.status == "received", GateEntry.status == None),
                    or_(
                        # No PO assigned yet
                        or_(GateEntry.po_number == None, GateEntry.po_number == ""),
                        # OR physical check is explicitly False
                        GateEntry.is_physical_invoice_checked == False,
                    ),
                ),
            ),
            # 3. STAGE GATE: THE LIKELY CULPRIT
            # Ensure we check for BOTH None and empty string
            and_(
                or_(GateEntry.grn_number == None, GateEntry.grn_number == ""),
                or_(
                    GateEntry.purchase_booking_number == None,
                    GateEntry.purchase_booking_number == "",
                ),
            ),
        ]

        if location and location.lower() != "all":
            filter_conditions.append(GateEntry.location == location)

        base_filter = and_(*filter_conditions)

        # 🔍 Global search filter
        if search:
            like_pattern = f"%{search}%"
            search_filter = or_(
                GateEntry.gate_entry_no.ilike(like_pattern),
                GateEntry.vendor_name.ilike(like_pattern),
                GateEntry.parcel_name.ilike(like_pattern),
                GateEntry.bill_no.ilike(like_pattern),
                GateEntry.po_number.ilike(like_pattern),
                func.cast(GateEntry.id, db.String).ilike(like_pattern),
            )
            base_filter = and_(base_filter, search_filter)

        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        )
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.asc())
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in gate_entries]
        print("serilized gate-entry ", serialized)

        return APIResponse.respond(
            {
                "entries": serialized,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/list/po-uploaded", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_po_uploaded_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        # 1️⃣ Get all IDs that are Challans to EXCLUDE them
        # 1. Identify Challans to handle routing
        challan_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == True, PoInvoice.gate_entry_id.isnot(None))
            .scalar_subquery()
        )

        # ---------------------------------------------------------
        # HYBRID FILTER: GRN Pending Tab (Quadrants 1 & 2)
        # ---------------------------------------------------------
        filter_conditions = [
            # Basic Requirements: Must have a PO and not be auto-closed types
            GateEntry.po_number.isnot(None),
            GateEntry.po_number != "",
            GateEntry.process_type.notin_(["document", "free_sample"]),
            # THE CORE CONDITION
            or_(
                # A: NEW FLOW - Explicitly marked as needing GRN
                # This covers both Invoice + GRN_Req and Challan + GRN_Req
                and_(
                    GateEntry.status == "pending_grn", GateEntry.is_grn_required == True
                ),
                # B: LEGACY FALLBACK
                # Old data that was physically checked but has no status yet
                and_(
                    or_(GateEntry.status == None, GateEntry.status == ""),
                    GateEntry.is_physical_invoice_checked == True,
                ),
                # C: COMPATIBILITY - Legacy processed status
                GateEntry.status == "processed",
                # D: NEW FLOW - Pending receipt approval
                GateEntry.status == "pending_receipt_approval",
                GateEntry.status == "qc_receipient_pending",
            ),
            # STAGE GATE: Exclude if GRN or Purchase Booking is already done
            or_(
                GateEntry.grn_number == None,
                GateEntry.grn_number == "",
                GateEntry.status == "pending_receipt_approval",
            ),
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        ]

        if location and location.lower() != "all":
            filter_conditions.append(GateEntry.location == location)

        base_filter = and_(*filter_conditions)

        # 🔍 Global search filter
        if search:
            like_pattern = f"%{search}%"
            search_filter = or_(
                GateEntry.gate_entry_no.ilike(like_pattern),
                GateEntry.vendor_name.ilike(like_pattern),
                GateEntry.parcel_name.ilike(like_pattern),
                GateEntry.bill_no.ilike(like_pattern),
                GateEntry.po_number.ilike(like_pattern),
                func.cast(GateEntry.id, db.String).ilike(like_pattern),
            )
            base_filter = and_(base_filter, search_filter)

        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        )
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.asc())
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in gate_entries]

        return APIResponse.respond(
            {
                "entries": serialized,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/list/qc-pending", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12, 14])
def list_qc_pending_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        # ---------------------------------------------------------
        # HYBRID FILTER: QC Pending Tab
        # ---------------------------------------------------------
        qc_conditions = [
            # 1. Must have a GRN number already assigned
            GateEntry.grn_number.isnot(None),
            GateEntry.grn_number != "",
            # 2. Must not be a document or sample
            GateEntry.process_type.notin_(["document", "free_sample"]),
            # 3. 🚀 NEW CRITICAL FILTERS:
            # - QC must be explicitly marked as REQUIRED
            GateEntry.is_qc_required == True,
            # 4. Flow logic check:
            # Either it is not completed yet and in standard QC statuses,
            # OR it is finished but waiting for owner batch receipt approval
            or_(
                and_(
                    GateEntry.qc_completed == False,
                    or_(
                        GateEntry.status == "qc_pending",
                        GateEntry.status == "grn_done",
                        GateEntry.status == "processed",
                        GateEntry.status == "invoice_pending",
                    ),
                ),
                GateEntry.status == "qc_receipient_pending",
            ),
            # 5. Stop-Gate: Ensure it hasn't moved to PB stage yet
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        ]

        if location and location.lower() != "all":
            qc_conditions.append(GateEntry.location == location)

        qc_filter = and_(*qc_conditions)

        # 🔍 Global search filter
        if search:
            like_pattern = f"%{search}%"
            search_filter = or_(
                GateEntry.gate_entry_no.ilike(like_pattern),
                GateEntry.vendor_name.ilike(like_pattern),
                GateEntry.parcel_name.ilike(like_pattern),
                GateEntry.bill_no.ilike(like_pattern),
                GateEntry.po_number.ilike(like_pattern),
                func.cast(GateEntry.id, db.String).ilike(like_pattern),
            )
            qc_filter = and_(qc_filter, search_filter)

        # Count total entries for pagination
        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(qc_filter).scalar()
        )
        total_pages = max((total_count + limit - 1) // limit, 1)

        # Fetch data
        query = (
            db.select(GateEntry)
            .where(qc_filter)
            .order_by(GateEntry.updated_at.desc())  # Show recently updated GRNs at top
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()

        serialized = []
        for g in gate_entries:
            data = serialize_gate_entry(g)
            # Batch count helps UI show progress (e.g., "2 batches found")
            data["batch_count"] = len(g.qc_batches) if hasattr(g, "qc_batches") else 0
            # Explicitly pass these flags for safety
            data["is_qc_required"] = g.is_qc_required
            data["qc_completed"] = g.qc_completed
            serialized.append(data)

        return APIResponse.respond(
            {
                "entries": serialized,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/list/challan-list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_challan_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        # --- Subqueries remain the same ---
        challan_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == True, PoInvoice.gate_entry_id.isnot(None))
            .distinct()
            .subquery()
        )
        invoice_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == False, PoInvoice.gate_entry_id.isnot(None))
            .distinct()
            .subquery()
        )

        # --------------------------------------
        # 🔹 MAIN FILTER LOGIC (Updated for QC)
        # --------------------------------------
        filter_conditions = [
            or_(
                GateEntry.id.in_(challan_ids_subquery),
                GateEntry.is_challan_flow == True,
            ),
            or_(
                GateEntry.purchase_booking_number.is_(None),
                GateEntry.purchase_booking_number == "",
            ),
            # 🚀 NEW QC LOGIC:
            # Must be (QC Not Required) OR (QC Required AND QC Completed)
            or_(
                GateEntry.is_qc_required == False,
                and_(GateEntry.is_qc_required == True, GateEntry.qc_completed == True),
                GateEntry.is_qc_required.is_(None),  # Fallback for legacy data
            ),
            # --- Flow Logic ---
            or_(
                GateEntry.id.notin_(invoice_ids_subquery),
                and_(
                    GateEntry.grn_number.isnot(None),
                    GateEntry.grn_number != "",
                    GateEntry.id.notin_(invoice_ids_subquery),
                ),
                and_(
                    GateEntry.is_grn_required == False,
                    GateEntry.is_physical_invoice_checked == True,
                ),
                GateEntry.status.in_(
                    ["challan_uploaded", "invoice_pending", "qc_verified"]
                ),
                # Processed status usually implies logic is done
                GateEntry.status == "processed",
            ),
        ]

        if location and location.lower() != "all":
            filter_conditions.append(GateEntry.location == location)

        base_filter = and_(*filter_conditions)

        # 🔍 Global search filter
        if search:
            like_pattern = f"%{search}%"
            search_filter = or_(
                GateEntry.gate_entry_no.ilike(like_pattern),
                GateEntry.vendor_name.ilike(like_pattern),
                GateEntry.parcel_name.ilike(like_pattern),
                GateEntry.bill_no.ilike(like_pattern),
                GateEntry.po_number.ilike(like_pattern),
                func.cast(GateEntry.id, db.String).ilike(like_pattern),
            )
            base_filter = and_(base_filter, search_filter)

        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        )
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.asc())
            .limit(limit)
            .offset(offset)
        )
        entries = db.session.execute(query).scalars().all()

        serialized = []
        for entry in entries:
            data = serialize_gate_entry(entry)

            # 🆕 Fetch specific document flags
            has_invoice = (
                db.session.query(PoInvoice.id)
                .filter(
                    PoInvoice.gate_entry_id == entry.id, PoInvoice.is_challan == False
                )
                .first()
                is not None
            )

            # 🚀 ADD QC FLAGS FOR UI
            data["is_qc_required"] = entry.is_qc_required
            data["qc_completed"] = entry.qc_completed
            data["has_invoice"] = has_invoice

            # Helpful UI state update
            if not has_invoice:
                data["flow_status"] = "waiting_invoice"
            elif entry.is_qc_required and not entry.qc_completed:
                data["flow_status"] = "qc_pending"
            else:
                data["flow_status"] = "ready_for_pb"

            serialized.append(data)

        return APIResponse.respond(
            {
                "entries": serialized,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/list/pb-uploaded", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_pb_uploaded_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        # 🔹 Subquery: Gate entries having invoice
        invoice_exists_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == False, PoInvoice.gate_entry_id.isnot(None))
            .subquery()
        )

        # 🔹 Subquery: Only challan entries (NO invoice)
        only_challan_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == True, PoInvoice.gate_entry_id.isnot(None))
            .except_(
                db.session.query(PoInvoice.gate_entry_id).filter(
                    PoInvoice.is_challan == False, PoInvoice.gate_entry_id.isnot(None)
                )
            )
            .subquery()
        )

        qc_ready_condition = or_(
            GateEntry.is_qc_required.is_(False),
            GateEntry.is_qc_required.is_(None),
            GateEntry.qc_completed.is_(True),
        )

        # ---------------------------
        # Scenario A: Standard PB flow
        # ---------------------------
        standard_pb = and_(
            GateEntry.po_number.isnot(None),
            GateEntry.po_number != "",
            GateEntry.grn_number.isnot(None),
            GateEntry.grn_number != "",
            GateEntry.process_type.notin_(["document", "free_sample"]),
            qc_ready_condition,
            # ✅ allow entries with invoice OR without challan
            GateEntry.id.notin_(only_challan_subquery),
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        )

        # ---------------------------
        # Scenario B: GRN Skipped flow
        # ---------------------------
        skipped_grn_pb = and_(
            GateEntry.status == "pending_pb",
            GateEntry.is_grn_required == False,
            # ✅ same condition
            GateEntry.id.notin_(only_challan_subquery),
            qc_ready_condition,
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        )

        # ---------------------------
        # Scenario C: Status based fallback
        # ---------------------------
        status_pb = and_(
            GateEntry.status == "grn_done",
            # ✅ same condition
            GateEntry.id.notin_(only_challan_subquery),
            qc_ready_condition,
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        )

        # ---------------------------
        # Combine Filters
        # ---------------------------
        filter_conditions = [
            GateEntry.status != "pending_receipt_approval",
            GateEntry.status != "qc_receipient_pending",
            or_(standard_pb, skipped_grn_pb, status_pb),
        ]

        if location and location.lower() != "all":
            filter_conditions.append(GateEntry.location == location)

        base_filter = and_(*filter_conditions)

        # 🔍 Global search filter
        if search:
            like_pattern = f"%{search}%"
            search_filter = or_(
                GateEntry.gate_entry_no.ilike(like_pattern),
                GateEntry.vendor_name.ilike(like_pattern),
                GateEntry.parcel_name.ilike(like_pattern),
                GateEntry.bill_no.ilike(like_pattern),
                GateEntry.po_number.ilike(like_pattern),
                func.cast(GateEntry.id, db.String).ilike(like_pattern),
            )
            base_filter = and_(base_filter, search_filter)

        # ---------------------------
        # Pagination
        # ---------------------------
        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        )
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.asc())
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in gate_entries]

        return APIResponse.respond(
            {
                "entries": serialized,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route(
    "/list/process-closed", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_process_closed_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        # NEW LOGIC:
        # Standard workflow is finished (PO+GRN+PB)
        standard_closed = and_(
            GateEntry.po_number.isnot(None),
            GateEntry.po_number != "",
            GateEntry.grn_number.isnot(None),
            GateEntry.grn_number != "",
            GateEntry.purchase_booking_number.isnot(None),
            GateEntry.purchase_booking_number != "",
        )

        staus_closed = and_(GateEntry.status == "closed")

        # Special workflow is finished (Document or Free Sample)
        auto_closed = GateEntry.process_type.in_(["document", "free_sample"])

        filter_conditions = [
            or_(standard_closed, auto_closed, staus_closed),
        ]

        if location and location.lower() != "all":
            filter_conditions.append(GateEntry.location == location)

        base_filter = and_(*filter_conditions)

        # 🔍 Global search filter
        if search:
            like_pattern = f"%{search}%"
            search_filter = or_(
                GateEntry.gate_entry_no.ilike(like_pattern),
                GateEntry.vendor_name.ilike(like_pattern),
                GateEntry.parcel_name.ilike(like_pattern),
                GateEntry.bill_no.ilike(like_pattern),
                GateEntry.po_number.ilike(like_pattern),
                func.cast(GateEntry.id, db.String).ilike(like_pattern),
            )
            base_filter = and_(base_filter, search_filter)

        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        )
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.asc())
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in gate_entries]

        return APIResponse.respond(
            {
                "entries": serialized,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/detail/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12, 14])
def gate_entry_detail(user_id, user_role, id):
    try:
        gate_entry = GateEntry.query.filter_by(id=id).first()
        if not gate_entry:
            return APIResponse.respond({"message": "Gate Entry not found"}, 404)

        jw_info = get_job_work_plan_info(gate_entry)
        has_job_work_plan = jw_info["has_job_work_plan"]
        job_work_plan_id = jw_info["job_work_plan_id"]
        job_work_plan_name = jw_info["job_work_plan_name"]
        is_legacy_job_work = jw_info["is_legacy_job_work"]

        serilized = {
            "id": gate_entry.id,
            "gate_entry_no": gate_entry.gate_entry_no,
            "location": gate_entry.location,
            "is_inward": gate_entry.is_inward,
            "parcel_name": gate_entry.parcel_name,
            "no_of_packets": gate_entry.no_of_packets,
            "bill_no": gate_entry.bill_no,
            "po_number": gate_entry.po_number,
            "grn_number": gate_entry.grn_number,
            "purchase_booking_number": gate_entry.purchase_booking_number,
            "status": gate_entry.status,
            "in_time": gate_entry.in_time.isoformat() if gate_entry.in_time else None,
            "created_at": gate_entry.created_at,
            "updated_at": gate_entry.updated_at,
            "owner": gate_entry.owner,
            "document_remarks": gate_entry.document_remarks,
            "process_type": gate_entry.process_type,
            "remarks": gate_entry.remarks,
            "is_physical_invoice_checked": gate_entry.is_physical_invoice_checked,
            "is_grn_required": gate_entry.is_grn_required,
            "physical_invoice_checked_at": (
                gate_entry.physical_invoice_checked_at.isoformat()
                if gate_entry.physical_invoice_checked_at
                else None
            ),
            "is_provisional_vendor": gate_entry.is_provisional_vendor,
            "provisional_vendor_id": gate_entry.provisional_vendor_id,
            "purchase_list_id": gate_entry.purchase_list_id,
            "vendor_name": gate_entry.vendor_name,
            "identified_items": gate_entry.identified_items,
            "is_qc_required": gate_entry.is_qc_required,
            "qc_completed": gate_entry.qc_completed,
            "total_grn_qty": gate_entry.total_grn_qty,
            "is_challan_flow": gate_entry.is_challan_flow,
            "has_job_work_plan": has_job_work_plan,
            "job_work_plan_id": job_work_plan_id,
            "job_work_plan_name": job_work_plan_name,
            "is_legacy_job_work": is_legacy_job_work,
            "material_type": gate_entry.material_type,
            "is_received_by_owner": gate_entry.is_received_by_owner,
            "is_received_by_owner_at": (
                gate_entry.is_received_by_owner_at.isoformat()
                if gate_entry.is_received_by_owner_at
                else None
            ),
            "pending_approval": get_pending_approval_details(gate_entry),
        }

        return APIResponse.respond({"gate_entry": serilized}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/open-po/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_open_purchase_orders(user_id, user_role):
    try:

        today = date.today()

        po_list = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.is_open == True,
        ).all()

        data = [
            {
                "order_number": po.order_number,
                "item_name": po.item_name,
                "party_name": po.party_name,
                "balance_quantity": po.balance_quantity,
                "overdue": po.overdue,
                "due_on": po.due_on.isoformat() if po.due_on else None,
            }
            for po in po_list
        ]

        return APIResponse.respond({"open_purchase_orders": data}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


def get_invoice_flags(gate_entry_id):
    invoices = PoInvoice.query.filter_by(gate_entry_id=gate_entry_id).all()

    has_challan = any(i.is_challan for i in invoices)
    has_invoice = any(not i.is_challan for i in invoices)

    return has_challan, has_invoice


def generate_gate_entry_received_html(entry, updated_by_name, linked_mr, pr_ids):
    pr_text = ", ".join(pr_ids) if pr_ids else "N/A"
    mr_id_text = str(linked_mr.id) if linked_mr else "N/A"

    from core.models.product.product import Product

    items_html = ""
    if entry.identified_items and isinstance(entry.identified_items, list):
        items_html = """
        <h3 style="color: #2563eb; margin-top: 20px;">Identified Items</h3>
        <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
            <thead>
                <tr style="background: #f1f5f9;">
                    <th style="padding: 8px; border: 1px solid #e2e8f0; text-align: left;">Product Name</th>
                    <th style="padding: 8px; border: 1px solid #e2e8f0; text-align: left;">SKU</th>
                    <th style="padding: 8px; border: 1px solid #e2e8f0; text-align: left;">Material Type</th>
                    <th style="padding: 8px; border: 1px solid #e2e8f0; text-align: right;">Quantity</th>
                </tr>
            </thead>
            <tbody>
        """
        for item in entry.identified_items:
            if not isinstance(item, dict) or "__snapshot__" in item:
                continue

            p_name = item.get("product_name", "N/A")
            sku = item.get("sku", "N/A")
            qty = item.get("qty", 0)

            material_type = "N/A"
            if sku != "N/A":
                prod = Product.query.filter_by(sku=sku).first()
                if prod and getattr(prod, "type", None):
                    # In case prod.type is an Enum, use its value, otherwise string
                    material_type = (
                        prod.type.value
                        if hasattr(prod.type, "value")
                        else str(prod.type)
                    )

            items_html += f"""
                <tr>
                    <td style="padding: 8px; border: 1px solid #e2e8f0;">{p_name}</td>
                    <td style="padding: 8px; border: 1px solid #e2e8f0;">{sku}</td>
                    <td style="padding: 8px; border: 1px solid #e2e8f0;">{material_type}</td>
                    <td style="padding: 8px; border: 1px solid #e2e8f0; text-align: right;">{qty}</td>
                </tr>
            """
        items_html += "</tbody></table>"

    from core.libs.helpers import get_view_timestamp

    entry_time = get_view_timestamp(entry.in_time) if entry.in_time else "N/A"

    return f"""
    <html>
    <body style="font-family: sans-serif; color: #1e293b; line-height: 1.6;">
        <div style="max-width: 600px; border: 1px solid #e2e8f0; padding: 20px; border-radius: 8px;">
            <h2 style="color: #2563eb; margin-top: 0;">Gate Entry Materials Received</h2>
            <p>Gate entry has happened against <b>PO #{entry.po_number}</b>.</p>

            <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b; width: 30%;">Gate Entry No.</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; font-weight: bold;">{entry.gate_entry_no or 'N/A'}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b; width: 30%;">PO Number</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; font-weight: bold;">{entry.po_number}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">MR ID</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; font-weight: bold;">{mr_id_text}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">PR ID(s)</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; font-weight: bold;">{pr_text}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">Vendor</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; font-weight: bold;">{entry.vendor_name or 'N/A'}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">Time of Entry</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9;">{entry_time}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">Updated By</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9;">{updated_by_name}</td>
                </tr>
            </table>

            {items_html}

            <p style="margin-top: 25px; font-size: 13px; color: #ef4444; font-weight: bold;">
                Please verify the details in the procur App.
            </p>
        </div>
    </body>
    </html>
    """


def generate_gate_status_html(entry, updated_by_name):
    status_display = entry.status.replace("_", " ").upper()
    return f"""
    <html>
    <body style="font-family: sans-serif; color: #1e293b; line-height: 1.6;">
        <div style="max-width: 600px; border: 1px solid #e2e8f0; padding: 20px; border-radius: 8px;">
            <h2 style="color: #2563eb; margin-top: 0;">Gate Entry Status Updated</h2>
            <p>The status for <b>PO #{entry.po_number}</b> has been updated to <span style="background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-weight: bold; color: #1e293b;">{status_display}</span>.</p>

            <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">Vendor</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; font-weight: bold;">{entry.vendor_name or 'N/A'}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">GRN Number</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9;">{entry.grn_number or 'Pending'}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">PB Number</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9;">{entry.purchase_booking_number or 'Pending'}</td>
                </tr>
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9; color: #64748b;">Updated By</td>
                    <td style="padding: 8px; border-bottom: 1px solid #f1f5f9;">{updated_by_name}</td>
                </tr>
            </table>

            <p style="margin-top: 25px; font-size: 13px; color: #ef4444; font-weight: bold;">
                Action Required: Please check the portal to perform the next steps.
            </p>
        </div>
    </body>
    </html>
    """


@gate_entry_resource.route(
    "/check-duplicate-bill", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def check_duplicate_bill(user_id, user_role):
    try:
        vendor_name = (request.args.get("vendor_name") or "").strip()
        bill_no = (request.args.get("bill_no") or "").strip()
        exclude_id = request.args.get("exclude_id")

        if not vendor_name or not bill_no:
            return {"is_duplicate": False}, 200

        query = GateEntry.query.filter(
            func.lower(func.trim(GateEntry.vendor_name)) == func.lower(vendor_name),
            func.lower(func.trim(GateEntry.bill_no)) == func.lower(bill_no),
        )
        if exclude_id:
            try:
                query = query.filter(GateEntry.id != int(exclude_id))
            except (ValueError, TypeError):
                pass

        duplicate = query.first()
        if duplicate:
            return {
                "is_duplicate": True,
                "message": (
                    f"Duplicate bill no detected! Bill No '{duplicate.bill_no}' "
                    f"for vendor '{duplicate.vendor_name}' already exists in "
                    f"Gate Entry #{duplicate.gate_entry_no} (ID: {duplicate.id})."
                ),
                "duplicate_gate_entry": {
                    "id": duplicate.id,
                    "gate_entry_no": duplicate.gate_entry_no,
                    "bill_no": duplicate.bill_no,
                    "vendor_name": duplicate.vendor_name,
                    "status": duplicate.status,
                    "po_number": duplicate.po_number,
                },
            }, 200

        return {"is_duplicate": False}, 200
    except Exception as e:
        print(f"Error checking duplicate bill: {e}")
        return {"is_duplicate": False, "error": str(e)}, 500


@gate_entry_resource.route("/check-duplicate-po", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def check_duplicate_po(user_id, user_role):
    try:
        po_number = (request.args.get("po_number") or "").strip()
        exclude_id = request.args.get("exclude_id")

        if not po_number:
            return {"is_duplicate": False}, 200

        query = GateEntry.query.filter(
            func.lower(func.trim(GateEntry.po_number)) == func.lower(po_number)
        )
        if exclude_id:
            try:
                query = query.filter(GateEntry.id != int(exclude_id))
            except (ValueError, TypeError):
                pass

        duplicates = query.all()
        if duplicates:
            duplicate = duplicates[0]
            return {
                "is_duplicate": True,
                "message": (
                    f"PO '{po_number}' is already linked to Gate Entry #{duplicate.gate_entry_no} "
                    f"({duplicate.vendor_name or 'N/A'}, Status: {duplicate.status})."
                ),
                "duplicate_count": len(duplicates),
                "duplicate_gate_entry": {
                    "id": duplicate.id,
                    "gate_entry_no": duplicate.gate_entry_no,
                    "bill_no": duplicate.bill_no,
                    "vendor_name": duplicate.vendor_name,
                    "status": duplicate.status,
                    "po_number": duplicate.po_number,
                },
                "all_duplicates": [
                    {
                        "id": d.id,
                        "gate_entry_no": d.gate_entry_no,
                        "bill_no": d.bill_no,
                        "vendor_name": d.vendor_name,
                        "status": d.status,
                        "po_number": d.po_number,
                    }
                    for d in duplicates
                ],
            }, 200

        return {"is_duplicate": False}, 200
    except Exception as e:
        print(f"Error checking duplicate PO: {e}")
        return {"is_duplicate": False, "error": str(e)}, 500


@gate_entry_resource.route("/update-po/<int:id>", methods=["PUT"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_po(user_id, user_role, id):
    """
    Allow editing the PO number on a gate entry.
    Restricted to Bhavin Solanki (270), Abhishek Chawda (294),
    Veerendra Kumar (16), or Dev (Role 7).
    """
    if user_id not in [16, 270, 294] and user_role != 7:
        return APIResponse.respond(
            {
                "message": "Only Abhishek Chawda (ID 294), Veerendra Kumar (ID 16), Bhavin Solanki (ID 270), or Dev (Role 7) can edit the PO number."
            },
            403,
        )

    try:
        from core.models.procurement.mr import MR

        data = request.get_json() or {}
        new_po_number = (data.get("po_number") or "").strip()
        vendor_name = data.get("vendor_name")

        entry = GateEntry.query.get(id)
        if not entry:
            return APIResponse.respond({"message": "Gate entry not found."}, 404)

        if not new_po_number:
            return APIResponse.respond({"message": "PO number cannot be empty."}, 400)

        entry.po_number = new_po_number
        if not entry.po_number_added_at:
            entry.po_number_added_at = helpers.get_ist_now()

        if vendor_name:
            entry.vendor_name = vendor_name

        # Look up matching MR to automatically sync owner if available
        mr_record = MR.query.filter_by(po_number=new_po_number).first()
        if mr_record and mr_record.owner and not entry.owner:
            entry.owner = mr_record.owner

        entry.updated_by = user_id
        db.session.commit()

        # Check if duplicate exists for reporting
        duplicate = GateEntry.query.filter(
            GateEntry.id != entry.id,
            func.lower(func.trim(GateEntry.po_number)) == func.lower(new_po_number),
        ).first()

        approver_name = (
            "Bhavin Solanki"
            if user_id == 270
            else (
                "Abhishek Chawda"
                if user_id == 294
                else (
                    "Veerendra Kumar"
                    if user_id == 16
                    else f"Dev/Admin (User #{user_id})"
                )
            )
        )

        return APIResponse.respond(
            {
                "message": f"PO number updated to '{new_po_number}' successfully by {approver_name}.",
                "po_number": entry.po_number,
                "is_duplicate_po": bool(duplicate),
                "duplicate_gate_entry": (
                    {
                        "id": duplicate.id,
                        "gate_entry_no": duplicate.gate_entry_no,
                        "vendor_name": duplicate.vendor_name,
                        "status": duplicate.status,
                        "po_number": duplicate.po_number,
                    }
                    if duplicate
                    else None
                ),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@gate_entry_resource.route(
    "/update-bill-no/<int:id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_bill_no(user_id, user_role, id):
    """
    Allow editing the bill number on a gate entry when duplicate bill number occurs.
    Restricted to Bhavin Solanki (270), Abhishek Chawda (294),
    Veerendra Kumar (16), or Dev (Role 7).
    """
    if user_id not in [16, 270, 294] and user_role != 7:
        return APIResponse.respond(
            {
                "message": "Only Abhishek Chawda (ID 294), Veerendra Kumar (ID 16), Bhavin Solanki (ID 270), or Dev (Role 7) can edit the bill number."
            },
            403,
        )

    try:
        data = request.get_json() or {}
        new_bill_no = (data.get("bill_no") or "").strip()

        entry = GateEntry.query.get(id)
        if not entry:
            return APIResponse.respond({"message": "Gate entry not found."}, 404)

        if not new_bill_no:
            return APIResponse.respond({"message": "Bill number cannot be empty."}, 400)

        entry.bill_no = new_bill_no
        entry.updated_by = user_id
        db.session.commit()

        # Check if the new bill_no is duplicate for this vendor
        duplicate = None
        if entry.vendor_name and new_bill_no:
            duplicate = GateEntry.query.filter(
                GateEntry.id != entry.id,
                func.lower(func.trim(GateEntry.vendor_name))
                == func.lower(entry.vendor_name.strip()),
                func.lower(func.trim(GateEntry.bill_no)) == func.lower(new_bill_no),
            ).first()

        approver_name = (
            "Bhavin Solanki"
            if user_id == 270
            else (
                "Abhishek Chawda"
                if user_id == 294
                else (
                    "Veerendra Kumar"
                    if user_id == 16
                    else f"Dev/Admin (User #{user_id})"
                )
            )
        )

        return APIResponse.respond(
            {
                "message": f"Bill number updated to '{new_bill_no}' successfully by {approver_name}.",
                "bill_no": entry.bill_no,
                "is_duplicate_bill": bool(duplicate),
                "duplicate_gate_entry": (
                    {
                        "id": duplicate.id,
                        "gate_entry_no": duplicate.gate_entry_no,
                        "bill_no": duplicate.bill_no,
                        "vendor_name": duplicate.vendor_name,
                        "status": duplicate.status,
                        "po_number": duplicate.po_number,
                    }
                    if duplicate
                    else None
                ),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@gate_entry_resource.route(
    "/update-status/<int:id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_status(user_id, user_role, id):

    try:
        gate_data = request.get_json() or {}

        print("Gate Data:", gate_data)

        process_type = gate_data.get("process_type")
        po_number = gate_data.get("po_number")
        vendor_name = gate_data.get("vendor_name")
        document_remarks = gate_data.get("document_remarks")
        remarks = gate_data.get("remarks")
        grn_number = gate_data.get("grn_number")
        purchase_booking_number = gate_data.get("purchase_booking_number")

        is_verified = gate_data.get("is_physical_invoice_checked", False)

        owner_id = gate_data.get("owner")

        is_grn_required_val = gate_data.get("is_grn_required")

        is_qc_required_val = gate_data.get("is_qc_required")

        print("Process Type:", process_type)

        # 🆕 IMPREST LOGIC PAYLOAD
        is_imprest_paid = gate_data.get("is_imprest_paid", False)
        imprest_person = gate_data.get("imprest_person")
        imprest_amount = gate_data.get("imprest_amount")
        imprest_remarks = gate_data.get("imprest_remarks")
        imprest_date_str = gate_data.get("imprest_date")

        # -------------------------
        # Fetch Gate Entry record
        # -------------------------
        entry = GateEntry.query.filter_by(id=id).first()
        if not entry:
            return {"message": "Gate entry not found"}, 404

        if not process_type:
            return {"message": "process_type is required"}, 400

        old_status = entry.status

        # -------------------------
        # Process Type Logic
        # -------------------------
        if process_type in ["document", "free_sample"]:
            if not document_remarks:
                return {"message": "document_remarks is required"}, 400

            entry.process_type = process_type
            entry.document_remarks = document_remarks

        elif process_type in [
            "purchase_goods",
            "job_work",
            "Service & Expense",
            "cash_purchase_unregistered",
        ]:
            incoming_po_val = (
                str(gate_data.get("purchase_list_id"))
                if process_type == "cash_purchase_unregistered"
                else po_number
            )

            # If a PO is being provided now, but was empty before, set the timestamp
            if incoming_po_val and not entry.po_number:
                entry.po_number_added_at = helpers.get_ist_now()
            # --- TIMESTAMP LOGIC END ---

            if process_type == "cash_purchase_unregistered":
                provisional_vendor_id = gate_data.get("provisional_vendor_id")
                purchase_list_id = gate_data.get("purchase_list_id")
                identified_items = gate_data.get("identified_items")

                if not provisional_vendor_id:
                    return {"message": "provisional_vendor_id is required"}, 400
                if not purchase_list_id:
                    return {"message": "purchase_list_id is required"}, 400

                entry.provisional_vendor_id = provisional_vendor_id
                entry.purchase_list_id = purchase_list_id
                entry.is_provisional_vendor = True
                entry.po_number = str(purchase_list_id)

                # Store identified items (Verified receipt at gate)
                entry.identified_items = gate_data.get("identified_items")

                # 🆕 PREVENTION OF DUPLICATES
                if purchase_list_id and provisional_vendor_id:
                    from core.models.purchase_list.purchase_list import (
                        PurchaseListTransaction,
                        PurchaseListTransactionStatusEnum,
                    )

                    txns = PurchaseListTransaction.query.filter_by(
                        purchase_list_id=purchase_list_id,
                        vendor_id=provisional_vendor_id,
                        is_provisional_vendor=True,
                        status=PurchaseListTransactionStatusEnum.REVIEWED,
                    ).all()
                    for t in txns:
                        t.status = PurchaseListTransactionStatusEnum.INWARDED
            else:
                if not po_number:
                    return {"message": "po_number is required"}, 400

                entry.po_number = po_number
                entry.is_provisional_vendor = False

                # 🆕 Save identified_items for purchase_goods / job_work
                # This is the SKU-level "what actually arrived" data captured at gate
                incoming_identified = gate_data.get("identified_items")
                if incoming_identified is not None:
                    entry.identified_items = incoming_identified

            # -------------------------------------------------------
            # 🔍 DUPLICATE BILL NO CHECK (per vendor)
            # If this gate entry has a bill_no and a vendor_name is
            # being assigned, ensure no other gate entry for the same
            # vendor already carries the same bill_no.
            # -------------------------------------------------------
            incoming_vendor = (vendor_name or "").strip()
            current_bill_no = (gate_data.get("bill_no") or entry.bill_no or "").strip()
            if current_bill_no and incoming_vendor:
                duplicate = GateEntry.query.filter(
                    GateEntry.id != entry.id,
                    func.lower(func.trim(GateEntry.vendor_name))
                    == func.lower(incoming_vendor),
                    func.lower(func.trim(GateEntry.bill_no))
                    == func.lower(current_bill_no),
                ).first()
                if duplicate:
                    return {
                        "message": (
                            f"Duplicate bill no detected! Bill No '{current_bill_no}' "
                            f"for vendor '{incoming_vendor}' already exists in "
                            f"Gate Entry #{duplicate.gate_entry_no} (ID: {duplicate.id}). "
                            "Please verify before proceeding."
                        ),
                        "duplicate_gate_entry": {
                            "id": duplicate.id,
                            "gate_entry_no": duplicate.gate_entry_no,
                            "bill_no": duplicate.bill_no,
                            "vendor_name": duplicate.vendor_name,
                            "status": duplicate.status,
                            "po_number": duplicate.po_number,
                        },
                        "is_duplicate_bill": True,
                    }, 409

            entry.process_type = process_type
            entry.vendor_name = vendor_name or ""
            entry.grn_number = grn_number
            entry.purchase_booking_number = purchase_booking_number

            # Job work includes remarks
            entry.remarks = remarks or ""

        else:
            return {"message": "Invalid process_type"}, 400

        # -------------------------
        # Common fields update
        # -------------------------
        entry.updated_by = user_id
        if owner_id:
            entry.owner = owner_id

        if gate_data.get("material_type") is not None:
            entry.material_type = gate_data.get("material_type")
        elif (entry.process_type == "job_work" or process_type == "job_work") and not entry.material_type:
            # Default to Job Work FG as per workflow requirement
            entry.material_type = "3: Job Work FG"

        if gate_data.get("total_grn_qty") is not None:
            try:
                entry.total_grn_qty = float(gate_data.get("total_grn_qty") or 0.0)
            except Exception:
                pass

        if is_qc_required_val is not None:
            entry.is_qc_required = bool(is_qc_required_val)
        elif (entry.process_type == "job_work" or process_type == "job_work") and entry.is_qc_required is None:
            # Default to QC Required = True so it enters the QC tab directly
            entry.is_qc_required = True

        if is_grn_required_val is not None:
            # Only update timestamp if it wasn't set before or if value changed
            if entry.is_grn_required_checked_at is None:
                entry.is_grn_required_checked_at = helpers.get_ist_now()
                entry.is_grn_checked_by = user_id

            entry.is_grn_required = is_grn_required_val

            # Auto-fill logic if GRN not required
            if is_grn_required_val is False:
                if entry.process_type == "job_work" or process_type == "job_work":
                    # Only populate grn_number if physical invoice is checked or explicitly provided
                    if (
                        is_verified
                        or entry.is_physical_invoice_checked
                        or gate_data.get("grn_number")
                    ):
                        entry.grn_number = (
                            gate_data.get("grn_number")
                            or "grn-skipped production job work"
                        )
                        if is_qc_required_val is not None:
                            entry.is_qc_required = bool(is_qc_required_val)
                        elif entry.is_qc_required is None:
                            entry.is_qc_required = True
                        linked_invoices = PoInvoice.query.filter_by(
                            gate_entry_id=entry.id
                        ).all()
                        for inv in linked_invoices:
                            inv.grn_number = entry.grn_number
                            inv.grn_date = helpers.get_ist_now()
                            inv.grn_uploaded_by = user_id
                else:
                    if (
                        is_verified
                        or entry.is_physical_invoice_checked
                        or gate_data.get("grn_number")
                    ):
                        entry.grn_number = "Not Required"
                        entry.is_qc_required = False

                        linked_invoice = PoInvoice.query.filter_by(
                            gate_entry_id=entry.id
                        ).first()
                        if linked_invoice:
                            linked_invoice.grn_number = "Not Required"
                            linked_invoice.grn_date = helpers.get_ist_now()
                            linked_invoice.grn_uploaded_by = user_id

        # -------------------------
        # Handle Physical Invoice Timestamp
        # -------------------------
        was_physical_invoice_checked_before = bool(entry.is_physical_invoice_checked)
        if is_verified and not entry.is_physical_invoice_checked:
            entry.is_physical_invoice_checked = True
            entry.physical_invoice_checked_at = helpers.get_ist_now()
            entry.physical_invoice_checked_by = user_id

        # For Job Work: When physical verification is completed, ensure GRN bypass and QC default are locked in
        if (entry.process_type == "job_work" or process_type == "job_work") and (is_verified or entry.is_physical_invoice_checked):
            if not entry.grn_number:
                entry.grn_number = gate_data.get("grn_number") or "grn-skipped production job work"
            entry.is_grn_required = False
            if entry.is_qc_required is None:
                entry.is_qc_required = True
            if not entry.material_type:
                entry.material_type = "3: Job Work FG"

        # Common updates
        entry.updated_by = user_id
        sync_gate_entry_status(entry, user_id)

        # Link delivery milestone in MRDeliveryTimeline if delivery_label is provided
        delivery_label = gate_data.get("delivery_label")
        if not delivery_label and gate_data.get("identified_items"):
            for it in gate_data.get("identified_items", []):
                if (
                    isinstance(it, dict)
                    and it.get("__snapshot__")
                    and it["__snapshot__"].get("delivery_label")
                ):
                    delivery_label = it["__snapshot__"]["delivery_label"]
                    break

        if delivery_label and entry.po_number:
            try:
                from core.models.procurement.mr import MR
                from core.models.procurement.mr_delivery_timeline import (
                    MRDeliveryTimeline,
                )

                mr_rec = MR.query.filter(MR.po_number == entry.po_number).first()
                if mr_rec:
                    del_timelines = MRDeliveryTimeline.query.filter(
                        MRDeliveryTimeline.mrid == mr_rec.id,
                        MRDeliveryTimeline.delivery_label == delivery_label,
                    ).all()
                    for dt_row in del_timelines:
                        dt_row.gate_entry_no = entry.gate_entry_no
                        dt_row.gate_entry_id = entry.id
                        if entry.status == "closed" or entry.purchase_booking_number:
                            dt_row.status = "Closed"
                        elif entry.status in [
                            "qc_review_pending",
                            "qc_receipient_pending",
                        ]:
                            dt_row.status = "QC Pending"
                        else:
                            dt_row.status = "Inward Received"
            except Exception as e:
                print(
                    f"Error linking delivery milestone in update_gate_entry_status: {e}"
                )

        # 🆕 IMPREST PAYMENT CREATION
        if is_imprest_paid:
            from core.models.procurement.payment import Payment
            from datetime import timedelta

            # Use today as the live date
            payment_live_date = helpers.get_ist_now_datetime().date()
            due_date = payment_live_date + timedelta(days=2)

            # Format po_number prefix for purchase list
            purchase_list_id = (
                gate_data.get("purchase_list_id") or entry.purchase_list_id
            )
            if purchase_list_id:
                imprest_po = f"PL-{purchase_list_id}"
            else:
                imprest_po = entry.po_number

            vendor_for_remarks = entry.vendor_name or "Unknown Vendor"
            gate_entry_no = entry.gate_entry_no or ""

            # Format: [Date] GE#<no> | Paid to <vendor> | <user remarks>
            parts = []
            if imprest_date_str:
                parts.append(f"[{imprest_date_str}]")
            if gate_entry_no:
                parts.append(f"{gate_entry_no}")
            parts.append(f"Paid to {vendor_for_remarks}")
            if imprest_remarks:
                parts.append(imprest_remarks)

            final_remarks = " | ".join(parts)

            now_dt = helpers.get_ist_now_datetime()
            payment = Payment(
                date=payment_live_date,
                po_number=imprest_po,
                party_name=imprest_person or "Unknown Person",
                nature_of_expense="production expense",
                payment_type="Imprest",
                amount=imprest_amount or 0,
                due_date=due_date,
                status="Approved",
                remarks=final_remarks,
                created_at=now_dt,
                reviewed_at=now_dt,
                approved_at=now_dt,
            )

            user = User.get_by_id(user_id)
            user_email = user.email if user else f"User {user_id}"
            payment.add_log(
                "Payment created and auto-approved from Gate Entry process",
                user_email=user_email,
            )

            db.session.add(payment)

        # ---------------------------------------------------------
        # 🔗 SYNC JOB WORK GATE RECEIPTS IF PROCESS_TYPE == "job_work"
        # ---------------------------------------------------------
        if entry.process_type == "job_work" or process_type == "job_work":
            try:
                from core.apis.Worker.job_work_plan_api import (
                    sync_jobwork_gate_receipts,
                )

                sync_jobwork_gate_receipts(entry, user_id)
            except Exception as jw_err:
                print(f"[JobWork Sync Error] Gate Entry #{entry.id}: {jw_err}")

            # ✉ Trigger Job Work Parcel Inward Email Notification
            # when parcel identification is completed or explicitly requested
            should_send_jw_email = (
                bool(gate_data.get("send_inward_email"))
                or (is_verified and not was_physical_invoice_checked_before)
            )
            if should_send_jw_email:
                try:
                    from core.libs.mr_email import send_jobwork_parcel_inward_email

                    send_jobwork_parcel_inward_email(
                        gate_entry_id=entry.id, user_id=user_id
                    )
                except Exception as mail_err:
                    print(
                        f"[JobWork Parcel Email Error] Gate Entry #{entry.id}: {mail_err}"
                    )

        db.session.commit()
        # --- EMAIL TRIGGER LOGIC END ---

        return {
            "message": "Gate entry updated successfully",
            "entry": {
                "id": entry.id,
                "process_type": entry.process_type,
                "po_number": entry.po_number,
                "document_remarks": entry.document_remarks,
                "grn_number": entry.grn_number,
                "purchase_booking_number": entry.purchase_booking_number,
                "vendor_name": entry.vendor_name,
                "remarks": entry.remarks,
                "updated_by": entry.updated_by,
                "status": entry.status,
            },
        }, 200

    except Exception as e:
        db.session.rollback()
        print("Error:", e)
        return {"message": "Internal Server Error", "error": str(e)}, 500


@gate_entry_resource.route(
    "/<int:id>/notify-jobwork-inward", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def notify_jobwork_inward(user_id, user_role, id):
    """
    Manually triggers email notification to Preksha, Bhuvi, and Utsav for a Job Work
    Gate Entry parcel identification, detailing SKUs and prompting QC routing.
    """
    try:
        entry = GateEntry.query.get(id)
        if not entry:
            return {"message": "Gate entry not found"}, 404

        from core.libs.mr_email import send_jobwork_parcel_inward_email

        res = send_jobwork_parcel_inward_email(gate_entry_id=entry.id, user_id=user_id)
        return {
            "message": f"Inward notification email sent for Gate Entry #{entry.gate_entry_no or entry.id}",
            "data": res,
        }, 200
    except Exception as e:
        print(f"[NotifyJobWorkInward] Error: {e}")
        return {"message": f"Failed to send email: {str(e)}"}, 500


@gate_entry_resource.route(
    "/update-owner/<int:id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_owner(user_id, user_role, id):
    """Update just the owner for a gate entry."""
    try:
        data = request.get_json() or {}
        owner_id = data.get("owner")

        entry = GateEntry.query.filter_by(id=id).first()
        if not entry:
            return {"message": "Gate entry not found"}, 404

        entry.owner = owner_id if owner_id else None
        entry.updated_by = user_id

        db.session.commit()
        return {"message": "Owner updated successfully"}, 200

    except Exception as e:
        print("Error updating owner:", e)
        return {"message": "An error occurred"}, 500


@gate_entry_resource.route(
    "/mark-received/<int:id>", methods=["GET"], strict_slashes=False
)
def mark_received(id):
    try:
        entry = GateEntry.query.get(id)
        if not entry:
            return "<h1>Gate Entry Not Found</h1>", 404

        entry.is_received_by_owner = True
        entry.is_received_by_owner_at = helpers.get_ist_now()
        sync_gate_entry_status(entry, entry.created_by)
        db.session.commit()
        return (
            "<h1>Success: Goods Marked as Received!</h1><p>You can close this tab.</p>",
            200,
        )
    except Exception as e:
        db.session.rollback()
        return f"<h1>Error</h1><p>{str(e)}</p>", 500


def _send_gate_entry_receipt_approval_email(entry, request_host_url=None) -> bool:
    """Send the 'Mark as Received' approval email for a GRN'd Gate Entry bypassing QC."""
    if not entry or not entry.material_type:
        return False

    email_mapping = {
        "1": [
            "sabina.shaikh@hairdramacompany.com",
            "utsav@hairdramacompany.com",
        ],
        "2": ["inv.ahmd@hairdramacompany.com"],
        "3": [
            "sabina.shaikh@hairdramacompany.com",
            "utsav@hairdramacompany.com",
        ],
        "4": ["inv.ahmd@hairdramacompany.com"],
        "5": ["nagji@hairdramacompany.com"],
    }
    prefix = str(entry.material_type).split(":")[0].strip()

    if entry.location == "Delhi":
        owner_emails = ["veerendra.kumar@hairdramacompany.com"]
    else:
        owner_emails = email_mapping.get(prefix, [])

    if not owner_emails:
        return False

    from core.libs.helpers import send_warehouse_email

    items_html = ""
    items_data = entry.identified_items or []
    if isinstance(items_data, str):
        import json

        try:
            items_data = json.loads(items_data)
        except Exception:
            items_data = []

    if items_data:
        items_html = "<h4>Identified Items:</h4><ul>"
        for item in items_data:
            if "__snapshot__" in item or not item.get("sku"):
                continue
            sku = item.get("sku", "Unknown")
            qty = item.get("received_qty") or item.get("qty") or 0
            items_html += f"<li>SKU: <strong>{sku}</strong> | Qty: <strong>{qty}</strong></li>"
        items_html += "</ul>"

    greeting = ""
    if entry.location == "Delhi":
        greeting = "<p>Hi Veerendra,</p>"
    elif prefix in ["1", "3"]:
        greeting = "<p>Hi Drashty,</p>"
    elif prefix in ["2", "4"]:
        greeting = "<p>Hi Inventory Team,</p>"
    elif prefix == "5":
        greeting = "<p>Hi Nagji,</p>"

    host_url = request_host_url if request_host_url is not None else (
        request.host_url if has_request_context() else None
    )
    subject = f"Gate Entry Approval Required: PO {entry.po_number or 'N/A'}"
    approval_link = f"{helpers.get_api_base_url(host_url)}/procurement/gate-entry/mark-received/{entry.id}"
    html = f"""
    {greeting}
    <h3>Gate Entry Approval Required</h3>
    <p>Gate Entry <strong>{entry.gate_entry_no}</strong> (PO: {entry.po_number or 'N/A'}) has been GRN'd.</p>
    <p>Material Type: {entry.material_type}</p>
    {items_html}
    <p>Please confirm receipt of the goods by clicking the button below:</p>
    <a href="{approval_link}" style="display: inline-block; padding: 10px 20px; background-color: #28a745; color: white; text-decoration: none; border-radius: 5px;">Mark as Received</a>
    """
    return bool(
        send_warehouse_email(
            subject=subject, recipients=owner_emails, html=html, timeout=15
        )
    )


@gate_entry_resource.route("/update-extra/<int:id>", methods=["PUT"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_extra(user_id, user_role, id):
    try:
        data = request.get_json() or {}
        print("grn-pb data", data)
        grn_number = data.get("grn_number")
        total_grn_qty = data.get("total_grn_qty")  # 🆕 New
        is_qc_required = data.get("is_qc_required")  # 🆕 New
        purchase_booking_number = data.get("purchase_booking_number")
        material_type = data.get("material_type")  # 🆕 New

        entry = GateEntry.query.get(id)
        if not entry:
            return {"message": "Gate entry not found"}, 404

        # 1. Handle GRN Data
        if grn_number is not None:
            entry.grn_number = grn_number
            entry.total_grn_qty = total_grn_qty  # Store the qty
            entry.grn_done_at = helpers.get_ist_now()

        # 2. Handle QC Logic (Moved to this step)
        if is_qc_required is not None:
            entry.is_qc_required = is_qc_required
            # If QC is NOT required, mark it as completed immediately
            if not is_qc_required:
                entry.qc_completed = True
            elif not entry.qc_completed:
                # Only set to False if it wasn't already marked as completed
                entry.qc_completed = False

        # 🆕 Save material type
        if material_type is not None:
            entry.material_type = material_type

        # 🆕 Send email to owners if QC is bypassed
        if entry.is_qc_required is False and entry.grn_number and material_type:
            try:
                _send_gate_entry_receipt_approval_email(entry)
            except Exception as e:
                print(f"Failed to send approval email: {e}")

        # 🆕 Trigger lead time calculation if QC is bypassed and GRN is completed
        if entry.is_qc_required is False and entry.grn_number:
            try:
                calculate_and_update_vendor_lead_time(entry)
            except Exception as ex:
                print("Error calculating vendor lead time on GRN complete:", ex)

            # 🆕 PUSH TO HERO ALLOCATION BUCKET (NO QC)
            try:
                if entry.process_type in [
                    "purchase_goods",
                    "cash_purchase_unregistered",
                ]:
                    from core.apis.planner.hero_planner import (
                        push_to_hero_allocation_bucket,
                    )

                    items = entry.identified_items or []
                    if isinstance(items, str):
                        import json

                        try:
                            items = json.loads(items)
                        except:
                            items = []

                    for item in items:
                        sku = item.get("sku")
                        qty = float(item.get("received_qty") or item.get("qty") or 0)
                        if sku and qty > 0:
                            push_to_hero_allocation_bucket(
                                sku, float(qty), "GATE_ENTRY", entry.id
                            )
            except Exception as e:
                print(f"Failed to push gate entry to hero bucket: {e}")

        # 3. Handle Purchase Booking
        if purchase_booking_number is not None:
            entry.purchase_booking_number = purchase_booking_number
            entry.purchase_booking_done_at = helpers.get_ist_now()
            if not entry.closed_at:
                entry.closed_at = helpers.get_ist_now()
                # 🆕 Trigger Lead Time Calculation
                try:
                    calculate_and_update_vendor_lead_time(entry)
                except Exception as ex:
                    print("Error calculating vendor lead time:", ex)

        entry.updated_by = user_id
        sync_gate_entry_status(entry, user_id)
        db.session.commit()

        return {"message": "Gate entry updated successfully"}, 200

    except Exception as e:
        db.session.rollback()
        return {"message": "Internal Server Error", "error": str(e)}, 500


def get_gate_entry_physical_completion_date(entry):
    """
    Returns the datetime when the physical flow is completed.
    - QC Required: max end_time of completed QC batches, if qc_completed is True.
    - QC Bypassed: grn_done_at (fallback to closed_at/updated_at), if grn_number is set.
    """
    from core.models.procurement.QC_Batch import QCBatch

    if entry.is_qc_required:
        if not entry.qc_completed:
            return None
        completed_batches = [
            b
            for b in entry.qc_batches
            if b.status == "completed" and b.end_time is not None
        ]
        if not completed_batches:
            return None
        max_end_time = max(b.end_time for b in completed_batches)
        return force_naive_datetime(max_end_time)
    else:
        # QC not required: physical flow completes at GRN stage
        if not entry.grn_number:
            return None
        grn_date = entry.grn_done_at or entry.closed_at or entry.updated_at
        return force_naive_datetime(grn_date)


def get_average_lead_time_for_sku(sku_code, product_id):
    """
    Finds the last 5 completed gate entries for a given SKU and averages their lead times.
    """
    from core.models.procurement.gate_entry_point import GateEntry
    from core.models.procurement.mr import MR
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.pr import PR

    # Query gate entries containing this SKU
    entries = (
        GateEntry.query.filter(GateEntry.po_number != None)
        .filter(GateEntry.identified_items.cast(db.String).like(f'%"{sku_code}"%'))
        .all()
    )

    lead_times = []

    for entry in entries:
        items = entry.identified_items
        if isinstance(items, str):
            try:
                import json

                items = json.loads(items)
            except:
                continue
        if not isinstance(items, list):
            continue

        sku_in_items = any(
            item.get("sku") == sku_code for item in items if isinstance(item, dict)
        )
        if not sku_in_items:
            continue

        completion_date = get_gate_entry_physical_completion_date(entry)
        if not completion_date:
            continue

        mr_record = MR.query.filter_by(po_number=entry.po_number).first()
        if not mr_record:
            continue

        pr_link = SkuPRBifurcation.query.filter_by(
            mrid=mr_record.id, skuid=product_id
        ).first()
        if not pr_link or not pr_link.prid:
            continue

        pr = PR.query.get(pr_link.prid)
        if not pr or not pr.created_at:
            continue

        pr_raised_date = force_naive_datetime(pr.created_at)

        diff = completion_date - pr_raised_date
        lead_time_days = diff.days
        if lead_time_days >= 0:
            lead_times.append((completion_date, lead_time_days))

    if not lead_times:
        return None

    # Sort by completion date descending (most recent first)
    lead_times.sort(key=lambda x: x[0], reverse=True)

    # Take the top 5 most recent
    recent_lead_times = lead_times[:5]

    total_days = sum(item[1] for item in recent_lead_times)
    avg_days = round(total_days / len(recent_lead_times))
    return avg_days


def calculate_and_update_vendor_lead_time(entry):
    """
    Calculates the rolling average vendor lead time over the last 5 completed flows
    and updates the Product's vendor_lead_time.
    """
    from core.models.procurement.mr import MR
    from core.models.product.product import Product

    if not entry.po_number or not entry.identified_items:
        return

    # Flush session to make sure queries see current entry updates (like qc_completed or grn_done_at)
    db.session.flush()

    # Verify if this entry has completed its physical receipt stage
    completion_date = get_gate_entry_physical_completion_date(entry)
    if not completion_date:
        return

    # Check if MR exists
    mr_record = MR.query.filter_by(po_number=entry.po_number).first()
    if not mr_record:
        return

    for item in entry.identified_items:
        if not isinstance(item, dict):
            continue
        sku_code = item.get("sku")
        if not sku_code:
            continue

        product = Product.query.filter_by(sku=sku_code).first()
        if not product:
            continue

        # Calculate average lead time for this SKU across the last 5 completed flows
        avg_lead_time = get_average_lead_time_for_sku(sku_code, product.id)
        if avg_lead_time is not None:
            product.vendor_lead_time = avg_lead_time


@gate_entry_resource.route("/report/all", methods=["GET"])
def get_all_gate_entries_report():
    try:
        # 1. Filter: Show only if it's NOT a document/sample AND PB is missing
        # We use a subquery check to see if there are invoices without PB numbers
        pending_pb_subquery = ~exists().where(
            and_(
                PoInvoice.gate_entry_id == GateEntry.id,
                PoInvoice.purchase_booking_number != None,
                PoInvoice.purchase_booking_number != "",
            )
        )

        query = (
            db.session.query(GateEntry)
            .options(joinedload(GateEntry.po_invoices))
            # Filter out documents/samples as they don't follow the PO->GRN->PB flow
            .filter(
                or_(
                    GateEntry.process_type.notin_(["document", "free_sample"]),
                    GateEntry.process_type == None,
                    GateEntry.purchase_booking_number == "",
                )
            )
            # Only include records where PB is not yet completed
            .filter(pending_pb_subquery)
            .order_by(GateEntry.created_at.desc())
        )

        # Removed hard limit to ensure all pending work is captured
        entries = query.all()

        report_data = []
        for entry in entries:
            # We want ALL invoices for these pending entries to see where they are stuck
            invoice_details = [
                {
                    "invoice_no": inv.file_name,
                    "is_challan": inv.is_challan,
                    "grn_no": inv.grn_number if inv.grn_number else "",
                    "grn_date": (
                        inv.grn_date.strftime("%Y-%m-%d") if inv.grn_date else None
                    ),
                    "pb_no": (
                        inv.purchase_booking_number
                        if inv.purchase_booking_number
                        else ""
                    ),
                }
                for inv in entry.po_invoices
            ]

            report_data.append(
                {
                    "ge_no": entry.gate_entry_no,
                    "created_at": entry.created_at.strftime("%Y-%m-%d %H:%M"),
                    "vendor": entry.vendor_name or entry.parcel_name,
                    "po_no": entry.po_number if entry.po_number else "",
                    "status": entry.status,
                    "inward_type": entry.process_type,  # Added inward_type
                    "ge_grn_number": entry.grn_number,
                    "ge_purchase_booking_number": entry.purchase_booking_number,
                    "verification": {
                        "verified": entry.is_physical_invoice_checked,
                        "verified_at": (
                            entry.physical_invoice_checked_at.strftime("%Y-%m-%d %H:%M")
                            if entry.physical_invoice_checked_at
                            else None
                        ),
                    },
                    "processing_details": invoice_details,
                }
            )

        return APIResponse.respond(
            {"total_pending_records": len(report_data), "data": report_data}, 200
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route(
    "/update-remarks/<int:id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_remarks(user_id, user_role, id):
    try:
        data = request.get_json() or {}
        remarks = data.get("remarks")

        # We allow empty string if they want to clear remarks,
        # but we check if the key exists to avoid accidental nulling
        if "remarks" not in data:
            return {"message": "remarks field is required"}, 400

        entry = GateEntry.query.filter_by(id=id).first()
        if not entry:
            return {"message": "Gate entry not found"}, 404

        # Update the field
        entry.remarks = remarks
        entry.updated_by = user_id

        db.session.commit()

        return {
            "message": "Remarks updated successfully",
            "entry": {
                "id": entry.id,
                "remarks": entry.remarks,
                "updated_by": entry.updated_by,
            },
        }, 200

    except Exception as e:
        db.session.rollback()
        print("Error updating remarks:", e)
        return {"message": "Internal Server Error", "error": str(e)}, 500


SLA_LIMIT_HOURS = 48


def force_naive_datetime(val):

    if not val:
        return None

    if isinstance(val, str):
        val = parser.parse(val)

    return val.replace(tzinfo=None)


def calculate_hours(start, end):

    if not start or not end:
        return None

    start = force_naive_datetime(start)
    end = force_naive_datetime(end)

    return round(
        (end - start).total_seconds() / 3600,
        2,
    )


def calculate_duration(start, end):

    if not start or not end:
        return {
            "hours": 0,
            "formatted": "00h 00m",
            "delayed": False,
        }

    total_hours = calculate_hours(start, end)

    hrs = int(total_hours)
    mins = int((total_hours - hrs) * 60)

    return {
        "hours": total_hours,
        "formatted": f"{hrs:02d}h {mins:02d}m",
        "delayed": total_hours > SLA_LIMIT_HOURS,
    }


# ---------------------------------------------------------
# STAGE HELPERS
# ---------------------------------------------------------


def is_po_pending(entry):

    return (
        (
            entry.process_type is None
            or entry.process_type not in ["document", "free_sample"]
        )
        and (
            entry.status == "pending_verification"
            or (
                entry.status in ["received", None]
                and (not entry.po_number or entry.is_physical_invoice_checked is False)
            )
        )
        and not entry.grn_number
        and not entry.purchase_booking_number
    )


def is_grn_pending(entry):

    return (
        entry.po_number
        and (entry.process_type not in ["document", "free_sample"])
        and (
            (entry.status == "pending_grn" and entry.is_grn_required is True)
            or (
                entry.status in [None, ""] and entry.is_physical_invoice_checked is True
            )
            or entry.status == "processed"
        )
        and not entry.grn_number
        and not entry.purchase_booking_number
    )


def is_qc_pending(entry):

    return (
        entry.grn_number
        and (entry.process_type not in ["document", "free_sample"])
        and entry.is_qc_required is True
        and entry.qc_completed is False
        and entry.status
        in [
            "qc_pending",
            "grn_done",
            "processed",
            "invoice_pending",
        ]
        and not entry.purchase_booking_number
    )


def is_pb_pending(entry):

    qc_ready = entry.is_qc_required in [False, None] or entry.qc_completed is True

    standard_pb = (
        entry.po_number
        and entry.grn_number
        and (entry.process_type not in ["document", "free_sample"])
        and qc_ready
        and not entry.purchase_booking_number
    )

    skipped_grn_pb = (
        entry.status == "pending_pb"
        and entry.is_grn_required is False
        and qc_ready
        and not entry.purchase_booking_number
    )

    status_pb = (
        entry.status == "grn_done" and qc_ready and not entry.purchase_booking_number
    )

    return standard_pb or skipped_grn_pb or status_pb


def is_closed(entry):

    standard_closed = (
        entry.po_number and entry.grn_number and entry.purchase_booking_number
    )

    auto_closed = entry.process_type in [
        "document",
        "free_sample",
    ]

    status_closed = entry.status == "closed"

    return standard_closed or auto_closed or status_closed


def get_current_stage(entry):

    if is_closed(entry):
        return "closed"

    if is_po_pending(entry):
        return "po_pending"

    if is_grn_pending(entry):
        return "grn_pending"

    if is_qc_pending(entry):
        return "qc_pending"

    if is_pb_pending(entry):
        return "pb_pending"

    return "unknown"


@gate_entry_resource.route(
    "/admin/dashboard/overview",
    methods=["GET"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def dashboard_overview(user_id, user_role):

    try:

        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        search = request.args.get("search", "").strip()

        offset = (page - 1) * limit

        start_date = request.args.get("start_date")
        end_date = request.args.get("end_date")

        stage = request.args.get("stage")

        # ---------------------------------------------------------
        # BASE QUERY
        # ---------------------------------------------------------

        query = GateEntry.query.options(
            joinedload(GateEntry.po_invoices),
            joinedload(GateEntry.qc_batches),
        )

        # ---------------------------------------------------------
        # DATE FILTER
        # ---------------------------------------------------------

        if start_date:

            start = parser.parse(start_date)

            query = query.filter(GateEntry.created_at >= start)

        if end_date:

            end = parser.parse(end_date)

            query = query.filter(GateEntry.created_at <= end)

        # ---------------------------------------------------------
        # SEARCH FILTER
        # ---------------------------------------------------------

        if search:

            like_pattern = f"%{search}%"

            query = query.filter(
                or_(
                    GateEntry.gate_entry_no.ilike(like_pattern),
                    GateEntry.vendor_name.ilike(like_pattern),
                    GateEntry.parcel_name.ilike(like_pattern),
                    GateEntry.po_number.ilike(like_pattern),
                    GateEntry.bill_no.ilike(like_pattern),
                    func.cast(
                        GateEntry.id,
                        db.String,
                    ).ilike(like_pattern),
                )
            )

        # ---------------------------------------------------------
        # FETCH ALL FOR SUMMARY
        # ---------------------------------------------------------

        all_entries = query.order_by(GateEntry.created_at.desc()).all()

        # ---------------------------------------------------------
        # FILTER BY STAGE
        # ---------------------------------------------------------

        filtered_entries = []

        for entry in all_entries:

            current_stage = get_current_stage(entry)

            if stage:

                if current_stage != stage:
                    continue

            filtered_entries.append(entry)

        total_count = len(filtered_entries)

        total_pages = max(
            (total_count + limit - 1) // limit,
            1,
        )

        entries = filtered_entries[offset : offset + limit]

        # ---------------------------------------------------------
        # SUMMARY
        # ---------------------------------------------------------

        summary = {
            "total_entries": len(all_entries),
            "po_pending": 0,
            "grn_pending": 0,
            "qc_pending": 0,
            "pb_pending": 0,
            "closed": 0,
            "sla_breached": 0,
        }

        # ---------------------------------------------------------
        # SUMMARY COUNTS
        # ---------------------------------------------------------

        for entry in all_entries:

            current_stage = get_current_stage(entry)

            created_at = force_naive_datetime(entry.created_at)

            po_added_at = force_naive_datetime(entry.po_number_added_at)

            grn_done_at = force_naive_datetime(entry.grn_done_at)

            pb_done_at = force_naive_datetime(entry.purchase_booking_done_at)

            po_stage = calculate_duration(
                created_at,
                po_added_at,
            )

            grn_stage = calculate_duration(
                po_added_at,
                grn_done_at,
            )

            pb_stage = calculate_duration(
                grn_done_at,
                pb_done_at,
            )

            qc_stage = {"delayed": False}

            if current_stage == "po_pending":
                summary["po_pending"] += 1

            elif current_stage == "grn_pending":
                summary["grn_pending"] += 1

            elif current_stage == "qc_pending":
                summary["qc_pending"] += 1

            elif current_stage == "pb_pending":
                summary["pb_pending"] += 1

            elif current_stage == "closed":
                summary["closed"] += 1

            sla_breached = (
                po_stage["delayed"]
                or grn_stage["delayed"]
                or pb_stage["delayed"]
                or qc_stage["delayed"]
            )

            if sla_breached:
                summary["sla_breached"] += 1

        # ---------------------------------------------------------
        # ROWS
        # ---------------------------------------------------------

        rows = []

        for entry in entries:

            created_at = force_naive_datetime(entry.created_at)

            po_added_at = force_naive_datetime(entry.po_number_added_at)

            grn_done_at = force_naive_datetime(entry.grn_done_at)

            pb_done_at = force_naive_datetime(entry.purchase_booking_done_at)

            closed_at = force_naive_datetime(entry.closed_at)

            po_stage = calculate_duration(
                created_at,
                po_added_at,
            )

            grn_stage = calculate_duration(
                po_added_at,
                grn_done_at,
            )

            # QC

            qc_start = None
            qc_end = None

            if entry.qc_batches:

                starts = [q.start_time for q in entry.qc_batches if q.start_time]

                ends = [q.end_time for q in entry.qc_batches if q.end_time]

                qc_start = min(starts) if starts else None

                qc_end = max(ends) if ends else None

            qc_stage = calculate_duration(
                qc_start,
                qc_end,
            )

            pb_stage = calculate_duration(
                grn_done_at,
                pb_done_at,
            )

            total_cycle = calculate_duration(
                created_at,
                closed_at or pb_done_at or grn_done_at or po_added_at,
            )

            current_stage = get_current_stage(entry)

            sla_breached = (
                po_stage["delayed"]
                or grn_stage["delayed"]
                or qc_stage["delayed"]
                or pb_stage["delayed"]
            )

            rows.append(
                {
                    "id": entry.id,
                    "gate_entry_no": entry.gate_entry_no,
                    "vendor_name": entry.vendor_name,
                    "parcel_name": entry.parcel_name,
                    "status": entry.status,
                    "current_stage": current_stage,
                    "created_at": (created_at.isoformat() if created_at else None),
                    "sla_breached": sla_breached,
                    "timeline": {
                        "po": po_stage,
                        "grn": grn_stage,
                        "qc": qc_stage,
                        "pb": pb_stage,
                    },
                    "total_cycle": total_cycle,
                    "meta": {
                        "po_number": entry.po_number,
                        "grn_number": entry.grn_number,
                        "purchase_booking_number": entry.purchase_booking_number,
                        "is_grn_required": entry.is_grn_required,
                        "is_qc_required": entry.is_qc_required,
                        "qc_completed": entry.qc_completed,
                    },
                }
            )

        response = {
            "summary": summary,
            "pagination": {
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            "rows": rows,
        }

        return APIResponse.respond(
            response,
            200,
        )

    except Exception as e:

        import traceback

        traceback.print_exc()

        db.session.rollback()

        return APIResponse.respond(
            {
                "message": "Internal Server Error",
                "error": str(e),
            },
            500,
        )


@gate_entry_resource.route(
    "/qc/get-po-skus/<path:po_number>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def get_po_skus_for_qc(user_id, user_role, po_number):
    try:
        # Check if gate_entry_id or po_number has identified_items (e.g. Job Work or parcel-verified items)
        gate_entry_id = request.args.get("gate_entry_id")
        gate_entry = None
        if gate_entry_id:
            try:
                gate_entry = GateEntry.query.get(int(gate_entry_id))
            except Exception:
                pass
        if not gate_entry and po_number:
            gate_entry = (
                GateEntry.query.filter_by(po_number=po_number)
                .order_by(GateEntry.id.desc())
                .first()
            )

        if gate_entry and gate_entry.identified_items:
            items = gate_entry.identified_items
            if isinstance(items, str):
                import json

                try:
                    items = json.loads(items)
                except Exception:
                    items = []
            if isinstance(items, list) and len(items) > 0:
                result = []
                for idx, it in enumerate(items):
                    sku_name = (it.get("sku") or it.get("sku_code") or "").strip()
                    if not sku_name:
                        continue
                    prod = Product.query.filter_by(sku=sku_name).first()
                    qty = (
                        it.get("verified_quantity")
                        or it.get("verified_qty")
                        or it.get("received_quantity")
                        or it.get("expected_quantity")
                        or it.get("qty")
                        or 0
                    )
                    result.append(
                        {
                            "id": prod.id if prod else (idx + 1),
                            "skuid": prod.id if prod else (idx + 1),
                            "sku_code": sku_name,
                            "product_name": (prod.name if prod else None)
                            or it.get("product_name")
                            or sku_name,
                            "image_url": safe_image_url(
                                prod.image_url if prod else None
                            ),
                            "expected_qty": qty,
                            "rate": it.get("rate") or 0,
                            "is_bom_item": False,
                        }
                    )
                if result:
                    return APIResponse.respond(result, 200)

        # 1. Fallback: Find the MR record
        mr_record = MR.query.filter_by(po_number=po_number).first()
        if not mr_record:
            return APIResponse.respond(
                {"message": f"MR record for PO {po_number} not found"}, 404
            )

        target_mrid = mr_record.id

        # 2. Fetch standard SKUs associated with this PO
        skus_with_details = (
            db.session.query(
                SkuBifurcation, Product.sku, Product.name, Product.image_url
            )
            .join(Product, SkuBifurcation.skuid == Product.id)
            .filter(SkuBifurcation.mrid == target_mrid)
            .all()
        )

        result = []
        for s_record, sku_code, product_name, img in skus_with_details:
            sku_code_str = (sku_code or "").strip().upper()

            # CONDITION: If SKU starts with 'HDC', expand via Job Work table
            if sku_code_str.startswith("HDC"):
                # A. Find the PRID associated with this specific SKU line
                pr_link = SkuPRBifurcation.query.filter_by(
                    mrid=target_mrid, skuid=s_record.skuid
                ).first()

                if pr_link:
                    # B. Fetch Job Work record(s) and join with Product directly
                    # We query the JobWork table for this PRID and get the product info
                    job_items = (
                        db.session.query(
                            JobWork, Product.sku, Product.name, Product.image_url
                        )
                        .join(Product, JobWork.skuid == Product.id)
                        .filter(JobWork.prid == pr_link.prid)
                        .all()
                    )

                    if job_items:
                        for j_record, j_sku, j_name, j_img in job_items:
                            result.append(
                                {
                                    "id": j_record.id,
                                    "skuid": j_record.skuid,
                                    "sku_code": j_sku,
                                    "product_name": j_name,
                                    "image_url": safe_image_url(j_img),
                                    "expected_qty": j_record.qty,
                                    "rate": j_record.Vendor_rate,
                                    "is_bom_item": True,
                                    "parent_sku": sku_code_str,
                                }
                            )
                        # Once processed as Job Work, skip adding the HDC parent item
                        continue

            # Standard entry for non-HDC items
            result.append(
                {
                    "id": s_record.id,
                    "skuid": s_record.skuid,
                    "sku_code": sku_code or "N/A",
                    "product_name": product_name or "Unknown Product",
                    "image_url": safe_image_url(img),
                    "expected_qty": s_record.qty,
                    "rate": s_record.rate,
                    "is_bom_item": False,
                }
            )

        return APIResponse.respond(result, 200)

    except Exception as e:
        db.session.rollback()
        print("Error fetching SKUs:", e)
        return {"message": "Internal Server Error", "error": str(e)}, 500


@gate_entry_resource.route(
    "/inward-skus/<path:po_number>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def get_inward_skus_for_po(user_id, user_role, po_number):
    """
    Returns SKU-level items expected for a PO (purchase_goods or job_work gate entry).

    Flow:
      1. Look up the MR by po_number.
      2. For each SKU in SkuBifurcation for that MR:
         - If SKU starts with 'HDC' → expand via JobWork table (actual finish goods SKUs).
         - Otherwise → use the SkuBifurcation SKU directly.
      3. Enrich each item with balance_quantity from OpenPurchaseOrder.
    """
    try:
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.job_work import JobWork
        from core.models.procurement.payment import Payment

        mr_record = MR.query.filter_by(po_number=po_number).first()
        if not mr_record:
            return APIResponse.respond(
                {"message": f"MR record for PO {po_number} not found"}, 404
            )

        target_mrid = mr_record.id

        # 1. Fetch all expected SKUs from MR as a lookup pool
        skus_with_details = (
            db.session.query(
                SkuBifurcation,
                Product.sku,
                Product.name,
                Product.image_url,
                Product.unit_of_measure,
            )
            .join(Product, SkuBifurcation.skuid == Product.id)
            .filter(SkuBifurcation.mrid == target_mrid)
            .all()
        )

        # 2. Pre-fetch all JobWork items for this MR just in case
        job_work_items = []
        for s_record, sku_code, product_name, img, uom in skus_with_details:
            sku_code_str = (sku_code or "").strip().upper()
            if sku_code_str.startswith("HDC"):
                pr_link = SkuPRBifurcation.query.filter_by(
                    mrid=target_mrid, skuid=s_record.skuid
                ).first()
                if pr_link:
                    j_items = (
                        db.session.query(
                            JobWork,
                            Product.sku,
                            Product.name,
                            Product.image_url,
                            Product.unit_of_measure,
                        )
                        .join(Product, JobWork.skuid == Product.id)
                        .filter(JobWork.prid == pr_link.prid)
                        .all()
                    )
                    job_work_items.extend(
                        [
                            (j, s, n, i, sku_code_str, uom_j)
                            for j, s, n, i, uom_j in j_items
                        ]
                    )

        result = []
        po_balance_amount = 0
        previously_received_amount = 0
        is_job_work_po = len(job_work_items) > 0

        # Calculate Advance Paid from Payments table (Only 'Advance' type)
        payments = Payment.query.filter_by(
            po_number=po_number, payment_type="Advance"
        ).all()
        advance_paid = sum([float(p.amount) for p in payments if p.amount])

        total_po_amount = 0
        total_received_amount = 0

        # Calculate total received from previous Gate Entries and track by SKU
        # Only include Inward gate entries (ignore Outward)
        previous_ges = GateEntry.query.filter_by(
            po_number=po_number, is_inward=True
        ).all()
        received_qty_by_sku = {}
        for ge in previous_ges:
            if ge.identified_items:
                for item in ge.identified_items:
                    r_qty = item.get("received_qty") or item.get("qty") or 0
                    r_rate = item.get("rate") or 0
                    total_received_amount += float(r_qty) * float(r_rate)

                    sku_key = item.get("sku")
                    if sku_key:
                        received_qty_by_sku[sku_key] = received_qty_by_sku.get(
                            sku_key, 0
                        ) + float(r_qty)

        if is_job_work_po:

            previously_received_amount = total_received_amount

            # Job Work: Iterate over the JobWork child items directly
            for j_record, j_sku, j_name, j_img, parent_sku, uom_j in job_work_items:
                qty = j_record.qty or 0
                rate = j_record.Vendor_rate or 0
                total_po_amount += qty * rate

                # Calculate per-SKU balance
                prev_received = received_qty_by_sku.get(j_sku, 0)
                balance = qty - prev_received

                result.append(
                    {
                        "skuid": j_record.skuid,
                        "sku": j_sku,
                        "product_name": j_name,
                        "image_url": safe_image_url(j_img),
                        "expected_qty": qty,
                        "received_qty": balance,  # Default to remaining balance
                        "rate": rate,
                        "balance_qty": balance,
                        "is_job_work": True,
                        "parent_sku": parent_sku,
                        "is_other_charge": False,
                        "uom": uom_j,
                    }
                )

            po_balance_amount = total_po_amount - total_received_amount

        else:
            # 3. Fetch actual pending items from Tally (OpenPurchaseOrder)
            opo_rows = OpenPurchaseOrder.query.filter_by(order_number=po_number).all()
            total_po_amount = 0

            # OPTIMIZATION: Pre-fetch fallback products in one query to avoid N+1 queries in the loop
            opo_item_names = [opo.item_name for opo in opo_rows if opo.item_name]
            fallback_products_map = {}
            if opo_item_names:
                fallback_prods = (
                    db.session.query(
                        Product.id,
                        Product.sku,
                        Product.name,
                        Product.image_url,
                        Product.unit_of_measure,
                    )
                    .filter(
                        (Product.sku.in_(opo_item_names))
                        | (Product.name.in_(opo_item_names))
                    )
                    .all()
                )
                for p_id, p_sku, p_name, p_img, p_uom in fallback_prods:
                    prod_data = {"id": p_id, "uom": p_uom, "img": p_img}
                    if p_sku:
                        fallback_products_map[p_sku.strip().lower()] = prod_data
                    if p_name:
                        fallback_products_map[p_name.strip().lower()] = prod_data

            for opo in opo_rows:
                item_name_clean = (opo.item_name or "").strip().lower()

                matched_sku = None
                matched_name = opo.item_name
                matched_img = None
                matched_skuid = None
                matched_uom = None

                # Helper to check match
                def is_match(db_name, db_sku):
                    n = (db_name or "").strip().lower()
                    s = (db_sku or "").strip().lower()
                    if n == item_name_clean or s == item_name_clean:
                        return True
                    # Fallback substring match
                    if len(n) > 4 and (n in item_name_clean or item_name_clean in n):
                        return True
                    return False

                # Search in standard SKUs if not found
                for s_record, sku_code, product_name, img, uom_s in skus_with_details:
                    if is_match(product_name, sku_code):
                        matched_sku = sku_code
                        matched_name = product_name
                        matched_img = img
                        matched_skuid = s_record.skuid
                        matched_uom = uom_s
                        break

                # If still not found, it might be an extra charge (Freight, etc) or unknown product
                if not matched_sku:
                    matched_sku = opo.item_name

                # Check if it looks like an extra charge to flag it for the frontend
                is_other = False
                if any(
                    x in item_name_clean
                    for x in [
                        "freight",
                        "shipping",
                        "cgst",
                        "sgst",
                        "igst",
                        "tax",
                        "discount",
                    ]
                ):
                    is_other = True

                # Attempt a direct match against the pre-fetched Product DB map if UOM is still missing
                if not matched_uom and not is_other:
                    search_term = (matched_sku or matched_name or "").strip().lower()
                    if search_term in fallback_products_map:
                        prod_data = fallback_products_map[search_term]
                        matched_uom = prod_data["uom"]
                        if not matched_skuid:
                            matched_skuid = prod_data["id"]
                        if not matched_img:
                            matched_img = prod_data["img"]

                ordered_qty = (
                    opo.ordered_quantity if opo.ordered_quantity is not None else 0
                )
                item_rate = opo.rate or 0

                # Use strictly the historical identified json sums (bypassing Tally sync delays)
                prev_received_qty = received_qty_by_sku.get(matched_sku, 0)

                # Default received is what's left
                default_received = ordered_qty - prev_received_qty

                # Add to total PO balance amount and total PO amount
                po_balance_amount += default_received * item_rate
                total_po_amount += ordered_qty * item_rate
                previously_received_amount += prev_received_qty * item_rate

                result.append(
                    {
                        "skuid": matched_skuid,
                        "sku": matched_sku,
                        "product_name": matched_name,
                        "image_url": safe_image_url(matched_img),
                        "expected_qty": ordered_qty,
                        "received_qty": default_received,
                        "rate": item_rate,
                        "balance_qty": default_received,
                        "is_job_work": False,
                        "parent_sku": None,
                        "is_other_charge": is_other,
                        "uom": matched_uom,
                    }
                )

        return APIResponse.respond(
            {
                "items": result,
                "po_balance_amount": po_balance_amount,
                "total_po_amount": total_po_amount,
                "advance_paid": advance_paid,
                "previously_received_amount": previously_received_amount,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return {"message": "Internal Server Error", "error": str(e)}, 500


@gate_entry_resource.route("/qc/create-batch", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def create_qc_batch(user_id, user_role):
    data = request.get_json()
    gate_entry_id = data.get("gate_entry_id")
    batch_no = data.get("batch_no")  # e.g., "BATCH-1"

    try:
        new_batch = QCBatch(
            gate_entry_id=gate_entry_id,
            batch_no=batch_no,
            status="in_progress",
            created_by=user_id,
            start_time=helpers.get_ist_now(),
        )
        db.session.add(new_batch)
        db.session.commit()

        return APIResponse.respond(
            {
                "id": new_batch.id,
                "batch_no": new_batch.batch_no,
                "status": new_batch.status,
                "start_time": new_batch.start_time.isoformat(),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        print("Error updating remarks:", e)
        return {"message": "Internal Server Error", "error": str(e)}, 500


def _is_job_work_sfg(material_type) -> bool:
    """Return True if material_type is Job Work SFG (production floor, no Vinculum AdjKey)."""
    mat = str(material_type or "").strip().lower().replace("_", " ")
    return mat.startswith("4") or "job work sfg" in mat


def _send_qc_batch_approval_email(batch, entry, items, request_host_url=None) -> bool:
    """Send the 'Approve QC Batch' email to the designated warehouse/material owner."""
    if not entry or not entry.material_type:
        return False

    email_mapping = {
        "1": [
            "sabina.shaikh@hairdramacompany.com",
            "utsav@hairdramacompany.com",
        ],
        "2": ["inv.ahmd@hairdramacompany.com"],
        "3": [
            "sabina.shaikh@hairdramacompany.com",
            "utsav@hairdramacompany.com",
        ],
        "4": ["inv.ahmd@hairdramacompany.com"],
        "5": ["nagji@hairdramacompany.com"],
    }
    prefix = str(entry.material_type).split(":")[0].strip()

    if entry.location == "Delhi":
        owner_emails = ["veerendra.kumar@hairdramacompany.com"]
    else:
        owner_emails = email_mapping.get(prefix, [])

    if not owner_emails:
        return False

    from core.libs.helpers import send_warehouse_email
    from core.models.product import Product

    batch_received = sum(int(item.get("qc_qty") or 0) for item in items)
    batch_passed = sum(int(item.get("passed") or 0) for item in items)
    batch_failed = sum(int(item.get("failed") or 0) for item in items)

    host_url = request_host_url if request_host_url is not None else (
        request.host_url if has_request_context() else None
    )
    approve_url = f"{helpers.get_api_base_url(host_url)}/procurement/gate-entry/qc/batch-mark-received/{batch.id}"

    sku_ids = [
        int(item.get("sku_id") or 0)
        for item in items
        if item.get("sku_id")
    ]
    product_map = {}
    if sku_ids:
        products = Product.query.filter(Product.id.in_(sku_ids)).all()
        product_map = {p.id: p.sku for p in products}

    items_html = """
    <table style="width: 100%; border-collapse: collapse; margin-top: 15px; border: 1px solid #ddd;">
        <thead>
            <tr style="background-color: #f4f4f4;">
                <th style="padding: 10px; border: 1px solid #ddd; text-align: left;">SKU</th>
                <th style="padding: 10px; border: 1px solid #ddd; text-align: right;">Checked</th>
                <th style="padding: 10px; border: 1px solid #ddd; text-align: right;">Passed</th>
                <th style="padding: 10px; border: 1px solid #ddd; text-align: right;">Failed</th>
            </tr>
        </thead>
        <tbody>
    """
    for item in items:
        s_id = int(item.get("sku_id") or 0)
        if not s_id:
            continue
        sku_name = product_map.get(s_id, f"Unknown (ID: {s_id})")
        qc_qty = int(item.get("qc_qty") or 0)
        passed = int(item.get("passed") or 0)
        failed = int(item.get("failed") or 0)

        items_html += f"""
            <tr>
                <td style="padding: 10px; border: 1px solid #ddd;">{sku_name}</td>
                <td style="padding: 10px; border: 1px solid #ddd; text-align: right;">{qc_qty}</td>
                <td style="padding: 10px; border: 1px solid #ddd; text-align: right; color: #28a745;">{passed}</td>
                <td style="padding: 10px; border: 1px solid #ddd; text-align: right; color: #dc3545;">{failed}</td>
            </tr>
        """
    items_html += "</tbody></table>"

    html_content = f"""
    <html>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <h2>QC Batch Completed: {batch.batch_no} (Gate Entry {entry.gate_entry_no})</h2>
        <p><strong>Material Type:</strong> {entry.material_type}</p>
        <div style="display: flex; gap: 20px; margin-bottom: 15px;">
            <div><strong>Total Checked:</strong> {batch_received}</div>
            <div><strong>Total Passed:</strong> <span style="color: #28a745;">{batch_passed}</span></div>
            <div><strong>Total Failed:</strong> <span style="color: #dc3545;">{batch_failed}</span></div>
        </div>

        <h4>Itemized Details:</h4>
        {items_html}
        <br/>
        <p>Please confirm receipt of this QC Batch by clicking the button below:</p>
        <a href="{approve_url}" style="display: inline-block; padding: 10px 20px; color: #fff; background-color: #28a745; text-decoration: none; border-radius: 5px; font-weight: bold;">Approve QC Batch</a>
    </body>
    </html>
    """
    return bool(
        send_warehouse_email(
            subject=f"Action Required: QC Batch {batch.batch_no} Completed for Gate Entry {entry.gate_entry_no}",
            recipients=owner_emails,
            html=html_content,
            timeout=15,
        )
    )


@gate_entry_resource.route("/qc/save-batch-items", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def save_batch_items(user_id, user_role):
    data = request.get_json()
    batch_id = data.get("batch_id")
    items = data.get("items", [])
    finalize_batch = data.get("finalize_batch", False)

    try:
        # Use filter_by to be safe with column names
        batch = QCBatch.query.filter_by(id=batch_id).first()
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        entry = GateEntry.query.get(batch.gate_entry_id) if batch else None
        is_delhi = bool(entry and str(entry.location or "").strip().lower() == "delhi")
        is_job_work_sfg = _is_job_work_sfg(entry.material_type if entry else None)
        skip_vinculum = is_delhi or is_job_work_sfg

        # 1. Update items in-place (Update existing, add new, delete removed)
        existing_items = QCBatchItem.query.filter_by(batch_id=batch_id).all()
        existing_item_map = {item.sku_id: item for item in existing_items}

        incoming_sku_ids = set()

        for item in items:
            sku_id = int(item.get("sku_id") or 0)
            if not sku_id:
                continue
            incoming_sku_ids.add(sku_id)

            qc_qty = int(item.get("qc_qty") or 0)
            passed = int(item.get("passed") or 0)
            failed = int(item.get("failed") or 0)
            vinculum_qty = int(item.get("vinculum_qty") or 0)
            vinculum_adj_key = str(item.get("vinculum_adj_key") or "").strip()
            remarks = item.get("remarks") or ""

            # Vinculum Adjustment Key is compulsory ONLY when Vinculum inwarding applies (not Delhi, not Job Work SFG)
            if finalize_batch and passed > 0 and not skip_vinculum:
                if not vinculum_adj_key:
                    return APIResponse.respond(
                        {
                            "message": "Adjustment Key (AdjKey) is compulsory for all passed items to Complete & Lock the batch.",
                            "error": "Missing Adjustment Key",
                        },
                        400,
                    )
                # Check for duplicate key across other batches to prevent double-inwarding
                dup_key = (
                    QCBatchItem.query.filter(
                        QCBatchItem.vinculum_adj_key == vinculum_adj_key,
                        QCBatchItem.batch_id != batch_id,
                    )
                    .first()
                )
                if dup_key:
                    return APIResponse.respond(
                        {
                            "message": f"Adjustment Key '{vinculum_adj_key}' has already been used in another QC batch (#{dup_key.batch_id}). Duplicate inwarding is blocked.",
                            "error": "Duplicate Adjustment Key",
                        },
                        400,
                    )

            if sku_id in existing_item_map:
                # Update existing
                existing_item = existing_item_map[sku_id]
                existing_item.received_qty = qc_qty
                existing_item.passed_qty = passed
                existing_item.failed_qty = failed
                existing_item.vinculum_qty_added = vinculum_qty
                existing_item.vinculum_adj_key = vinculum_adj_key
                existing_item.item_remarks = remarks
            else:
                # Add new
                new_item = QCBatchItem(
                    batch_id=batch_id,
                    sku_id=sku_id,
                    received_qty=qc_qty,
                    passed_qty=passed,
                    failed_qty=failed,
                    vinculum_qty_added=vinculum_qty,
                    vinculum_adj_key=vinculum_adj_key,
                    item_remarks=remarks,
                )
                db.session.add(new_item)

        # Delete any items that are no longer in the batch
        # First check and delete their dependent worker sessions to avoid FK violations
        for sku_id, existing_item in existing_item_map.items():
            if sku_id not in incoming_sku_ids:
                QCWorkerSession.query.filter_by(batch_item_id=existing_item.id).delete()
                db.session.delete(existing_item)

        # 2. Logic: Handle Locking vs Drafting
        if finalize_batch:
            batch.status = "completed"

            # 🆕 PUSH TO HERO ALLOCATION BUCKET
            try:
                from core.models.product import Product
                from core.apis.planner.hero_planner import (
                    push_to_hero_allocation_bucket,
                )

                for item in items:
                    sku_id = int(item.get("sku_id") or 0)
                    vin_qty = float(item.get("vinculum_qty") or 0)
                    if vin_qty > 0 and sku_id:
                        prod = db.session.get(Product, sku_id)
                        if prod:
                            push_to_hero_allocation_bucket(
                                prod.sku,
                                vin_qty,
                                "GATE_ENTRY",
                                batch.gate_entry_id,
                            )
            except Exception as e:
                print(f"Failed to push QC batch to hero bucket: {e}")

            try:
                from core.apis.planner.beauty_planner import invalidate_planner_cache

                invalidate_planner_cache()
            except Exception:
                pass

            # Get current time as datetime object
            now_val = helpers.get_ist_now()
            if isinstance(now_val, str):
                now_dt = datetime.strptime(now_val.split(".")[0], "%Y-%m-%d %H:%M:%S")
            else:
                now_dt = now_val

            batch.end_time = now_dt

            # Calculate Duration only if start_time exists
            if batch.start_time:
                st = batch.start_time
                if isinstance(st, str):
                    try:
                        st = datetime.strptime(st.split(".")[0], "%Y-%m-%d %H:%M:%S")
                    except:
                        st = now_dt

                # Ensure both are offset-naive before subtracting
                st_naive = (
                    st.replace(tzinfo=None)
                    if hasattr(st, "tzinfo") and st.tzinfo is not None
                    else st
                )
                now_naive = (
                    now_dt.replace(tzinfo=None)
                    if hasattr(now_dt, "tzinfo") and now_dt.tzinfo is not None
                    else now_dt
                )

                diff = now_naive - st_naive
                batch.duration_seconds = int(diff.total_seconds())

            # 🆕 Send Email to Owner for this Batch
            entry = GateEntry.query.get(batch.gate_entry_id)
            try:
                _send_qc_batch_approval_email(batch, entry, items)
            except Exception as e:
                print(f"Failed to send QC batch approval email: {e}")
        else:
            # 🚀 Save Progress path: keep it editable
            batch.status = "in_progress"

        db.session.commit()
        if finalize_batch:
            try:
                from core.apis.planner.beauty_planner import (
                    sync_po_deliveries_to_planner,
                )

                sync_po_deliveries_to_planner()
            except Exception as pe:
                print(f"Warning: Failed to sync planner after QC finalize: {pe}")
        return APIResponse.respond({"message": "Batch synced successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()  # Check terminal for the exa


def send_jobwork_vinculum_email(batch, entry):
    """Sends Vinculum Stock Inward Confirmation email for Job Work FG QC Batch."""
    try:
        from core.models.product import Product
        from core.libs.helpers import (
            send_warehouse_email,
            get_view_timestamp,
            get_ist_now,
        )

        vinculum_rows = ""
        total_passed_qty = 0
        for b_item in batch.items:
            prod = Product.query.get(b_item.sku_id)
            sku_code = prod.sku if prod else f"SKU-{b_item.sku_id}"
            bin_loc = prod.bin if prod and prod.bin else "-"
            passed = int(b_item.passed_qty or 0)
            total_passed_qty += passed

            vinculum_rows += f"""
            <tr>
                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">Inventory Increase</td>
                <td style="padding: 8px; border: 1px solid #ddd;">{sku_code}</td>
                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">{bin_loc}</td>
                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;"></td>
                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">{passed}</td>
                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">Misc</td>
                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">Increase Inventory</td>
            </tr>
            """

        formatted_date = get_view_timestamp(get_ist_now())

        vinculum_html = f"""
        <div style="font-family: Arial, sans-serif; color: #333; max-width: 800px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
            <h3 style="color: #0f172a; border-bottom: 2px solid #3b82f6; padding-bottom: 8px; margin-top: 0;">
                Vinculum Stock Inward Confirmation - Job Work FG
            </h3>
            <p>Dear Team,</p>
            <p>QC Batch <b>{batch.batch_no}</b> for Gate Entry <b>{entry.gate_entry_no}</b> (PO: <b>{entry.po_number or 'N/A'}</b>) has been approved and received by Drashty (Warehouse).</p>
            <p>The following finished goods quantities have been confirmed and are ready for Vinculum Stock Inward:</p>

            <table style="width: 100%; border-collapse: collapse; font-family: sans-serif; margin-top: 15px; font-size: 13px;">
                <thead>
                    <tr style="background-color: #f1f5f9; color: #334155;">
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: center;">Stock adj Mode</th>
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: left;">SKU</th>
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: center;">Adjusted Bin</th>
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: center;">ID</th>
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: center;">Qty</th>
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: center;">Reason</th>
                        <th style="padding: 8px; border: 1px solid #ddd; text-align: center;">Remarks</th>
                    </tr>
                </thead>
                <tbody>
                    {vinculum_rows}
                </tbody>
            </table>

            <div style="margin-top: 20px; font-size: 13px; color: #475569; background-color: #f8fafc; padding: 12px; border-radius: 6px; border: 1px solid #e2e8f0;">
                <div><b>Total Passed Quantity:</b> <span style="color: #28a745; font-weight: bold;">{total_passed_qty} units</span></div>
                <div><b>Vendor:</b> {entry.vendor_name or 'N/A'}</div>
                <div><b>Confirmed At:</b> {formatted_date}</div>
            </div>

            <p style="margin-top: 25px; font-size: 13px;">
                Thanks,<br/>
                <b>Production & Warehouse Operations - HDC</b>
            </p>
        </div>
        """

        v_recipients = [
            "sabina.shaikh@hairdramacompany.com",  # Drashty
            "Preksha@hairdramacompany.com",  # Preksha Ma'am
            "utsav@hairdramacompany.com",  # Utsav
        ]

        sent = send_warehouse_email(
            subject=f"Vinculum Stock Inward Confirmation - Job Work FG: GE #{entry.gate_entry_no} ({batch.batch_no})",
            recipients=v_recipients,
            html=vinculum_html,
        )
        print(f"[EMAIL] send_jobwork_vinculum_email result: {sent} to {v_recipients}")
        return sent
    except Exception as e:
        import traceback

        traceback.print_exc()
        print(f"Failed to send Vinculum confirmation email: {e}")
        return False


@gate_entry_resource.route(
    "/qc/batch/<int:batch_id>/send-vinculum-email", methods=["POST", "GET"]
)
def trigger_vinculum_email(batch_id):
    try:
        from core.models.procurement.QC_Batch import QCBatch

        batch = QCBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"error": "Batch not found"}, 404)
        entry = GateEntry.query.get(batch.gate_entry_id)
        success = send_jobwork_vinculum_email(batch, entry)
        if success:
            return APIResponse.respond(
                {
                    "message": "Vinculum Stock Inward Confirmation email sent successfully!"
                },
                200,
            )
        else:
            return APIResponse.respond(
                {"error": "Failed to send email. Check logs."}, 500
            )
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/qc/batch-mark-received/<int:batch_id>", methods=["GET"])
def mark_qc_batch_received(batch_id):
    try:
        from core.models.procurement.QC_Batch import QCBatch

        batch = QCBatch.query.get(batch_id)
        if not batch:
            return "<h1>Error: Batch not found</h1>", 404

        entry = GateEntry.query.get(batch.gate_entry_id)

        if batch.is_received_by_owner:
            formatted_date = (
                batch.is_received_by_owner_at.strftime("%d-%b-%Y %I:%M %p")
                if batch.is_received_by_owner_at
                else "previously"
            )
            return (
                f"""
            <html>
            <body style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 40px; display: flex; justify-content: center; align-items: center;">
                <div style="background: white; padding: 30px; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); max-width: 600px; width: 100%; border: 1px solid #e2e8f0; text-align: center;">
                    <div style="display: inline-block; width: 48px; height: 48px; background-color: #dcfce7; border-radius: 50%; line-height: 48px; font-size: 24px; color: #16a34a; margin-bottom: 15px;">✓</div>
                    <h2 style="color: #0f172a; margin-top: 0;">QC Batch {batch.batch_no} Already Confirmed</h2>
                    <p style="color: #334155; font-size: 14px;">This QC Batch receipt was already confirmed on <b>{formatted_date}</b>.</p>
                    <p style="color: #64748b; font-size: 12px; margin-top: 10px;">Vinculum Stock Inward notification has already been dispatched.</p>
                </div>
            </body>
            </html>
            """,
                200,
            )

        batch.is_received_by_owner = True
        batch.is_received_by_owner_at = helpers.get_ist_now()

        message = "Success! QC Batch receipt confirmed successfully."

        # 🆕 Handle Job Work FG Vinculum Stock Inward Email Notification
        mat_type_str = str(entry.material_type or "").strip() if entry else ""
        is_job_work_fg = mat_type_str.startswith("3") or "Job Work FG" in mat_type_str

        if is_job_work_fg and batch.items:
            # Check if notification was already sent for items in this batch to prevent duplicates
            already_sent = any(b_item.is_vinculum_updated for b_item in batch.items)

            # 1. Update batch items vinculum flags
            for b_item in batch.items:
                b_item.is_vinculum_updated = True
                b_item.vinculum_updated_at = helpers.get_ist_now()
                b_item.vinculum_qty_added = b_item.passed_qty

            # 2. Send Vinculum Stock Inward email only once
            if not already_sent:
                email_sent = send_jobwork_vinculum_email(batch, entry)
                if email_sent:
                    message += "<br/><br/><b>Vinculum Stock Inward notification sent to Preksha Ma'am and Warehouse team.</b>"

        # 🆕 Check if the Gate Entry is waiting for this batch
        if entry and entry.status in ["qc_receipient_pending", "qc_pending"]:
            # Are ALL completed batches now received by the owner?
            all_received = all(
                [
                    b.is_received_by_owner
                    for b in entry.qc_batches
                    if b.status == "completed"
                ]
            )
            if all_received:
                has_challan, has_invoice = get_invoice_flags(entry.id)
                is_challan = (has_challan and not has_invoice) or bool(
                    entry.is_challan_flow and not has_invoice
                )
                if is_challan:
                    entry.status = "invoice_pending"
                    message += "<br/><br/><b>All batches have been received. Gate Entry has successfully been moved to Invoice Pending (Challan Flow).</b>"
                else:
                    entry.status = "pending_pb"
                    message += "<br/><br/><b>All batches have been received. Gate Entry has successfully been moved to Purchase Booking.</b>"
                entry.is_received_by_owner = True
                entry.is_received_by_owner_at = helpers.get_ist_now()

        db.session.commit()
        try:
            from core.apis.planner.beauty_planner import sync_po_deliveries_to_planner

            sync_po_deliveries_to_planner()
        except Exception as pe:
            print(f"Warning: Failed to sync planner after QC batch receive: {pe}")

        styled_response = f"""
        <html>
        <body style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 40px; display: flex; justify-content: center; align-items: center;">
            <div style="background: white; padding: 30px; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); max-width: 600px; width: 100%; border: 1px solid #e2e8f0;">
                <div style="text-align: center; margin-bottom: 20px;">
                    <div style="display: inline-block; width: 48px; height: 48px; background-color: #dcfce7; border-radius: 50%; line-height: 48px; font-size: 24px; color: #16a34a;">✓</div>
                </div>
                <h2 style="color: #0f172a; text-align: center; margin-top: 0;">QC Batch Confirmed</h2>
                <div style="color: #334155; font-size: 14px; line-height: 1.6; margin-top: 15px;">
                    {message}
                </div>
            </div>
        </body>
        </html>
        """
        return styled_response, 200

    except Exception as e:
        db.session.rollback()
        return f"<h1>Error processing request: {str(e)}</h1>", 500


@gate_entry_resource.route("/qc/unlock-batch/<int:batch_id>", methods=["POST"])
@check_jwt
@role_required([7])
def unlock_qc_batch(user_id, user_role, batch_id):
    """Unlock a completed/locked QC batch so it can be edited again (Dev role only)."""
    try:
        batch = QCBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        if batch.status != "completed":
            return APIResponse.respond(
                {"message": "Batch is not locked."}, 400
            )

        batch.status = "in_progress"
        batch.end_time = None
        batch.is_received_by_owner = False
        batch.is_received_by_owner_at = None

        entry = GateEntry.query.get(batch.gate_entry_id)
        if entry:
            if entry.qc_completed:
                entry.qc_completed = False
                entry.is_received_by_owner = False
                entry.is_received_by_owner_at = None
            if entry.status in [
                "qc_receipient_pending",
                "pending_pb",
                "invoice_pending",
                "qc_review_pending",
                "pending_receipt_approval",
            ]:
                entry.status = "qc_pending"
            entry.updated_by = user_id

        db.session.commit()
        return APIResponse.respond(
            {"message": f"Batch {batch.batch_no} unlocked successfully."}, 200
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@gate_entry_resource.route("/qc/resend-approval/<int:batch_id>", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def resend_qc_batch_approval(user_id, user_role, batch_id):
    """Resend the 'Approve QC Batch' email for a completed, unapproved QC batch."""
    try:
        batch = QCBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        if batch.status != "completed":
            return APIResponse.respond(
                {"message": "Only completed batches can resend approval emails."}, 400
            )

        if batch.is_received_by_owner:
            return APIResponse.respond(
                {"message": "This batch has already been approved by the owner."}, 400
            )

        entry = GateEntry.query.get(batch.gate_entry_id)
        if not entry:
            return APIResponse.respond({"message": "Gate Entry not found"}, 404)

        items_payload = [
            {
                "sku_id": item.sku_id,
                "qc_qty": item.received_qty,
                "passed": item.passed_qty,
                "failed": item.failed_qty,
            }
            for item in (batch.items or [])
        ]
        sent = _send_qc_batch_approval_email(batch, entry, items_payload)
        if not sent:
            return APIResponse.respond(
                {"message": "Failed to send approval email. Check material type or mail configuration."},
                500,
            )

        return APIResponse.respond(
            {"message": f"Approval email resent for {batch.batch_no}."}, 200
        )
    except Exception as e:
        return APIResponse.respond({"message": str(e)}, 500)


MAX_BULK_RESEND_IDS = 50
BULK_RESEND_CHUNK_SIZE = 10


def _validate_gate_entry_ids(gate_entry_ids, max_count=None):
    """Validate and deduplicate a non-empty list of positive integer GateEntry IDs."""
    if not isinstance(gate_entry_ids, list) or len(gate_entry_ids) == 0:
        return None, "Explicit non-empty 'gate_entry_ids' list is required."

    normalized_ids = []
    seen_ids = set()
    for raw_id in gate_entry_ids:
        if isinstance(raw_id, bool) or not isinstance(raw_id, int) or raw_id <= 0:
            return None, "All 'gate_entry_ids' must be positive integers."
        if raw_id not in seen_ids:
            seen_ids.add(raw_id)
            normalized_ids.append(raw_id)

    if max_count is not None and len(normalized_ids) > max_count:
        return None, f"At most {max_count} 'gate_entry_ids' may be processed per request."

    return normalized_ids, None


def _pending_approval_filter():
    """Return the SQLAlchemy filter matching GateEntries awaiting QC batch or GRN receipt approval."""
    return or_(
        GateEntry.status.in_(["qc_receipient_pending", "pending_receipt_approval"]),
        and_(
            GateEntry.status == "qc_pending",
            GateEntry.qc_batches.any(
                and_(
                    QCBatch.status == "completed",
                    or_(
                        QCBatch.is_received_by_owner == False,
                        QCBatch.is_received_by_owner.is_(None),
                    ),
                )
            ),
        ),
    )


def _process_bulk_resend_chunks(app_obj, entry_ids, host_url):
    """Send pending QC batch and GRN approval emails in bounded chunks inside a background thread."""
    with app_obj.app_context():
        qc_batch_emails_sent = 0
        grn_emails_sent = 0
        failed_count = 0
        try:
            for start in range(0, len(entry_ids), BULK_RESEND_CHUNK_SIZE):
                chunk_ids = entry_ids[start : start + BULK_RESEND_CHUNK_SIZE]
                chunk_entries = (
                    GateEntry.query.options(
                        joinedload(GateEntry.qc_batches).joinedload(QCBatch.items)
                    )
                    .filter(GateEntry.id.in_(chunk_ids), _pending_approval_filter())
                    .all()
                )
                for entry in chunk_entries:
                    if entry.status == "pending_receipt_approval":
                        try:
                            if _send_gate_entry_receipt_approval_email(
                                entry, request_host_url=host_url
                            ):
                                grn_emails_sent += 1
                            else:
                                failed_count += 1
                        except Exception as ex:
                            print(f"Bulk resend GRN approval failed for GE {entry.id}: {ex}")
                            failed_count += 1
                    else:
                        for batch in entry.qc_batches or []:
                            if batch.status == "completed" and not batch.is_received_by_owner:
                                items_payload = [
                                    {
                                        "sku_id": item.sku_id,
                                        "qc_qty": item.received_qty,
                                        "passed": item.passed_qty,
                                        "failed": item.failed_qty,
                                    }
                                    for item in (batch.items or [])
                                ]
                                try:
                                    if _send_qc_batch_approval_email(
                                        batch,
                                        entry,
                                        items_payload,
                                        request_host_url=host_url,
                                    ):
                                        qc_batch_emails_sent += 1
                                    else:
                                        failed_count += 1
                                except Exception as ex:
                                    print(
                                        f"Bulk resend QC batch failed for batch {batch.id}: {ex}"
                                    )
                                    failed_count += 1
        except Exception as e:
            print(f"Background bulk resend failed: {e}")
        finally:
            db.session.remove()
            print(
                f"[EMAIL] Background bulk resend finished: "
                f"qc_sent={qc_batch_emails_sent}, grn_sent={grn_emails_sent}, failed={failed_count}"
            )


@gate_entry_resource.route("/qc/bulk-resend-approval", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def bulk_resend_pending_approvals(user_id, user_role):
    """Bulk resend pending QC batch & GRN receipt approval emails in a bounded background job."""
    try:
        data = request.get_json(silent=True) or {}
        location = (data.get("location") or "").strip()
        normalized_ids, err_msg = _validate_gate_entry_ids(
            data.get("gate_entry_ids"), max_count=MAX_BULK_RESEND_IDS
        )
        if err_msg:
            return APIResponse.respond({"message": err_msg}, 400)

        query = GateEntry.query.with_entities(GateEntry.id).filter(
            GateEntry.id.in_(normalized_ids),
            _pending_approval_filter(),
        )

        if location and location.lower() != "all":
            query = query.filter(GateEntry.location == location)

        matched_ids = [row[0] for row in query.limit(MAX_BULK_RESEND_IDS).all()]
        if not matched_ids:
            return APIResponse.respond(
                {
                    "message": "No pending approval entries matched the selected IDs.",
                    "queued": False,
                    "queued_entries": 0,
                    "qc_batch_emails_sent": 0,
                    "grn_emails_sent": 0,
                    "total_sent": 0,
                    "failed_count": 0,
                },
                200,
            )

        app_obj = current_app._get_current_object()
        host_url = request.host_url
        thread = threading.Thread(
            target=_process_bulk_resend_chunks,
            args=(app_obj, matched_ids, host_url),
            daemon=True,
        )
        thread.start()

        return APIResponse.respond(
            {
                "message": (
                    f"Queued approval email resend for {len(matched_ids)} pending "
                    f"entry(ies) in the background."
                ),
                "queued": True,
                "queued_entries": len(matched_ids),
                "chunk_size": BULK_RESEND_CHUNK_SIZE,
            },
            202,
        )
    except Exception as e:
        return APIResponse.respond({"message": str(e)}, 500)


@gate_entry_resource.route("/qc/bulk-clear-pending-approvals", methods=["POST"])
@check_jwt
@role_required([7])
def bulk_clear_pending_approvals(user_id, user_role):
    """One-shot Dev action to approve explicit pending QC/GRN entries and route them to PB or Invoice Pending."""
    try:
        from core.models.procurement.po_delivery_monitoring import AuditLog

        data = request.get_json(silent=True) or {}
        location = (data.get("location") or "").strip()
        normalized_ids, err_msg = _validate_gate_entry_ids(data.get("gate_entry_ids"))
        if err_msg:
            return APIResponse.respond({"message": err_msg}, 400)

        query = GateEntry.query.options(
            joinedload(GateEntry.qc_batches)
        ).filter(
            GateEntry.id.in_(normalized_ids),
            _pending_approval_filter(),
        )

        if location and location.lower() != "all":
            query = query.filter(GateEntry.location == location)

        entries = query.all()
        now_dt = helpers.get_ist_now_datetime()
        now_iso = now_dt.isoformat()

        actor = User.query.get(user_id)
        actor_label = (
            f"{actor.name} (id={user_id}, role={user_role})"
            if actor and getattr(actor, "name", None)
            else f"user_id={user_id}, role={user_role}"
        )

        cleared_count = 0
        moved_to_pb = 0
        moved_to_invoice_pending = 0

        for entry in entries:
            prev_status = entry.status
            prev_qc_completed = entry.qc_completed
            prev_received_by_owner = entry.is_received_by_owner
            prev_received_by_owner_at = (
                entry.is_received_by_owner_at.isoformat()
                if entry.is_received_by_owner_at
                else None
            )
            changed_batch_ids = []

            if entry.status in ["qc_receipient_pending", "qc_pending"]:
                for batch in entry.qc_batches or []:
                    if batch.status == "completed" and not batch.is_received_by_owner:
                        prev_batch_received = batch.is_received_by_owner
                        prev_batch_received_at = (
                            batch.is_received_by_owner_at.isoformat()
                            if batch.is_received_by_owner_at
                            else None
                        )
                        batch.is_received_by_owner = True
                        batch.is_received_by_owner_at = now_dt
                        changed_batch_ids.append(batch.id)

                        db.session.add(
                            AuditLog(
                                entity_name="qc_batch",
                                entity_id=str(batch.id),
                                action="BULK_CLEAR_APPROVAL",
                                old_value={
                                    "gate_entry_id": entry.id,
                                    "gate_entry_no": entry.gate_entry_no,
                                    "batch_no": batch.batch_no,
                                    "is_received_by_owner": prev_batch_received,
                                    "is_received_by_owner_at": prev_batch_received_at,
                                },
                                new_value={
                                    "gate_entry_id": entry.id,
                                    "gate_entry_no": entry.gate_entry_no,
                                    "batch_no": batch.batch_no,
                                    "is_received_by_owner": True,
                                    "is_received_by_owner_at": now_iso,
                                    "vinculum_updated": False,
                                    "outcome": "batch_marked_received_without_vinculum_write",
                                    "actor_id": user_id,
                                    "actor_role": user_role,
                                },
                                user_id=actor_label,
                                timestamp=now_dt,
                            )
                        )
                entry.qc_completed = True

            entry.is_received_by_owner = True
            entry.is_received_by_owner_at = now_dt
            entry.updated_by = user_id

            has_challan, has_invoice = get_invoice_flags(entry.id)
            is_challan = (has_challan and not has_invoice) or bool(
                entry.is_challan_flow and not has_invoice
            )
            if is_challan:
                entry.status = "invoice_pending"
                moved_to_invoice_pending += 1
            else:
                entry.status = "pending_pb"
                moved_to_pb += 1

            db.session.add(
                AuditLog(
                    entity_name="gate_entry",
                    entity_id=str(entry.id),
                    action="BULK_CLEAR_APPROVAL",
                    old_value={
                        "gate_entry_no": entry.gate_entry_no,
                        "location": entry.location,
                        "status": prev_status,
                        "qc_completed": prev_qc_completed,
                        "is_received_by_owner": prev_received_by_owner,
                        "is_received_by_owner_at": prev_received_by_owner_at,
                    },
                    new_value={
                        "gate_entry_no": entry.gate_entry_no,
                        "location": entry.location,
                        "status": entry.status,
                        "qc_completed": entry.qc_completed,
                        "is_received_by_owner": True,
                        "is_received_by_owner_at": now_iso,
                        "changed_batch_ids": changed_batch_ids,
                        "outcome": f"cleared_and_routed_to_{entry.status}",
                        "actor_id": user_id,
                        "actor_role": user_role,
                    },
                    user_id=actor_label,
                    timestamp=now_dt,
                )
            )

            cleared_count += 1

        db.session.commit()

        if cleared_count > 0:
            try:
                from core.apis.planner.beauty_planner import sync_po_deliveries_to_planner

                sync_po_deliveries_to_planner()
            except Exception as pe:
                print(f"Warning: Failed to sync planner after bulk clear: {pe}")

        return APIResponse.respond(
            {
                "message": (
                    f"Cleared {cleared_count} pending entry(ies): "
                    f"{moved_to_pb} moved to Purchase Booking, "
                    f"{moved_to_invoice_pending} moved to Invoice Pending."
                ),
                "cleared_count": cleared_count,
                "moved_to_pb": moved_to_pb,
                "moved_to_invoice_pending": moved_to_invoice_pending,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@gate_entry_resource.route("/qc/delete-batch/<int:batch_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def delete_qc_batch(user_id, user_role, batch_id):
    try:
        batch = QCBatch.query.get(batch_id)
        if not batch:
            return APIResponse.respond({"message": "Batch not found"}, 404)

        # Delete associated worker sessions first to prevent foreign key errors
        items = QCBatchItem.query.filter_by(batch_id=batch_id).all()
        for item in items:
            QCWorkerSession.query.filter_by(batch_item_id=item.id).delete()

        # Delete associated items first
        QCBatchItem.query.filter_by(batch_id=batch_id).delete()

        # Delete the batch header
        db.session.delete(batch)
        db.session.commit()

        return APIResponse.respond({"message": "Batch deleted successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@gate_entry_resource.route(
    "/qc/list-batches/<int:gate_entry_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_entry_batches(user_id, user_role, gate_entry_id):
    try:
        entry = GateEntry.query.get(gate_entry_id)
        entry_location = entry.location if entry and entry.location else "Ahmedabad"
        is_delhi = bool(entry_location.strip().lower() == "delhi")
        entry_material_type = entry.material_type if entry else None
        is_job_work_sfg = _is_job_work_sfg(entry_material_type)

        batches = (
            QCBatch.query.filter_by(gate_entry_id=gate_entry_id)
            .options(joinedload(QCBatch.items))
            .order_by(QCBatch.created_at.desc())
            .all()
        )

        result = []
        for b in batches:
            items_list = []
            for i in b.items:
                product = Product.query.get(i.sku_id)
                items_list.append(
                    {
                        "id": i.id,
                        "sku_id": i.sku_id,
                        "sku_code": product.sku if product else "N/A",
                        "product_name": product.name if product else "Unknown",
                        "image_url": (
                            safe_image_url(product.image_url) if product else None
                        ),
                        "qc_qty": i.received_qty,
                        "passed": i.passed_qty,
                        "failed": i.failed_qty,
                        "vinculum_qty": i.vinculum_qty_added,
                        "vinculum_adj_key": i.vinculum_adj_key or "",
                        "remarks": i.item_remarks or "",
                    }
                )

            # Get creator's name
            creator_name = "System"
            if b.creator:
                creator_name = (
                    b.creator.name or b.creator.email or f"Worker #{b.created_by}"
                )

            result.append(
                {
                    "id": b.id,
                    "batch_no": b.batch_no,
                    "status": b.status,
                    "location": entry_location,
                    "is_delhi": is_delhi,
                    "material_type": entry_material_type,
                    "is_job_work_sfg": is_job_work_sfg,
                    "created_by_name": creator_name,
                    "duration_seconds": b.duration_seconds,
                    # 🚀 FIXED LINE BELOW
                    "formatted_duration": (
                        helpers.format_seconds_to_hms(b.duration_seconds)
                        if hasattr(helpers, "format_seconds_to_hms")
                        else f"{b.duration_seconds // 60}m {b.duration_seconds % 60}s"
                    ),
                    "is_received_by_owner": b.is_received_by_owner,
                    "is_received_by_owner_at": (
                        b.is_received_by_owner_at.isoformat()
                        if b.is_received_by_owner_at
                        else None
                    ),
                    "items": items_list,
                }
            )

        return APIResponse.respond(result, 200)
    except Exception as e:
        # print traceback to see if anything else is breaking
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"message": str(e)}, 500)


@gate_entry_resource.route(
    "/qc/finalize-gate-entry/<int:gate_entry_id>", methods=["POST"]
)
@check_jwt
def finalize_qc_for_gate_entry(user_id, user_role, gate_entry_id):
    try:
        entry = GateEntry.query.get(gate_entry_id)
        if not entry:
            return APIResponse.respond({"message": "Entry not found"}, 404)

        # 1. Check for incomplete batches
        incomplete_batches = QCBatch.query.filter(
            QCBatch.gate_entry_id == gate_entry_id, QCBatch.status != "completed"
        ).count()

        if incomplete_batches > 0:
            return APIResponse.respond(
                {
                    "message": f"Please lock all {incomplete_batches} active batches first"
                },
                400,
            )

        # 2. Calculate Total Allocated QC Quantity
        total_qc_qty = (
            db.session.query(func.sum(func.coalesce(QCBatchItem.received_qty, 0)))
            .join(QCBatch, QCBatchItem.batch_id == QCBatch.id)
            .filter(QCBatch.gate_entry_id == gate_entry_id)
            .scalar()
            or 0.0
        )

        total_grn_qty = float(entry.total_grn_qty or 0)

        # DEBUG log to your terminal
        print(
            f"GATE ENTRY {gate_entry_id} -> GRN: {total_grn_qty} | QC Total: {total_qc_qty}"
        )

        # 3. Validation Logic
        if total_qc_qty != total_grn_qty:
            # Allow Admin (ID 1) to bypass mismatch
            if int(user_id) != 1:
                return APIResponse.respond(
                    {
                        "message": f"Quantity Mismatch! GRN expects {total_grn_qty}, but total QC across all batches is {total_qc_qty}.",
                        "grn_qty": total_grn_qty,
                        "qc_qty": total_qc_qty,
                    },
                    400,
                )

        # 4. Compute Failure Rate
        total_passed = (
            db.session.query(func.sum(func.coalesce(QCBatchItem.passed_qty, 0)))
            .join(QCBatch, QCBatchItem.batch_id == QCBatch.id)
            .filter(QCBatch.gate_entry_id == gate_entry_id)
            .scalar()
            or 0.0
        )
        total_failed = (
            db.session.query(func.sum(func.coalesce(QCBatchItem.failed_qty, 0)))
            .join(QCBatch, QCBatchItem.batch_id == QCBatch.id)
            .filter(QCBatch.gate_entry_id == gate_entry_id)
            .scalar()
            or 0.0
        )

        total_checked = total_passed + total_failed
        failure_rate = (
            (total_failed / total_checked * 100) if total_checked > 0 else 0.0
        )

        # 5. Handle Failure Rate Threshold Breach (> 5%)
        if failure_rate > 5.0:
            data = request.get_json(silent=True) or {}
            reason = data.get("reason")
            remarks = data.get("remarks")
            images = data.get("images", [])

            if not reason or not images or len(images) == 0:
                return APIResponse.respond(
                    {
                        "status": "threshold_exceeded",
                        "failure_rate": round(failure_rate, 2),
                        "failed_qty": total_failed,
                        "message": f"QC Failure ({round(failure_rate, 2)}%) exceeds allowed threshold of 5%. Please provide failure reason and upload at least 1 image.",
                    },
                    200,
                )

            # Create QCReview record
            from core.models.procurement.QC_Batch import QCReview, QCReviewImage

            review = QCReview(
                gate_entry_id=gate_entry_id,
                failure_rate=round(failure_rate, 2),
                failed_qty=total_failed,
                reason=reason,
                remarks=remarks,
                status="pending_review",
                submitted_by=user_id,
                submitted_at=helpers.get_ist_now_datetime(),
            )
            db.session.add(review)
            db.session.flush()

            # Create QCReviewImage records
            for img_path in images:
                review_image = QCReviewImage(
                    qc_review_id=review.id, image_path=img_path
                )
                db.session.add(review_image)

            # Update GateEntry status to qc_review_pending
            entry.status = "qc_review_pending"
            entry.updated_by = user_id

            db.session.commit()

            # Email notifications
            It_Email = os.getenv("ITEMAIL", "utsav@hairdramacompany.com")
            qc_manager_email = os.getenv(
                "QCMANAGEREMAIL", "warehouse.ahmd@hairdramacompany.com"
            )
            procurement_head_email = os.getenv(
                "PROCUREMENTHEADEMAIL", "bhavin.solanki@hairdramacompany.com"
            )
            factory_manager_email = os.getenv(
                "FACTORYMANAGEREMAIL", "vivek.pawar@hairdramacompany.com"
            )

            recipients = [
                It_Email,
                qc_manager_email,
                procurement_head_email,
                factory_manager_email,
            ]

            img_html = ""
            for img in images:
                img_name = img.split("/")[-1]
                img_html += f"""
                <div style="display: inline-block; width: 45%; margin-right: 4%; margin-bottom: 15px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; background-color: #f8fafc; padding: 8px; box-sizing: border-box; vertical-align: top; text-align: center;">
                    <img src="{img}" style="width: 100%; max-height: 150px; object-fit: cover; border-radius: 4px;" />
                    <a href="{img}" target="_blank" style="display: block; margin-top: 6px; font-size: 11px; color: #3b82f6; text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600;">{img_name}</a>
                </div>
                """

            html_content = f"""
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
            </head>
            <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #333333; background-color: #f8fafc; margin: 0; padding: 20px;">
              <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06);">
                <div style="background-color: #ef4444; color: #ffffff; padding: 24px; text-align: center;">
                  <h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase;">QC Threshold Breach Alert</h2>
                </div>
                <div style="padding: 24px;">
                  <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; color: #991b1b; padding: 12px 16px; border-radius: 4px; margin-bottom: 20px; font-size: 14px; line-height: 1.5;">
                    <strong>Attention:</strong> A Gate Entry has failed the Quality Control check and exceeded the maximum allowable failure rate threshold.
                  </div>

                  <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Gate Entry No</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #0f172a; font-weight: 700;">
                        <span style="display: inline-block; padding: 4px 8px; font-size: 12px; font-weight: 700; border-radius: 6px; text-transform: uppercase; background-color: #f1f5f9; color: #475569;">{entry.gate_entry_no}</span>
                      </td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Vendor Name</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #0f172a; font-weight: 500;">{entry.vendor_name or entry.parcel_name or "N/A"}</td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">PO Number</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #0f172a; font-weight: 500;">{entry.po_number or "N/A"}</td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Passed Qty</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #10b981; font-weight: 600;">{total_passed}</td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Failed Qty</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #ef4444; font-weight: 600;">{total_failed}</td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Failure Rate</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #ef4444; font-weight: 700;">
                        <span style="display: inline-block; padding: 4px 8px; font-size: 12px; font-weight: 700; border-radius: 6px; text-transform: uppercase; background-color: #fee2e2; color: #ef4444;">{round(failure_rate, 2)}%</span>
                      </td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Reason</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #0f172a; font-weight: 500;">{reason}</td>
                    </tr>
                    <tr>
                      <th style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #64748b; font-weight: 600; width: 35%; background-color: #f8fafc;">Remarks</th>
                      <td style="padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #0f172a; font-weight: 500;">{remarks or "N/A"}</td>
                    </tr>
                  </table>

                  {"<h3 style='font-size: 16px; font-weight: 600; margin: 0 0 16px 0; color: #1e293b; border-bottom: 2px solid #f1f5f9; padding-bottom: 8px;'>QC Inspection Images</h3>" if images else ""}
                  <div style="margin-top: 10px; margin-bottom: 10px;">
                    {img_html}
                  </div>

                  <p style="font-size: 14px; color: #475569; line-height: 1.6; margin-top: 24px; margin-bottom: 0;">
                    This entry is now held in the <strong>QC Review Queue</strong> pending reviewer approval.
                  </p>
                </div>
                <div style="background-color: #f8fafc; padding: 16px 24px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 12px; color: #64748b;">
                  <p style="margin: 0; font-weight: 500;">This is an automated notification from the HairDrama Procurement System.</p>
                </div>
              </div>
            </body>
            </html>
            """

            try:
                send_warehouse_email(
                    subject=f"QC Breach Alert: Gate Entry {entry.gate_entry_no} (Failure: {round(failure_rate, 2)}%)",
                    recipients=recipients,
                    html=html_content,
                )
            except Exception as email_err:
                print(f"Failed to send warehouse breach email: {email_err}")
                import traceback

                traceback.print_exc()

            return APIResponse.respond(
                {
                    "message": "QC Failure exceeds allowed threshold. QC Review record has been submitted for approval."
                },
                200,
            )

        # 6. Success Path (Failure Rate <= 5%)
        # Check if ALL batches have been received by owner
        all_received = all(
            [
                batch.is_received_by_owner
                for batch in entry.qc_batches
                if batch.status == "completed"
            ]
        )

        entry.qc_completed = True
        entry.updated_by = user_id

        if all_received:
            has_challan, has_invoice = get_invoice_flags(entry.id)
            is_challan = (has_challan and not has_invoice) or bool(
                entry.is_challan_flow and not has_invoice
            )
            if is_challan:
                entry.status = (
                    "invoice_pending"  # Move to Challan Pending (Invoice Pending)
                )
            else:
                entry.status = "pending_pb"  # Move straight to Purchase Booking
            entry.is_received_by_owner = True
            entry.is_received_by_owner_at = helpers.get_ist_now()
        else:
            entry.status = "qc_receipient_pending"  # Wait for owner to approve batches
            db.session.commit()
            return APIResponse.respond(
                {
                    "message": "Cannot finalize: Waiting for owner to approve batch receipt.",
                    "error": "Cannot finalize: Waiting for owner to approve batch receipt.",
                },
                400,
            )

        # NOTE: Hero allocation bucket push already happened per-batch in
        # save_batch_items (finalize_batch=True) — every batch must be
        # "completed" before this endpoint can even be reached, so pushing
        # again here would double-count.

        # 🆕 Trigger lead time calculation on success finalization
        try:
            calculate_and_update_vendor_lead_time(entry)
        except Exception as ex:
            print("Error calculating vendor lead time on QC finalization:", ex)

        db.session.commit()

        try:
            from core.apis.planner.beauty_planner import sync_po_deliveries_to_planner

            sync_po_deliveries_to_planner()
        except Exception as pe:
            print(f"Warning: Failed to sync planner after QC finalize gate entry: {pe}")

        return APIResponse.respond(
            {"message": "QC Finalized successfully. Ready for Purchase Booking."}, 200
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"message": "Server Error", "error": str(e)}, 500)


@gate_entry_resource.route("/qc/upload-review-images", methods=["POST"])
@check_jwt
def upload_qc_review_images(user_id, user_role):
    """Upload QC review images to OneDrive."""
    files = request.files.getlist("images")
    if not files:
        files = request.files.getlist("file")
    if not files:
        return {"error": "No files provided"}, 400

    try:
        from core.libs.one_drive import (
            ensure_nested_folder,
            get_public_link,
            get_token,
            upload_file_by_id,
        )
        from uuid import uuid4

        token = get_token()
        folder_id = ensure_nested_folder(token, "qc_review_images")

        UPLOAD_FOLDER = os.path.join(os.getcwd(), "upload")
        os.makedirs(UPLOAD_FOLDER, exist_ok=True)

        public_urls = []
        for file in files:
            if file:
                ext = (
                    file.filename.rsplit(".", 1)[1].lower()
                    if "." in file.filename
                    else "jpg"
                )
                unique_name = f"{uuid4().hex}.{ext}"
                temp_path = os.path.join(UPLOAD_FOLDER, unique_name)
                file.save(temp_path)

                item_id = upload_file_by_id(
                    access_token=token,
                    folder_id=folder_id,
                    file_path=temp_path,
                    file_name=unique_name,
                )

                from core.libs.azure_blob import get_sas_url

                raw_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[
                    0
                ]
                public_urls.append(get_sas_url(raw_url, is_image=True))

                os.remove(temp_path)

        return {"image_urls": public_urls}, 200

    except Exception as e:
        import traceback

        traceback.print_exc()
        return {"error": str(e)}, 500


@gate_entry_resource.route("/qc/review/list", methods=["GET"])
@check_jwt
def get_qc_reviews(user_id, user_role):
    try:
        from core.models.procurement.QC_Batch import QCReview

        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit
        status = request.args.get("status")
        search = request.args.get("search", "").strip()
        location = request.args.get("location", "Ahmedabad").strip()

        query = QCReview.query.join(GateEntry)

        if location and location.lower() != "all":
            query = query.filter(GateEntry.location == location)

        if status:
            query = query.filter(QCReview.status == status)

        if search:
            like_pattern = f"%{search}%"
            query = query.filter(
                or_(
                    GateEntry.gate_entry_no.ilike(like_pattern),
                    GateEntry.vendor_name.ilike(like_pattern),
                    GateEntry.parcel_name.ilike(like_pattern),
                )
            )

        total_count = query.count()
        total_pages = max((total_count + limit - 1) // limit, 1)

        reviews = (
            query.order_by(QCReview.submitted_at.desc())
            .limit(limit)
            .offset(offset)
            .all()
        )

        result = []
        for r in reviews:
            result.append(
                {
                    "id": r.id,
                    "gate_entry_id": r.gate_entry_id,
                    "gate_entry_no": r.gate_entry.gate_entry_no,
                    "location": r.gate_entry.location,
                    "vendor_name": r.gate_entry.vendor_name
                    or r.gate_entry.parcel_name
                    or "N/A",
                    "po_number": r.gate_entry.po_number or "N/A",
                    "grn_qty": r.gate_entry.total_grn_qty or 0,
                    "failed_qty": r.failed_qty,
                    "failure_rate": r.failure_rate,
                    "status": r.status,
                    "submitted_by_name": (
                        r.submitter.name or r.submitter.email
                        if r.submitter
                        else "System"
                    ),
                    "submitted_at": (
                        r.submitted_at.isoformat() if r.submitted_at else None
                    ),
                    "reviewed_by_name": (
                        r.reviewer.name or r.reviewer.email if r.reviewer else None
                    ),
                    "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
                    "review_note": r.review_note,
                }
            )

        return APIResponse.respond(
            {
                "entries": result,
                "page": page,
                "limit": limit,
                "total_count": total_count,
                "total_pages": total_pages,
            },
            200,
        )
    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/qc/review/detail/<int:gate_entry_id>", methods=["GET"])
@check_jwt
def get_qc_review_detail(user_id, user_role, gate_entry_id):
    try:
        from core.models.procurement.QC_Batch import QCReview

        review = (
            QCReview.query.filter_by(gate_entry_id=gate_entry_id)
            .order_by(QCReview.id.desc())
            .first()
        )
        if not review:
            return {"message": "QC Review not found"}, 404

        total_passed = (
            db.session.query(func.sum(func.coalesce(QCBatchItem.passed_qty, 0)))
            .join(QCBatch, QCBatchItem.batch_id == QCBatch.id)
            .filter(QCBatch.gate_entry_id == gate_entry_id)
            .scalar()
            or 0.0
        )
        total_failed = (
            db.session.query(func.sum(func.coalesce(QCBatchItem.failed_qty, 0)))
            .join(QCBatch, QCBatchItem.batch_id == QCBatch.id)
            .filter(QCBatch.gate_entry_id == gate_entry_id)
            .scalar()
            or 0.0
        )

        images = [safe_image_url(img.image_path) for img in review.images]
        job_work_info = get_job_work_plan_info(review.gate_entry)

        result = {
            "id": review.id,
            "gate_entry_id": review.gate_entry_id,
            "gate_entry_no": review.gate_entry.gate_entry_no,
            "vendor_name": review.gate_entry.vendor_name
            or review.gate_entry.parcel_name
            or "N/A",
            "po_number": review.gate_entry.po_number or "N/A",
            "total_grn_qty": review.gate_entry.total_grn_qty or 0,
            "passed_qty": total_passed,
            "failed_qty": total_failed,
            "failure_rate": review.failure_rate,
            "reason": review.reason,
            "remarks": review.remarks,
            "status": review.status,
            "submitted_by_name": (
                review.submitter.name or review.submitter.email
                if review.submitter
                else "System"
            ),
            "submitted_at": (
                review.submitted_at.isoformat() if review.submitted_at else None
            ),
            "reviewed_by_name": (
                review.reviewer.name or review.reviewer.email
                if review.reviewer
                else None
            ),
            "reviewed_at": (
                review.reviewed_at.isoformat() if review.reviewed_at else None
            ),
            "review_note": review.review_note,
            "images": images,
            "process_type": review.gate_entry.process_type,
            "has_job_work_plan": job_work_info.get("has_job_work_plan", False),
            "job_work_plan_id": job_work_info.get("job_work_plan_id"),
            "job_work_plan_name": job_work_info.get("job_work_plan_name"),
            "is_legacy_job_work": job_work_info.get("is_legacy_job_work", False),
        }

        return APIResponse.respond(result, 200)
    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/qc/review/approve/<int:gate_entry_id>", methods=["POST"])
@check_jwt
def approve_qc_review(user_id, user_role, gate_entry_id):
    try:
        from core.models.procurement.QC_Batch import QCReview

        review = (
            QCReview.query.filter_by(
                gate_entry_id=gate_entry_id, status="pending_review"
            )
            .order_by(QCReview.id.desc())
            .first()
        )
        if not review:
            return {"message": "Pending QC Review not found"}, 404

        data = request.get_json() or {}
        review_note = data.get("review_note")

        review.status = "reviewed"
        review.reviewed_by = user_id
        review.reviewed_at = helpers.get_ist_now_datetime()
        review.review_note = review_note

        entry = GateEntry.query.get(gate_entry_id)
        if entry:
            entry.status = "pending_receipt_approval"
            entry.qc_completed = True
            entry.updated_by = user_id

            all_received = all(
                [
                    batch.is_received_by_owner
                    for batch in entry.qc_batches
                    if batch.status == "completed"
                ]
            )

            if all_received:
                has_challan, has_invoice = get_invoice_flags(entry.id)
                is_challan = (has_challan and not has_invoice) or bool(
                    entry.is_challan_flow and not has_invoice
                )
                if is_challan:
                    entry.status = "invoice_pending"
                    message = "QC Review approved successfully. Gate Entry moved to Invoice Pending."
                else:
                    entry.status = "pending_pb"  # Move straight to Purchase Booking
                    message = "QC Review approved successfully. Gate Entry moved to Purchase Booking."
                entry.is_received_by_owner = True
                entry.is_received_by_owner_at = helpers.get_ist_now()
            else:
                entry.status = "qc_receipient_pending"
                message = (
                    "QC Review approved. Waiting for owner to approve batch receipt."
                )

            db.session.commit()

            try:
                from core.apis.planner.beauty_planner import (
                    sync_po_deliveries_to_planner,
                )

                sync_po_deliveries_to_planner()
            except Exception as pe:
                print(f"Warning: Failed to sync planner after QC breach approval: {pe}")

            return APIResponse.respond({"message": message}, 200)

            # NOTE: Hero allocation bucket push already happened per-batch in
            # save_batch_items (finalize_batch=True) before this review/approval
            # step was ever reached — pushing again here would double-count.
            # (Previously attempted a second push via QCBatchItem.sku, a column
            # that doesn't exist on the model — removed rather than fixed, since
            # batch-wise already covers this.)

            # 🆕 Trigger lead time calculation on approval
            try:
                calculate_and_update_vendor_lead_time(entry)
            except Exception as ex:
                print("Error calculating vendor lead time on QC review approval:", ex)

        db.session.commit()
        return {"message": "QC Review approved successfully"}, 200
    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return {"error": str(e)}, 500


@gate_entry_resource.route("/qc/review/reject/<int:gate_entry_id>", methods=["POST"])
@check_jwt
def reject_qc_review(user_id, user_role, gate_entry_id):
    try:
        from core.models.procurement.QC_Batch import QCReview

        review = (
            QCReview.query.filter_by(
                gate_entry_id=gate_entry_id, status="pending_review"
            )
            .order_by(QCReview.id.desc())
            .first()
        )
        if not review:
            return {"message": "Pending QC Review not found"}, 404

        data = request.get_json() or {}
        review_note = data.get("review_note")

        review.status = "rejected"
        review.reviewed_by = user_id
        review.reviewed_at = helpers.get_ist_now_datetime()
        review.review_note = review_note

        entry = GateEntry.query.get(gate_entry_id)
        if entry:
            entry.status = "qc_rejected"
            entry.updated_by = user_id

        db.session.commit()
        return {"message": "QC Review rejected successfully"}, 200
    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return {"error": str(e)}, 500


# ==========================================
# MULTI-WORKER MOBILE QC ROUTES
# ==========================================


@gate_entry_resource.route("/qc/worker/start-session", methods=["POST"])
@check_jwt
def qc_worker_start_session(user_id, user_role):
    data = request.get_json()
    gate_entry_id = data.get("gate_entry_id")
    sku_id = data.get("sku_id")

    if not gate_entry_id or not sku_id:
        return {"message": "Missing gate_entry_id or sku_id"}, 400

    try:
        # Guard: Check if Gate Entry has already finished QC or is in owner approval / PB
        entry = GateEntry.query.get(gate_entry_id)
        if not entry:
            return {"message": "Gate entry not found"}, 404
        if entry.qc_completed or entry.status in [
            "qc_receipient_pending",
            "pending_pb",
            "closed",
        ]:
            return {
                "message": "QC is already finalized/completed for this Gate Entry. New inspection sessions cannot be started."
            }, 400

        # Check and pause any other in-progress session for this worker (auto-pausing)
        active_sessions = QCWorkerSession.query.filter_by(
            worker_id=user_id, status=QCWorkerStatus.in_progress
        ).all()
        for active_sess in active_sessions:
            if active_sess.current_session_start:
                now_dt = helpers.get_ist_now()
                if isinstance(now_dt, str):
                    now_dt = datetime.strptime(
                        now_dt.split(".")[0], "%Y-%m-%d %H:%M:%S"
                    )
                st = active_sess.current_session_start
                if isinstance(st, str):
                    st = datetime.strptime(st.split(".")[0], "%Y-%m-%d %H:%M:%S")
                diff = now_dt - st
                active_sess.duration_seconds += int(diff.total_seconds())
            active_sess.status = QCWorkerStatus.paused
            active_sess.current_session_start = None
        db.session.commit()

        # Check if a QCBatch exists for this Gate Entry created by this specific worker, if not create one
        master_batch = QCBatch.query.filter_by(
            gate_entry_id=gate_entry_id, created_by=user_id
        ).first()
        if not master_batch:
            # Count the existing batches to dynamically increment the batch number sequence
            existing_batches_count = QCBatch.query.filter_by(
                gate_entry_id=gate_entry_id
            ).count()
            next_batch_num = existing_batches_count + 1
            master_batch = QCBatch(
                gate_entry_id=gate_entry_id,
                batch_no=f"BATCH-GE-{gate_entry_id}-{next_batch_num}",
                status="in_progress",
                created_by=user_id,
            )
            db.session.add(master_batch)
            db.session.commit()

        # Check if QCBatchItem exists for this SKU
        batch_item = QCBatchItem.query.filter_by(
            batch_id=master_batch.id, sku_id=sku_id
        ).first()
        if not batch_item:
            batch_item = QCBatchItem(
                batch_id=master_batch.id,
                sku_id=sku_id,
                received_qty=0,
                passed_qty=0,
                failed_qty=0,
            )
            db.session.add(batch_item)
            db.session.commit()

        # Check if an existing unfinished session exists for this worker and item; if so, resume it
        existing_session = (
            QCWorkerSession.query.filter_by(
                gate_entry_id=gate_entry_id,
                batch_item_id=batch_item.id,
                worker_id=user_id,
            )
            .filter(
                QCWorkerSession.status.in_(
                    [QCWorkerStatus.in_progress, QCWorkerStatus.paused]
                )
            )
            .first()
        )

        if existing_session:
            existing_session.status = QCWorkerStatus.in_progress
            now_dt = helpers.get_ist_now()
            if isinstance(now_dt, str):
                now_dt = datetime.strptime(now_dt.split(".")[0], "%Y-%m-%d %H:%M:%S")
            existing_session.current_session_start = now_dt
            db.session.commit()

            return APIResponse.respond(
                {
                    "session_id": existing_session.id,
                    "status": existing_session.status.value,
                    "start_time": (
                        existing_session.current_session_start.isoformat()
                        if existing_session.current_session_start
                        else None
                    ),
                    "passed_qty": existing_session.session_passed_qty or 0,
                    "failed_qty": existing_session.session_failed_qty or 0,
                    "duration_seconds": existing_session.duration_seconds or 0,
                },
                200,
            )

        # Create Worker Session
        new_session = QCWorkerSession(
            gate_entry_id=gate_entry_id,
            batch_item_id=batch_item.id,
            worker_id=user_id,
            status=QCWorkerStatus.in_progress,
            current_session_start=helpers.get_ist_now(),
        )
        db.session.add(new_session)
        db.session.commit()

        return APIResponse.respond(
            {
                "session_id": new_session.id,
                "status": new_session.status.value,
                "start_time": (
                    new_session.current_session_start.isoformat()
                    if new_session.current_session_start
                    else None
                ),
                "passed_qty": 0,
                "failed_qty": 0,
                "duration_seconds": 0,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        import traceback

        traceback.print_exc()
        return {"message": "Internal Server Error", "error": str(e)}, 500


@gate_entry_resource.route(
    "/qc/worker/pause-session/<int:session_id>", methods=["POST"]
)
@check_jwt
def qc_worker_pause_session(user_id, user_role, session_id):
    try:
        session = QCWorkerSession.query.filter_by(
            id=session_id, worker_id=user_id
        ).first()
        if not session:
            return {"message": "Session not found or unauthorized"}, 404

        # Auto-sync quantities if passed in the pause payload
        data = request.get_json(silent=True) or {}
        if "passed_qty" in data or "failed_qty" in data:
            new_passed = int(data.get("passed_qty", session.session_passed_qty or 0))
            new_failed = int(data.get("failed_qty", session.session_failed_qty or 0))
            batch_item = QCBatchItem.query.get(session.batch_item_id)
            if batch_item:
                delta_passed = new_passed - (session.session_passed_qty or 0)
                delta_failed = new_failed - (session.session_failed_qty or 0)
                batch_item.passed_qty += delta_passed
                batch_item.failed_qty += delta_failed
                batch_item.received_qty = batch_item.passed_qty + batch_item.failed_qty
                session.session_passed_qty = new_passed
                session.session_failed_qty = new_failed

        if (
            session.status == QCWorkerStatus.in_progress
            and session.current_session_start
        ):
            # Calculate duration
            now_dt = helpers.get_ist_now()
            if isinstance(now_dt, str):
                now_dt = datetime.strptime(now_dt.split(".")[0], "%Y-%m-%d %H:%M:%S")

            st = session.current_session_start
            if isinstance(st, str):
                st = datetime.strptime(st.split(".")[0], "%Y-%m-%d %H:%M:%S")

            diff = now_dt - st
            session.duration_seconds += int(diff.total_seconds())

        session.status = QCWorkerStatus.paused
        session.current_session_start = None
        db.session.commit()

        return APIResponse.respond(
            {"message": "Session paused", "duration_seconds": session.duration_seconds},
            200,
        )

    except Exception as e:
        db.session.rollback()
        return {"message": str(e)}, 500


@gate_entry_resource.route(
    "/qc/worker/resume-session/<int:session_id>", methods=["POST"]
)
@check_jwt
def qc_worker_resume_session(user_id, user_role, session_id):
    try:
        session = QCWorkerSession.query.filter_by(
            id=session_id, worker_id=user_id
        ).first()
        if not session:
            return {"message": "Session not found or unauthorized"}, 404

        session.status = QCWorkerStatus.in_progress

        now_dt = helpers.get_ist_now()
        if isinstance(now_dt, str):
            now_dt = datetime.strptime(now_dt.split(".")[0], "%Y-%m-%d %H:%M:%S")

        session.current_session_start = now_dt
        db.session.commit()

        return APIResponse.respond({"message": "Session resumed"}, 200)

    except Exception as e:
        db.session.rollback()
        return {"message": str(e)}, 500


@gate_entry_resource.route("/qc/worker/update-qty/<int:session_id>", methods=["POST"])
@check_jwt
def qc_worker_update_qty(user_id, user_role, session_id):
    data = request.get_json()
    new_passed = int(data.get("passed_qty", 0))
    new_failed = int(data.get("failed_qty", 0))

    try:
        session = QCWorkerSession.query.filter_by(
            id=session_id, worker_id=user_id
        ).first()
        if not session:
            return {"message": "Session not found or unauthorized"}, 404

        batch_item = QCBatchItem.query.get(session.batch_item_id)
        if not batch_item:
            return {"message": "Master batch item missing"}, 404

        # Calculate deltas based on what this worker already logged
        delta_passed = new_passed - session.session_passed_qty
        delta_failed = new_failed - session.session_failed_qty

        # Update Master
        batch_item.passed_qty += delta_passed
        batch_item.failed_qty += delta_failed
        batch_item.received_qty = batch_item.passed_qty + batch_item.failed_qty

        # Update Worker Session absolute
        session.session_passed_qty = new_passed
        session.session_failed_qty = new_failed

        db.session.commit()
        return APIResponse.respond({"message": "Quantity updated successfully"}, 200)

    except Exception as e:
        db.session.rollback()
        return {"message": str(e)}, 500


@gate_entry_resource.route(
    "/qc/worker/complete-session/<int:session_id>", methods=["POST"]
)
@check_jwt
def qc_worker_complete_session(user_id, user_role, session_id):
    try:
        session = QCWorkerSession.query.filter_by(
            id=session_id, worker_id=user_id
        ).first()
        if not session:
            return {"message": "Session not found or unauthorized"}, 404

        # Finalize time if it was running
        if (
            session.status == QCWorkerStatus.in_progress
            and session.current_session_start
        ):
            now_dt = helpers.get_ist_now()
            if isinstance(now_dt, str):
                now_dt = datetime.strptime(now_dt.split(".")[0], "%Y-%m-%d %H:%M:%S")

            st = session.current_session_start
            if isinstance(st, str):
                st = datetime.strptime(st.split(".")[0], "%Y-%m-%d %H:%M:%S")

            diff = now_dt - st
            session.duration_seconds += int(diff.total_seconds())

        session.status = QCWorkerStatus.completed
        session.current_session_start = None
        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Session completed",
                "duration_seconds": session.duration_seconds,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return {"message": str(e)}, 500


@gate_entry_resource.route("/qc/worker/current-session", methods=["GET"])
@check_jwt
def qc_worker_current_session(user_id, user_role):
    try:
        session = (
            QCWorkerSession.query.filter(
                QCWorkerSession.worker_id == user_id,
                QCWorkerSession.status.in_(
                    [QCWorkerStatus.in_progress, QCWorkerStatus.paused]
                ),
            )
            .order_by(QCWorkerSession.updated_at.desc())
            .first()
        )

        if not session:
            return APIResponse.respond({"session": None}, 200)

        # Fetch SKU and gate entry details
        batch_item = QCBatchItem.query.get(session.batch_item_id)
        sku_code = "N/A"
        product_name = "Unknown Product"
        image_url = None

        if batch_item:
            product = Product.query.get(batch_item.sku_id)
            if product:
                sku_code = product.sku
                product_name = product.name
                image_url = safe_image_url(product.image_url)

        gate_entry = GateEntry.query.get(session.gate_entry_id)
        gate_entry_no = gate_entry.gate_entry_no if gate_entry else "N/A"

        duration = session.duration_seconds
        if (
            session.status == QCWorkerStatus.in_progress
            and session.current_session_start
        ):
            now_dt = helpers.get_ist_now()
            if isinstance(now_dt, str):
                now_dt = datetime.strptime(now_dt.split(".")[0], "%Y-%m-%d %H:%M:%S")
            st = session.current_session_start
            if isinstance(st, str):
                st = datetime.strptime(st.split(".")[0], "%Y-%m-%d %H:%M:%S")
            diff = now_dt - st
            duration += int(diff.total_seconds())

        return APIResponse.respond(
            {
                "session": {
                    "id": session.id,
                    "gate_entry_id": session.gate_entry_id,
                    "gate_entry_no": gate_entry_no,
                    "batch_item_id": session.batch_item_id,
                    "status": session.status.value,
                    "duration_seconds": duration,
                    "current_session_start": (
                        session.current_session_start.isoformat()
                        if session.current_session_start
                        else None
                    ),
                    "session_passed_qty": session.session_passed_qty,
                    "session_failed_qty": session.session_failed_qty,
                    "sku_id": batch_item.sku_id if batch_item else None,
                    "sku_code": sku_code,
                    "product_name": product_name,
                    "image_url": safe_image_url(image_url),
                }
            },
            200,
        )
    except Exception as e:
        import traceback

        traceback.print_exc()
        return {"message": str(e)}, 500


@gate_entry_resource.route(
    "/detail/<int:gate_entry_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12, 14])
def get_gate_entry_detail_for_qc(user_id, user_role, gate_entry_id):
    try:
        gate_entry = GateEntry.query.get(gate_entry_id)
        if not gate_entry:
            return APIResponse.respond({"message": "Gate entry not found"}, 404)

        data = serialize_gate_entry(gate_entry)

        # Parse identified_items if it's stored as a string
        identified_items = gate_entry.identified_items
        if isinstance(identified_items, str):
            import json

            try:
                identified_items = json.loads(identified_items)
            except:
                identified_items = []

        if not identified_items and gate_entry.po_number:
            try:
                # Fetch expected SKUs from MR / PO using same logic as inward-skus route
                mr_record = MR.query.filter_by(po_number=gate_entry.po_number).first()
                if mr_record:
                    target_mrid = mr_record.id
                    skus_with_details = (
                        db.session.query(
                            SkuBifurcation,
                            Product.sku,
                            Product.name,
                            Product.image_url,
                            Product.unit_of_measure,
                        )
                        .join(Product, SkuBifurcation.skuid == Product.id)
                        .filter(SkuBifurcation.mrid == target_mrid)
                        .all()
                    )

                    job_work_items = []
                    for s_record, sku_code, product_name, img, uom in skus_with_details:
                        sku_code_str = (sku_code or "").strip().upper()
                        if sku_code_str.startswith("HDC"):
                            pr_link = SkuPRBifurcation.query.filter_by(
                                mrid=target_mrid, skuid=s_record.skuid
                            ).first()
                            if pr_link:
                                j_items = (
                                    db.session.query(
                                        JobWork,
                                        Product.sku,
                                        Product.name,
                                        Product.image_url,
                                        Product.unit_of_measure,
                                    )
                                    .join(Product, JobWork.skuid == Product.id)
                                    .filter(JobWork.prid == pr_link.prid)
                                    .all()
                                )
                                job_work_items.extend(
                                    [
                                        (j, s, n, i, sku_code_str, uom_j)
                                        for j, s, n, i, uom_j in j_items
                                    ]
                                )

                    is_job_work_po = len(job_work_items) > 0
                    items_list = []
                    if is_job_work_po:
                        for (
                            j_record,
                            j_sku,
                            j_name,
                            j_img,
                            parent_sku,
                            uom_j,
                        ) in job_work_items:
                            qty = j_record.qty or 0
                            rate = j_record.Vendor_rate or 0
                            items_list.append(
                                {
                                    "skuid": j_record.skuid,
                                    "sku": j_sku,
                                    "product_name": j_name,
                                    "image_url": safe_image_url(j_img),
                                    "expected_qty": qty,
                                    "received_qty": qty,
                                    "rate": rate,
                                    "balance_qty": qty,
                                    "is_job_work": True,
                                    "parent_sku": parent_sku,
                                    "is_other_charge": False,
                                    "uom": uom_j,
                                }
                            )
                    else:
                        opo_rows = OpenPurchaseOrder.query.filter_by(
                            order_number=gate_entry.po_number
                        ).all()
                        opo_item_names = [
                            opo.item_name for opo in opo_rows if opo.item_name
                        ]
                        fallback_products_map = {}
                        if opo_item_names:
                            fallback_prods = (
                                db.session.query(
                                    Product.id,
                                    Product.sku,
                                    Product.name,
                                    Product.image_url,
                                    Product.unit_of_measure,
                                )
                                .filter(
                                    (Product.sku.in_(opo_item_names))
                                    | (Product.name.in_(opo_item_names))
                                )
                                .all()
                            )
                            for p_id, p_sku, p_name, p_img, p_uom in fallback_prods:
                                prod_data = {"id": p_id, "uom": p_uom, "img": p_img}
                                if p_sku:
                                    fallback_products_map[p_sku.strip().lower()] = (
                                        prod_data
                                    )
                                if p_name:
                                    fallback_products_map[p_name.strip().lower()] = (
                                        prod_data
                                    )

                        for opo in opo_rows:
                            item_name_clean = (opo.item_name or "").strip().lower()
                            matched_sku = None
                            matched_name = opo.item_name
                            matched_img = None
                            matched_skuid = None
                            matched_uom = None

                            def is_match(db_name, db_sku):
                                n = (db_name or "").strip().lower()
                                s = (db_sku or "").strip().lower()
                                if n == item_name_clean or s == item_name_clean:
                                    return True
                                if len(n) > 4 and (
                                    n in item_name_clean or item_name_clean in n
                                ):
                                    return True
                                return False

                            for (
                                s_record,
                                sku_code,
                                product_name,
                                img,
                                uom_s,
                            ) in skus_with_details:
                                if is_match(product_name, sku_code):
                                    matched_sku = sku_code
                                    matched_name = product_name
                                    matched_img = img
                                    matched_skuid = s_record.skuid
                                    matched_uom = uom_s
                                    break

                            if not matched_sku:
                                matched_sku = opo.item_name

                            is_other = False
                            if any(
                                x in item_name_clean
                                for x in [
                                    "freight",
                                    "shipping",
                                    "cgst",
                                    "sgst",
                                    "igst",
                                    "tax",
                                    "discount",
                                ]
                            ):
                                is_other = True

                            if not matched_uom and not is_other:
                                search_term = (
                                    (matched_sku or matched_name or "").strip().lower()
                                )
                                if search_term in fallback_products_map:
                                    prod_data = fallback_products_map[search_term]
                                    matched_uom = prod_data["uom"]
                                    if not matched_skuid:
                                        matched_skuid = prod_data["id"]
                                    if not matched_img:
                                        matched_img = prod_data["img"]

                            ordered_qty = (
                                opo.ordered_quantity
                                if opo.ordered_quantity is not None
                                else 0
                            )
                            item_rate = opo.rate or 0

                            items_list.append(
                                {
                                    "skuid": matched_skuid,
                                    "sku": matched_sku,
                                    "product_name": matched_name,
                                    "image_url": safe_image_url(matched_img),
                                    "expected_qty": ordered_qty,
                                    "received_qty": ordered_qty,
                                    "rate": item_rate,
                                    "balance_qty": ordered_qty,
                                    "is_job_work": False,
                                    "parent_sku": None,
                                    "is_other_charge": is_other,
                                    "uom": matched_uom,
                                }
                            )
                    identified_items = items_list
            except Exception as inner_e:
                print("Error loading fallback PO items in detail API:", inner_e)

        data["identified_items"] = identified_items or []

        return APIResponse.respond(data, 200)
    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)
