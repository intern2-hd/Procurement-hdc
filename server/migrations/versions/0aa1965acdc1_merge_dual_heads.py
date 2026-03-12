"""merge dual heads

Revision ID: 0aa1965acdc1
Revises: 415f36e12abd, d9edca29bdba
Create Date: 2026-03-11 11:01:59.789347

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '0aa1965acdc1'
down_revision = ('415f36e12abd', 'd9edca29bdba')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
