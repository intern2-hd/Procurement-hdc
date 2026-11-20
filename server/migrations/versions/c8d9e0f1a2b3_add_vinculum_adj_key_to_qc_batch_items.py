"""add vinculum_adj_key to qc_batch_items

Revision ID: c8d9e0f1a2b3
Revises: 31a529a87b0b
Create Date: 2026-11-20 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c8d9e0f1a2b3'
down_revision = '31a529a87b0b'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {
        col["name"] for col in sa.inspect(bind).get_columns("qc_batch_items")
    }
    with op.batch_alter_table('qc_batch_items', schema=None) as batch_op:
        if 'vinculum_adj_key' not in columns:
            batch_op.add_column(sa.Column('vinculum_adj_key', sa.String(length=100), nullable=True))


def downgrade():
    with op.batch_alter_table('qc_batch_items', schema=None) as batch_op:
        batch_op.drop_column('vinculum_adj_key')

