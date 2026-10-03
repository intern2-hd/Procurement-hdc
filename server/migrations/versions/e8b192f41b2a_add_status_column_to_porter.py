"""add status column to porter

Revision ID: e8b192f41b2a
Revises: c5cccaaa4bfa
Create Date: 2026-09-29 16:48:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e8b192f41b2a'
down_revision = 'c5cccaaa4bfa'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.add_column(sa.Column('status', sa.String(length=50), server_default='New', nullable=False))
        batch_op.create_index(batch_op.f('ix_porter_status'), ['status'], unique=False)


def downgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_porter_status'))
        batch_op.drop_column('status')
