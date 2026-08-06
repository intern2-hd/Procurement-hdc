import os
from datetime import datetime, timedelta
from azure.storage.blob import (
    BlobServiceClient,
    generate_blob_sas,
    BlobSasPermissions,
    ContentSettings,
)
import mimetypes

# Load settings from env (fallback for testing if env not loaded yet)
CONN_STR = os.getenv("AZURE_STORAGE_CONNECTION_STRING")
CONTAINER_NAME = os.getenv("AZURE_STORAGE_CONTAINER_NAME", "hairdrama")
ACCOUNT_NAME = os.getenv("AZURE_STORAGE_ACCOUNT_NAME", "hairdramastorageaccount")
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
                "AZURE_STORAGE_CONNECTION_STRING is not set in environment."
            )
        _blob_service_client = BlobServiceClient.from_connection_string(CONN_STR)
    return _blob_service_client


def get_container_client():
    client = get_blob_service_client()
    return client.get_container_client(CONTAINER_NAME)


def upload_file(blob_name, file_path):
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
        # Set Cache-Control to 1 year so browsers cache it locally and save Azure costs
        settings = ContentSettings(
            content_type=content_type,
            cache_control="public, max-age=31536000, immutable",
        )
        blob_client.upload_blob(data, overwrite=True, content_settings=settings)

    return blob_name


def upload_file_bytes(blob_name, file_bytes, content_type=None):
    """
    Uploads raw bytes to Azure Blob Storage.
    """
    container_client = get_container_client()
    blob_client = container_client.get_blob_client(blob_name)

    if not content_type:
        content_type = "application/octet-stream"

    settings = ContentSettings(
        content_type=content_type, cache_control="public, max-age=31536000, immutable"
    )
    blob_client.upload_blob(file_bytes, overwrite=True, content_settings=settings)
    return blob_name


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

    return deleted_count


def get_sas_url(blob_name, expiry_hours=1, is_image=False):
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
        expiry_time = datetime.utcnow() + timedelta(days=365 * 10)
    else:
        expiry_time = datetime.utcnow() + timedelta(hours=expiry_hours)

    def process_single(name):
        name = name.strip()
        if not name:
            return ""
        # Extract blob path if it's a full Azure URL
        prefix = f"https://{ACCOUNT_NAME}.blob.core.windows.net/{CONTAINER_NAME}/"
        if name.startswith(prefix):
            name = name[len(prefix) :]
            # Some URLs might have a query string (e.g. old SAS token), strip it
            if "?" in name:
                name = name.split("?")[0]

        # If it's a SharePoint/OneDrive URL or something else, we might just return it as is if it doesn't belong to this blob container?
        # Assuming all images are migrated and are either raw blob names or Azure URLs.
        if "sharepoint.com" in name or "onedrive" in name:
            return name

        sas_token = generate_blob_sas(
            account_name=ACCOUNT_NAME,
            container_name=CONTAINER_NAME,
            blob_name=name,
            account_key=ACCOUNT_KEY,
            permission=BlobSasPermissions(read=True),
            expiry=expiry_time,
        )
        return f"{prefix}{name}?{sas_token}"

    if "," in blob_name:
        urls = [process_single(u) for u in blob_name.split(",")]
        return ",".join(u for u in urls if u)

    return process_single(blob_name)
