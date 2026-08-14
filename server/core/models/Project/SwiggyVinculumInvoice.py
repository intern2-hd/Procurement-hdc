from core import db
from core.libs import helpers


class SwiggyVinculumInvoice(db.Model):

    __tablename__ = "swiggy_vinculum_invoices"

    id = db.Column(
        db.Integer,
        primary_key=True,
        autoincrement=True
    )

    # ---------------------------------------------------
    # LINKING
    # ---------------------------------------------------

    swiggy_file_id = db.Column(
        db.Integer,
        db.ForeignKey("swiggy_po_files.id"),
        nullable=True,
        index=True
    )

    po_number = db.Column(
        db.String(100),
        nullable=True,
        index=True
    )

    external_order_no = db.Column(
        db.String(200),
        nullable=True,
        index=True
    )

    invoice_no = db.Column(
        db.String(200),
        nullable=True,
        index=True
    )

    # ---------------------------------------------------
    # CUSTOMER / SHIPPING
    # ---------------------------------------------------

    ship_address = db.Column(
        db.Text,
        nullable=True
    )

    ship_city = db.Column(
        db.String(200),
        nullable=True
    )

    ship_state = db.Column(
        db.String(200),
        nullable=True
    )

    ship_pincode = db.Column(
        db.String(20),
        nullable=True
    )

    ship_gst = db.Column(
        db.String(50),
        nullable=True
    )

    # ---------------------------------------------------
    # FINANCIAL
    # ---------------------------------------------------

    grand_total = db.Column(
        db.Float,
        nullable=True
    )

    taxable_amount = db.Column(
        db.Float,
        nullable=True
    )

    gst_amount = db.Column(
        db.Float,
        nullable=True
    )

    # ---------------------------------------------------
    # STATUS
    # ---------------------------------------------------

    comparison_status = db.Column(
        db.String(50),
        default="pending"
    )

    # matched
    # mismatch
    # partial

    comparison_remarks = db.Column(
        db.Text,
        nullable=True
    )

    # ---------------------------------------------------
    # RAW DATA
    # ---------------------------------------------------

    raw_data = db.Column(
        db.JSON,
        nullable=True
    )

    uploaded_vinculum_url = db.Column(
        db.Text,
        nullable=True
    )

    vinculum_filename = db.Column(
        db.String(500),
        nullable=True
    )

    # ---------------------------------------------------
    # AUDIT
    # ---------------------------------------------------

    created_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now
    )

    updated_at = db.Column(
        db.DateTime,
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now
    )

    # ---------------------------------------------------
    # RELATIONSHIP
    # ---------------------------------------------------

    swiggy_file = db.relationship(
        "SwiggyPOFile",
        backref="vinculum_invoices"
    )