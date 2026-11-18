"""add task_type to npd_tasks and reference_images to creative_briefs

Revision ID: b1c2d3e4f5a6
Revises: c60a920c5b6b
Create Date: 2026-11-17 13:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b1c2d3e4f5a6'
down_revision = 'c60a920c5b6b'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Add task_type to npd_tasks
    op.add_column(
        'npd_tasks',
        sa.Column('task_type', sa.String(length=50), server_default='General', nullable=False)
    )
    op.create_index(
        op.f('ix_npd_tasks_task_type'),
        'npd_tasks',
        ['task_type'],
        unique=False
    )

    # 2. Add reference_images to creative_briefs
    op.add_column(
        'creative_briefs',
        sa.Column('reference_images', sa.JSON(), server_default='[]', nullable=True)
    )

    # 3. Backfill task_type for standard NPD tasks
    op.execute("""
        UPDATE npd_tasks
        SET task_type = 'Creative'
        WHERE task_details ILIKE '%creative%' OR task_details ILIKE '%moodboard%' OR task_details ILIKE '%artwork%';
    """)
    op.execute("""
        UPDATE npd_tasks
        SET task_type = 'Procurement'
        WHERE task_details ILIKE '%procurement%' OR task_details ILIKE '%sourcing%' OR task_details ILIKE '%costing%';
    """)
    op.execute("""
        UPDATE npd_tasks
        SET task_type = 'Production'
        WHERE task_details ILIKE '%development%' OR task_details ILIKE '%formulation%' OR task_details ILIKE '%sample making%' OR task_details ILIKE '%qc%' OR task_details ILIKE '%quality%';
    """)
    op.execute("""
        UPDATE npd_tasks
        SET task_type = 'Marketing'
        WHERE task_details ILIKE '%sku%' OR task_details ILIKE '%barcode%' OR task_details ILIKE '%photography%' OR task_details ILIKE '%cataloging%' OR task_details ILIKE '%pdp%';
    """)


def downgrade():
    op.drop_column('creative_briefs', 'reference_images')
    op.drop_index(op.f('ix_npd_tasks_task_type'), table_name='npd_tasks')
    op.drop_column('npd_tasks', 'task_type')

