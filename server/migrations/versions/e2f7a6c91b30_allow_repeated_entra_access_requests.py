"""allow a new pending request after a prior decision

Revision ID: e2f7a6c91b30
Revises: d918d5529d14
Create Date: 2026-10-14 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "e2f7a6c91b30"
down_revision = "d918d5529d14"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint(
        "uq_access_requests_entra_identity",
        "access_requests",
        type_="unique",
    )
    op.drop_index(
        "uq_access_requests_normalized_email",
        table_name="access_requests",
    )
    op.create_index(
        "uq_access_requests_pending_entra_identity",
        "access_requests",
        ["entra_tenant_id", "entra_object_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "uq_access_requests_pending_normalized_email",
        "access_requests",
        [sa.text("lower(btrim(email))")],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )


def downgrade():
    op.drop_index(
        "uq_access_requests_pending_normalized_email",
        table_name="access_requests",
    )
    op.drop_index(
        "uq_access_requests_pending_entra_identity",
        table_name="access_requests",
    )
    op.create_unique_constraint(
        "uq_access_requests_entra_identity",
        "access_requests",
        ["entra_tenant_id", "entra_object_id"],
    )
    op.create_index(
        "uq_access_requests_normalized_email",
        "access_requests",
        [sa.text("lower(btrim(email))")],
        unique=True,
    )
