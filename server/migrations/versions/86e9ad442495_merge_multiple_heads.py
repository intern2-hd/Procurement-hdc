"""merge multiple heads

Revision ID: 86e9ad442495
Revises: 0860ecaf7c60, 5dbbd946db8d
Create Date: 2026-07-21 11:36:25.862840

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "86e9ad442495"
down_revision = ("0860ecaf7c60", "5dbbd946db8d")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
