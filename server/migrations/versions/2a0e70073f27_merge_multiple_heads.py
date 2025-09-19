"""merge multiple heads

Revision ID: 2a0e70073f27
Revises: 16dbcb55651e, 9328b1cb2cd9
Create Date: 2025-09-17 16:15:32.169550

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "2a0e70073f27"
down_revision = ("16dbcb55651e", "9328b1cb2cd9")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
