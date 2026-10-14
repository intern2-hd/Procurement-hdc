import json
from datetime import date, datetime
from core import db
from core.libs.helpers import get_ist_now, get_ist_now_datetime


def get_ist_today():
    return get_ist_now_datetime().date()


class PurchaseOrder(db.Model):
    __tablename__ = "purchase_orders"

    po_number = db.Column(db.String(100), primary_key=True, nullable=False)
    mr_id = db.Column(db.String(100), nullable=True, index=True)
    vendor = db.Column(db.String(255), nullable=False, index=True)
    po_date = db.Column(db.Date, nullable=False)
    total_promised_qty = db.Column(db.Integer, nullable=False, default=0)
    payment_terms = db.Column(db.String(255), nullable=True)

    created_at = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)
    updated_at = db.Column(
        db.DateTime,
        default=get_ist_now_datetime,
        onupdate=get_ist_now_datetime,
        nullable=False,
    )

    lines = db.relationship(
        "POLine",
        back_populates="purchase_order",
        cascade="all, delete-orphan",
        order_by="POLine.id.asc()",
    )
    payments = db.relationship(
        "PaymentTimeline",
        back_populates="purchase_order",
        cascade="all, delete-orphan",
        order_by="PaymentTimeline.due_date.asc()",
    )

    def to_dict(self):
        return {
            "po_number": self.po_number,
            "mr_id": self.mr_id,
            "vendor": self.vendor,
            "po_date": self.po_date.strftime("%d-%m-%Y") if self.po_date else None,
            "total_promised_qty": self.total_promised_qty,
            "payment_terms": self.payment_terms,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class POLine(db.Model):
    __tablename__ = "po_lines"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    po_number = db.Column(
        db.String(100),
        db.ForeignKey("purchase_orders.po_number", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sku = db.Column(db.String(100), nullable=False, index=True)
    promised_qty = db.Column(db.Integer, nullable=False)
    original_promised_dispatch_date = db.Column(db.Date, nullable=False)

    created_at = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)
    updated_at = db.Column(
        db.DateTime,
        default=get_ist_now_datetime,
        onupdate=get_ist_now_datetime,
        nullable=False,
    )

    purchase_order = db.relationship("PurchaseOrder", back_populates="lines")
    schedules = db.relationship(
        "DeliverySchedule",
        back_populates="po_line",
        cascade="all, delete-orphan",
        order_by="DeliverySchedule.part_no.asc()",
    )
    follow_ups = db.relationship(
        "FollowUpLog",
        back_populates="po_line",
        cascade="all, delete-orphan",
        order_by="FollowUpLog.follow_up_date.desc()",
    )

    def to_dict(self):
        return {
            "id": self.id,
            "po_number": self.po_number,
            "sku": self.sku,
            "promised_qty": self.promised_qty,
            "original_promised_dispatch_date": (
                self.original_promised_dispatch_date.strftime("%d-%m-%Y")
                if self.original_promised_dispatch_date
                else None
            ),
        }


class DeliverySchedule(db.Model):
    __tablename__ = "delivery_schedule"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    po_line_id = db.Column(
        db.Integer,
        db.ForeignKey("po_lines.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    part_no = db.Column(db.Integer, nullable=False, default=1)
    parent_id = db.Column(
        db.Integer, db.ForeignKey("delivery_schedule.id"), nullable=True
    )
    planned_qty = db.Column(db.Integer, nullable=False)
    planned_dispatch_date = db.Column(db.Date, nullable=False, index=True)
    revised = db.Column(db.Boolean, default=False, nullable=False)

    dispatch_qty = db.Column(db.Integer, default=0, nullable=False)
    actual_dispatch_date = db.Column(db.Date, nullable=True)
    awb = db.Column(db.String(100), nullable=True)

    receiving_date = db.Column(db.Date, nullable=True)
    received_qty = db.Column(db.Integer, default=0, nullable=False)

    status = db.Column(db.String(50), default="Pending", nullable=False)
    delay_reason = db.Column(db.String(100), nullable=True)
    confirmed_by_vendor = db.Column(db.String(255), nullable=True)
    remarks = db.Column(db.Text, nullable=True)
    created_by = db.Column(db.String(255), nullable=True)
    is_cancelled = db.Column(db.Boolean, default=False, nullable=False)

    created_at = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)
    updated_at = db.Column(
        db.DateTime,
        default=get_ist_now_datetime,
        onupdate=get_ist_now_datetime,
        nullable=False,
    )

    po_line = db.relationship("POLine", back_populates="schedules")

    def compute_status(self, today=None):
        if today is None:
            today = get_ist_today()

        pending_qty = max(0, self.planned_qty - (self.received_qty or 0))
        delay_days = 0
        if self.planned_dispatch_date and today > self.planned_dispatch_date and pending_qty > 0:
            delay_days = (today - self.planned_dispatch_date).days

        if self.is_cancelled:
            computed_status = "Cancelled"
        elif (self.received_qty or 0) >= self.planned_qty:
            computed_status = "Completed"
        elif (self.received_qty or 0) > 0 and (self.received_qty or 0) < self.planned_qty:
            computed_status = "Partially Received"
        elif self.awb or ((self.dispatch_qty or 0) > 0 and (self.received_qty or 0) < (self.dispatch_qty or 0)):
            computed_status = "In Transit"
        elif (self.dispatch_qty or 0) > 0 and (self.dispatch_qty or 0) < self.planned_qty:
            computed_status = "Partially Dispatched"
        elif self.planned_dispatch_date == today:
            computed_status = "Due Today"
        elif self.planned_dispatch_date < today and pending_qty > 0:
            computed_status = "Delayed"
        else:
            computed_status = "Pending"

        return {
            "status": computed_status,
            "pending_qty": pending_qty,
            "delay_days": max(0, delay_days),
        }

    def to_dict(self, today=None):
        calc = self.compute_status(today)
        return {
            "id": self.id,
            "po_line_id": self.po_line_id,
            "part_no": self.part_no,
            "parent_id": self.parent_id,
            "planned_qty": self.planned_qty,
            "planned_dispatch_date": (
                self.planned_dispatch_date.strftime("%d-%m-%Y")
                if self.planned_dispatch_date
                else None
            ),
            "revised": self.revised,
            "dispatch_qty": self.dispatch_qty or 0,
            "actual_dispatch_date": (
                self.actual_dispatch_date.strftime("%d-%m-%Y")
                if self.actual_dispatch_date
                else None
            ),
            "awb": self.awb,
            "receiving_date": (
                self.receiving_date.strftime("%d-%m-%Y")
                if self.receiving_date
                else None
            ),
            "received_qty": self.received_qty or 0,
            "status": calc["status"],
            "pending_qty": calc["pending_qty"],
            "delay_days": calc["delay_days"],
            "delay_reason": self.delay_reason,
            "confirmed_by_vendor": self.confirmed_by_vendor,
            "remarks": self.remarks,
            "created_by": self.created_by,
            "is_cancelled": self.is_cancelled,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class FollowUpLog(db.Model):
    __tablename__ = "follow_up_log"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    po_line_id = db.Column(
        db.Integer,
        db.ForeignKey("po_lines.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    followed_up_by = db.Column(db.String(255), nullable=False)
    follow_up_date = db.Column(
        db.DateTime, default=get_ist_now_datetime, nullable=False
    )
    vendor_contact = db.Column(db.String(255), nullable=True)
    vendor_response = db.Column(db.Text, nullable=False)
    next_follow_up_date = db.Column(db.Date, nullable=True)
    created_at = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)

    po_line = db.relationship("POLine", back_populates="follow_ups")

    def to_dict(self):
        return {
            "id": self.id,
            "po_line_id": self.po_line_id,
            "followed_up_by": self.followed_up_by,
            "follow_up_date": (
                self.follow_up_date.strftime("%d-%m-%Y %H:%M")
                if self.follow_up_date
                else None
            ),
            "vendor_contact": self.vendor_contact,
            "vendor_response": self.vendor_response,
            "next_follow_up_date": (
                self.next_follow_up_date.strftime("%d-%m-%Y")
                if self.next_follow_up_date
                else None
            ),
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class PaymentTimeline(db.Model):
    __tablename__ = "payment_timeline"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    po_number = db.Column(
        db.String(100),
        db.ForeignKey("purchase_orders.po_number", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    milestone = db.Column(db.String(100), nullable=False)  # advance / on dispatch / on receipt / credit days
    amount = db.Column(db.Float, nullable=False, default=0.0)
    due_date = db.Column(db.Date, nullable=False)
    paid_date = db.Column(db.Date, nullable=True)
    status = db.Column(db.String(50), default="Pending", nullable=False)  # Pending / Paid / Overdue
    created_at = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)

    purchase_order = db.relationship("PurchaseOrder", back_populates="payments")

    def to_dict(self, today=None):
        if today is None:
            today = get_ist_today()

        is_overdue = False
        computed_status = self.status
        if not self.paid_date and self.due_date:
            if self.due_date < today:
                is_overdue = True
                computed_status = "Overdue"
            elif self.due_date == today:
                computed_status = "Due Today"

        return {
            "id": self.id,
            "po_number": self.po_number,
            "milestone": self.milestone,
            "amount": self.amount,
            "due_date": self.due_date.strftime("%d-%m-%Y") if self.due_date else None,
            "paid_date": (
                self.paid_date.strftime("%d-%m-%Y") if self.paid_date else None
            ),
            "status": computed_status,
            "is_overdue": is_overdue,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class AuditLog(db.Model):
    __tablename__ = "audit_log"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    entity_name = db.Column(db.String(100), nullable=False, index=True)
    entity_id = db.Column(db.String(100), nullable=False, index=True)
    action = db.Column(db.String(50), nullable=False)  # CREATE / EDIT / SPLIT / DISPATCH / RECEIVE / CANCEL
    old_value = db.Column(db.JSON, nullable=True)
    new_value = db.Column(db.JSON, nullable=True)
    user_id = db.Column(db.String(255), nullable=True)
    timestamp = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "entity_name": self.entity_name,
            "entity_id": self.entity_id,
            "action": self.action,
            "old_value": self.old_value,
            "new_value": self.new_value,
            "user_id": self.user_id,
            "timestamp": (
                self.timestamp.strftime("%d-%m-%Y %H:%M:%S")
                if self.timestamp
                else None
            ),
        }


class DataIssueLog(db.Model):
    __tablename__ = "data_issue_log"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    source = db.Column(db.String(100), default="Import", nullable=False)
    row_number = db.Column(db.Integer, nullable=True)
    raw_data = db.Column(db.JSON, nullable=True)
    issue_type = db.Column(db.String(100), nullable=False)  # e.g. "INVALID_DATE", "QTY_MISMATCH", "MISSING_FIELD"
    description = db.Column(db.Text, nullable=False)
    resolved = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=get_ist_now_datetime, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "source": self.source,
            "row_number": self.row_number,
            "raw_data": self.raw_data,
            "issue_type": self.issue_type,
            "description": self.description,
            "resolved": self.resolved,
            "created_at": (
                self.created_at.strftime("%d-%m-%Y %H:%M")
                if self.created_at
                else None
            ),
        }
