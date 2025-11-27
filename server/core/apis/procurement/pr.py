from core import db, cache
from flask import Blueprint, request
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.procurement.pr import PR
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from core.models.user.user import User
from core.libs.helpers import get_today_date
from sqlalchemy import update
from core.models.product.product import Product
from core.models.procurement.rfq import RFQ
from .schemas import pr_schema, prs_schema, pr_list_schema


# sending mail system

from core.libs.helpers import send_email

pr_resources = Blueprint("pr_resources", __name__)


@pr_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def list_all(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 50))
        search = request.args.get("search", "").strip().lower()
        print("Search Term all:", search)
        offset = (page - 1) * limit

        cache_key = f"prs_all_{page}_{limit}_{search}"
        cached = cache.get(cache_key)
        if cached:
            return APIResponse.respond(cached, 200)

        # Fetch paginated PRs and total count
        prs, total = PR.get_all_paginated(limit=limit, offset=offset,search=search)
        data = prs_schema.dump(prs)

        total_pages = (total + limit - 1) // limit

        response = {
            "prs": data,
            "page": page,
            "search": search,
            "limit": limit,
            "total": total,
            "total_pages": total_pages,
        }

        

        cache.set(cache_key, response, timeout=300)

        print("Caching all PRs with key:", cache_key)
        print("Response data:", response)

        return APIResponse.respond(response, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)



@pr_resources.route("/new", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def list_new(user_id, user_role):
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 50))
        search = request.args.get("search", "").strip().lower()
        print("Search Term:", search)
        offset = (page - 1) * limit

        prs, total = PR.get_new_paginated(limit=limit, offset=offset,search=search)

        print("Fetched PRs:", prs)

        total_pages = (total + limit - 1) // limit

        return APIResponse.respond({
            "prs": prs_schema.dump(prs),
            "page": page,
            "search": search,
            "limit": limit,
            "total": total,
            "total_pages": total_pages
        }, 200)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)




@pr_resources.route("/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_pr(user_id, user_role, id):
    """Get a PR with its id."""
    cache_key = f"pr_{id}"
    cached_pr = cache.get(cache_key)

    if cached_pr:
        return APIResponse.respond(cached_pr, 200)

    try:
        pr = PR.get_by_id(id)
        if not pr:
            return APIResponse.respond(
                {"message": f"PR with ID {id} is not found in the Database"}, 204
            )

        pr_data = pr_schema.dump(pr)
        print(pr_data,"pr dataa,,")
        cache.set(cache_key, pr_data, timeout=900)  # Cache for 15 minutes
        return APIResponse.respond(pr_data, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@pr_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def create(user_id, user_role):
    """Create a new Purchase Requisition (PR) with SKU bifurcations."""
    data = request.get_json()

    try:
        # -------------------------------
        # Owner Information
        # -------------------------------
        user = User.get_by_id(user_id)
        if not user:
            raise ValueError("Invalid user ID")

        premail = user.email
        prowner = premail.split("@")[0].split(".")[0]

        # -------------------------------
        # Create PR (not committed yet)
        # -------------------------------
        pr = PR(
            owner=user_id,
            date=get_today_date(),
            is_new=True,
            created_by=user_id,
            updated_by=user_id,
        )
        db.session.add(pr)
        db.session.flush()  # ensures pr.id is available before commit
        prid = pr.id

        # -------------------------------
        # Validate SKU data
        # -------------------------------
        sku_bifurcation_data = data.get("sku_bifurcation", [])
        if not sku_bifurcation_data:
            raise ValueError("At least one SKU bifurcation is required")

        sku_data = Product.get_all_sku_uom()
        sku_lookup_map = {item.sku: item.id for item in sku_data}

        # -------------------------------
        # Insert SKU bifurcations
        # -------------------------------

        hdc_sku_present = False

        for bif in sku_bifurcation_data:
            sku = bif.get("sku")
            skuid = sku_lookup_map.get(sku)

            if not skuid:
                raise ValueError(f"Invalid SKU: {sku}")

            if sku.lower() == "hdc":
                hdc_sku_present = True

            sku_bifurcation = SkuPRBifurcation(
                prid=prid,
                skuid=skuid,
                qty=bif.get("qty", 0),
                delivery_date=bif.get("delivery_date"),
                remarks=bif.get("remarks"),
            )
            db.session.add(sku_bifurcation)
            print(sku_bifurcation)

            if hdc_sku_present:
                extra_charges_bifurcation_data = data.get(
                    "extra_charges_bifurcation", []
                )
                for charge_bif in extra_charges_bifurcation_data:
                    extra_charge_bifurcation = ExtraChargesBifurcation(
                        prid=prid,
                        amount=charge_bif.get("extra_charges", 0),
                        tax=charge_bif.get("tax", 0),
                        remarks=charge_bif.get("extra_charges_remarks", ""),
                    )
                    db.session.add(extra_charge_bifurcation)
                    print(extra_charge_bifurcation)

        # -------------------------------
        # Commit all changes atomically
        # -------------------------------
        db.session.commit()
        cache.delete("all_prs")
        cache.delete("new_prs")

        # -------------------------------
        # Notifications
        # -------------------------------
        subject = f"A new PR has been created by {prowner}-{prid}"
        body = f"""
Hello {prowner},

A new Purchase Requisition (PR) has been created.

PR ID: {pr.id}
PR Owner: {prowner}
Date: {pr.date}

Please review it.

HDC Team
"""
        # recipients = [premail, "vivek.pawar@hairdramacompany.com"]
        # send_email(subject, recipients, body=body)

        return APIResponse.respond(pr_schema.dump(pr), 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(error=e)


@pr_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def edit(user_id, user_role):
    """Edit an existing PR."""
    data = request.get_json()
    prid = int(data["id"])

    if not PR.get_by_id(prid):
        return APIResponse.respond(
            {"message": f"PR with ID {prid} does not exist"}, 204
        )

    sku_bifurcation_data = data["sku_bifurcation"]
    sku_data = Product.get_all_sku_uom()
    sku_lookup_map = {item.sku: item.id for item in sku_data}
    is_new = False
    for i in range(0, len(sku_bifurcation_data)):
        sku = sku_bifurcation_data[i]["sku"]
        skuid = sku_lookup_map.get(sku)
        rfqid = sku_bifurcation_data[i]["rfqid"]

        if not rfqid:
            is_new = True
        else:
            if not RFQ.get_by_id(rfqid):
                return APIResponse.respond(
                    {"message": f"RFQ with ID {rfqid} does not exist"}, 501
                )

        pr_bifurcation_edit_query = (
            update(SkuPRBifurcation)
            .where(SkuPRBifurcation.prid == prid)
            .where(SkuPRBifurcation.skuid == skuid)
            .values(
                {
                    "qty": sku_bifurcation_data[i]["qty"],
                    "delivery_date": sku_bifurcation_data[i]["delivery_date"],
                    "remarks": sku_bifurcation_data[i]["remarks"],
                    "rfqid": rfqid,
                }
            )
        )
        db.session.execute(pr_bifurcation_edit_query)

    pr_edit_query = update(PR).where(PR.id == prid).values({"is_new": is_new})
    db.session.execute(pr_edit_query)
    db.session.commit()
    cache.delete(f"pr_{prid}")  # Invalidate specific PR cache
    cache.delete("all_prs")
    cache.delete("new_prs")
    return APIResponse.respond(pr_schema.dump(PR.get_by_id(prid)), 200)


@pr_resources.route("/approve/<int:prid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7])
def approve(user_id, user_role, prid):
    """Approve an existing PR."""
    data = request.get_json()
    remarks = data["remarks"]
    pr_db = PR.get_by_id(prid)

    if not pr_db:
        return APIResponse.respond(
            {"message": f"PR with ID {prid} does not exist"}, 204
        )

    try:
        premail = User.get_by_id(user_id).email
        pr_approve_query = (
            update(PR)
            .where(PR.id == prid)
            .values(
                {
                    "pr_approved_date": get_today_date(),
                    "pr_approved_by": user_id,
                    "remarks": remarks,
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(pr_approve_query)
        db.session.commit()
        cache.delete(f"pr_{prid}")  # Invalidate specific PR cache
        cache.delete("all_prs")
        cache.delete("new_prs")

        approver_user = User.get_by_id(user_id)
        approver_name = approver_user.email.split("@")[0].split(".")[0]

        owner_user = User.get_by_id(pr_db.owner)
        subject = f"PR {prid} has been approved"
        body = f"""
Hello Team,

Purchase Request (PR) with ID {prid} has been approved by {approver_name}.

PR Owner: {owner_user.email.split("@")[0].split(".")[0]}
Approved By: {approver_name}
Date Approved: {get_today_date()}

Please proceed with the next steps.

HDC Team
"""
        recipients = [
            premail,
            owner_user.email,
            "vivek.pawar@hairdramacompany.com",
        ]
        send_email(subject, recipients, body=body)
        return APIResponse.respond(pr_schema.dump(PR.get_by_id(prid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@pr_resources.route("/delete/<int:prid>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def delete(user_id, user_role, prid):
    """Delete an existing PR."""
    pr = PR.get_by_id(prid)

    if not pr:
        return APIResponse.respond(
            {"message": f"PR with ID {prid} does not exist."}, 403
        )

    try:
        # Delete SKU Bifurcation
        sku_bifurcation = SkuPRBifurcation.get_by_prid(prid)
        for item in sku_bifurcation:
            db.session.delete(item)
        db.session.commit()

        # Delete the main PR entry
        db.session.delete(pr)
        db.session.commit()

        # Invalidate caches
        cache.delete(f"pr_{prid}")  # Invalidate specific PR cache
        cache.delete("all_prs")
        cache.delete("new_prs")

        return APIResponse.respond(
            {"message": f"PR with {prid} is deleted successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)
