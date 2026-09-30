"""add daily worker task allocation models

Revision ID: f1a89c3d4e56
Revises: e4c891a27b3d
Create Date: 2026-09-28 17:00:00.000000

"""

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f1a89c3d4e56'
down_revision = 'e4c891a27b3d'
branch_labels = None
depends_on = None


def upgrade():
    # 1. worker_work_types
    op.create_table(
        'worker_work_types',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('code', sa.String(length=50), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('code'),
    )
    op.create_index('ix_worker_work_types_code', 'worker_work_types', ['code'], unique=True)

    # 2. daily_tasks
    op.create_table(
        'daily_tasks',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('task_no', sa.String(length=50), nullable=False),
        sa.Column('date', sa.Date(), nullable=False),
        sa.Column('task_name', sa.String(length=200), nullable=False),
        sa.Column('ticket_id', sa.Integer(), nullable=False),
        sa.Column('work_type_id', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='ASSIGNED', nullable=False),
        sa.Column('created_by', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('approved_by', sa.Integer(), nullable=True),
        sa.Column('approved_at', sa.DateTime(), nullable=True),
        sa.Column('rejection_remarks', sa.Text(), nullable=True),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['ticket_id'], ['tickets.project_id']),
        sa.ForeignKeyConstraint(['work_type_id'], ['worker_work_types.id']),
        sa.ForeignKeyConstraint(['created_by'], ['users.id']),
        sa.ForeignKeyConstraint(['approved_by'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('task_no'),
    )
    op.create_index('ix_daily_tasks_task_no', 'daily_tasks', ['task_no'], unique=True)
    op.create_index('ix_daily_tasks_date', 'daily_tasks', ['date'], unique=False)
    op.create_index('ix_daily_tasks_ticket_id', 'daily_tasks', ['ticket_id'], unique=False)
    op.create_index('ix_daily_tasks_work_type_id', 'daily_tasks', ['work_type_id'], unique=False)
    op.create_index('ix_daily_tasks_status', 'daily_tasks', ['status'], unique=False)

    # 3. daily_task_skus
    op.create_table(
        'daily_task_skus',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('daily_task_id', sa.Integer(), nullable=False),
        sa.Column('sku_id', sa.Integer(), nullable=False),
        sa.Column('planned_qty', sa.Integer(), nullable=False),
        sa.Column('completed_qty', sa.Integer(), server_default='0', nullable=False),
        sa.Column('status', sa.String(length=50), server_default='PENDING', nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['daily_task_id'], ['daily_tasks.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['sku_id'], ['products.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_daily_task_skus_daily_task_id', 'daily_task_skus', ['daily_task_id'], unique=False)
    op.create_index('ix_daily_task_skus_sku_id', 'daily_task_skus', ['sku_id'], unique=False)

    # 4. task_worker_groups
    op.create_table(
        'task_worker_groups',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('daily_task_id', sa.Integer(), nullable=False),
        sa.Column('group_name', sa.String(length=100), nullable=False),
        sa.Column('leader_worker_id', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='ASSIGNED', nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('duration_seconds', sa.Integer(), nullable=True),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['daily_task_id'], ['daily_tasks.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['leader_worker_id'], ['workers.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_task_worker_groups_daily_task_id', 'task_worker_groups', ['daily_task_id'], unique=False)
    op.create_index('ix_task_worker_groups_leader_worker_id', 'task_worker_groups', ['leader_worker_id'], unique=False)

    # 5. task_group_workers
    op.create_table(
        'task_group_workers',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('task_worker_group_id', sa.Integer(), nullable=False),
        sa.Column('worker_id', sa.Integer(), nullable=False),
        sa.Column('is_leader', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('joined_at', sa.DateTime(), nullable=False),
        sa.Column('left_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['task_worker_group_id'], ['task_worker_groups.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['worker_id'], ['workers.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_task_group_workers_task_worker_group_id', 'task_group_workers', ['task_worker_group_id'], unique=False)
    op.create_index('ix_task_group_workers_worker_id', 'task_group_workers', ['worker_id'], unique=False)

    # 6. task_group_skus
    op.create_table(
        'task_group_skus',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('task_worker_group_id', sa.Integer(), nullable=False),
        sa.Column('daily_task_sku_id', sa.Integer(), nullable=False),
        sa.Column('planned_qty', sa.Integer(), nullable=False),
        sa.Column('completed_qty', sa.Integer(), server_default='0', nullable=False),
        sa.Column('started_at', sa.DateTime(), nullable=True),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['task_worker_group_id'], ['task_worker_groups.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['daily_task_sku_id'], ['daily_task_skus.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_task_group_skus_task_worker_group_id', 'task_group_skus', ['task_worker_group_id'], unique=False)
    op.create_index('ix_task_group_skus_daily_task_sku_id', 'task_group_skus', ['daily_task_sku_id'], unique=False)

    # 7. daily_task_activity_logs
    op.create_table(
        'daily_task_activity_logs',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('task_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('worker_id', sa.Integer(), nullable=True),
        sa.Column('actor_name', sa.String(length=150), nullable=True),
        sa.Column('event_type', sa.String(length=100), nullable=False),
        sa.Column('timestamp', sa.DateTime(), nullable=False),
        sa.Column('old_status', sa.String(length=50), nullable=True),
        sa.Column('new_status', sa.String(length=50), nullable=True),
        sa.Column('remarks', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['task_id'], ['daily_tasks.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.ForeignKeyConstraint(['worker_id'], ['workers.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_daily_task_activity_logs_task_id', 'daily_task_activity_logs', ['task_id'], unique=False)


def downgrade():
    op.drop_table('daily_task_activity_logs')
    op.drop_table('task_group_skus')
    op.drop_table('task_group_workers')
    op.drop_table('task_worker_groups')
    op.drop_table('daily_task_skus')
    op.drop_table('daily_tasks')
    op.drop_table('worker_work_types')
