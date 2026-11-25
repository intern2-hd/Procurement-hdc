# Hair Drama Internal System

## Overview

This repository contains the Hair Drama management system for internal use. The application is built with Flask and supports both Microsoft SQL Server and PostgreSQL databases.

## Azure deployment and operations

Production deploys from `main` to `rg-procure-prod-01`; UAT deploys from `staging`
to `rg-procure-uat-01`. Development is tracked on `dev`; its Azure deployment
resources/workflow have not been configured. The current backend in Production is
`ca-procure-api-prod-v2`.

- [CI/CD deployment, upgrades and troubleshooting](Documentation/14-CI-CD-Deployment-Guide.md)
- [Expiry register, renewals and secret rotation](Documentation/15-Expiry-and-Secret-Rotation.md)
- [Azure and local setup](Documentation/13-Deployment-and-Setup.md)
- [Production checklist](.github/PRODUCTION_DEPLOYMENT.md) and [UAT checklist](.github/UAT_DEPLOYMENT.md)

These guides supersede historical Vercel/Render deployment instructions. Deployment
settings are GitHub environment **secrets**; backend credentials are Azure Key Vault
references bound to Container App environment variables. The current image workflows
perform no backups or database migrations. Documentation-only pushes do not deploy.

## Authentication and access provisioning

The application supports the existing email/phone and password or magic-link login, and Microsoft Entra ID single sign-on (SSO) for internal users. Vendor accounts use the separate vendor login and phone/OTP flow; vendor role ID `6` is not eligible for Entra sign-in.

### Microsoft Entra SSO

From `/auth/login`, an internal user can select **Sign in with Microsoft**. The backend starts the Entra authorization-code flow, validates the callback state against the browser session, redeems the returned code, and reads the verified identity profile. The application matches the normalized Entra email (`mail`, falling back to `userPrincipalName`) against the Procure users table. Entra authentication establishes the identity; an active Procure user record is still required for application access.

- If the matching Procure user is **active**, the backend issues a short-lived, one-time handoff code. The frontend exchanges it for the Procure session token and routes the user according to their application role.
- If the matching user is **pending** or **blocked**, sign-in is stopped and the user receives the corresponding status message.
- If the identity has no matching Procure user, the backend creates or reuses an access request and sends the user back to login with a pending-review message. No Procure session token is issued while the request is pending.

### Requesting access when the Entra identity is not in Procure

An organization-managed Entra account alone does not create a Procure account. On the first successful Entra authentication for an email absent from the Procure users table, the backend records a pending request in `access_requests`, including the email, display name, Entra tenant ID, and Entra object ID. The tenant/object identity is unique, and repeat sign-ins reuse the existing request instead of creating duplicates. The user is told that the request is awaiting review.

An active user with the `is_super_admin` flag can open `/users` and select the **Access Requests** tab. Admin or developer application role by itself does not grant this review permission. A Super Admin can:

- **Approve** a pending request by selecting an eligible application role. Approval creates or activates the matching Procure user, records the chosen role and reviewer, marks the request approved, and attempts to email the requester. The requester must sign in again with Microsoft to establish a session. Vendor role ID `6` is rejected because vendors use the separate OTP flow.
- **Block** a pending request. A repeat Entra sign-in for a blocked request is denied with a blocked-request message; it does not create a Procure session.

The access-request list and approve/block operations are protected by the backend and require `is_super_admin=true`. Super Admin is a separate user flag, not an Entra tenant role. Existing authentication configuration is described under [Environment Variables](#environment-variables); the focused sign-in and access-request UAT scenarios are in [UAT-Documentation](UAT-Documentation/README.md).

## Environment Variables

For local/test development, configure the following settings in private environment files. For Azure, use the Key Vault/Container App configuration and GitHub deployment secrets described above:

### Client Environment Variables

```
NODE_ENV=(“production” in production otherwise remove it)
NEXT_PUBLIC_API_BASE_URL=your_api_base_url
```

### Server Environment Variables

```
# Flask App Config
FLASKENV=production
FLASKSECRETKEY=your_secret_key
UPLOADFOLDER=uploads/

# Database Variant: Set to ‘postgres’
DBVARIANT=postgres

# PostgreSQL Credentials (used when DBVARIANT=postgres)
PGHOST=localhost
PGPORT=5432
PGDATABASE=your_postgres_db
PGUSER=your_postgres_user
PGPASSWORD=your_postgres_password

# Redis Configuration
REDISURL=your_redis_url_of_redis_db

# API Key to access Product Bulk Export API
OUTBOUNDAPIKEY=your_api_key_to_access_product_bulk_export_api

# OneDrive App Configuration
ONEDRIVETENANTID=tenat_id_of_your_onedrive_app
ONEDRIVECLIENTID=client_id_of_your_onedrive_app
ONEDRIVECLIENTSECRET=client_secret_key_of_your_onedrive_app
ONEDRIVEUSERID=your_onedrive_user_id

# OneDrive Folders Unique ID
ONEDRIVEPRODUCTIMAGESFOLDERID=unique_id_of_onedrive_product_images_folder
ONEDRIVEPURCHASEORDERSFOLDERID=unique_id_of_onedrive_purchase_orders_folder

# Email Configurations
CC=emails_in_cc_in_comma_separated_format
MAILDEFAULTSENDER=mail_id_to_send_email
MAILPASSWORD=app_password_of_sender_email
MAILPORT=465
MAILRECIPIENT=recipient_mail_id
MAILUSERNAME=mail_id_to_send_email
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

5. Create a private `server/.env` with approved local/test values. Configure the frontend separately in `client/.env.local`.

6. Initialize an approved local/test database only (deployed schema changes require a separate reviewed release procedure):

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
   npm run build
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
AZURESTORAGECONNECTIONSTRING="DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;BlobEndpoint=http://127.0.0.1:10000/devstoreaccount1;"
AZURESTORAGEACCOUNTNAME="devstoreaccount1"
AZURESTORAGECONTAINERNAME="hairdrama"
AZUREBLOBBASEURL="http://127.0.0.1:10000/devstoreaccount1/hairdrama"
```

### 2. Start Azurite in Docker

Azurite is configured in the project's `docker-compose.yml`. To start it, simply open your terminal and run:

```bash
docker-compose up -d azurite
```

_Note: Because it is set to `restart: unless-stopped`, it will automatically start in the background whenever Docker is running on your machine. You only need to run this command once!_

### 3. Sync Production Blobs to Local (One-Time Setup)

For an approved sanitized sample of files/images, obtain the scoped test-data source from the data owner; do not bulk-copy Production personal or business data:

1. Open [Azure Storage Explorer](https://azure.microsoft.com/en-us/products/storage/storage-explorer/).
2. Navigate to **Emulator & Attached -> Storage Accounts -> (Emulator - Default Ports) -> Blob Containers**.
3. Right-click and create a container named `hairdrama`.
4. Run the following command in your terminal to copy the approved test-data source into your local emulator (replace `<SAS-Token>` with a valid token):
   ```bash
   azcopy copy 'https://<approved-test-account>.blob.core.windows.net/<test-container>?<SAS-Token>' 'http://127.0.0.1:10000/devstoreaccount1/hairdrama' --recursive
   ```

Once this is done, you simply run your frontend and backend normally (`npm run dev` and `flask run`).

## Database Configuration

### PostgreSQL:

If using PostgreSQL (DBVARIANT=postgres), ensure you have PostgreSQL installed and running.

## Upload Directory

The system uses an upload directory for storing files. Make sure the directory specified in `UPLOADFOLDER` exists and has appropriate write permissions.

## Security Notes

- Never commit the `.env` file to version control
- Regularly rotate database credentials
- Set a strong `FLASKSECRETKEY` for production environments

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

Procurement users can upload service invoices with a manually entered vendor, purchase order, invoice file, payment due date, assignee, status, and optional comment. Selecting an invoice opens its editable assignment, status, purchase-booking, and payment details alongside its comments. Users can reassign an invoice while posting a comment.

- **Route (Frontend):** `/procurement/service-invoice-tracker`
- **API Base:** `/procurement/service-invoice`
- **Supported files:** PDF and PNG, up to 25 MB
- **Invoice fields:** vendor, purchase order, invoice file, payment due date, purchase booking voucher number, payment number, UTR, amount, and date
- **Invoice statuses:** Invoice Uploaded, Purchase Booking Complete, and Payment Complete
- **Invoice comments:** persistent per-invoice conversation; a comment can keep the current assignment, unassign the invoice, or assign it to another user
- **Database migration:** `flask --app core/server.py db upgrade`

## License

All rights reserved. This code is proprietary to Hair Drama Company.
