# File: server/core/libs/backup_service.py

import os
import subprocess
import datetime
import logging
import requests
import json
import urllib.parse
import psycopg2
from dotenv import load_dotenv

# Import the onedrive library to handle folder creation and uploads
from core.libs import one_drive

# Load environment variables for local development
load_dotenv()

# DB Credentials from environment variables (supporting both PG_VAR and PGVAR formats)
PG_HOST = os.getenv("PG_HOST") or os.getenv("PGHOST")
PG_PORT = os.getenv("PG_PORT") or os.getenv("PGPORT")
PG_DATABASE = os.getenv("PG_DATABASE") or os.getenv("PGDATABASE")
PG_USER = os.getenv("PG_USER") or os.getenv("PGUSER")
PG_PASSWORD = os.getenv("PG_PASSWORD") or os.getenv("PGPASSWORD")


# OneDrive App Credentials from environment variables
ONEDRIVE_TENANT_ID = os.getenv("ONEDRIVE_TENANT_ID") or os.getenv("ONEDRIVETENANTID")
ONEDRIVE_CLIENT_ID = os.getenv("ONEDRIVE_CLIENT_ID") or os.getenv("ONEDRIVECLIENTID")
ONEDRIVE_CLIENT_SECRET = os.getenv("ONEDRIVE_CLIENT_SECRET") or os.getenv("ONEDRIVECLIENTSECRET")
ONEDRIVE_USER_ID = os.getenv("ONEDRIVE_USER_ID") or os.getenv("ONEDRIVEUSERID")


def get_tool_path(tool_name):
    """
    Returns the appropriate path for a given PostgreSQL tool (pg_dump, pg_dumpall, psql)
    based on the operating system.
    """
    if os.name == "nt":
        return rf"C:\Program Files\PostgreSQL\17\bin\{tool_name}.exe"
    else:
        return tool_name


def backup_extensions_list(backup_dir):
    """
    Connects to the database, queries for a list of enabled extensions,
    and saves them to a file.
    """
    logging.info("Backing up the list of enabled extensions...")
    file_path = os.path.join(backup_dir, "extensions.txt")
    conn = None
    try:
        # Use the existing environment variables to connect
        conn = psycopg2.connect(
            host=PG_HOST,
            port=PG_PORT,
            dbname=PG_DATABASE,
            user=PG_USER,
            password=PG_PASSWORD,
        )
        cur = conn.cursor()

        # This SQL query gets all user-installed extensions
        cur.execute("SELECT extname FROM pg_extension WHERE extname != 'plpgsql';")

        extensions = cur.fetchall()

        with open(file_path, "w") as f:
            for ext in extensions:
                f.write(f"{ext[0]}\n")

        logging.info(f"Successfully saved extensions list to: {file_path}")
        cur.close()
        return {"path": file_path, "name": "extensions.txt"}
    except Exception as e:
        logging.error(f"Failed to backup extensions list: {e}")
        return None
    finally:
        if conn is not None:
            conn.close()


def run_backup():
    """
    Runs PostgreSQL commands to create backup files for extensions, roles, schema, and data.
    """
    logging.info("Starting PostgreSQL database backup process...")

    backup_files = {
        "extensions": "extensions.txt",
        "roles": "roles.sql",
        "schema": "schema.sql",
        "data": "data.sql",
    }

    backup_dir = os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "..", "backups"
    )
    os.makedirs(backup_dir, exist_ok=True)

    created_files = []

    extensions_file_info = backup_extensions_list(backup_dir)
    if extensions_file_info:
        created_files.append(extensions_file_info)
    else:
        logging.error("Could not generate extensions list. Aborting backup.")
        return None

    pg_dumpall_path = get_tool_path("pg_dumpall")
    pg_dump_path = get_tool_path("pg_dump")

    env = os.environ.copy()
    if PG_PASSWORD:
        env["PGPASSWORD"] = str(PG_PASSWORD)

    encoded_user = urllib.parse.quote_plus(str(PG_USER or ""))
    encoded_pass = urllib.parse.quote_plus(str(PG_PASSWORD or ""))
    db_url = (
        f"postgresql://{encoded_user}:{encoded_pass}@{PG_HOST}:{PG_PORT}/{PG_DATABASE}"
    )

    roles_path = os.path.join(backup_dir, backup_files["roles"])
    base_roles_cmd = f'"{pg_dumpall_path}" -h "{PG_HOST}" -p {PG_PORT or 5432} -U "{PG_USER}" --roles-only --no-role-passwords'

    excluded_roles = [
        "postgres",
        "pg_database_owner",
        "pg_read_all_data",
        "pg_write_all_data",
        "pg_monitor",
        "pg_read_all_settings",
        "pg_read_all_stats",
        "pg_stat_scan_tables",
        "pg_signal_backend",
        "anon",
        "authenticated",
        "authenticator",
        "dashboard_user",
        "pgbouncer",
        "service_role",
        "supabase_admin",
        "supabase_auth_admin",
        "supabase_etl_admin",
        "supabase_functions_admin",
        "supabase_privileged_role",
        "supabase_read_only_user",
        "supabase_realtime_admin",
        "supabase_replication_admin",
        "supabase_storage_admin",
        "pgsodium_keyholder",
        "pgsodium_keyiduser",
        "pgsodium_keymaker",
        "pgsodium_reader",
    ]

    if os.name == "nt":
        role_filter_parts = [f'findstr /V /C:" ROLE {role}"' for role in excluded_roles]
        grant_filter = 'findstr /V /B /C:"GRANT "'
        roles_command_str = f"{base_roles_cmd} | {' | '.join(role_filter_parts)} | {grant_filter} > \"{roles_path}\""
    else:
        role_filter_parts = [f'grep -v " ROLE {role}"' for role in excluded_roles]
        grant_filter = "grep -v '^GRANT '"
        roles_command_str = f"{base_roles_cmd} | {' | '.join(role_filter_parts)} | {grant_filter} > {roles_path}"

    # --- Commands for Schema and Data ---
    schema_path = os.path.join(backup_dir, backup_files["schema"])
    data_path = os.path.join(backup_dir, backup_files["data"])

    # Base commands without flags that might be unsupported
    schema_base_command = [
        pg_dump_path,
        "-h",
        str(PG_HOST),
        "-p",
        str(PG_PORT or 5432),
        "-U",
        str(PG_USER),
        "-d",
        str(PG_DATABASE),
        "--schema-only",
        "--no-owner",
        "--no-privileges",
        "--exclude-schema=auth",
        "--exclude-schema=extensions",
        "--exclude-schema=graphql",
        "--exclude-schema=graphql_public",
        "--exclude-schema=pgbouncer",
        "--exclude-schema=realtime",
        "--exclude-schema=storage",
        "--exclude-schema=vault",
    ]
    data_command = [
        pg_dump_path,
        "-h",
        str(PG_HOST),
        "-p",
        str(PG_PORT or 5432),
        "-U",
        str(PG_USER),
        "-d",
        str(PG_DATABASE),
        "--data-only",
        "--exclude-schema=auth",
        "--exclude-schema=extensions",
        "--exclude-schema=graphql",
        "--exclude-schema=graphql_public",
        "--exclude-schema=pgbouncer",
        "--exclude-schema=realtime",
        "--exclude-schema=storage",
        "--exclude-schema=vault",
        f"--file={data_path}",
    ]

    try:
        logging.info("Running backup for roles...")
        subprocess.run(
            roles_command_str,
            shell=True,
            check=True,
            capture_output=True,
            text=True,
            env=env,
        )
        logging.info(f"Roles backup created successfully at: {roles_path}")
        created_files.append({"path": roles_path, "name": backup_files["roles"]})

        # --- SMART SCHEMA BACKUP WITH PYTHON FILTERING ---
        logging.info("Running backup for schema with smart filtering...")

        # Run pg_dump and capture its output to memory
        process = subprocess.Popen(
            schema_base_command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
        )
        stdout, stderr = process.communicate()

        if process.returncode != 0:
            raise subprocess.CalledProcessError(
                process.returncode, schema_base_command, output=stdout, stderr=stderr
            )

        # Write to file, filtering out problematic multi-line statements
        with open(schema_path, "w", encoding="utf-8") as f:
            in_event_trigger = False
            for line in stdout.splitlines():
                # Logic to detect and skip entire event trigger blocks
                if line.startswith("CREATE EVENT TRIGGER"):
                    in_event_trigger = True
                if not in_event_trigger:
                    # Filter publications if the flag was not supported
                    if (
                        "--no-publications" not in schema_base_command
                        and line.startswith("CREATE PUBLICATION")
                    ):
                        continue
                    f.write(line + "\n")
                if in_event_trigger and line.endswith(";"):
                    in_event_trigger = False

        logging.info(f"Schema backup created successfully at: {schema_path}")
        created_files.append({"path": schema_path, "name": backup_files["schema"]})

        logging.info("Running backup for data...")
        subprocess.run(
            data_command, check=True, capture_output=True, text=True, env=env
        )
        logging.info(f"Data backup created successfully at: {data_path}")
        created_files.append({"path": data_path, "name": backup_files["data"]})

        return created_files

    except subprocess.CalledProcessError as e:
        logging.error(f"Error during backup: {e.stderr}")
        for file_info in created_files:
            if os.path.exists(file_info["path"]):
                os.remove(file_info["path"])
        return None
    except Exception as e:
        logging.error(f"An unexpected error occurred during backup: {e}")
        return None


def upload_to_azure(files_to_upload):
    """
    Uploads a list of backup files to Azure Blob Storage (Backups folder).
    """
    if not files_to_upload:
        logging.error("No files to upload.")
        return False

    from core.libs.azure_blob import upload_file

    all_successful = True

    for file_info in files_to_upload:
        file_path = file_info["path"]
        file_name = file_info["name"]

        # Use exactly the same filename to overwrite the previous backup
        blob_name = f"backups/{file_name}"

        try:
            logging.info(f"Uploading '{file_name}' to Azure Blob Storage...")
            upload_file(blob_name, file_path)
            logging.info(
                f"File '{file_name}' uploaded successfully to Azure as '{blob_name}'."
            )
        except Exception as e:
            logging.error(f"Error uploading file '{file_name}' to Azure: {e}")
            all_successful = False

    return all_successful


def backup_and_upload():
    """
    Runs the backup and uploads all files to Azure Blob Storage.
    """
    created_files = run_backup()
    if created_files:
        success = upload_to_azure(created_files)
        for file_info in created_files:
            try:
                if os.path.exists(file_info["path"]):
                    os.remove(file_info["path"])
                    logging.info(f"Removed local backup file: {file_info['name']}")
            except OSError as e:
                logging.error(f"Error removing local file {file_info['name']}: {e}")

        if success:
            logging.info("Backup and upload process completed successfully.")
        else:
            logging.error("One or more uploads failed.")
    else:
        logging.error("Backup process failed, no files were created.")


def restore_from_azure():
    """
    Downloads backup files from Azure Blob Storage and restores the database
    by executing them in order using psql.
    It fetches the latest timestamped backups from the 'backups/' folder.
    """
    logging.info("Starting database restore process from Azure Blob Storage...")

    backup_files = ["extensions.txt", "roles.sql", "schema.sql", "data.sql"]
    local_backup_dir = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "..",
        "..",
        "backups",
        "restore_temp",
    )
    os.makedirs(local_backup_dir, exist_ok=True)

    from core.libs.azure_blob import get_sas_url

    # Normally, you would use azure-storage-blob to list the blobs and find the latest.
    # Since this is a specialized backup restore, we use the BlobServiceClient directly.
    from azure.storage.blob import BlobServiceClient

    conn_str = os.getenv("AZURE_STORAGE_CONNECTION_STRING") or os.getenv("AZURESTORAGECONNECTIONSTRING")
    container_name = os.getenv("AZURE_STORAGE_CONTAINER_NAME") or os.getenv("AZURESTORAGECONTAINERNAME", "hairdrama")

    if not conn_str:
        return {"status": "error", "message": "Azure connection string not found."}

    try:
        # Pass api_version to avoid errors with local Azurite emulator, but only if local
        kwargs = {}
        if "127.0.0.1" in conn_str or "UseDevelopmentStorage" in conn_str:
            kwargs["api_version"] = "2023-11-03"

        blob_service_client = BlobServiceClient.from_connection_string(
            conn_str, **kwargs
        )
        container_client = blob_service_client.get_container_client(container_name)

        for filename in backup_files:
            logging.info(f"Downloading '{filename}' from Azure...")
            blob_name = f"backups/{filename}"

            blob_client = container_client.get_blob_client(blob_name)

            if not blob_client.exists():
                logging.warning(
                    f"Backup file {blob_name} does not exist in Azure. Skipping."
                )
                continue

            download_stream = blob_client.download_blob()

            local_path = os.path.join(local_backup_dir, filename)
            with open(local_path, "wb") as f:
                f.write(download_stream.readall())

            logging.info(f"Successfully downloaded '{filename}' to {local_path}")

    except Exception as e:
        logging.error(f"Error downloading files from Azure: {e}")
        return {
            "status": "error",
            "message": f"Error downloading files from Azure: {e}",
        }

    logging.info("Preparing to enable required PostgreSQL extensions...")
    conn = None
    try:
        extensions_path = os.path.join(local_backup_dir, "extensions.txt")
        with open(extensions_path, "r") as f:
            extensions_to_enable = [line.strip() for line in f if line.strip()]

        if not extensions_to_enable:
            logging.info("No custom extensions listed in extensions.txt. Skipping.")
        else:
            conn = psycopg2.connect(
                host=PG_HOST,
                port=PG_PORT,
                dbname=PG_DATABASE,
                user=PG_USER,
                password=PG_PASSWORD,
            )
            conn.autocommit = True
            cur = conn.cursor()

            # Ensure schema "extensions" exists (present in Supabase by default, but not in Azure/vanilla Postgres)
            cur.execute("CREATE SCHEMA IF NOT EXISTS extensions;")

            logging.info(f"Found extensions to enable: {extensions_to_enable}")
            for ext_name in extensions_to_enable:
                # Skip Supabase-specific extensions when restoring to Azure or standard PostgreSQL
                if "supabase" in ext_name.lower():
                    logging.info(f"Skipping platform-specific extension: {ext_name}")
                    continue

                logging.info(f"Enabling extension: {ext_name}")
                try:
                    cur.execute(
                        f'CREATE EXTENSION IF NOT EXISTS "{ext_name}" WITH SCHEMA extensions;'
                    )
                except Exception as ext_err:
                    logging.warning(
                        f"Failed to enable extension '{ext_name}' with schema 'extensions': {ext_err}. Retrying without schema..."
                    )
                    try:
                        cur.execute(f'CREATE EXTENSION IF NOT EXISTS "{ext_name}";')
                    except Exception as fallback_err:
                        logging.warning(
                            f"Could not enable extension '{ext_name}': {fallback_err}"
                        )

            logging.info("All required extensions have been processed.")
            cur.close()

    except FileNotFoundError:
        logging.warning(
            "extensions.txt not found in backup. Cannot automatically enable extensions."
        )
    except Exception as e:
        error_message = f"An error occurred while enabling extensions: {e}"
        logging.error(error_message)
        return {"status": "error", "message": error_message}
    finally:
        if conn is not None:
            conn.close()

    conn = None
    try:
        logging.warning(
            "WIPING PUBLIC SCHEMA. This will delete all existing tables and data."
        )
        conn = psycopg2.connect(
            host=PG_HOST,
            port=PG_PORT,
            dbname=PG_DATABASE,
            user=PG_USER,
            password=PG_PASSWORD,
        )
        conn.autocommit = True
        cur = conn.cursor()
        logging.info("Executing: DROP SCHEMA public CASCADE;")
        cur.execute("DROP SCHEMA public CASCADE;")
        logging.info("Executing: CREATE SCHEMA public;")
        cur.execute("CREATE SCHEMA public;")
        cur.execute("GRANT ALL ON SCHEMA public TO public;")
        cur.close()
        logging.info("Public schema has been wiped and recreated.")
    except Exception as e:
        error_message = f"An error occurred while wiping the schema: {e}"
        logging.error(error_message)
        return {"status": "error", "message": error_message}
    finally:
        if conn is not None:
            conn.close()

    psql_path = get_tool_path("psql")
    encoded_user = urllib.parse.quote_plus(str(PG_USER or ""))
    encoded_pass = urllib.parse.quote_plus(str(PG_PASSWORD or ""))
    db_url = (
        f"postgresql://{encoded_user}:{encoded_pass}@{PG_HOST}:{PG_PORT}/{PG_DATABASE}"
    )

    logging.warning("Starting psql restore process...")

    env = os.environ.copy()
    if PG_PASSWORD:
        env["PGPASSWORD"] = str(PG_PASSWORD)

    try:
        restore_order = ["roles.sql", "schema.sql", "data.sql"]
        filename = None
        for fname in restore_order:
            filename = fname
            local_path = os.path.join(local_backup_dir, filename)
            logging.info(f"Executing restore for: {filename}")

            if filename == "data.sql":
                # Prepend session_replication_role = 'replica' to data.sql
                # to prevent foreign key dependency conflicts and trigger failures during bulk insertion
                logging.info(
                    "Preparing data.sql: setting session_replication_role = 'replica'..."
                )
                temp_prep_path = local_path + ".tmp"
                try:
                    with open(
                        local_path, "r", encoding="utf-8", errors="ignore"
                    ) as src, open(temp_prep_path, "w", encoding="utf-8") as dst:
                        dst.write("SET session_replication_role = 'replica';\n\n")
                        for line in src:
                            # Filter out ALTER TABLE ... TRIGGER ALL which fails on managed/non-superuser cloud DBs
                            if "TRIGGER ALL;" in line:
                                continue
                            dst.write(line)
                        dst.write("\n\nSET session_replication_role = 'origin';\n")
                    os.replace(temp_prep_path, local_path)
                    logging.info("Successfully prepared data.sql with replica role.")
                except Exception as prep_err:
                    logging.warning(
                        f"Could not prepend replication role to data.sql: {prep_err}"
                    )

            command = [
                psql_path,
                "-h",
                str(PG_HOST),
                "-p",
                str(PG_PORT or 5432),
                "-U",
                str(PG_USER),
                "-d",
                str(PG_DATABASE),
                "--file",
                local_path,
                "-a",
            ]

            if filename == "roles.sql":
                # For roles, we don't use single-transaction and don't stop on error
                # because some roles might already exist in the target environment.
                command.extend(["-v", "ON_ERROR_STOP=0"])
                result = subprocess.run(
                    command, check=False, capture_output=True, text=True, env=env
                )
                logging.info(
                    f"Executed restore for: {filename}. Exit code: {result.returncode}"
                )
                if result.returncode != 0:
                    logging.warning(
                        f"Some errors occurred during roles restore (expected if roles already exist): {result.stderr}"
                    )
            else:
                command.extend(["--single-transaction", "-v", "ON_ERROR_STOP=1"])
                result = subprocess.run(
                    command, check=True, capture_output=True, text=True, env=env
                )
                logging.info(f"Successfully restored {filename}.")
                logging.debug(f"psql stdout: {result.stdout}")

    except subprocess.CalledProcessError as e:
        error_message = f"Error during restore of {filename}: {e.stderr}"
        logging.error(error_message)
        return {"status": "error", "message": error_message}
    except Exception as e:
        error_message = f"An unexpected error occurred during restore: {e}"
        logging.error(error_message)
        return {"status": "error", "message": error_message}
    finally:
        logging.info("Cleaning up local restore files...")
        for filename in backup_files:
            try:
                if os.path.exists(os.path.join(local_backup_dir, filename)):
                    os.remove(os.path.join(local_backup_dir, filename))
            except OSError:
                pass
        try:
            if os.path.exists(local_backup_dir):
                os.rmdir(local_backup_dir)
        except OSError:
            pass

    return {
        "status": "success",
        "message": "Database restore process completed successfully.",
    }
