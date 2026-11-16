"""merge two heads and new ..

Revision ID: c60a920c5b6b
Revises: a7b8c9d0e1f2, svc_inv_chat_assign_20261111
Create Date: 2026-11-16 12:56:19.677551

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c60a920c5b6b'
down_revision = ('a7b8c9d0e1f2', 'svc_inv_chat_assign_20261111')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
