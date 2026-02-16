"""added image_issue column to packing

Revision ID: c1a5a9b7bc36
Revises: 22a5ae34aeb0
Create Date: 2026-02-16 12:10:10.051410

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "c1a5a9b7bc36"
down_revision = "22a5ae34aeb0"
branch_labels = None
depends_on = None


def upgrade():
    # 1. Create the ENUM type in Postgres
    image_issue_enum = sa.Enum("none", "missing", "wrong", name="imageissueenum")
    image_issue_enum.create(op.get_bind())

    # 2. Add the column as nullable first
    with op.batch_alter_table("packing_order_items", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "image_issue",
                sa.Enum("none", "missing", "wrong", name="imageissueenum"),
                nullable=True,
            )
        )

    # 3. Fill existing rows with 'none'
    op.execute("UPDATE packing_order_items SET image_issue = 'none'")

    # 4. Now make it NOT NULL
    with op.batch_alter_table("packing_order_items", schema=None) as batch_op:
        batch_op.alter_column("image_issue", nullable=False)


def downgrade():
    # 1. Drop the column
    with op.batch_alter_table("packing_order_items", schema=None) as batch_op:
        batch_op.drop_column("image_issue")

    # 2. Drop the ENUM type from the database
    sa.Enum(name="imageissueenum").drop(op.get_bind())
