from core.models.user.user import User
from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import json
from core.libs import helpers
from core.models.procurement.gate_entry_point import GateEntry
from sqlalchemy import func, or_, and_, exists
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from datetime import date
from core.models.procurement.po_invoice import PoInvoice
from core.models.procurement.mr import MR
from core.libs.helpers import send_warehouse_email
import core.libs.helpers as helpers

from sqlalchemy.orm import joinedload

gate_entry_resource = Blueprint("gate_entry_resource", __name__)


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

        # Check for GRN (Middle step)
        elif entry.grn_number and entry.grn_number.strip():
            if entry.grn_number == "Not Required":
                entry.status = "pending_pb"
            elif has_challan and not has_invoice:
                entry.status = "invoice_pending"
            else:
                entry.status = "grn_done"

        # Check for Physical Verification (Initial step)
        elif entry.is_physical_invoice_checked:
            if has_challan and not has_invoice:
                entry.status = "processed"
            elif entry.is_grn_required:
                entry.status = "pending_grn"
            else:
                entry.status = "pending_pb"

        # Default fallback
        else:
            entry.status = "pending_verification"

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

            if updater_email:
                recipients.append(updater_email)

            if recipients:
                unique_recipients = list(set(recipients))
                html_content = generate_gate_status_html(
                    entry, updater.email if updater else "System"
                )
                send_warehouse_email(
                    subject=mail_subject,
                    recipients=unique_recipients,
                    html=html_content,
                )


def serialize_gate_entry(g):
    return {
        "id": g.id,
        "gate_entry_no": g.gate_entry_no,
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
        "document_remarks": g.document_remarks,
        "process_type": g.process_type,
        "remarks": g.remarks,
        "vendor_name": g.vendor_name,
        "grn_number": g.grn_number,
        "purchase_booking_number": g.purchase_booking_number,
        "is_professional_vendor": g.is_professional_vendor,
        "professional_vendor_id": g.professional_vendor_id,
        "purchase_list_id": g.purchase_list_id,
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
        location = data.get("location", "Ahmedabad")
        parcel_name = data.get("parcel_name")
        packet_count = data.get("packet_count")
        bill_no = data.get("bill_no")
        po_number = data.get("po_number")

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
            status="received",
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(gate_entry)
        db.session.commit()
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

        # NEW LOGIC: Must have no PO AND NOT be a Document or Free Sample
        # list_po_pending_entries
        # Fixed base_filter for list_po_pending_entries
        base_filter = and_(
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
        )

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


@gate_entry_resource.route("/list/po-uploaded", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_po_uploaded_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit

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
        base_filter = and_(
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
            ),
            # STAGE GATE: Exclude if GRN or Purchase Booking is already done
            or_(GateEntry.grn_number == None, GateEntry.grn_number == ""),
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        )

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


@gate_entry_resource.route("/list/challan-list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_challan_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit

        # --------------------------------------
        # 🔹 Subquery: GateEntries having CHALLAN
        # --------------------------------------
        challan_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == True, PoInvoice.gate_entry_id.isnot(None))
            .distinct()
            .subquery()
        )

        # --------------------------------------
        # 🔹 Subquery: GateEntries having INVOICE (non-challan)
        # --------------------------------------
        invoice_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == False, PoInvoice.gate_entry_id.isnot(None))
            .distinct()
            .subquery()
        )

        # --------------------------------------
        # 🔹 MAIN FILTER LOGIC
        # --------------------------------------
        base_filter = and_(
            # 1️⃣ Must have challan
            GateEntry.id.in_(challan_ids_subquery),
            # 2️⃣ Must NOT be closed (Purchase Booking not done)
            or_(
                GateEntry.purchase_booking_number.is_(None),
                GateEntry.purchase_booking_number == "",
            ),
            # 3️⃣ FLOW LOGIC (NEW + OLD)
            or_(
                # -------------------------
                # 🆕 CASE 1: Challan uploaded, invoice NOT uploaded
                # -------------------------
                GateEntry.id.notin_(invoice_ids_subquery),
                # -------------------------
                # 🆕 CASE 2: GRN done on challan, invoice still pending
                # -------------------------
                and_(
                    GateEntry.grn_number.isnot(None),
                    GateEntry.grn_number != "",
                    GateEntry.id.notin_(invoice_ids_subquery),
                ),
                # -------------------------
                # 🆕 CASE 3: GRN NOT REQUIRED
                # -------------------------
                and_(
                    GateEntry.is_grn_required == False,
                    GateEntry.is_physical_invoice_checked == True,
                ),
                # -------------------------
                # 🆕 CASE 4: Explicit new statuses
                # -------------------------
                GateEntry.status.in_(["challan_uploaded", "invoice_pending"]),
                # -------------------------
                # 🧓 OLD FLOW (Backward compatibility)
                # -------------------------
                # GRN Required + GRN Done
                and_(
                    GateEntry.is_grn_required == True,
                    GateEntry.grn_number.isnot(None),
                    GateEntry.grn_number != "",
                ),
                # GRN not required + verified
                and_(
                    GateEntry.is_grn_required == False,
                    GateEntry.is_physical_invoice_checked == True,
                ),
                # Legacy NULL fallback
                and_(
                    GateEntry.is_grn_required.is_(None),
                    GateEntry.is_physical_invoice_checked == True,
                ),
                # Old processed status
                GateEntry.status == "processed",
            ),
        )

        # --------------------------------------
        # 🔹 COUNT
        # --------------------------------------
        total_count = (
            db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        )

        total_pages = max((total_count + limit - 1) // limit, 1)

        # --------------------------------------
        # 🔹 FETCH DATA
        # --------------------------------------
        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.asc())
            .limit(limit)
            .offset(offset)
        )

        entries = db.session.execute(query).scalars().all()

        # --------------------------------------
        # 🔹 SERIALIZE
        # --------------------------------------
        serialized = []
        for entry in entries:
            data = serialize_gate_entry(entry)

            # 🆕 Add extra flags for frontend (important)
            has_invoice = (
                db.session.query(PoInvoice.id)
                .filter(
                    PoInvoice.gate_entry_id == entry.id,
                    PoInvoice.is_challan == False,
                )
                .first()
                is not None
            )

            has_challan = (
                db.session.query(PoInvoice.id)
                .filter(
                    PoInvoice.gate_entry_id == entry.id,
                    PoInvoice.is_challan == True,
                )
                .first()
                is not None
            )

            data["has_invoice"] = has_invoice
            data["has_challan"] = has_challan

            # Helpful UI state
            data["flow_status"] = (
                "waiting_invoice" if not has_invoice else "ready_for_pb"
            )

            serialized.append(data)

        # --------------------------------------
        # 🔹 RESPONSE
        # --------------------------------------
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
        print("Challan List Error:", e)
        return APIResponse.respond({"error": str(e)}, 500)


@gate_entry_resource.route("/list/pb-uploaded", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_pb_uploaded_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit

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

        # ---------------------------
        # Scenario A: Standard PB flow
        # ---------------------------
        standard_pb = and_(
            GateEntry.po_number.isnot(None),
            GateEntry.po_number != "",
            GateEntry.grn_number.isnot(None),
            GateEntry.grn_number != "",
            GateEntry.process_type.notin_(["document", "free_sample"]),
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
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == "",
            ),
        )

        # ---------------------------
        # Combine Filters
        # ---------------------------
        base_filter = or_(standard_pb, skipped_grn_pb, status_pb)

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

        base_filter = or_(standard_closed, auto_closed, staus_closed)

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
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def gate_entry_detail(user_id, user_role, id):
    try:
        gate_entry = GateEntry.query.filter_by(id=id).first()
        if not gate_entry:
            return APIResponse.respond({"message": "Gate Entry not found"}, 404)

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
            "is_professional_vendor": gate_entry.is_professional_vendor,
            "professional_vendor_id": gate_entry.professional_vendor_id,
            "purchase_list_id": gate_entry.purchase_list_id,
            "vendor_name": gate_entry.vendor_name,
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

        is_grn_required_val = gate_data.get("is_grn_required")

        print("Process Type:", process_type)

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
            if process_type == "cash_purchase_unregistered":
                professional_vendor_id = gate_data.get("professional_vendor_id")
                purchase_list_id = gate_data.get("purchase_list_id")

                if not professional_vendor_id:
                    return {"message": "professional_vendor_id is required"}, 400
                if not purchase_list_id:
                    return {"message": "purchase_list_id is required"}, 400

                entry.professional_vendor_id = professional_vendor_id
                entry.purchase_list_id = purchase_list_id
                entry.is_professional_vendor = True

                # We use the existing po_number column to store the Purchase List ID as well
                # This ensures backward compatibility with GRN/Payment flows.
                entry.po_number = str(purchase_list_id)
            else:
                if not po_number:
                    return {"message": "po_number is required"}, 400

                entry.po_number = po_number
                entry.is_professional_vendor = False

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

        if is_grn_required_val is not None:
            entry.is_grn_required = is_grn_required_val

            # --- NEW LOGIC START ---
            # If GRN is not required, auto-fill the grn_number
            if is_grn_required_val is False:
                entry.grn_number = "Not Required"

                linked_invoice = PoInvoice.query.filter_by(
                    gate_entry_id=entry.id
                ).first()
                if linked_invoice:

                    linked_invoice.grn_number = "Not Required"
                    linked_invoice.grn_date = helpers.get_ist_now()
                    linked_invoice.grn_uploaded_by = user_id

        if is_verified and not entry.is_physical_invoice_checked:
            entry.is_physical_invoice_checked = True
            entry.physical_invoice_checked_at = helpers.get_ist_now()
            entry.physical_invoice_checked_by = user_id

        has_challan, has_invoice = get_invoice_flags(entry.id)

        # Update status and handle email triggers
        sync_gate_entry_status(entry, user_id)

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
    "/update-extra/<int:id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def update_gate_entry_extra(user_id, user_role, id):
    try:
        data = request.get_json() or {}
        print("Extra Update Data:", data)

        grn_number = data.get("grn_number")
        purchase_booking_number = data.get("purchase_booking_number")

        if not grn_number and not purchase_booking_number:
            return {"message": "grn_number or purchase_booking_number required"}, 400

        entry = GateEntry.query.filter_by(id=id).first()
        if not entry:
            return {"message": "Gate entry not found"}, 404

        # Update only the provided fields
        if grn_number is not None:
            entry.grn_number = grn_number

        if purchase_booking_number is not None:
            entry.purchase_booking_number = purchase_booking_number

        entry.updated_by = user_id

        # RECALCULATE STATUS
        sync_gate_entry_status(entry, user_id)

        db.session.commit()

        return {
            "message": "Gate entry updated successfully",
            "entry": {
                "id": entry.id,
                "grn_number": entry.grn_number,
                "purchase_booking_number": entry.purchase_booking_number,
                "updated_by": entry.updated_by,
            },
        }, 200

    except Exception as e:
        db.session.rollback()
        print("Error:", e)
        return {"message": "Internal Server Error", "error": str(e)}, 500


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
