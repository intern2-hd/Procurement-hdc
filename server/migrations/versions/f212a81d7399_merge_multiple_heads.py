"""merge multiple heads

Revision ID: f212a81d7399
Revises: 7a580e146203, d3572a1249bb
Create Date: 2026-02-03 23:28:17.570186

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f212a81d7399"
down_revision = ("7a580e146203", "d3572a1249bb")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
