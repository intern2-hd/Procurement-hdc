from sqlalchemy import update
from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_vendor_rfq_bifurcaiton import SkuVendorRFQBifurcation
from core.models.product.product import Product
from .schemas import (
    sku_vendor_rfq_bifurcation_schema,
    sku_vendor_rfq_bifurcations_schema,
)

sku_vendor_rfq_bifurcation_resources = Blueprint("sku_vendor_rfq_bifurcation", __name__)


@sku_vendor_rfq_bifurcation_resources.route(
    "/list/<int:rfqid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 6, 7])
def list_by_rfqid(user_id, user_role, rfqid):
    """List all SKU Vendor RFQ Bifurcation using RFQ Id."""
    try:
        sku_vendor_rfq_bifurcation = SkuVendorRFQBifurcation.get_by_rfqid(rfqid)
        if not sku_vendor_rfq_bifurcation:
            return APIResponse.respond(
                {
                    "message": f"No SKU Vendor RFQ Bifurcation for RFQID {rfqid} in Database"
                },
                204,
            )
        return APIResponse.respond(
            sku_vendor_rfq_bifurcations_schema.dump(sku_vendor_rfq_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@sku_vendor_rfq_bifurcation_resources.route(
    "/<int:rfqid>/<int:vendor_id>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 6, 7])
def list_by_rfqid_vendorid(user_id, user_role, rfqid, vendor_id):
    """List all Sku Vendor RFQ Bifurcation using RFQ and Vendor Id."""
    try:
        sku_vendor_rfq_bifurcation = SkuVendorRFQBifurcation.get_by_rfqid_vendorid(
            rfqid, vendor_id
        )
        if not sku_vendor_rfq_bifurcation:
            return APIResponse.respond(
                {
                    "message": f"No Sku Vendor RFQ Bifurcation for RFQID {rfqid} and Vendor ID {vendor_id} in Database"
                },
                204,
            )
        return APIResponse.respond(
            sku_vendor_rfq_bifurcations_schema.dump(sku_vendor_rfq_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@sku_vendor_rfq_bifurcation_resources.route(
    "/edit", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 6, 7])
def edit(user_id, user_role):
    """Edit Sku Vendor RFQ Bifurcation using RFQ and Vendor Id."""
    data = request.get_json()
    rfqid = data["rfqid"]

    sku_bifurcation_all = data["sku_bifurcation"]

    sku_data = Product.get_all_sku_uom()
    sku_lookup_map = {item.sku: item.id for item in sku_data}

    try:
        for i in range(0, len(sku_bifurcation_all)):
            sku_vendor_bifurcation = sku_bifurcation_all[i].pop(
                "sku_vendor_bifurcation"
            )
            skuid = sku_lookup_map[sku_bifurcation_all[i]["sku_suggested"]]

            for j in range(0, len(sku_vendor_bifurcation)):
                vendor_id = sku_vendor_bifurcation[j]["vendor_id"]
                sku_vendor_bifurcation[j]["rfqid"] = rfqid
                sku_vendor_bifurcation[j]["skuid"] = skuid

                sku_vendor_bifurcation_update = (
                    update(SkuVendorRFQBifurcation)
                    .where(SkuVendorRFQBifurcation.rfqid == rfqid)
                    .where(SkuVendorRFQBifurcation.skuid == skuid)
                    .where(SkuVendorRFQBifurcation.vendor_id == vendor_id)
                    .values(sku_vendor_bifurcation[j])
                )
                db.session.execute(sku_vendor_bifurcation_update)
        db.session.commit()
        return APIResponse.respond(
            {"message": "Successfully Submitted Vendor Quote"}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
