"""add gate_entry_no and gate_entry_id to mr_delivery_timeline

Revision ID: f3b4c5d6e7a8
Revises: e1f2a3b4c5d6
Create Date: 2026-11-03 11:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f3b4c5d6e7a8'
down_revision = 'e1f2a3b4c5d6'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = [col['name'] for col in inspector.get_columns('mr_delivery_timeline')]

    with op.batch_alter_table('mr_delivery_timeline', schema=None) as batch_op:
        if 'gate_entry_no' not in columns:
            batch_op.add_column(sa.Column('gate_entry_no', sa.String(length=50), nullable=True))
        if 'gate_entry_id' not in columns:
            batch_op.add_column(sa.Column('gate_entry_id', sa.Integer(), nullable=True))


def downgrade():
    with op.batch_alter_table('mr_delivery_timeline', schema=None) as batch_op:
        batch_op.drop_column('gate_entry_id')
        batch_op.drop_column('gate_entry_no')
