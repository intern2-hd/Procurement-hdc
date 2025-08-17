from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from sqlalchemy import update
from .schemas import sku_pr_bifurcation_schema, sku_pr_bifurcations_schema

sku_pr_bifurcation_resources = Blueprint("sku_pr_bifurcation_resources", __name__)

@sku_pr_bifurcation_resources.route("/list/<int:prid>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2])
def list_by_prid(user_id, user_role, prid):
    """List all Sku PR Bifurcations using PR Id."""
    try:
        sku_pr_bifurcation = SkuPRBifurcation.get_by_prid(prid)
        if not sku_pr_bifurcation:
            return APIResponse.respond({"message": f"No Sku Bifurcation for PR {id} in Database"}, 204)
        return APIResponse.respond(sku_pr_bifurcations_schema.dump(sku_pr_bifurcation), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)