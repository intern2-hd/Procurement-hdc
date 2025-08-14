# Hair Drama Internal System



## All the code should be first merged to dev branch and then to main branch. No code should be directly merged to the main branch.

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

## Database Configuration

### PostgreSQL

If using PostgreSQL (DB_VARIANT=postgres), ensure you have PostgreSQL installed and running.

## Upload Directory

The system uses an upload directory for storing files. Make sure the directory specified in `UPLOAD_FOLDER` exists and has appropriate write permissions.

## Security Notes

- Never commit the `.env` file to version control
- Regularly rotate database credentials
- Set a strong `FLASK_SECRET_KEY` for production environments

### PostgreSQL Connection Issues

- Verify the PostgreSQL server is running

## License

All rights reserved. This code is proprietary to Hair Drama Company.
