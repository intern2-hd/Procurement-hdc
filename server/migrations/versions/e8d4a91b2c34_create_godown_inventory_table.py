"""create godown_inventory table

Revision ID: e8d4a91b2c34
Revises: 76c3ac40dccf
Create Date: 2026-09-24 12:20:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "e8d4a91b2c34"
down_revision = "76c3ac40dccf"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "godown_inventory",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("location", sa.String(length=255), nullable=False),
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("qty", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("uom", sa.String(length=50), nullable=True),
        sa.Column("last_tally_updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("godown_inventory", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_godown_inventory_location"), ["location"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_godown_inventory_product_id"), ["product_id"], unique=False
        )


def downgrade():
    with op.batch_alter_table("godown_inventory", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_godown_inventory_product_id"))
        batch_op.drop_index(batch_op.f("ix_godown_inventory_location"))

    op.drop_table("godown_inventory")
