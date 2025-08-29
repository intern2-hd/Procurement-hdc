# File: server/core/apis/backup.py

from flask import Blueprint
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.user_helper import role_required, api_key_required

# Import both the backup and restore functions from the backup service
from core.libs.backup_service import backup_and_upload, restore_from_onedrive

# Create a blueprint for the backup API
backup_resources = Blueprint("backup_resources", __name__)


@backup_resources.route("/run", methods=["POST"], strict_slashes=False)
@api_key_required
def run_backup_api():
    """
    API endpoint to trigger a database backup and upload it to OneDrive.
    """
    try:
        backup_and_upload()
        return APIResponse.respond(
            {"message": "Database backup initiated successfully."}, 200
        )
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)


@backup_resources.route("/restore", methods=["POST"], strict_slashes=False)
@api_key_required
def restore_database_api():
    """
    API endpoint to trigger a database restore from the latest backup in OneDrive.
    This endpoint calls the Supabase Restore API.
    """
    try:
        # Call the restore function and get its result
        result = restore_from_onedrive()

        # Check the status from the result and respond accordingly
        if result.get("status") == "success":
            return APIResponse.respond({"message": result.get("message")}, 200)
        else:
            # If the restore function returned an error, return a server error
            return HDCoError.server_error(
                rollback_db=False, error=result.get("message")
            )

    except Exception as e:
        # Catch any unexpected errors and return a general server error
        return HDCoError.server_error(rollback_db=False, error=e)
