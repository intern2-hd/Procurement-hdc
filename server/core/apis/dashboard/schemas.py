from core import ma
from marshmallow import fields


class DailyMetricSchema(ma.Schema):
    date = fields.Date()
    available_stock = fields.Int()
    min_stock = fields.Int()
    max_stock = fields.Int()
    sales_rate = fields.Decimal(as_string=True)


class InventoryDashboardSchema(ma.Schema):
    id = fields.Int()
    sku = fields.Str()
    value = fields.Str()
    utilization = fields.Str()
    owner_name = fields.Str()
    collection_name = fields.Str()
    average_run_rate = fields.Float()  # The calculated 30-day average
    daily_metrics = fields.Nested(DailyMetricSchema, many=True)


inventory_dashboard_list_schema = InventoryDashboardSchema(many=True)
