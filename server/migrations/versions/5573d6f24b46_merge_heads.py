"""merge heads

Revision ID: 5573d6f24b46
Revises: 2afc21e558f1, d9af7b1e4d74
Create Date: 2025-12-19 16:29:33.552832

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "5573d6f24b46"
down_revision = ("2afc21e558f1", "d9af7b1e4d74")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
