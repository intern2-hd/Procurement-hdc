"""merge heads

Revision ID: 776c4c6dcbe6
Revises: 9ce43934730a, fed8b8e6a4a2
Create Date: 2025-12-29 10:40:55.824106

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "776c4c6dcbe6"
down_revision = ("9ce43934730a", "fed8b8e6a4a2")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
