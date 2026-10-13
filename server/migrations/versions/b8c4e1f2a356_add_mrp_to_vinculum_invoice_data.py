"""add mrp to vinculum_invoice_data

Revision ID: b8c4e1f2a356
Revises: c65e8cd7f855
Create Date: 2026-10-08 17:25:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b8c4e1f2a356'
down_revision = 'c65e8cd7f855'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('vinculum_invoice_data')]
    if 'mrp' not in columns:
        with op.batch_alter_table('vinculum_invoice_data', schema=None) as batch_op:
            batch_op.add_column(sa.Column('mrp', sa.Float(), nullable=True))


def downgrade():
    with op.batch_alter_table('vinculum_invoice_data', schema=None) as batch_op:
        batch_op.drop_column('mrp')
