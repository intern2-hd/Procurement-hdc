import ast
import os
from pathlib import Path

# Provide safe CI defaults before importing core.server when .env is absent
os.environ.setdefault("DBVARIANT", "postgres")
os.environ.setdefault("FLASKSECRETKEY", "ci-schema-test-secret-key")
os.environ.setdefault("UPLOADFOLDER", "uploads")
os.environ.setdefault("PGUSER", "ci_user")
os.environ.setdefault("PGPASSWORD", "ci_pass")
os.environ.setdefault("PGHOST", "127.0.0.1")
os.environ.setdefault("PGDATABASE", "ci_db")
os.environ.setdefault("PGPORT", "5432")
os.environ.setdefault("REDISURL", "redis://127.0.0.1:6379/0")

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy.orm import configure_mappers


SERVER_ROOT = Path(__file__).resolve().parent.parent


def _parse_python_file(path: Path) -> None:
    raw = path.read_bytes()
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        source = raw.decode("utf-16")
    else:
        source = raw.decode("utf-8-sig")
    ast.parse(source, filename=str(path))


def test_python_syntax_compiles():
    """Verify all server source and migration files parse cleanly."""
    for folder in ("core", "migrations"):
        root = SERVER_ROOT / folder
        for py_file in root.rglob("*.py"):
            if "__pycache__" in py_file.parts:
                continue
            _parse_python_file(py_file)


def test_flask_app_models_and_routes_register():
    """Verify Flask app, SQLAlchemy mappers, core models, and Entra routes register."""
    from core import db
    import core.server  # noqa: F401
    from core.server import app

    configure_mappers()

    tables = set(db.Model.metadata.tables.keys())
    expected_tables = {
        "users",
        "user_role",
        "access_requests",
        "products",
        "service_invoices",
        "bom_history",
        "stock_adjustment_history",
        "master_calculator_templates",
        "npd_ticket_costings",
        "npd_ticket_margin_calculators",
    }
    missing = expected_tables - tables
    assert not missing, f"Missing expected SQLAlchemy tables: {sorted(missing)}"

    routes = {rule.rule for rule in app.url_map.iter_rules()}
    expected_routes = {
        "/healthz",
        "/",
        "/user/microsoft/login",
        "/user/microsoft/callback",
        "/user/microsoft/exchange",
    }
    missing_routes = expected_routes - routes
    assert not missing_routes, f"Missing expected Flask routes: {sorted(missing_routes)}"


def test_marshmallow_schemas_instantiate():
    """Verify core Marshmallow schemas import and instantiate cleanly."""
    import core.server  # noqa: F401
    from core.apis.dashboard.schemas import (
        InventoryDashboardSchema,
        InventoryScorecardResponseSchema,
    )
    from core.apis.product.schemas import (
        ProductSchema,
        ProcurementTypeSchema,
        VendorSchema,
    )
    from core.apis.project.schema import TicketSchema
    from core.apis.purchase_list.schemas import (
        ProvisionalVendorSchema,
        PurchaseListItemSchema,
        PurchaseListSchema,
    )
    from core.apis.user.schemas import RoleSchema, userSchema

    for schema_cls in (
        RoleSchema,
        userSchema,
        VendorSchema,
        ProcurementTypeSchema,
        ProductSchema,
        TicketSchema,
        InventoryDashboardSchema,
        InventoryScorecardResponseSchema,
        ProvisionalVendorSchema,
        PurchaseListItemSchema,
        PurchaseListSchema,
    ):
        instance = schema_cls()
        assert instance.fields, f"Schema {schema_cls.__name__} exposed no fields"


def test_alembic_migration_graph_integrity():
    """Verify Alembic migration script graph loads cleanly with valid heads."""
    alembic_ini = SERVER_ROOT / "migrations" / "alembic.ini"
    assert alembic_ini.exists(), f"Missing {alembic_ini}"

    cfg = Config(str(alembic_ini))
    cfg.set_main_option("script_location", str(SERVER_ROOT / "migrations"))
    script = ScriptDirectory.from_config(cfg)

    heads = script.get_heads()
    assert heads, "Alembic migration graph has no heads"

    revisions = list(script.walk_revisions())
    assert len(revisions) > 0, "Alembic migration graph has no revisions"
