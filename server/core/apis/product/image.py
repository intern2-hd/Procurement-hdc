from core import db
import os
from uuid import uuid4
import requests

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
from flask import Blueprint, current_app, request
from werkzeug.utils import secure_filename
from .schemas import product_schema

product_image_resources = Blueprint("product_image_resources", __name__)

USER_ID = os.getenv("ONEDRIVE_USER_ID")


@product_image_resources.route(
    "/upload/<skuid>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def upload_product_images(user_id, user_role, skuid):
    """Upload images for a specific SKU to OneDrive and update DB with public links."""
    files = request.files.getlist("images")
    image_type = request.args.get("type", "normal")
    max_images = 2 if image_type == "final" else 5
    if len(files) > max_images:
        return APIResponse.respond(
            {"error": f"You can upload up to {max_images} images for this type"}, 400
        )

    try:
        token = get_token()
        sku_raw = product_schema.dump(Product.get_by_id(skuid))["sku"]
        # FIX: Strip any leading or trailing spaces from the SKU
        sku = sku_raw.strip()

        # Ensure /product_images/{sku} folder exists and get folder ID
        sku_folder_id = ensure_nested_folder(token, "product_images", sku)

        # Ensure the upload folder exists
        UPLOAD_FOLDER = os.path.join(os.getcwd(), "upload")
        os.makedirs(UPLOAD_FOLDER, exist_ok=True)

        public_urls = []
        for file in files:
            if file and allowed_file(file.filename):
                ext = file.filename.rsplit(".", 1)[1].lower()
                unique_name = f"{uuid4().hex}.{ext}"
                temp_path = os.path.join(os.getcwd(), "upload", unique_name)
                file.save(temp_path)

                # Upload file by folder ID
                item_id = upload_file_by_id(
                    access_token=token,
                    folder_id=sku_folder_id,
                    file_path=temp_path,
                    file_name=unique_name,
                )

                # Get public link
                public_url = (
                    get_public_link(token, item_id)["link"]["webUrl"].split("?")[0]
                    + "?download=1"
                )
                public_urls.append(public_url)

                os.remove(temp_path)

        # Save URLs to DB
        product = Product.query.filter_by(id=skuid).first()
        if not product:
            return APIResponse.respond(
                {"error": f"Product with SKU {sku} not found"}, 404
            )

        if image_type == "final":
            product.final_image_url = ",".join(public_urls)
        else:
            product.image_url = ",".join(public_urls)

        db.session.commit()

        return APIResponse.respond({"image_urls": public_urls}, 201)

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@product_image_resources.route(
    "/delete/<skuid>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 7])
def delete_product_images(user_id, user_role, skuid):
    """Delete all Product Images after Product is deleted."""
    try:
        token = get_token()
        sku = product_schema.dump(Product.get_by_id(skuid))["sku"]

        product_images_folder_id = os.getenv("ONEDRIVE_PRODUCT_IMAGES_FOLDER_ID")
        if not product_images_folder_id:
            product_images_folder_id = ensure_nested_folder(token, "product_images")

        delete_folder(token, sku, product_images_folder_id)
        return APIResponse.respond(
            {"message": "Images Folder deleted Successfully!"}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed
