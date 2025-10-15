"""Merge multiple heads

Revision ID: c95028dbc3d0
Revises: 4b81d970af60, a17d8dff64dc
Create Date: 2025-10-14 17:09:36.835280

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c95028dbc3d0'
down_revision = ('4b81d970af60', 'a17d8dff64dc')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
