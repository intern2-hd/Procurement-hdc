"""added the status to transactions

Revision ID: cc136e123755
Revises: 158495d00b4e
Create Date: 2026-03-31 09:41:57.032180
"""

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "cc136e123755"
down_revision = "158495d00b4e"
branch_labels = None
depends_on = None


def upgrade():
    # Step 1: Add columns (status nullable first)
    with op.batch_alter_table("purchase_list_transactions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("status", sa.String(length=50), nullable=True))
        batch_op.add_column(sa.Column("pr_id", sa.Integer(), nullable=True))

    # Step 2: Fill existing rows with default value
    op.execute("UPDATE purchase_list_transactions SET status = 'pending'")

    # Step 3: Make status NOT NULL
    with op.batch_alter_table("purchase_list_transactions", schema=None) as batch_op:
        batch_op.alter_column("status", nullable=False)

    # Step 4: Add foreign key with proper name
    with op.batch_alter_table("purchase_list_transactions", schema=None) as batch_op:
        batch_op.create_foreign_key(
            "fk_purchase_list_transactions_pr_id",
            "pr",
            ["pr_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade():
    # Reverse everything cleanly
    with op.batch_alter_table("purchase_list_transactions", schema=None) as batch_op:
        batch_op.drop_constraint(
            "fk_purchase_list_transactions_pr_id", type_="foreignkey"
        )
        batch_op.drop_column("pr_id")
        batch_op.drop_column("status")
