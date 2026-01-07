from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.Project.Hamleys_file import HamleysFile

class HamleysVinculumInvoice(db.Model):
    """Tracks the actual Invoice files uploaded for Hamleys projects"""
    __tablename__ = "hamleys_vinculum_invoices"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    # Link to the main Hamleys File record
    hamleys_file_id = db.Column(
        db.Integer, 
        db.ForeignKey("hamleys_files.id"), 
        nullable=False
    )

    # Invoice File storage info
    invoice_filename = db.Column(db.String(300), nullable=False)
    invoice_url = db.Column(db.String(500), nullable=False)
    invoice_onedrive_id = db.Column(db.String(200), nullable=True)

    # Audit info
    uploaded_at = db.Column(
        db.DateTime(), 
        default=helpers.get_ist_now, 
        nullable=False
    )
    uploaded_by = db.Column(
        db.Integer, 
        db.ForeignKey(User.id), 
        nullable=False
    )

    # Relationships
    hamleys_file = db.relationship("HamleysFile", backref="vinculum_invoices")
    user = db.relationship("User")



class HamleysVinculumInvoiceData(db.Model):
    """Stores data extracted from Hamleys Invoices for comparison with the PO"""
    __tablename__ = "hamleys_vinculum_invoice_data"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    vinculum_invoice_id = db.Column(
        db.Integer, 
        db.ForeignKey("hamleys_vinculum_invoices.id"), 
        nullable=False
    )

    # -------- fields to compare with HamleysFileItem --------
    # Using fields typical for Hamleys/Reliance Retail
    ro_number = db.Column(db.String(100), nullable=True) # Often the PO number
    store_code = db.Column(db.String(50), nullable=True)
    gst_no = db.Column(db.String(50), nullable=True)
    ship_address = db.Column(db.Text, nullable=True)
    
    # Financials
    total_net_amount = db.Column(db.Float, nullable=True)
    total_tax_amount = db.Column(db.Float, nullable=True)
    total_invoice_value = db.Column(db.Float, nullable=True)

    # -------- raw extracted data (from OCR/AI) --------
    raw_extracted = db.Column(db.JSON, nullable=True) 
    
    # Stores the JSON of the mismatch/match logic
    comparison_result = db.Column(db.JSON, nullable=True)

    extracted_at = db.Column(
        db.DateTime(), 
        default=helpers.get_ist_now, 
        nullable=False
    )

    # Relationship - Linking back to the specific invoice
    invoice = db.relationship(
        "HamleysVinculumInvoice", 
        backref=db.backref("extracted_data", uselist=False)
    )