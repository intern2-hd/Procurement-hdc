"""add added_by, closed_by and closed_at to porter

Revision ID: c2b3d4e5f603
Revises: b1a2c3d4e502
Create Date: 2026-09-30 15:05:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c2b3d4e5f603'
down_revision = 'b1a2c3d4e502'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.add_column(sa.Column('added_by', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('closed_by', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('closed_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.create_foreign_key('fk_porter_added_by_users', 'users', ['added_by'], ['id'], ondelete='SET NULL')
        batch_op.create_foreign_key('fk_porter_closed_by_users', 'users', ['closed_by'], ['id'], ondelete='SET NULL')
        batch_op.create_index(batch_op.f('ix_porter_added_by'), ['added_by'], unique=False)
        batch_op.create_index(batch_op.f('ix_porter_closed_by'), ['closed_by'], unique=False)


def downgrade():
    with op.batch_alter_table('porter', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_porter_closed_by'))
        batch_op.drop_index(batch_op.f('ix_porter_added_by'))
        batch_op.drop_constraint('fk_porter_closed_by_users', type_='foreignkey')
        batch_op.drop_constraint('fk_porter_added_by_users', type_='foreignkey')
        batch_op.drop_column('closed_at')
        batch_op.drop_column('closed_by')
        batch_op.drop_column('added_by')
