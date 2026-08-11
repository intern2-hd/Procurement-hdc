from core import db
import os
from uuid import uuid4
from PIL import Image

from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.azure_blob import upload_file, delete_folder, delete_blob
from core.libs.response import APIResponse
from core.libs.user_helper import role_required
from core.models.product.product import Product  # Assuming ORM model
from flask import Blueprint, current_app, request
from .schemas import product_schema

product_image_resources = Blueprint("product_image_resources", __name__)


@product_image_resources.route(
    "/upload/<skuid>", methods=["POST"], strict_slashes=False
)
@check_jwt
@role_required([1, 2, 7])
def upload_product_images(user_id, user_role, skuid):
    """Upload images for a specific SKU to Azure Blob Storage and update DB with 1+2 logic."""
    files = request.files.getlist("images")
    if not files:
        return APIResponse.respond({"error": "No images provided"}, 400)

    try:
        product = Product.query.filter_by(id=skuid).first()
        if not product:
            return APIResponse.respond({"error": f"Product not found"}, 404)

        sku_raw = product_schema.dump(product)["sku"]
        sku = sku_raw.strip()

        UPLOAD_FOLDER = os.path.join(os.getcwd(), "upload")
        os.makedirs(UPLOAD_FOLDER, exist_ok=True)

        # Collect existing images from DB
        current_images = []
        if product.image_url:
            current_images.extend(
                [url.strip() for url in product.image_url.split(",") if url.strip()]
            )
        if product.final_image_url:
            current_images.extend(
                [
                    url.strip()
                    for url in product.final_image_url.split(",")
                    if url.strip()
                ]
            )

        new_blobs = []
        for file in files:
            if file and allowed_file(file.filename):
                # Process Image
                unique_name = f"{uuid4().hex}.webp"
                temp_path = os.path.join(UPLOAD_FOLDER, unique_name)

                img = Image.open(file).convert("RGB")

                # Resize if width is larger than 1200px
                max_width = 1200
                if img.width > max_width:
                    # Calculate new height to maintain aspect ratio
                    w_percent = max_width / float(img.width)
                    new_height = int((float(img.height) * float(w_percent)))
                    img = img.resize((max_width, new_height), Image.Resampling.LANCZOS)

                # Save as optimized WebP (lower quality slightly for smaller size)
                img.save(temp_path, "WEBP", quality=75, optimize=True)

                blob_name = f"product-images/{sku}/{unique_name}"

                # Upload to Azure
                uploaded_blob = upload_file(blob_name, temp_path)
                new_blobs.append(uploaded_blob)

                os.remove(temp_path)

        if not new_blobs:
            return APIResponse.respond({"error": "No valid images processed"}, 400)

        # Add new blobs to the front (latest first)
        all_images = new_blobs + current_images

        # Keep only the newest 3 images
        images_to_keep = all_images[:3]
        images_to_delete = all_images[3:]

        # Delete the older blobs from Azure
        for old_blob in images_to_delete:
            delete_blob(old_blob)

        # Update DB: 1 latest in image_url, next 2 in final_image_url
        if len(images_to_keep) > 0:
            product.image_url = images_to_keep[0]
        else:
            product.image_url = None

        if len(images_to_keep) > 1:
            product.final_image_url = ",".join(images_to_keep[1:])
        else:
            product.final_image_url = None

        db.session.commit()

        from core.libs.azure_blob import get_sas_url

        sas_urls = [get_sas_url(blob, is_image=True) for blob in new_blobs]

        return APIResponse.respond(
            {
                "image_urls": sas_urls,
                "message": "Images uploaded successfully",
                "latest_image": (
                    get_sas_url(product.image_url, is_image=True)
                    if product.image_url
                    else None
                ),
            },
            201,
        )

    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@product_image_resources.route(
    "/delete/<skuid>", methods=["DELETE"], strict_slashes=False
)
@check_jwt
@role_required([1, 7])
def delete_product_images(user_id, user_role, skuid):
    """Delete all Product Images from Azure Blob after Product is deleted."""
    try:
        product = Product.query.filter_by(id=skuid).first()
        if not product:
            return APIResponse.respond({"error": "Product not found"}, 404)

        sku = product_schema.dump(product)["sku"].strip()
        prefix = f"product-images/{sku}/"

        # 1. Delete blobs from Azure
        deleted_count = delete_folder(prefix)

        # 2. Clear the DB columns so they don't point to deleted blobs
        product.image_url = None
        product.final_image_url = None
        db.session.commit()

        return APIResponse.respond(
            {
                "message": f"All images deleted. Removed {deleted_count} files from storage."
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=False, error=e)


def allowed_file(filename):
    """Check whether the uploaded file has an allowed extension."""
    allowed = current_app.config.get(
        "ALLOWED_EXTENSIONS", {"jpg", "jpeg", "png", "webp"}
    )
    return "." in filename and filename.rsplit(".", 1)[1].lower() in allowed
