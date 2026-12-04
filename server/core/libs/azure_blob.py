import os
from datetime import datetime, timedelta
from azure.storage.blob import (
    BlobServiceClient,
    generate_blob_sas,
    BlobSasPermissions,
    ContentSettings,
)
import mimetypes
import io
from PIL import Image
from pypdf import PdfReader, PdfWriter

# Load settings from env (fallback for testing if env not loaded yet)
CONN_STR = os.getenv("AZURESTORAGECONNECTIONSTRING")
CONTAINER_NAME = os.getenv("AZURESTORAGECONTAINERNAME", "hairdrama")
ACCOUNT_NAME = os.getenv("AZURESTORAGEACCOUNTNAME", "hairdramastorageaccount")
# Note: To generate SAS without making network calls, we need the account key.
# It is present in the connection string, we can parse it out.
import re


def _get_account_key():
    if not CONN_STR:
        return None
    match = re.search(r"AccountKey=([^;]+)", CONN_STR)
    if match:
        return match.group(1)
    return None


ACCOUNT_KEY = _get_account_key()

_blob_service_client = None


def get_blob_service_client():
    global _blob_service_client
    if not _blob_service_client:
        if not CONN_STR:
            raise ValueError(
                "AZURESTORAGECONNECTIONSTRING is not set in environment."
            )
        kwargs = {}
        if "127.0.0.1" in CONN_STR or "UseDevelopmentStorage" in CONN_STR:
            kwargs["api_version"] = "2023-11-03"

        _blob_service_client = BlobServiceClient.from_connection_string(
            CONN_STR, **kwargs
        )
    return _blob_service_client


def get_container_client():
    client = get_blob_service_client()
    container_client = client.get_container_client(CONTAINER_NAME)

    # Auto-create the container in local dev if it doesn't exist
    if "127.0.0.1" in CONN_STR or "UseDevelopmentStorage" in CONN_STR:
        try:
            container_client.create_container()
        except Exception:
            pass  # Ignore if it already exists

    return container_client


def upload_file(
    blob_name, file_path, cache_control="public, max-age=31536000, immutable"
):
    """
    Uploads a local file to Azure Blob Storage.
    Returns the blob_name on success.
    """
    container_client = get_container_client()
    blob_client = container_client.get_blob_client(blob_name)

    # Guess content type
    content_type, _ = mimetypes.guess_type(file_path)
    if not content_type:
        content_type = "application/octet-stream"

    with open(file_path, "rb") as data:
        # Overwrite=True so we can replace blobs if needed
        settings = ContentSettings(
            content_type=content_type,
            cache_control=cache_control,
        )
        blob_client.upload_blob(data, overwrite=True, content_settings=settings)

    return blob_name


def upload_file_bytes(
    blob_name,
    file_bytes,
    content_type=None,
    cache_control="public, max-age=31536000, immutable",
):
    """
    Uploads raw bytes to Azure Blob Storage.
    """
    container_client = get_container_client()
    blob_client = container_client.get_blob_client(blob_name)

    if not content_type:
        import mimetypes

        content_type, _ = mimetypes.guess_type(blob_name)
        if not content_type:
            if blob_name.lower().endswith(".pdf"):
                content_type = "application/pdf"
            elif blob_name.lower().endswith(".xlsx"):
                content_type = (
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                )
            elif blob_name.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                content_type = f"image/{blob_name.split('.')[-1].lower()}"
                if content_type == "image/jpg":
                    content_type = "image/jpeg"
            else:
                content_type = "application/octet-stream"

    settings = ContentSettings(content_type=content_type, cache_control=cache_control)
    blob_client.upload_blob(file_bytes, overwrite=True, content_settings=settings)
    return blob_name


def optimize_and_upload(blob_name, file_path, cache_control="public, max-age=36000"):
    """
    Optimizes the file (if applicable) and uploads to Azure.
    Default cache is 10 hours for documents.
    """
    ext = os.path.splitext(file_path)[1].lower()

    if ext in [".jpg", ".jpeg", ".png"]:
        try:
            with Image.open(file_path) as img:
                # Convert to RGB if it has transparency (to save as webp or jpeg properly)
                if img.mode in ("RGBA", "P"):
                    img = img.convert("RGB")

                # Resize if extremely large
                if img.width > 1920 or img.height > 1080:
                    img.thumbnail((1920, 1080), Image.Resampling.LANCZOS)

                out_io = io.BytesIO()
                # Use WebP for better compression, but we keep original extension in blob name if desired,
                # or just save as JPEG with 85 quality
                img.save(out_io, format="JPEG", quality=85, optimize=True)
                out_io.seek(0)

                return upload_file_bytes(
                    blob_name,
                    out_io.read(),
                    content_type="image/jpeg",
                    cache_control=cache_control,
                )
        except Exception as e:
            print(f"Image optimization failed: {e}. Uploading raw.")
            return upload_file(blob_name, file_path, cache_control=cache_control)

    elif ext == ".pdf":
        try:
            reader = PdfReader(file_path)
            writer = PdfWriter()
            for page in reader.pages:
                page.compress_content_streams()  # Lossless compression
                writer.add_page(page)

            out_io = io.BytesIO()
            writer.write(out_io)
            out_io.seek(0)

            return upload_file_bytes(
                blob_name,
                out_io.read(),
                content_type="application/pdf",
                cache_control=cache_control,
            )
        except Exception as e:
            print(f"PDF optimization failed: {e}. Uploading raw.")
            return upload_file(blob_name, file_path, cache_control=cache_control)

    else:
        # Excel sheets (.xlsx, .csv) and others get uploaded directly
        return upload_file(blob_name, file_path, cache_control=cache_control)


def delete_blob(blob_name):
    """
    Deletes a single blob from Azure Blob Storage.
    """
    if not blob_name:
        return False

    container_client = get_container_client()
    blob_client = container_client.get_blob_client(blob_name)

    try:
        blob_client.delete_blob()
        return True
    except Exception as e:
        print(f"Failed to delete blob {blob_name}: {e}")
        return False


def delete_folder(prefix):
    """
    Deletes all blobs matching a certain prefix (simulating a folder delete).
    """
    container_client = get_container_client()
    blobs_to_delete = container_client.list_blobs(name_starts_with=prefix)

    deleted_count = 0
    for blob in blobs_to_delete:
        container_client.delete_blob(blob.name)
        deleted_count += 1


def download_blob_bytes(blob_name):
    """
    Downloads blob bytes directly from Azure Blob Storage using SDK.
    Extracts the relative blob name if a full URL or SAS URL is passed.
    """
    if not blob_name:
        raise ValueError("blob_name is required for download.")

    name = blob_name.strip()
    prod_prefix = "https://hairdramastorageaccount.blob.core.windows.net/hairdrama/"
    base_url = os.getenv("AZURE_BLOB_BASE_URL") or os.getenv("AZUREBLOBBASEURL")
    active_prefix = (
        (base_url if base_url.endswith("/") else base_url + "/")
        if base_url
        else f"https://{ACCOUNT_NAME}.blob.core.windows.net/{CONTAINER_NAME}/"
    )

    if name.startswith(prod_prefix):
        name = name[len(prod_prefix) :]
    if name.startswith(active_prefix):
        name = name[len(active_prefix) :]
    if "?" in name:
        name = name.split("?")[0]
    import urllib.parse

    name = urllib.parse.unquote(name)

    container_client = get_container_client()
    blob_client = container_client.get_blob_client(name)
    download_stream = blob_client.download_blob()
    return download_stream.readall()


def get_sas_url(blob_name, expiry_hours=10, is_image=False, as_attachment=False):
    """
    Generates a SAS URL for a specific blob.
    If blob_name contains comma-separated URLs, it processes each and returns a comma-separated string.
    If blob_name is an absolute Azure URL, it extracts the blob path.
    """
    if not blob_name:
        return None

    if not ACCOUNT_NAME or not ACCOUNT_KEY:
        raise ValueError("Azure Account Name or Key is missing. Cannot generate SAS.")

    if is_image:
        now = datetime.utcnow()
        # Truncate to start of month so the SAS token string is constant for the whole month, maximizing caching
        fixed_now = datetime(now.year, now.month, 1)
        expiry_time = fixed_now + timedelta(days=365 * 10)
    else:
        expiry_time = datetime.utcnow() + timedelta(hours=expiry_hours)

    def process_single(name):
        name = name.strip()
        if not name:
            return ""
        # Extract blob path if it's a full Azure URL
        prod_prefix = "https://hairdramastorageaccount.blob.core.windows.net/hairdrama/"
        base_url = os.getenv("AZUREBLOBBASEURL")
        active_prefix = (
            (base_url if base_url.endswith("/") else base_url + "/")
            if base_url
            else f"https://{ACCOUNT_NAME}.blob.core.windows.net/{CONTAINER_NAME}/"
        )

        # Strip production prefix (crucial when restoring prod DB locally)
        if name.startswith(prod_prefix):
            name = name[len(prod_prefix) :]

        # Strip active prefix if it matches
        if name.startswith(active_prefix):
            name = name[len(active_prefix) :]
            # Some URLs might have a query string (e.g. old SAS token), strip it
            if "?" in name:
                name = name.split("?")[0]
            import urllib.parse

            name = urllib.parse.unquote(name)
        elif name.startswith("http://") or name.startswith("https://"):
            # If it doesn't start with the Azure prefix but IS an external URL
            # (like SharePoint, OneDrive link), return it as-is without trying to generate a SAS token.
            return name
        # Otherwise, assume it is a raw blob name (e.g. product-images/SKU/img.webp) stored directly in the DB
        if "?" in name:
            name = name.split("?")[0]

        import mimetypes

        guessed_type, _ = mimetypes.guess_type(name)
        if not guessed_type:
            # Fallback based on common extensions if mimetypes fails
            if name.lower().endswith(".pdf"):
                guessed_type = "application/pdf"
            elif name.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                guessed_type = f"image/{name.split('.')[-1].lower()}"
                if guessed_type == "image/jpg":
                    guessed_type = "image/jpeg"
            else:
                guessed_type = "application/octet-stream"

        filename = os.path.basename(name)
        disposition_type = "attachment" if as_attachment else "inline"
        content_disposition = (
            f'{disposition_type}; filename="{filename}"'
            if filename
            else disposition_type
        )

        sas_token = generate_blob_sas(
            account_name=ACCOUNT_NAME,
            container_name=CONTAINER_NAME,
            blob_name=name,
            account_key=ACCOUNT_KEY,
            permission=BlobSasPermissions(read=True),
            expiry=expiry_time,
            content_disposition=content_disposition,
            content_type=guessed_type,
        )

        raw_sas_url = f"{active_prefix}{name}?{sas_token}"

        # If it's an Office document and we want to view it, wrap in Microsoft Office Web Viewer
        if name.lower().endswith((".xlsx", ".xls", ".doc", ".docx", ".ppt", ".pptx")):
            import urllib.parse

            return f"https://view.officeapps.live.com/op/view.aspx?src={urllib.parse.quote(raw_sas_url)}"

        return raw_sas_url

    if "," in blob_name:
        urls = [process_single(u) for u in blob_name.split(",")]
        return ",".join(u for u in urls if u)

    return process_single(blob_name)
