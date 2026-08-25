from core import db
from core.libs import helpers
from core.models.Project.Ticket import Ticket
from core.models.security.daily_wager import Worker

class TaskGroup(db.Model):
    __tablename__ = "workers_tasks"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    ticket_id = db.Column(db.Integer, db.ForeignKey('tickets.project_id'), nullable=False)
    name = db.Column(db.String(200), nullable=False) # e.g. "Main Task", "Attach Label"
    is_subtask = db.Column(db.Boolean, default=False)
    
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(db.DateTime, default=helpers.get_ist_now, onupdate=helpers.get_ist_now, nullable=False)

    ticket = db.relationship("Ticket", backref=db.backref("task_groups", lazy=True, cascade="all, delete-orphan"))

    def to_dict(self):
        return {
            "id": self.id,
            "ticket_id": self.ticket_id,
            "name": self.name,
            "is_subtask": self.is_subtask,
            "assignments": [a.to_dict() for a in self.assignments]
        }

class TaskAssignment(db.Model):
    __tablename__ = "workers_task_assignments"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    task_group_id = db.Column(db.Integer, db.ForeignKey('workers_tasks.id'), nullable=False)
    worker_id = db.Column(db.Integer, db.ForeignKey('workers.id'), nullable=True) # nullable for unassigned subtasks
    assigned_qty = db.Column(db.Integer, nullable=False, default=0)
    completed_qty = db.Column(db.Integer, nullable=False, default=0)
    status = db.Column(db.String(50), nullable=False, default='PENDING') # PENDING, IN_PROGRESS, IN_APPROVAL, COMPLETED
    
    created_at = db.Column(db.DateTime, default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(db.DateTime, default=helpers.get_ist_now, onupdate=helpers.get_ist_now, nullable=False)

    task_group = db.relationship("TaskGroup", backref=db.backref("assignments", lazy=True, cascade="all, delete-orphan"))
    worker = db.relationship("Worker", backref=db.backref("task_assignments", lazy=True))

    def to_dict(self):
        return {
            "id": self.id,
            "task_group_id": self.task_group_id,
            "worker_id": self.worker_id,
            "worker_name": self.worker.name if self.worker else None,
            "assigned_qty": self.assigned_qty,
            "completed_qty": self.completed_qty,
            "status": self.status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
