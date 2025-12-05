from core import db
import os
from uuid import uuid4
import requests

from core.models.user.user import User

from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.one_drive import (
    ensure_nested_folder,
    get_public_link,
    get_token,
    delete_folder,
    upload_file_by_id,
)
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.product import Product  # Assuming ORM model
from flask import Blueprint, current_app, request,jsonify
from werkzeug.utils import secure_filename

from core.models.Project.Blinkit_file import BlinkitFile,BlinkitFileItem


from datetime import datetime, timedelta, timezone


from sqlalchemy.orm import aliased

from datetime import datetime, timedelta, timezone

from PIL import Image
import io

from core.libs.helpers import extract_blinkit_rows




Blinkit_file_processing_resources = Blueprint("Blinkit_file_processing_resources",__name__)

USER_ID = os.getenv("ONEDRIVE_USER_ID")

def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp", "pdf", "xlsx", "csv"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed


@Blinkit_file_processing_resources.route("/upload/<int:ticket_id>", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def upload_blinkit_file(user_id, user_role, ticket_id):

    file = request.files.get("file")
    if not file:
        return APIResponse.respond({"message": "File not found"}, 400)

    if not allowed_file(file.filename):
        return APIResponse.respond({"message": "Invalid file format"}, 400)

    try:
        token = get_token()

        # OneDrive folder
        folder_id = ensure_nested_folder(
            token,
            "demo_blinkit_file",
            f"ticket_{ticket_id}"
        )

        # Save temporarily
        ext = file.filename.rsplit(".", 1)[1].lower()
        unique_name = f"{uuid4().hex}.{ext}"

        temp_dir = os.path.join(os.getcwd(), "upload")
        os.makedirs(temp_dir, exist_ok=True)
        temp_path = os.path.join(temp_dir, unique_name)
        file.save(temp_path)

        # Convert image → pdf
        if ext in ["jpg", "jpeg", "png", "webp"]:
            img = Image.open(temp_path).convert("RGB")
            pdf_name = f"{uuid4().hex}.pdf"
            pdf_path = os.path.join(temp_dir, pdf_name)
            img.save(pdf_path, "PDF", resolution=100.0)
            os.remove(temp_path)
            temp_path = pdf_path
            unique_name = pdf_name

        # Upload to OneDrive
        item_id = upload_file_by_id(
            access_token=token,
            folder_id=folder_id,
            file_path=temp_path,
            file_name=unique_name,
        )

        view_url = get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
        download_url = view_url + "?download=1"

        os.remove(temp_path)

        # Save File record
        file_record = BlinkitFile(
            ticket_id=ticket_id,
            file_path=view_url,
            original_filename=file.filename,
            uploaded_by=user_id,
        )

        db.session.add(file_record)
        db.session.commit()

        # Extract Excel → rows
        rows = extract_blinkit_rows(download_url)

        # Save rows into BlinkitFileItem
        for row in rows:
            product = Product.query.filter_by(blinkit_item_code=row["item_code"]).first()

            item = BlinkitFileItem(
                file_id=file_record.id,
                item_code=row["item_code"],
                sku_id=product.id if product else None,
                qty=row.get("qty"),
                mrp=row.get("mrp"),
                barcode=row.get("barcode"),
                product_description=row.get("product_description"),
            )
            db.session.add(item)

        db.session.commit()

        return APIResponse.respond(
            {
                "file_id": file_record.id,
                "file_url": view_url,
                "download_url": download_url,
                "rows_inserted": len(rows),
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=True, error=e)



@Blinkit_file_processing_resources.route("get/<int:ticket_id>", methods=["GET"])
@check_jwt
@role_required([1,2,3,4,5,6,7,8,9,10,11])
def get_blinkit_file(user_id, user_role, ticket_id):
    """
    Fetch the uploaded Blinkit file and its extracted items.
    """
    try:
        # Fetch File
        file_record = BlinkitFile.query.filter_by(ticket_id=ticket_id).first()

        if not file_record:
            return APIResponse.respond({"message": "No Blinkit file found"}, 404)

        # Fetch All Items
        items = BlinkitFileItem.query.filter_by(file_id=file_record.id).all()

        response_data = {
            "file_id": file_record.id,
            "file_url": file_record.file_path,
            "original_filename": file_record.original_filename,
            "uploaded_at": file_record.uploaded_at,
            "uploaded_by": file_record.uploaded_by,
            "items": [
                {
                    "id": i.id,
                    "item_code": i.item_code,
                    "sku_id": i.sku_id,
                    "qty": i.qty,
                    "mrp": i.mrp,
                    "barcode": i.barcode,
                    "product_description": i.product_description,
                }
                for i in items
            ]
        }

        return APIResponse.respond(response_data, 200)

    except Exception as e:
        return HDCoError.server_error(
            rollback_db=False,
            error=e,
            message="Unable to fetch Blinkit file details"
        )

    
