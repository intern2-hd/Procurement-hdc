"""Merge multiple heads

Revision ID: 6be3c715d6be
Revises: 88fd7c1935f7, c3c26c30bb0b
Create Date: 2026-06-16 11:01:41.390884

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '6be3c715d6be'
down_revision = ('88fd7c1935f7', 'c3c26c30bb0b')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
