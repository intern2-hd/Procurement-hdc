"""merge multiple heads

Revision ID: 92b6b08da591
Revises: 319c8ead02ef, 5c1127fd79aa
Create Date: 2026-01-28 11:31:49.630209

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "92b6b08da591"
down_revision = ("319c8ead02ef", "5c1127fd79aa")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
