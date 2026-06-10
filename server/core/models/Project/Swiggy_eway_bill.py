from core import db
from core.libs import helpers
from core.models.user.user import User

class SwiggyEWayBill(db.Model):
    __tablename__ = "swiggy_eway_bills"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    swiggy_file_id = db.Column(
        db.Integer,
        db.ForeignKey("swiggy_po_files.id"),
        nullable=False
    )

    eway_bill_no = db.Column(db.String(50), nullable=True)

    bill_filename = db.Column(db.String(300), nullable=False)
    bill_url = db.Column(db.String(500), nullable=False)
    bill_onedrive_id = db.Column(db.String(200), nullable=True)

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

    swiggy_file = db.relationship("SwiggyPOFile", backref="eway_bills")
    user = db.relationship("User")


class SwiggyEWayBillData(db.Model):
    __tablename__ = "swiggy_eway_bill_data"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)

    eway_bill_id = db.Column(
        db.Integer,
        db.ForeignKey("swiggy_eway_bills.id"),
        nullable=False
    )

    # -------- fields to compare --------
    place_of_delivery = db.Column(db.Text, nullable=True)
    net_amount = db.Column(db.Float, nullable=True)
    gstin_of_suppliar = db.Column(db.String(50), nullable=True)
    gstin_of_recipient = db.Column(db.String(50), nullable=True) 
    pincode_of_delivery = db.Column(db.String(20), nullable=True)   
    doc_date = db.Column(db.Date, nullable=True)

    raw_extracted = db.Column(db.JSON, nullable=True)
    comparison_result = db.Column(db.JSON, nullable=True)

    extracted_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        nullable=False
    )

    eway_bill = db.relationship(
        "SwiggyEWayBill",
        backref=db.backref("extracted_data", uselist=False, cascade="all, delete-orphan")
    )
