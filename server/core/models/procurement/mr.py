from core import db
from core.libs import helpers
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_type import MRType
from core.models.procurement.payment import POAdvance
from core.models.procurement.amount_bifurcation import AmountBifurcation
from core.models.user.user import User
from sqlalchemy.orm import selectinload


class MR(db.Model):
    __tablename__ = "mr"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    owner = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False, index=True)
    date = db.Column(
        db.Date(), default=helpers.get_today_date, nullable=False, index=True
    )
    details = db.Column(db.String(500), nullable=False)
    vendor_code = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )

    vendor = db.relationship("User", foreign_keys=[vendor_code])

    advances = db.relationship("POAdvance", backref="mr", cascade="all, delete-orphan")
    amount_bifurcations = db.relationship(
        "AmountBifurcation", backref="mr", cascade="all, delete-orphan"
    )
    quality_return_terms = db.relationship(
        "QualityReturnTerms", backref="mr", uselist=False, cascade="all, delete-orphan"
    )
    delivery_timeline = db.relationship(
        "MRDeliveryTimeline", backref="mr", cascade="all, delete-orphan"
    )
    payment_timeline = db.relationship(
        "MRPaymentTimeline", backref="mr", cascade="all, delete-orphan"
    )

    purchase_state = db.Column(db.String(100), nullable=False)
    total_amount = db.Column(db.Float, nullable=False)
    po_due_date = db.Column(db.Date(), nullable=False)
    revised_po_due_date = db.Column(db.Date(), nullable=True)

    type = db.Column(db.Integer, db.ForeignKey(MRType.id), nullable=False, index=True)
    type_rel = db.relationship("MRType", foreign_keys=[type])
    department = db.Column(
        db.Integer, db.ForeignKey(MRDepartment.id), nullable=False, index=True
    )
    reason = db.Column(
        db.Integer, db.ForeignKey(MRReason.id), nullable=False, index=True
    )
    location = db.Column(db.Integer, db.ForeignKey(MRLocation.id), nullable=False)

    payment_terms = db.Column(db.String(200), nullable=False)

    mr_review_date = db.Column(db.DateTime(), nullable=True)
    mr_review_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )

    vendor_coordinator = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )
    vendor_coordinator_rel = db.relationship("User", foreign_keys=[vendor_coordinator])
    vendor_coordinator_review_date = db.Column(db.DateTime(), nullable=True, index=True)
    vendor_coordinator_review_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )

    po_number = db.Column(db.String(50), nullable=True, index=True)
    po_created_date = db.Column(db.DateTime(), nullable=True, index=True)
    po_created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )

    po_review_date = db.Column(db.DateTime(), nullable=True, index=True)
    po_review_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )

    po_approved_date = db.Column(db.DateTime(), nullable=True, index=True)
    po_approved_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )
    remarks = db.Column(db.String(500), nullable=True)
    vendor_informed = db.Column(db.Boolean, nullable=False, default=False, index=True)
    vendor_informed_date = db.Column(db.DateTime(), nullable=True, index=True)

    po_released_date = db.Column(db.DateTime(), nullable=True, index=True)
    po_released_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=True, index=True
    )
    po_drive_id = db.Column(db.String(1000), nullable=True)
    accepted_terms_drive_id = db.Column(db.String(1000), nullable=True)
    jobwork_out_order_no = db.Column(db.String(100), nullable=True)
    material_out_challan_no = db.Column(db.String(100), nullable=True)
    material_out_challan_drive_id = db.Column(db.String(1000), nullable=True)

    purchase_booking_ref_number = db.Column(db.String(50), nullable=True, index=True)
    purchase_booking_ref_date = db.Column(db.Date(), nullable=True, index=True)

    snooze_date = db.Column(db.Date(), nullable=True)
    created_by = db.Column(
        db.Integer, db.ForeignKey(User.id), nullable=False, index=True
    )
    created_at = db.Column(db.DateTime(), default=helpers.get_ist_now, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False)
    updated_at = db.Column(
        db.DateTime(),
        default=helpers.get_ist_now,
        onupdate=helpers.get_ist_now,
        nullable=False,
    )
    grn = db.Column(db.Boolean, nullable=False, default=True)

    # Quality and Return Terms
    apply_quality_return_terms = db.Column(db.Boolean, nullable=False, default=False)

    # Logistic Details (First Delivery Transportation)
    logistic_cost_bearer = db.Column(db.String(20), nullable=True)  # VENDOR / COMPANY / SPLIT
    logistic_vendor_percentage = db.Column(db.Numeric(5, 2), nullable=True)
    logistic_company_percentage = db.Column(db.Numeric(5, 2), nullable=True)
    logistic_mode_of_transport = db.Column(db.String(100), nullable=True)

    @classmethod
    def get_by_id(cls, id):
        return (
            cls.query.options(
                selectinload(cls.advances),
                selectinload(cls.amount_bifurcations),
                selectinload(cls.quality_return_terms),
                selectinload(cls.delivery_timeline),
                selectinload(cls.payment_timeline),
                selectinload(cls.vendor),
                selectinload(cls.vendor_coordinator_rel),
            )
            .filter(cls.id == id)
            .first()
        )

    @classmethod
    def get_by_owner(cls, owner):
        """Retrieves all MRs from its owner."""
        return cls.query.filter(cls.owner == owner).all()

    @classmethod
    def get_by_mr_date(cls, mr_date):
        """Retrieves all MRs from MR Creation date."""
        return cls.query.filter(cls.date == mr_date).all()

    @classmethod
    def get_by_date_range(cls, start_date, end_date):
        """Retrieves all MRs from the given date range (inclusive)."""
        return cls.query.filter(cls.date >= start_date, cls.date <= end_date).all()

    @classmethod
    def get_by_vendor_code(cls, vendor_code):
        """Retrieves all MRs from Vendor codes."""
        return cls.query.filter(cls.vendor_code == vendor_code).all()

    @classmethod
    def get_by_type(cls, type):
        """Retrieves all MRs from the MR Type."""
        return cls.query.filter(cls.type == type).all()

    @classmethod
    def get_by_type_date_range(cls, type, start_date, end_date):
        """Retrieves all MRs from the MR Type within the given dates (inclusive)."""
        return (
            cls.query.filter(cls.date >= start_date, cls.date <= end_date)
            .filter(cls.type == type)
            .all()
        )

    @classmethod
    def get_by_department(cls, department):
        """Retrieves all MRs from the Department."""
        return cls.query.filter(cls.department == department).all()

    @classmethod
    def get_by_department_date_range(cls, department, start_date, end_date):
        """Retrieves all MRs from the Department within the given dates (inclusive)."""
        return (
            cls.query.filter(cls.date >= start_date, cls.date <= end_date)
            .filter(cls.department == department)
            .all()
        )

    @classmethod
    def get_by_reason(cls, reason):
        """Retrieves all MRs from the Reason."""
        return cls.query.filter(cls.reason == reason).all()

    @classmethod
    def get_by_reason_date_range(cls, reason, start_date, end_date):
        """Retrieves all MRs from the Reason within the given dates (inclusive)."""
        return (
            cls.query.filter(cls.date >= start_date, cls.date <= end_date)
            .filter(cls.reason == reason)
            .all()
        )

    @classmethod
    def get_by_po_number(cls, po_number):
        """Retrives the MR from the PO Number."""
        return cls.query.filter(cls.po_number == po_number).first()

    @classmethod
    def get_by_po_created_date(cls, date):
        """Retrives all MRs whose PO are created on the given date."""
        return cls.query.filter(cls.po_created_date == date).all()

    @classmethod
    def get_by_po_created_date_range(cls, start_date, end_date):
        """Retrives all MRs whose PO are created within the given dates (inclusive)."""
        return cls.query.filter(
            cls.po_created_date >= start_date, cls.po_created_date <= end_date
        ).all()

    @classmethod
    def get_by_po_created_by_date_range(cls, po_created_by, start_date, end_date):
        """Retrieves all MRs whose PO are created by the given user within the given dates (inclusive)."""
        return (
            cls.query.filter(
                cls.po_created_date >= start_date, cls.po_created_date <= end_date
            )
            .filter(cls.po_created_by == po_created_by)
            .all()
        )

    @classmethod
    def get_by_po_review_date(cls, date):
        """Retrieves all MRs whose PO are reviewd on the given date."""
        return cls.query.filter(cls.po_review_date == date).all()

    @classmethod
    def get_by_po_review_date_range(cls, start_date, end_date):
        """Retrievs all MRs whose PO are reviewed within the given dates (inclusive)."""
        return cls.query.filter(
            cls.po_review_date >= start_date, cls.po_review_date <= end_date
        ).all()

    @classmethod
    def get_by_po_review_by_date_range(cls, po_review_by, start_date, end_date):
        """Retrieves all MRs whose PO are reviewed by the given the user within the given dates (inclusive)."""
        return (
            cls.query.filter(
                cls.po_review_date >= start_date, cls.po_review_date <= end_date
            )
            .filter(cls.po_review_by == po_review_by)
            .all()
        )

    @classmethod
    def get_by_po_approved_date(cls, date):
        """Retrieves all MRs whose PO are approved on the given date."""
        return cls.query.filter(cls.po_approved_date == date).all()

    @classmethod
    def get_by_po_approved_date_range(cls, start_date, end_date):
        """Retrieves all MRs whose PO are approved within the given dates (inclusive)."""
        return cls.query.filter(
            cls.po_approved_date >= start_date, cls.po_approved_date <= end_date
        ).all()

    @classmethod
    def get_by_po_approved_by_date_range(cls, po_approved_by, start_date, end_date):
        """Retrieves all MRs whose PO are approved by the given user within the given dates (inclusive)."""
        return (
            cls.query.filter(
                cls.po_approved_date >= start_date, cls.po_approved_date <= end_date
            )
            .filter(cls.po_approved_by == po_approved_by)
            .all()
        )

    @classmethod
    def get_by_purchase_booking_ref_no(cls, purchase_booking_ref_number):
        """Retrieves the MR from the Purchase Booking Reference Number."""
        return cls.query.filter(
            cls.purchase_booking_ref_number == purchase_booking_ref_number
        ).first()

    @classmethod
    def get_by_purchase_booking_ref_date(cls, purchase_booking_ref_date):
        """Retrives all MRs with the given Purchase Booking Reference Date."""
        return cls.query.filter(
            cls.purchase_booking_ref_date == purchase_booking_ref_date
        ).all()

    @classmethod
    def get_by_purchase_booking_ref_date_range(cls, start_date, end_date):
        """Retrieves all MRs with the Purchase Booking Reference Date within the given dates (inclusive)."""
        return cls.query.filter(
            cls.purchase_booking_ref_date >= start_date,
            cls.purchase_booking_ref_date <= end_date,
        ).all()

    @classmethod
    def get_new_mrs(cls):
        """Retrieves all OPEN MRs (vendor not informed yet)."""
        return (
            cls.query.filter(cls.vendor_informed.is_(False))
            .order_by(cls.id.asc())
            .all()
        )

        # MRs which are not yet approved
        # return (
        #     cls.query.filter(cls.po_approved_date.is_(None))
        #     .order_by(cls.id.asc())
        #     .all()
        # )

    @classmethod
    def get_released_mrs_by_vendor_code(cls, vendor_code):
        """Retrieves all MRs which are released — approved and PO uploaded — by Vendor Code."""
        return cls.query.filter(
            # cls.po_approved_date.isnot(None),
            cls.po_drive_id.isnot(None),
            cls.vendor_code == vendor_code,
        ).all()

    @classmethod
    def get_all(cls):
        """Retrieves all CLOSED MRs (vendor informed)."""
        return (
            cls.query.filter(cls.vendor_informed.is_(True)).order_by(cls.id.asc()).all()
        )

    @classmethod
    def get_all_with_priority(cls, only_new=False, page=None, limit=None, search=None):
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
        from core.models.procurement.pr import PR
        from core.models.user.user import User as UserModel
        from core.models.procurement.mr_type import MRType
        from sqlalchemy import or_
        from sqlalchemy.orm import aliased

        # Alias User table twice: once for vendor, once for owner
        VendorAlias = aliased(UserModel, name="vendor_alias")
        OwnerAlias = aliased(UserModel, name="owner_alias")

        # Query MR and check if ANY linked PR is marked as priority
        # Also join vendor (User) and MRType for name-based searching
        query = (
            db.session.query(cls, db.func.bool_or(PR.is_priority).label("is_priority"))
            .outerjoin(SkuPRBifurcation, SkuPRBifurcation.mrid == cls.id)
            .outerjoin(PR, PR.id == SkuPRBifurcation.prid)
            .outerjoin(VendorAlias, VendorAlias.id == cls.vendor_code)
            .outerjoin(OwnerAlias, OwnerAlias.id == cls.owner)
            .outerjoin(MRType, MRType.id == cls.type)
            .options(
                selectinload(cls.quality_return_terms),
                selectinload(cls.delivery_timeline),
                selectinload(cls.payment_timeline),
                selectinload(cls.vendor_coordinator_rel),
            )
        )

        if only_new:
            # Matches your get_new_mrs filter
            query = query.filter(cls.vendor_informed.is_(False))
        else:
            # Matches your get_all filter
            query = query.filter(cls.vendor_informed.is_(True))

        if search:
            query = query.filter(or_(
                db.cast(cls.id, db.String).ilike(f"%{search}%"),
                cls.details.ilike(f"%{search}%"),
                MRType.name.ilike(f"%{search}%"),
                VendorAlias.name.ilike(f"%{search}%"),
                OwnerAlias.email.ilike(f"%{search}%"),
                cls.po_number.ilike(f"%{search}%"),
            ))

        # Order by PO ID descending as requested by user recently for all MRs
        query = query.group_by(cls.id, VendorAlias.id, OwnerAlias.id, MRType.id).order_by(db.desc("is_priority"), cls.id.desc())

        if page is not None and limit is not None:
            paginated = query.paginate(page=page, per_page=limit, error_out=False)
            return paginated.items, paginated.total
        
        return query.all(), None
