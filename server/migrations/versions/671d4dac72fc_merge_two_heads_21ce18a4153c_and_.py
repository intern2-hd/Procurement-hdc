"""merge two heads 21ce18a4153c and b2402fe87d74.

Revision ID: 671d4dac72fc
Revises: 21ce18a4153c, b2402fe87d74
Create Date: 2026-10-27 16:52:28.535482

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '671d4dac72fc'
down_revision = ('21ce18a4153c', 'b2402fe87d74')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
