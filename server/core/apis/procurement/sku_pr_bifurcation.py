from core import db
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from sqlalchemy import update

from .schemas import (
    sku_pr_bifurcations_schema,
    sku_pr_mr_schemas,
    mr_schema,
    mrs_schema,
)
from core.models.procurement.sku_bifurcation import SkuBifurcation

from core.models.procurement.mr import MR
from core.models.procurement.open_purchase_order import OpenPurchaseOrder

sku_pr_bifurcation_resources = Blueprint("sku_pr_bifurcation_resources", __name__)


@sku_pr_bifurcation_resources.route(
    "/list/<int:prid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def list_by_prid(user_id, user_role, prid):
    """List all Sku PR Bifurcations using PR Id."""
    try:
        sku_pr_bifurcation = SkuPRBifurcation.get_by_prid(prid)
        if not sku_pr_bifurcation:
            return APIResponse.respond([], 200)
        return APIResponse.respond(
            sku_pr_bifurcations_schema.dump(sku_pr_bifurcation), 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@sku_pr_bifurcation_resources.route("/getmr/<int:skuid>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_mr_for_sku(user_id, user_role, skuid):
    bifurcations = SkuBifurcation.query.filter_by(skuid=skuid).all()
    if not bifurcations:
        return APIResponse.respond([], 200)

    mrids = [b.mrid for b in bifurcations if b.mrid]
    if not mrids:
        return APIResponse.respond([], 200)

    mrs = MR.query.filter(MR.id.in_(mrids)).order_by(MR.id.desc()).limit(5).all()
    if not mrs:
        return APIResponse.respond([], 200)

    po_numbers = [mr.po_number for mr in mrs if mr.po_number]
    open_pos = []
    if po_numbers:
        open_pos = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.order_number.in_(po_numbers)
        ).all()

    po_map = {po.order_number: po for po in open_pos}

    bif_map = {b.mrid: {"rate": b.rate, "qty": b.qty} for b in bifurcations if b.mrid}

    response_data = []
    for mr in mrs:
        mr_data = mr_schema.dump(mr)
        extra = bif_map.get(mr.id, {})
        mr_data.update(extra)  # adds rate, qty

        mr_data["vendor_name"] = mr.vendor.name if mr.vendor else None

        po_details = po_map.get(mr.po_number)
        if po_details:
            mr_data["is_open"] = po_details.is_open
            mr_data["balance_quantity"] = po_details.balance_quantity
            mr_data["due_date"] = (
                po_details.due_on.strftime("%Y-%m-%d") if po_details.due_on else None
            )
        else:
            mr_data["is_open"] = None
            mr_data["balance_quantity"] = None
            mr_data["due_date"] = None

        response_data.append(mr_data)

    return APIResponse.respond(response_data, 200)
