"""merge multiple heads

Revision ID: d9a2b4a941d7
Revises: bb939b024308, dc4e69986a86
Create Date: 2026-08-07 11:01:31.798340

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "d9a2b4a941d7"
down_revision = ("bb939b024308", "dc4e69986a86")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
