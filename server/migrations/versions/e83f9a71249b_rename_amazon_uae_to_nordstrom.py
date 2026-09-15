"""rename amazon uae to nordstrom

Revision ID: e83f9a71249b
Revises: c4f8a1d9e032
Create Date: 2026-09-07 09:30:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "e83f9a71249b"
down_revision = "c4f8a1d9e032"
branch_labels = None
depends_on = None


def upgrade():
    op.execute(
        "UPDATE hero_sku_targets SET channel_name = 'Nordstrom' WHERE channel_name = 'Amazon UAE'"
    )
    op.execute(
        "UPDATE product_mtd_sales SET channel_name = 'Nordstrom' WHERE channel_name = 'Amazon UAE'"
    )
    op.execute(
        "UPDATE hero_sku_allocation_logs SET channel_name = 'Nordstrom' WHERE channel_name = 'Amazon UAE'"
    )
    op.execute(
        "UPDATE sales_data SET channel_name = 'Nordstrom' WHERE channel_name = 'Amazon UAE'"
    )


def downgrade():
    op.execute(
        "UPDATE hero_sku_targets SET channel_name = 'Amazon UAE' WHERE channel_name = 'Nordstrom'"
    )
    op.execute(
        "UPDATE product_mtd_sales SET channel_name = 'Amazon UAE' WHERE channel_name = 'Nordstrom'"
    )
    op.execute(
        "UPDATE hero_sku_allocation_logs SET channel_name = 'Amazon UAE' WHERE channel_name = 'Nordstrom'"
    )
    op.execute(
        "UPDATE sales_data SET channel_name = 'Amazon UAE' WHERE channel_name = 'Nordstrom'"
    )
