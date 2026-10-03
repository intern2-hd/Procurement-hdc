from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product


class TicketSku(db.Model):
    __tablename__ = "ticket_skus"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(
        db.Integer, db.ForeignKey("tickets.project_id"), nullable=False
    )
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    qty = db.Column(db.Integer, nullable=False)
    sent_qty = db.Column(db.Integer, nullable=True, default=0)
    completion_qty = db.Column(db.Integer, nullable=True)
    uom = db.Column(db.String(50), nullable=True)  # optional, can copy from SKU

    sent_qty_added_at = db.Column(db.DateTime(timezone=True), nullable=True)

    completion_qty_added_at = db.Column(db.DateTime(timezone=True), nullable=True)

    sent_history = db.Column(db.JSON, nullable=True)

    completion_history = db.Column(db.JSON, nullable=True)

    product_tally_voucher_no = db.Column(db.String(250), nullable=True)


    ticket = db.relationship("Ticket", backref="skus")
    sku = db.relationship("Product")


class TicketSkuPackaging(db.Model):
    __tablename__ = "ticket_sku_packaging"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Link to the specific SKU row in the ticket
    ticket_sku_id = db.Column(
        db.Integer,
        db.ForeignKey("ticket_skus.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # The packaging SKU (from products table where type='packaging')
    packaging_sku_id = db.Column(
        db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )

    # The "Rule" at the time of ticket processing
    # (Copied from the master ProductPackaging table)
    standard_qty = db.Column(db.Float, nullable=False, default=0.0)

    # Total required = (standard_qty * TicketSku.qty)
    total_required_qty = db.Column(db.Float, nullable=False, default=0.0)

    # What has been physically packed/issued
    issued_qty = db.Column(db.Float, nullable=False, default=0.0)

    added_on = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now)

    # Relationships
    ticket_sku = db.relationship(
        "TicketSku", backref=db.backref("packaging_items", cascade="all, delete-orphan")
    )
    packaging_product = db.relationship("Product")

    __table_args__ = (
        db.UniqueConstraint(
            "ticket_sku_id", "packaging_sku_id", name="unique_ticket_sku_packaging_item"
        ),
    )

    def __repr__(self):
        return f"<TicketSkuPackaging {self.id} | TicketSku: {self.ticket_sku_id} | SKU: {self.packaging_sku_id}>"


