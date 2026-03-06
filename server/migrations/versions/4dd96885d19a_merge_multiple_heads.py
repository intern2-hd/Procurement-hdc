"""merge multiple.. heads

Revision ID: 4dd96885d19a
Revises: 1f55ba6bac3b, 2e8a24758ac4
Create Date: 2026-03-06 10:57:43.642292

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '4dd96885d19a'
down_revision = ('1f55ba6bac3b', '2e8a24758ac4')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
