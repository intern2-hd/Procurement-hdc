
from flask import Blueprint
from core.libs.jwt import check_jwt
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.user_helper import role_required, api_key_required
from core.libs.backup_service import backup_and_upload

# Create a blueprint for the backup API
backup_resources = Blueprint("backup_resources", __name__)

# Use the new decorator to secure the API with the API key
@backup_resources.route("/run", methods=["POST"], strict_slashes=False)
@api_key_required
def run_backup_api():
    """
    API endpoint to trigger a database backup and upload it to OneDrive.
    """
    try:
        backup_and_upload()
        return APIResponse.respond({"message": "Database backup initiated successfully."}, 200)
    except Exception as e:
        return HDCoError.server_error(rollback_db=False, error=e)

