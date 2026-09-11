import logging
import os
import sys
import urllib

# import redis
from dotenv import load_dotenv
from flask import Flask, request
from flask_bcrypt import Bcrypt
from flask_caching import Cache
from flask_cors import CORS
from flask_marshmallow import Marshmallow
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy
import redis as redis_lib
from rq import Queue


# from flask_socketio import SocketIO, join_room, disconnect


# Load environment variables from .env file

load_dotenv(override=True)

cache = Cache(
    config={
        "CACHE_TYPE": "RedisCache",
        "CACHE_REDIS_URL": os.getenv("REDIS_URL"),
        "CACHE_DEFAULT_TIMEOUT": 300,  # Default cache timeout in seconds (e.g., 5 minutes)
    }
)

app = Flask(__name__)


# socketio = SocketIO(
#     app,
#     cors_allowed_origins="*",
#     message_queue=os.getenv("REDIS_URL"),

# )


# logging config
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
# Basic app configuration
app.config["SECRET_KEY"] = os.getenv("FLASK_SECRET_KEY")
app.config["UPLOAD_FOLDER"] = os.getenv("UPLOAD_FOLDER")
app.config["SQLALCHEMY_ECHO"] = False  # Set True for debugging SQL queries
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False  # Suppress warning
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024  # 16MB

db_variant = os.getenv("DB_VARIANT").lower()

IS_DEV = os.getenv("FLASK_ENV") == "development"

if db_variant == "mssql":
    # MSSQL config
    db_user = os.getenv("DB_USERNAME")
    db_pass = os.getenv("DB_PASSWORD")
    db_server = os.getenv("DB_HOST")
    db_name = os.getenv("DB_DATABASE")
    db_driver = os.getenv("MSSQL_DRIVER", "ODBC Driver 17 for SQL Server")

    params = urllib.parse.quote_plus(
        f"DRIVER={db_driver};SERVER={db_server};DATABASE={db_name};"
        f"UID={db_user};PWD={db_pass};TrustServerCertificate=yes"
    )
    app.config["SQLALCHEMY_DATABASE_URI"] = f"mssql+pyodbc:///?odbc_connect={params}"

elif db_variant == "postgres":
    # PostgreSQL config
    pg_user = os.getenv("PG_USER")
    pg_pass = os.getenv("PG_PASSWORD")
    pg_host = os.getenv("PG_HOST")
    pg_db = os.getenv("PG_DATABASE")
    pg_port = os.getenv("PG_PORT", "5432")

    # 1. Option to set the search path to 'public' (Supabase default schema)
    search_path_option = "-c search_path=public"

    # 2. Safely encode the option for the URI query string
    quoted_option = urllib.parse.quote_plus(search_path_option)

    # 3. Construct the URI including the required 'options' parameter
    app.config["SQLALCHEMY_DATABASE_URI"] = (
        f"postgresql://{pg_user}:{pg_pass}@{pg_host}:{pg_port}/{pg_db}"
        f"?options={quoted_option}"
    )
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
        # Sets the base number of connections to keep open (e.g., 5)
        "pool_size": 10,
        # Allows extra connections during spikes (e.g., 2, for a total of 7)
        "max_overflow": 3,
        # Refreshes connections older than 30 minutes (1800s) for stability
        "pool_recycle": 280,
        "pool_timeout": 30,
        "pool_pre_ping": True,
    }


else:
    raise ValueError("Unsupported DB_VARIANT. Use 'mssql' or 'postgres'.")

# ... existing code ...
CORS(app)
cache.init_app(app)
ma = Marshmallow(app)
# ... existing code ...
bcrypt = Bcrypt(app)
try:
    redis_url = os.getenv("REDIS_URL")
    if redis_url:
        redis = redis_lib.from_url(redis_url)
    else:
        redis = redis_lib.Redis(host="localhost", port=6379, decode_responses=True)
except Exception as e:
    redis = None
    logging.error(f"Redis connection failed: {e}")

# task_queue = Queue("default", connection=redis)

# task_queue = Queue("default", connection=redis)

# redis = redis.Redis.from_url(os.getenv("REDIS_URL"))
# redis = redis.Redis(host='localhost', port=6379, decode_responses=True)
db = SQLAlchemy(app)
migrate = Migrate(app, db)

# Import models after initializing db
import core.models

from flask import send_from_directory


@app.route("/upload/<filename>")
def serve_upload(filename):
    upload_folder = os.path.join(os.path.dirname(__file__), "..", "upload")
    return send_from_directory(upload_folder, filename)


@app.route("/report-tmp/<token>")
def serve_report_tmp(token):
    """
    One-shot route that serves a temporary report screenshot to BhashSMS/WhatsApp.
    The file is kept alive for 60 seconds after the first request so that WhatsApp
    can make multiple fetches (message delivery + thumbnail/preview generation).
    After 60 seconds the file is deleted by a background thread.

    The image is created by save_procurement_report_screenshot() in helpers.py
    and the 15-min safety-net timer in that function acts as a final cleanup.
    """
    import io
    import threading
    from flask import abort, Response
    from core.libs.helpers import _REPORT_TMP_STORE

    img_path = _REPORT_TMP_STORE.get(token)
    if not img_path or not os.path.exists(img_path):
        abort(404)

    # Read into memory so the file handle is closed immediately
    with open(img_path, "rb") as f:
        img_bytes = f.read()

    # Schedule deletion 60 s from now — WhatsApp fetches image multiple times
    # (message delivery + thumbnail generation). Deleting immediately causes 404
    # on the second fetch, resulting in a broken image in the WhatsApp chat.
    def _delayed_delete():
        try:
            _REPORT_TMP_STORE.pop(token, None)
            if os.path.exists(img_path):
                os.remove(img_path)
                logging.info(f"Deleted report screenshot (60s delay) → {img_path}")
        except OSError as e:
            logging.warning(f"Could not delete report screenshot {img_path}: {e}")

    # Only schedule deletion on the FIRST successful fetch
    if token in _REPORT_TMP_STORE:
        _REPORT_TMP_STORE.pop(token)   # remove from store so next fetch falls through to file check
        t = threading.Timer(60, _delayed_delete)
        t.daemon = True
        t.start()
        # Re-add the path keyed by token so subsequent fetches within 60s still get 200
        # (the timer will clean it up; if file is gone already it 404s naturally)
        _REPORT_TMP_STORE[token] = img_path

    return Response(img_bytes, mimetype="image/png")




# @socketio.on("join")
# def on_join(data):
#     # The client sends the email address as 'userId'
#     email_address = data.get("userId")

#     if email_address:
#         # 🌟 CRITICAL FIX: The room name IS the email address.
#         room = email_address
#         join_room(room)
#         logging.info(f"Socket: Client {request.sid} joined email room: {room}")
#     else:
#         logging.warning("Socket: 'join' event received without a userId (email).")


# @socketio.on("disconnect")
# def test_disconnect():
#     logging.info("Client disconnected")
