from core import db

class TicketCartonItem(db.Model):
    __tablename__ = "ticket_carton_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    carton_id = db.Column(
        db.Integer,
        db.ForeignKey("ticket_cartons.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    ticket_sku_id = db.Column(
        db.Integer,
        db.ForeignKey("ticket_skus.id"),
        nullable=False,
        index=True,
    )
    qty = db.Column(db.Integer, nullable=False, default=0)

    carton = db.relationship("TicketCarton", backref=db.backref("items", cascade="all, delete-orphan"))
    ticket_sku = db.relationship("TicketSku")

    def __repr__(self):
        return f"<TicketCartonItem {self.id} | Carton: {self.carton_id} | SKU: {self.ticket_sku_id} | Qty: {self.qty}>"
