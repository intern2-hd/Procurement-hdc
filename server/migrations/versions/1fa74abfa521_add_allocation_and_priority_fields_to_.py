"""add allocation and priority fields to pendency (no recreation)

Revision ID: 1fa74abfa521
Revises: 0ac7c2c5de30
Create Date: 2025-11-08 16:42:25.679554
"""

from alembic import op
import sqlalchemy as sa


# revision identifiers
revision = "1fa74abfa521"
down_revision = "0ac7c2c5de30"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("pendency", schema=None) as batch_op:
        # Add new allocation-related fields
        batch_op.add_column(sa.Column("allocated_qty", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("pending_qty", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("priority_flag", sa.Boolean(), nullable=False, server_default="false"))

        # Add index for the new field (and re-create others for safety)
        batch_op.create_index(batch_op.f("ix_pendency_priority_flag"), ["priority_flag"], unique=False)
        


def downgrade():
    with op.batch_alter_table("pendency", schema=None) as batch_op:
        # Drop indexes first
     
        batch_op.drop_index(batch_op.f("ix_pendency_priority_flag"))

        # Drop added columns
        batch_op.drop_column("priority_flag")
        batch_op.drop_column("pending_qty")
        batch_op.drop_column("allocated_qty")
