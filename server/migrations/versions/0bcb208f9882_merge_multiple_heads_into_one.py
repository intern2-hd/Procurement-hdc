"""Merge multiple heads into one

Revision ID: 0bcb208f9882
Revises: 524c8a216e81, 6a392c6dc7f9, 8bbcb0f5f624
Create Date: 2025-09-12 21:39:59.008167

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '0bcb208f9882'
down_revision = ('524c8a216e81', '6a392c6dc7f9', '8bbcb0f5f624')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
