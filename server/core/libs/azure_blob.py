import io
import mimetypes
import os
import re
import urllib.parse
from datetime import datetime, timedelta
from urllib.parse import urlparse

from azure.storage.blob import (
    BlobSasPermissions,
    BlobServiceClient,
    ContentSettings,
    generate_blob_sas,
)
from PIL import Image
from pypdf import PdfReader, PdfWriter


def _get_env(*names, default=None):
    """Return the first non-empty environment variable value among names."""
    for name in names:
        val = os.getenv(name)
        if val is not None and str(val).strip() != "":
            return val.strip()
    return default

def _get_env(*names, default=None):
    """Return the first non-empty environment variable value among names."""
    for name in names:
        val = os.getenv(name)
        if val is not None and str(val).strip() != "":
            return val.strip()
    return default

def _parse_conn_str_value(conn_str, key):
    if not conn_str:
        return None
    match = re.search(rf"{key}=([^;]+)", conn_str)
    return match.group(1) if match else None


def _get_blob_settings():
    """Resolve current Azure Blob configuration dynamically from environment variables."""
    conn_str = _get_env(
        "AZURESTORAGECONNECTIONSTRING", "AZURE_STORAGE_CONNECTION_STRING"
    )
    container_name = _get_env(
        "AZURESTORAGECONTAINERNAME",
        "AZURE_STORAGE_CONTAINER_NAME",
        default="hairdrama",
    )
    account_name = _get_env(
        "AZURESTORAGEACCOUNTNAME",
        "AZURE_STORAGE_ACCOUNT_NAME",
        default=_parse_conn_str_value(conn_str, "AccountName")
        or "hairdramastorageaccount",
    )
    account_key = _parse_conn_str_value(conn_str, "AccountKey")
    base_url = _get_env("AZUREBLOBBASEURL", "AZURE_BLOB_BASE_URL")
    return {
        "conn_str": conn_str,
        "container_name": container_name,
        "account_name": account_name,
        "account_key": account_key,
        "base_url": base_url,
    }


def _get_active_prefix(settings):
    """Build the active base URL prefix ending with a trailing slash."""
    base_url = settings["base_url"]
    if base_url:
        return base_url if base_url.endswith("/") else f"{base_url}/"
    conn_str = settings["conn_str"] or ""
    if "127.0.0.1" in conn_str or "UseDevelopmentStorage" in conn_str:
        return f"http://127.0.0.1:10000/{settings['account_name']}/{settings['container_name']}/"
    return f"https://{settings['account_name']}.blob.core.windows.net/{settings['container_name']}/"


def _guess_content_type(blob_name):
    """Guess a sensible MIME content type from a blob name or file path."""
    guessed_type, _ = mimetypes.guess_type(blob_name)
    if guessed_type:
        return guessed_type
    lower_name = blob_name.lower()
    if lower_name.endswith(".pdf"):
        return "application/pdf"
    if lower_name.endswith(".xlsx"):
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    if lower_name.endswith((".png", ".jpg", ".jpeg", ".webp")):
        ext = lower_name.rsplit(".", 1)[-1]
        return "image/jpeg" if ext == "jpg" else f"image/{ext}"
    return "application/octet-stream"


def _extract_blob_name(
    raw_name,
    active_prefix,
    account_name,
    container_name,
    unquote_raw=True,
    allow_legacy_prod=False,
):
    """Extract relative blob path if raw_name is a URL for the configured container."""
    name = raw_name.strip()
    if not name:
        return ""

    if name.startswith(active_prefix):
        rel = name[len(active_prefix) :]
        return urllib.parse.unquote(rel.split("?", 1)[0])

    if name.startswith(("http://", "https://")):
        parsed = urlparse(name)
        host = (parsed.hostname or "").lower()
        path = parsed.path.lstrip("/")
        allowed_containers = {container_name}
        if allow_legacy_prod:
            allowed_containers.add("hairdrama")
        known_hosts = {
            f"{account_name.lower()}.blob.core.windows.net",
            "hairdramastorageaccount.blob.core.windows.net",
        }
        if host in known_hosts and "/" in path:
            url_container, rel = path.split("/", 1)
            if url_container in allowed_containers:
                return urllib.parse.unquote(rel.split("?", 1)[0])
            return None
        if host in {"127.0.0.1", "localhost"} and parsed.port == 10000:
            parts = path.split("/", 2)
            if len(parts) == 3:
                url_account, url_container, rel = parts
                if url_account == account_name and url_container in allowed_containers:
                    return urllib.parse.unquote(rel.split("?", 1)[0])
            return None
        return None

    raw_path = name.split("?", 1)[0]
    return urllib.parse.unquote(raw_path) if unquote_raw else raw_path


# Legacy module-level attributes preserved for callers inspecting them directly.
_initial = _get_blob_settings()
CONN_STR = _initial["conn_str"]
CONTAINER_NAME = _initial["container_name"]
ACCOUNT_NAME = _initial["account_name"]
ACCOUNT_KEY = _initial["account_key"]

_blob_service_client = None
_blob_service_conn_str = None


def get_blob_service_client():
    global _blob_service_client, _blob_service_conn_str
    settings = _get_blob_settings()
    conn_str = settings["conn_str"]
    if not conn_str:
        raise ValueError("AZURESTORAGECONNECTIONSTRING is not set in environment.")

    if not _blob_service_client or _blob_service_conn_str != conn_str:
        kwargs = {}
        if "127.0.0.1" in conn_str or "UseDevelopmentStorage" in conn_str:
            kwargs["api_version"] = "2023-11-03"
        _blob_service_client = BlobServiceClient.from_connection_string(
            conn_str, **kwargs
        )
        _blob_service_conn_str = conn_str
    return _blob_service_client


def get_container_client():
    settings = _get_blob_settings()
    client = get_blob_service_client()
    container_client = client.get_container_client(settings["container_name"])

    conn_str = settings["conn_str"] or ""
    if "127.0.0.1" in conn_str or "UseDevelopmentStorage" in conn_str:
        try:
            container_client.create_container()
        except Exception:
            pass  # Ignore if it already exists

    return container_client


def upload_file(
    blob_name, file_path, cache_control="public, max-age=31536000, immutable"
):
    """Upload a local file to Azure Blob Storage and return blob_name."""
    container_client = get_container_client()
    blob_client = container_client.get_blob_client(blob_name)
    content_type = _guess_content_type(file_path)

    with open(file_path, "rb") as data:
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
    """Upload raw bytes to Azure Blob Storage."""
    container_client = get_container_client()
    blob_client = container_client.get_blob_client(blob_name)
    resolved_type = content_type or _guess_content_type(blob_name)
    settings = ContentSettings(content_type=resolved_type, cache_control=cache_control)
    blob_client.upload_blob(file_bytes, overwrite=True, content_settings=settings)
    return blob_name


def optimize_and_upload(blob_name, file_path, cache_control="public, max-age=36000"):
    """Optimize image/PDF files when applicable and upload to Azure Blob Storage."""
    ext = os.path.splitext(file_path)[1].lower()

    if ext in [".jpg", ".jpeg", ".png"]:
        try:
            with Image.open(file_path) as img:
                if img.mode in ("RGBA", "P"):
                    img = img.convert("RGB")
                if img.width > 1920 or img.height > 1080:
                    img.thumbnail((1920, 1080), Image.Resampling.LANCZOS)

                out_io = io.BytesIO()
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
                page.compress_content_streams()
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

    return upload_file(blob_name, file_path, cache_control=cache_control)


def delete_blob(blob_name):
    """Delete a single blob from Azure Blob Storage."""
    if not blob_name:
        return False

    settings = _get_blob_settings()
    active_prefix = _get_active_prefix(settings)
    extracted = _extract_blob_name(
        blob_name,
        active_prefix,
        settings["account_name"],
        settings["container_name"],
        unquote_raw=False,
        allow_legacy_prod=False,
    )
    if not extracted:
        return False

    container_client = get_container_client()
    blob_client = container_client.get_blob_client(extracted)
    try:
        blob_client.delete_blob()
        return True
    except Exception as e:
        print(f"Failed to delete blob {extracted}: {e}")
        return False


def delete_folder(prefix):
    """Delete all blobs matching a prefix and return the number of deleted blobs."""
    container_client = get_container_client()
    blobs_to_delete = container_client.list_blobs(name_starts_with=prefix)
    deleted_count = 0
    for blob in blobs_to_delete:
        container_client.delete_blob(blob.name)
        deleted_count += 1
    return deleted_count


def download_blob_bytes(blob_name):
    """Download blob bytes directly from Azure Blob Storage using SDK."""
    if not blob_name:
        raise ValueError("blob_name is required for download.")

    settings = _get_blob_settings()
    active_prefix = _get_active_prefix(settings)
    extracted = _extract_blob_name(
        blob_name,
        active_prefix,
        settings["account_name"],
        settings["container_name"],
        unquote_raw=True,
        allow_legacy_prod=True,
    )
    if not extracted:
        raise ValueError("Blob URL does not match configured container.")
    name = extracted

    container_client = get_container_client()
    blob_client = container_client.get_blob_client(name)
    return blob_client.download_blob().readall()


def get_sas_url(blob_name, expiry_hours=10, is_image=False, as_attachment=False):
    """Generate a SAS URL for a blob (or comma-separated list of blobs)."""
    if not blob_name:
        return None

    settings = _get_blob_settings()
    account_name = settings["account_name"]
    account_key = settings["account_key"]
    container_name = settings["container_name"]

    if is_image:
        now = datetime.utcnow()
        fixed_now = datetime(now.year, now.month, 1)
        expiry_time = fixed_now + timedelta(days=365 * 10)
    else:
        expiry_time = datetime.utcnow() + timedelta(hours=expiry_hours)

    active_prefix = _get_active_prefix(settings)

    def process_single(raw):
        raw = raw.strip()
        if not raw:
            return ""

        name = _extract_blob_name(
            raw,
            active_prefix,
            account_name,
            container_name,
            unquote_raw=False,
            allow_legacy_prod=True,
        )
        if name is None:
            # External URL or unrelated container URL
            return raw

        if not account_name or not account_key:
            raise ValueError(
                "Azure Account Name or Key is missing. Cannot generate SAS."
            )

        guessed_type = _guess_content_type(name)
        filename = os.path.basename(name)
        disposition_type = "attachment" if as_attachment else "inline"
        content_disposition = (
            f'{disposition_type}; filename="{filename}"'
            if filename
            else disposition_type
        )

        sas_token = generate_blob_sas(
            account_name=account_name,
            container_name=container_name,
            blob_name=name,
            account_key=account_key,
            permission=BlobSasPermissions(read=True),
            expiry=expiry_time,
            content_disposition=content_disposition,
            content_type=guessed_type,
        )

        raw_sas_url = f"{active_prefix}{name}?{sas_token}"
        if name.lower().endswith((".xlsx", ".xls", ".doc", ".docx", ".ppt", ".pptx")):
            return f"https://view.officeapps.live.com/op/view.aspx?src={urllib.parse.quote(raw_sas_url)}"
        return raw_sas_url

    if "," in blob_name:
        urls = [process_single(u) for u in blob_name.split(",")]
        return ",".join(u for u in urls if u)

    return process_single(blob_name)
