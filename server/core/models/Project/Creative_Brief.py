from core import db
from core.libs import helpers
from core.models.user.user import User

class CreativeBrief(db.Model):
    __tablename__ = "creative_briefs"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    npd_ticket_id = db.Column(db.Integer, db.ForeignKey("npd_tickets.id", ondelete="CASCADE"), nullable=False, unique=True)
    
    status = db.Column(db.String(50), default="Draft", nullable=False)  # 'Draft', 'Submitted'
    
    # 1. Deliverable Type
    deliverable_type = db.Column(db.JSON, nullable=True)  # Array of strings
    
    # 2. Objective
    objective_type = db.Column(db.String(100), nullable=True)
    objective_detail = db.Column(db.String(1000), nullable=True)
    
    # 3. Product Information
    product_name = db.Column(db.String(200), nullable=True)
    sku_code = db.Column(db.String(100), nullable=True)
    category = db.Column(db.String(100), nullable=True)
    variant = db.Column(db.String(100), nullable=True)
    mrp_size = db.Column(db.String(100), nullable=True)
    
    # 4. Target Audience
    target_audience = db.Column(db.String(500), nullable=True)
    audience_insights = db.Column(db.String(500), nullable=True)
    
    # 5. Key Communication
    features_usp = db.Column(db.String(1000), nullable=True)
    mandatory_info = db.Column(db.String(1000), nullable=True)
    
    # 6. Creative Brief
    design_direction = db.Column(db.String(500), nullable=True)
    reference_links = db.Column(db.String(1000), nullable=True)
    reference_images = db.Column(db.JSON, default=list, nullable=True)
    design_type = db.Column(db.String(100), nullable=True)
    
    # 7. Packaging Details
    packaging_type = db.Column(db.String(100), nullable=True)
    container_label_type = db.Column(db.String(100), nullable=True)
    dimensions = db.Column(db.String(200), nullable=True)
    printing_details = db.Column(db.String(500), nullable=True)
    
    # 8. PDP / Creative Requirements
    pdp_image_req = db.Column(db.String(1000), nullable=True)
    amazon_a_plus_req = db.Column(db.String(1000), nullable=True)
    
    # 9. Written Content Requirements
    tone_of_voice = db.Column(db.String(100), nullable=True)
    seo_keywords = db.Column(db.String(500), nullable=True)
    meta_description = db.Column(db.String(1000), nullable=True)
    
    # 10. (In UI it was 11) Deliverables Needed
    deliverables_needed = db.Column(db.String(1000), nullable=True)
    
    # 11. (In UI it was 12) Timelines
    deadline = db.Column(db.Date(), nullable=True)
    priority_level = db.Column(db.String(50), nullable=True)
    
    # 12. (In UI it was 13) Additional Context / Dependencies
    additional_context = db.Column(db.String(1000), nullable=True)
    
    # Metadata
    created_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_at = db.Column(db.DateTime(), default=helpers.get_ist_now, onupdate=helpers.get_ist_now, nullable=False)
    
    # Relationships
    npd_ticket = db.relationship("NPDTicket", backref=db.backref("creative_brief", uselist=False, cascade="all, delete-orphan"))
    creator = db.relationship("User", foreign_keys=[created_by])

    def __repr__(self):
        return f"<CreativeBrief {self.id} | Ticket: {self.npd_ticket_id}>"
