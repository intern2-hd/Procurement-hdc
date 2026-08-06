import logging
import math
import uuid
from datetime import datetime, timedelta, date
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from sqlalchemy.orm import joinedload, selectinload
from core import db
from core.libs.mr_email import setup_mail
from flask_mail import Message
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.response import APIResponse
from core.libs.helpers import (
    get_ist_now,
    get_ist_now_datetime,
    get_ist_now_aware,
    get_view_date,
    get_view_timestamp,
    get_view_date_ordinal,
)
from core.models.purchase_list.purchase_list import (
    PurchaseList,
    PurchaseListItem,
    ProvisionalVendor,
    PurchaseListAccessToken,
    PurchaseListTransaction,
    PurchaseListTransactionItem,
    PurchaseListStatusEnum,
    PurchaseListTransactionStatusEnum,
)
from core.models.procurement.mr_type import MRType
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_department import MRDepartment
from core.models.product.product import Product
from core.models.user.user import User
from core.models.procurement.pr import PR
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.rfq import RFQ
from core.models.procurement.sku_rfq_bifurcation import SkuRFQBifurcation
from core.models.procurement.sku_vendor_rfq_bifurcaiton import SkuVendorRFQBifurcation
from .schemas import (
    purchase_list_schema,
    purchase_lists_schema,
    purchase_list_transaction_schema,
    purchase_list_transactions_schema,
    provisional_vendors_schema,
)

purchase_list_resources = Blueprint("purchase_list_resources", __name__)


@purchase_list_resources.route("/can-create", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def can_create_list(user_id, user_role):
    """
    Lightweight check: returns whether a new purchase list can be created.
    Blocked if any list in PENDING or ACTIVE (APPROVED/SHOPPING) status
    has a deadline that has already passed.
    Only fetches the 4 necessary columns — no joins, no serialization.
    """
    today = get_ist_now_datetime().date()
    blocking_statuses = [
        PurchaseListStatusEnum.PENDING,
        PurchaseListStatusEnum.APPROVED,
        PurchaseListStatusEnum.SHOPPING,
    ]

    # Use db.session.query with load_only so SQLAlchemy fetches only 4 columns
    from sqlalchemy.orm import load_only

    overdue_lists = (
        db.session.query(PurchaseList)
        .options(
            load_only(
                PurchaseList.id,
                PurchaseList.title,
                PurchaseList.deadline,
                PurchaseList.status,
            )
        )
        .filter(
            PurchaseList.status.in_(blocking_statuses),
            PurchaseList.deadline != None,
            PurchaseList.deadline < today,
        )
        .all()
    )

    can_create = len(overdue_lists) == 0
    blocking = [
        {
            "id": lst.id,
            "title": lst.title,
            "deadline": str(lst.deadline),
            "status": (
                lst.status.value if hasattr(lst.status, "value") else str(lst.status)
            ),
        }
        for lst in overdue_lists
    ]

    return APIResponse.respond(
        {"can_create": can_create, "blocking_lists": blocking},
        200,
    )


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
            title=data.get("title"),
            deadline=(
                datetime.strptime(data["deadline"], "%Y-%m-%d").date()
                if data.get("deadline")
                else None
            ),
            remarks=data.get("remarks"),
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


@purchase_list_resources.route("/paginated", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def get_paginated_lists(user_id, user_role):
    tab = request.args.get("tab", "pending")
    try:
        page = int(request.args.get("page", 1))
    except:
        page = 1
    try:
        limit = int(request.args.get("limit", 10))
    except:
        limit = 10

    review_filter = request.args.get("review_filter", "all")

    query = PurchaseList.query

    # Count total for all tabs
    pending_count = query.filter_by(status=PurchaseListStatusEnum.PENDING).count()
    active_count = query.filter(
        PurchaseList.status.in_(
            [PurchaseListStatusEnum.APPROVED, PurchaseListStatusEnum.SHOPPING]
        )
    ).count()
    closed_count = query.filter_by(status=PurchaseListStatusEnum.COMPLETED).count()

    # Filter for active tab
    if tab == "pending":
        query = query.filter_by(status=PurchaseListStatusEnum.PENDING)
        if review_filter == "overdue":
            from core.libs.helpers import get_ist_now_datetime

            now = get_ist_now_datetime().date()
            query = query.filter(PurchaseList.deadline < now)
    elif tab == "active":
        query = query.filter(
            PurchaseList.status.in_(
                [PurchaseListStatusEnum.APPROVED, PurchaseListStatusEnum.SHOPPING]
            )
        )
        if review_filter == "pending_review":
            query = (
                query.join(PurchaseList.transactions)
                .filter(
                    PurchaseListTransaction.status
                    == PurchaseListTransactionStatusEnum.PENDING_REVIEW
                )
                .distinct()
            )
        elif review_filter == "overdue":
            from core.libs.helpers import get_ist_now_datetime

            now = get_ist_now_datetime().date()
            query = query.filter(
                PurchaseList.deadline < now,
                PurchaseList.status != PurchaseListStatusEnum.COMPLETED,
            )
    elif tab == "closed":
        query = query.filter_by(status=PurchaseListStatusEnum.COMPLETED)
    else:
        query = query.filter_by(status=PurchaseListStatusEnum.PENDING)

    total = query.count()

    lists = (
        query.options(
            joinedload(PurchaseList.type),
            joinedload(PurchaseList.reason),
            joinedload(PurchaseList.location),
            joinedload(PurchaseList.department),
            joinedload(PurchaseList.created_by),
            joinedload(PurchaseList.approved_by),
            selectinload(PurchaseList.transactions),
        )
        .order_by(PurchaseList.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    dumped_lists = purchase_lists_schema.dump(lists)

    if tab == "active":
        for i, lst in enumerate(lists):
            dumped_lists[i]["has_pending_reviews"] = any(
                t.status == PurchaseListTransactionStatusEnum.PENDING_REVIEW
                for t in lst.transactions
            )

    return APIResponse.respond(
        {
            "lists": dumped_lists,
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "pages": math.ceil(total / limit) if limit else 0,
            },
            "tabCounts": {
                "pending": pending_count,
                "active": active_count,
                "closed": closed_count,
            },
        },
        200,
    )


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
    "/list/<int:id>/transactions", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def get_list_transactions(user_id, user_role, id):
    transactions = (
        PurchaseListTransaction.query.options(
            selectinload(PurchaseListTransaction.details)
            .joinedload(PurchaseListTransactionItem.purchase_list_item)
            .joinedload(PurchaseListItem.product)
        )
        .filter_by(purchase_list_id=id)
        .all()
    )

    # Preload vendors to prevent N+1 queries in schema
    from core.models.user.user import User

    provisional_vendor_ids = {
        t.vendor_id for t in transactions if t.is_provisional_vendor
    }
    user_vendor_ids = {t.vendor_id for t in transactions if not t.is_provisional_vendor}

    provisional_vendors = (
        {
            v.id: v.name
            for v in ProvisionalVendor.query.filter(
                ProvisionalVendor.id.in_(provisional_vendor_ids)
            ).all()
        }
        if provisional_vendor_ids
        else {}
    )
    user_vendors = (
        {u.id: u.name for u in User.query.filter(User.id.in_(user_vendor_ids)).all()}
        if user_vendor_ids
        else {}
    )

    for t in transactions:
        if t.is_provisional_vendor:
            t._preloaded_vendor_name = provisional_vendors.get(t.vendor_id, "Unknown")
        else:
            t._preloaded_vendor_name = user_vendors.get(t.vendor_id, "Unknown")

    return APIResponse.respond(
        purchase_list_transactions_schema.dump(transactions), 200
    )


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
    from core.libs.helpers import get_ist_now_datetime

    purchase_list.approved_at = get_ist_now_datetime()
    db.session.commit()

    # Send Approval Email
    try:
        mail = setup_mail()
        recipients = [
            "pankaj.kumar@hairdramacompany.com",
            "abhishek.chavda@hairdramacompany.com",
            "bhavin.solanki@hairdramacompany.com",
        ]
        # recipients = ["shiva@hairdramacompany.com"]

        creator_email = (
            purchase_list.created_by.email if purchase_list.created_by else None
        )
        approver_email = (
            purchase_list.approved_by.email if purchase_list.approved_by else None
        )

        cc_list = []
        if creator_email:
            cc_list.append(creator_email)
        if approver_email and approver_email not in cc_list:
            cc_list.append(approver_email)

        mail_body = f"""
        <h2>Purchase List Approved</h2>
        <p><b>List ID:</b> {purchase_list.id}</p>
        <p><b>Title:</b> {purchase_list.title or 'N/A'}</p>
        <p><b>Department:</b> {purchase_list.department.name}</p>
        <p><b>Created By:</b> {creator_email or 'Unknown'} </p>
        <p><b>Approved By:</b> {approver_email or 'Unknown'}</p>
        <br>
        <p>Please log in to the portal to view details and proceed with shopping/transactions.</p>
        """

        msg = Message(
            subject=f"Purchase List #{purchase_list.id} Approved",
            recipients=recipients,
            cc=cc_list,
            html=mail_body,
        )
        mail.send(msg)
        logging.info(f"Approval email sent for Purchase List #{purchase_list.id}")
    except Exception as e:
        logging.error(f"Failed to send email for PL #{purchase_list.id}: {str(e)}")

    return APIResponse.respond(purchase_list_schema.dump(purchase_list), 200)


@purchase_list_resources.route(
    "/complete/<int:id>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7, 10])
def complete_list(user_id, user_role, id):
    purchase_list = PurchaseList.query.get(id)
    if not purchase_list:
        return APIResponse.respond({"message": "List not found"}, 404)

    # Check if all transactions are processed (PR_RAISED or INWARDED)
    for txn in purchase_list.transactions:
        if txn.status not in [
            PurchaseListTransactionStatusEnum.PR_RAISED,
            PurchaseListTransactionStatusEnum.INWARDED,
        ]:
            return APIResponse.respond(
                {
                    "message": f"Cannot close list. Transaction #{txn.id} ({txn.status.value}) is not yet processed (PR Raised or Gate Inwarded)."
                },
                400,
            )

    purchase_list.status = PurchaseListStatusEnum.COMPLETED

    # 🆕 Expire all active tokens for this list
    now = get_ist_now_datetime()
    PurchaseListAccessToken.query.filter(
        PurchaseListAccessToken.purchase_list_id == id,
        PurchaseListAccessToken.expires_at > now,
    ).update({"expires_at": now})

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
        purchase_list.title = data.get("title")
        purchase_list.deadline = (
            datetime.strptime(data["deadline"], "%Y-%m-%d").date()
            if data.get("deadline")
            else None
        )
        purchase_list.remarks = data.get("remarks")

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
    "/<int:id>/deadline", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def extend_deadline(user_id, user_role, id):
    data = request.get_json()
    try:
        purchase_list = PurchaseList.query.get(id)
        if not purchase_list:
            return APIResponse.respond({"message": "List not found"}, 404)

        if not data.get("deadline"):
            return APIResponse.respond({"message": "Deadline is required"}, 400)

        new_deadline = datetime.strptime(data["deadline"], "%Y-%m-%d").date()

        from core.libs.helpers import get_ist_now_datetime

        now_datetime = get_ist_now_datetime()
        if new_deadline < now_datetime.date():
            return APIResponse.respond({"message": "Cannot select a past date"}, 400)

        purchase_list.deadline = new_deadline
        purchase_list.updated_at = now_datetime
        db.session.commit()
        return APIResponse.respond(purchase_list_schema.dump(purchase_list), 200)
    except Exception as e:
        db.session.rollback()
        logging.error(f"Error extending deadline: {e}")
        return APIResponse.respond({"message": str(e)}, 500)


@purchase_list_resources.route(
    "/generate-token/<int:id>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def generate_token(user_id, user_role, id):
    purchase_list = PurchaseList.query.get(id)
    if not purchase_list or purchase_list.status in [
        PurchaseListStatusEnum.PENDING,
        PurchaseListStatusEnum.COMPLETED,
    ]:
        return APIResponse.respond(
            {"message": "List not found, not approved, or already completed"}, 400
        )

    token_entry = PurchaseListAccessToken.query.filter_by(purchase_list_id=id).first()

    now = get_ist_now_datetime()

    if purchase_list.deadline:
        deadline_end_of_day = datetime.combine(
            purchase_list.deadline, datetime.max.time()
        )
    else:
        deadline_end_of_day = now + timedelta(days=3)

    if token_entry:
        if deadline_end_of_day > now:
            # Deadline is in the future, set expiry to deadline
            token_entry.expires_at = deadline_end_of_day
        else:
            # Deadline passed, only extend if currently expired
            if token_entry.expires_at < now:
                token_entry.expires_at = now + timedelta(days=3)
            # If not passed, we keep current expires_at
    else:
        mask_token = str(uuid.uuid4())
        token_entry = PurchaseListAccessToken(
            purchase_list_id=id,
            token=mask_token,
            expires_at=(
                deadline_end_of_day
                if deadline_end_of_day > now
                else (now + timedelta(days=3))
            ),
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
    if not purchase_list or purchase_list.status == PurchaseListStatusEnum.COMPLETED:
        return APIResponse.respond(
            {"message": "This purchase list has been completed and is now locked."}, 403
        )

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
        # Check if list is completed
        purchase_list = PurchaseList.query.get(token_entry.purchase_list_id)
        if (
            not purchase_list
            or purchase_list.status == PurchaseListStatusEnum.COMPLETED
        ):
            return APIResponse.respond(
                {
                    "message": "This purchase list is completed. No more transactions allowed."
                },
                403,
            )

        # Handle Vendor
        vendor_id = data.get("vendor_id")
        is_pro = data.get("is_provisional", False)

        if is_pro:
            if vendor_id:
                # Update existing provisional vendor by ID
                existing_pro_vendor = ProvisionalVendor.query.get(vendor_id)
                if existing_pro_vendor:
                    if data.get("shop_name"):
                        existing_pro_vendor.shop_name = data.get("shop_name")
                    if data.get("phone_number"):
                        existing_pro_vendor.phone_number = data.get("phone_number")
            else:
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
                conv_factor = float(item.get("conversion_factor", 1.0))
                base_qty = float(item["qty"]) * conv_factor
                # Total amount (item["rate"]) divided by base quantity to get true per-unit base rate
                base_rate = float(item["rate"]) / base_qty if base_qty else 0

                trans_item = PurchaseListTransactionItem(
                    transaction_id=transaction.id,
                    purchase_list_item_id=list_item.id,
                    qty=item["qty"],
                    rate=item["rate"],
                    vendor_uom=item.get("vendor_uom"),
                    conversion_factor=conv_factor,
                    base_qty=base_qty,
                    base_rate=base_rate,
                )
                db.session.add(trans_item)
                # Update cumulative purchased quantity using base_qty
                list_item.purchased_qty += base_qty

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
                "phone_number": "",
                "is_provisional": False,
            }
        )
    for v in pro_vendors:
        result.append(
            {
                "id": v.id,
                "name": v.name,
                "shop_name": v.shop_name,
                "phone_number": v.phone_number,
                "is_provisional": True,
            }
        )

    return APIResponse.respond(result, 200)


@purchase_list_resources.route(
    "/transaction/<int:transaction_id>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def edit_transaction(user_id, user_role, transaction_id):
    data = request.get_json()
    transaction = PurchaseListTransaction.query.get(transaction_id)
    if not transaction:
        return APIResponse.respond({"message": "Transaction not found"}, 404)

    try:
        # Handle creating a new provisional vendor if selected
        if (
            data.get("is_provisional_vendor")
            and data.get("vendor_name")
            and not data.get("vendor_id")
        ):
            existing_pro_vendor = ProvisionalVendor.query.filter_by(
                name=data["vendor_name"]
            ).first()
            if existing_pro_vendor:
                transaction.vendor_id = existing_pro_vendor.id
            else:
                pro_vendor = ProvisionalVendor(name=data["vendor_name"])
                db.session.add(pro_vendor)
                db.session.flush()
                transaction.vendor_id = pro_vendor.id
        elif "vendor_id" in data:
            transaction.vendor_id = data["vendor_id"]

        if "is_provisional_vendor" in data:
            transaction.is_provisional_vendor = data["is_provisional_vendor"]
        if "status" in data:
            transaction.status = data["status"]

        # Edit quantities/rates if provided
        if "items" in data:
            for item in data["items"]:
                txn_item = PurchaseListTransactionItem.query.filter_by(
                    transaction_id=transaction_id,
                    purchase_list_item_id=item["list_item_id"],
                ).first()
                if txn_item:
                    old_base_qty = (
                        txn_item.base_qty
                        if txn_item.base_qty is not None
                        else txn_item.qty
                    )

                    conv_factor = float(
                        item.get("conversion_factor", txn_item.conversion_factor or 1.0)
                    )
                    new_qty = float(item["qty"])
                    new_rate = float(item["rate"])

                    new_base_qty = new_qty * conv_factor
                    # Since new_rate is the total amount paid, we divide by base qty for per-unit rate
                    new_base_rate = new_rate / new_base_qty if new_base_qty else 0

                    # Determine diff to update main purchased_qty
                    diff = new_base_qty - old_base_qty

                    txn_item.qty = new_qty
                    txn_item.rate = new_rate
                    if "vendor_uom" in item:
                        txn_item.vendor_uom = item["vendor_uom"]

                    txn_item.conversion_factor = conv_factor
                    txn_item.base_qty = new_base_qty
                    txn_item.base_rate = new_base_rate

                    if diff != 0:
                        txn_item.purchase_list_item.purchased_qty += diff

        db.session.commit()
        return APIResponse.respond({"message": "Transaction updated"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@purchase_list_resources.route(
    "/transaction/raise-prs", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def raise_prs_for_transactions(user_id, user_role):
    data = request.get_json()
    transaction_ids = data.get("transaction_ids", [])
    if not transaction_ids:
        return APIResponse.respond({"message": "No transactions selected"}, 400)

    try:
        transactions = PurchaseListTransaction.query.filter(
            PurchaseListTransaction.id.in_(transaction_ids)
        ).all()

        if len(transactions) != len(transaction_ids):
            return APIResponse.respond({"message": "Some transactions not found"}, 404)

        vendor_groups = {}
        for txn in transactions:
            if txn.is_provisional_vendor:
                return APIResponse.respond(
                    {
                        "message": f"Transaction #{txn.id} is from a provisional vendor. Please edit and map it to a registered vendor first."
                    },
                    400,
                )
            if txn.status == PurchaseListTransactionStatusEnum.PR_RAISED:
                return APIResponse.respond(
                    {
                        "message": f"Transaction #{txn.id} is already processed (PR Raised)."
                    },
                    400,
                )
            if txn.status != PurchaseListTransactionStatusEnum.REVIEWED:
                return APIResponse.respond(
                    {
                        "message": f"Transaction #{txn.id} must be marked as REVIEWED before raising a PR. Please review it first."
                    },
                    400,
                )
            vendor_groups.setdefault(txn.vendor_id, []).append(txn)

        # Generate PR and RFQ for each Vendor Group
        for vendor_id, txns in vendor_groups.items():
            base_pl = txns[0].purchase_list
            vendor_name = (
                User.get_by_id(vendor_id).name
                if User.get_by_id(vendor_id)
                else f"Vendor #{vendor_id}"
            )

            # 1. Create PR (Auto-Review and Auto-Approve)
            now = get_ist_now_datetime()
            new_pr = PR(
                owner=user_id,
                is_new=True,
                remarks=f"Auto-generated from PL #{base_pl.id} (Market Purchase)",
                location=base_pl.location.name if base_pl.location else "Ahmedabad",
                type=base_pl.type_id,
                department=base_pl.department_id,
                reason=base_pl.reason_id,
                pr_reviewed_date=now,
                pr_reviewed_by=user_id,
                pr_approved_date=now,
                pr_approved_by=user_id,
                created_by=user_id,
                updated_by=user_id,
            )
            db.session.add(new_pr)
            db.session.flush()

            # 2. Create RFQ
            new_rfq = RFQ(
                due_date=now.date(),
                vendor_code=str(vendor_id),
                owner=user_id,
                created_by=user_id,
                created_at=now,
                updated_by=user_id,
                updated_at=now,
            )
            db.session.add(new_rfq)
            db.session.flush()

            # Dictionary to aggregate SKUs. Key: (product_id, base_rate)
            sku_aggregation = {}

            for txn in txns:
                txn.status = PurchaseListTransactionStatusEnum.PR_RAISED
                txn.pr_id = new_pr.id

                for item in txn.details:
                    product = item.purchase_list_item.product
                    product_id = product.id
                    uom = product.unit_of_measure or "units"

                    b_qty = item.base_qty if item.base_qty is not None else item.qty
                    # Use the stored per-unit base_rate from our previous turn's calculation
                    b_rate = round(
                        float(item.base_rate if item.base_rate is not None else 0), 4
                    )

                    # Group by SKU AND the specific price paid (Base Rate)
                    key = (product_id, b_rate)
                    if key not in sku_aggregation:
                        sku_aggregation[key] = {
                            "qty": 0.0,
                            "uom": uom,
                            "product_name": product.name,
                            "total_paid": 0.0,
                        }

                    sku_aggregation[key]["qty"] += b_qty
                    # Directly sum the market amount paid for this transaction item
                    sku_aggregation[key]["total_paid"] += float(item.rate)

            # Create aggregated Bifurcation rows
            for (product_id, b_rate), agg_data in sku_aggregation.items():
                total_amt = round(agg_data["total_paid"], 2)
                agg_qty = round(agg_data["qty"], 2)

                # Remarks format: Vendor, Qty, Per Unit Price (base), Total Paid
                pr_remarks = f"{vendor_name}, Qty: {agg_qty} {agg_data['uom']}, Per Unit Price: {b_rate}, Total Paid: {total_amt}"

                # SkuPRBifurcation
                sku_pr_row = SkuPRBifurcation(
                    prid=new_pr.id,
                    skuid=product_id,
                    qty=agg_qty,
                    delivery_date=now.date(),
                    remarks=pr_remarks,
                    rfqid=new_rfq.id,
                )
                db.session.add(sku_pr_row)

                # SkuRFQBifurcation (Suggested)
                sku_rfq_row = SkuRFQBifurcation(
                    rfqid=new_rfq.id,
                    skuid=product_id,
                    rate_suggested=b_rate,
                    qty_suggested=agg_qty,
                    delivery_date_suggested=now.date(),
                    payment_terms_suggested="Cash (Market Purchase)",
                )
                db.session.add(sku_rfq_row)

                # # SkuVendorRFQBifurcation (Actual Mapping)
                # sku_vendor_row = SkuVendorRFQBifurcation(
                #     rfqid=new_rfq.id,
                #     skuid=product_id,
                #     vendor_id=vendor_id,
                #     rate=b_rate,
                #     qty=agg_qty,
                #     delivery_date=now.date(),
                #     payment_terms="Cash (Market Purchase)",
                #     created_by=user_id,
                #     created_at=now,
                #     updated_by=user_id,
                #     updated_at=now
                # )
                # db.session.add(sku_vendor_row)

        db.session.commit()
        return APIResponse.respond({"message": "PRs generated successfully"}, 201)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@purchase_list_resources.route("/reviewed-items", methods=["GET"])
@check_jwt
def get_reviewed_items(user_id, user_role):
    """Fetch all REVIEWED transaction items for a specific list and vendor."""
    plist_id = request.args.get("purchase_list_id")
    vendor_id = request.args.get("vendor_id")
    is_provisional = request.args.get("is_provisional", "true") == "true"

    if not plist_id or not vendor_id:
        return APIResponse.respond({"message": "IDs are required"}, 400)

    # Find the transactions that have been REVIEWED but not yet PR'd
    from core.models.purchase_list.purchase_list import PurchaseListTransaction

    txns = PurchaseListTransaction.query.filter_by(
        purchase_list_id=plist_id,
        vendor_id=vendor_id,
        is_provisional_vendor=is_provisional,
        status=PurchaseListTransactionStatusEnum.REVIEWED,
    ).all()

    result_items = []
    for t in txns:
        for item in t.details:
            result_items.append(
                {
                    "txn_id": t.id,
                    "sku": item.purchase_list_item.product.sku,
                    "product_name": item.purchase_list_item.product.name,
                    "image_url": safe_image_url(
                        item.purchase_list_item.product.image_url
                    ),
                    "qty": item.base_qty,  # Converted internal Qty
                    "uom": item.purchase_list_item.product.unit_of_measure or "PCS",
                    "total_amount": item.rate,  # Total paid for this SKU
                    "base_rate": item.base_rate,
                }
            )

    return APIResponse.respond(result_items, 200)


@purchase_list_resources.route(
    "/list/<int:id>/lifecycle", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def get_lifecycle(user_id, user_role, id):
    """
    Returns full end-to-end lifecycle tracking per SKU for a purchase list.

    Two paths based on vendor type:
      - Registered vendor:   Shopping → Review → PR → RFQ → MR (PO) → Advance → PO Released
                             → Gate Entry → QC → GRN → Purchase Booking
      - Provisional vendor:  Shopping → Review → Direct Inward (Gate Entry)
                             → QC → GRN → Purchase Booking
    """
    from core.models.procurement.gate_entry_point import GateEntry
    from core.models.procurement.QC_Batch import QCBatch, QCBatchItem
    from core.models.procurement.po_invoice import PoInvoice
    from core.models.procurement.mr import MR
    from core.models.procurement.rfq import RFQ
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.payment import Payment
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.libs.helpers import get_view_timestamp, get_view_date

    try:
        purchase_list = PurchaseList.query.get(id)
        if not purchase_list:
            return APIResponse.respond({"message": "List not found"}, 404)

        # --- Load all transactions for this list (with their items) ---
        transactions = (
            PurchaseListTransaction.query.filter_by(purchase_list_id=id)
            .options(
                selectinload(PurchaseListTransaction.details)
                .joinedload(PurchaseListTransactionItem.purchase_list_item)
                .joinedload(PurchaseListItem.product)
            )
            .all()
        )

        # --- Resolve vendor names ---
        registered_vendor_ids = [
            t.vendor_id for t in transactions if not t.is_provisional_vendor
        ]
        provisional_vendor_ids = [
            t.vendor_id for t in transactions if t.is_provisional_vendor
        ]

        reg_vendor_map = {}
        if registered_vendor_ids:
            for u in User.query.filter(User.id.in_(registered_vendor_ids)).all():
                reg_vendor_map[u.id] = u.name or u.email

        prov_vendor_map = {}
        if provisional_vendor_ids:
            for pv in ProvisionalVendor.query.filter(
                ProvisionalVendor.id.in_(provisional_vendor_ids)
            ).all():
                prov_vendor_map[pv.id] = pv.name

        # --- Group transactions by purchase_list_item_id ---
        # item_id → list of tracks
        item_tracks: dict = {}
        for txn in transactions:
            for detail in txn.details:
                item_id = detail.purchase_list_item_id
                if item_id not in item_tracks:
                    item_tracks[item_id] = []
                item_tracks[item_id].append((txn, detail))

        # --- Collect all PR ids to fetch downstream data ---
        all_pr_ids = list({t.pr_id for t in transactions if t.pr_id is not None})

        # Build maps: pr_id → SkuPRBifurcation rows (keyed by skuid)
        pr_bif_map: dict = {}  # pr_id → {skuid: SkuPRBifurcation}
        if all_pr_ids:
            bifs = SkuPRBifurcation.query.filter(
                SkuPRBifurcation.prid.in_(all_pr_ids)
            ).all()
            for bif in bifs:
                pr_bif_map.setdefault(bif.prid, {})[bif.skuid] = bif

        # Build map: pr_id → PR
        pr_map: dict = {}
        if all_pr_ids:
            for pr in PR.query.filter(PR.id.in_(all_pr_ids)).all():
                pr_map[pr.id] = pr

        # Collect all MR ids
        all_mr_ids = []
        for bif_by_sku in pr_bif_map.values():
            for bif in bif_by_sku.values():
                if bif.mrid:
                    all_mr_ids.append(bif.mrid)
        all_mr_ids = list(set(all_mr_ids))

        mr_map: dict = {}
        if all_mr_ids:
            for mr in MR.query.filter(MR.id.in_(all_mr_ids)).all():
                mr_map[mr.id] = mr

        # Collect all RFQ ids
        all_rfq_ids = []
        for bif_by_sku in pr_bif_map.values():
            for bif in bif_by_sku.values():
                if bif.rfqid:
                    all_rfq_ids.append(bif.rfqid)
        all_rfq_ids = list(set(all_rfq_ids))

        rfq_map: dict = {}
        if all_rfq_ids:
            for rfq in RFQ.query.filter(RFQ.id.in_(all_rfq_ids)).all():
                rfq_map[rfq.id] = rfq

        # Collect all PO numbers (registered vendor path)
        all_po_numbers = list({mr.po_number for mr in mr_map.values() if mr.po_number})

        # Gate entries by PO number (registered vendors)
        ge_by_po: dict = {}
        if all_po_numbers:
            for ge in GateEntry.query.filter(
                GateEntry.po_number.in_(all_po_numbers)
            ).all():
                ge_by_po.setdefault(ge.po_number, []).append(ge)

        # Gate entries by purchase_list_id + provisional_vendor_id (provisional vendors)
        ge_by_prov: dict = {}
        if provisional_vendor_ids:
            for ge in GateEntry.query.filter(
                GateEntry.purchase_list_id == id,
                GateEntry.is_provisional_vendor == True,
            ).all():
                key = ge.provisional_vendor_id
                ge_by_prov.setdefault(key, []).append(ge)

        # Collect all gate entry ids for downstream QC + invoices
        all_ge_ids = []
        for ges in ge_by_po.values():
            all_ge_ids.extend([ge.id for ge in ges])
        for ges in ge_by_prov.values():
            all_ge_ids.extend([ge.id for ge in ges])
        all_ge_ids = list(set(all_ge_ids))

        # QC Batches by gate_entry_id
        qc_by_ge: dict = {}
        if all_ge_ids:
            batches = (
                QCBatch.query.filter(QCBatch.gate_entry_id.in_(all_ge_ids))
                .options(selectinload(QCBatch.items))
                .all()
            )
            for batch in batches:
                qc_by_ge.setdefault(batch.gate_entry_id, []).append(batch)

        # PoInvoices by gate_entry_id
        inv_by_ge: dict = {}
        if all_ge_ids:
            for inv in PoInvoice.query.filter(
                PoInvoice.gate_entry_id.in_(all_ge_ids)
            ).all():
                # One invoice per GE (take latest)
                existing = inv_by_ge.get(inv.gate_entry_id)
                if not existing or inv.id > existing.id:
                    inv_by_ge[inv.gate_entry_id] = inv

        # Advance payments by PO number
        adv_by_po: dict = {}
        if all_po_numbers:
            for adv in Payment.query.filter(
                Payment.po_number.in_(all_po_numbers),
                Payment.payment_type == "Advance",
            ).all():
                adv_by_po.setdefault(adv.po_number, []).append(adv)

        # Open PO details (order_number + item_name)
        opo_details_map: dict = {}
        if all_po_numbers:
            opos = OpenPurchaseOrder.query.filter(
                OpenPurchaseOrder.order_number.in_(all_po_numbers)
            ).all()
            for opo in opos:
                key = (opo.order_number, opo.item_name)
                opo_details_map[key] = {
                    "actionable_date": (
                        get_view_date_ordinal(opo.actionable_date)
                        if opo.actionable_date
                        else None
                    ),
                    "ordered_qty": opo.ordered_quantity,
                    "is_open": opo.is_open,
                    "raw_actionable_date": opo.actionable_date,
                }

        # ---- Helper: build gate-entry branches ----
        def build_ge_branches(gate_entries, target_sku=None):
            branches = []
            for ge in gate_entries:
                received_qty = None

                # 🆕 SKU-level filtering via identified_items
                if ge.identified_items:
                    found_item = None
                    sku_upper = target_sku.strip().upper() if target_sku else None
                    for item in ge.identified_items:
                        if (item.get("sku") or "").strip().upper() == sku_upper:
                            found_item = item
                            break

                    if not found_item:
                        # This GE doesn't contain this SKU
                        continue

                    received_qty = found_item.get("qty") or found_item.get(
                        "received_qty"
                    )

                inv = inv_by_ge.get(ge.id)
                batches = qc_by_ge.get(ge.id, [])
                qc_summary = []
                for b in batches:
                    total_received = sum(i.received_qty for i in b.items)
                    total_passed = sum(i.passed_qty for i in b.items)
                    total_failed = sum(i.failed_qty for i in b.items)
                    qc_summary.append(
                        {
                            "batch_no": b.batch_no,
                            "status": b.status,
                            "received_qty": total_received,
                            "passed_qty": total_passed,
                            "failed_qty": total_failed,
                        }
                    )
                branches.append(
                    {
                        "ge_no": ge.gate_entry_no,
                        "ge_id": ge.id,
                        "ge_date": (
                            get_view_timestamp(ge.in_time) if ge.in_time else None
                        ),
                        "received_qty": received_qty,
                        "qc_required": ge.is_qc_required,
                        "qc_completed": ge.qc_completed,
                        "qc_batches": qc_summary,
                        "grn": inv.grn_number if inv else None,
                        "grn_date": (
                            get_view_date(inv.grn_date)
                            if (inv and inv.grn_date)
                            else None
                        ),
                        "pb": inv.purchase_booking_number if inv else None,
                        "pb_date": (
                            get_view_date(inv.purchase_booking_date)
                            if (inv and inv.purchase_booking_date)
                            else None
                        ),
                        "sla_status": (
                            "SLA Breached (GRN Not Done)"
                            if not (inv and inv.grn_number)
                            and ge.in_time
                            and (date.today() > (ge.in_time.date() + timedelta(days=2)))
                            else (
                                "SLA Breached (QC Pending)"
                                if ge.is_qc_required
                                and not ge.qc_completed
                                and ge.in_time
                                and (
                                    date.today()
                                    > (ge.in_time.date() + timedelta(days=2))
                                )
                                else (
                                    "SLA Breached (Booking Pending)"
                                    if (inv and inv.grn_number)
                                    and not inv.purchase_booking_number
                                    and inv.grn_date
                                    and (
                                        date.today()
                                        > (inv.grn_date + timedelta(days=2))
                                    )
                                    else None
                                )
                            )
                        ),
                    }
                )
            return branches

        today = date.today()
        # ---- Build response per requested item ----
        result_items = []
        for pl_item in purchase_list.items:
            product = pl_item.product
            tracks_for_item = item_tracks.get(pl_item.id, [])

            tracks = []
            for txn, detail in tracks_for_item:
                is_prov = txn.is_provisional_vendor

                vendor_name = (
                    prov_vendor_map.get(txn.vendor_id, f"Provisional #{txn.vendor_id}")
                    if is_prov
                    else reg_vendor_map.get(txn.vendor_id, f"Vendor #{txn.vendor_id}")
                )

                track = {
                    "transaction_id": txn.id,
                    "vendor_name": vendor_name,
                    "is_provisional": is_prov,
                    "transaction_date": (
                        get_view_timestamp(txn.transaction_date)
                        if txn.transaction_date
                        else None
                    ),
                    "transaction_status": txn.status.value if txn.status else None,
                    "quoted_qty": detail.qty,
                    "vendor_uom": detail.vendor_uom,
                    "rate": float(detail.rate) if detail.rate else None,
                    "base_qty": float(detail.base_qty) if detail.base_qty else None,
                    "base_rate": float(detail.base_rate) if detail.base_rate else None,
                }

                if is_prov:
                    # --- PROVISIONAL PATH: Direct Gate Entry ---
                    gate_entries = ge_by_prov.get(txn.vendor_id, [])
                    branches = build_ge_branches(gate_entries, target_sku=product.sku)
                    track["gate_entries"] = branches
                else:
                    # --- REGISTERED PATH: Full PR → MR → PO → GE ---
                    pr = pr_map.get(txn.pr_id) if txn.pr_id else None
                    bif = None
                    rfq = None
                    mr = None

                    if pr:
                        bif_by_sku = pr_bif_map.get(pr.id, {})
                        bif = bif_by_sku.get(product.id)
                        if bif:
                            rfq = rfq_map.get(bif.rfqid) if bif.rfqid else None
                            mr = mr_map.get(bif.mrid) if bif.mrid else None

                    # PR stage
                    track["pr"] = (
                        {
                            "id": pr.id if pr else None,
                            "created_at": (get_view_date(pr.date) if pr else None),
                            "reviewed_at": (
                                get_view_timestamp(pr.pr_reviewed_date)
                                if (pr and pr.pr_reviewed_date)
                                else None
                            ),
                            "approved_at": (
                                get_view_timestamp(pr.pr_approved_date)
                                if (pr and pr.pr_approved_date)
                                else None
                            ),
                        }
                        if pr
                        else None
                    )

                    # RFQ stage
                    track["rfq"] = (
                        {
                            "id": rfq.id if rfq else None,
                            "date": (
                                get_view_timestamp(rfq.created_at)
                                if (rfq and rfq.created_at)
                                else None
                            ),
                        }
                        if rfq
                        else None
                    )

                    # MR / PO stage
                    if mr:
                        po_number = mr.po_number
                        advances = adv_by_po.get(po_number, []) if po_number else []
                        adv = advances[0] if advances else None
                        gate_entries = ge_by_po.get(po_number, []) if po_number else []

                        opo_info = opo_details_map.get((po_number, product.sku))

                        # Calculate total received for this SKU across all GEs of this PO
                        total_received_sku = 0.0
                        ge_branches = build_ge_branches(
                            gate_entries, target_sku=product.sku
                        )
                        for br in ge_branches:
                            if br.get("received_qty"):
                                try:
                                    total_received_sku += float(br["received_qty"])
                                except:
                                    pass

                        ordered_qty = (
                            float(opo_info["ordered_qty"]) if opo_info else 0.0
                        )
                        is_fully_received = (
                            (total_received_sku >= ordered_qty)
                            if ordered_qty > 0
                            else bool(gate_entries)
                        )

                        # Check if delivery is overdue
                        is_delivery_overdue = False
                        if (
                            opo_info
                            and opo_info["raw_actionable_date"]
                            and not is_fully_received
                        ):
                            if opo_info["raw_actionable_date"] < date.today():
                                is_delivery_overdue = True

                        # --- SLA Status Logic for Registered ---
                        sla_status = None
                        if not pr:
                            # Pending PR
                            sla_base = (
                                txn.transaction_date.date()
                                if is_raw_materials and txn.transaction_date
                                else pl_approval_date
                            )
                            if sla_base:
                                sla_date = sla_base + timedelta(days=1)
                                if today > sla_date:
                                    sla_status = f"SLA Breached (PR Not Raised)"
                        elif not (mr and mr.po_drive_id):
                            # Pending PO Release
                            pr_date = (
                                pr.date if isinstance(pr.date, date) else pr.date.date()
                            )
                            sla_date = pr_date + timedelta(days=2)
                            if today > sla_date:
                                sla_status = f"SLA Breached (PO Not Released)"
                        elif mr and mr.po_drive_id:
                            # PO Released, check Gate Entry
                            ge_for_sku = [b for b in ge_branches]
                            if not ge_for_sku:
                                if mr.po_due_date:
                                    due = (
                                        mr.po_due_date
                                        if isinstance(mr.po_due_date, date)
                                        else mr.po_due_date.date()
                                    )
                                    if today > due:
                                        sla_status = f"SLA Breached (No Gate Entry)"
                            else:
                                # GEs exist, check for GRN breach or QC breach on any GE
                                for b in ge_for_sku:
                                    # Check GRN breach
                                    if not b.get("grn"):
                                        ge_id = b.get("ge_id")
                                        ge = next(
                                            (g for g in gate_entries if g.id == ge_id),
                                            None,
                                        )
                                        ge_date = (
                                            ge.in_time.date()
                                            if ge and ge.in_time
                                            else None
                                        )
                                        if ge_date:
                                            sla_date = ge_date + timedelta(days=2)
                                            if today > sla_date:
                                                sla_status = (
                                                    f"SLA Breached (GRN Not Done)"
                                                )
                                                break

                                    # Check QC breach (only if required)
                                    if b.get("qc_required") and not b.get(
                                        "qc_completed"
                                    ):
                                        ge_id = b.get("ge_id")
                                        ge = next(
                                            (g for g in gate_entries if g.id == ge_id),
                                            None,
                                        )
                                        ge_date = (
                                            ge.in_time.date()
                                            if ge and ge.in_time
                                            else None
                                        )
                                        if ge_date:
                                            sla_date = ge_date + timedelta(days=2)
                                            if today > sla_date:
                                                sla_status = (
                                                    f"SLA Breached (QC Pending)"
                                                )
                                                break

                                    # Check PB breach
                                    if b.get("grn") and not b.get("pb"):
                                        ge_id = b.get("ge_id")
                                        inv = inv_by_ge.get(ge_id)
                                        if inv and inv.grn_date:
                                            sla_date = inv.grn_date + timedelta(days=2)
                                            if today > sla_date:
                                                sla_status = (
                                                    f"SLA Breached (Booking Pending)"
                                                )
                                                break

                        track["sla_status"] = sla_status
                        track["mr"] = {
                            "id": mr.id,
                            "date": get_view_date(mr.date) if mr.date else None,
                            "po_number": po_number,
                            "po_released": bool(mr.po_drive_id),
                            "po_date": (
                                get_view_timestamp(mr.po_created_date)
                                if mr.po_created_date
                                else None
                            ),
                            "is_open": (opo_info["is_open"] if opo_info else True),
                            "expected_delivery": (
                                {
                                    "date": opo_info["actionable_date"],
                                    "ordered_qty": ordered_qty,
                                    "is_overdue": is_delivery_overdue,
                                }
                                if opo_info
                                else None
                            ),
                            "fulfillment": {
                                "total_received": total_received_sku,
                                "ordered_qty": ordered_qty,
                                "is_fully_received": is_fully_received,
                            },
                        }
                        track["advance"] = (
                            {
                                "status": adv.status if adv else None,
                                "amount": float(adv.amount) if adv else None,
                                "date": get_view_date(adv.date) if adv else None,
                            }
                            if adv
                            else None
                        )
                        track["gate_entries"] = ge_branches
                    else:
                        track["mr"] = None
                        track["advance"] = None
                        track["sla_status"] = None

                    # Calculate total GRN qty for this track
                    track_grn_qty = 0.0
                    for b in track.get("gate_entries", []):
                        if b.get("grn") and b.get("received_qty"):
                            try:
                                track_grn_qty += float(b["received_qty"])
                            except:
                                pass
                    track["grn_qty"] = track_grn_qty

                tracks.append(track)

            total_sku_grn_qty = sum(t.get("grn_qty", 0) for t in tracks)

            result_items.append(
                {
                    "item_id": pl_item.id,
                    "sku": product.sku,
                    "product_name": product.name,
                    "image_url": safe_image_url(product.image_url),
                    "requested_qty": pl_item.requested_qty,
                    "purchased_qty": pl_item.purchased_qty,
                    "uom": product.unit_of_measure or "PCS",
                    "total_grn_qty": total_sku_grn_qty,
                    "tracks": tracks,
                }
            )

        return APIResponse.respond({"purchase_list_id": id, "items": result_items}, 200)

    except Exception as e:
        logging.error(f"Error fetching lifecycle for PL #{id}: {e}")
        return APIResponse.respond({"message": str(e)}, 500)


# ─── SLA Tracking ─────────────────────────────────────────────────────────────
@purchase_list_resources.route(
    "/list/<int:id>/sla", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def get_sla(user_id, user_role, id):
    """
    Returns SLA breach data per SKU for a purchase list.

    Rules:
      - Not Purchased Yet: only raw_materials type, SLA = deadline
      - PR Not Raised    : transaction reviewed but no PR, SLA = txn_date + 1d
      - PO Not Released  : PR raised but no PO (po_drive_id null), SLA = pr.date + 2d
      - No Gate Entry    : PO released but no GE, SLA = mr.po_due_date
      - GRN Not Done     : GE exists but grn_number null, SLA = ge.in_time + 2d

    Only returns stages that are BOTH pending AND SLA-breached (overdue).
    """
    from datetime import date, timedelta
    from core.models.procurement.gate_entry_point import GateEntry
    from core.models.procurement.po_invoice import PoInvoice
    from core.models.procurement.mr import MR
    from core.models.procurement.rfq import RFQ
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.libs.helpers import get_view_date, get_view_timestamp

    try:
        today = date.today()

        purchase_list = PurchaseList.query.options(
            db.joinedload(PurchaseList.type)
        ).get(id)
        if not purchase_list:
            return APIResponse.respond({"message": "List not found"}, 404)

        list_type_name = (
            (purchase_list.type.name or "").lower() if purchase_list.type else ""
        )
        is_raw_materials = "raw" in list_type_name
        deadline = purchase_list.deadline  # date or None

        # SLA base date for PR Not Raised on non-raw-materials:
        # prefer approved_at, fall back to created_at
        if getattr(purchase_list, "approved_at", None):
            pl_approval_date = purchase_list.approved_at.date()
        elif purchase_list.created_at:
            pl_approval_date = purchase_list.created_at.date()
        else:
            pl_approval_date = None

        # ── Load transactions ──────────────────────────────────────────────────
        transactions = (
            PurchaseListTransaction.query.filter_by(purchase_list_id=id)
            .options(
                selectinload(PurchaseListTransaction.details)
                .joinedload(PurchaseListTransactionItem.purchase_list_item)
                .joinedload(PurchaseListItem.product)
            )
            .all()
        )

        # ── Vendor name maps ───────────────────────────────────────────────────
        reg_ids = [t.vendor_id for t in transactions if not t.is_provisional_vendor]
        prov_ids = [t.vendor_id for t in transactions if t.is_provisional_vendor]
        reg_vendor_map = (
            {
                u.id: (u.name or u.email)
                for u in User.query.filter(User.id.in_(reg_ids)).all()
            }
            if reg_ids
            else {}
        )
        prov_vendor_map = (
            {
                pv.id: pv.name
                for pv in ProvisionalVendor.query.filter(
                    ProvisionalVendor.id.in_(prov_ids)
                ).all()
            }
            if prov_ids
            else {}
        )

        # ── PR / RFQ / MR maps ─────────────────────────────────────────────────
        all_pr_ids = list({t.pr_id for t in transactions if t.pr_id})
        pr_map: dict = {}
        bif_map: dict = {}
        rfq_map: dict = {}
        mr_map: dict = {}

        if all_pr_ids:
            from core.models.procurement.pr import PR

            for pr in PR.query.filter(PR.id.in_(all_pr_ids)).all():
                pr_map[pr.id] = pr
            for bif in SkuPRBifurcation.query.filter(
                SkuPRBifurcation.prid.in_(all_pr_ids)
            ).all():
                bif_map.setdefault(bif.prid, {})[bif.skuid] = bif
            rfq_ids_from_bifs = list(
                {
                    bif.rfqid
                    for bifs in bif_map.values()
                    for bif in bifs.values()
                    if bif.rfqid
                }
            )
            if rfq_ids_from_bifs:
                for rfq in RFQ.query.filter(RFQ.id.in_(rfq_ids_from_bifs)).all():
                    rfq_map[rfq.id] = rfq
            mr_ids = list(
                {
                    bif.mrid
                    for bifs in bif_map.values()
                    for bif in bifs.values()
                    if bif.mrid
                }
            )
            if mr_ids:
                for mr in MR.query.filter(MR.id.in_(mr_ids)).all():
                    mr_map[mr.id] = mr

        # ── Gate entries ───────────────────────────────────────────────────────
        all_po_numbers = list({mr.po_number for mr in mr_map.values() if mr.po_number})
        ge_by_po: dict = {}
        ge_by_prov: dict = {}
        if all_po_numbers:
            for ge in GateEntry.query.filter(
                GateEntry.po_number.in_(all_po_numbers)
            ).all():
                ge_by_po.setdefault(ge.po_number, []).append(ge)
        if prov_ids:
            for ge in GateEntry.query.filter(
                GateEntry.purchase_list_id == id,
                GateEntry.is_provisional_vendor == True,
            ).all():
                ge_by_prov.setdefault(ge.provisional_vendor_id, []).append(ge)

        all_ge_ids = list(
            set(
                [ge.id for ges in ge_by_po.values() for ge in ges]
                + [ge.id for ges in ge_by_prov.values() for ge in ges]
            )
        )
        inv_by_ge: dict = {}
        if all_ge_ids:
            for inv in PoInvoice.query.filter(
                PoInvoice.gate_entry_id.in_(all_ge_ids)
            ).all():
                existing = inv_by_ge.get(inv.gate_entry_id)
                if not existing or inv.id > existing.id:
                    inv_by_ge[inv.gate_entry_id] = inv

        # ── Build item tracks map  ──────────────────────────────────────────────
        item_tracks: dict = {}  # pl_item.id → [(txn, detail)]
        for txn in transactions:
            for detail in txn.details:
                item_tracks.setdefault(detail.purchase_list_item_id, []).append(
                    (txn, detail)
                )

        # ── Compute SLA per item ────────────────────────────────────────────────
        stages = {
            "not_purchased": [],
            "pr_not_raised": [],
            "po_not_released": [],
            "no_gate_entry": [],
            "grn_not_done": [],
        }

        for pl_item in purchase_list.items:
            product = pl_item.product
            item_base = {
                "item_id": pl_item.id,
                "sku": product.sku,
                "product_name": product.name,
                "image_url": safe_image_url(product.image_url),
                "uom": product.unit_of_measure or "PCS",
                "requested_qty": pl_item.requested_qty,
                "purchased_qty": pl_item.purchased_qty,
            }

            # ── Stage 1: Not Purchased Yet (raw_materials only) ─────────────────────
            if is_raw_materials and deadline and today > deadline:
                purchased = float(pl_item.purchased_qty or 0)
                requested = float(pl_item.requested_qty or 0)

                # Flag as breached if purchased quantity is less than requested quantity (no threshold)
                has_breached = requested > 0 and purchased < requested

                if has_breached:
                    pending_qty = requested - purchased
                    overdue = (today - deadline).days
                    purchase_status = (
                        "partially_purchased" if purchased > 0 else "not_purchased_yet"
                    )
                    # Detect in-process qty via transactions that have gate entries
                    in_process_qty = 0.0
                    for txn2, detail2 in item_tracks.get(pl_item.id, []):
                        has_ge = (
                            bool(ge_by_prov.get(txn2.vendor_id))
                            if txn2.is_provisional_vendor
                            else any(
                                bool(ge_by_po.get(mr_map.get(bif.mrid).po_number))
                                for bif in bif_map.get(txn2.pr_id or 0, {}).values()
                                if bif.mrid and bif.skuid == product.id
                            )
                        )
                        if has_ge:
                            in_process_qty += float(detail2.qty or 0)
                    if in_process_qty > 0:
                        ctx = (
                            f"{purchased}/{requested} {product.unit_of_measure or 'PCS'} purchased — "
                            f"{pending_qty} still pending ({in_process_qty} in-process at gate/GRN)"
                        )
                    else:
                        ctx = (
                            f"{purchased}/{requested} {product.unit_of_measure or 'PCS'} purchased — "
                            f"{pending_qty} not yet sourced"
                        )
                    stages["not_purchased"].append(
                        {
                            **item_base,
                            "overdue_days": overdue,
                            "due_date": get_view_date(deadline),
                            "context": ctx,
                            "pending_qty": pending_qty,
                            "purchase_status": purchase_status,
                            "vendor_name": None,
                            "transaction_id": None,
                        }
                    )

            # ── Per-track stages ────────────────────────────────────────────────
            tracks = item_tracks.get(pl_item.id, [])
            for txn, detail in tracks:
                vendor_name = (
                    prov_vendor_map.get(txn.vendor_id, f"Provisional #{txn.vendor_id}")
                    if txn.is_provisional_vendor
                    else reg_vendor_map.get(txn.vendor_id, f"Vendor #{txn.vendor_id}")
                )
                txn_date = txn.transaction_date.date() if txn.transaction_date else None
                track_base = {
                    **item_base,
                    "vendor_name": vendor_name,
                    "transaction_id": txn.id,
                    "is_provisional": txn.is_provisional_vendor,
                    "transaction_qty": float(
                        detail.base_qty if detail.base_qty is not None else detail.qty
                    ),
                }

                if txn.is_provisional_vendor:
                    # Provisional: Shopping → (Direct GE) → GRN
                    gate_entries = ge_by_prov.get(txn.vendor_id, [])
                    for ge in gate_entries:
                        # 🆕 SKU-level check
                        if ge.identified_items:
                            found = any(
                                (i.get("sku") or "").strip().upper()
                                == product.sku.strip().upper()
                                for i in ge.identified_items
                            )
                            if not found:
                                continue

                        inv = inv_by_ge.get(ge.id)
                        if not inv or not inv.grn_number:
                            ge_date = ge.in_time.date() if ge.in_time else None
                            if ge_date:
                                sla_date = ge_date + timedelta(days=2)
                                if today > sla_date:
                                    stages["grn_not_done"].append(
                                        {
                                            **track_base,
                                            "overdue_days": (today - sla_date).days,
                                            "due_date": get_view_date(sla_date),
                                            "context": f"Gate Entry {ge.gate_entry_no} on {get_view_date(ge_date)}",
                                            "ge_no": ge.gate_entry_no,
                                            "ge_id": ge.id,
                                        }
                                    )
                else:
                    # Registered: Shopping → PR → PO → GE → GRN
                    pr = pr_map.get(txn.pr_id) if txn.pr_id else None

                    # Stage 2: PR Not Raised
                    # SLA base: raw_materials → txn_date+1d; other types → approved_at / created_at + 1d
                    if not pr:
                        if is_raw_materials:
                            pr_sla_base = txn_date
                            sla_label = (
                                f"Reviewed on {get_view_date(txn_date)}"
                                if txn_date
                                else ""
                            )
                        else:
                            pr_sla_base = pl_approval_date
                            sla_label = (
                                f"List approved {get_view_date(pl_approval_date)}"
                                if pl_approval_date
                                else ""
                            )
                        if pr_sla_base:
                            sla_date = pr_sla_base + timedelta(days=1)
                            if today > sla_date:
                                stages["pr_not_raised"].append(
                                    {
                                        **track_base,
                                        "overdue_days": (today - sla_date).days,
                                        "due_date": get_view_date(sla_date),
                                        "context": sla_label,
                                    }
                                )

                    if pr:
                        bif_by_sku = bif_map.get(pr.id, {})
                        bif = bif_by_sku.get(product.id)
                        rfq = rfq_map.get(bif.rfqid) if bif and bif.rfqid else None
                        mr = mr_map.get(bif.mrid) if bif and bif.mrid else None

                        # Stage 3: PO Not Released
                        po_released = bool(mr and mr.po_drive_id)
                        if not po_released and pr.date:
                            pr_date = (
                                pr.date if isinstance(pr.date, date) else pr.date.date()
                            )
                            sla_date = pr_date + timedelta(days=2)
                            if today > sla_date:
                                stages["po_not_released"].append(
                                    {
                                        **track_base,
                                        "overdue_days": (today - sla_date).days,
                                        "due_date": get_view_date(sla_date),
                                        "context": f"PR #{pr.id} raised on {get_view_date(pr.date)}",
                                        "pr_id": pr.id,
                                    }
                                )

                        if mr and po_released:
                            po_number = mr.po_number
                            gate_entries = (
                                ge_by_po.get(po_number, []) if po_number else []
                            )

                            # Stage 4: No Gate Entry
                            # If we have GEs for this PO, check if OUR sku is in them
                            ge_for_sku = []
                            for ge in gate_entries:
                                if ge.identified_items:
                                    found = any(
                                        (i.get("sku") or "").strip().upper()
                                        == product.sku.strip().upper()
                                        for i in ge.identified_items
                                    )
                                    if found:
                                        ge_for_sku.append(ge)
                                else:
                                    # Fallback for old GEs that don't have identified_items
                                    ge_for_sku.append(ge)

                            if not ge_for_sku and mr.po_due_date:
                                due = (
                                    mr.po_due_date
                                    if isinstance(mr.po_due_date, date)
                                    else mr.po_due_date.date()
                                )
                                if today > due:
                                    stages["no_gate_entry"].append(
                                        {
                                            **track_base,
                                            "overdue_days": (today - due).days,
                                            "due_date": get_view_date(due),
                                            "context": f"PO {po_number} — due {get_view_date(due)}",
                                            "po_number": po_number,
                                            "mr_id": mr.id,
                                        }
                                    )

                            # Stage 5: GRN Not Done (per gate entry that contains this SKU)
                            for ge in ge_for_sku:
                                # Skip if GE has identified_items but NOT our sku (redundant due to ge_for_sku but safe)
                                if ge.identified_items:
                                    found_item = next(
                                        (
                                            i
                                            for i in ge.identified_items
                                            if (i.get("sku") or "").strip().upper()
                                            == product.sku.strip().upper()
                                        ),
                                        None,
                                    )
                                    if not found_item:
                                        continue
                                    ge_qty_label = f" ({found_item.get('qty') or found_item.get('received_qty')} {product.unit_of_measure or 'PCS'})"
                                else:
                                    ge_qty_label = ""

                                inv = inv_by_ge.get(ge.id)
                                if not inv or not inv.grn_number:
                                    ge_date = ge.in_time.date() if ge.in_time else None
                                    if ge_date:
                                        sla_date = ge_date + timedelta(days=2)
                                        if today > sla_date:
                                            stages["grn_not_done"].append(
                                                {
                                                    **track_base,
                                                    "overdue_days": (
                                                        today - sla_date
                                                    ).days,
                                                    "due_date": get_view_date(sla_date),
                                                    "context": f"Gate Entry {ge.gate_entry_no}{ge_qty_label} on {get_view_date(ge_date)}",
                                                    "ge_no": ge.gate_entry_no,
                                                    "ge_id": ge.id,
                                                }
                                            )

        # ── De-duplicate stages ────────────────────────────────────────────────
        # grn_not_done: same GE can appear once per transaction for provisional vendors
        seen_ge: set = set()
        deduped_grn = []
        for entry in stages["grn_not_done"]:
            ge_id = entry.get("ge_id")
            if ge_id is None or ge_id not in seen_ge:
                deduped_grn.append(entry)
                if ge_id is not None:
                    seen_ge.add(ge_id)
        stages["grn_not_done"] = deduped_grn

        # no_gate_entry: same MR/PO can appear once per transaction for registered vendors
        seen_mr: set = set()
        deduped_nge = []
        for entry in stages["no_gate_entry"]:
            mr_id = entry.get("mr_id")
            if mr_id is None or mr_id not in seen_mr:
                deduped_nge.append(entry)
                if mr_id is not None:
                    seen_mr.add(mr_id)
        stages["no_gate_entry"] = deduped_nge

        return APIResponse.respond(
            {
                "purchase_list_id": id,
                "list_type": list_type_name,
                "is_raw_materials": is_raw_materials,
                "deadline": get_view_date(deadline) if deadline else None,
                "stages": stages,
            },
            200,
        )

    except Exception as e:
        logging.error(f"Error fetching SLA for PL #{id}: {e}")
        return APIResponse.respond({"message": str(e)}, 500)
