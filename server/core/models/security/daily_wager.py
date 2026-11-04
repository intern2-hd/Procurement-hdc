from core import db
from core.libs import helpers

class Worker(db.Model):
    __tablename__ = "workers"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(150), nullable=False)
    mobile_number = db.Column(db.String(20), nullable=True)
    is_daily = db.Column(db.Boolean, default=False)
    worker_type = db.Column(db.String(50), default="HDC", nullable=True)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, default=helpers.get_ist_now, onupdate=helpers.get_ist_now)

    attendances = db.relationship("WorkerAttendance", backref="worker", lazy=True, cascade="all, delete-orphan")


class WorkerAttendance(db.Model):
    __tablename__ = "workers_attendance"

    id = db.Column(db.Integer, primary_key=True)
    worker_id = db.Column(db.Integer, db.ForeignKey("workers.id"), nullable=False)
    
    date = db.Column(db.Date, nullable=True)
    clock_in = db.Column(db.DateTime, nullable=True)
    clock_out = db.Column(db.DateTime, nullable=True)
    
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now)
    updated_at = db.Column(db.DateTime, default=helpers.get_ist_now, onupdate=helpers.get_ist_now)
