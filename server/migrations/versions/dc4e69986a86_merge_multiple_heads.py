"""Merge multiple heads

Revision ID: dc4e69986a86
Revises: e5382b9eb471, f8c2bb2d433e
Create Date: 2026-08-06 12:37:56.823934

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'dc4e69986a86'
down_revision = ('e5382b9eb471', 'f8c2bb2d433e')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
