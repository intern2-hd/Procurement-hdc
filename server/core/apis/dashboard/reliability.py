# File: server/core/apis/dashboard/reliability.py

from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from sqlalchemy import func, case, Float, cast, and_, or_
from sqlalchemy.orm import joinedload, subqueryload
from core import db, ma
from marshmallow import fields
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.models.product.product import (
    Product,
    ProductTag,
    ProductValueEnum,
    ProductUtilizationEnum,
    ProductPreferredVendor,
    ProcurementType,
    ProductProcurementType,
)
from core.models.product.tag import Tag
from core.models.user.user import User
from core.models.product.daily_metrics import ProductDailyMetrics
import datetime
from core.libs.user_helper import role_required

# --- Blueprint Definition ---
reliability_dashboard_bp = Blueprint("reliability_dashboard_bp", __name__)


# --- Marshmallow Schemas ---
class ReliabilityScorecardSchema(ma.Schema):
    score_percentage = fields.Float()
    ticks = fields.Int()
    crosses = fields.Int()
    total_products = fields.Int()


class ReliabilityDashboardSchema(ma.Schema):
    id = fields.Int()
    sku = fields.Str()
    image_url = fields.String(allow_none=True)
    value = fields.Str()
    utilization = fields.Str()
    owner_name = fields.Str()
    collection_name = fields.Str()
    average_run_rate = fields.Float()
    vendor_count = fields.Int()
    vendor_names = fields.Str(allow_none=True)
    reliability_status = fields.Boolean()
    procurement_types = fields.List(fields.Str(), allow_none=True)


reliability_dashboard_list_schema = ReliabilityDashboardSchema(many=True)
reliability_scorecard_schema = ReliabilityScorecardSchema()


# --- Reusable Helper for Filtering ---
def _get_filtered_reliability_products():
    base_product_query = Product.query
    base_product_query = base_product_query.filter(
        or_(
            Product.status != "inactive",
            Product.status == None,  # Explicitly check for NULL/None status
        )
    )
    owner_name = request.args.get("owner_name", type=str)
    collection_id = request.args.get("collection_id", type=int)
    product_type = request.args.get("product_type", type=str)
    value = request.args.get("value", type=str)
    utilization = request.args.get("utilization", type=str)
    search_term = request.args.get("search_term", type=str)
    procurement_type_ids = request.args.getlist("procurement_type_ids[]", type=int)
    if not procurement_type_ids:
        procurement_type_ids = request.args.getlist("procurement_type_ids", type=int)

    # NOTE: No x_factor here

    if search_term:
        search_pattern = f"%{search_term}%"

        # Define the conditions to check.
        search_conditions = [
            Product.name.ilike(search_pattern),
            Product.sku.ilike(search_pattern),
            # Expand search to include Tag fields (using OUTERJOIN makes this safe)
            Tag.name.ilike(search_pattern),
            Tag.owners.ilike(search_pattern),
        ]

        base_product_query = base_product_query.filter(or_(*search_conditions))
    if product_type:
        base_product_query = base_product_query.filter(Product.type == product_type)
    if value:
        base_product_query = base_product_query.filter(Product.value == value)
    if utilization:
        base_product_query = base_product_query.filter(
            Product.utilization == utilization
        )

    if collection_id or owner_name:
        base_product_query = base_product_query.join(Product.tag_links).join(
            ProductTag.tag
        )
        if collection_id:
            base_product_query = base_product_query.filter(Tag.id == collection_id)
        if owner_name:
            base_product_query = base_product_query.filter(Tag.owners == owner_name)
    if procurement_type_ids:
        base_product_query = base_product_query.join(
            ProductProcurementType, Product.id == ProductProcurementType.product_id
        ).filter(ProductProcurementType.procurement_type_id.in_(procurement_type_ids))
    return base_product_query


# --- API Endpoints ---
@reliability_dashboard_bp.route("/reliability/scorecard", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_reliability_scorecard(user_id, user_role):
    filtered_query = _get_filtered_reliability_products()

    vendor_count_subquery = (
        db.session.query(
            ProductPreferredVendor.product_id,
            func.count(ProductPreferredVendor.vendor_id).label("vendor_count"),
        )
        .group_by(ProductPreferredVendor.product_id)
        .subquery()
    )

    query = filtered_query.outerjoin(
        vendor_count_subquery, Product.id == vendor_count_subquery.c.product_id
    ).with_entities(
        func.coalesce(vendor_count_subquery.c.vendor_count, 0).label("vendor_count")
    )

    results = db.session.query(
        func.count().label("total_products"),
        func.sum(case((query.subquery().c.vendor_count >= 3, 1), else_=0)).label(
            "ticks"
        ),
    ).first()

    total_products = results.total_products or 0
    ticks = results.ticks or 0
    crosses = total_products - ticks
    score_percentage = (ticks / total_products * 100) if total_products > 0 else 0

    return APIResponse.respond(
        reliability_scorecard_schema.dump(
            {
                "score_percentage": round(score_percentage, 2),
                "ticks": ticks,
                "crosses": crosses,
                "total_products": total_products,
            }
        ),
        200,
    )


@reliability_dashboard_bp.route("/reliability/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_reliability_items(user_id, user_role):
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)
    end_date_str = request.args.get("end_date")
    procurement_type_ids = request.args.getlist("procurement_type_ids[]", type=int)
    if not procurement_type_ids:
        procurement_type_ids = request.args.getlist("procurement_type_ids", type=int)

    end_date = (
        datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
        if end_date_str
        else datetime.date.today()
    )
    start_date = end_date - datetime.timedelta(days=29)

    filtered_query = _get_filtered_reliability_products()

    avg_rate_subquery = (
        db.session.query(
            ProductDailyMetrics.product_id,
            func.avg(cast(ProductDailyMetrics.sales_rate, Float)).label(
                "average_run_rate"
            ),
        )
        .filter(ProductDailyMetrics.date.between(start_date, end_date))
        .group_by(ProductDailyMetrics.product_id)
        .subquery()
    )

    vendor_info_subquery = (
        db.session.query(
            ProductPreferredVendor.product_id,
            func.count(ProductPreferredVendor.vendor_id).label("vendor_count"),
            func.string_agg(User.name, ", ").label("vendor_names"),
        )
        .join(User, User.id == ProductPreferredVendor.vendor_id)
        .group_by(ProductPreferredVendor.product_id)
        .subquery()
    )
    tag_subquery = (
        db.session.query(
            ProductTag.product_id,
            func.min(Tag.owners).label("owner_name"),
            func.min(Tag.name).label("collection_name"),
        )
        .join(Tag, ProductTag.tag_id == Tag.id)
        .group_by(ProductTag.product_id)
        .subquery()
    )

    paginated_query = filtered_query.outerjoin(
        avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id
    ).outerjoin(vendor_info_subquery, Product.id == vendor_info_subquery.c.product_id)

    if not procurement_type_ids:
        paginated_query = paginated_query.outerjoin(
            ProductProcurementType, Product.id == ProductProcurementType.product_id
        )

    paginated_query = (
        paginated_query.outerjoin(
            ProcurementType,
            ProductProcurementType.procurement_type_id == ProcurementType.id,
        )
        .outerjoin(tag_subquery, Product.id == tag_subquery.c.product_id)
        # .options(subqueryload(Product.tag_links).joinedload(ProductTag.tag))
        .with_entities(
            Product.id,
            Product.sku,
            Product.image_url,
            Product.value,
            Product.utilization,
            avg_rate_subquery.c.average_run_rate,
            func.coalesce(vendor_info_subquery.c.vendor_count, 0).label("vendor_count"),
            vendor_info_subquery.c.vendor_names,
            case(
                (func.coalesce(vendor_info_subquery.c.vendor_count, 0) >= 3, True),
                else_=False,
            ).label("reliability_status"),
            func.string_agg(ProcurementType.name, ", ").label("procurement_types_list"),
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
        )
        .group_by(
            Product.id,
            Product.sku,
            Product.image_url,
            Product.value,
            Product.utilization,
            avg_rate_subquery.c.average_run_rate,
            vendor_info_subquery.c.vendor_count,
            vendor_info_subquery.c.vendor_names,
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
        )
    )

    paginated_query = paginated_query.order_by(
        case(
            (Product.value == ProductValueEnum.HIGH, 1),
            (Product.value == ProductValueEnum.LOW, 2),
            else_=3,
        ),
        case(
            (Product.utilization == ProductUtilizationEnum.HIGH, 1),
            (Product.utilization == ProductUtilizationEnum.LOW, 2),
            else_=3,
        ),
        avg_rate_subquery.c.average_run_rate.desc().nullslast(),
    )

    paginated_results = paginated_query.paginate(
        page=page, per_page=per_page, error_out=False
    )
    results = paginated_results.items

    data_for_schema = []
    for (
        p_id,
        p_sku,
        p_img,
        p_val,
        p_util,
        avg_rate,
        vendor_count,
        vendor_names,
        reliability_status,
        procurement_types_list,
        owner_name,
        collection_name,
    ) in results:
        # tag = product.tag_links[0].tag if product.tag_links else None
        proc_list = procurement_types_list.split(", ") if procurement_types_list else []
        data_for_schema.append(
            {
                "id": p_id,
                "sku": p_sku,
                "image_url": safe_image_url(p_img),
                "value": p_val.value or "N/A",
                "utilization": (p_util.value or "N/A"),
                "owner_name": owner_name or "N/A",
                "collection_name": collection_name or "N/A",
                "average_run_rate": float(avg_rate) if avg_rate is not None else 0.0,
                "vendor_count": vendor_count,
                "vendor_names": vendor_names,
                "reliability_status": reliability_status,
                "procurement_types": proc_list,
            }
        )

    final_response = {
        "data": reliability_dashboard_list_schema.dump(data_for_schema),
        "pagination": {
            "total_items": paginated_results.total,
            "total_pages": paginated_results.pages,
            "current_page": page,
            "per_page": per_page,
            "has_next": paginated_results.has_next,
            "has_prev": paginated_results.has_prev,
        },
    }
    return APIResponse.respond(final_response, 200)
