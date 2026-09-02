"""merge main and dev-hita branches

Revision ID: 0fafd38cebf4
Revises: ca5c6c2962c4, dc0a08190e8e
Create Date: 2026-08-25 08:21:36.051597

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '0fafd38cebf4'
down_revision = ('ca5c6c2962c4', 'dc0a08190e8e')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
