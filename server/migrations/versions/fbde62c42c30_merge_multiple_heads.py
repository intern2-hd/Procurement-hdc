"""merge multiple heads

Revision ID: fbde62c42c30
Revises: e1a02fa20bb8, fa31a1e23f18
Create Date: 2025-12-13 13:34:00.447163

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "fbde62c42c30"
down_revision = ("e1a02fa20bb8", "fa31a1e23f18")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
