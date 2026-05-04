"""Merge multiple heads

Revision ID: 7eafae5096fc
Revises: 455dd492d826, 4964d24d3fd9
Create Date: 2026-05-04 18:07:34.970419

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '7eafae5096fc'
down_revision = ('455dd492d826', '4964d24d3fd9')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
