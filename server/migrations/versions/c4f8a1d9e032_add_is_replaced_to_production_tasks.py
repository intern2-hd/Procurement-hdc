"""Add is_replaced and replaced_at to production_tasks

Revision ID: c4f8a1d9e032
Revises: 3a76cefd7a2d
Create Date: 2026-08-27 16:55:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c4f8a1d9e032'
down_revision = '3a76cefd7a2d'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('production_tasks', schema=None) as batch_op:
        batch_op.add_column(sa.Column('is_replaced', sa.Boolean(), nullable=True, server_default='0'))
        batch_op.add_column(sa.Column('replaced_at', sa.DateTime(), nullable=True))


def downgrade():
    with op.batch_alter_table('production_tasks', schema=None) as batch_op:
        batch_op.drop_column('replaced_at')
        batch_op.drop_column('is_replaced')
