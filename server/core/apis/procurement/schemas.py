from core import ma
from core.models.procurement.amount_bifurcation import AmountBifurcation
from core.models.procurement.budget import Budget
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from core.models.procurement.invoice import Invoice
from core.models.procurement.mr import MR
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_type import MRType
from core.models.procurement.sku_bifurcation import SkuBifurcation
from core.models.procurement.mr_type import MRType
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from core.models.procurement.budget import Budget
from core.models.procurement.amount_bifurcation import AmountBifurcation
from core.models.procurement.inventory import Inventory
from core.models.procurement.godown_inventory import GodownInventory
from core.models.procurement.rfq import RFQ
from core.models.procurement.sku_rfq_bifurcation import SkuRFQBifurcation
from core.models.procurement.sku_vendor_rfq_bifurcaiton import SkuVendorRFQBifurcation
from core.models.procurement.pr import PR
from marshmallow import Schema, fields, validate
from core.libs.helpers import get_view_timestamp
from core.models.procurement.payment import POAdvance, Payment

from core.models.procurement.sku_pr_bifurcation import (
    SkuPRBifurcation as SkuPRBifurcationModel,
)


# Purchase Order Schema
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.procurement.open_purchase_order import PurchaseOrderRemarks


from core.models.procurement.job_work import JobWork


from core.models.procurement.quality_return_terms import QualityReturnTerms
from core.models.procurement.mr_delivery_timeline import MRDeliveryTimeline
from core.models.procurement.mr_payment_timeline import MRPaymentTimeline


class MRPaymentTimelineSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MRPaymentTimeline
        load_instance = True
        include_fk = True

    credit_days = ma.auto_field()
    linked_delivery_label = ma.auto_field()
    payment_date_formatted = fields.Method("get_payment_date_formatted")

    def get_payment_date_formatted(self, obj):
        if obj and getattr(obj, "payment_date", None):
            return obj.payment_date.strftime("%d %b %Y")
        return None


mr_payment_timeline_schema = MRPaymentTimelineSchema()
mr_payment_timelines_schema = MRPaymentTimelineSchema(many=True)


class MRDeliveryTimelineSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MRDeliveryTimeline
        load_instance = True
        include_fk = True

    sku = fields.Method("get_sku")
    product_name = fields.Method("get_product_name")
    delivery_date_formatted = fields.Method("get_delivery_date_formatted")

    def get_sku(self, obj):
        if obj and getattr(obj, "product", None):
            return obj.product.sku
        return None

    def get_product_name(self, obj):
        if obj and getattr(obj, "product", None):
            return obj.product.name
        return None

    def get_delivery_date_formatted(self, obj):
        if obj and getattr(obj, "delivery_date", None):
            return obj.delivery_date.strftime("%d %b %Y")
        return None


mr_delivery_timeline_schema = MRDeliveryTimelineSchema()
mr_delivery_timelines_schema = MRDeliveryTimelineSchema(many=True)


class QualityReturnTermsSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = QualityReturnTerms
        load_instance = True
        include_fk = True

    transport_cost_responsibility = fields.Method("get_transport_cost_responsibility")

    def get_transport_cost_responsibility(self, obj):
        if obj and getattr(obj, "transport_cost_responsibility", None):
            val = obj.transport_cost_responsibility
            return val.value if hasattr(val, "value") else str(val)
        return None


class MRSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MR
        load_instance = True
        include_relationships = True

    is_priority = fields.Boolean(dump_only=True)
    id = ma.auto_field()
    owner = ma.auto_field()
    date = ma.auto_field()
    details = ma.auto_field()
    grn = ma.auto_field()
    vendor_code = ma.auto_field()
    purchase_state = ma.auto_field()
    total_amount = ma.auto_field()
    type = ma.auto_field()
    department = ma.auto_field()
    reason = ma.auto_field()
    location = ma.auto_field()
    payment_terms = ma.auto_field()

    apply_quality_return_terms = ma.auto_field()
    quality_return_terms = fields.Nested(QualityReturnTermsSchema)
    delivery_timeline = fields.Nested(MRDeliveryTimelineSchema, many=True)
    payment_timeline = fields.Nested(MRPaymentTimelineSchema, many=True)

    # Logistic Details
    logistic_cost_bearer = ma.auto_field()
    logistic_vendor_percentage = ma.auto_field()
    logistic_company_percentage = ma.auto_field()
    logistic_mode_of_transport = ma.auto_field()

    po_number = ma.auto_field()
    jobwork_out_order_no = ma.auto_field()
    material_out_challan_no = ma.auto_field()
    material_out_challan_drive_id = fields.Method("get_material_out_challan_drive_id")
    po_drive_id = fields.Method("get_po_drive_id")
    vendor_informed_date = ma.auto_field()
    po_released_date = ma.auto_field()

    # Formatted fields for frontend
    po_created_date_formatted = fields.Method("get_po_created_date_formatted")
    po_review_date_formatted = fields.Method("get_po_review_date_formatted")
    po_approved_date_formatted = fields.Method("get_po_approved_date_formatted")
    mr_review_date_formatted = fields.Method("get_mr_review_date_formatted")
    po_released_date_formatted = fields.Method("get_po_released_date_formatted")
    vendor_informed_date_formatted = fields.Method("get_vendor_informed_date_formatted")

    def get_po_created_date_formatted(self, obj):
        return get_view_timestamp(obj.po_created_date)

    def get_po_review_date_formatted(self, obj):
        return get_view_timestamp(obj.po_review_date)

    def get_po_approved_date_formatted(self, obj):
        return get_view_timestamp(obj.po_approved_date)

    def get_mr_review_date_formatted(self, obj):
        return get_view_timestamp(obj.mr_review_date)

    vendor_coordinator = ma.auto_field()
    vendor_coordinator_review_date = ma.auto_field()
    vendor_coordinator_review_by = ma.auto_field()
    vendor_coordinator_review_date_formatted = fields.Method("get_vendor_coordinator_review_date_formatted")
    vendor_coordinator_name = fields.Method("get_vendor_coordinator_name")

    def get_vendor_coordinator_review_date_formatted(self, obj):
        return get_view_timestamp(getattr(obj, "vendor_coordinator_review_date", None))

    def get_vendor_coordinator_name(self, obj):
        if getattr(obj, "vendor_coordinator_rel", None):
            return obj.vendor_coordinator_rel.name or obj.vendor_coordinator_rel.email
        if getattr(obj, "vendor_coordinator", None):
            from core.models.user.user import User
            u = User.get_by_id(obj.vendor_coordinator)
            return u.name or u.email if u else None
        return None

    def get_po_released_date_formatted(self, obj):
        return get_view_timestamp(obj.po_released_date)

    def get_vendor_informed_date_formatted(self, obj):
        return get_view_timestamp(obj.vendor_informed_date)

    def get_po_drive_id(self, obj):
        from core.libs.azure_blob import get_sas_url

        if not getattr(obj, "po_drive_id", None):
            return None
        return get_sas_url(obj.po_drive_id, is_image=False)

    def get_material_out_challan_drive_id(self, obj):
        from core.libs.azure_blob import get_sas_url

        if not getattr(obj, "material_out_challan_drive_id", None):
            return None
    is_jobwork_material_final_issued = fields.Method("get_is_jobwork_material_final_issued")

    def get_is_jobwork_material_final_issued(self, obj):
        """
        Returns:
          True  — all JobWorkPlan items are Final Issued (safe to upload PO)
          False — a plan exists but ≥1 item is NOT Final Issued (block upload)
          None  — no JobWorkPlan linked (legacy MR); upload gate is N/A
        """
        try:
            from core.models.procurement.mr_type import MRType
            job_work_type = MRType.get_by_name("Job Work")
            if not job_work_type or obj.type != job_work_type.id:
                return True  # Not a Job Work MR — no restriction

            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
            from core.models.Worker.JobWorkPlan import JobWorkPlan, MaterialIssueStatusEnum
            from core import db

            pr_links = (
                db.session.query(SkuPRBifurcation.prid)
                .filter(SkuPRBifurcation.mrid == obj.id)
                .distinct()
                .all()
            )
            pr_ids = [row.prid for row in pr_links if row.prid]
            if not pr_ids:
                # No PRs linked at all — legacy MR, not applicable
                return None

            plans = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
            if not plans:
                # PRs exist but no JobWorkPlan created — legacy MR, not applicable
                return None

            for plan in plans:
                if not plan.items:
                    return False
                for item in plan.items:
                    status = getattr(item, "material_issue_status", None)
                    status_val = status.value if hasattr(status, "value") else str(status)
                    if status_val not in ["Final Issued", "Final_Issued"]:
                        return False

            return True
        except Exception:
            return True

    jobwork_plans = fields.Method("get_jobwork_plans")

    def get_jobwork_plans(self, obj):
        try:
            from core.models.procurement.mr_type import MRType
            job_work_type = MRType.get_by_name("Job Work")
            if not job_work_type or obj.type != job_work_type.id:
                return []

            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
            from core.models.Worker.JobWorkPlan import JobWorkPlan
            from core import db

            pr_links = (
                db.session.query(SkuPRBifurcation.prid)
                .filter(SkuPRBifurcation.mrid == obj.id)
                .distinct()
                .all()
            )
            pr_ids = [row.prid for row in pr_links if row.prid]
            if not pr_ids:
                return []

            plans = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
            res = []
            for plan in plans:
                items_data = []
                all_final = True
                for item in plan.items:
                    status = getattr(item, "material_issue_status", None)
                    status_str = (
                        status.value if hasattr(status, "value") else str(status or "Pending")
                    )
                    if status_str not in ["Final Issued", "Final_Issued"]:
                        all_final = False
                    items_data.append({
                        "id": item.id,
                        "sku_id": item.sku_id,
                        "sku": item.product.sku if item.product else None,
                        "product_name": item.product.name if item.product else None,
                        "qty": item.qty,
                        "material_issue_status": status_str,
                    })
                if not plan.items:
                    all_final = False

                res.append({
                    "id": plan.id,
                    "plan_name": plan.plan_name,
                    "pr_id": plan.pr_id,
                    "location": plan.location,
                    "status": (
                        plan.status.value if hasattr(plan.status, "value") else str(plan.status)
                    ),
                    "all_material_final_issued": all_final,
                    "items": items_data,
                })
            return res
        except Exception:
            return []

    advances = ma.Nested("POAdvanceSchema", many=True)
    amount_bifurcations = ma.Nested("AmountBifurcationSchema", many=True)


# Sentinel used by MRLightSchema to detect when _jw_status_prefetched has been set
# (distinguishes between "not set" and "set to None")
_SENTINEL = object()


class MRLightSchema(ma.SQLAlchemyAutoSchema):

    class Meta:
        model = MR
        load_instance = True
        include_relationships = False  # critical: no joins

    # explicitly include only what you need for the list page
    is_priority = fields.Boolean(dump_only=True)
    id = ma.auto_field()
    owner = ma.auto_field()
    date = ma.auto_field()
    details = ma.auto_field()
    grn = ma.auto_field()
    vendor_code = ma.auto_field()
    purchase_state = ma.auto_field()
    total_amount = ma.auto_field()
    type = ma.auto_field()
    department = ma.auto_field()
    reason = ma.auto_field()
    location = ma.auto_field()
    payment_terms = ma.auto_field()
    apply_quality_return_terms = ma.auto_field()
    quality_return_terms = fields.Nested(QualityReturnTermsSchema)
    delivery_timeline = fields.Nested(MRDeliveryTimelineSchema, many=True)
    payment_timeline = fields.Nested(MRPaymentTimelineSchema, many=True)

    # Logistic Details
    logistic_cost_bearer = ma.auto_field()
    logistic_vendor_percentage = ma.auto_field()
    logistic_company_percentage = ma.auto_field()
    logistic_mode_of_transport = ma.auto_field()
    po_number = ma.auto_field()
    po_due_date = ma.auto_field()
    revised_po_due_date = ma.auto_field()
    jobwork_out_order_no = ma.auto_field()
    material_out_challan_no = ma.auto_field()
    po_created_date = ma.auto_field()
    po_created_by = ma.auto_field()
    vendor_coordinator = ma.auto_field()
    vendor_coordinator_review_date = ma.auto_field()
    vendor_coordinator_review_by = ma.auto_field()
    vendor_coordinator_review_date_formatted = fields.Method("get_vendor_coordinator_review_date_formatted")
    vendor_coordinator_name = fields.Method("get_vendor_coordinator_name")

    def get_vendor_coordinator_review_date_formatted(self, obj):
        return get_view_timestamp(getattr(obj, "vendor_coordinator_review_date", None))

    def get_vendor_coordinator_name(self, obj):
        if getattr(obj, "vendor_coordinator_rel", None):
            return obj.vendor_coordinator_rel.name or obj.vendor_coordinator_rel.email
        if getattr(obj, "vendor_coordinator", None):
            from core.models.user.user import User
            u = User.get_by_id(obj.vendor_coordinator)
            return u.name or u.email if u else None
        return None

    po_review_date = ma.auto_field()
    po_review_by = ma.auto_field()
    po_approved_date = ma.auto_field()
    po_approved_by = ma.auto_field()
    remarks = ma.auto_field()
    purchase_booking_ref_number = ma.auto_field()
    purchase_booking_ref_date = ma.auto_field()
    snooze_date = ma.auto_field()
    date = ma.auto_field()
    created_at = ma.auto_field()
    updated_at = ma.auto_field()
    vendor_informed_date = ma.auto_field()
    po_released_date = ma.auto_field()

    po_drive_id = fields.Method("get_po_drive_id")
    material_out_challan_drive_id = fields.Method("get_material_out_challan_drive_id")

    def get_po_drive_id(self, obj):
        from core.libs.azure_blob import get_sas_url

        if not getattr(obj, "po_drive_id", None):
            return None
        return get_sas_url(obj.po_drive_id, is_image=False)

    def get_material_out_challan_drive_id(self, obj):
        from core.libs.azure_blob import get_sas_url

        if not getattr(obj, "material_out_challan_drive_id", None):
            return None
        return get_sas_url(obj.material_out_challan_drive_id, is_image=False)

    # Formatted fields for frontend
    po_created_date_formatted = fields.Method("get_po_created_date_formatted")
    mr_review_date_formatted = fields.Method("get_mr_review_date_formatted")
    po_approved_date_formatted = fields.Method("get_po_approved_date_formatted")
    po_released_date_formatted = fields.Method("get_po_released_date_formatted")
    vendor_informed_date_formatted = fields.Method("get_vendor_informed_date_formatted")

    def get_po_created_date_formatted(self, obj):
        return get_view_timestamp(obj.po_created_date)

    def get_mr_review_date_formatted(self, obj):
        return get_view_timestamp(obj.mr_review_date)

    def get_po_approved_date_formatted(self, obj):
        return get_view_timestamp(obj.po_approved_date)

    def get_po_released_date_formatted(self, obj):
        return get_view_timestamp(obj.po_released_date)

    def get_vendor_informed_date_formatted(self, obj):
        return get_view_timestamp(obj.vendor_informed_date)

    is_jobwork_material_final_issued = fields.Method("get_is_jobwork_material_final_issued")

    # Cache the Job Work MRType ID so we don't re-query the DB once per row per request
    _job_work_type_id_cache = None
    _job_work_type_id_checked = False

    @classmethod
    def _get_job_work_type_id(cls):
        if not cls._job_work_type_id_checked:
            from core.models.procurement.mr_type import MRType
            jw = MRType.get_by_name("Job Work")
            cls._job_work_type_id_cache = jw.id if jw else None
            cls._job_work_type_id_checked = True
        return cls._job_work_type_id_cache

    def get_is_jobwork_material_final_issued(self, obj):
        """
        Returns:
          True  — all JobWorkPlan items are Final Issued (safe to upload PO)
          False — a plan exists but ≥1 item is NOT Final Issued (block upload)
          None  — no JobWorkPlan linked (legacy MR); upload gate is N/A

        Fast path: if _jw_status_prefetched is set by _batch_compute_jobwork_status
        in the API route, return it directly to avoid any DB queries.
        """
        # Fast path: use pre-computed batch result (set by API route before dump)
        prefetched = getattr(obj, "_jw_status_prefetched", _SENTINEL)
        if prefetched is not _SENTINEL:
            return prefetched

        # Fallback (e.g. single-record GET via MRSchema): compute per-row
        try:
            job_work_type_id = self.__class__._get_job_work_type_id()
            if not job_work_type_id or obj.type != job_work_type_id:
                return True  # Not a Job Work MR — no restriction

            from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
            from core.models.Worker.JobWorkPlan import JobWorkPlan, MaterialIssueStatusEnum
            from core import db

            pr_links = (
                db.session.query(SkuPRBifurcation.prid)
                .filter(SkuPRBifurcation.mrid == obj.id)
                .distinct()
                .all()
            )
            pr_ids = [row.prid for row in pr_links if row.prid]
            if not pr_ids:
                # No PRs linked at all — legacy MR, not applicable
                return None

            plans = JobWorkPlan.query.filter(JobWorkPlan.pr_id.in_(pr_ids)).all()
            if not plans:
                # PRs exist but no JobWorkPlan created — legacy MR, not applicable
                return None

            for plan in plans:
                if not plan.items:
                    return False
                for item in plan.items:
                    status = getattr(item, "material_issue_status", None)
                    status_val = status.value if hasattr(status, "value") else str(status)
                    if status_val not in ["Final Issued", "Final_Issued"]:
                        return False

            return True
        except Exception:
            return True




mr_light_schema = MRLightSchema(many=True)


# import these for creating dump dbs
mr_schema = MRSchema()
mrs_schema = MRSchema(many=True)


class POAdvanceSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = POAdvance
        load_instance = True

    id = ma.auto_field()
    mr_id = ma.auto_field()
    unit_type = ma.auto_field()
    value = ma.auto_field()
    due_date = ma.auto_field()
    calculated_amount = ma.auto_field()


class SkuBifurcationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = SkuBifurcation
        load_instance = True

    id = ma.auto_field()
    mrid = ma.auto_field()
    skuid = ma.auto_field()
    rate = ma.auto_field()
    qty = ma.auto_field()
    tax = ma.auto_field()
    comparative_statement = ma.auto_field()


# import these for creating dump dbs
sku_bifurcation_schema = SkuBifurcationSchema()
sku_bifurcations_schema = SkuBifurcationSchema(many=True)


class MRTypeSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MRType
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


# import these for creating dump dbs
mr_type_schema = MRTypeSchema()
mr_types_schema = MRTypeSchema(many=True)


class MRReasonSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MRReason
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


# import these for creating dump dbs
mr_reason_schema = MRReasonSchema()
mr_reasons_schema = MRReasonSchema(many=True)


class MRLocationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MRLocation
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


# import these for creating dump dbs
mr_location_schema = MRLocationSchema()
mr_locations_schema = MRLocationSchema(many=True)


class MRDepartmentSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = MRDepartment
        load_instance = True

    id = ma.auto_field()
    name = ma.auto_field()


# import these for creating dump dbs
mr_department_schema = MRDepartmentSchema()
mr_departments_schema = MRDepartmentSchema(many=True)


class ExtraChargesBifurcationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = ExtraChargesBifurcation
        load_instance = True

    id = ma.auto_field()
    mrid = ma.auto_field()
    prid = ma.auto_field()
    amount = ma.auto_field()
    tax = ma.auto_field()
    remarks = ma.auto_field()


# import these for creating dump dbs
extra_charges_bifurcation_schema = ExtraChargesBifurcationSchema()
extra_charges_bifurcations_schema = ExtraChargesBifurcationSchema(many=True)


class ExtraPrChargesBifurcationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = ExtraChargesBifurcation
        load_instance = True

    prid = ma.auto_field()
    amount = ma.auto_field()
    tax = ma.auto_field()
    remarks = ma.auto_field()


extra_charge_pr_bifurcation_schema = ExtraPrChargesBifurcationSchema()
extra_charges_pr_bifurcation_schema = ExtraPrChargesBifurcationSchema(many=True)


class BudgetSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Budget
        load_instance = True

    id = ma.auto_field()
    month = ma.auto_field()
    mr_type = ma.auto_field()
    amount = ma.auto_field()


# import these for creating dump dbs
budget_schema = BudgetSchema()
budgets_schema = BudgetSchema(many=True)


class AmountBifurcationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = AmountBifurcation
        load_instance = True

    id = ma.auto_field()
    mrid = ma.auto_field()
    amount = ma.auto_field()
    month = ma.auto_field()


# import these for creating dump dbs
amount_bifurcation_schema = AmountBifurcationSchema()
amount_bifurcations_schema = AmountBifurcationSchema(many=True)


class InvoiceSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Invoice
        load_instance = True

    id = ma.auto_field()
    mr_id = ma.auto_field()
    vendor_code = ma.auto_field()
    name = ma.auto_field()
    image_id = fields.Method("get_image_id")
    status = ma.auto_field()

    def get_image_id(self, obj):
        from core.libs.azure_blob import get_sas_url

        if not getattr(obj, "image_id", None):
            return None
        return get_sas_url(obj.image_id, is_image=False)


# import these for creating dump dbs
invoice_schema = InvoiceSchema()
invoices_schema = InvoiceSchema(many=True)


class InventorySchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = Inventory
        load_instance = True

    id = ma.auto_field()
    sku = ma.auto_field()
    total_quantity = ma.auto_field()
    total_value = ma.auto_field()

    quantity_30_days = ma.auto_field()
    value_30_days = ma.auto_field()

    quantity_30_60_days = ma.auto_field()
    value_30_60_days = ma.auto_field()

    quantity_60_90_days = ma.auto_field()
    value_60_90_days = ma.auto_field()

    quantity_90_180_days = ma.auto_field()
    value_90_180_days = ma.auto_field()

    quantity_180_365_days = ma.auto_field()
    value_180_365_days = ma.auto_field()

    quantity_365_days = ma.auto_field()
    value_365_days = ma.auto_field()

    quantity_negative_stock = ma.auto_field()
    updated_at = ma.auto_field()


# import these for creating dump dbs
inventory_schema = InventorySchema()
inventorys_schema = InventorySchema(many=True)


class GodownInventorySchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = GodownInventory
        load_instance = True
        include_fk = True

    id = ma.auto_field()
    location = ma.auto_field()
    product_id = ma.auto_field()
    qty = ma.auto_field()
    uom = ma.auto_field()
    last_tally_updated_at = ma.auto_field()
    sku = fields.Method("get_sku")
    product_name = fields.Method("get_product_name")

    def get_sku(self, obj):
        return obj.product.sku if obj and obj.product else None

    def get_product_name(self, obj):
        return obj.product.name if obj and obj.product else None


godown_inventory_schema = GodownInventorySchema()
godown_inventories_schema = GodownInventorySchema(many=True)


class RFQSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = RFQ
        load_instance = True

    id = ma.auto_field()
    due_date = ma.auto_field()
    vendor_code = ma.auto_field()
    owner = ma.auto_field()


# import these for creating dump dbs
rfq_schema = RFQSchema()
rfqs_schema = RFQSchema(many=True)


class SkuRFQBifurcationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = SkuRFQBifurcation
        load_instance = True

    id = ma.auto_field()
    rfqid = ma.auto_field()
    skuid = ma.auto_field()
    rate_suggested = ma.auto_field()
    qty_suggested = ma.auto_field()
    delivery_date_suggested = ma.auto_field()
    payment_terms_suggested = ma.auto_field()


# import these for creating dump dbs
sku_rfq_bifurcation_schema = SkuRFQBifurcationSchema()
sku_rfq_bifurcations_schema = SkuRFQBifurcationSchema(many=True)


class SkuVendorRFQBifurcationSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = SkuVendorRFQBifurcation
        load_instance = True

    id = ma.auto_field()
    rfqid = ma.auto_field()
    skuid = ma.auto_field()
    vendor_id = ma.auto_field()

    rate = ma.auto_field()
    qty = ma.auto_field()
    delivery_date = ma.auto_field()
    payment_terms = ma.auto_field()


# import these for creating dump dbs
sku_vendor_rfq_bifurcation_schema = SkuVendorRFQBifurcationSchema()
sku_vendor_rfq_bifurcations_schema = SkuVendorRFQBifurcationSchema(many=True)


class PaymentStatusSchema(ma.SQLAlchemyAutoSchema):
    """Schema for the payment status table."""

    class Meta:
        model = Payment
        load_instance = True
        exclude = ("updated_at",)

    id = ma.auto_field()
    date = ma.auto_field()
    ref_no = ma.auto_field()
    po_number = ma.auto_field()
    party_name = ma.auto_field()
    nature_of_expense = ma.auto_field()
    payment_type = ma.auto_field()
    amount = ma.auto_field()
    due_date = ma.auto_field()
    due_by_days = ma.auto_field()
    payment_done_date = ma.auto_field()
    jb_number = ma.auto_field()
    tally_no = ma.auto_field()
    status = ma.auto_field()
    remarks = ma.auto_field()
    activity_log = ma.auto_field()
    reviewed_at = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")
    approved_at = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")
    closed_at = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")
    created_at = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")


payment_status_schema = PaymentStatusSchema()
payments_status_schema = PaymentStatusSchema(many=True)


class OpenPurchaseOrderSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = OpenPurchaseOrder
        load_instance = True
        include_fk = True

    order_number = ma.auto_field()
    item_name = ma.auto_field()
    date = ma.auto_field()
    party_name = ma.auto_field()
    ordered_quantity = ma.auto_field()
    balance_quantity = ma.auto_field()
    rate = ma.auto_field()

    value = ma.auto_field()
    due_on = ma.auto_field()
    revised_due_on = ma.auto_field()
    overdue = ma.auto_field()
    is_open = ma.auto_field()


open_purchase_order_schema = OpenPurchaseOrderSchema()
open_purchase_orders_schema = OpenPurchaseOrderSchema(many=True)


class PurchaseOrderRemarksSchema(ma.SQLAlchemyAutoSchema):
    """Schema for reading remarks"""

    class Meta:
        model = PurchaseOrderRemarks
        load_instance = True

    id = ma.auto_field()
    order_number = ma.auto_field()

    remark = ma.auto_field()
    created_at = ma.auto_field()


purchase_order_remark_schema = PurchaseOrderRemarksSchema()
purchase_order_remarks_schema = PurchaseOrderRemarksSchema(many=True)


class PurchaseOrderRemarksCreateSchema(ma.Schema):
    """Schema for creating new remarks (POST)"""

    class Meta:
        model = PurchaseOrderRemarks
        load_instance = True

    order_number = ma.Str(required=True)
    item_name = ma.Str(required=True)
    remark = ma.Str(required=True)


create_remark_schema = PurchaseOrderRemarksCreateSchema()


class PRSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PR
        load_instance = True
        include_fk = True
        include_relationships = True  # make sure relationships get serialized

    is_priority = ma.auto_field()
    id = ma.auto_field()
    location = ma.auto_field()
    type = ma.auto_field()
    department = ma.auto_field()
    reason = ma.auto_field()
    owner = ma.auto_field()
    is_new = ma.auto_field()
    remarks = ma.auto_field()
    pr_reviewed_date = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")
    pr_reviewed_by = ma.auto_field()
    pr_approved_date = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")
    pr_approved_by = ma.auto_field()
    created_at = fields.DateTime(format="%Y-%m-%dT%H:%M:%S")

    # Formatted fields
    pr_raised_date_formatted = fields.Method("get_pr_raised_date_formatted")
    pr_reviewed_date_formatted = fields.Method("get_pr_reviewed_date_formatted")
    pr_approved_date_formatted = fields.Method("get_pr_approved_date_formatted")

    def get_pr_raised_date_formatted(self, obj):
        return get_view_timestamp(obj.created_at)

    def get_pr_reviewed_date_formatted(self, obj):
        return get_view_timestamp(obj.pr_reviewed_date)

    def get_pr_approved_date_formatted(self, obj):
        return get_view_timestamp(obj.pr_approved_date)

    # 👇 this must be inside the class
    extra_charges = ma.Nested("ExtraPrChargesBifurcationSchema", many=True)


# import these for creating dump dbs
pr_schema = PRSchema()
prs_schema = PRSchema(many=True)


class PRListSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = PR
        load_instance = True
        include_fk = True
        exclude = ("extra_charges", "job_works")

    location = ma.auto_field()
    type = ma.auto_field()
    department = ma.auto_field()
    reason = ma.auto_field()


pr_list_schema = PRListSchema(many=True)


class SkuPRBifurcation(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = SkuPRBifurcationModel
        load_instance = True

    id = ma.auto_field()
    prid = ma.auto_field()
    skuid = ma.auto_field()
    rfqid = ma.auto_field()
    mrid = ma.auto_field()
    qty = ma.auto_field()
    delivery_date = ma.auto_field()
    remarks = ma.auto_field()
    available_stock = fields.Int(dump_only=True)
    drr = fields.Float(dump_only=True)
    max_stock = fields.Int(dump_only=True)
    lead_time = fields.Int(dump_only=True)
    value_tag = fields.Str(dump_only=True)
    utilization_tag = fields.Str(dump_only=True)


# import these for creating dump dbs
sku_pr_bifurcation_schema = SkuPRBifurcation()
sku_pr_bifurcations_schema = SkuPRBifurcation(many=True)


class SkuPrMrBifurcation(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = SkuPRBifurcationModel
        load_instance = True
        include_fk = True

    id = ma.auto_field()

    mr = ma.Nested(MRSchema, only=("details", "date", "total_amount", "vendor_code"))


sku_pr_mr_schema = SkuPrMrBifurcation()
sku_pr_mr_schemas = SkuPrMrBifurcation(many=True)


class JobWorkSchema(ma.SQLAlchemyAutoSchema):
    class Meta:
        model = JobWork
        load_instance = True

    id = ma.auto_field()
    prid = ma.auto_field()
    vendor_code = ma.auto_field()
    skuid = ma.auto_field()
    qty = ma.auto_field()
    cop_in_house = ma.auto_field()
    cop_in_job = ma.auto_field()
    Vendor_rate = ma.auto_field()
    remarks = ma.auto_field()
    bom_data = ma.auto_field()
    process_type = ma.auto_field()


job_work_schema = JobWorkSchema(many=False)
job_works_schema = JobWorkSchema(many=True)


class DepartmentReportSchema(ma.Schema):
    """
    Schema for validating the 'year' query parameter for the spending report.
    """

    class Meta:
        load_instance = False  # We are just validating, not loading a model

    year = ma.Int(required=True)


class DepartmentSpendingDetailsSchema(Schema):
    year = fields.Int(required=True, validate=validate.Range(min=2000, max=2100))
    month = fields.Int(required=True, validate=validate.Range(min=1, max=12))
    department_name = fields.Str(required=True)
