"""add composite primary key (extern_order_no, sku, sku_status) to pendency

Revision ID: 7d82329bdc56
Revises: b8b51914a129
Create Date: 2025-11-06 13:26:25.380023
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

# revision identifiers
revision = "7d82329bdc56"
down_revision = "b8b51914a129"
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    inspector = inspect(connection)

    # Drop old PK if it exists
    pk_constraints = inspector.get_pk_constraint("pendency")
    pk_name = pk_constraints.get("name")

    with op.batch_alter_table("pendency", schema=None) as batch_op:
        # Ensure sku_status is not nullable
        batch_op.alter_column(
            "sku_status",
            existing_type=sa.String(length=100),
            nullable=False,
            existing_nullable=True,
        )

        # Drop existing PK if one exists
        if pk_name:
            batch_op.drop_constraint(pk_name, type_="primary")

        # Create new composite PK
        batch_op.create_primary_key(
            "pk_pendency", ["extern_order_no", "sku", "sku_status"]
        )


def downgrade():
    with op.batch_alter_table("pendency", schema=None) as batch_op:
        batch_op.drop_constraint("pk_pendency", type_="primary")
        batch_op.create_primary_key("pk_pendency", ["extern_order_no", "sku"])

        batch_op.alter_column(
            "sku_status",
            existing_type=sa.String(length=100),
            nullable=True,
            existing_nullable=False,
        )
