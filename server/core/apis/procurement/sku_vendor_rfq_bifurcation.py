from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_vendor_rfq_bifurcaiton import SkuVendorRFQBifurcation
from .schemas import sku_vendor_rfq_bifurcation_schema, sku_vendor_rfq_bifurcations_schema

sku_vendor_rfq_bifurcation_resources = Blueprint("sku_vendor_rfq_bifurcation", __name__)

@sku_vendor_rfq_bifurcation_resources.route("/list/<int:rfqid>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
def list_by_rfqid(user_id, user_role, rfqid):
    """List all SKU Vendor RFQ Bifurcation using RFQ Id."""
    try:
        sku_vendor_rfq_bifurcation = SkuVendorRFQBifurcation.get_by_rfqid(rfqid)
        if not sku_vendor_rfq_bifurcation:
            return APIResponse.respond({"message": f"No SKU Vendor RFQ Bifurcation for RFQID {rfqid} in Database"}, 204)
        return APIResponse.respond(sku_vendor_rfq_bifurcations_schema.dump(sku_vendor_rfq_bifurcation), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)