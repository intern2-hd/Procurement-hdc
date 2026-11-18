"""remove_hero_sku_plan_tables

Revision ID: c75c06a49a39
Revises: c60a920c5b6b
Create Date: 2026-11-17 16:10:38.709596

"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = "c75c06a49a39"
down_revision = "c60a920c5b6b"
branch_labels = None
depends_on = None


def upgrade():
    # 1. Drop hero_sku_plan_documents
    with op.batch_alter_table("hero_sku_plan_documents", schema=None) as batch_op:
        batch_op.drop_index("ix_hero_sku_plan_documents_document_id")
        batch_op.drop_index("ix_hero_sku_plan_documents_document_type")
        batch_op.drop_index("ix_hero_sku_plan_documents_plan_id")

    op.drop_table("hero_sku_plan_documents")

    # 2. Drop hero_sku_plan_items
    with op.batch_alter_table("hero_sku_plan_items", schema=None) as batch_op:
        batch_op.drop_index("ix_hero_sku_plan_items_plan_id")
        batch_op.drop_index("ix_hero_sku_plan_items_sku")
        batch_op.drop_index("ix_hero_sku_plan_items_status")

    op.drop_table("hero_sku_plan_items")

    # 3. Drop plan_id and document columns from hero_sku_allocation_logs
    with op.batch_alter_table("hero_sku_allocation_logs", schema=None) as batch_op:
        batch_op.drop_index("ix_hero_sku_allocation_logs_document_id")
        batch_op.drop_index("ix_hero_sku_allocation_logs_document_type")
        batch_op.drop_index("ix_hero_sku_allocation_logs_plan_id")
        batch_op.drop_constraint(
            "hero_sku_allocation_logs_plan_id_fkey", type_="foreignkey"
        )
        batch_op.drop_column("plan_id")
        batch_op.drop_column("document_type")
        batch_op.drop_column("document_id")

    # 4. Drop hero_sku_plans
    with op.batch_alter_table("hero_sku_plans", schema=None) as batch_op:
        batch_op.drop_index("ix_hero_sku_plans_name")
        batch_op.drop_index("ix_hero_sku_plans_status")

    op.drop_table("hero_sku_plans")


def downgrade():
    op.create_table(
        "hero_sku_plans",
        sa.Column(
            "id",
            sa.INTEGER(),
            server_default=sa.text("nextval('hero_sku_plans_id_seq'::regclass)"),
            autoincrement=True,
            nullable=False,
        ),
        sa.Column(
            "status",
            postgresql.ENUM(
                "DRAFT",
                "CONFIRMED",
                "COMPLETED",
                "PURCHASE_LIST_RAISED",
                "PR_RAISED",
                "TICKET_RAISED",
                name="heroskuplanstatusenum",
            ),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "created_at",
            postgresql.TIMESTAMP(timezone=True),
            autoincrement=False,
            nullable=True,
        ),
        sa.Column("created_by", sa.INTEGER(), autoincrement=False, nullable=True),
        sa.Column("name", sa.VARCHAR(length=100), autoincrement=False, nullable=False),
        sa.Column(
            "months",
            postgresql.JSON(astext_type=sa.Text()),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "revisions",
            postgresql.JSON(astext_type=sa.Text()),
            autoincrement=False,
            nullable=True,
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name="hero_sku_plans_created_by_fkey",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="hero_sku_plans_pkey"),
        postgresql_ignore_search_path=False,
    )
    with op.batch_alter_table("hero_sku_plans", schema=None) as batch_op:
        batch_op.create_index("ix_hero_sku_plans_status", ["status"], unique=False)
        batch_op.create_index("ix_hero_sku_plans_name", ["name"], unique=False)

    with op.batch_alter_table("hero_sku_allocation_logs", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("document_id", sa.INTEGER(), autoincrement=False, nullable=True)
        )
        batch_op.add_column(
            sa.Column(
                "document_type",
                postgresql.ENUM(
                    "PR", "TICKET", "PURCHASE_LIST", name="herodocumenttypeenum"
                ),
                autoincrement=False,
                nullable=True,
            )
        )
        batch_op.add_column(
            sa.Column("plan_id", sa.INTEGER(), autoincrement=False, nullable=True)
        )
        batch_op.create_foreign_key(
            "hero_sku_allocation_logs_plan_id_fkey",
            "hero_sku_plans",
            ["plan_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch_op.create_index(
            "ix_hero_sku_allocation_logs_plan_id", ["plan_id"], unique=False
        )
        batch_op.create_index(
            "ix_hero_sku_allocation_logs_document_type", ["document_type"], unique=False
        )
        batch_op.create_index(
            "ix_hero_sku_allocation_logs_document_id", ["document_id"], unique=False
        )

    op.create_table(
        "hero_sku_plan_items",
        sa.Column("id", sa.INTEGER(), autoincrement=True, nullable=False),
        sa.Column("plan_id", sa.INTEGER(), autoincrement=False, nullable=False),
        sa.Column("sku", sa.VARCHAR(length=50), autoincrement=False, nullable=False),
        sa.Column(
            "net_required_qty",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "planned_qty",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "status",
            postgresql.ENUM("PLANNED", "DOCS_RAISED", name="heroskuplanitemstatusenum"),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "created_at",
            postgresql.TIMESTAMP(timezone=True),
            autoincrement=False,
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            postgresql.TIMESTAMP(timezone=True),
            autoincrement=False,
            nullable=True,
        ),
        sa.Column(
            "snapshot_available_stock",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_open_po_qty",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_pr_pending_qty",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_prior_target_deduction",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_ticket_requested_qty",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_ticket_completion_qty",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_total_target",
            sa.DOUBLE_PRECISION(precision=53),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column(
            "snapshot_in_assemble_qty",
            sa.DOUBLE_PRECISION(precision=53),
            server_default=sa.text("'0'::double precision"),
            autoincrement=False,
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["hero_sku_plans.id"],
            name="hero_sku_plan_items_plan_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["sku"],
            ["products.sku"],
            name="hero_sku_plan_items_sku_fkey",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="hero_sku_plan_items_pkey"),
        sa.UniqueConstraint("plan_id", "sku", name="unique_hero_sku_plan_item_sku"),
    )
    with op.batch_alter_table("hero_sku_plan_items", schema=None) as batch_op:
        batch_op.create_index("ix_hero_sku_plan_items_status", ["status"], unique=False)
        batch_op.create_index("ix_hero_sku_plan_items_sku", ["sku"], unique=False)
        batch_op.create_index(
            "ix_hero_sku_plan_items_plan_id", ["plan_id"], unique=False
        )

    op.create_table(
        "hero_sku_plan_documents",
        sa.Column("id", sa.INTEGER(), autoincrement=True, nullable=False),
        sa.Column("plan_id", sa.INTEGER(), autoincrement=False, nullable=False),
        sa.Column(
            "document_type",
            postgresql.ENUM(
                "PR", "TICKET", "PURCHASE_LIST", name="herodocumenttypeenum"
            ),
            autoincrement=False,
            nullable=False,
        ),
        sa.Column("document_id", sa.INTEGER(), autoincrement=False, nullable=False),
        sa.Column(
            "created_at",
            postgresql.TIMESTAMP(timezone=True),
            autoincrement=False,
            nullable=True,
        ),
        sa.Column("created_by", sa.INTEGER(), autoincrement=False, nullable=True),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name="hero_sku_plan_documents_created_by_fkey",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["hero_sku_plans.id"],
            name="hero_sku_plan_documents_plan_id_fkey",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="hero_sku_plan_documents_pkey"),
    )
    with op.batch_alter_table("hero_sku_plan_documents", schema=None) as batch_op:
        batch_op.create_index(
            "ix_hero_sku_plan_documents_plan_id", ["plan_id"], unique=False
        )
