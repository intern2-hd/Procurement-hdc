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

    ticket = db.relationship("Ticket", backref="skus")
    sku = db.relationship("Product")
