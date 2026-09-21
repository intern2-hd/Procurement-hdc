"""merge multiple heads...//... 80e3aae40359 & a44e2b35c540

Revision ID: 76c3ac40dccf
Revises: 80e3aae40359, a44e2b35c540
Create Date: 2026-09-21 12:33:19.391265

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '76c3ac40dccf'
down_revision = ('80e3aae40359', 'a44e2b35c540')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
