# File: server/core/apis/dashboard/profitability.py

from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from sqlalchemy import func, case, Float, cast, and_, or_
from sqlalchemy.orm import joinedload, subqueryload
from core import db, ma, cache
from marshmallow import fields
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.models.product.product import (
    Product,
    ProductTag,
    ProductValueEnum,
    ProductUtilizationEnum,
    ProductPreferredVendor,
)
from core.models.product.tag import Tag
from core.models.user.user import User
from core.models.product.daily_metrics import ProductDailyMetrics
import datetime

# --- Blueprint Definition ---
profitability_dashboard_bp = Blueprint("profitability_dashboard_bp", __name__)


# --- Marshmallow Schemas for Profitability ---
class ProfitabilityScorecardSchema(ma.Schema):
    score_percentage = fields.Float()
    ticks = fields.Int()
    crosses = fields.Int()
    total_metrics = fields.Int()


# class ReliabilityScorecardSchema(ma.Schema):
#     score_percentage = fields.Float()
#     ticks = fields.Int()
#     crosses = fields.Int()
#     total_products = fields.Int()


# MODIFIED: Removed Highest DRR fields
class ProfitabilityDashboardSchema(ma.Schema):
    id = fields.Int()
    sku = fields.Str()
    image_url = fields.String(allow_none=True)
    value = fields.Str()
    utilization = fields.Str()
    owner_name = fields.Str()
    collection_name = fields.Str()
    average_run_rate = fields.Float()
    cop = fields.Float()
    asp = fields.Float()
    x_factor_status = fields.Boolean()
    x_factor_value = fields.Float(allow_none=True)
    # vendor_count = fields.Int()
    # vendor_names = fields.Str(allow_none=True)
    # reliability_status = fields.Boolean()


profitability_dashboard_list_schema = ProfitabilityDashboardSchema(many=True)
profitability_scorecard_schema = ProfitabilityScorecardSchema()
# reliability_scorecard_schema = ReliabilityScorecardSchema()


# --- Reusable Helper for Filtering (Unchanged) ---
def _get_filtered_profitability_products():
    # ... (This function is unchanged)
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
    x_factor = request.args.get("x_factor", 4, type=int)

    if search_term:
        search_pattern = f"%{search_term}%"
        base_product_query = base_product_query.filter(
            or_(Product.name.ilike(search_pattern), Product.sku.ilike(search_pattern))
        )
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

    return base_product_query, x_factor


# --- API Endpoints ---


@profitability_dashboard_bp.route("/profitability/scorecard", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_profitability_scorecard(user_id, user_role):
    # This function is unchanged
    filtered_query, x_factor = _get_filtered_profitability_products()
    scorecard_query = filtered_query.filter(Product.cop.isnot(None), Product.cop != 0)
    total_metrics = scorecard_query.count()
    ticks = scorecard_query.filter(
        cast(Product.asp, Float) / cast(Product.cop, Float) >= x_factor
    ).count()
    crosses = total_metrics - ticks
    score_percentage = (ticks / total_metrics * 100) if total_metrics > 0 else 0
    scorecard_data = {
        "score_percentage": round(score_percentage, 2),
        "ticks": ticks,
        "crosses": crosses,
        "total_metrics": total_metrics,
    }
    return APIResponse.respond(profitability_scorecard_schema.dump(scorecard_data), 200)


# @profitability_dashboard_bp.route("/reliability/scorecard", methods=["GET"])
# @check_jwt
# def get_reliability_scorecard(user_id, user_role):
#     filtered_query, _ = _get_filtered_profitability_products()

#     vendor_count_subquery = db.session.query(
#         ProductPreferredVendor.product_id,
#         func.count(ProductPreferredVendor.vendor_id).label("vendor_count")
#     ).group_by(ProductPreferredVendor.product_id).subquery()

#     query = filtered_query.outerjoin(
#         vendor_count_subquery, Product.id == vendor_count_subquery.c.product_id
#     ).with_entities(func.coalesce(vendor_count_subquery.c.vendor_count, 0).label("vendor_count"))

#     results = db.session.query(
#         func.count().label("total_products"),
#         func.sum(case((query.subquery().c.vendor_count == 3, 1), else_=0)).label("ticks")
#     ).first()

#     total_products = results.total_products or 0
#     ticks = results.ticks or 0
#     crosses = total_products - ticks
#     score_percentage = (ticks / total_products * 100) if total_products > 0 else 0

#     return APIResponse.respond(reliability_scorecard_schema.dump({
#         "score_percentage": round(score_percentage, 2),
#         "ticks": ticks, "crosses": crosses, "total_products": total_products
#     }),200)


@profitability_dashboard_bp.route("/profitability/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_profitability_items(user_id, user_role):
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)
    end_date_str = request.args.get("end_date")

    end_date = (
        datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
        if end_date_str
        else datetime.date.today()
    )
    start_date = end_date - datetime.timedelta(days=29)

    filtered_query, x_factor = _get_filtered_profitability_products()

    # --- THIS SUBQUERY IS NOW SIMPLIFIED ---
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
    # vendor_info_subquery = db.session.query(
    #     ProductPreferredVendor.product_id,
    #     func.count(ProductPreferredVendor.vendor_id).label("vendor_count"),
    #     func.string_agg(User.name, ', ').label("vendor_names")
    # ).join(User, User.id == ProductPreferredVendor.vendor_id).group_by(ProductPreferredVendor.product_id).subquery()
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

    paginated_query = (
        filtered_query.outerjoin(
            avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id
        ).outerjoin(tag_subquery, Product.id == tag_subquery.c.product_id)
        # .outerjoin(vendor_info_subquery, Product.id == vendor_info_subquery.c.product_id)
        # .options(subqueryload(Product.tag_links).joinedload(ProductTag.tag))
        .with_entities(
            Product.id,
            Product.sku,
            Product.name,
            Product.image_url,
            Product.value,
            Product.utilization,
            Product.cop,
            Product.asp,
            avg_rate_subquery.c.average_run_rate,
            # Removed highest_run_rate and its date
            case(
                (
                    and_(Product.cop.isnot(None), Product.cop != 0),
                    cast(Product.asp, Float) / cast(Product.cop, Float),
                ),
                else_=None,
            ).label("x_factor_value"),
            case(
                (
                    and_(
                        Product.cop.isnot(None),
                        Product.cop != 0,
                        (
                            cast(Product.asp, Float) / cast(Product.cop, Float)
                            >= x_factor
                        ),
                    ),
                    True,
                ),
                else_=False,
            ).label("x_factor_status"),
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
            # func.coalesce(vendor_info_subquery.c.vendor_count, 0).label("vendor_count"),
            # vendor_info_subquery.c.vendor_names,
            # case((func.coalesce(vendor_info_subquery.c.vendor_count, 0) == 3, True), else_=False).label("reliability_status"),
        )
    )

    paginated_query = paginated_query.order_by(
        # ... (Sorting logic is unchanged and correct)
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
    # MODIFIED: Fewer loop variables
    for row in paginated_results.items:
        (
            p_id,
            p_sku,
            p_name,
            p_img,
            p_val,
            p_util,
            p_cop,
            p_asp,
            avg_rate,
            x_val,
            x_status,
            owner_name,
            collection_name,
        ) = row

        # tag = product_obj.tag_links[0].tag if product_obj.tag_links else None
        data_for_schema.append(
            {
                "id": p_id,
                "sku": p_sku,
                "image_url": safe_image_url(p_img),
                "value": p_val.value if p_val else None,
                "utilization": p_util.value if p_util else None,
                "owner_name": owner_name or "N/A",
                "collection_name": collection_name or "N/A",
                "average_run_rate": float(avg_rate) if avg_rate is not None else 0.0,
                "cop": p_cop,
                "asp": p_asp,
                "x_factor_status": x_status,
                "x_factor_value": float(x_val) if x_val is not None else None,
            }
        )

    final_response = {
        "data": profitability_dashboard_list_schema.dump(data_for_schema),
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
