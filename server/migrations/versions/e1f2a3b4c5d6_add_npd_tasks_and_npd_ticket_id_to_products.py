"""add npd_tasks, npd_task_remarks and npd_ticket_id to products and ticket_notifications

Revision ID: e1f2a3b4c5d6
Revises: d8e9f1a2b3c4
Create Date: 2026-10-31 12:45:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e1f2a3b4c5d6'
down_revision = 'd8e9f1a2b3c4'
branch_labels = None
depends_on = None


def upgrade():
    # 1. Add npd_ticket_id to products
    with op.batch_alter_table('products', schema=None) as batch_op:
        batch_op.add_column(sa.Column('npd_ticket_id', sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f('ix_products_npd_ticket_id'), ['npd_ticket_id'], unique=False)
        batch_op.create_foreign_key('fk_products_npd_ticket_id', 'npd_tickets', ['npd_ticket_id'], ['id'], ondelete='SET NULL')

    # 2. Add npd_ticket_id to ticket_notifications
    with op.batch_alter_table('ticket_notifications', schema=None) as batch_op:
        batch_op.add_column(sa.Column('npd_ticket_id', sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f('ix_ticket_notifications_npd_ticket_id'), ['npd_ticket_id'], unique=False)
        batch_op.create_foreign_key('fk_ticket_notifications_npd_ticket_id', 'npd_tickets', ['npd_ticket_id'], ['id'], ondelete='SET NULL')

    # 3. Create npd_tasks table
    op.create_table(
        'npd_tasks',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('npd_ticket_id', sa.Integer(), nullable=False),
        sa.Column('task_details', sa.String(length=1000), nullable=False),
        sa.Column('owner_id', sa.Integer(), nullable=False),
        sa.Column('designated_manager_id', sa.Integer(), nullable=True),
        sa.Column('deadline', sa.Date(), nullable=False),
        sa.Column('revised_deadline', sa.Date(), nullable=True),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='Pending'),
        sa.Column('stage_order', sa.Integer(), nullable=True, server_default='1'),
        sa.Column('is_standard', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('completed_by', sa.Integer(), nullable=True),
        sa.Column('escalated_at', sa.DateTime(), nullable=True),
        sa.Column('created_by', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_by', sa.Integer(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['npd_ticket_id'], ['npd_tickets.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['owner_id'], ['users.id']),
        sa.ForeignKeyConstraint(['designated_manager_id'], ['users.id']),
        sa.ForeignKeyConstraint(['completed_by'], ['users.id']),
        sa.ForeignKeyConstraint(['created_by'], ['users.id']),
        sa.ForeignKeyConstraint(['updated_by'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_npd_tasks_npd_ticket_id'), 'npd_tasks', ['npd_ticket_id'], unique=False)
    op.create_index(op.f('ix_npd_tasks_owner_id'), 'npd_tasks', ['owner_id'], unique=False)
    op.create_index(op.f('ix_npd_tasks_status'), 'npd_tasks', ['status'], unique=False)

    # 4. Create npd_task_remarks table
    op.create_table(
        'npd_task_remarks',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('task_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('remark', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['task_id'], ['npd_tasks.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_npd_task_remarks_task_id'), 'npd_task_remarks', ['task_id'], unique=False)


def downgrade():
    op.drop_index(op.f('ix_npd_task_remarks_task_id'), table_name='npd_task_remarks')
    op.drop_table('npd_task_remarks')

    op.drop_index(op.f('ix_npd_tasks_status'), table_name='npd_tasks')
    op.drop_index(op.f('ix_npd_tasks_owner_id'), table_name='npd_tasks')
    op.drop_index(op.f('ix_npd_tasks_npd_ticket_id'), table_name='npd_tasks')
    op.drop_table('npd_tasks')

    with op.batch_alter_table('ticket_notifications', schema=None) as batch_op:
        batch_op.drop_constraint('fk_ticket_notifications_npd_ticket_id', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_ticket_notifications_npd_ticket_id'))
        batch_op.drop_column('npd_ticket_id')

    with op.batch_alter_table('products', schema=None) as batch_op:
        batch_op.drop_constraint('fk_products_npd_ticket_id', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_products_npd_ticket_id'))
        batch_op.drop_column('npd_ticket_id')
