import logging

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseUpload

logger = logging.getLogger(__name__)

# Configurable paths and scopes
SERVICE_ACCOUNT_FILE = (
    "service_account.json"  # Change this to your actual JSON key path
)
SCOPES = ["https://www.googleapis.com/auth/drive"]


# Initialize Google Drive Service
def get_drive_service():
    try:
        credentials = service_account.Credentials.from_service_account_file(
            SERVICE_ACCOUNT_FILE, scopes=SCOPES
        )
        service = build("drive", "v3", credentials=credentials)
        logger.info("Google Drive service initialized successfully.")
        return service
    except Exception as e:
        logger.exception(f"Failed to initialize Google Drive service: {e}")
        return None


# Upload a file to Google Drive
def upload_file_to_drive(drive_service, file_path, drive_filename, folder_id):
    try:
        if not drive_service:
            raise Exception("Drive service is not initialized.")

        file_metadata = {"name": drive_filename, "parents": [folder_id]}

        mime_type = "application/pdf"  # Adjust MIME type as needed
        with open(file_path, "rb") as file_stream:
            media = MediaIoBaseUpload(file_stream, mimetype=mime_type)
            uploaded_file = (
                drive_service.files()
                .create(
                    body=file_metadata,
                    media_body=media,
                    fields="id",
                    supportsAllDrives=True,
                )
                .execute()
            )

        file_id = uploaded_file.get("id")
        if file_id:
            logger.info(
                f"File uploaded successfully to Google Drive with ID: {file_id}"
            )
            return file_id
        else:
            logger.error("File upload failed: No file ID returned.")
            return None

    except Exception as e:
        logger.exception(f"Error uploading file to Google Drive: {e}")
        return None
