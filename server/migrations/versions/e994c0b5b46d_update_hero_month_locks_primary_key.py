"""Update hero_month_locks primary key

Revision ID: e994c0b5b46d
Revises: ddd2a8a99a2a
Create Date: 2026-09-24 13:30:49.570429

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "e994c0b5b46d"
down_revision = "ddd2a8a99a2a"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("ALTER TABLE hero_month_locks DROP CONSTRAINT hero_month_locks_pkey")
    op.execute("ALTER TABLE hero_month_locks ADD PRIMARY KEY (month, revision)")


def downgrade():
    op.execute("ALTER TABLE hero_month_locks DROP CONSTRAINT hero_month_locks_pkey")
    op.execute("ALTER TABLE hero_month_locks ADD PRIMARY KEY (month)")
