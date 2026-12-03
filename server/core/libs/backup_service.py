# File: server/core/libs/backup_service.py

import glob
import logging
import os
import shutil
import subprocess

import psycopg2
from dotenv import load_dotenv

load_dotenv()


def _get_env(*names, default=None):
    """Return the first non-empty environment variable value among names."""
    for name in names:
        val = os.getenv(name)
        if val is not None and str(val).strip() != "":
            return val
    return default


def _get_pg_config():
    """Return normalized PostgreSQL connection settings from environment variables."""
    return {
        "host": _get_env("PGHOST", "PG_HOST"),
        "port": str(_get_env("PGPORT", "PG_PORT", default="5432")),
        "dbname": _get_env("PGDATABASE", "PG_DATABASE"),
        "user": _get_env("PGUSER", "PG_USER"),
        "password": _get_env("PGPASSWORD", "PG_PASSWORD"),
    }


def _build_pg_env(pg_cfg):
    """Build a subprocess environment with PGPASSWORD configured."""
    env = os.environ.copy()
    if pg_cfg["password"]:
        env["PGPASSWORD"] = str(pg_cfg["password"])
    return env


def _connect_pg(pg_cfg):
    """Open a psycopg2 connection using the configured PostgreSQL settings."""
    return psycopg2.connect(
        host=pg_cfg["host"],
        port=pg_cfg["port"],
        dbname=pg_cfg["dbname"],
        user=pg_cfg["user"],
        password=pg_cfg["password"],
    )


def get_tool_path(tool_name):
    """Return the path for a PostgreSQL CLI tool (pg_dump, pg_restore, psql)."""
    if os.name == "nt":
        custom_bin = _get_env("PG_BIN_DIR", "PGBINDIR")
        if custom_bin:
            candidate = os.path.join(custom_bin, f"{tool_name}.exe")
            if os.path.isfile(candidate):
                return candidate

        candidates = []
        for bin_dir in glob.glob(r"C:\Program Files\PostgreSQL\*\bin"):
            exe_path = os.path.join(bin_dir, f"{tool_name}.exe")
            if os.path.isfile(exe_path):
                ver_folder = os.path.basename(os.path.dirname(bin_dir))
                ver_num = int(ver_folder) if ver_folder.isdigit() else 0
                candidates.append((ver_num, exe_path))

        if candidates:
            candidates.sort(key=lambda item: item[0], reverse=True)
            return candidates[0][1]

    return shutil.which(tool_name) or tool_name


def _get_backup_dir(*subdirs):
    """Return and create a working directory under server/backups."""
    backup_dir = os.path.abspath(
        os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "..", "..", "backups", *subdirs
        )
    )
    os.makedirs(backup_dir, exist_ok=True)
    return backup_dir


def backup_extensions_list(backup_dir):
    """Query enabled user extensions and write them to extensions.txt."""
    logging.info("Backing up the list of enabled extensions...")
    file_path = os.path.join(backup_dir, "extensions.txt")
    pg_cfg = _get_pg_config()
    conn = None
    try:
        conn = _connect_pg(pg_cfg)
        with conn.cursor() as cur:
            cur.execute(
                "SELECT extname FROM pg_extension WHERE extname != 'plpgsql' ORDER BY extname;"
            )
            extensions = cur.fetchall()

        with open(file_path, "w", encoding="utf-8") as f:
            for ext in extensions:
                f.write(f"{ext[0]}\n")

        logging.info(f"Successfully saved extensions list to: {file_path}")
        return {"path": file_path, "name": "extensions.txt"}
    except Exception as e:
        logging.error(f"Failed to backup extensions list: {e}")
        return None
    finally:
        if conn is not None:
            conn.close()


def run_backup():
    """Create a custom-format PostgreSQL dump (public schema) and extensions list."""
    logging.info("Starting PostgreSQL database backup process...")

    pg_cfg = _get_pg_config()
    if not all([pg_cfg["host"], pg_cfg["dbname"], pg_cfg["user"]]):
        logging.error(
            "Missing required PostgreSQL environment variables (PGHOST/PGDATABASE/PGUSER)."
        )
        return None

    backup_dir = _get_backup_dir()
    created_files = []

    extensions_file_info = backup_extensions_list(backup_dir)
    if not extensions_file_info:
        logging.error("Could not generate extensions list. Aborting backup.")
        return None
    created_files.append(extensions_file_info)

    pg_dump_path = get_tool_path("pg_dump")
    dump_path = os.path.join(backup_dir, "db_backup.dump")
    env = _build_pg_env(pg_cfg)

    dump_command = [
        pg_dump_path,
        "-h",
        str(pg_cfg["host"]),
        "-p",
        str(pg_cfg["port"]),
        "-U",
        str(pg_cfg["user"]),
        "-d",
        str(pg_cfg["dbname"]),
        "--format=custom",
        "--schema=public",
        "--no-owner",
        "--no-privileges",
        f"--file={dump_path}",
    ]

    try:
        logging.info("Running pg_dump (custom format, public schema)...")
        subprocess.run(
            dump_command,
            check=True,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        logging.info(f"Database dump created successfully at: {dump_path}")
        created_files.append({"path": dump_path, "name": "db_backup.dump"})
        return created_files

    except subprocess.CalledProcessError as e:
        logging.error(f"Error during pg_dump: {e.stderr}")
        for file_info in created_files:
            if os.path.exists(file_info["path"]):
                os.remove(file_info["path"])
        return None
    except Exception as e:
        logging.error(f"An unexpected error occurred during backup: {e}")
        for file_info in created_files:
            if os.path.exists(file_info["path"]):
                os.remove(file_info["path"])
        return None


def upload_to_azure(files_to_upload):
    """Upload backup artifacts to Azure Blob Storage under backups/."""
    if not files_to_upload:
        logging.error("No files to upload.")
        return False

    from core.libs.azure_blob import upload_file

    all_successful = True
    for file_info in files_to_upload:
        file_path = file_info["path"]
        file_name = file_info["name"]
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


def _cleanup_dir_if_empty(dir_path):
    """Remove dir_path if it exists and is empty."""
    try:
        if os.path.isdir(dir_path):
            os.rmdir(dir_path)
    except OSError:
        pass


def backup_and_upload():
    """Run the database backup, upload artifacts to Azure Blob Storage, and clean up."""
    created_files = run_backup()
    if not created_files:
        _cleanup_dir_if_empty(_get_backup_dir())
        msg = "Backup process failed, no files were created."
        logging.error(msg)
        return {"status": "error", "message": msg}

    try:
        success = upload_to_azure(created_files)
    finally:
        for file_info in created_files:
            try:
                if os.path.exists(file_info["path"]):
                    os.remove(file_info["path"])
                    logging.info(f"Removed local backup file: {file_info['name']}")
            except OSError as e:
                logging.error(f"Error removing local file {file_info['name']}: {e}")
        _cleanup_dir_if_empty(_get_backup_dir())

    if success:
        msg = "Backup and upload process completed successfully."
        logging.info(msg)
        return {"status": "success", "message": msg}

    msg = "One or more backup uploads to Azure failed."
    logging.error(msg)
    return {"status": "error", "message": msg}


def _enable_extensions_from_file(pg_cfg, extensions_path):
    """Enable backed-up extensions supported by the target PostgreSQL server."""
    if not os.path.isfile(extensions_path):
        logging.warning("extensions.txt not found in backup. Skipping extension setup.")
        return

    with open(extensions_path, "r", encoding="utf-8") as f:
        extensions_to_enable = [line.strip() for line in f if line.strip()]

    if not extensions_to_enable:
        logging.info("No custom extensions listed in extensions.txt. Skipping.")
        return

    conn = None
    try:
        conn = _connect_pg(pg_cfg)
        conn.autocommit = True
        with conn.cursor() as cur:
            cur.execute("SELECT name FROM pg_available_extensions;")
            available = {row[0] for row in cur.fetchall()}

            cur.execute("SELECT extname FROM pg_extension;")
            installed = {row[0] for row in cur.fetchall()}

            for ext_name in extensions_to_enable:
                lower_ext = ext_name.lower()
                if "supabase" in lower_ext or lower_ext in {"azure", "pgaadauth"}:
                    logging.info(f"Skipping platform-specific extension: {ext_name}")
                    continue
                if ext_name in installed:
                    logging.info(f"Extension '{ext_name}' is already enabled.")
                    continue
                if ext_name not in available:
                    logging.info(
                        f"Extension '{ext_name}' is not available on target server; skipping."
                    )
                    continue

                logging.info(f"Enabling extension: {ext_name}")
                try:
                    cur.execute(f'CREATE EXTENSION IF NOT EXISTS "{ext_name}";')
                except Exception as ext_err:
                    logging.warning(
                        f"Could not enable extension '{ext_name}': {ext_err}"
                    )
    finally:
        if conn is not None:
            conn.close()


def _reset_public_schema(pg_cfg):
    """Drop and recreate the public schema cleanly on the target database."""
    logging.warning(
        "WIPING PUBLIC SCHEMA. This will delete all existing tables and data."
    )
    conn = None
    try:
        conn = _connect_pg(pg_cfg)
        conn.autocommit = True
        with conn.cursor() as cur:
            cur.execute("DROP SCHEMA IF EXISTS public CASCADE;")
            cur.execute("CREATE SCHEMA public;")
            try:
                cur.execute("GRANT USAGE ON SCHEMA public TO PUBLIC;")
            except Exception as grant_err:
                logging.warning(f"Non-fatal schema grant warning: {grant_err}")
        logging.info("Public schema has been wiped and recreated.")
    finally:
        if conn is not None:
            conn.close()


def _restore_custom_dump(pg_cfg, dump_path, env):
    """Restore a custom-format dump using pg_restore without superuser privileges."""
    pg_restore_path = get_tool_path("pg_restore")
    command = [
        pg_restore_path,
        "-h",
        str(pg_cfg["host"]),
        "-p",
        str(pg_cfg["port"]),
        "-U",
        str(pg_cfg["user"]),
        "-d",
        str(pg_cfg["dbname"]),
        "--schema=public",
        "--no-owner",
        "--no-privileges",
        "--single-transaction",
        "--exit-on-error",
        dump_path,
    ]
    logging.info("Executing pg_restore on custom dump...")
    subprocess.run(
        command,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
    )
    logging.info("Successfully restored database from custom dump.")


def _prepare_legacy_data_sql(local_path):
    """Strip ALTER TABLE ... TRIGGER ALL statements from legacy data.sql backups."""
    temp_prep_path = local_path + ".tmp"
    with open(local_path, "r", encoding="utf-8", errors="ignore") as src, open(
        temp_prep_path, "w", encoding="utf-8"
    ) as dst:
        dst.write("SET session_replication_role = 'replica';\n\n")
        for line in src:
            if "TRIGGER ALL;" in line:
                continue
            dst.write(line)
        dst.write("\n\nSET session_replication_role = 'origin';\n")
    os.replace(temp_prep_path, local_path)


def _restore_legacy_sql(pg_cfg, local_backup_dir, env):
    """Restore legacy plain-SQL backups (roles.sql, schema.sql, data.sql) via psql."""
    psql_path = get_tool_path("psql")
    for filename in ("roles.sql", "schema.sql", "data.sql"):
        local_path = os.path.join(local_backup_dir, filename)
        if not os.path.isfile(local_path):
            if filename == "roles.sql":
                logging.info("roles.sql not present; skipping.")
                continue
            raise FileNotFoundError(f"Required legacy backup file missing: {filename}")

        if filename == "data.sql":
            _prepare_legacy_data_sql(local_path)

        command = [
            psql_path,
            "-h",
            str(pg_cfg["host"]),
            "-p",
            str(pg_cfg["port"]),
            "-U",
            str(pg_cfg["user"]),
            "-d",
            str(pg_cfg["dbname"]),
            "--file",
            local_path,
        ]
        if filename == "roles.sql":
            command.extend(["-v", "ON_ERROR_STOP=0"])
            result = subprocess.run(
                command,
                check=False,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
            )
            if result.returncode != 0:
                logging.warning(f"Non-fatal roles.sql warnings: {result.stderr}")
        else:
            command.extend(["--single-transaction", "-v", "ON_ERROR_STOP=1"])
            subprocess.run(
                command,
                check=True,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
            )
        logging.info(f"Executed restore for: {filename}")


def restore_from_azure():
    """Download the latest backup from Azure Blob Storage and restore it."""
    logging.info("Starting database restore process from Azure Blob Storage...")

    pg_cfg = _get_pg_config()
    if not all([pg_cfg["host"], pg_cfg["dbname"], pg_cfg["user"]]):
        return {
            "status": "error",
            "message": "Missing required PostgreSQL environment variables (PGHOST/PGDATABASE/PGUSER).",
        }

    conn_str = _get_env(
        "AZURE_STORAGE_CONNECTION_STRING", "AZURESTORAGECONNECTIONSTRING"
    )
    container_name = _get_env(
        "AZURE_STORAGE_CONTAINER_NAME",
        "AZURESTORAGECONTAINERNAME",
        default="hairdrama",
    )
    if not conn_str:
        return {"status": "error", "message": "Azure connection string not found."}

    local_backup_dir = _get_backup_dir("restore_temp")
    candidate_files = [
        "extensions.txt",
        "db_backup.dump",
        "roles.sql",
        "schema.sql",
        "data.sql",
    ]

    try:
        from azure.storage.blob import BlobServiceClient

        kwargs = {}
        if "127.0.0.1" in conn_str or "UseDevelopmentStorage" in conn_str:
            kwargs["api_version"] = "2023-11-03"

        blob_service_client = BlobServiceClient.from_connection_string(
            conn_str, **kwargs
        )
        container_client = blob_service_client.get_container_client(container_name)

        downloaded = set()
        for filename in candidate_files:
            # Skip legacy SQL files once custom dump is available
            if (
                filename in {"roles.sql", "schema.sql", "data.sql"}
                and "db_backup.dump" in downloaded
            ):
                continue

            blob_name = f"backups/{filename}"
            blob_client = container_client.get_blob_client(blob_name)
            if not blob_client.exists():
                continue

            logging.info(f"Downloading '{filename}' from Azure...")
            local_path = os.path.join(local_backup_dir, filename)
            with open(local_path, "wb") as f:
                f.write(blob_client.download_blob().readall())
            downloaded.add(filename)
            logging.info(f"Successfully downloaded '{filename}' to {local_path}")

        has_custom_dump = "db_backup.dump" in downloaded
        has_legacy_dump = "schema.sql" in downloaded and "data.sql" in downloaded
        if not has_custom_dump and not has_legacy_dump:
            return {
                "status": "error",
                "message": "No valid backup files found under backups/ in Azure Blob Storage.",
            }

        _enable_extensions_from_file(
            pg_cfg, os.path.join(local_backup_dir, "extensions.txt")
        )
        _reset_public_schema(pg_cfg)

        env = _build_pg_env(pg_cfg)
        if has_custom_dump:
            _restore_custom_dump(
                pg_cfg, os.path.join(local_backup_dir, "db_backup.dump"), env
            )
        else:
            _restore_legacy_sql(pg_cfg, local_backup_dir, env)

        return {
            "status": "success",
            "message": "Database restore process completed successfully.",
        }

    except subprocess.CalledProcessError as e:
        error_message = f"Error during database restore: {e.stderr}"
        logging.error(error_message)
        return {"status": "error", "message": error_message}
    except Exception as e:
        error_message = f"An unexpected error occurred during restore: {e}"
        logging.error(error_message, exc_info=True)
        return {"status": "error", "message": error_message}
    finally:
        logging.info("Cleaning up local restore files...")
        for filename in candidate_files:
            path = os.path.join(local_backup_dir, filename)
            try:
                if os.path.exists(path):
                    os.remove(path)
            except OSError:
                pass
        _cleanup_dir_if_empty(local_backup_dir)
        _cleanup_dir_if_empty(os.path.dirname(local_backup_dir))
