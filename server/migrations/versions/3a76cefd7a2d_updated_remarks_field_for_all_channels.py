"""updated remarks field for all channels

Revision ID: 3a76cefd7a2d
Revises: bb31ab183c73
Create Date: 2026-08-26 15:37:05.929172

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '3a76cefd7a2d'
down_revision = 'bb31ab183c73'
branch_labels = None
depends_on = None


def upgrade():
    # remaining_qty_remark was added directly to models as String(1000),
    # never existed in DB before — use add_column, not alter_column.
    with op.batch_alter_table('amazon_fba_files', schema=None) as batch_op:
        batch_op.add_column(sa.Column('remaining_qty_remark', sa.String(length=1000), nullable=True))

    with op.batch_alter_table('blinkit_files', schema=None) as batch_op:
        batch_op.add_column(sa.Column('remaining_qty_remark', sa.String(length=1000), nullable=True))

    with op.batch_alter_table('broadway_files', schema=None) as batch_op:
        batch_op.add_column(sa.Column('remaining_qty_remark', sa.String(length=1000), nullable=True))

    with op.batch_alter_table('hamleys_files', schema=None) as batch_op:
        batch_op.add_column(sa.Column('remaining_qty_remark', sa.String(length=1000), nullable=True))

    with op.batch_alter_table('swiggy_po_files', schema=None) as batch_op:
        batch_op.add_column(sa.Column('remaining_qty_remark', sa.String(length=1000), nullable=True))


def downgrade():
    with op.batch_alter_table('swiggy_po_files', schema=None) as batch_op:
        batch_op.drop_column('remaining_qty_remark')

    with op.batch_alter_table('hamleys_files', schema=None) as batch_op:
        batch_op.drop_column('remaining_qty_remark')

    with op.batch_alter_table('broadway_files', schema=None) as batch_op:
        batch_op.drop_column('remaining_qty_remark')

    with op.batch_alter_table('blinkit_files', schema=None) as batch_op:
        batch_op.drop_column('remaining_qty_remark')

    with op.batch_alter_table('amazon_fba_files', schema=None) as batch_op:
        batch_op.drop_column('remaining_qty_remark')
