import io
import os
from uuid import uuid4
import time
import threading
import logging

import pandas as pd
from core import app, db
from core.libs.api import require_api_key
from core.libs.exceptions import HDCoError
from core.libs.google_drive import get_drive_service
from core.libs.helpers import format_number, get_today_date, get_view_date
from core.libs.jwt import check_jwt
from core.libs.mr_email import mrsendMail, po_approval_mail, po_release_mail
from core.libs.one_drive import (
    delete_folder,
    ensure_nested_folder,
    get_public_link,
    get_token,
    upload_file_by_id,
)
from core.libs.response import APIResponse
from core.libs.sms import po_release_sms
from core.libs.user_helper import role_required
from core.models.procurement.amount_bifurcation import AmountBifurcation
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from core.models.procurement.mr import MR
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_type import MRType
from core.models.procurement.sku_bifurcation import SkuBifurcation
from core.models.product.product import Product
from core.models.user.user import User
from flask import Blueprint, make_response, request, send_file, session
from googleapiclient.http import MediaIoBaseDownload, MediaIoBaseUpload
from sqlalchemy import update
from sqlalchemy.sql import text

from .schemas import mr_schema, mrs_schema

mr_resources = Blueprint("mr_resources", __name__)


@mr_resources.route("/all", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def list_all_mrs(user_id, user_role):
    """List all MRs."""
    try:
        mr = MR.get_all()
        if not mr:
            return APIResponse.respond({"message": "No MR in Database"}, 204)
        return APIResponse.respond(mrs_schema.dump(mr), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route("/new", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 4, 7, 10])
def list_new_mrs(user_id, user_role):
    """List New MRs which are not yet approved."""
    try:
        mr = MR.get_new_mrs()
        if not mr:
            return APIResponse.respond({"message": "No MR in Database"}, 204)
        return APIResponse.respond(mrs_schema.dump(mr), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@mr_resources.route("/<int:id>", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 4, 7, 10])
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

    try:
        # Getting owner name
        mremail = User.get_by_id(user_id).email
        mrowner = mremail.split("@")[0].split(".")[0]
        print(f"MR Owner: {mrowner}, Email: {mremail}")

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
            owner=owner_id,
            date=get_today_date(),
            created_by=user_id,
            updated_by=user_id,
            grn=grn,
        )
        db.session.add(mr)
        db.session.flush()

        print(mr)

        mrid = mr.id

        # Adding entry to Amount Bifurcation Table
        amount_bifurcation_data = data["amount_bifurcation"]
        for i in range(0, len(amount_bifurcation_data)):
            amount = amount_bifurcation_data[i]["amount"]
            month = amount_bifurcation_data[i]["amount_month"]

            amount_bifurcation = AmountBifurcation(
                mrid=mrid, amount=amount, month=month
            )
            db.session.add(amount_bifurcation)

        # Adding entry to SKU Bifurcation Table
        sku_bifurcation_data = data["sku_bifurcation"]
        sku_data = Product.get_all_sku_uom()
        sku_lookup_map = {item.sku: item.id for item in sku_data}

        skuData = []
        uomData = []
        rateData = []
        qtyData = []
        amountBeforeTaxData = []
        sgstData = []
        cgstData = []
        igstData = []
        amountData = []

        for i in range(0, len(sku_bifurcation_data)):
            sku = sku_bifurcation_data[i]["sku"]
            skuid = sku_lookup_map.get(sku)
            uom = sku_bifurcation_data[i]["uom"]
            rate = sku_bifurcation_data[i]["rate"]
            qty = sku_bifurcation_data[i]["qty"]
            comparative_statement = sku_bifurcation_data[i]["comparative_statement"]

            tax = sku_bifurcation_data[i]["tax"]
            if purchase_state.lower() == "different":
                igstData.append(tax)
                cgstData.append("")
                sgstData.append("")
            else:
                sgstData.append(format_number(tax / 2))
                cgstData.append(format_number(tax / 2))
                igstData.append("")

            amountBeforeTax = sku_bifurcation_data[i]["amount_before_tax"]
            amountAfterTax = sku_bifurcation_data[i]["amount_after_tax"]

            skuData.append(sku)
            uomData.append(uom)
            rateData.append(rate)
            qtyData.append(qty)
            amountBeforeTaxData.append(amountBeforeTax)
            amountData.append(amountAfterTax)

            sku_bifurcation = SkuBifurcation(
                mrid=mrid,
                skuid=skuid,
                rate=rate,
                qty=qty,
                tax=tax,
                comparative_statement=comparative_statement,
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

        # Adding entry to Extra Charges Bifurcation Table
        extra_charges_bifurcation_data = data["extra_charges_bifurcation"]
        extraChargesData = []
        extraChargesRemarksData = []
        sgstExtraCharges = []
        cgstExtraCharges = []
        igstExtraCharges = []
        extraChargesAmount = []

        for i in range(0, len(extra_charges_bifurcation_data)):
            amount = int(extra_charges_bifurcation_data[i]["extra_charges"])
            if amount > 0:
                tax = extra_charges_bifurcation_data[i]["tax"]
                remarks = extra_charges_bifurcation_data[i]["extra_charges_remarks"]
                extraChargesAmount.append(
                    extra_charges_bifurcation_data[i]["extra_charges_amount"]
                )

                extraChargesData.append(amount)
                extraChargesRemarksData.append(remarks)
                if purchase_state.lower() == "different":
                    igstExtraCharges.append(tax)
                    sgstExtraCharges.append("")
                    cgstExtraCharges.append("")
                else:
                    sgstExtraCharges.append(format_number(tax / 2))
                    cgstExtraCharges.append(format_number(tax / 2))
                    igstExtraCharges.append("")

                extra_charges_bifurcation = ExtraChargesBifurcation(
                    mrid=mrid, amount=amount, tax=tax, remarks=remarks
                )
                db.session.add(extra_charges_bifurcation)

        db.session.commit()

        # Sending email
        print(f"{mrid} - Email Pending!!!")
        mrsendMail(
            mrid=mrid,
            mrowner=mrowner,
            mremail=mremail,
            mrdate=get_view_date(get_today_date()),
            mrdetails=details,
            grn=grn,
            vendorcode=vendor_code_fk,
            poduedate=get_view_date(po_due_date),
            skuData=skuData,
            uomData=uomData,
            rateData=rateData,
            qtyData=qtyData,
            amountBeforeTaxData=amountBeforeTaxData,
            sgstData=sgstData,
            cgstData=cgstData,
            igstData=igstData,
            amountData=amountData,
            extraCharges=extraChargesData,
            extraChargesRemarks=extraChargesRemarksData,
            sgstExtraCharges=sgstExtraCharges,
            cgstExtraCharges=cgstExtraCharges,
            igstExtraCharges=igstExtraCharges,
            extraChargesAmount=extraChargesAmount,
            grossTotal=total_amount,
            mrtype=type_fk,
            departmentName=department_fk,
            reason=reason_fk,
            location=location_fk,
            paymentTerms=payment_terms,
        )

        # Committing to DB

        return APIResponse.respond(mr_schema.dump(mr), 200)
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/edit", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def edit(user_id, user_role):
    """Edit an existing MR."""
    data = request.get_json()
    mrid = int(data["id"])
    mrowner = int(data["owner"])

    if not MR.get_by_id(mrid):
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist."}, 204
        )
    if mrowner != user_id:
        return APIResponse.respond(
            {"message": "You are not authorized to edit this MR."}, 403
        )

    vendor_code_fk = data["vendor_code"]
    type_fk = data["type"]
    department_fk = data["department"]
    reason_fk = data["reason"]
    location_fk = data["location"]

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

    data["vendor_code"] = vendor_code_db.id
    data["type"] = type_db.id
    data["department"] = department_db.id
    data["reason"] = reason_db.id
    data["location"] = location_db.id

    data.pop("id")
    data["updated_by"] = user_id
    try:
        mr_update = update(MR).where(MR.id == mrid).values(data)
        db.session.execute(mr_update)
        db.session.commit()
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
                    "mr_review_date": get_today_date(),
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(mr_review_query)
        db.session.commit()
        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


@mr_resources.route("/po-create/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def po_create(user_id, user_role, mrid):
    """Create a PO of an existing MR."""
    data = request.get_json()
    po_number = data["po_number"]

    mr_db = MR.get_by_id(mrid)

    if not mr_db:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist"}, 204
        )
    if not mr_db.mr_review_date:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} is not yet reviewed"}, 403
        )

    try:
        po_create_query = (
            update(MR)
            .where(MR.id == mrid)
            .values(
                {
                    "po_number": po_number,
                    "po_created_date": get_today_date(),
                    "po_created_by": user_id,
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(po_create_query)
        db.session.commit()
        return APIResponse.respond(mr_schema.dump(MR.get_by_id(mrid)), 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)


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

    try:
        po_review_query = (
            update(MR)
            .where(MR.id == mrid)
            .values(
                {
                    "po_review_date": get_today_date(),
                    "po_review_by": user_id,
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(po_review_query)
        db.session.commit()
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

    try:
        po_approve_query = (
            update(MR)
            .where(MR.id == mrid)
            .values(
                {
                    "po_approved_date": get_today_date(),
                    "po_approved_by": user_id,
                    "remarks": remarks,
                    "updated_by": user_id,
                }
            )
        )
        db.session.execute(po_approve_query)

        po_approval_mail(
            mrid,
            mr_db.po_number,
            User.get_by_id(mr_db.owner).email,
            User.get_by_id(mr_db.vendor_code).name,
        )

        db.session.commit()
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


@mr_resources.route("/po-upload/<int:mrid>", methods=["PATCH"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 7])
def po_upload(user_id, user_role, mrid):
    """Upload PO of an Existing MR and send the PDF directly to the vendor."""
    files = request.files
    if "file" not in files:
        return APIResponse.respond({"message": "No file was uploaded"}, 400)

    file = files["file"]
    if not file.filename.lower().endswith(".pdf"):
        return APIResponse.respond({"message": "Unsupported File Format"}, 400)

    mr = MR.get_by_id(mrid)
    if not mr:
        return APIResponse.respond(
            {"message": f"MR with ID {mrid} does not exist."}, 204
        )

    # Get vendor data to use for WhatsApp and email
    vendor_data = User.get_by_id(mr.vendor_code)
    vendor_name = vendor_data.name
    vendor_phone_number = int(vendor_data.phone_number)

    po_number = mr.po_number.replace("/", "_") or "NA"
    descriptive_filename = f"{po_number}.pdf"

    # Create a unique, temporary local file path
    os.makedirs("upload", exist_ok=True)
    # unique_name = f"{uuid4().hex}.pdf"
    filepath = os.path.join("upload", descriptive_filename)

    try:
        # Save the uploaded file to the temporary path
        file.save(filepath)
        backend_public_url = f"{request.url_root}upload/{descriptive_filename}"

        # 1. Upload File to OneDrive
        token = get_token()
        purchase_orders_folder_id = os.getenv("ONEDRIVE_PURCHASE_ORDERS_FOLDER_ID")
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=purchase_orders_folder_id,
            file_path=filepath,
            file_name=descriptive_filename,
        )
        public_url = get_public_link(token, item_id)["link"]["webUrl"] + "?download=1"

        # 2. Update your Database
        po_drive_id = public_url.split("/")[-1].split("?")[0]
        db.session.execute(
            update(MR)
            .where(MR.id == mrid)
            .values({"po_drive_id": po_drive_id, "updated_by": user_id})
        )

        # 3. Trigger PO Release Mail (as a backup)
        po_release_mail(
            mrid,
            mr.po_number,
            User.get_by_id(mr.owner).email,
            vendor_name,
            public_url,
        )

        # 4. Send the WhatsApp message using the public URL
        po_release_sms(
            name=vendor_name,
            phone_number=vendor_phone_number,
            public_url=backend_public_url,
            mrid=mrid,
        )

        db.session.commit()
        return APIResponse.respond(mr_schema.dump(mr), 200)

    except Exception as e:
        # If any error occurs in the 'try' block, roll back the database changes
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)

    finally:
        # 5. Clean up: This block ALWAYS runs, ensuring the temp file is deleted
        # if os.path.exists(filepath):
        #     os.remove(filepath)
        delete_file_later(filepath, delay=120)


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
        # Delete Extra Charges Bifurcation
        extra_charges_bifurcation = ExtraChargesBifurcation.get_by_mrid(mrid)
        if extra_charges_bifurcation:
            for item in extra_charges_bifurcation:
                db.session.delete(item)

        # Delete Amount Bifurcation
        amount_bifurcation = AmountBifurcation.get_by_mrid(mrid)
        for item in amount_bifurcation:
            db.session.delete(item)

        # Delete SKU Bifurcation
        sku_bifurcation = SkuBifurcation.get_by_mrid(mrid)
        for item in sku_bifurcation:
            db.session.delete(item)
        db.session.commit()

        db.session.delete(mr)
        db.session.commit()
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
        po_download_link = f"https://hairdramacompanycom-my.sharepoint.com/:b:/g/personal/intern1_hairdramacompany_com/{po_drive_id}?download=1"
        print(po_download_link)
        return APIResponse.respond({"po_download_link": po_download_link}, 200)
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
    try:
        print("user: ", user_id)
        po = MR.get_released_mrs_by_vendor_code(user_id)
        print("po: ", po)
        if not po:
            return APIResponse.respond({"message": "No PO in Database"}, 204)
        print(mrs_schema.dump(po))
        return APIResponse.respond(mrs_schema.dump(po), 200)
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
