"""export orders new courier charges added...///

Revision ID: 00e9519738e7
Revises: 6cb287f5be63
Create Date: 2026-04-27 17:37:26.774984

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '00e9519738e7'
down_revision = '6cb287f5be63'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('export_order_files', schema=None) as batch_op:
        # Add new column
        batch_op.add_column(sa.Column('courier_charges', sa.Float(), nullable=True))
        
        # Make file_path_url nullable
        batch_op.alter_column(
            'file_path_url',
            existing_type=sa.VARCHAR(length=500),
            nullable=True
        )


def downgrade():
    with op.batch_alter_table('export_order_files', schema=None) as batch_op:
        # Revert file_path_url
        batch_op.alter_column(
            'file_path_url',
            existing_type=sa.VARCHAR(length=500),
            nullable=False
        )
        
        # Remove courier_charges
        batch_op.drop_column('courier_charges')

    # ### end Alembic commands ###
