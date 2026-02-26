"""merge multiple.. heads

Revision ID: f67aedcfa644
Revises: 18b84ca4881f, 3b6662f1bcf8
Create Date: 2026-02-25 17:17:06.831328

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f67aedcfa644'
down_revision = ('18b84ca4881f', '3b6662f1bcf8')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
