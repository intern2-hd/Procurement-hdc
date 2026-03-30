import logging
import uuid
from datetime import datetime, timedelta
from flask import Blueprint, request
from sqlalchemy.orm import joinedload, selectinload
from core import db
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse
from core.libs.helpers import get_ist_now, get_ist_now_datetime, get_ist_now_aware
from core.models.purchase_list.purchase_list import (
    PurchaseList,
    PurchaseListItem,
    ProvisionalVendor,
    PurchaseListAccessToken,
    PurchaseListTransaction,
    PurchaseListTransactionItem,
    PurchaseListStatusEnum,
)
from core.models.procurement.mr_type import MRType
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_department import MRDepartment
from core.models.product.product import Product
from core.models.user.user import User
from .schemas import (
    purchase_list_schema,
    purchase_lists_schema,
    purchase_list_transaction_schema,
    provisional_vendors_schema,
)

purchase_list_resources = Blueprint("purchase_list_resources", __name__)


@purchase_list_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])  # Admin, SCM, Procurement, etc.
def create_list(user_id, user_role):
    data = request.get_json()
    try:
        type_db = MRType.get_by_name(data["type"])
        reason_db = MRReason.get_by_name(data["reason"])
        location_db = MRLocation.get_by_name(data["location"])
        department_db = MRDepartment.get_by_name(data["department"])

        if not all([type_db, reason_db, location_db, department_db]):
            return APIResponse.respond(
                {"message": "Invalid metadata (type/reason/location/department)"}, 400
            )

        new_list = PurchaseList(
            type_id=type_db.id,
            reason_id=reason_db.id,
            location_id=location_db.id,
            department_id=department_db.id,
            created_by_id=user_id,
            status=PurchaseListStatusEnum.PENDING,
        )
        db.session.add(new_list)
        db.session.flush()

        for item in data.get("items", []):
            product = Product.get_by_sku(item["sku"])
            if product:
                list_item = PurchaseListItem(
                    purchase_list_id=new_list.id,
                    product_id=product.id,
                    requested_qty=item["qty"],
                )
                db.session.add(list_item)

        db.session.commit()
        return APIResponse.respond(purchase_list_schema.dump(new_list), 201)
    except Exception as e:
        db.session.rollback()
        logging.error(f"Error creating purchase list: {e}")
        return APIResponse.respond({"message": str(e)}, 500)


@purchase_list_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def get_all_lists(user_id, user_role):
    # Use summary schema and joinedload to prevent N+1 queries
    lists = (
        PurchaseList.query.options(
            joinedload(PurchaseList.type),
            joinedload(PurchaseList.reason),
            joinedload(PurchaseList.location),
            joinedload(PurchaseList.department),
            joinedload(PurchaseList.created_by),
            joinedload(PurchaseList.approved_by),
        )
        .order_by(PurchaseList.created_at.desc())
        .all()
    )
    return APIResponse.respond(purchase_lists_schema.dump(lists), 200)


@purchase_list_resources.route("/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def get_list_details(user_id, user_role, id):
    # Use joinedload and selectinload for optimized detail fetching
    purchase_list = (
        PurchaseList.query.options(
            joinedload(PurchaseList.type),
            joinedload(PurchaseList.reason),
            joinedload(PurchaseList.location),
            joinedload(PurchaseList.department),
            joinedload(PurchaseList.created_by),
            joinedload(PurchaseList.approved_by),
            selectinload(PurchaseList.items).joinedload(PurchaseListItem.product),
        )
        .filter_by(id=id)
        .first()
    )
    if not purchase_list:
        return APIResponse.respond({"message": "List not found"}, 404)
    return APIResponse.respond(purchase_list_schema.dump(purchase_list), 200)


@purchase_list_resources.route(
    "/approve/<int:id>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])  # Production Head / Admin
def approve_list(user_id, user_role, id):
    purchase_list = PurchaseList.query.get(id)
    if not purchase_list:
        return APIResponse.respond({"message": "List not found"}, 404)

    purchase_list.status = PurchaseListStatusEnum.APPROVED
    purchase_list.approved_by_id = user_id
    db.session.commit()
    return APIResponse.respond(purchase_list_schema.dump(purchase_list), 200)


@purchase_list_resources.route(
    "/update/<int:id>", methods=["PUT"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def update_list(user_id, user_role, id):
    data = request.get_json()
    try:
        purchase_list = PurchaseList.query.get(id)
        if not purchase_list:
            return APIResponse.respond({"message": "List not found"}, 404)

        if purchase_list.status != PurchaseListStatusEnum.PENDING:
            return APIResponse.respond(
                {"message": "Only pending lists can be edited"}, 400
            )

        type_db = MRType.get_by_name(data["type"])
        reason_db = MRReason.get_by_name(data["reason"])
        location_db = MRLocation.get_by_name(data["location"])
        department_db = MRDepartment.get_by_name(data["department"])

        if not all([type_db, reason_db, location_db, department_db]):
            return APIResponse.respond({"message": "Invalid metadata"}, 400)

        purchase_list.type_id = type_db.id
        purchase_list.reason_id = reason_db.id
        purchase_list.location_id = location_db.id
        purchase_list.department_id = department_db.id

        # Sync items: Delete old ones and add new ones (cleanest way for a relatively small list)
        PurchaseListItem.query.filter_by(purchase_list_id=id).delete()

        for item in data.get("items", []):
            product = Product.get_by_sku(item["sku"])
            if product:
                list_item = PurchaseListItem(
                    purchase_list_id=id,
                    product_id=product.id,
                    requested_qty=item["qty"],
                )
                db.session.add(list_item)

        db.session.commit()
        return APIResponse.respond(purchase_list_schema.dump(purchase_list), 200)
    except Exception as e:
        db.session.rollback()
        logging.error(f"Error updating purchase list: {e}")
        return APIResponse.respond({"message": str(e)}, 500)


@purchase_list_resources.route(
    "/generate-token/<int:id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def generate_token(user_id, user_role, id):
    purchase_list = PurchaseList.query.get(id)
    if not purchase_list or purchase_list.status == PurchaseListStatusEnum.PENDING:
        return APIResponse.respond({"message": "List not found or not approved"}, 400)

    token_entry = PurchaseListAccessToken.query.filter_by(purchase_list_id=id).first()

    mask_token = str(uuid.uuid4())
    expires_at = get_ist_now_datetime() + timedelta(hours=72)

    if token_entry and token_entry.expires_at > get_ist_now_datetime():
        # Valid token exists, we just use it
        pass
    elif token_entry:
        # Token exists but expired, renew it
        token_entry.token = mask_token
        token_entry.expires_at = expires_at
    else:
        # No token at all, create new
        token_entry = PurchaseListAccessToken(
            purchase_list_id=id,
            token=mask_token,
            expires_at=expires_at,
        )
        db.session.add(token_entry)

    db.session.commit()
    return APIResponse.respond(
        {"token": token_entry.token, "expires_at": token_entry.expires_at.isoformat()},
        200,
    )


# Secure Shopping Endpoints (No JWT required if using valid token)
@purchase_list_resources.route(
    "/shop/<string:token>", methods=["GET"], strict_slashes=False
)
def get_shopping_list(token):
    token_entry = PurchaseListAccessToken.query.filter_by(token=token).first()
    if not token_entry or token_entry.expires_at < get_ist_now_datetime():
        return APIResponse.respond({"message": "Invalid or expired token"}, 401)

    purchase_list = PurchaseList.query.get(token_entry.purchase_list_id)
    return APIResponse.respond(purchase_list_schema.dump(purchase_list), 200)


@purchase_list_resources.route(
    "/shop/<string:token>/transaction", methods=["POST"], strict_slashes=False
)
def record_transaction(token):
    token_entry = PurchaseListAccessToken.query.filter_by(token=token).first()
    if not token_entry or token_entry.expires_at < get_ist_now_datetime():
        return APIResponse.respond({"message": "Invalid or expired token"}, 401)

    data = request.get_json()
    try:
        # Handle Vendor
        vendor_id = data.get("vendor_id")
        is_pro = data.get("is_provisional", False)

        if is_pro and not vendor_id:
            # Check if a provisional vendor with the same name already exists
            existing_pro_vendor = ProvisionalVendor.query.filter_by(
                name=data["vendor_name"]
            ).first()
            if existing_pro_vendor:
                vendor_id = existing_pro_vendor.id
                # Update details if provided
                if data.get("shop_name"):
                    existing_pro_vendor.shop_name = data.get("shop_name")
                if data.get("phone_number"):
                    existing_pro_vendor.phone_number = data.get("phone_number")
            else:
                # Create new provisional vendor
                pro_vendor = ProvisionalVendor(
                    name=data["vendor_name"],
                    shop_name=data.get("shop_name"),
                    phone_number=data.get("phone_number"),
                )
                db.session.add(pro_vendor)
                db.session.flush()
                vendor_id = pro_vendor.id

        transaction = PurchaseListTransaction(
            purchase_list_id=token_entry.purchase_list_id,
            vendor_id=vendor_id,
            is_provisional_vendor=is_pro,
            transaction_date=get_ist_now_datetime(),
        )
        db.session.add(transaction)
        db.session.flush()

        for item in data.get("items", []):
            list_item = PurchaseListItem.query.get(item["list_item_id"])
            if list_item:
                trans_item = PurchaseListTransactionItem(
                    transaction_id=transaction.id,
                    purchase_list_item_id=list_item.id,
                    qty=item["qty"],
                    rate=item["rate"],
                    vendor_uom=item.get("vendor_uom"),
                )
                db.session.add(trans_item)
                # Update cumulative purchased quantity
                list_item.purchased_qty += item["qty"]

        db.session.commit()
        return APIResponse.respond({"message": "Transaction recorded"}, 201)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@purchase_list_resources.route(
    "/vendor-uom/list", methods=["GET"], strict_slashes=False
)
def get_vendor_uoms():
    uoms = db.session.query(PurchaseListTransactionItem.vendor_uom).distinct().all()
    # Filter out None and empty strings
    uom_list = [u[0] for u in uoms if u[0]]
    return APIResponse.respond(uom_list, 200)


@purchase_list_resources.route("/vendors", methods=["GET"], strict_slashes=False)
def get_vendors():
    # Regular vendors (role 6)
    reg_vendors = User.get_all_vendors()
    # Provisional vendors
    pro_vendors = ProvisionalVendor.query.all()

    result = []
    for v in reg_vendors:
        result.append(
            {
                "id": v.id,
                "name": v.name,
                "shop_name": "Registered",
                "is_provisional": False,
            }
        )
    for v in pro_vendors:
        result.append(
            {
                "id": v.id,
                "name": v.name,
                "shop_name": v.shop_name,
                "is_provisional": True,
            }
        )

    return APIResponse.respond(result, 200)
