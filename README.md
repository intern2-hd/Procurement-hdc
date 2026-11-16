# Hair Drama Internal System

## Overview

This repository contains the Hair Drama management system for internal use. The application is built with Flask and supports both Microsoft SQL Server and PostgreSQL databases.

## Environment Variables

The application requires the following environment variables to be set in a `.env` file at the root of the project:

### Client Environment Variables

```
NODE_ENV=(“production” in production otherwise remove it)
NEXT_PUBLIC_API_BASE_URL=your_api_base_url
```

### Server Environment Variables

```
# Flask App Config
FLASK_ENV=production
FLASK_SECRET_KEY=your_secret_key
UPLOAD_FOLDER=uploads/

# Database Variant: Set to ‘postgres’
DB_VARIANT=postgres

# PostgreSQL Credentials (used when DB_VARIANT=postgres)
PG_HOST=localhost
PG_PORT=5432
PG_DATABASE=your_postgres_db
PG_USER=your_postgres_user
PG_PASSWORD=your_postgres_password

# Redis Configuration
REDIS_URL=your_redis_url_of_redis_db

# API Key to access Product Bulk Export API
OUTBOUND_API_KEY=your_api_key_to_access_product_bulk_export_api

# OneDrive App Configuration
ONEDRIVE_TENANT_ID=tenat_id_of_your_onedrive_app
ONEDRIVE_CLIENT_ID=client_id_of_your_onedrive_app
ONEDRIVE_CLIENT_SECRET=client_secret_key_of_your_onedrive_app
ONEDRIVE_USER_ID=your_onedrive_user_id

# OneDrive Folders Unique ID
ONEDRIVE_PRODUCT_IMAGES_FOLDER_ID=unique_id_of_onedrive_product_images_folder
ONEDRIVE_PURCHASE_ORDERS_FOLDER_ID=unique_id_of_onedrive_purchase_orders_folder

# Email Configurations
CC=emails_in_cc_in_comma_separated_format
MAIL_DEFAULT_SENDER=mail_id_to_send_email
MAIL_PASSWORD=app_password_of_sender_email
MAIL_PORT=465
MAIL_RECIPIENT=recipient_mail_id
MAIL_USERNAME=mail_id_to_send_email
```

## Installation

### Prerequisites

- Python 3.8+
- PostgreSQL database

### Setup Steps

1. Clone the repository:

   ```bash
   git clone https://github.com/yourusername/hairdrama-internal.git
   cd hairdrama-internal
   ```

2. Create a virtual environment:

   ```bash
   cd server
   python -m venv .venv
   ```

3. Activate the virtual environment:

   - Windows: `venv\Scripts\activate`
   - Mac/Linux: `source venv/bin/activate`

4. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

5. Create a `.env` file in the project root and add the environment variables as shown above.

6. Initialize the database:

   ```bash
   flask --app core/server.py db upgrade
   ```

7. Install required Fronted modules:

   ```bash
   cd client
   npm install
   ```

8. Start the Frontend and Backend:

   ```bash
   npm run buid
   npm run start
   ```

   ```bash
   flask --app core/server.py run --port=8000 --debug
   ```

9. Now you can test the website in your local machine at port 3000 and the backend will be running at port 8000.

## Local Development with Azure Blob Storage (Azurite)

To avoid using the production Azure Blob Storage for local testing, we use the **Azurite** local emulator.

### 1. Update your `.env` File

Replace your Azure configuration in your local `.env` with the default Azurite credentials:

```env
AZURE_STORAGE_CONNECTION_STRING="DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;"
AZURE_STORAGE_ACCOUNT_NAME="devstoreaccount1"
AZURE_STORAGE_CONTAINER_NAME="hairdrama"
AZURE_BLOB_BASE_URL="http://127.0.0.1:10000/devstoreaccount1/hairdrama"
```

### 2. Start Azurite in Docker

Azurite is configured in the project's `docker-compose.yml`. To start it, simply open your terminal and run:

```bash
docker-compose up -d azurite
```

_Note: Because it is set to `restart: unless-stopped`, it will automatically start in the background whenever Docker is running on your machine. You only need to run this command once!_

### 3. Sync Production Blobs to Local (One-Time Setup)

To get the existing files/images from production so you can see them locally:

1. Open [Azure Storage Explorer](https://azure.microsoft.com/en-us/products/storage/storage-explorer/).
2. Navigate to **Emulator & Attached -> Storage Accounts -> (Emulator - Default Ports) -> Blob Containers**.
3. Right-click and create a container named `hairdrama`.
4. Run the following command in your terminal to download all production data directly into your local emulator (replace `<SAS-Token>` with a valid token):
   ```bash
   azcopy copy 'https://hairdramastorageaccount.blob.core.windows.net/hairdrama?<SAS-Token>' 'http://127.0.0.1:10000/devstoreaccount1/hairdrama' --recursive
   ```

Once this is done, you simply run your frontend and backend normally (`npm run dev` and `flask run`).

## Database Configuration

### PostgreSQL:

If using PostgreSQL (DB_VARIANT=postgres), ensure you have PostgreSQL installed and running.

## Upload Directory

The system uses an upload directory for storing files. Make sure the directory specified in `UPLOAD_FOLDER` exists and has appropriate write permissions.

## Security Notes

- Never commit the `.env` file to version control
- Regularly rotate database credentials
- Set a strong `FLASK_SECRET_KEY` for production environments

### PostgreSQL Connection Issues

- Verify the PostgreSQL server is running

## PO Delivery & Payment Timeline Monitoring Dashboard

This module empowers procurement follow-up executives to monitor delivery delays, contact vendors, split delayed deliveries into dated parts, and monitor linked payment cashflows.

- **Route (Frontend):** `/procurement/po-timeline-monitor`
- **API Base:** `/procurement/monitoring`
- **SOP & User Guide:** [PO_DELIVERY_MONITORING_SOP.md](docs/PO_DELIVERY_MONITORING_SOP.md)
- **Seed Script:** `.venv\Scripts\python.exe scripts/seed_po_delivery_monitoring.py`
- **Automated Tests:** `.venv\Scripts\python.exe -m unittest tests/test_po_split_logic.py`

## Service Invoice Tracker

Procurement users can upload service invoices, track purchase booking due dates, review extracted invoice details, and record Tally purchase booking voucher numbers.
When creating an invoice, select a vendor and one of that vendor's purchase orders; both are saved with the invoice.
Each invoice has an ongoing message thread and an assignable user; sending a reply returns the invoice assignment to its original uploader. User names are shown when available, with email used as the fallback.

- **Route (Frontend):** `/procurement/service-invoice-tracker`
- **API Base:** `/procurement/service-invoice`
- **Supported files:** PDF and PNG, up to 25 MB
- **Invoice fields:** invoice number, bill-to name and address, seller, transaction ID, invoice date/time/value, and payment mode
- **Purchase booking tracking:** due date, pending/booked status, Tally voucher number, and the user/time that completed the booking
- **Invoice conversations:** persistent per-invoice messages and user assignment; replies reassign the invoice to its uploader
- **Extraction:** PDF text and PNG/scanned-PDF OCR are best-effort; review and correct extracted fields before relying on them. OCR requires Tesseract, included in the server Docker image.
- **Database migration:** `flask --app core/server.py db upgrade`

## License

All rights reserved. This code is proprietary to Hair Drama Company.
