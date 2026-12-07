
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

def _build_cache_config():
    redis_url = os.getenv("REDIS_URL") or os.getenv("REDISURL")
    try:
        ping_client = (
            redis_lib.from_url(redis_url, socket_connect_timeout=0.5, socket_timeout=0.5)
            if redis_url
            else redis_lib.Redis(host="localhost", port=6379, socket_connect_timeout=0.5, socket_timeout=0.5)
        )
        ping_client.ping()
        cfg = {"CACHE_TYPE": "RedisCache", "CACHE_DEFAULT_TIMEOUT": 300}
        if redis_url:
            cfg["CACHE_REDIS_URL"] = redis_url
        return cfg
    except Exception as cache_err:
        logging.warning(
            f"Redis unreachable ({cache_err}); using in-memory SimpleCache fallback for Flask-Caching"
        )
        return {"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300}


cache = Cache(config=_build_cache_config())

app = Flask(__name__)


# socketio = SocketIO(
#     app,
#     cors_allowed_origins="*",
#     message_queue=os.getenv("REDISURL"),

# )


# logging config
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
# Basic app configuration
app.config["SECRET_KEY"] = os.getenv("FLASKSECRETKEY")
app.config["UPLOAD_FOLDER"] = os.getenv("UPLOADFOLDER")
app.config["SQLALCHEMY_ECHO"] = False  # Set True for debugging SQL queries
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False  # Suppress warning
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024 * 1024  # 16MB

db_variant = (os.getenv("DBVARIANT") or "postgres").lower()

IS_DEV = os.getenv("FLASKENV") == "development"

if db_variant == "mssql":
    # MSSQL config
    db_user = os.getenv("DBUSERNAME")
    db_pass = os.getenv("DBPASSWORD")
    db_server = os.getenv("DBHOST")
    db_name = os.getenv("DBDATABASE")
    db_driver = os.getenv("MSSQLDRIVER", "ODBC Driver 17 for SQL Server")

    params = urllib.parse.quote_plus(
        f"DRIVER={db_driver};SERVER={db_server};DATABASE={db_name};"
        f"UID={db_user};PWD={db_pass};TrustServerCertificate=yes"
    )
    app.config["SQLALCHEMY_DATABASE_URI"] = f"mssql+pyodbc:///?odbc_connect={params}"

elif db_variant == "postgres":
    # PostgreSQL config
    pg_user = urllib.parse.quote_plus(os.getenv("PGUSER") or "")
    pg_pass = urllib.parse.quote_plus(os.getenv("PGPASSWORD") or "")
    pg_host = os.getenv("PGHOST")
    pg_db = os.getenv("PGDATABASE")
    pg_port = os.getenv("PGPORT", "5432")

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
        "connect_args": {
            "connect_timeout": 10,
            "keepalives": 1,
            "keepalives_idle": 30,
            "keepalives_interval": 10,
            "keepalives_count": 5,
        },
    }


else:
    raise ValueError("Unsupported DBVARIANT. Use 'mssql' or 'postgres'.")

# ... existing code ...
CORS(app)
cache.init_app(app)
ma = Marshmallow(app)
# ... existing code ...
bcrypt = Bcrypt(app)
try:
    redis_url = os.getenv("REDISURL")
    if redis_url:
        redis = redis_lib.from_url(redis_url)
    else:
        redis = redis_lib.Redis(host="localhost", port=6379, decode_responses=True)
except Exception as e:
    redis = None
    logging.error(f"Redis connection failed: {e}")

# task_queue = Queue("default", connection=redis)

# task_queue = Queue("default", connection=redis)

# redis = redis.Redis.from_url(os.getenv("REDISURL"))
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







# @socketio.on("join")
# def on_join(data):
#     # The client sends the email address as 'userId'
#     email_address = data.get("userId")

#     if email_address:
#         # ðŸŒŸ CRITICAL FIX: The room name IS the email address.
#         room = email_address
#         join_room(room)
#         logging.info(f"Socket: Client {request.sid} joined email room: {room}")
#     else:
#         logging.warning("Socket: 'join' event received without a userId (email).")


# @socketio.on("disconnect")
# def test_disconnect():
#     logging.info("Client disconnected")

