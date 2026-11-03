"""add original_quantity and qc_passed_qty to planner_component_receipt

Revision ID: f7a8b9c0d1e2
Revises: 560895c42b3d
Create Date: 2026-11-03 15:05:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f7a8b9c0d1e2"
down_revision = "560895c42b3d"
branch_labels = None
depends_on = None


def upgrade():
    # Safely add columns if they don't already exist
    op.execute(
        "ALTER TABLE planner_component_receipt ADD COLUMN IF NOT EXISTS original_quantity INTEGER DEFAULT 0;"
    )
    op.execute(
        "ALTER TABLE planner_component_receipt ADD COLUMN IF NOT EXISTS qc_passed_qty INTEGER DEFAULT 0;"
    )


def downgrade():
    with op.batch_alter_table("planner_component_receipt", schema=None) as batch_op:
        batch_op.drop_column("qc_passed_qty")
        batch_op.drop_column("original_quantity")
