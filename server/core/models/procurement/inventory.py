from core import db
from core.libs import helpers


class Inventory(db.Model):
    __tablename__ = "inventory"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    sku = db.Column(db.String(100), nullable=False, index=True)
    total_quantity = db.Column(db.Float, nullable=False)
    total_value = db.Column(db.Float, nullable=True)

    quantity_30_days = db.Column(db.Float, nullable=True)
    value_30_days = db.Column(db.Float, nullable=True)

    quantity_30_60_days = db.Column(db.Float, nullable=True)
    value_30_60_days = db.Column(db.Float, nullable=True)

    quantity_60_90_days = db.Column(db.Float, nullable=True)
    value_60_90_days = db.Column(db.Float, nullable=True)

    quantity_90_180_days = db.Column(db.Float, nullable=True)
    value_90_180_days = db.Column(db.Float, nullable=True)

    quantity_180_365_days = db.Column(db.Float, nullable=True)
    value_180_365_days = db.Column(db.Float, nullable=True)

    quantity_365_days = db.Column(db.Float, nullable=True)
    value_365_days = db.Column(db.Float, nullable=True)

    quantity_negative_stock = db.Column(db.Float, nullable=True)

    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=True,
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves  the Inventory from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_sku(cls, sku):
        """Retrieves the Inventory from its Sku."""
        return cls.query.filter(cls.sku == sku).first()

    @classmethod
    def get_by_skus(cls, skus: list[str]):
        """Retrieves all inventory rows matching the given SKUs."""
        if not skus:
            return []
        return cls.query.filter(cls.sku.in_(skus)).all()

    @classmethod
    def get_all(cls):
        return cls.query.all()
