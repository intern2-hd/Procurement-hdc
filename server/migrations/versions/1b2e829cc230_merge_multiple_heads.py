"""merge multiple heads

Revision ID: 1b2e829cc230
Revises: 7be80241aa37, d3165ad5a246
Create Date: 2026-03-21 12:39:54.599355

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '1b2e829cc230'
down_revision = ('7be80241aa37', 'd3165ad5a246')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
