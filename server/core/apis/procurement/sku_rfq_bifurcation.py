from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_rfq_bifurcation import SkuRFQBifurcation
from sqlalchemy import update
from .schemas import sku_rfq_bifurcation_schema, sku_rfq_bifurcations_schema

sku_rfq_bifurcation_resources = Blueprint("sku_rfq_bifurcation_resources", __name__)


@sku_rfq_bifurcation_resources.route(
    "/list/<int:rfqid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 6, 7])
def list_by_rfqid(user_id, user_role, rfqid):
    """List all SKU RFQ Bifurcations using RFQ Id."""
    try:
        sku_rfq_bifurcation = SkuRFQBifurcation.get_by_rfqid(rfqid)
        if not sku_rfq_bifurcation:
            return APIResponse.respond(
                {"message": f"No SKU RFQ Bifurcation for RFQID {rfqid} in Database"},
                204,
            )
        return APIResponse.respond(
            sku_rfq_bifurcations_schema.dump(sku_rfq_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
