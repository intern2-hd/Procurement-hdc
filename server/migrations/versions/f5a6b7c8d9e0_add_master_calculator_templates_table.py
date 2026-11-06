"""add master calculator templates table

Revision ID: f5a6b7c8d9e0
Revises: e3f4a5b6c7d8
Create Date: 2026-11-06 11:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import table, column
import json


# revision identifiers, used by Alembic.
revision = 'f5a6b7c8d9e0'
down_revision = 'e3f4a5b6c7d8'
branch_labels = None
depends_on = None


def upgrade():
    templates_table = op.create_table(
        'master_calculator_templates',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('template_type', sa.String(length=100), nullable=False, server_default='margin_calculator'),
        sa.Column('channel', sa.String(length=100), nullable=True),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='Draft'),
        sa.Column('rows', sa.JSON(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('created_by', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_by', sa.Integer(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['created_by'], ['users.id'], ),
        sa.ForeignKeyConstraint(['updated_by'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_master_calculator_templates_template_type'), 'master_calculator_templates', ['template_type'], unique=False)
    op.create_index(op.f('ix_master_calculator_templates_status'), 'master_calculator_templates', ['status'], unique=False)

    # Seed Default Hamleys and Blinkit Published Templates
    hamleys_rows = [
        {"id": "r1", "name": "MRP", "type": "value", "value": "1800.0"},
        {"id": "r2", "name": "Discount", "type": "pct", "value": "0"},
        {"id": "r3", "name": "SP / Customer purchase price at Hamleys", "type": "calc", "formula": "#r1# - ( #r1# * #r2# )", "fmt": "num"},
        {"id": "r4", "name": "GST % that Hamleys will pay to govt", "type": "pct", "value": "18"},
        {"id": "r5", "name": "GST that Hamleys will pay", "type": "calc", "formula": "#r3# - ( #r3# / ( 1 + #r4# ) )", "fmt": "num"},
        {"id": "r6", "name": "Selling price for Hamleys", "type": "calc", "formula": "#r3# - #r5#", "fmt": "num"},
        {"id": "r7", "name": "Hamleys % Margin on SP", "type": "pct", "value": "51"},
        {"id": "r8", "name": "Margin on SP that Hamleys takes", "type": "calc", "formula": "#r3# * #r7#", "fmt": "num"},
        {"id": "r9", "name": "Additional charges of GST that Hamleys charges from HDC", "type": "calc", "formula": "#r5#", "fmt": "num"},
        {"id": "r10", "name": "Total charges that Hamleys takes from HDC", "type": "calc", "formula": "#r8# + #r9#", "fmt": "num"}
    ]

    blinkit_rows = [
        {"id": "s1", "name": "1. Retail Pricing & App SP", "type": "section"},
        {"id": "r1", "name": "MRP (Maximum Retail Price)", "type": "value", "value": "499.0"},
        {"id": "r2", "name": "Customer Discount % on Blinkit App", "type": "pct", "value": "10"},
        {"id": "r3", "name": "Customer Purchase / App SP", "type": "calc", "formula": "#r1# - ( #r1# * #r2# )", "fmt": "num"},
        {"id": "r4", "name": "GST Rate Applicable (%)", "type": "pct", "value": "18"},
        {"id": "r5", "name": "Base Customer SP Excl. GST", "type": "calc", "formula": "#r3# / ( 1 + #r4# )", "fmt": "num"},
        {"id": "r6", "name": "Customer GST Component", "type": "calc", "formula": "#r3# - #r5#", "fmt": "num"},
        {"id": "s2", "name": "2. Blinkit Commission & Deductions", "type": "section"},
        {"id": "r7", "name": "Blinkit Take Rate / Base Commission %", "type": "pct", "value": "22"},
        {"id": "r8", "name": "Blinkit Commission Amount", "type": "calc", "formula": "#r5# * #r7#", "fmt": "num"},
        {"id": "r9", "name": "Fulfillment & Dark Store Handling Fee", "type": "value", "value": "25.0"},
        {"id": "r10", "name": "Total Blinkit Deductions (Excl GST)", "type": "calc", "formula": "#r8# + #r9#", "fmt": "num"},
        {"id": "r11", "name": "18% GST on Blinkit Deductions", "type": "calc", "formula": "#r10# * 0.18", "fmt": "num"},
        {"id": "r12", "name": "Total Deductions by Blinkit", "type": "calc", "formula": "#r10# + #r11#", "fmt": "num"},
        {"id": "s3", "name": "3. HDC Net Realization & Margin", "type": "section"},
        {"id": "r13", "name": "Net Payout from Blinkit per unit", "type": "calc", "formula": "#r3# - #r12#", "fmt": "num"},
        {"id": "r14", "name": "Cost of Production (COP) per unit", "type": "value", "value": "110.0"},
        {"id": "r15", "name": "Net Gross Margin per unit", "type": "calc", "formula": "#r13# - #r14#", "fmt": "num"},
        {"id": "r16", "name": "Net Gross Margin % on App SP", "type": "calc", "formula": "#r15# / #r3#", "fmt": "pct"}
    ]

    try:
        op.bulk_insert(
            templates_table,
            [
                {
                    'name': 'Hamleys Channel Margin',
                    'template_type': 'margin_calculator',
                    'channel': 'Hamleys',
                    'description': 'Standard Hamleys modern trade commission and ledger calculation template',
                    'status': 'Published',
                    'rows': hamleys_rows,
                    'is_active': True,
                },
                {
                    'name': 'Blinkit Quick Commerce Margin',
                    'template_type': 'margin_calculator',
                    'channel': 'Blinkit',
                    'description': 'Blinkit quick commerce 22% commission take rate and dark store fee margin model',
                    'status': 'Published',
                    'rows': blinkit_rows,
                    'is_active': True,
                }
            ]
        )
    except Exception as e:
        print(f"Warning: Could not seed master calculator templates: {e}")


def downgrade():
    op.drop_index(op.f('ix_master_calculator_templates_status'), table_name='master_calculator_templates')
    op.drop_index(op.f('ix_master_calculator_templates_template_type'), table_name='master_calculator_templates')
    op.drop_table('master_calculator_templates')
