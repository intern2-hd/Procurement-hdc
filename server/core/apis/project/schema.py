from core import ma
from core.models.Project.Ticket import Ticket




class TicketSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Ticket
        load_instance = True
        include_fk = True
        datetimeformat = "%Y-%m-%d %H:%M:%S"



    
    project_id = ma.auto_field()
    project_name = ma.auto_field()
    sku_id = ma.auto_field()
    requester_id = ma.auto_field()
    owner_id = ma.auto_field()
    qty = ma.auto_field()
    uom = ma.auto_field()
    deadline_date = ma.auto_field()
    remarks = ma.auto_field()
    state = ma.auto_field()
    status = ma.auto_field()
    approved_date = ma.auto_field()
    approved_by = ma.auto_field()
    created_by = ma.auto_field()
    created_at = ma.auto_field()
    updated_by = ma.auto_field()
    updated_at = ma.auto_field() 

ticket_schema = TicketSchema()
tickets_schema = TicketSchema(many=True)