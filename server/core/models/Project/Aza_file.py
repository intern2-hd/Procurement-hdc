from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.Project.States import State

class AzaFile(db.Model):
    __tablename__ = "aza_files"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Linking to your central ticket system
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False)

    uploaded_po_url = db.Column(db.String(500), nullable=True)
    original_filename = db.Column(db.String(300), nullable=True)

    uploaded_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    uploaded_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)

    generated_excel_url = db.Column(db.String(500), nullable=True)
    generated_excel_filename = db.Column(db.String(200), nullable=True)

    is_dispatched_approved = db.Column(db.Boolean, default=False, nullable=True)
    dispatched_approved_at = db.Column(db.DateTime, nullable=True)
    dispatched_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)

    po_number = db.Column(db.String(100), nullable=True)
    ship_address = db.Column(db.Text, nullable=True)
    ship_city = db.Column(db.String(200), nullable=True)
    ship_pincode = db.Column(db.String(10), nullable=True)
    ship_state_id = db.Column(db.Integer, db.ForeignKey(State.id), nullable=True)

    total_amount = db.Column(db.Float, nullable=True)
    gst_no = db.Column(db.String(50), nullable=True)
    awb_no = db.Column(db.String(100), nullable=True)

    # Relationships
    ticket = db.relationship("Ticket", backref="aza_files")
    user = db.relationship("User", foreign_keys=[uploaded_by])
    approver = db.relationship("User", foreign_keys=[dispatched_approved_by])
    ship_state = db.relationship("State", foreign_keys=[ship_state_id])
    
    items = db.relationship(
        "AzaFileItem",
        backref="file",
        cascade="all, delete-orphan",
        lazy="dynamic"
    )

class AzaFileItem(db.Model):
    __tablename__ = "aza_file_items"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    file_id = db.Column(db.Integer, db.ForeignKey("aza_files.id"), nullable=False)

    # DESIGNER CODE extracted from PO
    sku_id = db.Column(db.String(100), nullable=True)

    # PRODUCT ID extracted from PO (Aza Fashion's own product code, stored as raw string)
    product_id = db.Column(db.String(100), nullable=True)

    total_quantity = db.Column(db.Float, nullable=True)
    cost = db.Column(db.Float, nullable=True)
