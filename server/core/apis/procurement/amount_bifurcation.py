from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.amount_bifurcation import AmountBifurcation
from sqlalchemy import update
from .schemas import amount_bifurcation_schema, amount_bifurcations_schema

amount_bifurcation_resources = Blueprint("amount_bifurcation_resources", __name__)


@amount_bifurcation_resources.route(
    "/list/<int:mrid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def list_by_mrid(user_id, user_role, mrid):
    """List all Amount Bifurcations using MR Id."""
    try:
        amount_bifurcation = AmountBifurcation.get_by_mrid(mrid)
        if not amount_bifurcation:
            return APIResponse.respond(
                {"message": f"No Amount Bifurcation for MRID {mrid} in Database"}, 204
            )
        return APIResponse.respond(
            amount_bifurcations_schema.dump(amount_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
