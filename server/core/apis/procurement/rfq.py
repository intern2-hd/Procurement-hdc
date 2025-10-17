from core import db, cache
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.procurement.rfq import RFQ
from core.models.procurement.sku_rfq_bifurcation import SkuRFQBifurcation
from core.models.procurement.sku_vendor_rfq_bifurcaiton import SkuVendorRFQBifurcation
from core.models.product.product import Product
from core.models.user.user import User
from flask import Blueprint, request
from sqlalchemy import update
from core.libs.sms import send_whatsapp_message

from .schemas import rfq_schema, rfqs_schema, sku_vendor_rfq_bifurcations_schema

rfq_resources = Blueprint("rfq_resources", __name__)


@rfq_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
@cache.cached(timeout=900, key_prefix="all_rfqs")
def list_all_rfq(user_id, user_role):
    """List all RFQs."""
    try:
        rfq = RFQ.get_all()
        if not rfq:
            return APIResponse.respond({"message": "No RFQ in the Database"}, 403)
        return APIResponse.respond(rfqs_schema.dump(rfq), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@rfq_resources.route("/new", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
@cache.cached(timeout=900, key_prefix="new_rfqs")
def list_new_rfq(user_id, user_role):
    """List new RFQs."""
    try:
        rfq = RFQ.get_new()
        if not rfq:
            return APIResponse.respond({"message": "No RFQ in the Database"}, 204)
        return APIResponse.respond(rfqs_schema.dump(rfq), 200)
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

    try:
        owner_email = User.get_by_id(user_id).email
        owner = owner_email.split("@")[0].split(".")[0]

        rfq = RFQ(
            due_date=due_date,
            vendor_code=vendor_code,
            owner=user_id,
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(rfq)
        db.session.commit()
        cache.delete("all_rfqs")
        cache.delete("new_rfqs")

        rfqdb = rfq_schema.dump(rfq)
        rfqid = rfqdb["id"]

        # new_rfq_notification for the vendors
        vendor_code_arr = vendor_code.split(",")

        for vendor_id in vendor_code_arr:
            vendor = User.get_by_id(int(vendor_id))
            if vendor and vendor.phone_number:
                # Call the new function to send the message
                send_whatsapp_message(
                    phone_number=vendor.phone_number,
                    vendor_name=vendor.name,
                    rfq_id=rfqid,
                )

        # Adding entry to SKU RFQ Bifurcation Table
        sku_bifurcation_data = data["sku_bifurcation"]
        sku_data = Product.get_all_sku_uom()
        sku_lookup_map = {item.sku: item.id for item in sku_data}

        for i in range(0, len(sku_bifurcation_data)):
            sku = sku_bifurcation_data[i]["sku"]
            skuid = sku_lookup_map.get(sku)
            rate = sku_bifurcation_data[i]["rate"]
            qty = sku_bifurcation_data[i]["qty"]
            delivery_date = sku_bifurcation_data[i]["delivery_date"]
            payment_terms = sku_bifurcation_data[i]["payment_terms"]

            sku_bifurcation = SkuRFQBifurcation(
                rfqid=rfqid,
                skuid=skuid,
                rate_suggested=rate,
                qty_suggested=qty,
                delivery_date_suggested=delivery_date,
                payment_terms_suggested=payment_terms,
            )
            db.session.add(sku_bifurcation)

            vendor_code_arr = vendor_code.split(",")
            for j in range(0, len(vendor_code_arr)):
                sku_vendor_bifurcation = SkuVendorRFQBifurcation(
                    rfqid=rfqid,
                    skuid=skuid,
                    vendor_id=int(vendor_code_arr[j]),
                    rate=None,
                    qty=None,
                    delivery_date=None,
                    payment_terms=None,
                    created_by=user_id,
                    updated_by=user_id,
                )
                db.session.add(sku_vendor_bifurcation)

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

    sku_data = Product.get_all_sku_uom()
    sku_lookup_map = {item.sku: item.id for item in sku_data}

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
