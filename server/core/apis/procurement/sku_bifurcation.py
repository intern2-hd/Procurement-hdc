from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_bifurcation import SkuBifurcation
from sqlalchemy import update
from .schemas import sku_bifurcation_schema, sku_bifurcations_schema

sku_bifurcation_resources = Blueprint("sku_bifurcation_resources", __name__)


@sku_bifurcation_resources.route(
    "/list/<int:mrid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def list_by_mrid(user_id, user_role, mrid):
    """List all SKU Bifurcations using MR Id."""
    try:
        sku_bifurcation = SkuBifurcation.get_by_mrid(mrid)
        if not sku_bifurcation:
            return APIResponse.respond(
                {"message": f"No SKU Bifurcation for MRID {mrid} in Database"}, 204
            )
        return APIResponse.respond(sku_bifurcations_schema.dump(sku_bifurcation), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
