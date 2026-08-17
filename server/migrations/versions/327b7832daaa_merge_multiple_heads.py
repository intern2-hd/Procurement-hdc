"""Merge multiple heads

Revision ID: 327b7832daaa
Revises: 504d09adb7ff, a943eedf1d9b
Create Date: 2026-08-14 16:43:15.416452

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '327b7832daaa'
down_revision = ('504d09adb7ff', 'a943eedf1d9b')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
