from core import db
from sqlalchemy import event
from core.libs import helpers
from core.models.user.user import User
from core.models.product import Product   # assuming SKU/Product model
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku


class SubProject(db.Model):

    __tablename__ = "sub_projects"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    sub_project_code = db.Column(db.String(100), nullable=False, unique=True)

    # Relationships
    project_id = db.Column(db.Integer,db.ForeignKey(Ticket.project_id), nullable=False)
    ticket_sku_id = db.Column(db.Integer, db.ForeignKey(TicketSku.id), nullable=False)

    requester_id = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    requester_name = db.Column(db.String(200), nullable=True)

    sub_task_type = db.Column(db.String(200), nullable=True)  # e.g., "Design", "Development"

    assigned_qty = db.Column(db.Integer, nullable=False, default=0)
    assigned_to = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    remarks = db.Column(db.String(500), nullable=True)

    status = db.Column(
        db.String(50),
        default="pending",
        nullable=False
    )  # pending, in_progress, done


    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    updated_at = db.Column(db.DateTime(), default=helpers.get_ist_now, onupdate=helpers.get_ist_now, nullable=False)

    # Relationships
    project = db.relationship("Ticket", backref="sub_projects")
    ticket_sku = db.relationship("TicketSku", backref="sub_projects")
    assigned_user = db.relationship("User", foreign_keys=[assigned_to])
    creator = db.relationship("User", foreign_keys=[created_by])
    requester = db.relationship("User", foreign_keys=[requester_id])





# auto genrates sub_projects_code before insert 

# @event.listens_for(SubProject,"before_insert")
# def genrate_sub_project_code(mapper, connection, target):

#     """
#     Example: SP-<sequence>-<project_id>
#     SP-1-1001, SP-2-1001, etc.
#     """

#     last_code = connection.execute(
#         db.text(
#             "SELECT sub_project_code FROM sub_projects WHERE project_id = :pid ORDER BY id DESC LIMIT 1"
#         ),
#         {"pid": target.project_id}
#     ).fetchone()

#     next_seq = 1
#     if last_code and last_code[0]:
#         try:
#             # Parse the previous sequence number
#             last_seq = int(last_code[0].split("-")[1])
#             next_seq = last_seq + 1
#         except Exception:
#             pass

#     # Set the formatted code
#     target.sub_project_code = f"SP-{next_seq}-{target.project_id}"




