"""add revisions to hero_sku_plans and snapshot_in_assemble_qty to hero_sku_plan_items

Revision ID: 120ae2ed602c
Revises: 761422957352
Create Date: 2026-10-06 16:10:04.837001

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "120ae2ed602c"
down_revision = "761422957352"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("hero_sku_plans", schema=None) as batch_op:
        batch_op.add_column(sa.Column("revisions", sa.JSON(), nullable=True))

    with op.batch_alter_table("hero_sku_plan_items", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "snapshot_in_assemble_qty",
                sa.Float(),
                nullable=False,
                server_default="0.0",
            )
        )


def downgrade():
    with op.batch_alter_table("hero_sku_plan_items", schema=None) as batch_op:
        batch_op.drop_column("snapshot_in_assemble_qty")

    with op.batch_alter_table("hero_sku_plans", schema=None) as batch_op:
        batch_op.drop_column("revisions")
