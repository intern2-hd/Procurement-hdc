"""merge migration heads

Revision ID: 761422957352
Revises: 59e4fc896f0f, c195955e23c0
Create Date: 2026-10-03 14:09:03.752370

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "761422957352"
down_revision = ("59e4fc896f0f", "c195955e23c0")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
