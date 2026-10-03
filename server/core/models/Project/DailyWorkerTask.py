from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product
from core.models.Project.Ticket import Ticket
from core.models.security.daily_wager import Worker
import enum


class TaskStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class WorkerWorkType(db.Model):
    __tablename__ = "worker_work_types"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    name = db.Column(db.String(100), nullable=False)
    code = db.Column(db.String(50), unique=True, nullable=False, index=True)
    description = db.Column(db.Text, nullable=True)
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now_datetime, nullable=False)
    updated_at = db.Column(
        db.DateTime, default=helpers.get_ist_now_datetime, onupdate=helpers.get_ist_now_datetime, nullable=False
    )

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "code": self.code,
            "description": self.description,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class DailyTask(db.Model):
    __tablename__ = "daily_tasks"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    task_no = db.Column(db.String(50), unique=True, nullable=False, index=True)
    date = db.Column(db.Date, nullable=False, index=True)
    task_name = db.Column(db.String(200), nullable=False)
    ticket_id = db.Column(db.Integer, db.ForeignKey("tickets.project_id"), nullable=False, index=True)
    work_type_id = db.Column(db.Integer, db.ForeignKey("worker_work_types.id"), nullable=False, index=True)
    status = db.Column(db.String(50), default="ASSIGNED", nullable=False, index=True)

    created_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now_datetime, nullable=False)
    approved_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    approved_at = db.Column(db.DateTime, nullable=True)
    rejection_remarks = db.Column(db.Text, nullable=True)
    remarks = db.Column(db.Text, nullable=True)

    # Relationships
    ticket = db.relationship("Ticket", foreign_keys=[ticket_id])
    work_type = db.relationship("WorkerWorkType", foreign_keys=[work_type_id])
    creator = db.relationship("User", foreign_keys=[created_by])
    approver = db.relationship("User", foreign_keys=[approved_by])

    skus = db.relationship(
        "DailyTaskSku",
        backref="daily_task",
        lazy="joined",
        cascade="all, delete-orphan",
    )
    groups = db.relationship(
        "TaskWorkerGroup",
        backref="daily_task",
        lazy="joined",
        cascade="all, delete-orphan",
    )
    activity_logs = db.relationship(
        "DailyTaskActivityLog",
        backref="daily_task",
        lazy="select",
        cascade="all, delete-orphan",
        order_by="desc(DailyTaskActivityLog.id)",
    )

    def to_dict(self, include_logs=False):
        skus_data = [s.to_dict() for s in self.skus]
        groups_data = [g.to_dict() for g in self.groups]

        total_planned = sum(s.get("planned_qty", 0) for s in skus_data)
        total_completed = sum(s.get("completed_qty", 0) for s in skus_data)
        today = helpers.get_ist_now_datetime().date()
        is_rolled_over = bool(self.date and self.date < today and self.status in ["ASSIGNED", "IN_PROGRESS", "PAUSED"])
        rolled_over_days = (today - self.date).days if (self.date and self.date < today) else 0

        res = {
            "id": self.id,
            "task_no": self.task_no,
            "date": self.date.isoformat() if self.date else None,
            "is_rolled_over": is_rolled_over,
            "rolled_over_days": rolled_over_days,
            "task_name": self.task_name,
            "ticket_id": self.ticket_id,
            "ticket_name": self.ticket.project_name if self.ticket else f"Ticket #{self.ticket_id}",
            "work_type_id": self.work_type_id,
            "work_type_name": self.work_type.name if self.work_type else None,
            "work_type_code": self.work_type.code if self.work_type else None,
            "status": self.status,
            "created_by": self.created_by,
            "created_by_name": (self.creator.name or self.creator.email) if self.creator else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "approved_by": self.approved_by,
            "approved_by_name": (self.approver.name or self.approver.email) if self.approver else None,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "rejection_remarks": self.rejection_remarks,
            "remarks": self.remarks,
            "total_planned_qty": total_planned,
            "total_completed_qty": total_completed,
            "skus": skus_data,
            "groups": groups_data,
        }
        if include_logs:
            res["activity_logs"] = [l.to_dict() for l in self.activity_logs]
        return res


class DailyTaskSku(db.Model):
    __tablename__ = "daily_task_skus"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    daily_task_id = db.Column(db.Integer, db.ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    sku_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False, index=True)
    planned_qty = db.Column(db.Integer, nullable=False, default=0)
    completed_qty = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(50), default="PENDING", nullable=False)
    started_at = db.Column(db.DateTime, nullable=True)
    completed_at = db.Column(db.DateTime, nullable=True)
    remarks = db.Column(db.Text, nullable=True)

    sku = db.relationship("Product", foreign_keys=[sku_id])
    group_skus = db.relationship(
        "TaskGroupSku",
        backref="daily_task_sku",
        lazy="joined",
        cascade="all, delete-orphan",
    )

    def to_dict(self):
        lead_time_seconds = None
        if self.started_at and self.completed_at:
            lead_time_seconds = int((self.completed_at - self.started_at).total_seconds())

        return {
            "id": self.id,
            "daily_task_id": self.daily_task_id,
            "sku_id": self.sku_id,
            "sku_code": self.sku.sku if self.sku else None,
            "sku_name": self.sku.name if self.sku else None,
            "sku_image": self.sku.image_url if self.sku else None,
            "uom": self.sku.unit_of_measure if self.sku else None,
            "planned_qty": self.planned_qty,
            "completed_qty": self.completed_qty,
            "status": self.status,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "lead_time_seconds": lead_time_seconds,
            "remarks": self.remarks,
        }


class TaskWorkerGroup(db.Model):
    __tablename__ = "task_worker_groups"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    daily_task_id = db.Column(db.Integer, db.ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    group_name = db.Column(db.String(100), nullable=False)
    leader_worker_id = db.Column(db.Integer, db.ForeignKey("workers.id"), nullable=False, index=True)
    status = db.Column(db.String(50), default="ASSIGNED", nullable=False, index=True)
    started_at = db.Column(db.DateTime, nullable=True)
    completed_at = db.Column(db.DateTime, nullable=True)
    duration_seconds = db.Column(db.Integer, nullable=True)
    remarks = db.Column(db.Text, nullable=True)

    leader = db.relationship("Worker", foreign_keys=[leader_worker_id])
    workers = db.relationship(
        "TaskGroupWorker",
        backref="group",
        lazy="joined",
        cascade="all, delete-orphan",
    )
    group_skus = db.relationship(
        "TaskGroupSku",
        backref="group",
        lazy="joined",
        cascade="all, delete-orphan",
    )

    def to_dict(self):
        duration = self.duration_seconds
        if duration is None and self.started_at and self.completed_at:
            duration = int((self.completed_at - self.started_at).total_seconds())

        return {
            "id": self.id,
            "daily_task_id": self.daily_task_id,
            "group_name": self.group_name,
            "leader_worker_id": self.leader_worker_id,
            "leader_name": self.leader.name if self.leader else None,
            "leader_mobile": self.leader.mobile_number if self.leader else None,
            "status": self.status,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "duration_seconds": duration,
            "remarks": self.remarks,
            "workers": [w.to_dict() for w in self.workers],
            "group_skus": [gs.to_dict() for gs in self.group_skus],
            "worker_count": len([w for w in self.workers if not w.left_at]),
            "total_worker_count": len(self.workers),
        }


class TaskGroupWorker(db.Model):
    __tablename__ = "task_group_workers"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    task_worker_group_id = db.Column(
        db.Integer, db.ForeignKey("task_worker_groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    worker_id = db.Column(db.Integer, db.ForeignKey("workers.id"), nullable=False, index=True)
    is_leader = db.Column(db.Boolean, default=False, nullable=False)
    joined_at = db.Column(db.DateTime, default=helpers.get_ist_now_datetime, nullable=False)
    left_at = db.Column(db.DateTime, nullable=True)

    worker = db.relationship("Worker", foreign_keys=[worker_id])

    def to_dict(self):
        now = helpers.get_ist_now_datetime()
        worked_seconds = None
        if self.joined_at:
            end_t = self.left_at or now
            worked_seconds = max(int((end_t - self.joined_at).total_seconds()), 0)

        return {
            "id": self.id,
            "task_worker_group_id": self.task_worker_group_id,
            "worker_id": self.worker_id,
            "worker_name": self.worker.name if self.worker else None,
            "mobile_number": self.worker.mobile_number if self.worker else None,
            "is_leader": self.is_leader,
            "joined_at": self.joined_at.isoformat() if self.joined_at else None,
            "left_at": self.left_at.isoformat() if self.left_at else None,
            "has_left": self.left_at is not None,
            "worked_seconds": worked_seconds,
            "worked_minutes": (worked_seconds // 60) if worked_seconds is not None else 0,
        }


class TaskGroupSku(db.Model):
    __tablename__ = "task_group_skus"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    task_worker_group_id = db.Column(
        db.Integer, db.ForeignKey("task_worker_groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    daily_task_sku_id = db.Column(
        db.Integer, db.ForeignKey("daily_task_skus.id", ondelete="CASCADE"), nullable=False, index=True
    )
    planned_qty = db.Column(db.Integer, nullable=False, default=0)
    completed_qty = db.Column(db.Integer, nullable=False, default=0)
    started_at = db.Column(db.DateTime, nullable=True)
    completed_at = db.Column(db.DateTime, nullable=True)
    remarks = db.Column(db.Text, nullable=True)

    def to_dict(self):
        parent_sku = self.daily_task_sku.sku if self.daily_task_sku else None
        lead_time_seconds = None
        if self.started_at and self.completed_at:
            lead_time_seconds = int((self.completed_at - self.started_at).total_seconds())

        return {
            "id": self.id,
            "task_worker_group_id": self.task_worker_group_id,
            "daily_task_sku_id": self.daily_task_sku_id,
            "sku_id": parent_sku.id if parent_sku else None,
            "sku_code": parent_sku.sku if parent_sku else None,
            "sku_name": parent_sku.name if parent_sku else None,
            "sku_image": parent_sku.image_url if parent_sku else None,
            "uom": parent_sku.unit_of_measure if parent_sku else None,
            "planned_qty": self.planned_qty,
            "completed_qty": self.completed_qty,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "lead_time_seconds": lead_time_seconds,
            "remarks": self.remarks,
        }


class DailyTaskActivityLog(db.Model):
    __tablename__ = "daily_task_activity_logs"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    task_id = db.Column(db.Integer, db.ForeignKey("daily_tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    worker_id = db.Column(db.Integer, db.ForeignKey("workers.id"), nullable=True)
    actor_name = db.Column(db.String(150), nullable=True)
    event_type = db.Column(db.String(100), nullable=False)
    timestamp = db.Column(db.DateTime, default=helpers.get_ist_now_datetime, nullable=False)
    old_status = db.Column(db.String(50), nullable=True)
    new_status = db.Column(db.String(50), nullable=True)
    remarks = db.Column(db.Text, nullable=True)

    user = db.relationship("User", foreign_keys=[user_id])
    worker = db.relationship("Worker", foreign_keys=[worker_id])

    def to_dict(self):
        return {
            "id": self.id,
            "task_id": self.task_id,
            "user_id": self.user_id,
            "worker_id": self.worker_id,
            "actor_name": self.actor_name,
            "event_type": self.event_type,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
            "old_status": self.old_status,
            "new_status": self.new_status,
            "remarks": self.remarks,
        }
