"""Add costing breakdown columns to products table

Revision ID: d9f2b3a4c5e6
Revises: c8e1a2f3b4d5
Create Date: 2026-11-05 14:40:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "d9f2b3a4c5e6"
down_revision = "c8e1a2f3b4d5"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_unit_rate FLOAT DEFAULT 0.0;")
    op.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_gst_pct FLOAT DEFAULT 18.0;")
    op.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS shipping_unit_rate FLOAT DEFAULT 0.0;")
    op.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS shipping_gst_pct FLOAT DEFAULT 18.0;")
    op.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS labor_unit_rate FLOAT DEFAULT 0.0;")
    op.execute("ALTER TABLE products ADD COLUMN IF NOT EXISTS labor_gst_pct FLOAT DEFAULT 18.0;")


def downgrade():
    with op.batch_alter_table("products", schema=None) as batch_op:
        batch_op.drop_column("labor_gst_pct")
        batch_op.drop_column("labor_unit_rate")
        batch_op.drop_column("shipping_gst_pct")
        batch_op.drop_column("shipping_unit_rate")
        batch_op.drop_column("purchase_gst_pct")
        batch_op.drop_column("purchase_unit_rate")
