"""Merge multiple heads

Revision ID: 42d9fb742b97
Revises: 30a728deceec, 4f5afe2255d6
Create Date: 2026-01-07 09:40:47.993925

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '42d9fb742b97'
down_revision = ('30a728deceec', '4f5afe2255d6')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
