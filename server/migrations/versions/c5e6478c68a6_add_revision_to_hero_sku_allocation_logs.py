"""add revision to hero_sku_allocation_logs

Revision ID: c5e6478c68a6
Revises: da17aff43fb1
Create Date: 2026-11-06 17:25:03.761314

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "c5e6478c68a6"
down_revision = "da17aff43fb1"
branch_labels = None
depends_on = None


def upgrade():
    # Autogenerate also emitted a drop of the unique constraint on
    # npd_ticket_costings.npd_ticket_id. That was an artefact of generating
    # this script against a database restored from live while the local code
    # still had the older NPD_costing model, which did not yet declare
    # unique=True. The constraint is required by the model and was created by
    # c8e1a2f3b4d5, so the drop has been removed by hand.
    with op.batch_alter_table("hero_sku_allocation_logs", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("revision", sa.Integer(), server_default="0", nullable=False)
        )
        batch_op.create_index(
            batch_op.f("ix_hero_sku_allocation_logs_revision"),
            ["revision"],
            unique=False,
        )


def downgrade():
    with op.batch_alter_table("hero_sku_allocation_logs", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_hero_sku_allocation_logs_revision"))
        batch_op.drop_column("revision")
