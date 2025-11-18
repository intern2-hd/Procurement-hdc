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
from sqlalchemy import func


gate_entry_resource = Blueprint("gate_entry_resource", __name__)


@gate_entry_resource.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10,12])
def create_gate_entry(user_id,user_role):
    """Api to create a new gate entry record."""

    try:
        data = request.get_json()
        entry_no = data.get("entry_no")
        vendor_name = data.get("vendor_name")
        packet_count = data.get("packet_count")
        bill_no = data.get("bill_no")
        po_number = data.get("po_number")



        

        if not vendor_name:
            return APIResponse.respond({"message": "Vendor Name is required"}, 400)

        if not packet_count:
            return APIResponse.respond({"message": "Packet count is required"}, 400)
        

        last = GateEntry.query.order_by(GateEntry.id.desc()).first()
        next_no = 1500 if not last else last.id + 1500

        

        final_entry_no =  f"GE{next_no}"

        gate_entry = GateEntry(
            gate_entry_no=final_entry_no,
            vendor_name=vendor_name,
            no_of_packets=packet_count,
            bill_no=bill_no,
            po_number=po_number,
            status="received",
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(gate_entry)
        db.session.commit()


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
@role_required([1, 2, 3, 4, 5, 7, 9, 10,12])
def list_gate_entries(user_id, user_role):
    try:
        # Read pagination params
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))

        offset = (page - 1) * limit

        # Count total records
        total_count = db.session.query(func.count(GateEntry.id)).scalar()
        total_pages = max((total_count + limit - 1) // limit, 1)

        # Fetch paginated data
        query = (
            db.select(GateEntry)
            .order_by(GateEntry.created_at.desc())
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()

        # Serialize rows
        serialized = []
        for g in gate_entries:
            serialized.append({
                "id": g.id,
                "gate_entry_no": g.gate_entry_no,
                "vendor_name": g.vendor_name,
                "no_of_packets": g.no_of_packets,
                "bill_no": g.bill_no,
                "po_number": g.po_number,
                "status": g.status,
                "in_time": g.in_time.isoformat() if g.in_time else None,
                "created_at": g.created_at.isoformat(),
                "updated_at": g.updated_at.isoformat(),
            })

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
