from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy import text, UniqueConstraint
from core import db


class ProductDailyMetrics(db.Model):
    __tablename__ = "product_daily_metrics"

    id = db.Column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    product_id = db.Column(db.BigInteger, db.ForeignKey("products.id"), nullable=False)
    date = db.Column(db.Date, nullable=False)
    available_stock = db.Column(db.Integer, nullable=False)
    min_stock = db.Column(db.Integer, nullable=False)
    max_stock = db.Column(db.Integer, nullable=False)
    sales_rate = db.Column(db.Numeric(10, 2), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), server_default=text("now()"))
    __table_args__ = (UniqueConstraint("product_id", "date", name="uq_product_date"),)

    def __repr__(self):
        return f"<ProductDailyMetrics {self.product_id} on {self.date}>"
