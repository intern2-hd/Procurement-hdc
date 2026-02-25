"""merge heads

Revision ID: 18b84ca4881f
Revises: c6c10c4b208b, fdf29c75f15e
Create Date: 2026-02-25 09:46:52.209379

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "18b84ca4881f"
down_revision = ("c6c10c4b208b", "fdf29c75f15e")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
