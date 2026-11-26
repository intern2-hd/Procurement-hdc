"""add vinculum_batch_id to transfers

Revision ID: e7a1b2c3d4f5
Revises: c8d9e0f1a2b3
Create Date: 2026-11-21 11:25:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e7a1b2c3d4f5'
down_revision = 'c8d9e0f1a2b3'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {
        col["name"] for col in sa.inspect(bind).get_columns("transfers")
    }
    with op.batch_alter_table('transfers', schema=None) as batch_op:
        if 'vinculum_batch_id' not in columns:
            batch_op.add_column(sa.Column('vinculum_batch_id', sa.String(length=100), nullable=True))
        if 'vinculum_updated_at' not in columns:
            batch_op.add_column(sa.Column('vinculum_updated_at', sa.DateTime(timezone=True), nullable=True))
        if 'vinculum_updated_by' not in columns:
            batch_op.add_column(sa.Column('vinculum_updated_by', sa.String(length=150), nullable=True))


def downgrade():
    with op.batch_alter_table('transfers', schema=None) as batch_op:
        batch_op.drop_column('vinculum_updated_by')
        batch_op.drop_column('vinculum_updated_at')
        batch_op.drop_column('vinculum_batch_id')

