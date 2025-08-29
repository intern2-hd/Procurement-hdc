# File: server/core/libs/backup_service.py

import os
import subprocess
import datetime
import logging
import requests
import json
from dotenv import load_dotenv

# Import the onedrive library to handle folder creation and uploads
from core.libs import one_drive

# Load environment variables for local development
load_dotenv()

# DB Credentials from environment variables
PG_HOST = os.getenv("PG_HOST")
PG_PORT = os.getenv("PG_PORT")
PG_DATABASE = os.getenv("PG_DATABASE")
PG_USER = os.getenv("PG_USER")
PG_PASSWORD = os.getenv("PG_PASSWORD")

# Supabase API Credentials
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

# OneDrive App Credentials from environment variables
ONEDRIVE_TENANT_ID = os.getenv("ONEDRIVE_TENANT_ID")
ONEDRIVE_CLIENT_ID = os.getenv("ONEDRIVE_CLIENT_ID")
ONEDRIVE_CLIENT_SECRET = os.getenv("ONEDRIVE_CLIENT_SECRET")
ONEDRIVE_USER_ID = os.getenv("ONEDRIVE_USER_ID")


def get_pg_dump_path():
    """
    Returns the appropriate pg_dump path based on the operating system.
    """
    # Check if the operating system is Windows
    if os.name == 'nt':
        return r"C:\Program Files\PostgreSQL\17\bin\pg_dump.exe"
    # For Linux and other Unix-like systems, pg_dump is usually in the PATH
    else:
        return "pg_dump"

def run_backup():
    """
    Runs the PostgreSQL pg_dump command to create a backup file.
    """
    logging.info("Starting PostgreSQL database backup process...")
    # Generate a dynamic filename
    backup_filename = "daily_backup.sql"
    # Store the backup file in the temporary directory
    backup_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "backups", backup_filename)
    # Create the directory if it does not exist
    os.makedirs(os.path.dirname(backup_path), exist_ok=True)

    # Get the correct path for pg_dump
    pg_dump_path = get_pg_dump_path()

    # Construct the pg_dump command
    command = [
        pg_dump_path,
        f"postgresql://{PG_USER}:{PG_PASSWORD}@{PG_HOST}:{PG_PORT}/{PG_DATABASE}",
        "--format=plain",
        "--no-owner",
        f"--file={backup_path}"
    ]
    try:
        # Run the pg_dump command
        result = subprocess.run(command, check=True, capture_output=True, text=True)
        logging.info(f"Backup command executed successfully. Backup file created at: {backup_path}")
        return backup_path, backup_filename
    except subprocess.CalledProcessError as e:
        logging.error(f"Error during database backup: {e.stderr}")
        return None, None
    except Exception as e:
        logging.error(f"An unexpected error occurred: {e}")
        return None, None

def upload_to_onedrive(file_path, file_name):
    """
    Uploads the backup file to a fixed OneDrive folder (Backups) replacing the existing file.
    """
    try:
        access_token = one_drive.get_token()
    except Exception as e:
        logging.error(f"Failed to get OneDrive access token: {e}")
        return False
    
    # Check for and create the 'Backups' folder if it doesn't exist
    try:
        folder_id_response = one_drive.ensure_nested_folder(access_token, "Backups")
        folder_id = folder_id_response.get("id")
    except Exception as e:
        logging.error(f"Failed to create or find 'Backups' folder: {e}")
        return False

    if not folder_id:
        logging.error("Backup folder ID is missing.")
        return False

    # The upload URL uses the folder ID to ensure the file goes to the right place
    upload_url = (
        f"https://graph.microsoft.com/v1.0/users/{ONEDRIVE_USER_ID}/drive/items/"
        f"{folder_id}:/{file_name}:/content"
    )

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/octet-stream",
    }

    try:
        with open(file_path, "rb") as file_data:
            response = requests.put(upload_url, headers=headers, data=file_data)
            response.raise_for_status()
            logging.info(f"File uploaded successfully to OneDrive.")
            return True
    except requests.exceptions.RequestException as e:
        logging.error(f"Error uploading file to OneDrive: {e.response.text if e.response else e}")
        return False
    except OSError as e:
        logging.error(f"Error reading backup file: {e}")
        return False


def backup_and_upload():
    """
    Runs the backup and uploads to OneDrive.
    """
    file_path, file_name = run_backup()
    if file_path:
        success = upload_to_onedrive(file_path, file_name)
        if success:
            logging.info("Backup and upload process completed successfully.")
        else:
            logging.error("Upload failed.")
            # Remove the local backup file if the upload fails
            os.remove(file_path)
            logging.info(f"Removed local backup file due to upload failure.")
    else:
        logging.error("Backup failed.")


def restore_from_onedrive():
    """
    Gets the public URL of the daily backup file from OneDrive and
    calls the Supabase Restore API with that URL.
    """
    logging.info("Starting database restore process from OneDrive...")
    backup_filename = "daily_backup.sql"

    try:
        access_token = one_drive.get_token()
    except Exception as e:
        logging.error(f"Failed to get OneDrive access token: {e}")
        return {"status": "error", "message": "Failed to authenticate with OneDrive."}
    
    # 1. Find the file item ID in the 'Backups' folder
    try:
        folder_search_url = f"https://graph.microsoft.com/v1.0/users/{ONEDRIVE_USER_ID}/drive/root/children?$filter=name%20eq%20'Backups'"
        headers = {"Authorization": f"Bearer {access_token}"}
        folder_resp = one_drive.make_http_request(folder_search_url, headers=headers)
        
        if not folder_resp.get("value"):
            logging.error("Backups folder not found on OneDrive.")
            return {"status": "error", "message": "Backups folder not found on OneDrive."}

        folder_id = folder_resp["value"][0]["id"]
        
        file_search_url = f"https://graph.microsoft.com/v1.0/users/{ONEDRIVE_USER_ID}/drive/items/{folder_id}/children?$filter=name%20eq%20'{backup_filename}'"
        file_resp = one_drive.make_http_request(file_search_url, headers=headers)
        
        if not file_resp.get("value"):
            logging.error(f"Backup file '{backup_filename}' not found in Backups folder.")
            return {"status": "error", "message": f"Backup file '{backup_filename}' not found on OneDrive."}

        item_id = file_resp["value"][0]["id"]

        logging.info(f"Found backup file on OneDrive with item ID: {item_id}")

    except Exception as e:
        logging.error(f"Error finding backup file on OneDrive: {e}")
        return {"status": "error", "message": f"Error finding backup file on OneDrive: {e}"}

    # 2. Get a public sharing link for the file
    try:
        link_response = one_drive.get_public_link(access_token, item_id)
        if "error" in link_response:
            logging.error(f"Failed to create public link: {link_response}")
            return {"status": "error", "message": "Failed to create public link for backup file."}
        
        public_url = link_response["link"]["webUrl"]
        logging.info(f"Obtained public URL for restore: {public_url}")

    except Exception as e:
        logging.error(f"Error getting public link from OneDrive: {e}")
        return {"status": "error", "message": f"Error getting public URL from OneDrive: {e}"}

    # 3. Call the Supabase Restore API
    try:
        project_ref = SUPABASE_URL.split('.')[0].split('//')[1]
        
        supabase_restore_api = f"https://api.supabase.com/v1/projects/{project_ref}/restore"
        
        # Use both headers for definitive authentication
        headers = {
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}", 
            "Content-Type": "application/json"
        }
        payload = {
            "backup_url": public_url
        }

        response = requests.post(supabase_restore_api, headers=headers, data=json.dumps(payload))
        response.raise_for_status()

        logging.info("Supabase Restore API called successfully.")
        return {"status": "success", "message": "Supabase Restore API called successfully. The restore process is now in progress."}

    except requests.exceptions.RequestException as e:
        logging.error(f"Error calling Supabase Restore API: {e.response.text if e.response else e}")
        return {"status": "error", "message": f"Error calling Supabase Restore API: {e.response.text if e.response else e}"}
    except Exception as e:
        logging.error(f"An unexpected error occurred during restore: {e}")
        return {"status": "error", "message": f"An unexpected error occurred: {e}"}