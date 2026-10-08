"""add mr_payment_timeline

Revision ID: f92b43a89e22
Revises: e48a12d93e11
Create Date: 2026-09-16 13:10:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f92b43a89e22'
down_revision = 'e48a12d93e11'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'mr_payment_timeline' not in tables:
        op.create_table(
            'mr_payment_timeline',
            sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
            sa.Column('mrid', sa.Integer(), nullable=False),
            sa.Column('payment_label', sa.String(length=100), nullable=True),
            sa.Column('payment_date', sa.Date(), nullable=False),
            sa.Column('amount', sa.Float(), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(['mrid'], ['mr.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id')
        )
        with op.batch_alter_table('mr_payment_timeline', schema=None) as batch_op:
            batch_op.create_index(batch_op.f('ix_mr_payment_timeline_mrid'), ['mrid'], unique=False)
    else:
        existing_indexes = [idx['name'] for idx in inspector.get_indexes('mr_payment_timeline')]
        with op.batch_alter_table('mr_payment_timeline', schema=None) as batch_op:
            if 'ix_mr_payment_timeline_mrid' not in existing_indexes:
                batch_op.create_index(batch_op.f('ix_mr_payment_timeline_mrid'), ['mrid'], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()
    if 'mr_payment_timeline' in tables:
        existing_indexes = [idx['name'] for idx in inspector.get_indexes('mr_payment_timeline')]
        with op.batch_alter_table('mr_payment_timeline', schema=None) as batch_op:
            if 'ix_mr_payment_timeline_mrid' in existing_indexes:
                batch_op.drop_index(batch_op.f('ix_mr_payment_timeline_mrid'))
        op.drop_table('mr_payment_timeline')
