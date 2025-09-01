from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from sqlalchemy import update

from .schemas import  sku_pr_bifurcations_schema,sku_pr_mr_schemas,mr_schema,mrs_schema
from core.models.procurement.sku_bifurcation import SkuBifurcation 

from core.models.procurement.mr import MR

sku_pr_bifurcation_resources = Blueprint("sku_pr_bifurcation_resources", __name__)


@sku_pr_bifurcation_resources.route(
    "/list/<int:prid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2])
def list_by_prid(user_id, user_role, prid):
    """List all Sku PR Bifurcations using PR Id."""
    try:
        sku_pr_bifurcation = SkuPRBifurcation.get_by_prid(prid)
        if not sku_pr_bifurcation:
            return APIResponse.respond(
                {"message": f"No Sku Bifurcation for PR {id} in Database"}, 204
            )
        return APIResponse.respond(
            sku_pr_bifurcations_schema.dump(sku_pr_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)



@sku_pr_bifurcation_resources.route("/getmr/<int:skuid>", methods=["GET"])
@check_jwt
@role_required([1, 2])
def get_mr_for_sku(user_id, user_role, skuid):
    bifurcations = SkuBifurcation.query.filter_by(skuid=skuid).all()
    if not bifurcations:
        return APIResponse.respond([], 200)

    mrids = [b.mrid for b in bifurcations if b.mrid]
    if not mrids:
        return APIResponse.respond([], 200)


    mrs = MR.query.filter(MR.id.in_(mrids)).limit(5).all()
    if not mrs:
        return APIResponse.respond([], 200)
    

    bif_map = {b.mrid: {"rate": b.rate, "qty": b.qty} for b in bifurcations if b.mrid}

    response_data = []
    for mr in mrs:
        mr_data = mr_schema.dump(mr)
        extra = bif_map.get(mr.id, {})
        mr_data.update(extra)  # adds rate, qty

        mr_data["vendor_name"] = mr.vendor.name if mr.vendor else None
        response_data.append(mr_data)

    return APIResponse.respond(response_data, 200)

