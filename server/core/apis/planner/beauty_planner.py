from flask import Blueprint, request
from sqlalchemy.orm import joinedload, load_only
from core import db
from core.models.planner.beauty_planner import (
    BeautyPlannerSKU,
    PlannerDrop,
    PlannerComponentReceipt,
    PlannerBundleDispatch,
)
from core.models.product.product import Product
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse

planner_bp = Blueprint("planner", __name__)

# Allowed editors: role 7, or user IDs 270, 268
PLANNER_EDITOR_ROLES = [7]
PLANNER_EDITOR_USER_IDS = [270, 268]


def _can_edit_planner(user_id, user_role):
    """Return True if the user is allowed to modify planner data."""
    return user_role in PLANNER_EDITOR_ROLES or user_id in PLANNER_EDITOR_USER_IDS


def _renumber_drops():
    """Renumber all drops based on expected_date ascending order."""
    drops = PlannerDrop.query.order_by(
        PlannerDrop.expected_date.asc().nullslast(), PlannerDrop.id.asc()
    ).all()
    for i, drop in enumerate(drops, start=1):
        drop.drop_number = i
    db.session.commit()


def _serialize_drop(d):
    return {
        "id": d.id,
        "drop_number": d.drop_number,
        "expected_date": d.expected_date.isoformat() if d.expected_date else None,
        "dispatch_date": d.dispatch_date.isoformat() if d.dispatch_date else None,
    }


# ======================== DROPS ========================


@planner_bp.route("/drops", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_drops(user_id, user_role):
    drops = PlannerDrop.query.order_by(PlannerDrop.drop_number.asc()).all()
    return APIResponse.respond({"drops": [_serialize_drop(d) for d in drops]}, 200)


@planner_bp.route("/drops", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def create_drop(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json
    if not data.get("expected_date"):
        return APIResponse.respond({"error": "expected_date is required"}, 400)

    new_drop = PlannerDrop(
        drop_number=0,  # will be set by renumber
        expected_date=data["expected_date"],
        dispatch_date=data.get("dispatch_date"),
    )
    db.session.add(new_drop)
    db.session.flush()
    _renumber_drops()

    return APIResponse.respond(_serialize_drop(new_drop), 201)


@planner_bp.route("/drops/<int:drop_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def delete_drop(user_id, user_role, drop_id):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    drop = PlannerDrop.query.get(drop_id)
    if not drop:
        return APIResponse.respond({"error": "Drop not found"}, 404)

    PlannerComponentReceipt.query.filter_by(drop_id=drop_id).delete()
    PlannerBundleDispatch.query.filter_by(drop_id=drop_id).delete()
    db.session.delete(drop)
    db.session.flush()
    _renumber_drops()

    return APIResponse.respond({"message": "Drop deleted"}, 200)


@planner_bp.route("/drops/<int:drop_id>", methods=["PATCH"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def update_drop(user_id, user_role, drop_id):
    """Update a drop's expected_date and/or dispatch_date. Renumbers after date change."""
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    from datetime import date as date_type

    data = request.json
    drop = PlannerDrop.query.get(drop_id)
    if not drop:
        return APIResponse.respond({"error": "Drop not found"}, 404)

    if "expected_date" in data:
        drop.expected_date = data["expected_date"]
    if "dispatch_date" in data:
        drop.dispatch_date = data["dispatch_date"]

    # Validate: dispatch_date must not be before expected_date
    if drop.expected_date and drop.dispatch_date:
        exp = (
            drop.expected_date
            if isinstance(drop.expected_date, date_type)
            else date_type.fromisoformat(str(drop.expected_date))
        )
        disp = (
            drop.dispatch_date
            if isinstance(drop.dispatch_date, date_type)
            else date_type.fromisoformat(str(drop.dispatch_date))
        )
        if disp < exp:
            db.session.rollback()
            return APIResponse.respond(
                {"error": "Dispatch date cannot be before the receive date"}, 400
            )

    db.session.flush()
    _renumber_drops()

    return APIResponse.respond(_serialize_drop(drop), 200)


# ======================== SKUs ========================


@planner_bp.route("/skus", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_skus(user_id, user_role):
    skus = (
        BeautyPlannerSKU.query.options(
            joinedload(BeautyPlannerSKU.product).load_only(Product.sku, Product.name)
        )
        .order_by(BeautyPlannerSKU.order_index)
        .all()
    )
    return APIResponse.respond(
        [
            {
                "id": s.id,
                "product_id": s.product_id,
                "sku": s.product.sku,
                "name": s.product.name,
                "order_index": s.order_index,
            }
            for s in skus
        ],
        200,
    )


@planner_bp.route("/skus", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def add_planner_sku(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json
    product = Product.query.filter_by(sku=data.get("sku")).first()
    if not product:
        return APIResponse.respond({"error": "Product not found"}, 404)
    if BeautyPlannerSKU.query.filter_by(product_id=product.id).first():
        return APIResponse.respond({"message": "SKU already in planner"}, 200)

    db.session.add(BeautyPlannerSKU(product_id=product.id, order_index=999))
    db.session.commit()
    return APIResponse.respond({"message": "SKU added"}, 201)


@planner_bp.route("/skus/<int:sku_id>", methods=["DELETE"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def remove_planner_sku(user_id, user_role, sku_id):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    sku = BeautyPlannerSKU.query.get(sku_id)
    if sku:
        PlannerBundleDispatch.query.filter_by(bundle_sku_id=sku.product_id).delete()
        db.session.delete(sku)
        db.session.commit()
    return APIResponse.respond({"message": "SKU removed"}, 200)


# ======================== DATA ========================


@planner_bp.route("/data", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def get_planner_data(user_id, user_role):
    receipts = (
        db.session.query(
            PlannerComponentReceipt.id,
            PlannerComponentReceipt.drop_id,
            PlannerComponentReceipt.quantity,
            Product.sku.label("component_sku"),
        )
        .join(Product, Product.id == PlannerComponentReceipt.component_id)
        .all()
    )

    dispatches = PlannerBundleDispatch.query.all()

    return APIResponse.respond(
        {
            "receipts": [
                {
                    "component_sku": r.component_sku,
                    "drop_id": r.drop_id,
                    "quantity": r.quantity,
                }
                for r in receipts
            ],
            "dispatches": [
                {
                    "bundle_sku_id": d.bundle_sku_id,
                    "drop_id": d.drop_id,
                    "dispatch_qty": d.dispatch_qty,
                }
                for d in dispatches
            ],
        },
        200,
    )


@planner_bp.route("/update", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 5, 7, 10])
def update_planner_data(user_id, user_role):
    if not _can_edit_planner(user_id, user_role):
        return APIResponse.respond({"message": "Read-only access"}, 403)
    data = request.json

    if data["type"] == "receipt":
        component = Product.query.filter_by(sku=data["component_sku"]).first()
        if not component:
            return APIResponse.respond(
                {"error": f"Component '{data['component_sku']}' not found"}, 404
            )
        receipt = PlannerComponentReceipt.query.filter_by(
            component_id=component.id, drop_id=data["drop_id"]
        ).first()
        if not receipt:
            receipt = PlannerComponentReceipt(
                component_id=component.id, drop_id=data["drop_id"]
            )
            db.session.add(receipt)
        receipt.quantity = data["quantity"]

    elif data["type"] == "dispatch":
        dispatch = PlannerBundleDispatch.query.filter_by(
            bundle_sku_id=data["bundle_sku_id"], drop_id=data["drop_id"]
        ).first()
        if not dispatch:
            dispatch = PlannerBundleDispatch(
                bundle_sku_id=data["bundle_sku_id"], drop_id=data["drop_id"]
            )
            db.session.add(dispatch)
        dispatch.dispatch_qty = data["quantity"]

    db.session.commit()
    return APIResponse.respond({"status": "success"}, 200)
