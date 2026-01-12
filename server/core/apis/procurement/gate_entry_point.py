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
from sqlalchemy import func,or_,and_,exists
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from datetime import date
from core.models.procurement.po_invoice import PoInvoice

from sqlalchemy.orm import joinedload

gate_entry_resource = Blueprint("gate_entry_resource", __name__)

def serialize_gate_entry(g):
    return {
        "id": g.id,
        "gate_entry_no": g.gate_entry_no,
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
        "purchase_booking_number": g.purchase_booking_number
    }



@gate_entry_resource.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10,12])
def create_gate_entry(user_id,user_role):
    """Api to create a new gate entry record."""

    try:
        data = request.get_json()
        print(data)

       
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

        

        final_entry_no =  f"GE{next_no}"

        gate_entry = GateEntry(
            gate_entry_no=final_entry_no,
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

    or_(
        GateEntry.process_type == None,
        GateEntry.process_type.notin_(["document", "free_sample"])
    ),
    

    # 2. The Pending Condition (Matches your "Parcel Identification" logic)
    or_(
        # Case A: No PO assigned yet
        or_(GateEntry.po_number == None, GateEntry.po_number == ""),
        # Case B: PO exists but warehouse verification is pending (Explicitly False)
        GateEntry.is_physical_invoice_checked == False
    ),

    # 3. STAGE GATE: Exclude if already moved to Inward or PB stage
    # This prevents items with GRNs from showing up in the "Pending PO" list
    or_(GateEntry.grn_number == None, GateEntry.grn_number == ""),
    or_(GateEntry.purchase_booking_number == None, GateEntry.purchase_booking_number == "")

)


        total_count = db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.desc()) # Usually better to see newest first
            .limit(limit)
            .offset(offset)
        )

        gate_entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in gate_entries]

        return APIResponse.respond({
            "entries": serialized,
            "page": page,
            "limit": limit,
            "total_count": total_count,
            "total_pages": total_pages
        }, 200)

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
        challan_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(
                PoInvoice.is_challan == True,
                PoInvoice.gate_entry_id.isnot(None) # CRITICAL FIX
            )
            .scalar_subquery()
        )

        # 2️⃣ Build Filter: Has PO, No GRN, NOT a special type, NOT a Challan
        # list_po_uploaded_entries
        base_filter = and_(
    # Must have a PO
    GateEntry.po_number.isnot(None),
    GateEntry.po_number != "",
    
    # CONDITION: Show if it's a legacy entry OR if it's newly verified
    # This ensures your old data stays visible!
    or_(
        GateEntry.is_physical_invoice_checked == True,
        GateEntry.status == "processed", # legacy entries usually have this status
        GateEntry.id.in_(challan_ids_subquery) # Keep challans visible too
    ),

    or_(GateEntry.grn_number == None, GateEntry.grn_number == ""),
    or_(GateEntry.purchase_booking_number == None, GateEntry.purchase_booking_number == ""),
    GateEntry.process_type.notin_(["document", "free_sample"])
)

        total_count = db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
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

        return APIResponse.respond({
            "entries": serialized,
            "page": page,
            "limit": limit,
            "total_count": total_count,
            "total_pages": total_pages
        }, 200)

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

        # 1️⃣ Get ALL GateEntry IDs marked as Challan
        challan_ids_query = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(PoInvoice.is_challan == True)
            .all()
        )
        gate_entry_ids = {row[0] for row in challan_ids_query if row[0] is not None}

        if not gate_entry_ids:
            return APIResponse.respond({
                "entries": [], "page": page, "limit": limit,
                "total_count": 0, "total_pages": 1
            }, 200)

        # 2️⃣ Build Filter: 
        # - Must be in the Challan ID set
        # - Must NOT have a Purchase Booking number (otherwise it should be in 'Closed')
        # - (We removed the GRN requirement so both Null and Not-Null show up)
        base_filter = and_(
            GateEntry.id.in_(gate_entry_ids),
            or_(
                GateEntry.purchase_booking_number == None,
                GateEntry.purchase_booking_number == ""
            )
        )

        # 3️⃣ Count and Fetch
        total_count = db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (
            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.desc()) # Newest challans first
            .limit(limit)
            .offset(offset)
        )

        entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in entries]

        return APIResponse.respond({
            "entries": serialized,
            "page": page,
            "limit": limit,
            "total_count": total_count,
            "total_pages": total_pages
        }, 200)

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)
   
    

@gate_entry_resource.route("/list/pb-uploaded", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10, 12])
def list_pb_uploaded_entries(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
        offset = (page - 1) * limit

        # 1️⃣ Subquery to find all Gate Entries that are Challans (Filtering out NULLs)
        challan_ids_subquery = (
            db.session.query(PoInvoice.gate_entry_id)
            .filter(
                PoInvoice.is_challan == True,
                PoInvoice.gate_entry_id.isnot(None)
            )
            .scalar_subquery()
        )

        # 2️⃣ Build Filter: 
        # Standard PO and GRN exist, but no PB number yet.
        # MUST EXCLUDE special process types and Challan IDs.
        standard_pb = and_(
            GateEntry.po_number.isnot(None),
            GateEntry.po_number != "",

            GateEntry.grn_number.isnot(None),
            GateEntry.grn_number != "",

            or_(GateEntry.purchase_booking_number == None, GateEntry.purchase_booking_number == ""),
            
            # --- EXCLUSIONS ---
            GateEntry.process_type.notin_(["document", "free_sample"]), # Skip auto-closed types
            GateEntry.id.notin_(challan_ids_subquery)                  # Skip Challans
        )

        staus_pb = and_(
            GateEntry.status == "Grn_done"
        )

        base_filter = or_(standard_pb,staus_pb)

        total_count = db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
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

        return APIResponse.respond({
            "entries": serialized,
            "page": page,
            "limit": limit,
            "total_count": total_count,
            "total_pages": total_pages
        }, 200)

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)
    




@gate_entry_resource.route("/list/process-closed", methods=["GET"], strict_slashes=False)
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
            GateEntry.po_number.isnot(None), GateEntry.po_number != "",
            GateEntry.grn_number.isnot(None), GateEntry.grn_number != "",
            GateEntry.purchase_booking_number.isnot(None), GateEntry.purchase_booking_number != "",
            
        )

        staus_closed = and_(
            GateEntry.status == "closed"
        )

        # Special workflow is finished (Document or Free Sample)
        auto_closed = GateEntry.process_type.in_(["document", "free_sample"])

        base_filter = or_(standard_closed, auto_closed,staus_closed)

        total_count = db.session.query(func.count(GateEntry.id)).filter(base_filter).scalar()
        total_pages = max((total_count + limit - 1) // limit, 1)

        query = (

            db.select(GateEntry)
            .where(base_filter)
            .order_by(GateEntry.created_at.desc())
            .limit(limit)
            .offset(offset)
            
        )

        gate_entries = db.session.execute(query).scalars().all()
        serialized = [serialize_gate_entry(g) for g in gate_entries]

        return APIResponse.respond({
            "entries": serialized,
            "page": page,
            "limit": limit,
            "total_count": total_count,
            "total_pages": total_pages
        }, 200)

    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)

    
    


@gate_entry_resource.route("/detail/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10,12])
def gate_entry_detail(user_id, user_role, id):
    try:
        gate_entry = GateEntry.query.filter_by(id=id).first()
        if not gate_entry:
            return APIResponse.respond({"message": "Gate Entry not found"}, 404)
        
        serilized = {
            "id": gate_entry.id,
            "gate_entry_no": gate_entry.gate_entry_no,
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
            "physical_invoice_checked_at": gate_entry.physical_invoice_checked_at.isoformat() if gate_entry.physical_invoice_checked_at else None,
            
        }

        return APIResponse.respond({"gate_entry": serilized}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)
    

@gate_entry_resource.route("/open-po/list", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10,12])
def list_open_purchase_orders(user_id, user_role):
    try:

        today = date.today()

        po_list = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.is_open ==True,
            
            
        ).all()

        data = [{
            "order_number": po.order_number,
            "item_name": po.item_name,
            "party_name": po.party_name,
            "balance_quantity": po.balance_quantity,
            "overdue": po.overdue,
            "due_on": po.due_on.isoformat() if po.due_on else None
        } for po in po_list]

        return APIResponse.respond({"open_purchase_orders": data}, 200)
    except Exception as e:
        return APIResponse.respond({"error": str(e)}, 500)
    


@gate_entry_resource.route("/update-status/<int:id>", methods=["PUT"], strict_slashes=False)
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

        print("Process Type:", process_type)

        # -------------------------
        # Fetch Gate Entry record
        # -------------------------
        entry = GateEntry.query.filter_by(id=id).first()
        if not entry:
            return {"message": "Gate entry not found"}, 404

       
        if not process_type:
            return {"message": "process_type is required"}, 400

        # -------------------------
        # Process Type Logic
        # -------------------------
        if process_type in ["document","free_sample"]:
            if not document_remarks:
                return {"message": "document_remarks is required"}, 400

            entry.process_type = process_type 
            entry.document_remarks = document_remarks

        elif process_type in ["purchase_goods", "job_work"]:
            if not po_number:
                return {"message": "po_number is required"}, 400

            entry.process_type = process_type
            entry.po_number = po_number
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
        if is_verified and not entry.is_physical_invoice_checked:
            entry.is_physical_invoice_checked = True
            entry.physical_invoice_checked_at = helpers.get_ist_now()
            entry.physical_invoice_checked_by = user_id

        # Update status only if both process is assigned AND physical check is done
        if entry.process_type in ["document", "free_sample"]:
            entry.status = "closed"
        
        # 2. Handle Purchase / Job Work procurement flow
        elif entry.process_type in ["purchase_goods", "job_work"]:
            
            # Check for Purchase Booking (Highest priority/Final step)
            if entry.purchase_booking_number and entry.purchase_booking_number.strip():
                entry.status = "closed"
            
            # Check for GRN (Middle step)
            elif entry.grn_number and entry.grn_number.strip():
                entry.status = "grn_done"
            
            # Check for Physical Verification (Initial step)
            elif entry.is_physical_invoice_checked:
                entry.status = "processed"
            
            # Default fallback
            else:
                entry.status = "pending_verification"
                

        db.session.commit()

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
                "status": entry.status
            }
        }, 200

    except Exception as e:
        db.session.rollback()
        print("Error:", e)
        return {"message": "Internal Server Error", "error": str(e)}, 500


@gate_entry_resource.route("/update-extra/<int:id>", methods=["PUT"], strict_slashes=False)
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

        db.session.commit()

        return {
            "message": "Gate entry updated successfully",
            "entry": {
                "id": entry.id,
                "grn_number": entry.grn_number,
                "purchase_booking_number": entry.purchase_booking_number,
                "updated_by": entry.updated_by
            }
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
                PoInvoice.purchase_booking_number != ""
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
            GateEntry.purchase_booking_number == ""
        ))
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
                    "is_challan":inv.is_challan,
                    "grn_no": inv.grn_number if inv.grn_number else "",
                    "grn_date": inv.grn_date.strftime("%Y-%m-%d") if inv.grn_date else None,
                    "pb_no": inv.purchase_booking_number if inv.purchase_booking_number else ""
                } 
                for inv in entry.po_invoices

            ]

            report_data.append({
                "ge_no": entry.gate_entry_no,
                "created_at": entry.created_at.strftime("%Y-%m-%d %H:%M"),
                "vendor": entry.vendor_name or entry.parcel_name,

                "po_no": entry.po_number if entry.po_number else "",
                "status": entry.status,
                "inward_type": entry.process_type, # Added inward_type

                "ge_grn_number": entry.grn_number,
                "ge_purchase_booking_number": entry.purchase_booking_number,

                "verification": {
                    "verified": entry.is_physical_invoice_checked,
                    "verified_at": entry.physical_invoice_checked_at.strftime("%Y-%m-%d %H:%M") if entry.physical_invoice_checked_at else None,
                },

                "processing_details": invoice_details
            })

        return APIResponse.respond({
            "total_pending_records": len(report_data),

            "data": report_data
        }, 200)

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"error": str(e)}, 500)



    



