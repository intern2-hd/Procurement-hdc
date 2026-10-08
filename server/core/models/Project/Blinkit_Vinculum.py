from core import db
from core.libs import helpers
from core.models.user.user import User


class VinculumInvoice(db.Model):
    __tablename__ = "vinculum_invoices"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    blinkit_file_id = db.Column(
        db.Integer,
        db.ForeignKey("blinkit_files.id"),
        nullable=False
    )

    invoice_filename = db.Column(db.String(300), nullable=False)
    invoice_url = db.Column(db.String(500), nullable=False)
    invoice_onedrive_id = db.Column(db.String(200), nullable=True)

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

    # relationship
    blinkit_file = db.relationship("BlinkitFile", backref="vinculum_invoices")
    user = db.relationship("User")


class VinculumInvoiceData(db.Model):
    __tablename__ = "vinculum_invoice_data"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    vinculum_invoice_id = db.Column(
        db.Integer,
        db.ForeignKey("vinculum_invoices.id"),
        nullable=False
    )

    # -------- fields to compare --------
    ro_number = db.Column(db.String(100), nullable=True)
    ship_address = db.Column(db.Text, nullable=True)
    net_amount = db.Column(db.Float, nullable=True)
    gst_no = db.Column(db.String(50), nullable=True)
    mrp = db.Column(db.Float, nullable=True)

    # -------- raw extracted data (optional but VERY useful) --------
    raw_extracted = db.Column(db.JSON, nullable=True)

    comparison_result = db.Column(db.JSON, nullable=True)

    extracted_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        nullable=False
    )

    # relationship
    invoice = db.relationship(
        "VinculumInvoice",
        backref=db.backref("extracted_data", uselist=False)
    )    
