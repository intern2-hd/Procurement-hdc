from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from sqlalchemy import update
from .schemas import extra_charges_bifurcation_schema, extra_charges_bifurcations_schema

extra_charges_bifurcation_resources = Blueprint(
    "extra_charges_bifurcation_resources", __name__
)


@extra_charges_bifurcation_resources.route(
    "/list/<int:mrid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2])
def list_by_mrid(user_id, user_role, mrid):
    """List all Extra Charges Bifurcation using MR Id."""
    try:
        extra_charges_bifurcation = ExtraChargesBifurcation.get_by_mrid(mrid)
        if not extra_charges_bifurcation:
            return APIResponse.respond(
                {
                    "message": f"No Extra Charges Bifurcation for MRID {mrid} in Database"
                },
                204,
            )
        return APIResponse.respond(
            extra_charges_bifurcations_schema.dump(extra_charges_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)
