"""add product_tally_voucher_no to ticket_skus

Revision ID: e4c891a27b3d
Revises: 3d69633e39cf
Create Date: 2026-09-28 10:30:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e4c891a27b3d'
down_revision = '3d69633e39cf'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("ticket_skus", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("product_tally_voucher_no", sa.String(length=250), nullable=True)
        )


def downgrade():
    with op.batch_alter_table("ticket_skus", schema=None) as batch_op:
        batch_op.drop_column("product_tally_voucher_no")
