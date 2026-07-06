import os
import json
import urllib.request
import urllib.parse
import urllib.error
import ssl
import logging
from typing import Optional, Dict, Any

TENANT_ID = os.getenv("ONEDRIVE_TENANT_ID")
CLIENT_ID = os.getenv("ONEDRIVE_CLIENT_ID")
CLIENT_SECRET = os.getenv("ONEDRIVE_CLIENT_SECRET")
USER_ID = os.getenv(
    "ONEDRIVE_USER_ID"
)  # Should be the OneDrive user principal name or ID


def create_ssl_context():
    """Create SSL context that bypasses verification to avoid recursion issues."""
    ssl_context = ssl.create_default_context()
    ssl_context.check_hostname = False
    ssl_context.verify_mode = ssl.CERT_NONE
    return ssl_context


def make_http_request(
    url: str,
    method: str = "GET",
    headers: Dict[str, str] = None,
    data: bytes = None,
    json_data: dict = None,
    timeout: int = 30,
) -> Dict[str, Any]:
    """Make HTTP request using urllib with proper error handling."""

    if headers is None:
        headers = {}

    # Handle JSON data
    if json_data is not None:
        data = json.dumps(json_data).encode("utf-8")
        if "Content-Type" not in headers:
            headers["Content-Type"] = "application/json"

    ssl_context = create_ssl_context()

    try:
        req = urllib.request.Request(url, data=data, headers=headers, method=method)

        with urllib.request.urlopen(
            req, context=ssl_context, timeout=timeout
        ) as response:
            response_data = response.read().decode("utf-8")
            status_code = response.getcode()

            # For DELETE requests, return status info
            if method == "DELETE":
                return {
                    "status_code": status_code,
                    "success": status_code in [200, 204],
                }

            # Try to parse as JSON, return as string if it fails
            try:
                return (
                    json.loads(response_data)
                    if response_data
                    else {"status_code": status_code}
                )
            except json.JSONDecodeError:
                return {"response": response_data, "status_code": status_code}

    except urllib.error.HTTPError as e:
        error_body = ""
        try:
            error_body = e.read().decode("utf-8") if e.fp else str(e)
        except:
            error_body = str(e)

        logging.error(f"HTTP Error {e.code}: {error_body}")

        # Handle specific HTTP codes
        if e.code == 404:
            return {"error": "Not found", "status_code": 404}

        # Try to parse error as JSON
        try:
            error_json = json.loads(error_body)
            raise Exception(f"HTTP {e.code}: {error_json}")
        except json.JSONDecodeError:
            raise Exception(f"HTTP {e.code}: {error_body}")

    except urllib.error.URLError as e:
        logging.error(f"URL Error: {e.reason}")
        raise Exception(f"Network error: {e.reason}")
    except Exception as e:
        logging.error(f"Request failed: {str(e)}")
        raise


def get_token():
    """Get OneDrive access token using client credentials flow."""
    url = f"https://login.microsoftonline.com/{TENANT_ID}/oauth2/v2.0/token"
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    data = {
        "grant_type": "client_credentials",
        "client_id": CLIENT_ID,
        "client_secret": CLIENT_SECRET,
        "scope": "https://graph.microsoft.com/.default",
    }

    data_encoded = urllib.parse.urlencode(data).encode("utf-8")
    response = make_http_request(url, method="POST", headers=headers, data=data_encoded)

    if "access_token" not in response:
        raise Exception(f"Failed to get access token: {response}")

    return response["access_token"]


def get_users(access_token):
    """Get list of users."""
    url = "https://graph.microsoft.com/v1.0/users"
    headers = {"Authorization": f"Bearer {access_token}"}
    return make_http_request(url, headers=headers)


def create_folder(access_token, folder_name):
    """Create a folder in OneDrive root."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/root/children"
    headers = {"Authorization": f"Bearer {access_token}"}
    json_data = {
        "name": folder_name,
        "folder": {},
        "@microsoft.graph.conflictBehavior": "fail",
    }
    return make_http_request(url, method="POST", headers=headers, json_data=json_data)


def ensure_nested_folder(access_token, base_folder_name, nested_folder_name=None):
    """
    Ensure that a base folder (and optionally a nested folder) exists.
    Returns the final folder ID.
    This corrected version ensures a dictionary is always returned.
    """
    headers = {"Authorization": f"Bearer {access_token}"}

    # 1. Check/create base folder in root
    search_base_url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/root/children?$filter=name%20eq%20'{urllib.parse.quote(base_folder_name)}'"
    base_resp = make_http_request(search_base_url, headers=headers)

    if "error" in base_resp:
        raise Exception(f"Failed to search for base folder: {base_resp}")

    base_items = base_resp.get("value", [])

    if base_items:
        base_folder_id = base_items[0]["id"]
    else:
        create_url = (
            f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/root/children"
        )
        create_data = {
            "name": base_folder_name,
            "folder": {},
            "@microsoft.graph.conflictBehavior": "fail",
        }
        create_resp = make_http_request(
            create_url, method="POST", headers=headers, json_data=create_data
        )
        if "error" in create_resp:
            raise Exception(f"Failed to create base folder: {create_resp}")
        base_folder_id = create_resp["id"]

    if not nested_folder_name:
        return {"id": base_folder_id}

    # 2. Check/create nested folder inside base
    search_nested_url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{base_folder_id}/children?$filter=name%20eq%20'{urllib.parse.quote(nested_folder_name)}'"
    nested_resp = make_http_request(search_nested_url, headers=headers)

    if "error" in nested_resp:
        raise Exception(f"Failed to search for nested folder: {nested_resp}")

    nested_items = nested_resp.get("value", [])

    if nested_items:
        nested_folder_id = nested_items[0]["id"]
    else:
        create_nested_url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{base_folder_id}/children"
        create_nested_data = {
            "name": nested_folder_name,
            "folder": {},
            "@microsoft.graph.conflictBehavior": "fail",
        }
        create_nested_resp = make_http_request(
            create_nested_url,
            method="POST",
            headers=headers,
            json_data=create_nested_data,
        )
        if "error" in create_nested_resp:
            raise Exception(f"Failed to create nested folder: {create_nested_resp}")
        nested_folder_id = create_nested_resp["id"]

    return {"id": nested_folder_id}


def ensure_multi_folder(access_token, *folders):
    """
    Ensure nested folder structure like:
    base / ticket_23 / pdf_uploads
    Returns final folder ID.
    """

    if len(folders) == 0:
        raise Exception("No folder names provided")

    # LEVEL 1 — root folder
    resp = ensure_nested_folder(access_token, folders[0])
    current_folder_id = resp["id"]

    # LEVEL 2+ — nested inside previous
    for folder in folders[1:]:
        # We need a modified version of ensure_nested_folder for nested operations
        headers = {"Authorization": f"Bearer {access_token}"}

        # Search inside current folder
        search_url = (
            f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/"
            f"{current_folder_id}/children?$filter=name%20eq%20'{urllib.parse.quote(folder)}'"
        )
        search_resp = make_http_request(search_url, headers=headers)

        items = search_resp.get("value", [])

        if items:
            current_folder_id = items[0]["id"]
        else:
            create_url = (
                f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/"
                f"{current_folder_id}/children"
            )
            create_data = {
                "name": folder,
                "folder": {},
                "@microsoft.graph.conflictBehavior": "fail",
            }

            create_resp = make_http_request(
                create_url, method="POST", headers=headers, json_data=create_data
            )

            current_folder_id = create_resp["id"]

    return current_folder_id




def upload_file(access_token, sku_folder_id, folder_name, file_path, file_name):
    """Upload file to OneDrive by folder name."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/root:/{urllib.parse.quote(folder_name)}/{urllib.parse.quote(file_name)}:/content"
    headers = {"Authorization": f"Bearer {access_token}"}

    with open(file_path, "rb") as f:
        file_data = f.read()

    response = make_http_request(url, method="PUT", headers=headers, data=file_data)

    if "error" in response:
        raise Exception(f"Failed to upload file: {response}")

    return response["id"]


def upload_file_by_id(access_token, folder_id, file_path, file_name):
    """Upload file to OneDrive by folder ID."""

    # Ensure folder_id is always a string
    if isinstance(folder_id, dict):
        folder_id = folder_id.get("id")
    if not folder_id or not isinstance(folder_id, str):
        raise ValueError(f"Invalid folder_id: {folder_id}")

    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{folder_id}:/{urllib.parse.quote(file_name)}:/content"
    headers = {"Authorization": f"Bearer {access_token}"}

    # Check file size for large file handling
    file_size = os.path.getsize(file_path)

    if file_size > 4 * 1024 * 1024:  # 4MB threshold for resumable upload
        return upload_large_file_by_id(access_token, folder_id, file_path, file_name)

    with open(file_path, "rb") as f:
        file_data = f.read()

    response = make_http_request(url, method="PUT", headers=headers, data=file_data)

    if "error" in response:
        raise Exception(f"Failed to upload file: {response}")

    return response.get("id")


def upload_large_file_by_id(access_token, folder_id, file_path, file_name):
    """Upload large file using resumable upload session."""
    # Create upload session
    session_url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{folder_id}:/{urllib.parse.quote(file_name)}:/createUploadSession"
    headers = {"Authorization": f"Bearer {access_token}"}
    session_data = {"item": {"@microsoft.graph.conflictBehavior": "rename"}}

    session_response = make_http_request(
        session_url, method="POST", headers=headers, json_data=session_data
    )

    if "error" in session_response:
        raise Exception(f"Failed to create upload session: {session_response}")

    upload_url = session_response["uploadUrl"]

    # Upload file in chunks
    chunk_size = 320 * 1024  # 320KB chunks
    file_size = os.path.getsize(file_path)

    with open(file_path, "rb") as f:
        bytes_uploaded = 0

        while bytes_uploaded < file_size:
            chunk_start = bytes_uploaded
            chunk_end = min(bytes_uploaded + chunk_size - 1, file_size - 1)
            chunk_data = f.read(chunk_size)

            headers = {
                "Content-Length": str(len(chunk_data)),
                "Content-Range": f"bytes {chunk_start}-{chunk_end}/{file_size}",
            }

            response = make_http_request(
                upload_url, method="PUT", headers=headers, data=chunk_data
            )

            bytes_uploaded += len(chunk_data)

            # If upload is complete, return the item ID
            if "id" in response:
                return response["id"]

    raise Exception("Upload completed but no item ID returned")


def list_folder_contents(access_token, folder_name):
    """List contents of a folder by name."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/root:/{folder_name}:/children"
    headers = {"Authorization": f"Bearer {access_token}"}
    return make_http_request(url, headers=headers)


def get_public_link(access_token, item_id):
    """Create public sharing link for a file."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{item_id}/createLink"
    headers = {"Authorization": f"Bearer {access_token}"}
    json_data = {"type": "view", "scope": "anonymous"}
    return make_http_request(url, method="POST", headers=headers, json_data=json_data)


def get_file_detail(access_token, item_id):
    """Get file details by item ID."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{item_id}"
    headers = {"Authorization": f"Bearer {access_token}"}
    return make_http_request(url, headers=headers)


def update_file_name(access_token, item_id, new_name):
    """Update file name."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{item_id}"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    json_data = {"name": new_name}
    return make_http_request(url, method="PATCH", headers=headers, json_data=json_data)


def delete_file(access_token, item_id):
    """Delete a file by item ID."""
    url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{item_id}"
    headers = {"Authorization": f"Bearer {access_token}"}
    response = make_http_request(url, method="DELETE", headers=headers)
    return response.get("success", False)


def delete_folder(access_token, folder_name, parent_folder_id=None):
    """
    Deletes a folder by name. If parent_folder_id is None or 0, searches in root.
    Returns True if deleted, False if not found.
    """
    headers = {"Authorization": f"Bearer {access_token}"}

    # Properly encode the OData filter parameter
    if parent_folder_id:
        search_url = f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{parent_folder_id}/children"
        search_url += f"?$filter=name%20eq%20'{urllib.parse.quote(folder_name)}'"
    else:
        search_url = (
            f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/root/children"
        )
        search_url += f"?$filter=name%20eq%20'{urllib.parse.quote(folder_name)}'"

    search_resp = make_http_request(search_url, headers=headers)

    # Handle case when parent folder itself doesn't exist
    if "error" in search_resp and search_resp.get("status_code") == 404:
        return False

    if "error" in search_resp:
        raise Exception(f"Failed to search for folder: {search_resp}")

    items = search_resp.get("value", [])

    if not items:
        return False  # Folder not found

    folder_id = items[0]["id"]

    # Delete the folder
    delete_url = (
        f"https://graph.microsoft.com/v1.0/users/{USER_ID}/drive/items/{folder_id}"
    )
    delete_resp = make_http_request(delete_url, method="DELETE", headers=headers)

    return delete_resp.get("success", False)


def cleanup_local_files():
    """Clean up uploaded files from local storage."""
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


# Test function to verify the conversion works
def test_onedrive_connection():
    """Test OneDrive connection using urllib-based methods."""
    try:
        logging.info("Testing OneDrive connection with urllib...")

        # Test token acquisition
        token = get_token()
        logging.info("✓ Token obtained successfully")

        # Test folder operations
        test_folder_id = ensure_nested_folder(token, "test_folder")
        logging.info(f"✓ Test folder created/found: {test_folder_id}")

        logging.info("OneDrive connection test completed successfully!")
        return True

    except Exception as e:
        logging.error(f"OneDrive connection test failed: {e}")
        return False
