"""add new columns and indexes to pendency table (no recreation)

Revision ID: 1d6f18406b1a
Revises: d2169b7cf99a
Create Date: 2025-11-07 11:57:44.330270
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers
revision = "1d6f18406b1a"
down_revision = "d2169b7cf99a"
branch_labels = None
depends_on = None


def upgrade():
    # Safely alter the existing pendency table
    with op.batch_alter_table("pendency", schema=None) as batch_op:
        # Add new columns if not already present
        batch_op.add_column(sa.Column("total_qty", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("open_qty", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("line_status", sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column("app_status", sa.String(length=50), nullable=False, server_default="pending"))
        batch_op.add_column(
            sa.Column("first_seen_date", sa.DateTime(), server_default=sa.text("now()"), nullable=False)
        )

        # Add indexes (safe if re-run)
        batch_op.create_index(batch_op.f("ix_pendency_app_status"), ["app_status"], unique=False)
        batch_op.create_index(batch_op.f("ix_pendency_first_seen_date"), ["first_seen_date"], unique=False)
        


def downgrade():
    with op.batch_alter_table("pendency", schema=None) as batch_op:
        # Drop indexes first
        
        batch_op.drop_index(batch_op.f("ix_pendency_first_seen_date"))
        batch_op.drop_index(batch_op.f("ix_pendency_app_status"))

        # Drop added columns
        batch_op.drop_column("first_seen_date")
        batch_op.drop_column("app_status")
        batch_op.drop_column("line_status")
        batch_op.drop_column("open_qty")
        batch_op.drop_column("total_qty")
