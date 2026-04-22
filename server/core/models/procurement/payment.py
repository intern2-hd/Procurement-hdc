from core import db
from sqlalchemy.types import Enum as SQLEnum
from sqlalchemy import or_


class POAdvance(db.Model):
    """
    Temporary table to hold structured advance payment terms
    after PO Raise, before the PO Number is finalized.
    """

    __tablename__ = "po_advance"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    mr_id = db.Column(db.Integer, db.ForeignKey("mr.id"), nullable=False, index=True)

    unit_type = db.Column(
        SQLEnum("Percentage", "Amount", name="unit_types"), nullable=False
    )
    value = db.Column(db.Numeric(10, 2), nullable=False)
    due_date = db.Column(db.Date, nullable=False)
    calculated_amount = db.Column(db.Numeric(10, 2), nullable=False)

    created_at = db.Column(db.DateTime(), default=db.func.current_timestamp())

    def __repr__(self):
        return f"<AdvancePendency id={self.id} MR={self.mr_id} Amount={self.calculated_amount}>"


class Payment(db.Model):
    __tablename__ = "payments"

    # Primary Key
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    date = db.Column(db.Date, nullable=False, index=True)

    ref_no = db.Column(db.String(100), nullable=True, index=True)
    po_number = db.Column(db.String(100), nullable=True, index=True)

    party_name = db.Column(db.String(200), nullable=False, index=True)

    nature_of_expense = db.Column(db.String(200), nullable=False)

    payment_type = db.Column(
        SQLEnum("Advance", "PurchaseBooking", "Imprest", name="payment_types"),
        nullable=False,
        index=True,
    )

    amount = db.Column(db.Numeric(15, 2), nullable=False)

    # Due date for payment
    due_date = db.Column(db.Date, nullable=False, index=True)

    # Due in how many days (optional shortcut for sorting)
    due_by_days = db.Column(db.Integer, nullable=True)

    utr = db.Column(db.String(100), nullable=True)

    # Journal Booking number - used to close Imprest payments
    jb_number = db.Column(db.String(100), nullable=True)

    # Tally voucher number - entered after Tally entry for Advance payments
    tally_no = db.Column(db.String(100), nullable=True)

    status = db.Column(
        SQLEnum(
            "Pending",
            "Reviewed",
            "Approved",
            "Tally Updated",
            "Under Process",
            "Closed",
            name="payment_status",
        ),
        nullable=False,
        default="Pending",
        index=True,
    )

    remarks = db.Column(db.String(500), nullable=True)

    created_at = db.Column(db.DateTime(), server_default=db.func.now())
    updated_at = db.Column(
        db.DateTime(), server_default=db.func.now(), onupdate=db.func.now()
    )

    def __repr__(self):
        return f"<Payment id={self.id} type={self.payment_type} status={self.status} amount={self.amount}>"
