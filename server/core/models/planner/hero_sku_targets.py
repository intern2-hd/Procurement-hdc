from core import db
from core.libs import helpers


HERO_CHANNELS = [
    "Shopify",
    "Blinkit",
    "Amazon UAE",
    "Nykaa",
    "Nykaa Fashion",
    "Myntraa",
    "AJIODS",
    "Amazon.in",
    "Flipkart",
    "Offline Orders",
]


class HeroSKUTarget(db.Model):
    """
    Stores month-wise, channel-wise target quantities for Hero SKUs.
    This is the source of truth for Hero SKU planning.
    On save, the product_mtd_sales table is also upserted with the same targets.
    """

    __tablename__ = "hero_sku_targets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    sku = db.Column(
        db.String(50),
        db.ForeignKey("products.sku", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    channel_name = db.Column(db.String(100), nullable=False, index=True)
    month = db.Column(
        db.String(7), nullable=False, index=True
    )  # "YYYY-MM" format, e.g. "2026-06"
    target_qty = db.Column(db.Float, nullable=False, default=0.0)

    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
    )

    # Relationship back to product for easy ASP access
    product = db.relationship(
        "Product", foreign_keys=[sku], primaryjoin="HeroSKUTarget.sku == Product.sku"
    )

    __table_args__ = (
        db.UniqueConstraint(
            "sku", "channel_name", "month", name="unique_hero_sku_channel_month"
        ),
    )
