"""merge migration heads

Revision ID: 8129a8477d19
Revises: 2729c8580740, c5b125bef555
Create Date: 2026-09-14 10:44:34.765326

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "8129a8477d19"
down_revision = ("2729c8580740", "c5b125bef555")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
