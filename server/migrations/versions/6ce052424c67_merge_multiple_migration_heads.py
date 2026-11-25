"""merge multiple migration heads

Revision ID: 6ce052424c67
Revises: c5e6478c68a6, f5a6b7c8d9e0
Create Date: 2026-11-06 23:19:15.951096

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "6ce052424c67"
down_revision = ("c5e6478c68a6", "f5a6b7c8d9e0")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
