"""merge multiple heads

Revision ID: 931289af6972
Revises: 05229c299bdd, 2adfcb353de5
Create Date: 2026-02-02 10:45:44.919250

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "931289af6972"
down_revision = ("05229c299bdd", "2adfcb353de5")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
