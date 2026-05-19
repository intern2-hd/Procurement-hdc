"""merge heads

Revision ID: 72de7b646cf8
Revises: 70dea384ce6c, 94b20197102b
Create Date: 2026-05-19 13:25:23.533906

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "72de7b646cf8"
down_revision = ("70dea384ce6c", "94b20197102b")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
