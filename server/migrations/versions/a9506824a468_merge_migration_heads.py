"""merge migration heads

Revision ID: a9506824a468
Revises: b1c2d3e4f5a6, c75c06a49a39
Create Date: 2026-11-18 11:16:39.237029

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "a9506824a468"
down_revision = ("b1c2d3e4f5a6", "c75c06a49a39")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
