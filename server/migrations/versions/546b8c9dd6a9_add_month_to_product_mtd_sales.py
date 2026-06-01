"""add month to product_mtd_sales

Revision ID: 546b8c9dd6a9
Revises: b91576e7abac
Create Date: 2026-06-01 11:33:29.580483

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "546b8c9dd6a9"
down_revision = "b91576e7abac"
branch_labels = None
depends_on = None


def upgrade():
    # 1. Add column as NULLABLE first (so existing rows don't fail)
    with op.batch_alter_table("product_mtd_sales", schema=None) as batch_op:
        batch_op.add_column(sa.Column("month", sa.String(length=7), nullable=True))

    # 2. Backfill existing rows with current month
    op.execute("UPDATE product_mtd_sales SET month = '2026-06' WHERE month IS NULL")

    # 3. Now set NOT NULL, drop old constraint, create new one
    with op.batch_alter_table("product_mtd_sales", schema=None) as batch_op:
        batch_op.alter_column("month", nullable=False)
        batch_op.drop_constraint("unique_sku_channel_mtd", type_="unique")
        batch_op.create_index(
            batch_op.f("ix_product_mtd_sales_month"), ["month"], unique=False
        )
        batch_op.create_unique_constraint(
            "unique_sku_channel_month_mtd", ["sku", "channel_name", "month"]
        )


def downgrade():
    with op.batch_alter_table("product_mtd_sales", schema=None) as batch_op:
        batch_op.drop_constraint("unique_sku_channel_month_mtd", type_="unique")
        batch_op.drop_index(batch_op.f("ix_product_mtd_sales_month"))
        batch_op.create_unique_constraint(
            "unique_sku_channel_mtd", ["sku", "channel_name"]
        )
        batch_op.drop_column("month")
