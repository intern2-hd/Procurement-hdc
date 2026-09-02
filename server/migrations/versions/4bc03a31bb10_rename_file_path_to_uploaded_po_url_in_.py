"""Rename file_path to uploaded_po_url in broadway_files table

Revision ID: 4bc03a31bb10
Revises: 671b3c04e88c
Create Date: 2026-08-12 12:05:11.462236

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '4bc03a31bb10'
down_revision = '671b3c04e88c'
branch_labels = None
depends_on = None


def upgrade():
    # Rename file_path -> uploaded_po_url; preserves existing data
    with op.batch_alter_table('broadway_files', schema=None) as batch_op:
        batch_op.alter_column('file_path', new_column_name='uploaded_po_url')

    # ### end Alembic commands ###


def downgrade():
    # Rename uploaded_po_url -> file_path
    with op.batch_alter_table('broadway_files', schema=None) as batch_op:
        batch_op.alter_column('uploaded_po_url', new_column_name='file_path')

    # ### end Alembic commands ###
