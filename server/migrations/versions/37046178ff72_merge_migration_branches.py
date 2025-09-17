"""Merge migration branches

Revision ID: 37046178ff72
Revises: 524c8a216e81, 6a392c6dc7f9, 8bbcb0f5f624
Create Date: 2025-09-15 17:13:39.517723

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "37046178ff72"
down_revision = ("524c8a216e81", "6a392c6dc7f9", "8bbcb0f5f624")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
