from core import db, cache
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.procurement.rfq import RFQ
from core.models.procurement.sku_rfq_bifurcation import SkuRFQBifurcation
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.sku_vendor_rfq_bifurcaiton import SkuVendorRFQBifurcation
from core.models.product.product import Product
from core.models.user.user import User
from flask import Blueprint, request
from sqlalchemy import update, text
from core.libs.helpers import get_ist_now_datetime
from core.libs.sms import send_whatsapp_message

from .schemas import rfq_schema, rfqs_schema, sku_vendor_rfq_bifurcations_schema

rfq_resources = Blueprint("rfq_resources", __name__)


@rfq_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
@cache.cached(timeout=900, key_prefix="all_rfqs")
def list_all_rfq(user_id, user_role):
    try:
        # 1. Use the new join query
        results = RFQ.get_all_with_priority()

        if not results:
            return APIResponse.respond({"message": "No RFQ in the Database"}, 403)

        # 2. Format the data so 'is_priority' is added to each RFQ object
        rfq_list = []
        for rfq_obj, priority_flag in results:
            # Use many=False explicitly to tell Marshmallow this is ONE object, not a list
            data = rfqs_schema.dump(rfq_obj, many=False)
            data["is_priority"] = priority_flag
            rfq_list.append(data)

        return APIResponse.respond(rfq_list, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@rfq_resources.route("/new", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
@cache.cached(timeout=900, key_prefix="new_rfqs")
def list_new_rfq(user_id, user_role):
    """List new RFQs with Priority status."""
    try:
        # 1. Fetch the 'New' RFQs using your existing method
        rfqs = RFQ.get_new()

        if not rfqs:
            return APIResponse.respond({"message": "No RFQ in the Database"}, 204)

        # 2. Get the priority status for these specific RFQs
        # We extract IDs to fetch priority in one go
        rfq_ids = [r.id for r in rfqs]

        # Use a helper or the join logic to get priorities
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.pr import PR

        priority_results = (
            db.session.query(
                SkuPRBifurcation.rfqid,
                db.func.bool_or(PR.is_priority).label("is_priority"),
            )
            .join(PR, PR.id == SkuPRBifurcation.prid)
            .filter(SkuPRBifurcation.rfqid.in_(rfq_ids))
            .group_by(SkuPRBifurcation.rfqid)
            .all()
        )

        # Create a lookup dictionary: {rfq_id: True/False}
        priority_map = {row.rfqid: row.is_priority for row in priority_results}

        # 3. Format the data for the frontend
        rfq_list = []
        for rfq_obj in rfqs:
            # many=False ensures we don't get the 'object is not iterable' error
            data = rfqs_schema.dump(rfq_obj, many=False)
            # Default to False if not found in priority_map
            data["is_priority"] = priority_map.get(rfq_obj.id, False)
            rfq_list.append(data)

        return APIResponse.respond(rfq_list, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@rfq_resources.route("/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 6, 7])
def get_rfq(user_id, user_role, id):
    """Get a RFQ with its id."""
    try:
        rfq = RFQ.get_by_id(id)
        if not rfq:
            return APIResponse.respond(
                {"message": f"RFQ with ID {id} is not in Database"}, 204
            )
        return APIResponse.respond(rfq_schema.dump(rfq), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@rfq_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def create(user_id, user_role):
    """Create a new RFQ."""
    data = request.get_json()

    due_date = data["due_date"]
    vendor_code = data["vendor_code"]
    sku_rows = data["sku_bifurcation"]  # contains prid, sku, qty, etc.

    try:
        owner_email = User.get_by_id(user_id).email
        owner = owner_email.split("@")[0].split(".")[0]

        now = get_ist_now_datetime()
        rfq = RFQ(
            due_date=due_date,
            vendor_code=vendor_code,
            owner=user_id,
            created_by=user_id,
            created_at=now,
            updated_by=user_id,
            updated_at=now,
        )
        db.session.add(rfq)
        db.session.flush()
        rfqid = rfq.id

        # Preload SKU → skuid map
        sku_data = Product.get_all_sku_uom_fast()
        sku_lookup_map = {item["sku"]: item["id"] for item in sku_data}

        vendor_ids = [int(v) for v in vendor_code.split(",")]

        # Track all (prid, skuid) pairs to update later
        pr_line_item_update_ids = []

        for row in sku_rows:
            prid = row["prid"]
            sku = row["sku"]
            pr_line_item_id = row.get("pr_line_item_id")  # NEW: Get the unique ID

            skuid = sku_lookup_map.get(sku)

            if not skuid:
                raise Exception(f"Invalid SKU: {sku}")

            rate = row["rate"]
            qty = row["qty"]
            delivery = row.get("delivery_date")
            payment = row.get("payment_terms") or ""

            # Insert into SkuRFQBifurcation
            sku_bif = SkuRFQBifurcation(
                rfqid=rfqid,
                skuid=skuid,
                rate_suggested=rate,
                qty_suggested=qty,
                delivery_date_suggested=delivery,
                payment_terms_suggested=payment,
            )
            db.session.add(sku_bif)

            # Insert for each vendor
            for vid in vendor_ids:
                vendor_bif = SkuVendorRFQBifurcation(
                    rfqid=rfqid,
                    skuid=skuid,
                    vendor_id=vid,
                    created_by=user_id,
                    created_at=now,
                    updated_by=user_id,
                    updated_at=now,
                )
                db.session.add(vendor_bif)

            # Add to update list
            if pr_line_item_id:
                pr_line_item_update_ids.append(pr_line_item_id)

        for unique_id in pr_line_item_update_ids:
            db.session.execute(
                text(
                    """
                UPDATE sku_pr_bifurcation
                SET rfqid = :rfqid
                WHERE id = :unique_id  -- Use the unique 'id' field from the table
                """
                ),
                {"rfqid": rfqid, "unique_id": unique_id},
            )

        # for vendor_id in vendor_ids:
        #     vendor = User.get_by_id(vendor_id)
        #     if vendor and vendor.phone_number:
        #         send_whatsapp_message(
        #             phone_number=vendor.phone_number,
        #             vendor_name=vendor.name,
        #             rfq_id=rfqid,
        #         )

        db.session.commit()
        cache.delete("all_rfqs")
        cache.delete("new_rfqs")

        return APIResponse.respond(rfq_schema.dump(rfq), 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@rfq_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def edit(user_id, user_role):
    """Edit an existing RFQ."""
    data = request.get_json()
    rfqid = data["id"]

    rfq_db_data = RFQ.get_by_id(rfqid)

    if not rfq_db_data:
        return APIResponse.respond(
            {"message": f"RFQ with ID {rfqid} does not exist."}, 204
        )

    if rfq_db_data.owner != user_id:
        return APIResponse.respond(
            {"message": "You are not authorized to edit this RFQ"}, 403
        )

    due_date = data["due_date"]
    vendor_code = data["vendor_code"]
    sku_bifurcation_all = data["sku_bifurcation"]

    # Deleting Sku Vendor Bifurcation entries of removed Skus
    vendor_code_db = RFQ.get_by_id(rfqid).vendor_code.split(",")
    if len(vendor_code.split(",")) < len(vendor_code_db):
        sku_vendor_bifurcation_missing = sku_vendor_rfq_bifurcations_schema.dump(
            SkuVendorRFQBifurcation.get_by_rfqid(rfqid)
        )
        for i in range(0, len(sku_vendor_bifurcation_missing)):
            if str(
                sku_vendor_bifurcation_missing[i]["vendor_id"]
            ) not in vendor_code.split(","):
                missing_id = sku_vendor_bifurcation_missing[i]["id"]
                db.session.delete(SkuVendorRFQBifurcation.get_by_id(missing_id))

    sku_data = Product.get_all_sku_uom_fast()
    sku_lookup_map = {item["sku"]: item["id"] for item in sku_data}

    try:
        # Update SKU Bifurcation
        for i in range(0, len(sku_bifurcation_all)):
            sku_vendor_bifurcation = sku_bifurcation_all[i].pop(
                "sku_vendor_bifurcation"
            )
            sku_bifurcation = sku_bifurcation_all[i]
            skuid = sku_lookup_map[sku_bifurcation["sku_suggested"]]
            sku_bifurcation.pop("sku_suggested")
            sku_bifurcation.pop("uom_suggested")

            sku_bifurcation_update = (
                update(SkuRFQBifurcation)
                .where(SkuRFQBifurcation.rfqid == rfqid)
                .where(SkuRFQBifurcation.skuid == skuid)
                .values(sku_bifurcation)
            )
            db.session.execute(sku_bifurcation_update)

            for j in range(0, len(sku_vendor_bifurcation)):
                vendor_id = sku_vendor_bifurcation[j]["vendor_id"]
                sku_vendor_bifurcation[j]["rfqid"] = rfqid
                sku_vendor_bifurcation[j]["skuid"] = skuid

                # Add SKU Vendor Bifurcation if new SKU is added
                if str(vendor_id) not in vendor_code_db:
                    sku_vendor_bifurcation_add = SkuVendorRFQBifurcation(
                        rfqid=rfqid,
                        skuid=skuid,
                        vendor_id=vendor_id,
                        rate=sku_vendor_bifurcation[j].get("rate"),
                        qty=sku_vendor_bifurcation[j].get("qty"),
                        delivery_date=sku_vendor_bifurcation[j].get("delivery_date"),
                        payment_terms=sku_vendor_bifurcation[j].get("payment_terms"),
                        created_by=user_id,
                        updated_by=user_id,
                    )
                    db.session.add(sku_vendor_bifurcation_add)

                sku_vendor_bifurcation_update = (
                    update(SkuVendorRFQBifurcation)
                    .where(SkuVendorRFQBifurcation.rfqid == rfqid)
                    .where(SkuVendorRFQBifurcation.skuid == skuid)
                    .where(SkuVendorRFQBifurcation.vendor_id == vendor_id)
                    .values(sku_vendor_bifurcation[j])
                )
                db.session.execute(sku_vendor_bifurcation_update)

        rfq_update = (
            update(RFQ)
            .where(RFQ.id == rfqid)
            .values({"due_date": due_date, "vendor_code": vendor_code})
        )
        db.session.execute(rfq_update)
        db.session.commit()
        cache.delete("all_rfqs")
        cache.delete("new_rfqs")
        return APIResponse.respond(rfq_schema.dump(RFQ.get_by_id(rfqid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@rfq_resources.route("/delete/<int:rfqid>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def delete(user_id, user_role, rfqid):
    """Delete the RFQ using the RFQ ID."""
    try:
        rfq = RFQ.get_by_id(rfqid)
        if not rfq:
            return APIResponse.respond({"message": f"RFQ does not exist"}, 403)

        SkuPRBifurcation.query.filter_by(rfqid=rfqid).update(
            {SkuPRBifurcation.rfqid: None}, synchronize_session=False
        )

        sku_vendor_bifurcations = SkuVendorRFQBifurcation.get_by_rfqid(rfqid)
        for item in sku_vendor_bifurcations:
            db.session.delete(item)

        sku_bifurcations = SkuRFQBifurcation.get_by_rfqid(rfqid)
        for item in sku_bifurcations:
            db.session.delete(item)
        db.session.commit()

        db.session.delete(rfq)
        db.session.commit()
        cache.delete("all_rfqs")
        cache.delete("new_rfqs")
        return APIResponse.respond({"message": "Product Deleted Successfully!"}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@rfq_resources.route(
    "/vendor/all/<int:vendor_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
def get_vendor_all_rfqs(user_id, user_role, vendor_id):
    """Get all RFQs of a Vendor."""
    try:
        rfq = RFQ.get_by_vendor_code(vendor_id)
        if not rfq:
            return APIResponse.respond({"message": "No RFQ in the Database"}, 204)
        return APIResponse.respond(rfqs_schema.dump(rfq), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@rfq_resources.route("/vendor/new/<vendor_id>", methods=["GET"], strict_slashes=False)
@check_jwt
def get_vendor_new_rfqs(user_id, user_role, vendor_id):
    """Get new RFQs of a Vendor."""
    try:
        rfq = RFQ.get_new_by_vendor_code(vendor_id)
        if not rfq:
            return APIResponse.respond({"message": "No RFQ in the Database"}, 204)
        return APIResponse.respond(rfqs_schema.dump(rfq), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
