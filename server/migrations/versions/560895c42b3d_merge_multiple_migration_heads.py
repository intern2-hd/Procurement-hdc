"""merge multiple migration heads

Revision ID: 560895c42b3d
Revises: b722dbed6dd5, f3b4c5d6e7a8
Create Date: 2026-11-03 12:14:09.741188

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "560895c42b3d"
down_revision = ("b722dbed6dd5", "f3b4c5d6e7a8")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
