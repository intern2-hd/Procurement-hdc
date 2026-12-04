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
from unittest.mock import MagicMock, patch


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
    assert (
        not missing_routes
    ), f"Missing expected Flask routes: {sorted(missing_routes)}"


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


def test_delete_blob_rejects_other_container_url():
    """Verify delete_blob refuses URLs pointing to a different container."""
    from core.libs import azure_blob

    uat_env = {
        "AZURESTORAGECONNECTIONSTRING": "DefaultEndpointsProtocol=https;AccountName=hairdramastorageaccount;AccountKey=dGVzdGtleQ==;EndpointSuffix=core.windows.net",
        "AZURE_STORAGE_CONNECTION_STRING": "",
        "AZURESTORAGECONTAINERNAME": "hairdrama-uat",
        "AZURE_STORAGE_CONTAINER_NAME": "",
        "AZURESTORAGEACCOUNTNAME": "hairdramastorageaccount",
        "AZURE_STORAGE_ACCOUNT_NAME": "",
        "AZUREBLOBBASEURL": "",
        "AZURE_BLOB_BASE_URL": "",
    }
    mock_container = MagicMock()
    with patch.dict(os.environ, uat_env, clear=False), patch.object(
        azure_blob, "get_container_client", return_value=mock_container
    ) as mock_get_client:
        # Must reject unrelated container URLs AND legacy prod container URLs
        assert (
            azure_blob.delete_blob(
                "https://hairdramastorageaccount.blob.core.windows.net/other-container/a.webp"
            )
            is False
        )
        assert (
            azure_blob.delete_blob(
                "https://hairdramastorageaccount.blob.core.windows.net/hairdrama/a.webp"
            )
            is False
        )
        mock_get_client.assert_not_called()

        # Must allow URL matching the configured UAT container
        assert (
            azure_blob.delete_blob(
                "https://hairdramastorageaccount.blob.core.windows.net/hairdrama-uat/product-images/a.webp?sv=123"
            )
            is True
        )
        mock_container.get_blob_client.assert_called_once_with("product-images/a.webp")
        mock_container.get_blob_client.return_value.delete_blob.assert_called_once_with()


def test_get_sas_url_and_download_container_isolation():
    """Verify external/other-container URL handling, legacy prod rewrite, and raw %20 preservation."""
    from core.libs import azure_blob

    # External URLs must pass through without requiring AccountKey
    no_key_env = {
        "AZURESTORAGECONNECTIONSTRING": "",
        "AZURE_STORAGE_CONNECTION_STRING": "",
        "AZURESTORAGECONTAINERNAME": "hairdrama-uat",
        "AZURE_STORAGE_CONTAINER_NAME": "",
        "AZURESTORAGEACCOUNTNAME": "",
        "AZURE_STORAGE_ACCOUNT_NAME": "",
        "AZUREBLOBBASEURL": "",
        "AZURE_BLOB_BASE_URL": "",
    }
    with patch.dict(os.environ, no_key_env, clear=False):
        external_url = "https://example.com/images/sample.png"
        assert azure_blob.get_sas_url(external_url) == external_url

        other_container_url = "https://hairdramastorageaccount.blob.core.windows.net/other-container/a.webp"
        assert azure_blob.get_sas_url(other_container_url) == other_container_url

    uat_env = {
        "AZURESTORAGECONNECTIONSTRING": "DefaultEndpointsProtocol=https;AccountName=hairdramastorageaccount;AccountKey=dGVzdGtleQ==;EndpointSuffix=core.windows.net",
        "AZURE_STORAGE_CONNECTION_STRING": "",
        "AZURESTORAGECONTAINERNAME": "hairdrama-uat",
        "AZURE_STORAGE_CONTAINER_NAME": "",
        "AZURESTORAGEACCOUNTNAME": "hairdramastorageaccount",
        "AZURE_STORAGE_ACCOUNT_NAME": "",
        "AZUREBLOBBASEURL": "",
        "AZURE_BLOB_BASE_URL": "",
    }
    with patch.dict(os.environ, uat_env, clear=False):
        with patch.object(
            azure_blob, "generate_blob_sas", return_value="sig=fake"
        ) as mock_sas:
            # Legacy prod URL still resolves into the configured UAT container for reads
            legacy_prod_url = "https://hairdramastorageaccount.blob.core.windows.net/hairdrama/product-images/a.webp"
            res = azure_blob.get_sas_url(legacy_prod_url, is_image=True)
            assert (
                res
                == "https://hairdramastorageaccount.blob.core.windows.net/hairdrama-uat/product-images/a.webp?sig=fake"
            )
            assert mock_sas.call_args.kwargs["blob_name"] == "product-images/a.webp"

            # Raw blob names containing %20 stay literal (not percent-decoded)
            mock_sas.reset_mock()
            azure_blob.get_sas_url("product-images/SKU/a%20b.webp", is_image=True)
            assert (
                mock_sas.call_args.kwargs["blob_name"]
                == "product-images/SKU/a%20b.webp"
            )

        # download_blob_bytes rejects unrelated containers before calling storage SDK
        with patch.object(azure_blob, "get_container_client") as mock_get_client:
            try:
                azure_blob.download_blob_bytes(
                    "https://hairdramastorageaccount.blob.core.windows.net/other-container/a.webp"
                )
                raise AssertionError("Expected ValueError for unrelated container URL")
            except ValueError:
                pass
            mock_get_client.assert_not_called()
