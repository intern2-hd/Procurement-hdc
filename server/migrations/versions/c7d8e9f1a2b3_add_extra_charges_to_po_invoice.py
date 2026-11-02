"""add extra_charges and extra_charges_remarks to po_invoice

Revision ID: c7d8e9f1a2b3
Revises: 671d4dac72fc
Create Date: 2026-10-28 16:05:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c7d8e9f1a2b3'
down_revision = '671d4dac72fc'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('po_invoice', schema=None) as batch_op:
        batch_op.add_column(sa.Column('extra_charges', sa.Numeric(precision=12, scale=2), nullable=True))
        batch_op.add_column(sa.Column('extra_charges_remarks', sa.Text(), nullable=True))


def downgrade():
    with op.batch_alter_table('po_invoice', schema=None) as batch_op:
        batch_op.drop_column('extra_charges_remarks')
        batch_op.drop_column('extra_charges')
