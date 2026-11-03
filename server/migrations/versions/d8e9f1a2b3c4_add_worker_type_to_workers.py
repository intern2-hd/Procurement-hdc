"""add worker_type to workers table

Revision ID: d8e9f1a2b3c4
Revises: c7d8e9f1a2b3
Create Date: 2026-10-31 11:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd8e9f1a2b3c4'
down_revision = 'c7d8e9f1a2b3'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('workers', schema=None) as batch_op:
        batch_op.add_column(sa.Column('worker_type', sa.String(length=50), nullable=True, server_default='HDC'))


def downgrade():
    with op.batch_alter_table('workers', schema=None) as batch_op:
        batch_op.drop_column('worker_type')
