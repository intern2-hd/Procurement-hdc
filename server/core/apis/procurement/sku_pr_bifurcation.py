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
    # ---------------------------------------------------
    # 1. Fetch all bifurcations for this SKU
    # ---------------------------------------------------
    bifurcations = SkuBifurcation.query.filter_by(skuid=skuid).all()
    if not bifurcations:
        return APIResponse.respond([], 200)

    # Map: mrid -> {rate, qty}
    bif_map = {b.mrid: {"rate": b.rate, "qty": b.qty} for b in bifurcations if b.mrid}

    mrids = list(bif_map.keys())
    if not mrids:
        return APIResponse.respond([], 200)

    # ---------------------------------------------------
    # 2. Fetch latest 5 MRs + determine lowest MR id
    # ---------------------------------------------------
    # Latest 5 MR ids
    latest_mrs = MR.query.filter(MR.id.in_(mrids)).order_by(MR.id.desc()).limit(5).all()
    if not latest_mrs:
        return APIResponse.respond([], 200)

    latest_ids = [mr.id for mr in latest_mrs]

    # Lowest-rate MR ID (from bifurcation, no extra MR query yet)
    lowest_mrid = min(bif_map.items(), key=lambda x: x[1]["rate"])[0]

    # ---------------------------------------------------
    # 3. Fetch MR objects for all needed MRs in one query
    # ---------------------------------------------------
    needed_ids = set(latest_ids + [lowest_mrid])

    all_mrs = MR.query.filter(MR.id.in_(needed_ids)).all()
    mr_map = {mr.id: mr for mr in all_mrs}

    # ---------------------------------------------------
    # 4. Fetch all PO numbers in one query
    # ---------------------------------------------------
    po_numbers = [
        mr_map[mrid].po_number
        for mrid in needed_ids
        if mrid in mr_map and mr_map[mrid].po_number
    ]

    open_pos = []
    if po_numbers:
        open_pos = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.order_number.in_(po_numbers)
        ).all()

    po_map = {po.order_number: po for po in open_pos}

    # ---------------------------------------------------
    # Helper: Build MR response cleanly once
    # ---------------------------------------------------
    def build_mr_response(mr: MR, is_lowest: bool):
        data = mr_schema.dump(mr)

        # Add rate, qty
        data.update(bif_map.get(mr.id, {}))

        # Vendor
        data["vendor_name"] = mr.vendor.name if mr.vendor else None

        # PO details
        po = po_map.get(mr.po_number)
        if po:
            data["is_open"] = po.is_open
            data["balance_quantity"] = po.balance_quantity
            data["due_date"] = po.due_on.strftime("%Y-%m-%d") if po.due_on else None
        else:
            data["is_open"] = None
            data["balance_quantity"] = None
            data["due_date"] = None

        data["is_lowest"] = is_lowest
        return data

    # ---------------------------------------------------
    # 5. Build Final Response
    # ---------------------------------------------------
    response_data = []

    # Add latest 5 MRs
    for mr in latest_mrs:
        response_data.append(build_mr_response(mr, is_lowest=False))

    # Add lowest MR (always, even if duplicate)
    lowest_mr_obj = mr_map.get(lowest_mrid)
    if lowest_mr_obj:
        response_data.append(build_mr_response(lowest_mr_obj, is_lowest=True))

    return APIResponse.respond(response_data, 200)
