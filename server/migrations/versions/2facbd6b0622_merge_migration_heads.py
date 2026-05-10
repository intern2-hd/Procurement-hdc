"""merge migration heads

Revision ID: 2facbd6b0622
Revises: 665fafd4672e, a39bc19861bf
Create Date: 2026-05-10 14:41:21.752456

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '2facbd6b0622'
down_revision = ('665fafd4672e', 'a39bc19861bf')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
