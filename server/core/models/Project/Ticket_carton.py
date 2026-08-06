from core import db
from core.libs import helpers
from core.models.user.user import User

class TicketCarton(db.Model):
    __tablename__ = "ticket_cartons"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(
        db.Integer, db.ForeignKey("tickets.project_id"), nullable=False, index=True
    )
    barcode = db.Column(db.String(250), unique=True, nullable=False, index=True)
    
    is_scanned = db.Column(db.Boolean, default=False, nullable=False)
    scanned_at = db.Column(db.DateTime(timezone=True), nullable=True)
    scanned_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    
    created_at = db.Column(db.DateTime(timezone=True), default=helpers.get_ist_now, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    
    ticket = db.relationship("Ticket", backref="cartons")
    creator = db.relationship("User", foreign_keys=[created_by])
    scanner = db.relationship("User", foreign_keys=[scanned_by])
    
    def __repr__(self):
        return f"<TicketCarton {self.id} | Barcode: {self.barcode}>"
