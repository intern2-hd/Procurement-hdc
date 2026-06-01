from core import db
from core.libs import helpers

# from core.models.whatever import Whatever  # Import other models if needed
from sqlalchemy import text, distinct, desc


class SalesData(db.Model):
    __tablename__ = "sales_data"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    order_no = db.Column(db.Text, nullable=False, index=True)
    channel_name = db.Column(db.Text, nullable=False)
    order_date = db.Column(db.Date, nullable=False, index=True)
    item_code = db.Column(db.Text, nullable=False, index=True)
    order_quantity = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    __table_args__ = (
        db.UniqueConstraint(
            "channel_name",
            "order_date",
            "item_code",
            "order_quantity",
            "order_no",
            name="unique_sales_data",
        ),
    )

    # Relationships to other tables (e.g., Product) - adjust as needed
    # product = db.relationship("Product")  # Assuming a Product model exists and is related to item_code

    @classmethod
    def get_by_id(cls, _id):
        """Retrieves SalesData by its id."""
        return cls.query.filter(cls.id == _id).first()

    @classmethod
    def get_all(cls):
        """Retrieves all SalesData entries."""
        return cls.query.all()

    # Add other methods as needed (e.g., filter, etc.)


class TopSalesData(db.Model):
    __tablename__ = "top_sales_data"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    metric_date = db.Column(db.Date, nullable=False, index=True)
    channel_name = db.Column(db.Text, index=True)
    product_id = db.Column(db.Text, index=True)  # SKU
    product_name = db.Column(db.Text)
    qty_yesterday = db.Column(db.Integer, default=0)
    sale_amount_yesterday = db.Column(db.Float, default=0.0)
    qty_last7d = db.Column(db.Integer, default=0)
    sale_amount_last7d = db.Column(db.Float, default=0.0)
    qty_last30d = db.Column(db.Integer, default=0)
    sale_amount_last30d = db.Column(db.Float, default=0.0)
    category = db.Column(db.Text)
    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    __table_args__ = (
        db.UniqueConstraint(
            "metric_date",
            "channel_name",
            "product_id",
            name="unique_top_sales_day",
        ),
    )

    @classmethod
    def get_available_dates(cls, limit=30):
        """
        Returns distinct metric dates (latest first).
        Used to power the single date dropdown in frontend.
        """
        return (
            db.session.query(distinct(cls.metric_date))
            .order_by(desc(cls.metric_date))
            .limit(limit)
            .all()
        )


class ProductMTDSales(db.Model):
    __tablename__ = "product_mtd_sales"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    sku = db.Column(
        db.String(50), db.ForeignKey("products.sku"), nullable=False, index=True
    )
    channel_name = db.Column(db.String(100), nullable=False, index=True)
    month = db.Column(
        db.String(7), nullable=False, index=True
    )  # "YYYY-MM" format, e.g. "2026-06"

    qty_mtd = db.Column(db.Float, default=0.0)
    sale_amount_mtd = db.Column(db.Float, default=0.0)
    target_qty = db.Column(db.Float, default=0.0, server_default="0.0")
    target_amount = db.Column(db.Float, default=0.0)  # Target is kept here

    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    __table_args__ = (
        db.UniqueConstraint(
            "sku", "channel_name", "month", name="unique_sku_channel_month_mtd"
        ),
    )

    @classmethod
    def upsert_mtd(cls, sku, channel, month, qty, amount):
        """
        Logic for Upsert:
        If SKU+Channel+Month exists, update QTY and Amount.
        If not, insert new with Target = 0.
        """
        existing = cls.query.filter_by(
            sku=sku, channel_name=channel, month=month
        ).first()
        if existing:
            existing.qty_mtd = qty
            existing.sale_amount_mtd = amount
        else:
            new_entry = cls(
                sku=sku,
                channel_name=channel,
                month=month,
                qty_mtd=qty,
                sale_amount_mtd=amount,
                target_amount=0.0,
            )
            db.session.add(new_entry)


class ChannelKPIData(db.Model):
    __tablename__ = "channel_kpi_data"

    id = db.Column(db.BigInteger, primary_key=True, autoincrement=True)
    metric_date = db.Column(db.Date, nullable=False, index=True)
    channel_name = db.Column(db.Text, nullable=False, index=True)

    # Financial Metrics
    gmv = db.Column(db.Float, default=0.0)
    sale_amount = db.Column(db.Float, default=0.0)  # Net sales
    aov = db.Column(db.Float, default=0.0)  # Average Order Value
    asp = db.Column(db.Float, default=0.0)  # Average Selling Price

    # Quantity Metrics
    units_sold = db.Column(db.Integer, default=0)
    total_orders = db.Column(db.Integer, default=0)
    basket_size = db.Column(db.Float, default=0.0)

    # Marketing Metrics
    marketing_spend = db.Column(db.Float, default=0.0)
    marketing_orders = db.Column(db.Integer, default=0)
    marketing_revenue = db.Column(db.Float, default=0.0)
    roas = db.Column(db.Float, default=0.0)

    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    __table_args__ = (
        db.UniqueConstraint(
            "metric_date",
            "channel_name",
            name="unique_channel_kpi_day",
        ),
    )

    @classmethod
    def get_by_channel(cls, channel):
        return cls.query.filter_by(channel_name=channel).first()
