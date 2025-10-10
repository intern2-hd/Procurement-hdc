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
@role_required([1, 2, 3, 4, 5, 7, 9])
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


@extra_charges_bifurcation_resources.route(
    "/hdc/<int:prid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_extra_charges_by_prid(user_id, user_role, prid):

    try:
        OtherCharges = ExtraChargesBifurcation.get_by_prid(prid)
        print(f"🔍 Found {len(OtherCharges)} extra charges for PRID={prid}")

        if not OtherCharges:
            return APIResponse.respond(
                {
                    "message": f"No Extra Charges Bifurcation for PRID {prid} in Database"
                },
                204,
            )

        return APIResponse.respond(
            extra_charges_bifurcations_schema.dump(OtherCharges), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@extra_charges_bifurcation_resources.route(
    "/edit/<int:prid>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit_extra_charges(user_id, user_role, prid):
    """Edit Extra Charges for a PR."""
    try:
        data = request.get_json()

        if not ExtraChargesBifurcation.get_by_prid(prid):
            return APIResponse.respond(
                {"message": f"No Extra Charges for PRID {prid} in Database"}, 204
            )

        # Update each charge (or insert if needed, depending on your logic)
        for charge in data:
            update_query = (
                update(ExtraChargesBifurcation)
                .where(ExtraChargesBifurcation.prid == prid)
                .values(
                    amount=charge["amount"],
                    tax=charge["tax"],
                    remarks=charge["remarks"],
                )
            )
            db.session.execute(update_query)

        db.session.commit()
        return APIResponse.respond(
            {"message": f"Extra Charges for PRID {prid} updated successfully"}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@extra_charges_bifurcation_resources.route(
    "/delete/<int:prid>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def getDelete(user_id, user_role, prid):

    try:
        if not ExtraChargesBifurcation.get_by_prid(prid):
            return APIResponse.respond(
                {"message": f"No Extra Charges for PRID {prid} in Database"}, 204
            )
        db.session.delete(ExtraChargesBifurcation.get_by_prid(prid))
        db.session.commit()
        return APIResponse.respond(
            {"message": f"Extra Charges for PRID {prid} deleted successfully"}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
