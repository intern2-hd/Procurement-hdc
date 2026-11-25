from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.Project.Ticket import Ticket
from core.models.product import Product

class Transfer(db.Model):
    __tablename__ = "transfers"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    status = db.Column(db.String(50), default="Draft", nullable=False) # Draft, Sent, Completed, Cancelled
    
    # Audit fields
    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    sent_at = db.Column(db.DateTime(timezone=True), nullable=True)
    completed_at = db.Column(db.DateTime(timezone=True), nullable=True)

    is_final = db.Column(db.Boolean, default=False, nullable=False)
    remarks = db.Column(db.String(1000), nullable=True)

    # Vinculum Stock Adjustment Tracking
    vinculum_batch_id = db.Column(db.String(100), nullable=True)
    vinculum_updated_at = db.Column(db.DateTime(timezone=True), nullable=True)
    vinculum_updated_by = db.Column(db.String(150), nullable=True)
    
    # Relationships
    creator = db.relationship("User", foreign_keys=[created_by])
    updater = db.relationship("User", foreign_keys=[updated_by])
    transfer_tickets = db.relationship("TransferTicket", backref="transfer", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Transfer {self.id} | Status: {self.status}>"


class TransferTicket(db.Model):
    __tablename__ = "transfer_tickets"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    transfer_id = db.Column(
        db.Integer, db.ForeignKey("transfers.id", ondelete="CASCADE"), nullable=False
    )
    ticket_id = db.Column(
        db.Integer, db.ForeignKey("tickets.project_id"), nullable=False
    )

    # JSON to store transfer-specific quantities:
    # { "sku_id_1": { "sent_qty": 5, "received_qty": 0, "bin": "" } }
    skus_payload = db.Column(db.JSON, nullable=True, default={})

    ticket = db.relationship("Ticket")

    def __repr__(self):
        return f"<TransferTicket {self.id} | Transfer: {self.transfer_id} | Ticket: {self.ticket_id}>"
