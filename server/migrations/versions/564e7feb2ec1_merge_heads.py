"""merge heads

Revision ID: 564e7feb2ec1
Revises: 1c6730985aee, 87b6c20dc69e
Create Date: 2026-04-14 14:34:41.747161

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "564e7feb2ec1"
down_revision = ("1c6730985aee", "87b6c20dc69e")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
