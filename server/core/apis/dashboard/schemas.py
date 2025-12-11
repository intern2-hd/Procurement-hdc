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
    image_url = fields.String(allow_none=True)
    value = fields.Str()
    utilization = fields.Str()
    owner_name = fields.Str()
    collection_name = fields.Str()
    average_run_rate = fields.Float()  # The calculated 30-day average
    daily_metrics = fields.Raw()
    highest_daily_run_rate = fields.Float(allow_none=True)
    highest_daily_run_rate_date = fields.Str(allow_none=True)
    category_code = fields.Str(allow_none=True)
    subcategory_code = fields.Str(allow_none=True)
    procurement_types = fields.List(fields.Str(), allow_none=True)
    live_available_stock = fields.Integer()


inventory_dashboard_list_schema = InventoryDashboardSchema(many=True)


class ScorecardSchema(ma.Schema):
    score_percentage = fields.Float()
    ticks = fields.Int()
    exclamations = fields.Int()
    crosses = fields.Int()
    zeros = fields.Int()
    total_metrics = fields.Int()


# This is the main schema for the entire scorecard API response
class InventoryScorecardResponseSchema(ma.Schema):
    one_day_scorecard = fields.Nested(ScorecardSchema)
    seven_day_scorecard = fields.Nested(ScorecardSchema)
    thirty_day_scorecard = fields.Nested(ScorecardSchema)


# We create an instance of the new schema to use in our view
inventory_scorecard_schema = InventoryScorecardResponseSchema()


class DailySalesMetricSchema(ma.Schema):
    date = fields.Date()
    total_quantity = fields.Int()


class SalesDashboardSchema(ma.Schema):
    id = fields.Int()
    sku = fields.Str()
    image_url = fields.String(allow_none=True)
    value = fields.Str()
    utilization = fields.Str()
    owner_name = fields.Str()
    collection_name = fields.Str()
    channel = fields.Str()  # NEW
    daily_metrics = fields.Nested(DailySalesMetricSchema, many=True)


sales_dashboard_list_schema = SalesDashboardSchema(many=True)
