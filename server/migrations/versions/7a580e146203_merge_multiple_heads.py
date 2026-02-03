"""Merge multiple heads

Revision ID: 7a580e146203
Revises: 931289af6972, 973666beb0b5
Create Date: 2026-02-03 12:31:52.474709

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '7a580e146203'
down_revision = ('931289af6972', '973666beb0b5')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
