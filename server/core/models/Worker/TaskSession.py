from core import db
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product 
from core.models.Project.Ticket import Ticket
from datetime import datetime
from core.libs import helpers


class TaskSession(db.Model):
    __tablename__ = 'task_sessions'
    id = db.Column(db.Integer, primary_key=True)
    task_id = db.Column(db.Integer, db.ForeignKey('production_tasks.id'), nullable=False)
    worker_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    start_time = db.Column(db.DateTime, default=helpers.get_ist_now)
    end_time = db.Column(db.DateTime, nullable=True)
    worker_remarks = db.Column(db.Text, nullable=True)
    status = db.Column(db.String(20), default='active') # active, completed
    total_seconds = db.Column(db.Integer, nullable=True) # Computed at completion