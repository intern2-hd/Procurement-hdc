from sqlalchemy import or_, String, cast, func, text
from core import db
from core.libs import helpers
from core.models.user.user import User
from sqlalchemy.orm import load_only
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_type import MRType


class PR(db.Model):
    __tablename__ = "pr"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, nullable=False)
    owner = db.Column(db.Integer, db.ForeignKey(User.id), nullable=False, index=True)
    date = db.Column(db.Date(), default=helpers.get_today_date, nullable=False)
    is_new = db.Column(db.Boolean, nullable=False, default=False, index=True)
    remarks = db.Column(db.String(200), nullable=True)
    pr_reviewed_date = db.Column(db.DateTime(), nullable=True)
    pr_reviewed_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    pr_approved_date = db.Column(db.DateTime(), nullable=True)
    pr_approved_by = db.Column(db.Integer, db.ForeignKey(User.id), nullable=True)
    is_priority = db.Column(db.Boolean, nullable=False, default=False, index=True)
    location = db.Column(db.String(100), server_default="Ahmedabad", nullable=False)
    type = db.Column(db.Integer, db.ForeignKey(MRType.id), nullable=True)
    department = db.Column(db.Integer, db.ForeignKey(MRDepartment.id), nullable=True)
    reason = db.Column(db.Integer, db.ForeignKey(MRReason.id), nullable=True)

    # Relationships for easier querying
    pr_type = db.relationship("MRType")
    pr_dept = db.relationship("MRDepartment")
    pr_rsn = db.relationship("MRReason")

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
    # Relationship: one PR → many ExtraChargesBifurcation
    extra_charges = db.relationship(
        "ExtraChargesBifurcation",
        back_populates="pr",
        cascade="all, delete-orphan",
    )

    job_works = db.relationship(
        "core.models.procurement.job_work.JobWork", back_populates="pr", cascade="all, delete-orphan"
    )

    @classmethod
    def get_by_id(cls, id):
        """Retrieves the PR from its id."""
        return cls.query.filter(cls.id == id).first()

    @classmethod
    def get_by_owner(cls, owner):
        """Retrieves the PR from its owner."""
        return cls.query.filter(cls.owner == owner).all()

    @classmethod
    def get_all_paginated(cls, limit, offset, search="", is_new=None):
        query = cls.query.join(User, User.id == cls.owner)
        if is_new is not None:
            query = query.filter(cls.is_new == is_new)

        if search:
            search_str = f"%{search}%"
            query = query.filter(
                or_(
                    cast(cls.id, String).ilike(search_str),
                    cast(cls.owner, String).ilike(search_str),
                    User.email.ilike(search_str),
                )
            )

        # total BEFORE pagination
        total = query.count()

        prs = query.order_by(cls.id.desc()).limit(limit).offset(offset).all()
        return prs, total

    @classmethod
    def get_new_paginated(cls, limit, offset, search=""):
        query = cls.query.filter(cls.is_new == True)

        query = query.join(User, User.id == cls.owner)

        if search:
            search_str = f"%{search}%"
            query = query.filter(
                or_(
                    cast(cls.id, String).ilike(search_str),
                    cast(cls.owner, String).ilike(search_str),
                    User.email.ilike(search_str),
                )
            )
        # total BEFORE pagination
        total = query.count()

        prs = query.order_by(cls.id.desc()).limit(limit).offset(offset).all()

        return prs, total

    @classmethod
    def get_rfqs_status_for_prs(cls, pr_ids):
        """
        Returns: {prid: True/False}
        True  = all SKUs have rfqid
        False = any SKU has NULL rfqid
        """
        results = (
            db.session.execute(
                text(
                    """
                SELECT
                    spb.prid,
                    CASE
                        WHEN COUNT(*) = SUM(CASE WHEN spb.rfqid IS NOT NULL THEN 1 ELSE 0 END)
                        THEN TRUE
                        ELSE FALSE
                    END AS rfq_raised
                FROM sku_pr_bifurcation spb
                WHERE spb.prid = ANY(:prids)
                GROUP BY spb.prid
            """
                ),
                {"prids": pr_ids},
            )
            .mappings()
            .all()
        )

        return {row["prid"]: row["rfq_raised"] for row in results}

    @classmethod
    def get_mr_status_for_prs(cls, pr_ids):
        """
        Returns: {prid: True/False}
        True  = all SKUs have mrid
        False = any SKU has NULL mrid
        """
        results = (
            db.session.execute(
                text(
                    """
                    SELECT
                        spb.prid,
                        CASE
                            WHEN COUNT(*) = SUM(CASE WHEN spb.mrid IS NOT NULL THEN 1 ELSE 0 END)
                            THEN TRUE
                            ELSE FALSE
                        END AS mr_raised
                    FROM sku_pr_bifurcation spb
                    WHERE spb.prid = ANY(:prids)
                    GROUP BY spb.prid
                    """
                ),
                {"prids": pr_ids},
            )
            .mappings()
            .all()
        )

        return {row["prid"]: row["mr_raised"] for row in results}

    @classmethod
    def get_po_release_status_for_prs(cls, pr_ids):
        """
        Returns: {prid: True/False}
        True  = All SKUs have an associated MR AND all those MRs have a po_drive_id
        False = Any SKU is missing an MR OR any linked MR is missing a po_drive_id
        """
        from core.models.procurement.mr import MR  # Local import to avoid circle
        from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation

        results = (
            db.session.execute(
                text(
                    """
                    SELECT
                        spb.prid,
                        CASE
                            WHEN COUNT(*) = SUM(CASE WHEN m.po_drive_id IS NOT NULL THEN 1 ELSE 0 END)
                            THEN TRUE
                            ELSE FALSE
                        END AS po_released
                    FROM sku_pr_bifurcation spb
                    LEFT JOIN mr m ON spb.mrid = m.id
                    WHERE spb.prid = ANY(:prids)
                    GROUP BY spb.prid
                    """
                ),
                {"prids": pr_ids},
            )
            .mappings()
            .all()
        )

        return {row["prid"]: row["po_released"] for row in results}

    @classmethod
    def get_lifecycle_timestamps(cls, pr_ids):
        """
        Returns: {prid: {rfq_date, mr_date, po_released_date}}
        """
        results = (
            db.session.execute(
                text(
                    """
                    SELECT
                        spb.prid,
                        MAX(r.created_at) AS rfq_date,
                        MAX(m.created_at) AS mr_date,
                        MAX(m.po_released_date) AS po_released_date
                    FROM sku_pr_bifurcation spb
                    LEFT JOIN rfq r ON spb.rfqid = r.id
                    LEFT JOIN mr m ON spb.mrid = m.id
                    WHERE spb.prid = ANY(:prids)
                    GROUP BY spb.prid
                    """
                ),
                {"prids": pr_ids},
            )
            .mappings()
            .all()
        )

        return {
            row["prid"]: {
                "rfq_date": row["rfq_date"],
                "mr_date": row["mr_date"],
                "po_released_date": row["po_released_date"],
            }
            for row in results
        }

    @classmethod
    def get_jobwork_bom_issue_for_prs(cls, pr_ids, job_work_type_id):
        """
        Returns: {prid: True/False}

        True  = PR is Job Work type AND
                at least one job_work row has missing bom_data
        False = otherwise
        """
        results = (
            db.session.execute(
                text(
                    """
                    SELECT
                        pr.id AS prid,
                        CASE
                            WHEN pr.type = :job_work_type_id
                                AND COUNT(jw.id) > 0
                                AND SUM(
                                    CASE
                                        WHEN jw.bom_data IS NULL
                                            OR jw.bom_data::jsonb = '[]'::jsonb
                                        THEN 1 ELSE 0
                                    END
                                ) > 0
                            THEN TRUE
                            ELSE FALSE
                        END AS has_bom_issue
                    FROM pr
                    LEFT JOIN job_work jw ON jw.prid = pr.id
                    WHERE pr.id = ANY(:prids)
                    GROUP BY pr.id, pr.type
                """
                ),
                {
                    "prids": pr_ids,
                    "job_work_type_id": job_work_type_id,
                },
            )
            .mappings()
            .all()
        )

        return {row["prid"]: row["has_bom_issue"] for row in results}
