import io
import os
import secrets
from datetime import timedelta, datetime
from uuid import uuid4
import time
import threading
import logging
from pypdf import PdfReader
import re
import pytesseract
from pdf2image import convert_from_path
import gc

import pandas as pd
from core import app, db, cache
from core.libs.api import require_api_key
from core.libs.exceptions import HDCoError
from core.libs.azure_blob import get_sas_url
from core.models.procurement.pr import PR
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.libs.google_drive import get_drive_service
from core.libs.helpers import (
    format_number,
    get_today_date,
    get_view_date,
    get_ist_now_datetime,
    get_view_timestamp,
    send_high_value_po_review_email,
    generate_terms_images,
    build_accepted_terms_pdf,
    delete_file_later,
    generate_jobwork_material_html,
    append_jobwork_html_to_po_pdf,
    append_schedule_annexure_to_po_pdf,
)
from core.libs.jwt import check_jwt
from core.libs.mr_email import (
    mrsendMail,
    po_approval_mail,
    po_release_mail,
    send_accepted_terms_email,
    send_vendor_coordinator_assignment_email,
)
from core.libs.one_drive import (
    delete_folder,
    ensure_nested_folder,
    get_public_link,
    get_token,
    upload_file_by_id,
)
from flask import send_file
from core.libs.response import APIResponse
from core.libs.sms import (
    po_release_sms,
    send_quality_terms_approval_link,
    send_accepted_terms_pdf,
)
from core.libs.user_helper import role_required
from core.models.procurement.amount_bifurcation import AmountBifurcation
from core.models.procurement.payment import POAdvance
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
from core.models.procurement.mr_payment_timeline import MRPaymentTimeline
from core.models.procurement.mr import MR
from core.models.procurement.quality_return_terms import (
    QualityReturnTerms,
    TransportCostResponsibilityEnum,
)
from core.models.procurement.job_work import JobWork
from core.models.procurement.payment import Payment
from datetime import date as dt_date
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_type import MRType
from core.models.procurement.sku_bifurcation import SkuBifurcation
from core.models.product.product import Product
from core.models.user.user import User
from core.models.procurement.open_purchase_order import (
    OpenPurchaseOrder,
    PurchaseOrderRemarks,
)
from flask import Blueprint, make_response, request, send_file, session, current_app
from googleapiclient.http import MediaIoBaseDownload, MediaIoBaseUpload
from sqlalchemy import update, func, or_
from sqlalchemy.sql import text

# from core import task_queue

from .schemas import mr_schema, mrs_schema, mr_light_schema


mr_resources = Blueprint("mr_resources", __name__)


def extract_supplier_name(text):
    lines = [l.strip() for l in text.splitlines() if l.strip()]

    for i, line in enumerate(lines):
        line_upper = line.upper()
        if (
            ("SUPPLIER" in line_upper and "BILL" in line_upper)
            or "VENDOR" in line_upper
            or "PARTY NAME" in line_upper
            or "BILL TO" in line_upper
            or "SUPPLIER NAME" in line_upper
        ):
            # Take ONLY the very next non-empty line
            if i + 1 < len(lines):
                return lines[i + 1]

    return None


def is_valid_printable_text(s):
    if not s or len(s.strip()) < 2:
        return False
    # Reject strings filled with unmapped font glyphs or control characters
    clean_chars = [c for c in s if ord(c) >= 32 and (c.isascii() or c.isalnum())]
    return (len(clean_chars) / len(s)) >= 0.75


def extract_po_number(text):
    if not text:
        return None
    # First try full PO, e.g. PO/G/26-27/OCT011
    match = re.search(r"PO\/[A-Z0-9\-\/]+", text)
    if match:
        return match.group(0).rstrip(".,- ")

    # Fallback: missing PO/ prefix, e.g. G/26-27/OCT011 or G/26-27/OCT/011
    match = re.search(r"G\/\d{2}-\d{2}\/[A-Z0-9\-\/]+", text)
    if match:
        val = match.group(0).rstrip(".,- ")
        return "PO/" + val

    return None


def is_extraction_confident(po, vendor):
    if not po or not vendor:
        return False
    if len(po) < 8:
        return False
    if len(vendor) < 4:
        return False
    return True


def is_partial_vendor_match(pdf_vendor, db_vendor):
    if not pdf_vendor or not db_vendor:
        return False

    pdf_parts = pdf_vendor.split()
    db_parts = db_vendor.split()

    if not pdf_parts or not db_parts:
        return False

    # Check if last word matches (LLP, PVT, MSME cases)
    if pdf_parts[-1] == db_parts[-1]:
        return True

    # Check first word match (brand name)
    if pdf_parts[0] == db_parts[0]:
        return True

    return False


def extract_po_and_vendor_from_pdf(filepath):
    po, vendor = None, None

    # 1. Try reading digital text directly using pypdf (no Poppler/Tesseract binaries needed)
    try:
        reader = PdfReader(filepath)
        full_text = ""
        for page in reader.pages:
            t = page.extract_text()
            if t:
                full_text += t + "\n"
        if full_text:
            po = extract_po_number(full_text)
            candidate_vendor = extract_supplier_name(full_text)
            if candidate_vendor and is_valid_printable_text(candidate_vendor):
                vendor = candidate_vendor
    except Exception as e:
        logging.warning(f"pypdf extraction failed: {e}")

    # 2. If pypdf didn't extract both fields, perform OCR via Tesseract
    if not po or not vendor:
        try:
            img = None
            # 2a. Convert PDF page to image natively with pypdfium2 (zero Poppler binary requirement)
            try:
                import pypdfium2 as pdfium

                pdf_doc = pdfium.PdfDocument(filepath)
                if len(pdf_doc) > 0:
                    img = pdf_doc[0].render(scale=200 / 72).to_pil().convert("L")
            except Exception as pdfium_err:
                logging.warning(
                    f"pypdfium2 rendering failed, falling back to pdf2image: {pdfium_err}"
                )

            # 2b. Fallback to pdf2image if pypdfium2 is not available
            if img is None:
                poppler_path = os.getenv("POPPLER_PATH")
                if poppler_path:
                    poppler_path = os.path.normpath(poppler_path.strip("\"'"))
                images = convert_from_path(
                    filepath,
                    dpi=200,
                    first_page=1,
                    last_page=1,
                    poppler_path=poppler_path,
                )
                if images:
                    img = images[0].convert("L")

            if img is not None:
                width, height = img.size

                voucher_crop = img.crop(
                    (
                        int(width * 0.45),
                        int(height * 0.04),
                        int(width * 0.92),
                        int(height * 0.18),
                    )
                )

                supplier_crop = img.crop(
                    (
                        int(width * 0.04),
                        int(height * 0.20),
                        int(width * 0.48),
                        int(height * 0.35),
                    )
                )

                # Configure pytesseract command path (checking user's AppData and standard locations)
                tesseract_cmd = os.getenv("TESSERACT_PATH")
                if not tesseract_cmd:
                    possible_paths = [
                        os.path.expanduser(
                            r"~\AppData\Local\Tesseract-OCR\tesseract.exe"
                        ),
                        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
                        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
                        os.path.expanduser(
                            r"~\AppData\Local\Programs\Tesseract-OCR\tesseract.exe"
                        ),
                    ]
                    for p in possible_paths:
                        if os.path.exists(p):
                            tesseract_cmd = p
                            break
                if tesseract_cmd:
                    tesseract_cmd = os.path.normpath(tesseract_cmd.strip("\"'"))
                    pytesseract.pytesseract.tesseract_cmd = tesseract_cmd

                if not po:
                    voucher_text = pytesseract.image_to_string(
                        voucher_crop, lang="eng", config="--psm 6"
                    )
                    po = extract_po_number(voucher_text)

                if not vendor:
                    supplier_text = pytesseract.image_to_string(
                        supplier_crop, lang="eng", config="--psm 6"
                    )
                    ocr_vendor = extract_supplier_name(supplier_text)
                    if ocr_vendor and is_valid_printable_text(ocr_vendor):
                        vendor = ocr_vendor

                del img
                del voucher_crop
                del supplier_crop
                gc.collect()
        except Exception as e:
            logging.warning(f"OCR extraction failed: {e}")

    return po, vendor


def normalize(val):
    if not val:
        return ""
    return re.sub(r"\s+", " ", val).strip().upper()


def strict(val):
    if not val:
        return ""
    return val.strip()


def send_mr_email_in_background(**kwargs):
    """Sends the MR creation email in a background thread."""
    from core import app

    with app.app_context():
        try:
            logging.info(f"Starting to send MR email for mrid: {kwargs.get('mrid')}")
            mrsendMail(**kwargs)
            logging.info(f"Successfully sent MR email for mrid: {kwargs.get('mrid')}")
        except Exception as e:
            logging.error(
                f"Failed to send MR email in background for mrid: {kwargs.get('mrid')}. Error: {e}"
            )


def send_po_approval_email_in_background(**kwargs):
    """Sends the PO approval email in a background thread."""
    with app.app_context():
        try:
            logging.info(
                f"Starting to send PO approval email for mrid: {kwargs.get('mrid')}"
            )
            po_approval_mail(**kwargs)
            logging.info(
                f"Successfully sent PO approval email for mrid: {kwargs.get('mrid')}"
            )
        except Exception as e:
            logging.error(
                f"Failed to send PO approval email for mrid: {kwargs.get('mrid')}. Error: {e}"
            )


def send_po_release_email_in_background(**kwargs):
    """Handles OneDrive upload, DB update, notifications, and cleanup in the background."""
    with app.app_context():
        try:
            logging.info(
                f"Starting to send PO Release email for mrid: {kwargs.get('mrid')}"
            )
            po_release_mail(**kwargs)
            logging.info(
                f"Successfully sent PO approval email for mrid: {kwargs.get('mrid')}"
            )
        except Exception as e:
            logging.error(
                f"Failed to send PO approval email for mrid: {kwargs.get('mrid')}. Error: {e}"
            )


def send_po_review_high_value_email_in_background(mrid, reviewer_id=None):
    """Sends high-value PO review email in a background thread."""
    with app.app_context():
        try:
            mr = MR.get_by_id(mrid)
            if not mr:
                logging.warning(f"MR #{mrid} not found for high-value PO review email.")
                return

            # Condition: po_review_date and po_review_by not null, po_approved_date is null, total_amount >= 100000
            if not (
                mr.po_review_date
                and mr.po_review_by
                and mr.po_approved_date is None
                and mr.total_amount
                and mr.total_amount >= 100000
            ):
                return

            vendor = User.get_by_id(mr.vendor_code)
            vendor_name = (
                vendor.name
                if vendor and vendor.name
                else (vendor.email if vendor else f"Vendor #{mr.vendor_code}")
            )

            reviewer = User.get_by_id(mr.po_review_by)
            reviewer_name = (
                reviewer.name
                if reviewer and reviewer.name
                else (reviewer.email if reviewer else f"User #{mr.po_review_by}")
            )

            owner = User.get_by_id(mr.owner)
            owner_name = (
                owner.name
                if owner and owner.name
                else (owner.email if owner else f"User #{mr.owner}")
            )
            owner_email = owner.email if owner and owner.email else None

            # Fetch SKUs
            sku_bifurcations = SkuBifurcation.get_by_mrid(mrid)
            items = []
            for bif in sku_bifurcations:
                product = Product.query.filter_by(id=bif.skuid).first()
                img_url = None
                if product and product.image_url:
                    try:
                        img_url = get_sas_url(product.image_url, is_image=True)
                    except Exception:
                        img_url = product.image_url

                sku_code = (
                    product.sku if product and product.sku else f"SKU-{bif.skuid}"
                )
                sku_name = product.name if product and product.name else "-"
                qty_val = bif.qty or 0
                rate_val = bif.rate or 0
                line_total = qty_val * rate_val

                item_remarks = getattr(bif, "remarks", None)
                if not item_remarks:
                    pr_bifs = SkuPRBifurcation.get_by_mrid_skuid(mrid, bif.skuid)
                    if pr_bifs and getattr(pr_bifs[0], "remarks", None):
                        item_remarks = pr_bifs[0].remarks

                items.append(
                    {
                        "sku_code": sku_code,
                        "sku_name": sku_name,
                        "image_url": img_url,
                        "qty": (
                            f"{qty_val:g}"
                            if isinstance(qty_val, (int, float))
                            else str(qty_val)
                        ),
                        "rate": (
                            f"{rate_val:,.2f}"
                            if isinstance(rate_val, (int, float))
                            else str(rate_val)
                        ),
                        "total_value": (
                            f"{line_total:,.2f}"
                            if isinstance(line_total, (int, float))
                            else str(line_total)
                        ),
                        "remarks": item_remarks or "-",
                    }
                )

            recipients = [
                "vivek.pawar@hairdramacompany.com",
                "priyanka@hairdramacompany.com",
                "bhavin.solanki@hairdramacompany.com",
                "manan@hairdramacompany.com",
            ]
            if owner_email:
                recipients.append(owner_email)

            # Deduplicate recipients
            recipients = list(
                dict.fromkeys([r.strip() for r in recipients if r and "@" in r])
            )

            app_base_url = os.getenv("APP_BASE_URL", "https://procure.hairdrama.in")
            portal_url = f"{app_base_url}/procurement/mrs"

            logging.info(
                f"Starting to send high-value PO review email for MR #{mrid} (Total: ₹{mr.total_amount:,.2f}) to {recipients}"
            )

            send_high_value_po_review_email(
                recipients=recipients,
                mrid=mr.id,
                po_number=mr.po_number,
                vendor_name=vendor_name,
                total_amount=f"{mr.total_amount:,.2f}",
                owner_name=owner_name,
                reviewer_name=reviewer_name,
                review_date=get_view_timestamp(mr.po_review_date),
                items=items,
                portal_url=portal_url,
            )
            logging.info(f"Successfully sent high-value PO review email for MR #{mrid}")
        except Exception as e:
            logging.error(
                f"Failed to send high-value PO review email for MR #{mrid}. Error: {e}"
            )


def send_vendor_coordinator_email_in_background(mrid):
    """Sends the vendor coordinator assignment email in a background thread."""
    with app.app_context():
        try:
            mr = MR.get_by_id(mrid)
            if not mr or not mr.vendor_coordinator:
                return
            coord = User.get_by_id(mr.vendor_coordinator)
            if not coord or not coord.email:
                logging.warning(
                    f"No valid email found for coordinator ID {mr.vendor_coordinator}"
                )
                return
            creator_id = getattr(mr, "owner", None)
            creator = User.get_by_id(creator_id) if creator_id else None
            creator_email = creator.email if creator else None
            vendor = User.get_by_id(mr.vendor_code) if mr.vendor_code else None
            vendor_name = vendor.name if vendor else f"Vendor #{mr.vendor_code}"
            mr_type = MRType.get_by_id(mr.type) if mr.type else None
            po_type = mr_type.name if mr_type else "Standard"

            send_vendor_coordinator_assignment_email(
                mrid=mr.id,
                coordinator_email=coord.email,
                coordinator_name=coord.name or coord.email,
                vendor_name=vendor_name,
                po_type=po_type,
                total_amount=mr.total_amount,
                creator_email=creator_email,
            )
            logging.info(
                f"[CoordinatorEmail] ✅ Successfully sent assignment email to {coord.email} for MR #{mrid}"
            )
        except Exception as e:
            logging.error(
                f"[CoordinatorEmail] ❌ Failed to send vendor coordinator assignment email for MR #{mrid}: {e}"
            )


def _batch_compute_jobwork_status(mr_objects):
    """
    Pre-computes is_jobwork_material_final_issued for a list of MR objects in bulk.
    Injects `_jw_status_prefetched` onto each object so MRLightSchema can read it
    without firing per-row DB queries.

    Returns: None (mutates objects in-place)
    """
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.Worker.JobWorkPlan import JobWorkPlan
    from core.models.procurement.mr_type import MRType
    from core import db

    # Step 1: Get the Job Work type ID (uses schema-level cache if already fetched)
    from core.apis.procurement.schemas import MRLightSchema
    job_work_type_id = MRLightSchema._get_job_work_type_id()

    if not job_work_type_id:
        # No Job Work type exists — all MRs are True
        for obj in mr_objects:
            obj._jw_status_prefetched = True
        return

    # Separate Job Work MRs from non-Job Work MRs
    jw_mr_ids = [obj.id for obj in mr_objects if obj.type == job_work_type_id]
    non_jw_objs = [obj for obj in mr_objects if obj.type != job_work_type_id]

    # Non-Job Work MRs are always True
    for obj in non_jw_objs:
        obj._jw_status_prefetched = True

    if not jw_mr_ids:
        return

    # Step 2: Batch-fetch all PR links for all Job Work MRs in ONE query
    pr_links = (
        db.session.query(SkuPRBifurcation.mrid, SkuPRBifurcation.prid)
        .filter(
            SkuPRBifurcation.mrid.in_(jw_mr_ids),
            SkuPRBifurcation.prid.isnot(None),
        )
        .distinct()
        .all()
    )

    # Build: mr_id -> [pr_ids]
    mr_to_prids = {}
    all_pr_ids = set()
    for mrid, prid in pr_links:
        mr_to_prids.setdefault(mrid, []).append(prid)
        all_pr_ids.add(prid)

    # Step 3: Batch-fetch all JobWorkPlan + items for all relevant PRs in ONE query
    from sqlalchemy.orm import selectinload as _sil
    plans = []
    if all_pr_ids:
        plans = (
            JobWorkPlan.query
            .options(_sil(JobWorkPlan.items))
            .filter(JobWorkPlan.pr_id.in_(all_pr_ids))
            .all()
        )

    # Build: pr_id -> plan
    pr_to_plan = {p.pr_id: p for p in plans}

    # Step 4: Evaluate status for each Job Work MR
    for obj in mr_objects:
        if obj.type != job_work_type_id:
            continue
        pr_ids = mr_to_prids.get(obj.id, [])
        if not pr_ids:
            obj._jw_status_prefetched = None  # legacy MR, no PRs
            continue

        obj_plans = [pr_to_plan[pid] for pid in pr_ids if pid in pr_to_plan]
        if not obj_plans:
            obj._jw_status_prefetched = None  # no plans yet
            continue

        all_final = True
        for plan in obj_plans:
            if not plan.items:
                all_final = False
                break
            for item in plan.items:
                status = getattr(item, "material_issue_status", None)
                status_val = status.value if hasattr(status, "value") else str(status)
                if status_val not in ["Final Issued", "Final_Issued"]:
                    all_final = False
                    break
            if not all_final:
                break

        obj._jw_status_prefetched = all_final


@mr_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def list_all_mrs(user_id, user_role):
    try:
        from flask import request

        page = request.args.get("page", type=int)
        limit = request.args.get("limit", type=int)
        search = request.args.get("search", type=str)

        results, total = MR.get_all_with_priority(
            only_new=False, page=page, limit=limit, search=search
        )

        mr_objects = []
        for mr_obj, priority_flag in results:
            mr_obj.is_priority = priority_flag  # Attach it
            mr_objects.append(mr_obj)  # Keep the modified object

        # Pre-compute jobwork status in bulk (eliminates N+1 per-row queries)
        _batch_compute_jobwork_status(mr_objects)

        # Dump the processed list
        data = mr_light_schema.dump(mr_objects)

        if page is not None and limit is not None:
            return APIResponse.respond(
                {"data": data, "total": total, "page": page, "limit": limit}, 200
            )

        return APIResponse.respond(data, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route("/new", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def list_new_mrs(user_id, user_role):
    """List New MRs which are not yet approved."""
    try:
        from flask import request

        page = request.args.get("page", type=int)
        limit = request.args.get("limit", type=int)
        search = request.args.get("search", type=str)

        results, total = MR.get_all_with_priority(
            only_new=True, page=page, limit=limit, search=search
        )

        mr_objects = []
        for mr_obj, priority_flag in results:
            mr_obj.is_priority = priority_flag  # Attach it
            mr_objects.append(mr_obj)

        # Pre-compute jobwork status in bulk (eliminates N+1 per-row queries)
        _batch_compute_jobwork_status(mr_objects)

        mr_list = mr_light_schema.dump(mr_objects)

        if page is not None and limit is not None:
            return APIResponse.respond(
                {"data": mr_list, "total": total, "page": page, "limit": limit}, 200
            )

        return APIResponse.respond(mr_list, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route("/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10], allowed_users=[270, 294])
# @cache.cached(timeout=900, key_prefix="mr_%s")
def get_mr(user_id, user_role, id):
    """Get a MR with its id."""
    try:
        mr = MR.get_by_id(id)
        if not mr:
            return APIResponse.respond(
                {"message": f"MR with ID {id} is not in Database"}, 204
            )
        return APIResponse.respond(mr_schema.dump(mr), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route("/create", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def create(user_id, user_role):
    """Create a new MR."""
    data = request.get_json()

    details = data["details"]
    vendor_code_fk = data["vendor_code"]
    purchase_state = data["purchase_state"]
    total_amount = data["total_amount"]
    po_due_date = data["po_due_date"]
    owner_id = data.get("owner", user_id)
    grn = data.get("grn")

    type_fk = data["type"]
    department_fk = data["department"]
    reason_fk = data["reason"]
    location_fk = data["location"]

    payment_terms = data["payment_terms"]

    vendor_code_db = User.get_by_name(vendor_code_fk)
    type_db = MRType.get_by_name(type_fk)
    department_db = MRDepartment.get_by_name(department_fk)
    reason_db = MRReason.get_by_name(reason_fk)
    location_db = MRLocation.get_by_name(location_fk)

    if not vendor_code_db:
        return APIResponse.respond(
            {"message": f"Vendor Code {vendor_code_fk} does not exist."}, 403
        )
    if not type_db:
        return APIResponse.respond(
            {"message": f"MR Type {type_fk} does not exist."}, 403
        )
    if not department_db:
        return APIResponse.respond(
            {"message": f"MR Department {department_fk} does not exist."}, 403
        )
    if not reason_db:
        return APIResponse.respond(
            {"message": f"MR Reason {reason_fk} does not exist."}, 403
        )
    if not location_db:
        return APIResponse.respond(
            {"message": f"MR Location {location_fk} does not exist."}, 403
        )

    # Validate compulsory Vendor Coordinator
    vendor_coordinator_id = data.get("vendor_coordinator")
    if not vendor_coordinator_id:
        return APIResponse.respond(
            {
                "message": "Vendor Coordinator is required. Please assign a Vendor Coordinator."
            },
            400,
        )
    vendor_coord_user = User.get_by_id(vendor_coordinator_id)
    if not vendor_coord_user:
        return APIResponse.respond(
            {
                "message": f"Vendor Coordinator with ID {vendor_coordinator_id} not found."
            },
            404,
        )

    # --- SKU OPTIMIZATION ---
    sku_bifurcation_data = data["sku_bifurcation"]
    requested_skus = [item["sku"] for item in sku_bifurcation_data]

    # Efficiently query only the SKUs we need
    sku_records = Product.query.filter(Product.sku.in_(requested_skus)).all()
    sku_lookup_map = {record.sku: record.id for record in sku_records}

    # Validate that all requested SKUs were found in the database
    if len(sku_records) < len(set(requested_skus)):
        found_skus = set(sku_lookup_map.keys())
        missing_skus = [sku for sku in requested_skus if sku not in found_skus]
        return APIResponse.respond(
            {"message": f"The following SKUs do not exist: {', '.join(missing_skus)}"},
            404,
        )

    try:
        # Validate Payment Timeline total against Total PO Amount
        payment_timeline_data = (
            data.get("payment_timeline") or data.get("payment_timelines") or []
        )
        if payment_timeline_data and total_amount > 0:
            total_payment_scheduled = sum(
                float(item.get("amount") or 0) for item in payment_timeline_data
            )
            if round(total_payment_scheduled, 2) > round(total_amount, 2) + 0.01:
                return APIResponse.respond(
                    {
                        "message": f"Total scheduled payment (₹{total_payment_scheduled:,.2f}) cannot exceed the total PO amount (₹{total_amount:,.2f})."
                    },
                    400,
                )

        # Getting owner name
        mremail = User.get_by_id(user_id).email
        mrowner = mremail.split("@")[0].split(".")[0]

        apply_quality_return_terms = data.get("apply_quality_return_terms")
        if apply_quality_return_terms is None:
            apply_quality_return_terms = data.get("has_quality_return_terms", False)

        # Extract Logistic Details
        logistic_data = data.get("logistic_details") or {}
        logistic_cost_bearer_raw = (
            logistic_data.get("logistic_cost_bearer") or ""
        ).upper()
        logistic_cost_bearer = (
            logistic_cost_bearer_raw
            if logistic_cost_bearer_raw in ["VENDOR", "COMPANY", "SPLIT"]
            else None
        )
        logistic_vendor_pct = logistic_data.get("logistic_vendor_percentage")
        logistic_company_pct = logistic_data.get("logistic_company_percentage")
        logistic_mode = logistic_data.get("logistic_mode_of_transport")

        # Adding entry to MR Table
        mr = MR(
            details=details,
            vendor_code=vendor_code_db.id,
            purchase_state=purchase_state,
            total_amount=total_amount,
            po_due_date=po_due_date,
            type=type_db.id,
            department=department_db.id,
            reason=reason_db.id,
            location=location_db.id,
            payment_terms=payment_terms,
            apply_quality_return_terms=apply_quality_return_terms,
            owner=owner_id,
            date=get_today_date(),
            created_by=user_id,
            updated_by=user_id,
            mr_review_by=user_id,
            mr_review_date=get_ist_now_datetime(),
            grn=grn,
            logistic_cost_bearer=logistic_cost_bearer,
            logistic_vendor_percentage=(
                float(logistic_vendor_pct) if logistic_vendor_pct is not None else None
            ),
            logistic_company_percentage=(
                float(logistic_company_pct)
                if logistic_company_pct is not None
                else None
            ),
            logistic_mode_of_transport=logistic_mode,
            vendor_coordinator=vendor_coordinator_id,
        )
        db.session.add(mr)
        db.session.flush()

        mrid = mr.id

        if apply_quality_return_terms:
            terms_data = data.get("quality_return_terms") or {}
            raw_resp = (
                terms_data.get("transport_cost_responsibility")
                or data.get("transport_cost_bearer")
                or ""
            ).upper()
            resp_enum = None
            if raw_resp in ["VENDOR", "COMPANY", "SPLIT"]:
                resp_enum = TransportCostResponsibilityEnum[raw_resp]

            token = secrets.token_urlsafe(32)
            expires_at = get_ist_now_datetime() + timedelta(days=7)

            q_terms = QualityReturnTerms(
                mrid=mrid,
                return_allowed=terms_data.get(
                    "return_allowed", data.get("return_allowed", True)
                ),
                replacement_allowed=terms_data.get(
                    "replacement_allowed", data.get("replacement_allowed", True)
                ),
                replacement_days_limit=terms_data.get("replacement_days_limit")
                or terms_data.get("return_days_limit")
                or data.get("return_days_limit"),
                fault_tolerance_percentage=terms_data.get("fault_tolerance_percentage")
                or terms_data.get("fault_tolerance_pct")
                or data.get("fault_tolerance_pct"),
                transport_cost_responsibility=resp_enum,
                vendor_transport_percentage=terms_data.get(
                    "vendor_transport_percentage"
                ),
                company_transport_percentage=terms_data.get(
                    "company_transport_percentage"
                ),
                mode_of_transportation=terms_data.get("mode_of_transportation")
                or data.get("mode_of_transportation"),
                status="Pending",
                approval_token=token,
                token_expires_at=expires_at,
            )
            db.session.add(q_terms)

        # Adding entry to Amount Bifurcation Table
        amount_bifurcation_data = data["amount_bifurcation"]
        for item in amount_bifurcation_data:
            amount_bifurcation = AmountBifurcation(
                mrid=mrid, amount=item["amount"], month=item["amount_month"]
            )
            db.session.add(amount_bifurcation)

        # Adding entry to Delivery Timeline Table
        delivery_timeline_data = data.get("delivery_timeline") or []
        for idx, item in enumerate(delivery_timeline_data):
            tl_sku = item.get("sku")
            tl_skuid = sku_lookup_map.get(tl_sku) or item.get("skuid")
            if not tl_skuid and tl_sku:
                prod = Product.query.filter_by(sku=tl_sku).first()
                if prod:
                    tl_skuid = prod.id
            if (
                tl_skuid
                and item.get("delivery_date")
                and item.get("quantity") is not None
            ):
                db.session.add(
                    MRDeliveryTimeline(
                        mrid=mrid,
                        skuid=tl_skuid,
                        delivery_label=item.get("delivery_label")
                        or f"Delivery {idx + 1}",
                        delivery_date=item.get("delivery_date"),
                        quantity=float(item.get("quantity") or 0),
                    )
                )

        # Adding entry to Payment Timeline Table
        payment_timeline_data = (
            data.get("payment_timeline") or data.get("payment_timelines") or []
        )
        for idx, item in enumerate(payment_timeline_data):
            if item.get("payment_date") and item.get("amount") is not None:
                db.session.add(
                    MRPaymentTimeline(
                        mrid=mrid,
                        payment_label=item.get("payment_label") or f"Payment {idx + 1}",
                        payment_date=item.get("payment_date"),
                        amount=float(item.get("amount") or 0),
                        credit_days=item.get("credit_days"),
                        linked_delivery_label=item.get("linked_delivery_label"),
                    )
                )

        # Prepare email data while processing SKU Bifurcation
        email_sku_data = {
            "skuData": [],
            "uomData": [],
            "rateData": [],
            "qtyData": [],
            "amountBeforeTaxData": [],
            "sgstData": [],
            "cgstData": [],
            "igstData": [],
            "amountData": [],
        }
        pr_update_list = []
        for item in sku_bifurcation_data:
            sku = item["sku"]
            skuid = sku_lookup_map.get(sku)  # Use the efficient lookup
            prid = item.get("prid")
            rfqid = item.get("rfqid")

            tax = item["tax"]
            pr_line_item_id = item.get("pr_line_item_id")
            if prid and rfqid and skuid and pr_line_item_id:
                pr_update_list.append(pr_line_item_id)

            # Populate email data
            email_sku_data["skuData"].append(sku)
            email_sku_data["uomData"].append(item["uom"])
            email_sku_data["rateData"].append(item["rate"])
            email_sku_data["qtyData"].append(item["qty"])
            email_sku_data["amountBeforeTaxData"].append(item["amount_before_tax"])
            email_sku_data["amountData"].append(item["amount_after_tax"])

            amount_before = float(item.get("amount_before_tax", 0))
            amount_after = float(item.get("amount_after_tax", 0))
            tax_amount = max(0.0, amount_after - amount_before)

            if purchase_state.lower() == "different":
                igst_str = (
                    f"IGST - {format_number(float(tax))}% (₹{format_number(float(tax_amount))})"
                    if tax > 0
                    else "0%"
                )
                email_sku_data["igstData"].append(igst_str)
                email_sku_data["cgstData"].append("")
                email_sku_data["sgstData"].append("")
            else:
                half_tax = tax / 2
                half_amount = tax_amount / 2
                if half_tax > 0:
                    sgst_str = f"SGST - {format_number(half_tax)}% (₹{format_number(half_amount)}) + CGST - {format_number(half_tax)}% (₹{format_number(half_amount)}) = ₹{format_number(tax_amount)}"
                else:
                    sgst_str = "0%"

                email_sku_data["sgstData"].append(sgst_str)
                email_sku_data["cgstData"].append("")
                email_sku_data["igstData"].append("")

            # Create database object
            sku_bifurcation = SkuBifurcation(
                mrid=mrid,
                skuid=skuid,
                rate=item["rate"],
                qty=item["qty"],
                tax=tax,
                comparative_statement=item["comparative_statement"],
                remarks=item.get("remarks"),
            )
            db.session.add(sku_bifurcation)

            if skuid and vendor_code_db.id:
                preferred_vendor_query = text(
                    """
                    INSERT INTO product_preferred_vendors (product_id, vendor_id)
                    VALUES (:product_id, :vendor_id)
                    ON CONFLICT (product_id, vendor_id) DO NOTHING
                    """
                )
                db.session.execute(
                    preferred_vendor_query,
                    {"product_id": skuid, "vendor_id": vendor_code_db.id},
                )

        # --- UPDATE SKU_PR_BIFURCATION WITH MRID ---
        for pr_line_item_id in pr_update_list:
            db.session.execute(
                text(
                    """
                    UPDATE sku_pr_bifurcation
                    SET mrid = :mrid
                    WHERE id = :line_item_id
                """
                ),
                {"mrid": mrid, "line_item_id": pr_line_item_id},
            )

        # Flush once after ALL sku_pr_bifurcation updates
        db.session.flush()

        # --- CHECK PR COMPLETION ---
        pr_rows = []

        if pr_update_list:
            pr_rows = (
                db.session.query(
                    SkuPRBifurcation.id, SkuPRBifurcation.prid, SkuPRBifurcation.remarks
                )
                .filter(SkuPRBifurcation.id.in_(pr_update_list))
                .all()
            )

        pr_remarks_map = {
            row.id: {"prid": row.prid, "remarks": row.remarks or "-"} for row in pr_rows
        }

        pr_ids = list({row.prid for row in pr_rows})

        # if pr_ids:
        #     status_map = PR.get_mr_status_for_prs(pr_ids)

        #     for prid, is_done in status_map.items():
        #         if is_done:
        #             db.session.execute(
        #                 text(
        #                     """
        #                     UPDATE pr
        #                     SET is_new = FALSE
        #                     WHERE id = :prid
        #                 """
        #                 ),
        #                 {"prid": prid},
        #             )

        # Prepare email data while processing Extra Charges
        email_extra_charges_data = {
            "extraChargesData": [],
            "extraChargesRemarksData": [],
            "sgstExtraCharges": [],
            "cgstExtraCharges": [],
            "igstExtraCharges": [],
            "extraChargesAmount": [],
        }

        extra_charges_bifurcation_data = data["extra_charges_bifurcation"]
        for item in extra_charges_bifurcation_data:
            amount = int(item["extra_charges"])
            if amount > 0:
                tax = item["tax"]

                # Populate email data
                email_extra_charges_data["extraChargesData"].append(amount)
                email_extra_charges_data["extraChargesRemarksData"].append(
                    item["extra_charges_remarks"]
                )
                email_extra_charges_data["extraChargesAmount"].append(
                    item["extra_charges_amount"]
                )

                amount_before = float(item.get("extra_charges", 0))
                amount_after = float(item.get("extra_charges_amount", 0))
                tax_amount = max(0.0, amount_after - amount_before)

                if purchase_state.lower() == "different":
                    igst_str = (
                        f"IGST - {format_number(float(tax))}% (₹{format_number(float(tax_amount))})"
                        if tax > 0
                        else "0%"
                    )
                    email_extra_charges_data["igstExtraCharges"].append(igst_str)
                    email_extra_charges_data["sgstExtraCharges"].append("")
                    email_extra_charges_data["cgstExtraCharges"].append("")
                else:
                    half_tax = tax / 2
                    half_amount = tax_amount / 2
                    if half_tax > 0:
                        sgst_str = f"SGST - {format_number(half_tax)}% (₹{format_number(half_amount)}) + CGST - {format_number(half_tax)}% (₹{format_number(half_amount)}) = ₹{format_number(tax_amount)}"
                    else:
                        sgst_str = "0%"

                    email_extra_charges_data["sgstExtraCharges"].append(sgst_str)
                    email_extra_charges_data["cgstExtraCharges"].append("")
                    email_extra_charges_data["igstExtraCharges"].append("")

                # Create database object
                extra_charges_bifurcation = ExtraChargesBifurcation(
                    mrid=mrid,
                    amount=amount,
                    tax=tax,
                    remarks=item["extra_charges_remarks"],
                )
                db.session.add(extra_charges_bifurcation)

        is_advance = data.get("is_advance", False)
        advance_list = data.get("advance_bifurcation", [])
        if is_advance and advance_list:
            total_percentage = 0
            total_advance_amount = 0

            for adv in advance_list:
                unit = adv["unit_type"]
                value = adv.get("value", 0)
                calc = adv.get("calculated_amount", 0)

                # 1. Validate single percentage
                if unit == "Percentage":
                    if value < 0 or value > 100:
                        return APIResponse.respond(
                            {
                                "message": f"Invalid percentage {value}%. Must be between 0–100."
                            },
                            400,
                        )
                    total_percentage += value

                # 2. Validate fixed amount
                if unit == "Amount":
                    if calc < 0:
                        return APIResponse.respond(
                            {"message": "Advance amount cannot be negative."},
                            400,
                        )

                # Count towards total advance amount
                total_advance_amount += calc

            # 3. Combined percentage > 100 → reject
            if total_percentage > 100:
                return APIResponse.respond(
                    {
                        "message": f"Combined percentage cannot exceed 100%. "
                        f"Current total = {total_percentage}%"
                    },
                    400,
                )

            # 4. Total advance exceeds PO total → reject
            if total_advance_amount > total_amount:
                return APIResponse.respond(
                    {
                        "message": f"Total advance amount ({total_advance_amount}) "
                        f"cannot exceed total PO amount ({total_amount})."
                    },
                    400,
                )

        if is_advance and advance_list:
            for adv in advance_list:
                db.session.add(
                    POAdvance(
                        mr_id=mrid,
                        unit_type=adv["unit_type"],
                        value=adv.get("value", 0),
                        due_date=adv["due_date"],
                        calculated_amount=adv["calculated_amount"],
                    )
                )

        db.session.commit()

        email_pr_remarks = []

        for item in sku_bifurcation_data:
            line_item_id = item.get("pr_line_item_id")

            if line_item_id and line_item_id in pr_remarks_map:
                email_pr_remarks.append(pr_remarks_map[line_item_id])
            else:
                email_pr_remarks.append({"prid": item.get("prid"), "remarks": "-"})

        print(email_pr_remarks, "get the pr remarks")

        # --- THREADING FOR EMAIL ---
        # Consolidate all email arguments into a dictionary
        email_args = {
            "mrid": mrid,
            "mrowner": mrowner,
            "mremail": mremail,
            "mrdate": get_view_date(get_today_date()),
            "mrdetails": details,
            "grn": grn,
            "vendorcode": vendor_code_fk,
            "poduedate": get_view_date(po_due_date),
            **email_sku_data,  # Unpack the sku data dictionary
            "extraCharges": email_extra_charges_data["extraChargesData"],
            "extraChargesRemarks": email_extra_charges_data["extraChargesRemarksData"],
            "sgstExtraCharges": email_extra_charges_data["sgstExtraCharges"],
            "cgstExtraCharges": email_extra_charges_data["cgstExtraCharges"],
            "igstExtraCharges": email_extra_charges_data["igstExtraCharges"],
            "extraChargesAmount": email_extra_charges_data["extraChargesAmount"],
            "grossTotal": total_amount,
            "mrtype": type_fk,
            "departmentName": department_fk,
            "reason": reason_fk,
            "location": location_fk,
            "paymentTerms": payment_terms,
            "prRemarks": email_pr_remarks,
        }

        # Start the email sending in a background thread
        thread = threading.Thread(
            target=send_mr_email_in_background,
            # args=(current_app),  # Pass the app context
            kwargs=email_args,
        )
        thread.start()
        # task_queue.enqueue(send_mr_email_in_background, **email_args)

        # Notify assigned Vendor Coordinator
        if vendor_coordinator_id:
            coord_thread = threading.Thread(
                target=send_vendor_coordinator_email_in_background,
                args=(mrid,),
            )
            coord_thread.start()

        logging.info(
            f"Successfully created MR with ID: {mrid}. Email sending initiated in background."
        )

        # Invalidate the cache for MR lists
        cache.delete("all_mrs")
        cache.delete("new_mrs")

        return APIResponse.respond(mr_schema.dump(mr), 200)

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([7], allowed_users=[270, 294])
def edit(user_id, user_role):
    """Edit an existing MR."""
    data = request.get_json()
    mrid = int(data["id"])

    mr = MR.get_by_id(mrid)
    if not mr:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist."}, 204
        )
    if user_role != 7 and user_id not in [270, 294]:
        return APIResponse.respond(
            {"message": "You are not authorized to edit this MR."}, 403
        )

    if "vendor_code" in data and data["vendor_code"] is not None:
        vendor_code_val = data["vendor_code"]
        if isinstance(vendor_code_val, int) or (
            isinstance(vendor_code_val, str) and str(vendor_code_val).isdigit()
        ):
            vendor_code_db = User.get_by_id(int(vendor_code_val))
        else:
            vendor_code_db = User.get_by_name(str(vendor_code_val))
        if vendor_code_db:
            data["vendor_code"] = vendor_code_db.id

    if "type" in data and data["type"] is not None:
        type_val = data["type"]
        if isinstance(type_val, int) or (
            isinstance(type_val, str) and str(type_val).isdigit()
        ):
            type_db = MRType.get_by_id(int(type_val))
        else:
            type_db = MRType.get_by_name(str(type_val))
        if type_db:
            data["type"] = type_db.id

    if "department" in data and data["department"] is not None:
        dept_val = data["department"]
        if isinstance(dept_val, int) or (
            isinstance(dept_val, str) and str(dept_val).isdigit()
        ):
            department_db = MRDepartment.get_by_id(int(dept_val))
        else:
            department_db = MRDepartment.get_by_name(str(dept_val))
        if department_db:
            data["department"] = department_db.id

    if "reason" in data and data["reason"] is not None:
        reason_val = data["reason"]
        if isinstance(reason_val, int) or (
            isinstance(reason_val, str) and str(reason_val).isdigit()
        ):
            reason_db = MRReason.get_by_id(int(reason_val))
        else:
            reason_db = MRReason.get_by_name(str(reason_val))
        if reason_db:
            data["reason"] = reason_db.id

    if "location" in data and data["location"] is not None:
        loc_val = data["location"]
        if isinstance(loc_val, int) or (
            isinstance(loc_val, str) and str(loc_val).isdigit()
        ):
            location_db = MRLocation.get_by_id(int(loc_val))
        else:
            location_db = MRLocation.get_by_name(str(loc_val))
        if location_db:
            data["location"] = location_db.id

    terms_data = data.pop("quality_return_terms", None)
    delivery_timeline_data = data.pop("delivery_timeline", None)
    if "delivery_timelines" in data:
        if delivery_timeline_data is None:
            delivery_timeline_data = data.pop("delivery_timelines")
        else:
            data.pop("delivery_timelines")

    payment_timeline_data = data.pop("payment_timeline", None)
    if "payment_timelines" in data:
        if payment_timeline_data is None:
            payment_timeline_data = data.pop("payment_timelines")
        else:
            data.pop("payment_timelines")

    # Extract and flatten logistic_details into top-level MR columns
    logistic_data = data.pop("logistic_details", None)
    if logistic_data:
        lcb_raw = (logistic_data.get("logistic_cost_bearer") or "").upper()
        if lcb_raw in ["VENDOR", "COMPANY", "SPLIT"]:
            data["logistic_cost_bearer"] = lcb_raw
        lvp = logistic_data.get("logistic_vendor_percentage")
        lcp = logistic_data.get("logistic_company_percentage")
        lmt = logistic_data.get("logistic_mode_of_transport")
        if lvp is not None:
            data["logistic_vendor_percentage"] = float(lvp)
        if lcp is not None:
            data["logistic_company_percentage"] = float(lcp)
        if lmt is not None:
            data["logistic_mode_of_transport"] = lmt

    apply_quality_terms = data.get("apply_quality_return_terms")
    if apply_quality_terms is None and "has_quality_return_terms" in data:
        apply_quality_terms = data.get("has_quality_return_terms")
        data["apply_quality_return_terms"] = apply_quality_terms

    if "has_quality_return_terms" in data:
        data.pop("has_quality_return_terms")

    # Filter only valid columns belonging to MR model to update
    valid_mr_columns = {c.name for c in MR.__table__.columns}
    immutable_columns = {
        "id",
        "owner",
        "date",
        "created_at",
        "created_by",
        "mr_review_date",
        "mr_review_by",
        "po_created_date",
        "po_created_by",
        "po_review_date",
        "po_review_by",
        "po_approved_date",
        "po_approved_by",
        "po_released_date",
        "po_released_by",
        "po_drive_id",
        "material_out_challan_drive_id",
    }
    old_coord = mr.vendor_coordinator
    mr_update_dict = {
        k: v
        for k, v in data.items()
        if k in valid_mr_columns and k not in immutable_columns
    }
    mr_update_dict["updated_by"] = user_id
    try:
        if mr_update_dict:
            mr_update = update(MR).where(MR.id == mrid).values(mr_update_dict)
            db.session.execute(mr_update)

        if delivery_timeline_data is not None:
            MRDeliveryTimeline.query.filter(MRDeliveryTimeline.mrid == mrid).delete(
                synchronize_session=False
            )
            for idx, item in enumerate(delivery_timeline_data):
                tl_sku = item.get("sku")
                tl_skuid = item.get("skuid")
                if not tl_skuid and tl_sku:
                    prod = Product.query.filter_by(sku=tl_sku).first()
                    if prod:
                        tl_skuid = prod.id
                if (
                    tl_skuid
                    and item.get("delivery_date")
                    and item.get("quantity") is not None
                ):
                    db.session.add(
                        MRDeliveryTimeline(
                            mrid=mrid,
                            skuid=tl_skuid,
                            delivery_label=item.get("delivery_label")
                            or f"Delivery {idx + 1}",
                            delivery_date=item.get("delivery_date"),
                            quantity=float(item.get("quantity") or 0),
                        )
                    )

        if payment_timeline_data is not None:
            # Validate Payment Timeline total against Total PO Amount
            target_total = mr.total_amount
            if payment_timeline_data and target_total and float(target_total) > 0:
                total_payment_scheduled = sum(
                    float(item.get("amount") or 0) for item in payment_timeline_data
                )
                if (
                    round(total_payment_scheduled, 2)
                    > round(float(target_total), 2) + 0.01
                ):
                    return APIResponse.respond(
                        {
                            "message": f"Total scheduled payment (₹{total_payment_scheduled:,.2f}) cannot exceed the total PO amount (₹{float(target_total):,.2f})."
                        },
                        400,
                    )

            MRPaymentTimeline.query.filter(MRPaymentTimeline.mrid == mrid).delete(
                synchronize_session=False
            )
            for idx, item in enumerate(payment_timeline_data):
                if item.get("payment_date") and item.get("amount") is not None:
                    db.session.add(
                        MRPaymentTimeline(
                            mrid=mrid,
                            payment_label=item.get("payment_label")
                            or f"Payment {idx + 1}",
                            payment_date=item.get("payment_date"),
                            amount=float(item.get("amount") or 0),
                            credit_days=item.get("credit_days"),
                            linked_delivery_label=item.get("linked_delivery_label"),
                        )
                    )

        if apply_quality_terms:
            if terms_data is None:
                terms_data = {}
            raw_resp = (
                terms_data.get("transport_cost_responsibility")
                or data.get("transport_cost_bearer")
                or ""
            ).upper()
            resp_enum = None
            if raw_resp in ["VENDOR", "COMPANY", "SPLIT"]:
                resp_enum = TransportCostResponsibilityEnum[raw_resp]

            existing_terms = QualityReturnTerms.get_by_mrid(mrid)
            renew_requested = data.get("renew_vendor_link", False) or terms_data.get(
                "renew_vendor_link", False
            )
            if existing_terms:
                existing_terms.return_allowed = terms_data.get(
                    "return_allowed", existing_terms.return_allowed
                )
                existing_terms.replacement_allowed = terms_data.get(
                    "replacement_allowed", existing_terms.replacement_allowed
                )
                existing_terms.replacement_days_limit = (
                    terms_data.get("replacement_days_limit")
                    or terms_data.get("return_days_limit")
                    or existing_terms.replacement_days_limit
                )
                existing_terms.fault_tolerance_percentage = (
                    terms_data.get("fault_tolerance_percentage")
                    or terms_data.get("fault_tolerance_pct")
                    or existing_terms.fault_tolerance_percentage
                )
                if resp_enum:
                    existing_terms.transport_cost_responsibility = resp_enum
                existing_terms.vendor_transport_percentage = terms_data.get(
                    "vendor_transport_percentage",
                    existing_terms.vendor_transport_percentage,
                )
                existing_terms.company_transport_percentage = terms_data.get(
                    "company_transport_percentage",
                    existing_terms.company_transport_percentage,
                )
                existing_terms.mode_of_transportation = terms_data.get(
                    "mode_of_transportation",
                    getattr(existing_terms, "mode_of_transportation", None),
                )

                if not existing_terms.approval_token or renew_requested:
                    new_token = secrets.token_urlsafe(32)
                    existing_terms.approval_token = new_token
                    existing_terms.token_expires_at = (
                        get_ist_now_datetime() + timedelta(days=7)
                    )
                    existing_terms.status = "Pending"
            else:
                token = secrets.token_urlsafe(32)
                expires_at = get_ist_now_datetime() + timedelta(days=7)
                q_terms = QualityReturnTerms(
                    mrid=mrid,
                    return_allowed=terms_data.get("return_allowed", True),
                    replacement_allowed=terms_data.get("replacement_allowed", True),
                    replacement_days_limit=terms_data.get("replacement_days_limit")
                    or terms_data.get("return_days_limit"),
                    fault_tolerance_percentage=terms_data.get(
                        "fault_tolerance_percentage"
                    )
                    or terms_data.get("fault_tolerance_pct"),
                    transport_cost_responsibility=resp_enum,
                    vendor_transport_percentage=terms_data.get(
                        "vendor_transport_percentage"
                    ),
                    company_transport_percentage=terms_data.get(
                        "company_transport_percentage"
                    ),
                    mode_of_transportation=terms_data.get("mode_of_transportation"),
                    status="Pending",
                    approval_token=token,
                    token_expires_at=expires_at,
                )
                db.session.add(q_terms)
        else:
            QualityReturnTerms.query.filter(QualityReturnTerms.mrid == mrid).delete()

        db.session.commit()

        # If vendor_coordinator was assigned or updated on an MR without PO, notify them
        if (
            "vendor_coordinator" in mr_update_dict
            and mr_update_dict["vendor_coordinator"]
        ):
            try:
                new_coord_id = int(mr_update_dict["vendor_coordinator"])
                if new_coord_id != old_coord and not mr.po_number:
                    threading.Thread(
                        target=send_vendor_coordinator_email_in_background,
                        args=(mrid,),
                    ).start()
            except Exception as mail_err:
                logging.warning(
                    f"Failed to dispatch vendor coordinator email on edit: {mail_err}"
                )

        # Invalidate the cache for MR lists and the specific MR
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/mr-review/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def mr_review(user_id, user_role, mrid):
    """Review the give MR."""
    if not MR.get_by_id(mrid):
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist."}, 204
        )

    try:
        mr_review_query = (
            update(MR)
            .where(MR.id == mrid)
            .values(
                {
                    "mr_review_by": user_id,
                    "mr_review_date": get_ist_now_datetime(),
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(mr_review_query)
        db.session.commit()

        # Invalidate the cache for MR lists and the specific MR
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/po-create/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def po_create(user_id, user_role, mrid):
    """Create a PO of an existing MR.

    Only the PO Number is required. jobwork_out_order_no and
    material_out_challan_no fields are no longer collected at PO creation
    time — the material-issue annex is automatically appended to the PO PDF
    at the PO upload (release) stage for Job Work type MRs.
    """
    data = request.get_json()
    print("po_data::", data)
    po_number = data.get("po_number")

    mr_db = MR.get_by_id(mrid)

    if not mr_db:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist"}, 204
        )
    if not mr_db.mr_review_date:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} is not yet reviewed"}, 403
        )

    if not mr_db.vendor_coordinator_review_date:
        return APIResponse.respond(
            {
                "message": f"PO cannot be created for MR #{mrid}: Vendor Coordinator Review must be completed first (Quality terms, delivery schedule, and payment timeline)."
            },
            400,
        )

    # 🆕 Prevent duplicate PO numbers across different MRs
    if po_number:
        po_number = str(po_number).strip()
        existing_mr = MR.query.filter(MR.po_number == po_number, MR.id != mrid).first()
        if existing_mr:
            return APIResponse.respond(
                {
                    "message": f"PO number '{po_number}' already assigned to PO #{existing_mr.id}."
                },
                400,
            )

    try:
        update_values = {
            "po_number": po_number,
            "po_created_date": get_ist_now_datetime(),
            "po_created_by": user_id,
            "updated_by": user_id,
        }
        po_create_query = update(MR).where(MR.id == mrid).values(update_values)
        db.session.execute(po_create_query)
        db.session.commit()

        # Invalidate the cache for MR lists and the specific MR
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/<int:mrid>/timeline-skus", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def get_mr_timeline_skus(user_id, user_role, mrid):
    """Fetches candidate SKUs for delivery timeline.
    For Job Work type MRs: fetches items from job_work and jobwork_plan_items tables.
    For standard MRs: fetches items from sku_bifurcation.
    """
    try:
        mr = MR.get_by_id(mrid)
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found"}, 404)

        mr_type = MRType.get_by_id(mr.type) if mr.type else None
        is_job_work = False
        if mr_type and "job work" in (mr_type.name or "").lower():
            is_job_work = True

        skus = []
        seen_skus = set()

        if is_job_work:
            from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem
            from core.models.procurement.job_work import JobWork

            pr_bifs = SkuPRBifurcation.query.filter_by(mrid=mrid).all()
            pr_ids = list({b.prid for b in pr_bifs if b.prid})

            if pr_ids:
                # 1. JobWork table items
                jw_items = JobWork.query.filter(JobWork.prid.in_(pr_ids)).all()
                for jw in jw_items:
                    prod = Product.query.filter_by(id=jw.skuid).first()
                    sku_key = (jw.skuid, jw.process_type or "")
                    if sku_key not in seen_skus and prod:
                        seen_skus.add(sku_key)
                        img_url = None
                        if prod.image_url:
                            try:
                                img_url = get_sas_url(prod.image_url, is_image=True)
                            except Exception:
                                img_url = prod.image_url
                        bif = SkuBifurcation.get_by_mrid_skuid(mrid, prod.id)
                        rate = float(bif.rate if bif and bif.rate is not None else (jw.Vendor_rate or 0))
                        tax = float(bif.tax if bif and bif.tax is not None else 0)
                        skus.append(
                            {
                                "skuid": prod.id,
                                "sku": prod.sku,
                                "name": prod.name,
                                "qty": float(jw.qty or 0),
                                "rate": rate,
                                "tax": tax,
                                "process_type": jw.process_type,
                                "image_url": img_url,
                                "source": "job_work",
                            }
                        )

                # 2. JobWorkPlanItem table items
                plans = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
                for plan in plans:
                    for item in plan.items:
                        prod = Product.query.filter_by(id=item.sku_id).first()
                        sku_key = (item.sku_id, item.process_type or "")
                        if sku_key not in seen_skus and prod:
                            seen_skus.add(sku_key)
                            img_url = None
                            if prod.image_url:
                                try:
                                    img_url = get_sas_url(prod.image_url, is_image=True)
                                except Exception:
                                    img_url = prod.image_url
                            bif = SkuBifurcation.get_by_mrid_skuid(mrid, prod.id)
                            rate = float(bif.rate if bif and bif.rate is not None else (item.vendor_rate or 0))
                            tax = float(bif.tax if bif and bif.tax is not None else 0)
                            skus.append(
                                {
                                    "skuid": prod.id,
                                    "sku": prod.sku,
                                    "name": prod.name,
                                    "qty": float(item.qty or 0),
                                    "rate": rate,
                                    "tax": tax,
                                    "process_type": item.process_type,
                                    "image_url": img_url,
                                    "source": "jobwork_plan_items",
                                }
                            )

        # Fallback to SkuBifurcation if not Job Work or if no Job Work records found
        if not skus:
            bifurcations = SkuBifurcation.get_by_mrid(mrid)
            for bif in bifurcations:
                prod = Product.query.filter_by(id=bif.skuid).first()
                if prod and prod.id not in seen_skus:
                    seen_skus.add(prod.id)
                    img_url = None
                    if prod.image_url:
                        try:
                            img_url = get_sas_url(prod.image_url, is_image=True)
                        except Exception:
                            img_url = prod.image_url
                    skus.append(
                        {
                            "skuid": prod.id,
                            "sku": prod.sku,
                            "name": prod.name,
                            "qty": float(bif.qty or 0),
                            "rate": float(bif.rate or 0),
                            "tax": float(bif.tax or 0),
                            "process_type": None,
                            "image_url": img_url,
                            "source": "sku_bifurcation",
                        }
                    )

        return APIResponse.respond(
            {
                "mrid": mrid,
                "is_job_work": is_job_work,
                "skus": skus,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route(
    "/vendor-coordinator-review/<int:mrid>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def vendor_coordinator_review(user_id, user_role, mrid):
    """Save Quality Terms, Delivery Timeline, and Payment Timeline by Vendor Coordinator."""
    try:
        mr = MR.get_by_id(mrid)
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found"}, 404)

        data = request.get_json() or {}

        # 1. Logistic Details (stored on MR, optional)
        logistic_data = data.get("logistic_details") or {}
        has_log_key = "logistic_details" in data

        mode_val = (
            logistic_data.get("logistic_mode_of_transport")
            if has_log_key and "logistic_mode_of_transport" in logistic_data
            else data.get("logistic_mode_of_transport")
        )
        bearer_val = (
            logistic_data.get("logistic_cost_bearer")
            if has_log_key and "logistic_cost_bearer" in logistic_data
            else data.get("logistic_cost_bearer")
        )
        vendor_pct_val = (
            logistic_data.get("logistic_vendor_percentage")
            if has_log_key and "logistic_vendor_percentage" in logistic_data
            else data.get("logistic_vendor_percentage")
        )
        company_pct_val = (
            logistic_data.get("logistic_company_percentage")
            if has_log_key and "logistic_company_percentage" in logistic_data
            else data.get("logistic_company_percentage")
        )

        if mode_val is not None:
            mr.logistic_mode_of_transport = str(mode_val).strip() if mode_val else None
        if bearer_val is not None:
            raw_b = str(bearer_val).strip().upper() if bearer_val else None
            mr.logistic_cost_bearer = raw_b if raw_b in ["VENDOR", "COMPANY", "SPLIT"] else None
        if vendor_pct_val is not None:
            mr.logistic_vendor_percentage = (
                float(vendor_pct_val)
                if vendor_pct_val != "" and vendor_pct_val is not None
                else None
            )
        if company_pct_val is not None:
            mr.logistic_company_percentage = (
                float(company_pct_val)
                if company_pct_val != "" and company_pct_val is not None
                else None
            )

        # 2. Quality Terms
        apply_quality_terms = data.get("apply_quality_return_terms", False)
        mr.apply_quality_return_terms = bool(apply_quality_terms)

        if apply_quality_terms:
            terms_data = data.get("quality_return_terms") or {}
            raw_resp = (
                terms_data.get("transport_cost_responsibility")
                or mr.logistic_cost_bearer
                or ""
            ).upper()
            resp_enum = None
            if raw_resp in ["VENDOR", "COMPANY", "SPLIT"]:
                resp_enum = TransportCostResponsibilityEnum[raw_resp]
                mr.logistic_cost_bearer = raw_resp
                mr.logistic_vendor_percentage = (
                    terms_data.get("vendor_transport_percentage")
                    if terms_data.get("vendor_transport_percentage") is not None
                    else mr.logistic_vendor_percentage
                )
                mr.logistic_company_percentage = (
                    terms_data.get("company_transport_percentage")
                    if terms_data.get("company_transport_percentage") is not None
                    else mr.logistic_company_percentage
                )
            mode_of_trans = (
                terms_data.get("mode_of_transportation")
                or mr.logistic_mode_of_transport
            )
            if mode_of_trans:
                mr.logistic_mode_of_transport = mode_of_trans

            existing_terms = QualityReturnTerms.get_by_mrid(mrid)
            if existing_terms:
                existing_terms.return_allowed = terms_data.get("return_allowed", True)
                existing_terms.replacement_allowed = terms_data.get(
                    "replacement_allowed", True
                )
                existing_terms.replacement_days_limit = terms_data.get(
                    "replacement_days_limit"
                )
                existing_terms.fault_tolerance_percentage = terms_data.get(
                    "fault_tolerance_percentage"
                )
                existing_terms.transport_cost_responsibility = resp_enum
                existing_terms.vendor_transport_percentage = (
                    mr.logistic_vendor_percentage
                )
                existing_terms.company_transport_percentage = (
                    mr.logistic_company_percentage
                )
                existing_terms.mode_of_transportation = mr.logistic_mode_of_transport
            else:
                token = secrets.token_urlsafe(32)
                expires_at = get_ist_now_datetime() + timedelta(days=7)
                q_terms = QualityReturnTerms(
                    mrid=mrid,
                    return_allowed=terms_data.get("return_allowed", True),
                    replacement_allowed=terms_data.get("replacement_allowed", True),
                    replacement_days_limit=terms_data.get("replacement_days_limit"),
                    fault_tolerance_percentage=terms_data.get(
                        "fault_tolerance_percentage"
                    ),
                    transport_cost_responsibility=resp_enum,
                    vendor_transport_percentage=terms_data.get(
                        "vendor_transport_percentage"
                    ),
                    company_transport_percentage=terms_data.get(
                        "company_transport_percentage"
                    ),
                    mode_of_transportation=terms_data.get("mode_of_transportation"),
                    status="Pending",
                    approval_token=token,
                    token_expires_at=expires_at,
                )
                db.session.add(q_terms)

        # 2. Delivery Timeline (replace existing)
        delivery_items = data.get("delivery_timeline") or []
        MRDeliveryTimeline.query.filter_by(mrid=mrid).delete()
        for idx, item in enumerate(delivery_items):
            skuid = item.get("skuid")
            if not skuid and item.get("sku"):
                prod = Product.query.filter_by(sku=item.get("sku")).first()
                if prod:
                    skuid = prod.id
            if skuid and item.get("delivery_date") and item.get("quantity") is not None:
                db.session.add(
                    MRDeliveryTimeline(
                        mrid=mrid,
                        skuid=skuid,
                        delivery_label=item.get("delivery_label")
                        or f"{mrid}/delivery 1",
                        delivery_date=item.get("delivery_date"),
                        quantity=float(item.get("quantity") or 0),
                    )
                )

        # 3. Payment Timeline (replace existing)
        payment_items = data.get("payment_timeline") or []
        MRPaymentTimeline.query.filter_by(mrid=mrid).delete()
        has_advance = False
        for idx, item in enumerate(payment_items):
            if item.get("payment_date") and item.get("amount") is not None:
                lbl = item.get("payment_label") or f"Payment {idx + 1}"
                if "advance" in str(lbl).lower():
                    has_advance = True
                db.session.add(
                    MRPaymentTimeline(
                        mrid=mrid,
                        payment_label=lbl,
                        payment_date=item.get("payment_date"),
                        amount=float(item.get("amount") or 0),
                        credit_days=item.get("credit_days"),
                        linked_delivery_label=item.get("linked_delivery_label"),
                    )
                )
        if has_advance:
            mr.is_advance = True

        # 0. Optional Vendor Coordinator Assignment (for retrofitting existing MRs without coordinator)
        old_coordinator = mr.vendor_coordinator
        new_coordinator_param = data.get("vendor_coordinator")
        coordinator_changed = False
        if new_coordinator_param:
            try:
                new_coord_id = int(new_coordinator_param)
                if new_coord_id != old_coordinator:
                    mr.vendor_coordinator = new_coord_id
                    coordinator_changed = True
            except (ValueError, TypeError):
                pass

        # 4. Stamp Vendor Coordinator Review
        mr.vendor_coordinator_review_date = get_ist_now_datetime()
        mr.vendor_coordinator_review_by = user_id
        mr.updated_by = user_id

        db.session.commit()

        # If coordinator was assigned or changed and PO is not yet created, notify them
        if coordinator_changed and mr.vendor_coordinator and not mr.po_number:
            try:
                threading.Thread(
                    target=send_vendor_coordinator_email_in_background,
                    args=(mrid,),
                ).start()
            except Exception as mail_err:
                logging.warning(
                    f"Failed to dispatch vendor coordinator email: {mail_err}"
                )

        # Cache invalidation
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def get_vendor_overdue_pos(vendor_id, vendor_name, current_po_number=None):
    """
    Check if a vendor has any overdue open purchase orders.
    Returns a list of dicts with unique PO details.
    Uses revised_due_on if available, otherwise falls back to due_on.
    """
    today = dt_date.today()

    conditions = [OpenPurchaseOrder.is_open == True]

    # Effective due date: revised_due_on if set, else due_on
    effective_due = func.coalesce(
        OpenPurchaseOrder.revised_due_on, OpenPurchaseOrder.due_on
    )

    # Overdue condition: effective_due < today OR (effective_due is null and overdue has value)
    conditions.append(
        or_(
            effective_due < today,
            (effective_due.is_(None))
            & (OpenPurchaseOrder.overdue.isnot(None))
            & (OpenPurchaseOrder.overdue != ""),
        )
    )

    vendor_conditions = []
    if vendor_name:
        vendor_conditions.append(
            func.lower(func.trim(OpenPurchaseOrder.party_name))
            == vendor_name.strip().lower()
        )

    # Also match PO numbers created for this vendor_code in MR table
    if vendor_id:
        vendor_po_numbers = [
            p[0]
            for p in db.session.query(MR.po_number)
            .filter(MR.vendor_code == vendor_id, MR.po_number.isnot(None))
            .distinct()
            .all()
        ]
        if vendor_po_numbers:
            vendor_conditions.append(
                OpenPurchaseOrder.order_number.in_(vendor_po_numbers)
            )

    if not vendor_conditions:
        return []

    conditions.append(or_(*vendor_conditions))

    if current_po_number:
        conditions.append(OpenPurchaseOrder.order_number != current_po_number)

    overdue_records = OpenPurchaseOrder.query.filter(*conditions).all()

    # Group by order_number
    overdue_summary = {}
    for r in overdue_records:
        if r.order_number not in overdue_summary:
            effective_date = r.revised_due_on or r.due_on
            days = 0
            if effective_date:
                days = (today - effective_date).days
            overdue_summary[r.order_number] = {
                "order_number": r.order_number,
                "party_name": r.party_name,
                "original_due_on": r.due_on.strftime("%Y-%m-%d") if r.due_on else None,
                "revised_due_on": (
                    r.revised_due_on.strftime("%Y-%m-%d") if r.revised_due_on else None
                ),
                "due_on": (
                    effective_date.strftime("%Y-%m-%d") if effective_date else "N/A"
                ),
                "days_overdue": max(0, days),
                "items_summary": r.item_name or "",
                "balance_quantity": r.balance_quantity or 0,
            }
        else:
            existing = overdue_summary[r.order_number]
            if r.item_name and r.item_name not in existing["items_summary"]:
                existing["items_summary"] += f", {r.item_name}"
            existing["balance_quantity"] += r.balance_quantity or 0

    return list(overdue_summary.values())


@mr_resources.route("/po-review/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def po_review(user_id, user_role, mrid):
    """Review the PO of the existing MR."""
    mr_db = MR.get_by_id(mrid)

    if not mr_db:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist"}, 204
        )
    if not mr_db.po_created_date:
        return APIResponse.respond(
            {"message": f"PO of MR with ID {mrid} is not created"}, 403
        )

    # Check for force review parameter
    req_data = request.get_json(silent=True) or {}
    force = req_data.get("force", False)
    if not force:
        force = request.args.get("force", "").lower() in ["true", "1"]

    vendor = User.get_by_id(mr_db.vendor_code)
    vendor_name = vendor.name if vendor else None

    # Check if the vendor has overdue POs
    overdue_pos = get_vendor_overdue_pos(
        vendor_id=mr_db.vendor_code,
        vendor_name=vendor_name,
        current_po_number=mr_db.po_number,
    )

    can_force = user_id == 1 or user_role == 7

    if overdue_pos:
        if force:
            if not can_force:
                return APIResponse.respond(
                    {"message": "You are not authorized to force review this PO."},
                    403,
                )
        else:
            return APIResponse.respond(
                {
                    "status": "overdue_locked",
                    "message": f"Vendor '{vendor_name or 'Unknown'}' has {len(overdue_pos)} overdue Purchase Order(s). PO Review is locked.",
                    "vendor_name": vendor_name,
                    "overdue_pos": overdue_pos,
                    "can_force_review": can_force,
                },
                409,
            )

    try:
        po_review_query = (
            update(MR)
            .where(MR.id == mrid)
            .values(
                {
                    "po_review_date": get_ist_now_datetime(),
                    "po_review_by": user_id,
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(po_review_query)
        db.session.commit()

        # Invalidate the cache for MR lists and the specific MR
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        # Check high value PO threshold (>= 1,00,000) and trigger email
        if (
            mr_db.total_amount
            and mr_db.total_amount >= 100000
            and mr_db.po_approved_date is None
        ):
            thread = threading.Thread(
                target=send_po_review_high_value_email_in_background,
                kwargs={"mrid": mrid, "reviewer_id": user_id},
            )
            thread.start()

        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/po-approve/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 7])
def po_approve(user_id, user_role, mrid):
    """Approve the PO of an existing MR."""
    data = request.get_json()
    remarks = data["remarks"]
    mr_db = MR.get_by_id(mrid)

    if not mr_db:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist"}, 204
        )
    if not mr_db.po_review_date:
        return APIResponse.respond(
            {"message": f"PO of MR with ID {mrid} is not yet reviewed"}, 403
        )

    # Permission check based on total amount and PO type for Admin (role 1)
    if user_role == 7:
        pass  # Dev role has full approval permission
    elif user_role == 1:
        total_amount = float(mr_db.total_amount or 0)
        mr_type = MRType.get_by_id(mr_db.type)
        type_name = mr_type.name.lower() if mr_type and mr_type.name else ""
        is_marketing = (
            mr_db.type == 7 or "marketing" in type_name or "advertis" in type_name
        )

        if total_amount >= 100000:
            if user_id != 217:
                return APIResponse.respond(
                    {
                        "message": "Unauthorized: Total amount >= 1 Lakh requires approval by designated admin (User 217)"
                    },
                    403,
                )
        elif is_marketing:
            if user_id != 579:
                return APIResponse.respond(
                    {
                        "message": "Unauthorized: Marketing/Advertising PO < 1 Lakh requires approval by designated admin (User 579)"
                    },
                    403,
                )
        else:
            if user_id != 270:
                return APIResponse.respond(
                    {
                        "message": "Unauthorized: PO < 1 Lakh requires approval by designated admin (User 270)"
                    },
                    403,
                )
    else:
        return APIResponse.respond(
            {"message": "Unauthorized: You do not have permission to approve this PO"},
            403,
        )

    try:
        po_approve_query = (
            update(MR)
            .where(MR.id == mrid)
            .values(
                {
                    "po_approved_date": get_ist_now_datetime(),
                    "po_approved_by": user_id,
                    "remarks": remarks,
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(po_approve_query)
        advances = POAdvance.query.filter_by(mr_id=mrid).all()

        if advances:
            # -------------------------------------------------------
            # 2. Preload reusable fields
            # -------------------------------------------------------
            today_str = get_today_date()
            today = dt_date.fromisoformat(today_str)

            vendor = User.get_by_id(mr_db.vendor_code)
            vendor_name = vendor.name

            mr_type = MRType.get_by_id(mr_db.type)
            nature_of_expense = mr_type.name if mr_type else "Unknown"

            # -------------------------------------------------------
            # 3. Insert one payment record for each advance row
            # -------------------------------------------------------
            for adv in advances:

                # Calculate due_by_days
                due_by_days = None
                if adv.due_date < today:
                    try:
                        due_by_days = (today - adv.due_date).days
                    except Exception as err:
                        pass  # keep it None if calculation fails

                now_dt = get_ist_now_datetime()
                payment = Payment(
                    date=today_str,
                    ref_no=None,
                    po_number=mr_db.po_number,
                    party_name=vendor_name,
                    nature_of_expense=nature_of_expense,
                    payment_type="Advance",
                    amount=adv.calculated_amount,
                    due_date=adv.due_date,
                    due_by_days=due_by_days,
                    status="Pending",
                    created_at=now_dt,
                )

                user = User.get_by_id(user_id)
                user_email = user.email if user else f"User {user_id}"
                payment.add_log(
                    "Advance payment created upon PO approval", user_email=user_email
                )

                db.session.add(payment)

        # Send PO approval email in a background thread
        email_args = {
            "mrid": mrid,
            "po_number": mr_db.po_number,
            "mremail": User.get_by_id(mr_db.owner).email,
            "vendor_code": User.get_by_id(mr_db.vendor_code).name,
        }
        thread = threading.Thread(
            target=send_po_approval_email_in_background,
            kwargs=email_args,
        )
        thread.start()

        db.session.commit()

        # Invalidate relevant caches
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")
        cache.delete(f"vendor_pos_{mr_db.vendor_code}")

        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


def delete_file_later(filepath, delay=60):
    """Delete file after a short delay."""

    def _delete():
        time.sleep(delay)
        try:
            if os.path.exists(filepath):
                os.remove(filepath)
                logging.info(f"Deleted file after delay: {filepath}")
        except Exception as e:
            logging.error(f"Error deleting file after delay: {e}")

    threading.Thread(target=_delete, daemon=True).start()


@mr_resources.route("/upload/<path:filename>")
def serve_pdf(filename):
    file_path = os.path.join("upload", filename)
    return send_file(
        file_path,
        as_attachment=True,
        download_name=filename,
        mimetype="application/pdf",
    )


@mr_resources.route("/po-upload/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def po_upload(user_id, user_role, mrid):
    """Upload PO of an Existing MR and send the PDF directly to the vendor."""
    force_submit = request.args.get("force", "false").lower() == "true"
    files = request.files

    if "file" not in files:
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = files["file"]
    if not file.filename.lower().endswith(".pdf"):
        return APIResponse.respond({"message": "Unsupported File Format"}, 400)

    mr = MR.get_by_id(mrid)
    job_work_type = db.session.query(MRType).filter(MRType.name == "Job Work").first()

    if not mr:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist."}, 404
        )

    # For Job Work POs: Ensure materials for all plan items are marked as 'Final Issued'.
    # Legacy Job Work MRs/PRs (created before the JobWorkPlan feature) have no linked
    # JobWorkPlan — these are allowed to upload PO directly with no gate check.
    if job_work_type and mr.type == job_work_type.id:
        from core.models.Worker.JobWorkPlan import JobWorkPlan, MaterialIssueStatusEnum

        _pr_links = (
            db.session.query(SkuPRBifurcation.prid)
            .filter(SkuPRBifurcation.mrid == mrid)
            .distinct()
            .all()
        )
        _pr_ids = [row.prid for row in _pr_links if row.prid]
        if _pr_ids:
            _plans = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(_pr_ids)).all()

            if not _plans:
                # No JobWorkPlan linked — legacy MR, skip the gate entirely.
                logging.info(
                    f"MR {mrid}: No JobWorkPlan linked (legacy Job Work MR). "
                    f"Skipping material-issued gate."
                )
            else:
                # JobWorkPlan exists — enforce material-issued check.
                for _p in _plans:
                    for _item in _p.items:
                        _status = getattr(_item, "material_issue_status", None)
                        _status_val = (
                            _status.value if hasattr(_status, "value") else str(_status)
                        )
                        if _status_val not in ["Final Issued", "Final_Issued"]:
                            _sku_str = (
                                _item.product.sku
                                if (_item.product and _item.product.sku)
                                else f"Item #{_item.id}"
                            )
                            return APIResponse.respond(
                                {
                                    "message": (
                                        f"Cannot upload PO: Raw material for SKU '{_sku_str}' "
                                        f"in Job Work Plan '{_p.plan_name}' is not marked as "
                                        f"'Final Issued'. Please final issue all materials before uploading PO."
                                    )
                                },
                                400,
                            )

    # Material Out Challan is no longer required for Job Work MRs.
    # The material-issue annex is appended to the PO PDF automatically from the JobWorkPlan.

    # Get vendor data to use for WhatsApp and email
    vendor_data = User.get_by_id(mr.vendor_code)
    vendor_name = vendor_data.name if vendor_data else "Vendor"
    vendor_phone_number = (
        str(vendor_data.phone_number).strip()
        if (vendor_data and vendor_data.phone_number)
        else None
    )

    po_number = mr.po_number.replace("/", "_") or "NA"
    descriptive_filename = f"{po_number}.pdf"

    # Create a unique, temporary local file path
    os.makedirs("upload", exist_ok=True)
    # unique_name = f"{uuid4().hex}.pdf"
    po_filepath = os.path.join("upload", descriptive_filename)
    challan_path = None
    if "challan_file" in files:
        challan_name = f"{mr.po_number.replace('/', '_')}_material_out.pdf"
        challan_path = os.path.join("upload", challan_name)
        files["challan_file"].save(challan_path)

    po_item_id = None
    challan_item_id = None
    try:
        # Save the uploaded file to the temporary path
        file.save(po_filepath)
        backend_public_url = f"{request.url_root}upload/{descriptive_filename}"
        pdf_po, pdf_vendor = extract_po_and_vendor_from_pdf(po_filepath)

        missing = []
        if not pdf_po:
            missing.append("po_number")
        if not pdf_vendor:
            missing.append("vendor_name")

        if missing:
            if not force_submit:
                return APIResponse.respond(
                    {
                        "status": "needs_confirmation",
                        "message": "Unable to confidently extract PO details from PDF.",
                        "missing_fields": missing,
                        "extracted": {
                            "po_number": pdf_po,
                            "vendor_name": pdf_vendor,
                        },
                        "expected": {
                            "po_number": mr.po_number,
                            "vendor_name": vendor_name,
                        },
                        "can_force_submit": user_role in [1, 7],
                    },
                    409,
                )

            if user_role not in [1, 7]:
                return APIResponse.respond(
                    {"message": "You are not authorized to force submit this PO."},
                    403,
                )

        # -------------------------
        # 2. Match checks
        # -------------------------
        confidence = is_extraction_confident(pdf_po, pdf_vendor)

        po_match = strict(pdf_po) == strict(mr.po_number)
        vendor_match = strict(pdf_vendor) == strict(vendor_name)

        partial_vendor_match = is_partial_vendor_match(pdf_vendor, vendor_name)

        # 3. Exact match → AUTO ACCEPT (confidence irrelevant)
        # -------------------------
        if po_match and vendor_match:
            pass  # continue to upload immediately

        # -------------------------
        # 4. Confident + complete mismatch → HARD BLOCK (Dev / Admin role override allowed)
        # -------------------------
        if (
            confidence
            and (not po_match or not vendor_match)
            and not partial_vendor_match
        ):
            if not force_submit:
                return APIResponse.respond(
                    {
                        "status": "blocked",
                        "message": "PO validation failed. Uploaded PO does not match MR.",
                        "errors": [
                            {
                                "field": "po_number",
                                "expected": mr.po_number,
                                "found": pdf_po,
                                "source": "Voucher No in PDF",
                            },
                            {
                                "field": "vendor_name",
                                "expected": vendor_name,
                                "found": pdf_vendor,
                                "source": "Supplier (Bill from) in PDF",
                            },
                        ],
                        "can_force_submit": user_role in [1, 7],
                    },
                    400,
                )

            if user_role not in [1, 7]:
                return APIResponse.respond(
                    {"message": "You are not authorized to force submit this PO."},
                    403,
                )

        # -------------------------
        # 5. Needs confirmation (ONLY if not exact match)
        # -------------------------
        if not po_match or not vendor_match:
            if not force_submit:
                return APIResponse.respond(
                    {
                        "status": "needs_confirmation",
                        "message": "PO could not be confidently validated. Manual confirmation required.",
                        "extracted": {
                            "po_number": pdf_po,
                            "vendor_name": pdf_vendor,
                        },
                        "expected": {
                            "po_number": mr.po_number,
                            "vendor_name": vendor_name,
                        },
                        "can_force_submit": user_role in [1, 7],
                    },
                    409,
                )

            if user_role not in [1, 7]:
                return APIResponse.respond(
                    {"message": "You are not authorized to force submit this PO."},
                    403,
                )
        # (Challan no longer required for Job Work force-submit)

        # ── Job Work annex: append material-issue table to PO PDF ─────────────
        # Only executed when PO type is "Job Work". Fetches the JobWorkPlan
        # linked to any PR associated with this MR, retrieves the issued
        # materials from jobwork_material_issues, generates a branded HTML
        # table, and appends it as an extra page to the temporary PO PDF
        # (po_filepath). The existing upload/email flow then picks up the
        # combined PDF transparently. All other PO types are completely unaffected.
        if mr.type == job_work_type.id:
            try:
                from core.models.Worker.JobWorkPlan import JobWorkPlan, JobWorkPlanItem
                from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
                from core.models.product.product import Product as _Product

                # Find PR IDs linked to this MR
                _pr_links = (
                    db.session.query(SkuPRBifurcation.prid)
                    .filter(SkuPRBifurcation.mrid == mrid)
                    .distinct()
                    .all()
                )
                _pr_ids = [row.prid for row in _pr_links if row.prid]

                _plan = None
                if _pr_ids:
                    _plan = JobWorkPlan.query.filter(
                        JobWorkPlan.pr_id.in_(_pr_ids)
                    ).first()

                if _plan:
                    _plan_name = _plan.plan_name or f"Plan #{_plan.id}"

                    # Fetch all plan items, map plan_item_id -> (master_sku_str, master_sku_name)
                    _plan_items = JobWorkPlanItem.query.filter_by(
                        plan_id=_plan.id
                    ).all()
                    _item_sku_map: dict = {}  # plan_item_id -> {sku, name}
                    for _pi in _plan_items:
                        if _pi.sku_id:
                            _pi_prod = _Product.query.filter_by(id=_pi.sku_id).first()
                            _item_sku_map[_pi.id] = {
                                "sku": (
                                    (
                                        _pi_prod.sku
                                        if _pi_prod and _pi_prod.sku
                                        else None
                                    )
                                    or f"Item #{_pi.id}"
                                ),
                                "name": (
                                    (
                                        _pi_prod.name
                                        if _pi_prod and _pi_prod.name
                                        else None
                                    )
                                    or ""
                                ),
                            }
                        else:
                            _item_sku_map[_pi.id] = {
                                "sku": f"Item #{_pi.id}",
                                "name": "",
                            }

                    # Fetch all material issues for this plan
                    _issues = (
                        db.session.query(JobWorkMaterialIssue)
                        .filter(JobWorkMaterialIssue.plan_id == _plan.id)
                        .all()
                    )

                    # Group issues by plan_item_id — one section per master SKU.
                    # OrderedDict preserves plan-item order.
                    from collections import OrderedDict as _OD

                    _sections_map: _OD = _OD()
                    for _issue in _issues:
                        _pid = _issue.plan_item_id
                        if _pid not in _sections_map:
                            _sections_map[_pid] = []
                        _comp_prod = _Product.query.filter(
                            _Product.sku == _issue.component_sku
                        ).first()
                        _uom = (
                            (
                                getattr(_comp_prod, "unit_of_measure", None)
                                or getattr(_comp_prod, "uom", None)
                                or getattr(_comp_prod, "unit", None)
                            )
                            if _comp_prod
                            else None
                        )
                        _sections_map[_pid].append(
                            {
                                "component_sku": _issue.component_sku,
                                "component_name": (
                                    (
                                        _comp_prod.name
                                        if _comp_prod and _comp_prod.name
                                        else None
                                    )
                                    or ""
                                ),
                                "issued_qty": _issue.issued_qty,
                                "uom": _uom,
                            }
                        )

                    _sku_sections = [
                        {
                            "master_sku": _item_sku_map.get(
                                _pid, {"sku": f"Item #{_pid}", "name": ""}
                            ).get("sku", f"Item #{_pid}"),
                            "master_sku_name": _item_sku_map.get(
                                _pid, {"sku": "", "name": ""}
                            ).get("name", ""),
                            "issue_rows": rows,
                        }
                        for _pid, rows in _sections_map.items()
                    ]

                    # If no issues at all, still show a section per plan item
                    if not _sku_sections:
                        _sku_sections = [
                            {
                                "master_sku": _item_sku_map.get(
                                    _pi.id, {"sku": f"Item #{_pi.id}", "name": ""}
                                ).get("sku", f"Item #{_pi.id}"),
                                "master_sku_name": _item_sku_map.get(
                                    _pi.id, {"sku": "", "name": ""}
                                ).get("name", ""),
                                "issue_rows": [],
                            }
                            for _pi in _plan_items
                        ]

                    logging.info(
                        f"[JobWork] MR #{mrid}: plan={_plan.id} '{_plan_name}', "
                        f"sku_sections={len(_sku_sections)}, "
                        f"total_issues={sum(len(s['issue_rows']) for s in _sku_sections)}"
                    )

                    # Generate HTML and append to PO PDF (in-place)
                    _html = generate_jobwork_material_html(_plan_name, _sku_sections)
                    append_jobwork_html_to_po_pdf(po_filepath, _html)
                    logging.info(
                        f"[JobWork] Successfully appended material-issue page "
                        f"to PO PDF for MR #{mrid}."
                    )
                else:
                    logging.warning(
                        f"[JobWork] MR #{mrid} is Job Work type but no "
                        f"linked JobWorkPlan found for PR IDs {_pr_ids}. "
                        f"Sending PO PDF without material-issue page."
                    )
            except Exception as _annex_err:
                # Non-fatal: log and continue — the PO should still go through
                logging.error(
                    f"[JobWork] Failed to append material-issue page "
                    f"to PO PDF for MR #{mrid}: {_annex_err}"
                )
        # ── End Job Work material-issue page ──────────────────────────────────

        # ── Delivery & Payment Schedule Annexure (when NO Quality Terms were set) ──
        # If Quality Terms are not set, check if MR has delivery/payment timelines.
        # If so, append the Schedule Annexure page to po_filepath before Azure upload.
        # SAFEGUARD: If neither timeline exists (legacy PO), po_filepath is returned
        # untouched. Any failure is non-fatal and logged.
        try:
            po_filepath = append_schedule_annexure_to_po_pdf(
                po_filepath=po_filepath,
                mr=mr,
                vendor_name=vendor_name,
            )
        except Exception as schedule_err:
            logging.error(
                f"[POScheduleAnnex] Error in append_schedule_annexure: {schedule_err}"
            )

        # 1. Upload File to Azure (canonical folders: mr/po_files, mr/challan_files)
        token = get_token()
        po_item_id = upload_file_by_id(
            access_token=token,
            folder_id="mr/po_files",
            file_path=po_filepath,
            file_name=descriptive_filename,
        )
        public_url = get_public_link(token, po_item_id)["link"]["webUrl"]

        # 2. Update your Database
        po_drive_id = public_url
        challan_drive_id = None
        # Challan upload removed — no longer required for Job Work.
        # The combined PO+material-issue PDF is uploaded as a single file above.

        update_data = {
            "po_drive_id": po_drive_id,
            "updated_by": user_id,
            "po_released_by": user_id,
            "po_released_date": get_ist_now_datetime(),
        }

        db.session.execute(update(MR).where(MR.id == mrid).values(update_data))

        # # 3. Trigger PO Release Mail (as a backup)
        # po_release_mail(
        #     mrid,
        #     mr.po_number,
        #     User.get_by_id(mr.owner).email,
        #     vendor_name,
        #     public_url,
        # )
        # email_args = {
        #     "mrid": mrid,
        #     "po_number": mr.po_number,
        #     "mremail": User.get_by_id(mr.owner).email,
        #     "vendor_code": User.get_by_id(mr.vendor_code).name,
        #     "public_url": public_url,
        # }
        # thread = threading.Thread(
        #     target=send_po_release_email_in_background,
        #     kwargs=email_args,
        # )
        # thread.start()

        pr_links = (
            db.session.query(SkuPRBifurcation.prid)
            .filter(SkuPRBifurcation.mrid == mrid)
            .distinct()
            .all()
        )
        pr_ids = [row.prid for row in pr_links]

        if pr_ids:
            # 2. Check the release status for these PRs
            # We use the method we discussed earlier to see if EVERY SKU in the PR has a PO Released
            release_status_map = PR.get_po_release_status_for_prs(pr_ids)

            for prid, is_released in release_status_map.items():
                if is_released:
                    # 3. If everything in the PR is released, mark PR as closed (is_new = False)
                    db.session.execute(
                        update(PR)
                        .where(PR.id == prid)
                        .values({"is_new": False, "updated_by": user_id})
                    )
                    logging.info(
                        f"PR {prid} automatically closed because all POs are released."
                    )

        db.session.commit()
        # db.session.refresh(mr)
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")
        cache.delete(f"vendor_pos_{mr.vendor_code}")

        challan_url = None
        # Challan no longer uploaded — challan_url stays None for all MR types.

        # 3. If Quality & Return Terms were set for this MR, resolve approval link
        approval_link = None
        q_terms = QualityReturnTerms.query.filter_by(mrid=mrid).first()
        if q_terms:
            # If token is missing (MR created before token generation was added), generate now
            if not q_terms.approval_token:
                print(
                    f"[QualityTermsWA] MR {mrid} — q_terms exists but token is NULL. Generating token now..."
                )
                new_token = secrets.token_urlsafe(32)
                q_terms.approval_token = new_token
                q_terms.token_expires_at = get_ist_now_datetime() + timedelta(days=7)
                db.session.add(q_terms)
                db.session.commit()
                print(f"[QualityTermsWA] MR {mrid} — Token generated and saved.")

            frontend_base = os.getenv(
                "FRONTEND_URL", "https://procure.hairdrama.in"
            ).rstrip("/")
            approval_link = f"{frontend_base}/vendor-terms/{q_terms.approval_token}"

        # Resolve public SAS URL for PO PDF
        sas_po_url = get_sas_url(public_url, is_image=False) if public_url else None

        # 3. Send email:
        #    If terms flow: send terms link only (no PO attachment; PO + terms sent after vendor accepts).
        #    If standard flow: attach PO PDF directly.
        email_args = {
            "mrid": mrid,
            "po_number": mr.po_number,
            "mremail": User.get_by_id(mr.owner).email,
            "vendor_code": vendor_name,
            "public_url": None if q_terms else sas_po_url,
            "challan_url": (
                get_sas_url(challan_url, is_image=False) if challan_url else None
            ),
            "is_job_work": (mr.type == job_work_type.id),
            "vendor_email": vendor_data.email,
            "po_filepath": None if q_terms else po_filepath,
            "challan_path": challan_path,
            "quality_terms_link": approval_link,
        }

        threading.Thread(
            target=send_po_release_email_in_background,
            kwargs=email_args,
        ).start()

        # 4. Send WhatsApp notification
        if q_terms and approval_link:
            print(
                f"[QualityTermsWA] Sending terms link for MR {mrid} → {vendor_name}, phone: {vendor_phone_number}"
            )
            print(f"[QualityTermsWA] Approval link: {approval_link}")
            send_quality_terms_approval_link(
                vendor_name=vendor_name,
                phone_number=vendor_phone_number,
                approval_link=approval_link,
                mrid=mrid,
                po_number=mr.po_number,
            )
        else:
            # Standard flow (no terms): Send the PO document message directly
            print(
                f"[PO Release WA] Sending PO document for MR {mrid} → {vendor_name}, phone: {vendor_phone_number}"
            )
            po_release_sms(
                name=vendor_name,
                phone_number=vendor_phone_number,
                public_url=sas_po_url or public_url,
                mrid=mrid,
            )

        return APIResponse.respond(mr_schema.dump(mr), 200)

    except Exception as e:
        # If any error occurs in the 'try' block, roll back the database changes
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)

    finally:
        # 5. Clean up: This block ALWAYS runs, ensuring the temp file is deleted
        # if os.path.exists(filepath):
        #     os.remove(filepath)
        delete_file_later(po_filepath, delay=120)
        if challan_path:
            delete_file_later(challan_path, delay=120)


# def get_days_diff(start_date, end_date):
#     if not start_date or not end_date:
#         return "N/A"
#     delta = (end_date - start_date).days
#     return f"{delta} days" if delta > 0 else "Same day"


@mr_resources.route(
    "/mr-vendor-informed/<int:mrid>", methods=["PATCH"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def update_vendor_informed(user_id, user_role, mrid):
    """
    Marks MR as vendor informed (TRUE) and UPSERTs OpenPurchaseOrder
    records for ALL SKUs atomically.
    """

    data = request.get_json() or {}
    remarks = data.get("remarks")
    actionable_date_str = data.get("actionable_date")

    try:
        # 1. Fetch MR
        mr = MR.get_by_id(mrid)
        if not mr:
            return APIResponse.respond(
                {"message": f"PO with ID {mrid} does not exist."}, 404
            )

        # 2. Mandatory validations (FAIL FAST)
        if not mr.po_number:
            return APIResponse.respond(
                {"message": "PO Number is missing on this PO."}, 400
            )

        # Quality terms must be Accepted or Rejected before vendor informed
        if mr.apply_quality_return_terms:
            q_terms = QualityReturnTerms.get_by_mrid(mrid)
            if not q_terms or q_terms.status not in [
                "Vendor Accepted",
                "Vendor Rejected",
            ]:
                curr_status = q_terms.status if q_terms else "Not Issued"
                return APIResponse.respond(
                    {
                        "message": f"Cannot confirm vendor informed: Quality & Return Terms status is '{curr_status}'. The vendor must Accept or Reject the terms first."
                    },
                    400,
                )

        sku_bifurcations = SkuBifurcation.get_by_mrid(mrid)
        if not sku_bifurcations:
            return APIResponse.respond({"message": "No SKUs found for this PO."}, 400)

        vendor = User.get_by_id(mr.vendor_code)
        if not vendor:
            return APIResponse.respond(
                {"message": "Vendor not found for this PO."}, 400
            )

        party_name = vendor.name

        # 3. Fetch all Products (NO SKIPS ALLOWED)
        skuid_list = list(dict.fromkeys(sku.skuid for sku in sku_bifurcations))
        product_records = Product.query.filter(Product.id.in_(skuid_list)).all()

        if len(product_records) != len(skuid_list):
            return APIResponse.respond(
                {"message": "Product mapping missing for one or more SKUs."}, 400
            )

        product_lookup = {p.id: p.sku for p in product_records}

        # 4. Update MR vendor_informed = TRUE
        db.session.execute(
            update(MR)
            .where(MR.id == mrid)
            .values(
                vendor_informed=True,
                vendor_informed_date=get_ist_now_datetime(),
                updated_by=user_id,
            )
        )

        # 5. UPSERT OpenPurchaseOrder for ALL SKUs
        for sku in sku_bifurcations:
            item_name = product_lookup[sku.skuid]
            order_number = mr.po_number

            open_po = OpenPurchaseOrder.get_by_order_number_and_item_name(
                order_number, item_name
            )

            if open_po:
                # Update only actionable_date
                if actionable_date_str:
                    open_po.actionable_date = actionable_date_str
                    db.session.add(open_po)
            else:
                ordered_qty = sku.qty
                rate = sku.rate

                db.session.add(
                    OpenPurchaseOrder(
                        order_number=order_number,
                        item_name=item_name,
                        date=mr.po_created_date,
                        party_name=party_name,
                        ordered_quantity=ordered_qty,
                        balance_quantity=ordered_qty,
                        rate=rate,
                        value=rate * ordered_qty,
                        due_on=mr.po_due_date,
                        is_open=True,
                        actionable_date=actionable_date_str,
                    )
                )

            # 6. Remarks (append-only history)
            if remarks:
                PurchaseOrderRemarks.create(order_number, item_name, remarks)

        # 7. Commit ONCE (atomic)
        db.session.commit()

        try:

            from core.models.procurement.job_work import JobWork
            from core.models.procurement.rfq import RFQ
            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
            from core.libs.helpers import send_warehouse_email
            from datetime import datetime

            def get_audit_info(uid):
                if uid:
                    u = User.get_by_id(uid)
                    return u.email if u else "Unknown"
                return "N/A"

            def get_days_diff(start, end):
                if not start or not end:
                    return 0
                if isinstance(start, str):
                    start = datetime.strptime(start, "%Y-%m-%d").date()
                if isinstance(end, str):
                    end = datetime.strptime(end, "%Y-%m-%d").date()
                return (end - start).days

            # -----------------------------
            # GET TRUE PRs LINKED TO THIS MR
            # -----------------------------
            bifurcations = SkuPRBifurcation.get_by_mrid(mrid)
            pr_ids = list(set([b.prid for b in bifurcations]))

            if not pr_ids:
                raise Exception(f"No PR linkage found for MR {mrid}")

            prs = PR.query.filter(PR.id.in_(pr_ids)).all()

            # -----------------------------
            # JOBWORK BOM CHECK
            # -----------------------------
            jobwork_map = {}
            jw_rows = JobWork.query.filter(JobWork.prid.in_(pr_ids)).all()

            for jw in jw_rows:
                jobwork_map.setdefault(jw.prid, []).append(jw.bom_data)

            # -----------------------------
            # RFQ DATE FETCH
            # -----------------------------
            rfq_date_map = {}

            rfq_rows = (
                db.session.query(SkuPRBifurcation.prid, RFQ.created_at)
                .join(RFQ, RFQ.id == SkuPRBifurcation.rfqid)
                .filter(SkuPRBifurcation.mrid == mrid)
                .all()
            )

            for prid, created_at in rfq_rows:
                if prid not in rfq_date_map:
                    rfq_date_map[prid] = created_at.date()

            # -----------------------------
            # REPORT BUILDER
            # -----------------------------
            report_data = []
            # recipients = ["shiva@hairdramacompany.com"]
            recipients = [
                "vivek.pawar@hairdramacompany.com",
                "abhishek.chavda@hairdramacompany.com",
                "bhavin.solanki@hairdramacompany.com",
                "bhaskar@hairdramacompany.com",
            ]

            for pr in prs:

                pr_owner = User.get_by_id(pr.owner)
                if pr_owner and pr_owner.email not in recipients:
                    recipients.append(pr_owner.email)

                rfq_date = rfq_date_map.get(pr.id)

                has_bom_issue = False
                if pr.id in jobwork_map:
                    for bom in jobwork_map[pr.id]:
                        if bom is None or bom == []:
                            has_bom_issue = True
                            break

                gap_review = get_days_diff(pr.date, pr.pr_reviewed_date)
                gap_approve = get_days_diff(pr.pr_reviewed_date, pr.pr_approved_date)
                gap_rfq = get_days_diff(pr.pr_approved_date, rfq_date)

                gap_mr_raise = get_days_diff(rfq_date, mr.date)
                gap_mr_review = get_days_diff(mr.date, mr.mr_review_date)

                gap_po_create = get_days_diff(mr.mr_review_date, mr.po_created_date)
                gap_po_review = get_days_diff(mr.po_created_date, mr.po_review_date)

                gap_po_approve = get_days_diff(mr.po_review_date, mr.po_approved_date)
                gap_release = get_days_diff(mr.po_approved_date, get_today_date())

                total_days = get_days_diff(pr.date, get_today_date())

                bom_flag = "⚠️ BOM ISSUE - REVIEW BLOCKED" if has_bom_issue else "OK"

                report_data.append(
                    {
                        "pr_id": pr.id,
                        "priority": pr.is_priority,
                        "bom_flag": bom_flag,
                        "total_days": total_days,
                        "details": [
                            {
                                "step": "PR Raised",
                                "who": get_audit_info(pr.owner),
                                "date": get_view_date(pr.date),
                                "gap": "-",
                            },
                            {
                                "step": "BOM Check",
                                "who": "System",
                                "date": "Pending" if has_bom_issue else "OK",
                                "gap": "BLOCKED" if has_bom_issue else "-",
                            },
                            {
                                "step": "PR Reviewed",
                                "who": get_audit_info(pr.pr_reviewed_by),
                                "date": get_view_timestamp(pr.pr_reviewed_date),
                                "gap": f"+{gap_review}d",
                            },
                            {
                                "step": "PR Approved",
                                "who": get_audit_info(pr.pr_approved_by),
                                "date": get_view_timestamp(pr.pr_approved_date),
                                "gap": f"+{gap_approve}d",
                            },
                            {
                                "step": "RFQ Raised",
                                "who": get_audit_info(RFQ.created_by),
                                "date": get_view_date(rfq_date),
                                "gap": f"+{gap_rfq}d",
                            },
                            {
                                "step": "MR Raised",
                                "who": get_audit_info(mr.created_by),
                                "date": get_view_date(mr.date),
                                "gap": f"+{gap_mr_raise}d",
                            },
                            {
                                "step": "MR Reviewed",
                                "who": get_audit_info(mr.mr_review_by),
                                "date": get_view_timestamp(mr.mr_review_date),
                                "gap": f"+{gap_mr_review}d",
                            },
                            {
                                "step": "PO Created",
                                "who": get_audit_info(mr.po_created_by),
                                "date": get_view_timestamp(mr.po_created_date),
                                "gap": f"+{gap_po_create}d",
                            },
                            {
                                "step": "PO Reviewed",
                                "who": get_audit_info(mr.po_review_by),
                                "date": get_view_timestamp(mr.po_review_date),
                                "gap": f"+{gap_po_review}d",
                            },
                            {
                                "step": "PO Approved",
                                "who": get_audit_info(mr.po_approved_by),
                                "date": get_view_timestamp(mr.po_approved_date),
                                "gap": f"+{gap_po_approve}d",
                            },
                            {
                                "step": "Vendor Released",
                                "who": get_audit_info(user_id),
                                "date": get_view_timestamp(get_ist_now_datetime()),
                                "gap": f"+{gap_release}d",
                            },
                        ],
                    }
                )

            # -----------------------------
            # HTML BUILD (Refined UI)
            # -----------------------------
            table_content = ""

            for pr_entry in report_data:
                # 1. Professional Priority Tag
                priority_tag = (
                    '<span style="background-color: #fee2e2; color: #dc2626; padding: 2px 8px; border-radius: 4px; font-weight: bold; font-size: 11px;">🔥 URGENT</span>'
                    if pr_entry["priority"]
                    else '<span style="background-color: #f1f5f9; color: #475569; padding: 2px 8px; border-radius: 4px; font-size: 11px;">Normal</span>'
                )

                # 2. BOM Status Color
                bom_color = "#dc2626" if "ISSUE" in pr_entry["bom_flag"] else "#1e293b"

                table_content += f"""
                <div style="margin-bottom: 35px; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background-color: #ffffff; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                    <div style="background: #f8fafc; padding: 15px; border-bottom: 1px solid #e2e8f0;">
                        <table width="100%" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                                <td style="font-size: 15px; color: #1e293b; font-family: sans-serif;">
                                    <b>PR #{pr_entry['pr_id']}</b> &nbsp; {priority_tag}
                                </td>
                                <td align="right" style="font-size: 13px; color: #64748b; font-family: sans-serif;">
                                    BOM: <b style="color:{bom_color};">{pr_entry['bom_flag']}</b> | TAT: <b style="color: #16a34a;">{pr_entry['total_days']} Days</b>
                                </td>
                            </tr>
                        </table>
                    </div>
                    <table width="100%" style="width:100%; border-collapse:collapse; font-size:13px; color: #334155; font-family: sans-serif;">
                        <thead>
                            <tr style="background:#f1f5f9; text-align:left;">
                                <th style="padding: 12px 15px; border-bottom: 2px solid #e2e8f0; color: #475569;">Stage</th>
                                <th style="padding: 12px 15px; border-bottom: 2px solid #e2e8f0; color: #475569;">Action By</th>
                                <th style="padding: 12px 15px; border-bottom: 2px solid #e2e8f0; color: #475569;">Date</th>
                                <th style="padding: 12px 15px; border-bottom: 2px solid #e2e8f0; color: #475569; text-align: center;">Gap</th>
                            </tr>
                        </thead>
                        <tbody>
                """

                for d in pr_entry["details"]:
                    # Highlight large gaps in red
                    gap_style = "color: #64748b;"
                    try:
                        num = int("".join(filter(str.isdigit, str(d["gap"]))))
                        if num > 2:
                            gap_style = "color: #ef4444; font-weight: bold;"
                    except:
                        pass

                    table_content += f"""
                            <tr>
                                <td style="padding: 12px 15px; border-bottom: 1px solid #f1f5f9; font-weight: 500; color: #1e293b;">{d['step']}</td>
                                <td style="padding: 12px 15px; border-bottom: 1px solid #f1f5f9; color: #475569;">{d['who']}</td>
                                <td style="padding: 12px 15px; border-bottom: 1px solid #f1f5f9; color: #64748b;">{d['date'] or 'N/A'}</td>
                                <td style="padding: 12px 15px; border-bottom: 1px solid #f1f5f9; text-align: center; {gap_style}">{d['gap']}</td>
                            </tr>
                    """
                table_content += "</tbody></table></div>"

            html_body = f"""
            <html>
            <body style="font-family: sans-serif; color:#1e293b; padding: 20px; background-color: #f9fafb;">
                <div style="max-width: 800px; margin: auto;">
                    <h2 style="color:#2563eb; margin-bottom: 10px;">Procurement Cycle Audit</h2>
                    <p style="font-size: 14px; color: #64748b; margin-bottom: 25px;">
                        PO Number: <b style="color: #1e293b;">{mr.po_number}</b> | Vendor: <b style="color: #1e293b;">{party_name}</b><br>
                        Release Date: <b style="color: #1e293b; margin-top:4px">{get_today_date()}</b>
                    </p>
                    {table_content}
                </div>
            </body>
            </html>
            """
            send_warehouse_email(
                subject=f"Full Audit: PO {mr.po_number} Workflow Complete",
                recipients=recipients,
                html=html_body,
            )

        except Exception as mail_e:
            print(f"Mail notification failed: {mail_e}")

        # 8. Cache invalidation
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        return APIResponse.respond(
            {"message": "Vendor informed and PO tracking updated successfully."},
            200,
        )

    except Exception as e:
        db.session.rollback()
        logging.error(f"Error updating vendor informed for MR ID {mrid}: {e}")
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/delete/<int:mrid>", methods=["DELETE"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def delete(user_id, user_role, mrid):
    """Delete an existing MR."""
    mr = MR.get_by_id(mrid)

    if not mr:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist."}, 403
        )

    try:
        sku_bifurcation = SkuBifurcation.get_by_mrid(mrid)
        # Get PRs directly using MRID (MUCH cleaner)
        pr_links = SkuPRBifurcation.query.filter_by(mrid=mrid).all()
        pr_ids = {item.prid for item in pr_links if item.prid}

        # Delete Extra Charges Bifurcation
        extra_charges_bifurcation = ExtraChargesBifurcation.get_by_mrid(mrid)
        if extra_charges_bifurcation:
            for item in extra_charges_bifurcation:
                db.session.delete(item)

        # Delete Amount Bifurcation
        amount_bifurcation = AmountBifurcation.get_by_mrid(mrid)
        for item in amount_bifurcation:
            db.session.delete(item)

        # Delete Delivery Timeline
        MRDeliveryTimeline.query.filter(MRDeliveryTimeline.mrid == mrid).delete()

        # Delete Payment Timeline
        MRPaymentTimeline.query.filter(MRPaymentTimeline.mrid == mrid).delete()

        # Delete SKU Bifurcation
        sku_bifurcation = SkuBifurcation.get_by_mrid(mrid)
        for item in sku_bifurcation:
            db.session.delete(item)
        if pr_ids:
            PR.query.filter(PR.id.in_(pr_ids)).update(
                {PR.is_new: True}, synchronize_session=False
            )
        db.session.commit()

        db.session.delete(mr)
        db.session.commit()

        # Invalidate the cache for MR lists and the specific MR
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        return APIResponse.respond(
            {"message": f"MR with {mrid} is deleted successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/po-download/<int:mrid>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def po_download(user_id, user_role, mrid):
    """Download Released PO."""
    try:
        po_drive_id = MR.query.filter(MR.id == mrid).first().po_drive_id
        from core.libs.azure_blob import get_sas_url

        po_download_link = get_sas_url(po_drive_id)
        print(po_download_link)
        return APIResponse.respond({"po_download_link": po_download_link}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route(
    "/challan-download/<int:mrid>", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def challan_download(user_id, user_role, mrid):
    """Download Material Out Challan for Job Work."""
    try:
        mr = MR.query.filter(MR.id == mrid).first()
        if not mr or not mr.material_out_challan_drive_id:
            return APIResponse.respond({"message": "Challan not found"}, 404)

        challan_drive_id = mr.material_out_challan_drive_id
        from core.libs.azure_blob import get_sas_url

        challan_download_link = get_sas_url(challan_drive_id)

        return APIResponse.respond(
            {"challan_download_link": challan_download_link}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route("/bulk-export", methods=["GET"], strict_slashes=False)
@require_api_key
def new_mr_bulk_export():
    """New MRs Bulk Download in CSV."""
    column_mapping = {
        "id": "ID",
        "total_amount": "Amount",
        "po_due_date": "PO Due Date",
        "po_number": "PO Number",
        "date": "MR Created Date",
        "mr_review_date": "MR Review Date",
        "po_created_date": "PO Created Date",
        "po_review_date": "PO Review Date",
        "po_approved_date": "PO Approved Date",
    }
    try:
        new_mrs = mrs_schema.dump(MR.get_new_mrs())
        df = pd.DataFrame(new_mrs)
        df_filtered = df[list(column_mapping.keys())]
        df_filtered = df_filtered.rename(columns=column_mapping)

        # Save to in-memory CSV
        csv_buffer = io.StringIO()
        df_filtered.to_csv(csv_buffer, index=False)
        csv_buffer.seek(0)

        # Create response
        response = make_response(csv_buffer.getvalue())
        response.headers["Content-Disposition"] = (
            f"attachment; filename=New_MRs_Data_{get_view_date(get_today_date())}.csv"
        )
        response.headers["Content-Type"] = "text/csv"
        return response
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


###purchase-order###
@mr_resources.route("/purchase-orders", methods=["GET"], strict_slashes=False)
@check_jwt
def list_all_purchase_orders(user_id, user_role):
    """List all POs."""
    cache_key = f"vendor_pos_{user_id}"
    cached_pos = cache.get(cache_key)
    if cached_pos:
        return APIResponse.respond(cached_pos, 200)

    try:
        po = MR.get_released_mrs_by_vendor_code(user_id)
        if not po:
            return APIResponse.respond({"message": "No PO in Database"}, 204)

        result = mrs_schema.dump(po)
        cache.set(cache_key, result, timeout=900)
        return APIResponse.respond(result, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route(
    "/purchase-order/download/<path:file_id>", methods=["GET"], strict_slashes=False
)
# @check_jwt
def download_po(file_id):
    try:
        request = get_drive_service().files().get_media(fileId=file_id)
        fh = io.BytesIO()
        downloader = MediaIoBaseDownload(fh, request)

        done = False
        while not done:
            status, done = downloader.next_chunk()

        fh.seek(0)
        return send_file(
            fh,
            mimetype="application/pdf",
            as_attachment=True,
            download_name="purchase_order.pdf",
        )
    except Exception as e:
        app.logger.exception(f"Failed to download file from Drive: {e}")
        return APIResponse.respond({"error": "File download failed"}, 500)


@mr_resources.route(
    "/vendor-terms-approval/<string:token>", methods=["GET"], strict_slashes=False
)
def get_vendor_terms_by_token(token):
    """Public endpoint to fetch Quality & Return Terms for a vendor approval link."""
    import traceback

    print(f"\n[VendorTermsGET] ===== Request received for token: {token[:10]}... =====")
    try:
        # Step 1: Lookup token in DB
        print(f"[VendorTermsGET] Step 1: Looking up token in DB...")
        q_terms = QualityReturnTerms.get_by_token(token)
        print(
            f"[VendorTermsGET] Step 1 result: q_terms={q_terms}, id={getattr(q_terms, 'id', None)}, mrid={getattr(q_terms, 'mrid', None)}"
        )

        if not q_terms:
            print(f"[VendorTermsGET] Token not found in DB → returning 404")
            return APIResponse.respond(
                {"message": "Invalid or non-existent vendor approval token."}, 404
            )

        # Step 2: Check expiry
        print(
            f"[VendorTermsGET] Step 2: Checking expiry. token_expires_at={q_terms.token_expires_at}"
        )
        now = get_ist_now_datetime()
        if q_terms.token_expires_at:
            exp = q_terms.token_expires_at
            if hasattr(exp, "tzinfo") and exp.tzinfo is not None:
                exp = exp.replace(tzinfo=None)
            print(f"[VendorTermsGET] now={now}, exp={exp}, expired={exp < now}")
            if exp < now:
                print(f"[VendorTermsGET] Token expired → returning 410")
                return APIResponse.respond(
                    {"message": "This vendor approval link has expired."}, 410
                )
        else:
            print(f"[VendorTermsGET] No expiry set — treating as non-expiring.")

        # Step 3: Fetch MR
        print(f"[VendorTermsGET] Step 3: Fetching MR id={q_terms.mrid}...")
        mr = MR.get_by_id(q_terms.mrid)
        print(
            f"[VendorTermsGET] Step 3 result: mr={mr}, po_number={getattr(mr, 'po_number', None)}"
        )
        if not mr:
            print(f"[VendorTermsGET] MR not found → returning 404")
            return APIResponse.respond({"message": "Linked MR not found."}, 404)

        # Step 4: Fetch vendor
        print(f"[VendorTermsGET] Step 4: Fetching vendor id={mr.vendor_code}...")
        vendor = User.get_by_id(mr.vendor_code)
        vendor_name = vendor.name if vendor else "Vendor"
        print(f"[VendorTermsGET] Step 4 result: vendor_name={vendor_name}")

        # Step 5: Fetch SKUs
        print(f"[VendorTermsGET] Step 5: Fetching SKU bifurcations for mrid={mr.id}...")
        from core.models.procurement.sku_bifurcation import SkuBifurcation
        from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
        from core.models.procurement.payment import POAdvance
        from core.models.procurement.amount_bifurcation import AmountBifurcation
        from core.models.product.product import Product
        from core.libs.azure_blob import get_sas_url

        sku_bifurcations = SkuBifurcation.get_by_mrid(mr.id)
        print(
            f"[VendorTermsGET] Step 5 result: {len(sku_bifurcations) if sku_bifurcations else 0} SKU bifurcations found"
        )
        skus_data = []
        prod_map = {}

        if sku_bifurcations:
            skuid_list = [sku.skuid for sku in sku_bifurcations]
            print(
                f"[VendorTermsGET] Step 5b: Fetching products for skuids={skuid_list}..."
            )
            products = Product.query.filter(Product.id.in_(skuid_list)).all()
            prod_map = {p.id: p for p in products}

            for sb in sku_bifurcations:
                prod = prod_map.get(sb.skuid)
                raw_image = (
                    (getattr(prod, "image_url", None) or getattr(prod, "image", None))
                    if prod
                    else None
                )
                sas_image = get_sas_url(raw_image, is_image=True) if raw_image else None

                rate_val = float(sb.rate) if sb.rate is not None else 0.0
                qty_val = float(sb.qty) if sb.qty is not None else 0.0
                tax_val = float(sb.tax) if sb.tax is not None else 0.0

                amount_before_tax = round(rate_val * qty_val, 2)
                amount_after_tax = round(amount_before_tax * (1 + (tax_val / 100.0)), 2)

                uom_val = (
                    (
                        getattr(prod, "unit_of_measure", None)
                        or getattr(prod, "uom", None)
                        or "Units"
                    )
                    if prod
                    else "Units"
                )

                skus_data.append(
                    {
                        "skuid": sb.skuid,
                        "sku": prod.sku if prod else f"SKU-{sb.skuid}",
                        "name": getattr(prod, "name", None)
                        or (prod.sku if prod else f"Product {sb.skuid}"),
                        "qty": qty_val,
                        "rate": rate_val,
                        "tax": tax_val,
                        "uom": uom_val,
                        "amount_before_tax": amount_before_tax,
                        "amount_after_tax": amount_after_tax,
                        "image_url": sas_image,
                    }
                )
        print(f"[VendorTermsGET] Step 5 complete: {len(skus_data)} SKUs built")

        # Step 5c: Fetch Delivery Timelines / Delivery Date
        timelines = MRDeliveryTimeline.get_by_mrid(mr.id)
        delivery_timelines_data = []
        delivery_date_display = None

        if timelines and len(timelines) > 0:
            for tl in timelines:
                tl_prod = prod_map.get(tl.skuid) if tl.skuid in prod_map else None
                delivery_timelines_data.append(
                    {
                        "id": tl.id,
                        "delivery_label": tl.delivery_label or "Delivery",
                        "delivery_date": (
                            tl.delivery_date.strftime("%b %d, %Y")
                            if tl.delivery_date
                            else None
                        ),
                        "quantity": (
                            float(tl.quantity) if tl.quantity is not None else 0.0
                        ),
                        "skuid": tl.skuid,
                        "sku": tl_prod.sku if tl_prod else f"SKU-{tl.skuid}",
                    }
                )
            valid_dates = [t.delivery_date for t in timelines if t.delivery_date]
            if valid_dates:
                min_date = min(valid_dates)
                max_date = max(valid_dates)
                if min_date == max_date:
                    delivery_date_display = min_date.strftime("%b %d, %Y")
                else:
                    delivery_date_display = f"{min_date.strftime('%b %d, %Y')} – {max_date.strftime('%b %d, %Y')} ({len(timelines)} deliveries)"

        if not delivery_date_display:
            if getattr(mr, "po_due_date", None):
                delivery_date_display = mr.po_due_date.strftime("%b %d, %Y")
            elif getattr(mr, "revised_po_due_date", None):
                delivery_date_display = mr.revised_po_due_date.strftime("%b %d, %Y")
            else:
                delivery_date_display = "To be scheduled"

        # Step 5d: Payment details (MR Payment Timeline, PO Advances & Amount Bifurcations)
        from core.models.procurement.extra_charges_bifurcation import (
            ExtraChargesBifurcation,
        )
        from core.models.procurement.mr_payment_timeline import MRPaymentTimeline

        payment_timelines = MRPaymentTimeline.get_by_mrid(mr.id) or []
        payment_timelines_data = [
            {
                "id": pt.id,
                "payment_label": pt.payment_label or "Payment",
                "payment_date": (
                    pt.payment_date.strftime("%b %d, %Y") if pt.payment_date else None
                ),
                "amount": float(pt.amount) if pt.amount is not None else 0.0,
                "credit_days": pt.credit_days,
                "linked_delivery_label": pt.linked_delivery_label,
            }
            for pt in payment_timelines
        ]

        extra_charges = ExtraChargesBifurcation.get_by_mrid(mr.id) or []
        extra_charges_data = [
            {
                "id": ec.id,
                "remarks": ec.remarks or "Extra Charge",
                "amount": float(ec.amount) if ec.amount is not None else 0.0,
                "tax": float(ec.tax) if ec.tax is not None else 0.0,
                "amount_after_tax": round(
                    float(ec.amount) * (1 + (float(ec.tax) / 100.0)), 2
                ),
            }
            for ec in extra_charges
        ]

        advances = (
            POAdvance.query.filter_by(mr_id=mr.id).all()
            if hasattr(POAdvance, "mr_id")
            else []
        )
        advances_data = [
            {
                "id": adv.id,
                "unit_type": str(adv.unit_type) if adv.unit_type else "Amount",
                "value": float(adv.value) if adv.value is not None else 0.0,
                "due_date": (
                    adv.due_date.strftime("%b %d, %Y") if adv.due_date else None
                ),
                "calculated_amount": (
                    float(adv.calculated_amount)
                    if adv.calculated_amount is not None
                    else 0.0
                ),
            }
            for adv in advances
        ]

        amount_bifs = AmountBifurcation.get_by_mrid(mr.id) or []
        amount_bifs_data = [
            {
                "id": ab.id,
                "amount": float(ab.amount) if ab.amount is not None else 0.0,
                "month": ab.month.strftime("%b %Y") if ab.month else None,
            }
            for ab in amount_bifs
        ]

        # Step 6: Build response
        print(f"[VendorTermsGET] Step 6: Building response dict...")
        print(
            f"[VendorTermsGET]   transport_cost_responsibility={q_terms.transport_cost_responsibility!r}"
        )

        q_resp_raw = (
            (
                q_terms.transport_cost_responsibility.value
                if hasattr(q_terms.transport_cost_responsibility, "value")
                else str(q_terms.transport_cost_responsibility or "")
            )
            if q_terms and getattr(q_terms, "transport_cost_responsibility", None)
            else None
        )

        logistic_cost_bearer = (
            q_resp_raw or getattr(mr, "logistic_cost_bearer", None) or "VENDOR"
        )
        logistic_mode = (
            (getattr(q_terms, "mode_of_transportation", None) if q_terms else None)
            or getattr(mr, "logistic_mode_of_transport", None)
            or "Road"
        )
        logistic_vendor_pct = (
            q_terms.vendor_transport_percentage
            if q_terms and q_terms.vendor_transport_percentage is not None
            else None
        ) or getattr(mr, "logistic_vendor_percentage", None)
        logistic_company_pct = (
            q_terms.company_transport_percentage
            if q_terms and q_terms.company_transport_percentage is not None
            else None
        ) or getattr(mr, "logistic_company_percentage", None)

        resp_data = {
            "mrid": mr.id,
            "po_number": mr.po_number or f"PO-REQ #{mr.id}",
            "vendor_name": vendor_name,
            "vendor_code": mr.vendor_code,
            "date_issued": mr.date.strftime("%b %d, %Y") if mr.date else None,
            "delivery_date": delivery_date_display,
            "delivery_timelines": delivery_timelines_data,
            "payment_timelines": payment_timelines_data,
            "extra_charges": extra_charges_data,
            "logistic_details": {
                "logistic_mode_of_transport": logistic_mode,
                "logistic_cost_bearer": logistic_cost_bearer,
                "logistic_vendor_percentage": (
                    float(logistic_vendor_pct)
                    if logistic_vendor_pct is not None
                    else None
                ),
                "logistic_company_percentage": (
                    float(logistic_company_pct)
                    if logistic_company_pct is not None
                    else None
                ),
            },
            "total_amount": (
                float(mr.total_amount) if mr.total_amount is not None else 0.0
            ),
            "payment_terms": mr.payment_terms or "Standard",
            "advances": advances_data,
            "has_advance": len(advances_data) > 0,
            "amount_bifurcations": amount_bifs_data,
            "status": q_terms.status or "Pending",
            "return_allowed": q_terms.return_allowed,
            "replacement_allowed": q_terms.replacement_allowed,
            "replacement_days_limit": q_terms.replacement_days_limit,
            "fault_tolerance_percentage": (
                float(q_terms.fault_tolerance_percentage)
                if q_terms.fault_tolerance_percentage is not None
                else None
            ),
            "transport_cost_responsibility": (
                q_terms.transport_cost_responsibility.value
                if hasattr(q_terms.transport_cost_responsibility, "value")
                else str(q_terms.transport_cost_responsibility or "")
            ),
            "vendor_transport_percentage": (
                float(q_terms.vendor_transport_percentage)
                if q_terms.vendor_transport_percentage is not None
                else None
            ),
            "company_transport_percentage": (
                float(q_terms.company_transport_percentage)
                if q_terms.company_transport_percentage is not None
                else None
            ),
            "mode_of_transportation": getattr(q_terms, "mode_of_transportation", None),
            "vendor_response_at": (
                q_terms.vendor_response_at.strftime("%b %d, %Y %I:%M %p")
                if q_terms.vendor_response_at
                else None
            ),
            "vendor_rejection_reason": q_terms.vendor_rejection_reason,
            "vendor_remarks": q_terms.vendor_remarks,
            "skus": skus_data,
        }
        print(f"[VendorTermsGET] Step 6 complete. Returning 200.")
        return APIResponse.respond(resp_data, 200)

    except Exception as e:
        print(f"[VendorTermsGET] !!!! EXCEPTION CAUGHT !!!!")
        print(f"[VendorTermsGET] Error type : {type(e).__name__}")
        print(f"[VendorTermsGET] Error message: {str(e)}")
        print(f"[VendorTermsGET] Full traceback:")
        traceback.print_exc()
        return HDCoError.server_error(rollback_db=False, error=e)


def _run_accepted_terms_pipeline(mrid_bg):
    """
    Background: generate terms PNG(s) → merge with PO PDF →
    upload to Azure → save path → send via WhatsApp & email.
    """
    temp_files = []
    try:
        with app.app_context():
            from core.models.procurement.mr import MR
            from core.models.procurement.quality_return_terms import (
                QualityReturnTerms,
            )
            from core.models.procurement.sku_bifurcation import (
                SkuBifurcation,
            )
            from core.models.product.product import Product
            from core.models.user.user import User
            from core.libs.azure_blob import (
                upload_file,
                get_sas_url as az_sas,
            )
            from sqlalchemy import update as sa_update

            mr_bg = MR.get_by_id(mrid_bg)
            if not mr_bg:
                logging.error(
                    f"[TermsAccept] MR {mrid_bg} not found in background."
                )
                return

            if not mr_bg.po_drive_id:
                logging.error(
                    f"[TermsAccept] MR {mrid_bg} has no po_drive_id — cannot build merged PDF."
                )
                return

            q_terms_bg = QualityReturnTerms.get_by_mrid(mrid_bg)
            if not q_terms_bg:
                logging.error(
                    f"[TermsAccept] No q_terms found for MR {mrid_bg}."
                )
                return

            vendor_bg = User.get_by_id(mr_bg.vendor_code)
            vendor_name_bg = vendor_bg.name if vendor_bg else "Vendor"
            vendor_phone_bg = (
                str(vendor_bg.phone_number).strip()
                if vendor_bg and vendor_bg.phone_number
                else None
            )
            vendor_email_bg = vendor_bg.email if vendor_bg else None
            owner_email_bg = (
                User.get_by_id(mr_bg.owner).email if mr_bg.owner else None
            )

            # Build comprehensive context for the terms page
            from core.models.procurement.sku_bifurcation import (
                SkuBifurcation,
            )
            from core.models.procurement.mr_delivery_timeline import (
                MRDeliveryTimeline,
            )
            from core.models.procurement.mr_payment_timeline import (
                MRPaymentTimeline,
            )
            from core.models.procurement.extra_charges_bifurcation import (
                ExtraChargesBifurcation,
            )
            from core.models.procurement.payment import POAdvance
            from core.models.product.product import Product

            skus_data_bg = []
            prod_map = {}
            try:
                sku_bifs = SkuBifurcation.get_by_mrid(mrid_bg)
                if sku_bifs:
                    sku_ids = [s.skuid for s in sku_bifs]
                    products = Product.query.filter(
                        Product.id.in_(sku_ids)
                    ).all()
                    prod_map = {p.id: p for p in products}
                    for sb in sku_bifs:
                        prod = prod_map.get(sb.skuid)
                        rate_val = (
                            float(sb.rate) if sb.rate is not None else 0.0
                        )
                        qty_val = (
                            float(sb.qty) if sb.qty is not None else 0.0
                        )
                        tax_val = (
                            float(sb.tax) if sb.tax is not None else 0.0
                        )
                        amt_before = round(rate_val * qty_val, 2)
                        amt_after = round(
                            amt_before * (1 + (tax_val / 100.0)), 2
                        )
                        uom_val = (
                            (
                                getattr(prod, "unit_of_measure", None)
                                or getattr(prod, "uom", None)
                                or "Units"
                            )
                            if prod
                            else "Units"
                        )
                        skus_data_bg.append(
                            {
                                "skuid": sb.skuid,
                                "sku": (
                                    prod.sku if prod else f"SKU-{sb.skuid}"
                                ),
                                "name": getattr(prod, "name", None)
                                or (
                                    prod.sku
                                    if prod
                                    else f"Product {sb.skuid}"
                                ),
                                "qty": qty_val,
                                "rate": rate_val,
                                "tax": tax_val,
                                "uom": uom_val,
                                "amount_before_tax": amt_before,
                                "amount_after_tax": amt_after,
                            }
                        )
            except Exception as sku_err:
                logging.warning(
                    f"[TermsAccept] SKU fetch failed for MR {mrid_bg}: {sku_err}"
                )

            # Delivery timelines & date
            delivery_timelines_data = []
            delivery_date_display = None
            try:
                timelines = MRDeliveryTimeline.get_by_mrid(mrid_bg) or []
                for tl in timelines:
                    tl_prod = (
                        prod_map.get(tl.skuid)
                        if tl.skuid in prod_map
                        else None
                    )
                    delivery_timelines_data.append(
                        {
                            "id": tl.id,
                            "delivery_label": tl.delivery_label
                            or "Delivery",
                            "delivery_date": (
                                tl.delivery_date.strftime("%b %d, %Y")
                                if tl.delivery_date
                                else None
                            ),
                            "quantity": (
                                float(tl.quantity)
                                if tl.quantity is not None
                                else 0.0
                            ),
                            "skuid": tl.skuid,
                            "sku": (
                                tl_prod.sku
                                if tl_prod
                                else f"SKU-{tl.skuid}"
                            ),
                        }
                    )
                valid_dates = [
                    t.delivery_date for t in timelines if t.delivery_date
                ]
                if valid_dates:
                    min_date = min(valid_dates)
                    max_date = max(valid_dates)
                    if min_date == max_date:
                        delivery_date_display = min_date.strftime(
                            "%b %d, %Y"
                        )
                    else:
                        delivery_date_display = f"{min_date.strftime('%b %d, %Y')} – {max_date.strftime('%b %d, %Y')}"
            except Exception as dt_err:
                logging.warning(
                    f"[TermsAccept] Delivery timelines fetch failed for MR {mrid_bg}: {dt_err}"
                )

            if not delivery_date_display:
                if getattr(mr_bg, "po_due_date", None):
                    delivery_date_display = mr_bg.po_due_date.strftime(
                        "%b %d, %Y"
                    )
                elif getattr(mr_bg, "revised_po_due_date", None):
                    delivery_date_display = (
                        mr_bg.revised_po_due_date.strftime("%b %d, %Y")
                    )
                else:
                    delivery_date_display = "To be scheduled"

            # Payment timelines & Extra charges & Advances
            payment_timelines_data = []
            try:
                pts = MRPaymentTimeline.get_by_mrid(mrid_bg) or []
                payment_timelines_data = [
                    {
                        "id": pt.id,
                        "payment_label": pt.payment_label or "Payment",
                        "payment_date": (
                            pt.payment_date.strftime("%b %d, %Y")
                            if pt.payment_date
                            else None
                        ),
                        "amount": (
                            float(pt.amount)
                            if pt.amount is not None
                            else 0.0
                        ),
                        "credit_days": pt.credit_days,
                        "linked_delivery_label": pt.linked_delivery_label,
                    }
                    for pt in pts
                ]
            except Exception as pt_err:
                logging.warning(
                    f"[TermsAccept] Payment timelines fetch failed for MR {mrid_bg}: {pt_err}"
                )

            extra_charges_data = []
            try:
                ecs = ExtraChargesBifurcation.get_by_mrid(mrid_bg) or []
                extra_charges_data = [
                    {
                        "id": ec.id,
                        "remarks": ec.remarks or "Extra Charge",
                        "amount": (
                            float(ec.amount)
                            if ec.amount is not None
                            else 0.0
                        ),
                        "tax": float(ec.tax) if ec.tax is not None else 0.0,
                        "amount_after_tax": round(
                            float(ec.amount)
                            * (1 + (float(ec.tax) / 100.0)),
                            2,
                        ),
                    }
                    for ec in ecs
                ]
            except Exception as ec_err:
                logging.warning(
                    f"[TermsAccept] Extra charges fetch failed for MR {mrid_bg}: {ec_err}"
                )

            advances_data = []
            try:
                advs = (
                    POAdvance.query.filter_by(mr_id=mrid_bg).all()
                    if hasattr(POAdvance, "mr_id")
                    else []
                )
                advances_data = [
                    {
                        "id": adv.id,
                        "unit_type": (
                            str(adv.unit_type)
                            if adv.unit_type
                            else "Amount"
                        ),
                        "value": (
                            float(adv.value)
                            if adv.value is not None
                            else 0.0
                        ),
                        "due_date": (
                            adv.due_date.strftime("%b %d, %Y")
                            if adv.due_date
                            else None
                        ),
                        "calculated_amount": (
                            float(adv.calculated_amount)
                            if adv.calculated_amount is not None
                            else 0.0
                        ),
                    }
                    for adv in advs
                ]
            except Exception as adv_err:
                logging.warning(
                    f"[TermsAccept] Advances fetch failed for MR {mrid_bg}: {adv_err}"
                )

            date_issued = (
                mr_bg.date.strftime("%b %d, %Y")
                if getattr(mr_bg, "date", None)
                else None
            )

            extra_context_bg = {
                "vendor_code": mr_bg.vendor_code,
                "date_issued": date_issued,
                "delivery_date": delivery_date_display,
                "delivery_timelines": delivery_timelines_data,
                "payment_timelines": payment_timelines_data,
                "extra_charges": extra_charges_data,
                "advances": advances_data,
                "payment_terms": mr_bg.payment_terms or "Standard",
                "total_amount": (
                    float(mr_bg.total_amount)
                    if mr_bg.total_amount is not None
                    else 0.0
                ),
                "logistic_mode_of_transport": getattr(
                    mr_bg, "logistic_mode_of_transport", None
                ),
                "logistic_cost_bearer": getattr(
                    mr_bg, "logistic_cost_bearer", None
                ),
                "logistic_vendor_percentage": getattr(
                    mr_bg, "logistic_vendor_percentage", None
                ),
                "logistic_company_percentage": getattr(
                    mr_bg, "logistic_company_percentage", None
                ),
            }

            # 1. Generate terms PNG(s)
            logging.info(
                f"[TermsAccept] Generating terms images for MR {mrid_bg}..."
            )
            image_paths = generate_terms_images(
                q_terms_bg,
                mr_bg,
                vendor_name_bg,
                skus_data_bg,
                **extra_context_bg,
            )
            temp_files.extend(image_paths)

            # 2. Merge with original PO PDF
            logging.info(
                f"[TermsAccept] Building merged PDF for MR {mrid_bg}..."
            )
            merged_pdf_path = build_accepted_terms_pdf(
                mr_bg.po_drive_id,
                image_paths,
                mr_bg.po_number,
            )
            temp_files.append(merged_pdf_path)

            # 3. Upload merged PDF to Azure
            safe_po = (
                (mr_bg.po_number or str(mrid_bg))
                .replace("/", "_")
                .replace("\\", "_")
            )
            blob_name = f"mr/po_files/{safe_po}_accepted_terms.pdf"
            upload_file(blob_name, merged_pdf_path)
            logging.info(
                f"[TermsAccept] Merged PDF uploaded to Azure: {blob_name}"
            )

            # 4. Save blob path to mr.accepted_terms_drive_id
            db.session.execute(
                sa_update(MR)
                .where(MR.id == mrid_bg)
                .values(accepted_terms_drive_id=blob_name)
            )
            db.session.commit()
            cache.delete(f"mr_{mrid_bg}")
            logging.info(
                f"[TermsAccept] Saved accepted_terms_drive_id for MR {mrid_bg}"
            )

            # 5. Generate public SAS URL for WhatsApp
            public_sas = az_sas(
                blob_name, expiry_hours=24 * 365
            )  # 1-year URL

            # 6. Send merged PDF via WhatsApp
            if vendor_phone_bg:
                send_accepted_terms_pdf(
                    name=vendor_name_bg,
                    phone_number=vendor_phone_bg,
                    public_url=public_sas,
                    mrid=mrid_bg,
                    filename=f"{safe_po}_accepted_terms.pdf",
                )
            else:
                logging.warning(
                    f"[TermsAccept] No phone for MR {mrid_bg} vendor — skipping WhatsApp."
                )

            # 7. Send merged PDF via Email
            send_accepted_terms_email(
                mrid=mrid_bg,
                po_number=mr_bg.po_number,
                vendor_name=vendor_name_bg,
                vendor_email=vendor_email_bg,
                mremail=owner_email_bg,
                merged_pdf_path=merged_pdf_path,
            )

    except Exception as bg_err:
        logging.error(
            f"[TermsAccept] Background pipeline failed for MR {mrid_bg}: {bg_err}",
            exc_info=True,
        )
        try:
            db.session.rollback()
        except Exception:
            pass
    finally:
        # Clean up all temp PNG/PDF files
        for fpath in temp_files:
            try:
                if fpath and os.path.exists(fpath):
                    os.remove(fpath)
            except OSError:
                pass




@mr_resources.route(
    "/vendor-terms-approval/<string:token>", methods=["POST"], strict_slashes=False
)
def respond_vendor_terms_by_token(token):
    """Public endpoint for vendors to ACCEPT or REJECT Quality & Return terms."""
    try:
        q_terms = QualityReturnTerms.get_by_token(token)
        if not q_terms:
            return APIResponse.respond(
                {"message": "Invalid or non-existent vendor approval token."}, 404
            )

        now = get_ist_now_datetime()
        if q_terms.token_expires_at and q_terms.token_expires_at < now:
            return APIResponse.respond(
                {"message": "This vendor approval link has expired."}, 410
            )

        req_data = request.get_json() or {}
        action = (req_data.get("action") or "").upper()
        rejection_reason = (req_data.get("rejection_reason") or "").strip()
        vendor_remarks = (req_data.get("vendor_remarks") or "").strip()

        if action not in ["ACCEPT", "REJECT"]:
            return APIResponse.respond(
                {"message": "Invalid action. Must be 'ACCEPT' or 'REJECT'."}, 400
            )

        if action == "ACCEPT":
            q_terms.status = "Vendor Accepted"
            q_terms.vendor_rejection_reason = None
        else:
            q_terms.status = "Vendor Rejected"
            q_terms.vendor_rejection_reason = rejection_reason or "Rejected by vendor"

        q_terms.vendor_response_at = now
        if vendor_remarks:
            q_terms.vendor_remarks = vendor_remarks

        db.session.commit()

        # Invalidate cache
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{q_terms.mrid}")

        # ── If vendor ACCEPTED — kick off the PDF merge & delivery pipeline ────
        if action == "ACCEPT":
            mrid_for_bg = q_terms.mrid

            threading.Thread(
                target=_run_accepted_terms_pipeline,
                args=(q_terms.mrid,),
                daemon=True,
            ).start()

        return APIResponse.respond(
            {
                "message": f"Quality terms {q_terms.status.lower()} successfully.",
                "status": q_terms.status,
                "vendor_response_at": now.strftime("%b %d, %Y %I:%M %p"),
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route(
    "/approve-terms-on-behalf/<int:mrid>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10])
def approve_terms_on_behalf(user_id, user_role, mrid):
    """
    Approve Quality & Return terms on behalf of the vendor.
    Allowed only for Bhavin Solanki (user_id=270), Abhishek Chawda (user_id=294),
    Veerendra Kumar (user_id=16), or Dev (user_role=7).
    """
    if user_id not in [270, 294, 16] and user_role != 7:
        return APIResponse.respond(
            {
                "message": "Only Bhavin Solanki (ID 270), Abhishek Chawda (ID 294), Veerendra Kumar (ID 16), or Dev (Role 7) can approve terms on behalf of the vendor."
            },
            403,
        )

    try:
        mr = MR.get_by_id(mrid)
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found."}, 404)

        q_terms = QualityReturnTerms.query.filter_by(mrid=mrid).first()
        if not q_terms:
            q_terms = QualityReturnTerms(
                mrid=mrid,
                return_allowed=True,
                replacement_allowed=True,
                mode_of_transportation=getattr(mr, "logistic_mode_of_transport", None),
            )
            db.session.add(q_terms)

        if not q_terms.approval_token:
            q_terms.approval_token = secrets.token_urlsafe(32)
            q_terms.token_expires_at = get_ist_now_datetime() + timedelta(days=7)

        now = get_ist_now_datetime()
        q_terms.status = "Vendor Accepted"
        q_terms.vendor_rejection_reason = None
        q_terms.vendor_response_at = now

        approver_name = (
            "Bhavin Solanki"
            if user_id == 270
            else "Abhishek Chawda"
            if user_id == 294
            else "Veerendra Kumar"
            if user_id == 16
            else f"Dev/Admin (User #{user_id})"
        )

        req_data = request.get_json() or {}
        custom_remarks = (req_data.get("remarks") or req_data.get("vendor_remarks") or "").strip()
        q_terms.vendor_remarks = custom_remarks or f"Approved on behalf of vendor by {approver_name}"

        db.session.commit()

        # Invalidate cache
        cache.delete("all_mrs")
        cache.delete("new_mrs")
        cache.delete(f"mr_{mrid}")

        # Kick off background pipeline if PO PDF is already available
        if mr.po_drive_id:
            threading.Thread(
                target=_run_accepted_terms_pipeline,
                args=(mrid,),
                daemon=True,
            ).start()

        return APIResponse.respond(
            {
                "message": f"Terms approved on behalf of vendor by {approver_name}.",
                "data": {
                    "mrid": mrid,
                    "status": q_terms.status,
                    "vendor_remarks": q_terms.vendor_remarks,
                    "vendor_response_at": get_view_timestamp(now),
                    "approved_by": approver_name,
                },
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


# ─────────────────────────────────────────────────────────────
#  Job Work Raw Material Issue Status & Reminder Email
# ─────────────────────────────────────────────────────────────
@mr_resources.route(
    "/<int:mrid>/jobwork-material-status", methods=["GET"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 4, 7, 10], allowed_users=[270, 294])
def get_jobwork_material_status(user_id, user_role, mrid):
    """
    Returns the Job Work plan details and raw material issue status for an MR.
    """
    try:
        from core.models.Worker.JobWorkPlan import JobWorkPlan
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.mr_type import MRType
        from core.models.procurement.mr_location import MRLocation

        mr = MR.get_by_id(mrid)
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found"}, 404)

        job_work_type = MRType.get_by_name("Job Work")
        is_job_work = bool(job_work_type and mr.type == job_work_type.id)

        pr_links = (
            db.session.query(SkuPRBifurcation.prid)
            .filter(SkuPRBifurcation.mrid == mrid)
            .distinct()
            .all()
        )
        pr_ids = [row.prid for row in pr_links if row.prid]

        plans = (
            JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
            if pr_ids
            else []
        )

        loc_name = "Ahmedabad"
        if mr.location:
            loc_obj = MRLocation.get_by_id(mr.location)
            if loc_obj and loc_obj.name:
                loc_name = loc_obj.name
        elif plans and plans[0].location:
            loc_name = plans[0].location

        is_delhi = "delhi" in loc_name.lower()
        if is_delhi:
            default_recipients = [
                "pankaj@hairdramacompany.com",
                "veerendra.kumar@hairdramacompany.com",
                "bhaskar@hairdramacompany.com",
            ]
        else:
            default_recipients = [
                "prahlad@hairdramacompany.com",
                "inv.ahmd@hairdramacompany.com",
                "bhuvi@hairdramacompany.com",
            ]

        sender = User.get_by_id(user_id)
        owner = User.get_by_id(mr.owner) if mr.owner else None
        default_cc = ["utsav@hairdramacompany.com"]
        if sender and sender.email:
            default_cc.append(sender.email)
        if owner and owner.email:
            default_cc.append(owner.email)
        default_cc = list(
            dict.fromkeys(
                [
                    c
                    for c in default_cc
                    if c and "@" in c and c not in default_recipients
                ]
            )
        )

        plans_data = []
        all_materials_final_issued = True if plans else None

        for p in plans:
            p_items = []
            p_all_final = True
            for item in p.items:
                st = getattr(item, "material_issue_status", None)
                st_str = st.value if hasattr(st, "value") else str(st or "Pending")
                if st_str not in ["Final Issued", "Final_Issued"]:
                    p_all_final = False
                    all_materials_final_issued = False

                p_items.append(
                    {
                        "id": item.id,
                        "sku_id": item.sku_id,
                        "sku": item.product.sku if item.product else None,
                        "product_name": item.product.name if item.product else None,
                        "qty": item.qty,
                        "material_issue_status": st_str,
                    }
                )
            if not p.items:
                p_all_final = False
                all_materials_final_issued = False

            plans_data.append(
                {
                    "id": p.id,
                    "plan_name": p.plan_name,
                    "pr_id": p.pr_id,
                    "status": (
                        p.status.value
                        if hasattr(p.status, "value")
                        else str(p.status)
                    ),
                    "location": p.location,
                    "all_material_final_issued": p_all_final,
                    "items": p_items,
                }
            )

        # Also get MR line items for fallback if no plan exists
        mr_items = []
        if not plans:
            sku_bifs = SkuBifurcation.get_by_mrid(mrid)
            for b in sku_bifs:
                p = Product.query.get(b.skuid)
                mr_items.append(
                    {
                        "sku_id": b.skuid,
                        "sku": p.sku if p else f"SKU-{b.skuid}",
                        "product_name": p.name if p else "",
                        "qty": b.qty,
                        "material_issue_status": "Pending",
                    }
                )

        return APIResponse.respond(
            {
                "mrid": mrid,
                "po_number": mr.po_number,
                "is_job_work": is_job_work,
                "is_po_released": bool(mr.po_drive_id),
                "is_jobwork_material_final_issued": all_materials_final_issued,
                "pr_ids": pr_ids,
                "location": loc_name,
                "plans": plans_data,
                "mr_items": mr_items,
                "default_recipients": default_recipients,
                "default_cc": default_cc,
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route(
    "/<int:mrid>/request-jobwork-material-email",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 4, 7, 10], allowed_users=[270, 294])
def request_jobwork_material_email(user_id, user_role, mrid):
    """
    Sends an action-required email to Prahlad, Inventory, and Bhuvi (or location config)
    requesting them to issue raw materials for the Job Work Plan linked to this MR,
    so that the PO can be released.
    """
    try:
        from core.models.Worker.JobWorkPlan import JobWorkPlan
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.mr_location import MRLocation
        from core.libs.mr_email import send_jobwork_material_issue_reminder_email

        mr = MR.get_by_id(mrid)
        if not mr:
            return APIResponse.respond({"message": f"MR #{mrid} not found"}, 404)

        data = request.get_json(silent=True) or {}
        custom_note = data.get("note") or data.get("custom_note")
        custom_recipients = data.get("recipients")
        custom_cc = data.get("cc")

        pr_links = (
            db.session.query(SkuPRBifurcation.prid)
            .filter(SkuPRBifurcation.mrid == mrid)
            .distinct()
            .all()
        )
        pr_ids = [row.prid for row in pr_links if row.prid]

        plans = (
            JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
            if pr_ids
            else []
        )

        loc_name = "Ahmedabad"
        if mr.location:
            loc_obj = MRLocation.get_by_id(mr.location)
            if loc_obj and loc_obj.name:
                loc_name = loc_obj.name
        elif plans and plans[0].location:
            loc_name = plans[0].location

        vendor = User.get_by_id(mr.vendor_code) if mr.vendor_code else None
        vendor_name = (
            vendor.name
            if vendor and vendor.name
            else (f"Vendor #{mr.vendor_code}" if mr.vendor_code else "Assigned Vendor")
        )

        sender = User.get_by_id(user_id)
        sender_name = (
            "Abhishek Chawda"
            if user_id == 294
            else "Bhavin Solanki"
            if user_id == 270
            else (sender.name if sender and sender.name else f"User #{user_id}")
        )
        sender_email = sender.email if sender and sender.email else None

        owner = User.get_by_id(mr.owner) if mr.owner else None
        owner_email = owner.email if owner and owner.email else None

        plans_data = []
        for p in plans:
            p_items = []
            for item in p.items:
                st = getattr(item, "material_issue_status", None)
                st_str = st.value if hasattr(st, "value") else str(st or "Pending")
                p_items.append(
                    {
                        "id": item.id,
                        "sku_id": item.sku_id,
                        "sku": item.product.sku if item.product else None,
                        "product_name": item.product.name if item.product else None,
                        "qty": item.qty,
                        "material_issue_status": st_str,
                    }
                )
            plans_data.append(
                {
                    "id": p.id,
                    "plan_name": p.plan_name,
                    "pr_id": p.pr_id,
                    "status": (
                        p.status.value
                        if hasattr(p.status, "value")
                        else str(p.status)
                    ),
                    "location": p.location,
                    "items": p_items,
                }
            )

        # If no plans exist yet, pull items from MR SkuBifurcation
        if not plans_data:
            sku_bifs = SkuBifurcation.get_by_mrid(mrid)
            fallback_items = []
            for b in sku_bifs:
                prod = Product.query.get(b.skuid)
                fallback_items.append(
                    {
                        "sku": prod.sku if prod else f"SKU-{b.skuid}",
                        "product_name": prod.name if prod else "",
                        "qty": b.qty,
                        "material_issue_status": "Pending",
                    }
                )
            if fallback_items:
                plans_data.append(
                    {
                        "id": 0,
                        "plan_name": "Job Work Plan (Pending Creation)",
                        "pr_id": pr_ids[0] if pr_ids else None,
                        "status": "Pending",
                        "items": fallback_items,
                    }
                )

        res = send_jobwork_material_issue_reminder_email(
            mrid=mr.id,
            po_number=mr.po_number,
            vendor_name=vendor_name,
            plans_data=plans_data,
            pr_ids=pr_ids,
            location_name=loc_name,
            sender_name=sender_name,
            sender_email=sender_email,
            owner_email=owner_email,
            custom_note=custom_note,
            custom_recipients=custom_recipients,
            custom_cc=custom_cc,
        )

        plan_names = [p.get("plan_name") for p in plans_data if p.get("plan_name")]
        plans_str = (
            ", ".join(plan_names)
            if plan_names
            else f"PR #{', #'.join(map(str, pr_ids))}"
        )

        return APIResponse.respond(
            {
                "message": f"Material issue reminder email sent successfully to Prahlad, Inventory, and Bhuvi for Job Work Plan '{plans_str}'.",
                "recipients": res.get("recipients"),
                "cc": res.get("cc"),
            },
            200,
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)

