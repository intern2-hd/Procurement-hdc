from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy import text, UniqueConstraint, Index
from core import db


class ProductDailyMetrics(db.Model):
    __tablename__ = "product_daily_metrics"

    id = db.Column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
        index=True,
    )
    product_id = db.Column(
        db.BigInteger, db.ForeignKey("products.id"), nullable=False, index=True
    )
    date = db.Column(db.Date, nullable=False, index=True)
    available_stock = db.Column(db.Integer, nullable=False, index=True)
    min_stock = db.Column(db.Integer, nullable=False, index=True)
    max_stock = db.Column(db.Integer, nullable=False, index=True)
    sales_rate = db.Column(db.Numeric(10, 2), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), server_default=text("now()"))
    __table_args__ = (
        UniqueConstraint("product_id", "date", name="uq_product_date"),
        Index("product_date_idx", "product_id", "date"),
    )

    def __repr__(self):
        return f"<ProductDailyMetrics {self.product_id} on {self.date}>"
