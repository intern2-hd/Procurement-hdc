"""Update PurchaseListTransaction status to use Enum with PENDING_REVIEW

Revision ID: 23e8cb5c1aaa
Revises: e503a66fbf15
Create Date: 2026-04-03 17:53:07.702178

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "23e8cb5c1aaa"
down_revision = "e503a66fbf15"
branch_labels = None
depends_on = None


def upgrade():
    # 1. Define the enum
    status_enum = sa.Enum(
        "PENDING_REVIEW",
        "REVIEWED",
        "INWARDED",
        "PR_RAISED",
        name="purchaselisttransactionstatusenum",
    )

    # 2. Create the type in Postgres
    status_enum.create(op.get_bind())

    # 3. Alter the column using explicit cast with data mapping
    op.execute(
        """
        ALTER TABLE purchase_list_transactions
        ALTER COLUMN status TYPE purchaselisttransactionstatusenum
        USING (
            CASE
                WHEN status = 'pending' THEN 'PENDING_REVIEW'::purchaselisttransactionstatusenum
                WHEN status = 'PENDING_REVIEW' THEN 'PENDING_REVIEW'::purchaselisttransactionstatusenum
                WHEN status = 'REVIEWED' THEN 'REVIEWED'::purchaselisttransactionstatusenum
                WHEN status = 'INWARDED' THEN 'INWARDED'::purchaselisttransactionstatusenum
                WHEN status = 'PR_RAISED' THEN 'PR_RAISED'::purchaselisttransactionstatusenum
                ELSE 'PENDING_REVIEW'::purchaselisttransactionstatusenum
            END
        )
    """
    )

    # 4. Set the new default
    op.execute(
        "ALTER TABLE purchase_list_transactions ALTER COLUMN status SET DEFAULT 'PENDING_REVIEW'"
    )


def downgrade():
    # 1. Alter back to VARCHAR
    op.execute(
        "ALTER TABLE purchase_list_transactions ALTER COLUMN status TYPE VARCHAR(50)"
    )

    # 2. Drop the enum type
    status_enum = sa.Enum(
        "PENDING_REVIEW",
        "REVIEWED",
        "INWARDED",
        "PR_RAISED",
        name="purchaselisttransactionstatusenum",
    )
    status_enum.drop(op.get_bind())
