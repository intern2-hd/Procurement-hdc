"""merge multiple heads...//...65be39689c7e and 748ca85e6fd4

Revision ID: 20bf84c67cab
Revises: 65be39689c7e, 748ca85e6fd4
Create Date: 2026-09-18 16:36:12.604882

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '20bf84c67cab'
down_revision = ('65be39689c7e', '748ca85e6fd4')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
