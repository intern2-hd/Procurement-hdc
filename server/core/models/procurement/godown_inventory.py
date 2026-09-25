from core import db
from core.libs import helpers


class GodownInventory(db.Model):
    __tablename__ = "godown_inventory"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    location = db.Column(db.String(255), nullable=False, index=True)
    product_id = db.Column(
        db.Integer,
        db.ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    qty = db.Column(db.Float, nullable=False, default=0.0)
    uom = db.Column(db.String(50), nullable=True)
    last_tally_updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        nullable=False,
    )

    # Relationships
    product = db.relationship(
        "Product",
        foreign_keys=[product_id],
        backref=db.backref("godown_inventories", cascade="all, delete-orphan", lazy="dynamic"),
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieve godown inventory row by ID."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_location(cls, location: str):
        """Retrieve all inventory records for a given godown location."""
        return cls.query.filter(cls.location.ilike(location)).all()

    @classmethod
    def get_all(cls):
        """Retrieve all godown inventory records."""
        return cls.query.all()
