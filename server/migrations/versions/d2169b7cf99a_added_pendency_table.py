"""update pendency table structure and indexes (no recreation)

Revision ID: d2169b7cf99a
Revises: 7d82329bdc56
Create Date: 2025-11-06 14:33:47.136858
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers
revision = "d2169b7cf99a"
down_revision = "7d82329bdc56"
branch_labels = None
depends_on = None


def column_not_exists(table_name, column_name):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col["name"] for col in inspector.get_columns(table_name)]
    return column_name not in columns


def index_not_exists(table_name, index_name):
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    indexes = [ix["name"] for ix in inspector.get_indexes(table_name)]
    return index_name not in indexes


def upgrade():
    with op.batch_alter_table("pendency", schema=None) as batch_op:
        # Add columns only if they don't already exist
        if column_not_exists("pendency", "quantity"):
            batch_op.add_column(sa.Column("quantity", sa.Integer(), nullable=True))
        if column_not_exists("pendency", "order_date"):
            batch_op.add_column(sa.Column("order_date", sa.DateTime(), nullable=True))
        if column_not_exists("pendency", "order_status"):
            batch_op.add_column(sa.Column("order_status", sa.String(length=100), nullable=True))
        if column_not_exists("pendency", "customer_name"):
            batch_op.add_column(sa.Column("customer_name", sa.String(length=255), nullable=True))
        if column_not_exists("pendency", "phone_number"):
            batch_op.add_column(sa.Column("phone_number", sa.String(length=50), nullable=True))
        if column_not_exists("pendency", "ship_by_date"):
            batch_op.add_column(sa.Column("ship_by_date", sa.DateTime(), nullable=True))
        if column_not_exists("pendency", "master_status"):
            batch_op.add_column(sa.Column("master_status", sa.String(length=50), nullable=False, server_default="pending"))
        if column_not_exists("pendency", "created_at"):
            batch_op.add_column(sa.Column("created_at", sa.DateTime(), server_default=sa.text("now()"), nullable=False))
        if column_not_exists("pendency", "updated_at"):
            batch_op.add_column(sa.Column("updated_at", sa.DateTime(), server_default=sa.text("now()"), nullable=False))

    # Create indexes outside batch_op (safer for detection)
    conn = op.get_bind()

    if index_not_exists("pendency", "ix_pendency_master_status"):
        op.create_index("ix_pendency_master_status", "pendency", ["master_status"], unique=False)
    if index_not_exists("pendency", "ix_pendency_order_date"):
        op.create_index("ix_pendency_order_date", "pendency", ["order_date"], unique=False)
    if index_not_exists("pendency", "ix_pendency_ship_by_date"):
        op.create_index("ix_pendency_ship_by_date", "pendency", ["ship_by_date"], unique=False)


def downgrade():
    conn = op.get_bind()
    if not index_not_exists("pendency", "ix_pendency_ship_by_date"):
        op.drop_index("ix_pendency_ship_by_date", table_name="pendency")
    if not index_not_exists("pendency", "ix_pendency_order_date"):
        op.drop_index("ix_pendency_order_date", table_name="pendency")
    if not index_not_exists("pendency", "ix_pendency_master_status"):
        op.drop_index("ix_pendency_master_status", table_name="pendency")

    with op.batch_alter_table("pendency", schema=None) as batch_op:
        for col in [
            "updated_at",
            "created_at",
            "master_status",
            "ship_by_date",
            "phone_number",
            "customer_name",
            "order_status",
            "order_date",
            "quantity",
        ]:
            try:
                batch_op.drop_column(col)
            except Exception:
                pass
