"""merge multiple heads

Revision ID: b85bf9122689
Revises: 60e8835827bc, a084fad83e82
Create Date: 2026-02-11 15:45:46.051753

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "b85bf9122689"
down_revision = ("60e8835827bc", "a084fad83e82")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
