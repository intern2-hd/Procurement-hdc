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

If using PostgreSQL (DBVARIANT=postgres), ensure you have PostgreSQL installed and running.

## Upload Directory

The system uses an upload directory for storing files. Make sure the directory specified in `UPLOADFOLDER` exists and has appropriate write permissions.

## Security Notes

- Never commit the `.env` file to version control
- Regularly rotate database credentials
- Set a strong `FLASKSECRETKEY` for production environments

### PostgreSQL Connection Issues

- Verify the PostgreSQL server is running

## License

All rights reserved. This code is proprietary to Hair Drama Company.
