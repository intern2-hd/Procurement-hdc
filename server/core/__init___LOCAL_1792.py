import logging
import os
import sys
import urllib

import redis
from dotenv import load_dotenv
from flask import Flask
from flask_bcrypt import Bcrypt
from flask_cors import CORS
from flask_marshmallow import Marshmallow
from flask_migrate import Migrate
from flask_sqlalchemy import SQLAlchemy

# Load environment variables from .env file
load_dotenv(override=True)

app = Flask(__name__)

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
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16MB

db_variant = os.getenv("DBVARIANT").lower()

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
    pg_user = os.getenv("PGUSER")
    pg_pass = os.getenv("PGPASSWORD")
    pg_host = os.getenv("PGHOST")
    pg_db = os.getenv("PGDATABASE")
    pg_port = os.getenv("PGPORT", "5432")

    app.config["SQLALCHEMY_DATABASE_URI"] = (
        f"postgresql://{pg_user}:{pg_pass}@{pg_host}:{pg_port}/{pg_db}"
    )

else:
    raise ValueError("Unsupported DBVARIANT. Use 'mssql' or 'postgres'.")

# Initialize extensions
CORS(app)
ma = Marshmallow(app)
bcrypt = Bcrypt(app)
redis = redis.Redis.from_url(os.getenv("REDISURL"))
# redis = redis.Redis(host='localhost', port=6379, decode_responses=True)
db = SQLAlchemy(app)
migrate = Migrate(app, db)

# Import models after initializing db
import core.models
