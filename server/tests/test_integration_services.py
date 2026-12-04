import os
import urllib.request
import json

import pytest
from sqlalchemy import text


def test_postgres_connectivity_and_migrations():
    """Verify PostgreSQL connection and post-migration tables exist."""
    from core import db
    from core.server import app

    with app.app_context():
        result = db.session.execute(text("SELECT 1")).scalar()
        assert result == 1

        alembic_rows = db.session.execute(
            text("SELECT version_num FROM alembic_version")
        ).fetchall()
        assert alembic_rows, "alembic_version table is empty; migrations did not run"

        table_rows = db.session.execute(
            text(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'public'"
            )
        ).fetchall()
        tables = {row[0] for row in table_rows}

        required_tables = {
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
        missing = required_tables - tables
        assert not missing, f"Missing migrated PostgreSQL tables: {sorted(missing)}"


def test_redis_connectivity_and_roundtrip():
    """Verify Redis connection set/get/ttl/delete roundtrip works cleanly."""
    from core import redis as redis_client

    assert redis_client is not None, "Redis client failed to initialize"
    test_key = "ci:integration:health_check"
    redis_client.setex(test_key, 30, "ok")
    value = redis_client.get(test_key)
    if isinstance(value, bytes):
        value = value.decode("utf-8")
    assert value == "ok"
    redis_client.delete(test_key)


def test_azure_blob_azurite_integration():
    """Verify Azure Blob helper connects cleanly to Azurite in CI."""
    if not os.getenv("AZURESTORAGECONNECTIONSTRING"):
        pytest.skip("AZURESTORAGECONNECTIONSTRING not configured")

    from core.libs.azure_blob import get_container_client, get_sas_url

    container_client = get_container_client()
    assert container_client.exists(), "Azurite container was not created/accessible"

    sas_url = get_sas_url("ci-sample/test.pdf", expiry_hours=1)
    assert "sig=" in sas_url, f"Expected SAS token signature in URL: {sas_url}"


def test_flask_live_health_endpoints():
    """Verify the running Flask backend responds HTTP 200 on /healthz and /."""
    base_url = os.getenv("CI_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")

    with urllib.request.urlopen(f"{base_url}/healthz", timeout=10) as resp:
        assert resp.status == 200
        payload = json.loads(resp.read().decode("utf-8"))
        assert payload.get("status") == "healthy"

    with urllib.request.urlopen(f"{base_url}/", timeout=10) as resp:
        assert resp.status == 200
        payload = json.loads(resp.read().decode("utf-8"))
        assert payload.get("status") == "ready"
