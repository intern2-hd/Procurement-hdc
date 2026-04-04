"""merge heads

Revision ID: 5967556ecebd
Revises: 5b534b1ff35c, 944e70a18c9d
Create Date: 2026-04-04 09:38:06.387924

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "5967556ecebd"
down_revision = ("5b534b1ff35c", "944e70a18c9d")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
