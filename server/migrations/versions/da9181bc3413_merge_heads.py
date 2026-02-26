"""merge heads

Revision ID: da9181bc3413
Revises: d0eb158c2af6, f67aedcfa644
Create Date: 2026-02-26 16:50:40.800332

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "da9181bc3413"
down_revision = ("d0eb158c2af6", "f67aedcfa644")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
