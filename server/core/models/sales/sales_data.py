from core import db
from core.libs import helpers

# from core.models.whatever import Whatever  # Import other models if needed
from sqlalchemy import text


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
