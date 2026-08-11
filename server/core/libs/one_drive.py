import os
import urllib.parse
from typing import Optional, Dict, Any

# Mocked out OneDrive integration that reroutes all operations to Azure Blob Storage
# This seamlessly intercepts all legacy MS Graph calls and uploads optimized files to Azure.


def get_token():
    return "azure_dummy_token"


def ensure_nested_folder(access_token, base_folder_name, nested_folder_name=None):
    """Returns a dict with 'id' containing the pseudo folder path"""
    if not nested_folder_name:
        return {"id": base_folder_name}
    return {"id": f"{base_folder_name}/{nested_folder_name}"}


def ensure_multi_folder(access_token, *folders):
    """Returns the pseudo folder path as a string"""
    if len(folders) == 0:
        raise Exception("No folder names provided")
    return "/".join(folders)


def upload_file(access_token, sku_folder_id, folder_name, file_path, file_name):
    blob_name = f"{folder_name}/{file_name}"
    from core.libs.azure_blob import optimize_and_upload

    optimize_and_upload(blob_name, file_path)
    return f"azure-blob-migrated/{blob_name}"


def upload_file_by_id(access_token, folder_id, file_path, file_name):
    if isinstance(folder_id, dict):
        folder_id = folder_id.get("id")

    if not folder_id:
        folder_id = "uncategorized_uploads"

    blob_name = f"{folder_id}/{file_name}"
    from core.libs.azure_blob import optimize_and_upload

    optimize_and_upload(blob_name, file_path)
    return f"azure-blob-migrated/{blob_name}"


def upload_large_file_by_id(access_token, folder_id, file_path, file_name):
    return upload_file_by_id(access_token, folder_id, file_path, file_name)


def get_public_link(access_token, item_id):
    if str(item_id).startswith("azure-blob-migrated/"):
        blob_name = item_id.replace("azure-blob-migrated/", "", 1)
        # We deliberately return JUST the blob_name so that when APIs do .split('?')[0], it perfectly preserves the relative blob_name!
        return {"link": {"webUrl": blob_name}}

    # If it's just a raw blob_name or an absolute URL, get_sas_url handles it nicely too
    from core.libs.azure_blob import get_sas_url

    url = get_sas_url(str(item_id), is_image=True) if item_id else None
    return {"link": {"webUrl": url or str(item_id)}}


def get_file_detail(access_token, item_id):
    return {"id": item_id}


def update_file_name(access_token, item_id, new_name):
    return {"id": item_id, "name": new_name}


def delete_file(access_token, item_id):
    if str(item_id).startswith("azure-blob-migrated/"):
        blob_name = item_id.replace("azure-blob-migrated/", "", 1)
        from core.libs.azure_blob import delete_blob

        delete_blob(blob_name)
        return True
    return False


def delete_folder(access_token, folder_name, parent_folder_id=None):
    return True


def cleanup_local_files():
    import logging

    try:
        if os.path.exists("upload"):
            for file1 in os.listdir("upload"):
                try:
                    file_path = os.path.join("upload", file1)
                    os.remove(file_path)
                    logging.info(f"Deleted local file: {file1}")
                except Exception as e:
                    logging.warning(f"Error deleting {file1}: {e}")
    except Exception as e:
        logging.warning(f"Error during cleanup: {e}")
