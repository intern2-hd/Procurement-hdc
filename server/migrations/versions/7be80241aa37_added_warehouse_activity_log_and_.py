"""added warehouse activity log and transporter tracking

Revision ID: 7be80241aa37
Revises: 28db941398e1
Create Date: 2026-03-18 17:37:35.541467

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "7be80241aa37"
down_revision = "28db941398e1"
branch_labels = None
depends_on = None


def upgrade():
    # ---- 1. Create new table ----
    op.create_table(
        "warehouse_activity_logs",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("reference_id", sa.String(length=100), nullable=False),
        sa.Column(
            "activity_type",
            sa.Enum("manifest_qc", "picklist", name="activitytypeenum"),
            nullable=False,
        ),
        sa.Column("start_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_action_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("end_time", sa.DateTime(timezone=True), nullable=True),
        sa.Column("break_duration", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    with op.batch_alter_table("warehouse_activity_logs", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_warehouse_activity_logs_reference_id"),
            ["reference_id"],
            unique=False,
        )

    # ---- 2. Modify packing_orders (SAFE WAY) ----
    with op.batch_alter_table("packing_orders", schema=None) as batch_op:
        # Step 1: add columns as nullable
        batch_op.add_column(
            sa.Column("transporter_name", sa.String(length=255), nullable=True)
        )
        batch_op.add_column(
            sa.Column("is_transporter_picked", sa.Boolean(), nullable=True)
        )

    # Step 2: backfill existing rows
    op.execute(
        """
        UPDATE packing_orders
        SET is_transporter_picked = TRUE
        WHERE is_transporter_picked IS NULL
    """
    )

    # Step 3: enforce NOT NULL
    with op.batch_alter_table("packing_orders", schema=None) as batch_op:
        batch_op.alter_column("is_transporter_picked", nullable=False)

        # indexes after data is clean
        batch_op.create_index(
            batch_op.f("ix_packing_orders_is_transporter_picked"),
            ["is_transporter_picked"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_packing_orders_transporter_name"),
            ["transporter_name"],
            unique=False,
        )


def downgrade():
    with op.batch_alter_table("packing_orders", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_packing_orders_transporter_name"))
        batch_op.drop_index(batch_op.f("ix_packing_orders_is_transporter_picked"))
        batch_op.drop_column("is_transporter_picked")
        batch_op.drop_column("transporter_name")

    with op.batch_alter_table("warehouse_activity_logs", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_warehouse_activity_logs_reference_id"))

    op.drop_table("warehouse_activity_logs")
