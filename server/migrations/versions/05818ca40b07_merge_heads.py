"""merge heads

Revision ID: 05818ca40b07
Revises: 7eafae5096fc, ca89e89618b6
Create Date: 2026-05-04 20:08:57.832172

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "05818ca40b07"
down_revision = ("7eafae5096fc", "ca89e89618b6")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
