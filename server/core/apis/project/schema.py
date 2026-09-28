from core import ma
from core.models.Project.Ticket import Ticket
from core.models.Project.SubProject import SubProject


class TicketSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Ticket
        load_instance = True
        include_fk = True
        datetimeformat = "%Y-%m-%d %H:%M:%S"

    project_id = ma.auto_field()
    project_name = ma.auto_field()
    parent_id = ma.auto_field()
    sku_id = ma.auto_field()
    requester_id = ma.auto_field()
    owner_id = ma.auto_field()
    qty = ma.auto_field()
    uom = ma.auto_field()
    deadline_date = ma.auto_field()
    remarks = ma.auto_field()
    ticket_type = ma.auto_field()
    state = ma.auto_field()
    status = ma.auto_field()
    approved_date = ma.auto_field()
    approved_by = ma.auto_field()
    created_by = ma.auto_field()
    created_at = ma.auto_field()
    updated_by = ma.auto_field()
    updated_at = ma.auto_field()
    is_locked = ma.auto_field(dump_only=True)
    is_final = ma.auto_field(dump_only=True)
    revised_deadline = ma.auto_field()
    activity_log = ma.auto_field()
    location = ma.auto_field()


ticket_schema = TicketSchema()
tickets_schema = TicketSchema(many=True)


# class subProjectSchema(ma.SQLAlchemyAutoSchema):

#     class Meta:
#         model: SubProject
#         load_instance = True
#         include_fk = True
#         datetimeformat = "%Y-%m-%d %H:%M:%S"

#     id = ma.auto_field()
#     sub_project_code = ma.auto_field()
#     project_id = ma.auto_field()
#     ticket_sku_id = ma.auto_field()

#     sub_task_type = ma.auto_field()
#     assigned_qty = ma.auto_field()
#     assigned_to = ma.auto_field()
#     requester_id = ma.auto_field()
#     requester_name = ma.auto_field()
#     remarks = ma.auto_field()
#     status = ma.auto_field()

#     created_by = ma.auto_field()
#     created_at = ma.auto_field()
#     updated_by = ma.auto_field()
#     updated_at = ma.auto_field()

# sub_project_schema = subProjectSchema()
# sub_projects_schema = subProjectSchema(many=True)
