"""add reference_images to npd_tasks

Revision ID: a7b8c9d0e1f2
Revises: f5a6b7c8d9e0
Create Date: 2026-11-14 15:50:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a7b8c9d0e1f2'
down_revision = 'f5a6b7c8d9e0'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'npd_tasks',
        sa.Column('reference_images', sa.JSON(), nullable=True, server_default='[]')
    )


def downgrade():
    op.drop_column('npd_tasks', 'reference_images')
