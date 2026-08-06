import datetime
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from sqlalchemy import func, case, Float, cast, and_, or_, distinct, select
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
    ProcurementType,
    ProductProcurementType,
    TypeEnum,
)
from core.models.product.tag import Tag
from core.models.user.user import User
from core.models.product.daily_metrics import ProductDailyMetrics
from core.models.sales.sales_data import TopSalesData

combined_dashboard_bp = Blueprint("combined_dashboard_bp", __name__)


class CombinedDashboardSchema(ma.Schema):
    id = fields.Int()
    sku = fields.Str()
    name = fields.Str()
    image_url = fields.String(allow_none=True)
    collection_name = fields.Str()
    procurement_types = fields.List(fields.Str(), allow_none=True)
    live_stock = fields.Int()
    avg_drr = fields.Float()
    highest_drr = fields.Float(allow_none=True)
    max_stock = fields.Int()
    vendor_count = fields.Int()
    x_factor = fields.Float(allow_none=True)
    vendor_names = fields.Str(allow_none=True)
    asp = fields.Float(allow_none=True)
    cop = fields.Float(allow_none=True)
    is_bundle = fields.Boolean(dump_default=False)


combined_dashboard_list_schema = CombinedDashboardSchema(many=True)


def _get_filtered_combined_products():
    base_product_query = Product.query.filter(
        or_(
            Product.status != "inactive",
            Product.status == None,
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

    # Special views
    special_view = request.args.get(
        "special_view", type=str
    )  # 'top_sellers', 'packaging', None

    if special_view == "top_sellers":
        # Get unique list of SKUs from TopSalesData
        # Assuming product_id in TopSalesData stores the SKU string
        top_sellers_subquery = (
            db.session.query(TopSalesData.product_id).distinct().subquery()
        )
        base_product_query = base_product_query.filter(
            Product.sku.in_(select(top_sellers_subquery))
        )
    elif special_view == "packaging":
        base_product_query = base_product_query.filter(
            Product.type == TypeEnum.packaging
        )
    elif product_type:
        base_product_query = base_product_query.filter(Product.type == product_type)

    if search_term:
        search_pattern = f"%{search_term}%"
        base_product_query = base_product_query.filter(
            or_(Product.name.ilike(search_pattern), Product.sku.ilike(search_pattern))
        )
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

    if procurement_type_ids and special_view != "packaging":
        base_product_query = base_product_query.join(
            ProductProcurementType, Product.id == ProductProcurementType.product_id
        ).filter(ProductProcurementType.procurement_type_id.in_(procurement_type_ids))

    return base_product_query


@combined_dashboard_bp.route("/combined/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=1800, query_string=True)
def get_combined_items(user_id, user_role):
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)
    end_date_str = request.args.get("end_date")
    sort_by = request.args.get("sort_by", type=str)
    sort_dir = request.args.get("sort_dir", type=str, default="desc")

    vendor_counts = request.args.getlist("vendor_counts[]", type=int)
    if not vendor_counts:
        vendor_counts = request.args.getlist("vendor_counts", type=int)

    x_factor_min = request.args.get("x_factor_min", type=float)
    x_factor_max = request.args.get("x_factor_max", type=float)

    end_date = (
        datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
        if end_date_str
        else datetime.date.today()
    )
    start_date = end_date - datetime.timedelta(days=29)

    filtered_query = _get_filtered_combined_products()

    # Average run rate subquery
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

    # Highest drr subquery
    ranked_metrics_subquery = (
        db.session.query(
            ProductDailyMetrics.product_id,
            ProductDailyMetrics.sales_rate,
            func.row_number()
            .over(
                partition_by=ProductDailyMetrics.product_id,
                order_by=cast(ProductDailyMetrics.sales_rate, Float).desc(),
            )
            .label("rank"),
        )
        .filter(ProductDailyMetrics.date.between(start_date, end_date))
        .subquery()
    )
    highest_rate_subquery = (
        db.session.query(
            ranked_metrics_subquery.c.product_id,
            ranked_metrics_subquery.c.sales_rate.label("highest_run_rate"),
        )
        .filter(ranked_metrics_subquery.c.rank == 1)
        .subquery()
    )

    # Vendor count subquery
    vendor_info_subquery = (
        db.session.query(
            ProductPreferredVendor.product_id,
            func.count(ProductPreferredVendor.vendor_id).label("vendor_count"),
            func.string_agg(User.name, ", ").label("vendor_names"),
        )
        .join(User, ProductPreferredVendor.vendor_id == User.id)
        .group_by(ProductPreferredVendor.product_id)
        .subquery()
    )

    # Tag subquery for collection name
    tag_subquery = (
        db.session.query(
            ProductTag.product_id, func.min(Tag.name).label("collection_name")
        )
        .join(Tag, ProductTag.tag_id == Tag.id)
        .group_by(ProductTag.product_id)
        .subquery()
    )

    # Procurement types list
    procurement_types_subquery = (
        db.session.query(
            ProductProcurementType.product_id,
            func.string_agg(ProcurementType.name.distinct(), ", ").label(
                "procurement_types_list"
            ),
        )
        .join(
            ProcurementType,
            ProductProcurementType.procurement_type_id == ProcurementType.id,
        )
        .group_by(ProductProcurementType.product_id)
        .subquery()
    )

    paginated_query = (
        filtered_query.outerjoin(
            avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id
        )
        .outerjoin(
            highest_rate_subquery, Product.id == highest_rate_subquery.c.product_id
        )
        .outerjoin(
            vendor_info_subquery, Product.id == vendor_info_subquery.c.product_id
        )
        .outerjoin(tag_subquery, Product.id == tag_subquery.c.product_id)
        .outerjoin(
            procurement_types_subquery,
            Product.id == procurement_types_subquery.c.product_id,
        )
        .with_entities(
            Product.id,
            Product.sku,
            Product.name,
            Product.image_url,
            tag_subquery.c.collection_name,
            procurement_types_subquery.c.procurement_types_list,
            Product.available_stock,
            avg_rate_subquery.c.average_run_rate,
            highest_rate_subquery.c.highest_run_rate,
            Product.max_stock,
            func.coalesce(vendor_info_subquery.c.vendor_count, 0).label("vendor_count"),
            case(
                (
                    and_(Product.cop.isnot(None), Product.cop != 0),
                    cast(Product.asp, Float) / cast(Product.cop, Float),
                ),
                else_=None,
            ).label("x_factor"),
            vendor_info_subquery.c.vendor_names,
            Product.asp,
            Product.cop,
            Product.is_bundle,
        )
    )

    # Column-level Data Filters
    if vendor_counts:
        paginated_query = paginated_query.filter(
            func.coalesce(vendor_info_subquery.c.vendor_count, 0).in_(vendor_counts)
        )

    if x_factor_min is not None or x_factor_max is not None:
        valid_x_factor_cond = and_(Product.cop.isnot(None), Product.cop != 0)
        x_factor_calc = cast(Product.asp, Float) / cast(Product.cop, Float)

        if x_factor_min is not None and x_factor_max is not None:
            paginated_query = paginated_query.filter(
                and_(
                    valid_x_factor_cond,
                    x_factor_calc >= x_factor_min,
                    x_factor_calc <= x_factor_max,
                )
            )
        elif x_factor_min is not None:
            paginated_query = paginated_query.filter(
                and_(valid_x_factor_cond, x_factor_calc >= x_factor_min)
            )
        elif x_factor_max is not None:
            paginated_query = paginated_query.filter(
                and_(valid_x_factor_cond, x_factor_calc <= x_factor_max)
            )

    # Sorting
    if sort_by == "live_stock":
        if sort_dir == "asc":
            paginated_query = paginated_query.order_by(
                Product.available_stock.asc().nullslast()
            )
        else:
            paginated_query = paginated_query.order_by(
                Product.available_stock.desc().nullslast()
            )
    elif sort_by == "avg_drr":
        if sort_dir == "asc":
            paginated_query = paginated_query.order_by(
                avg_rate_subquery.c.average_run_rate.asc().nullslast()
            )
        else:
            paginated_query = paginated_query.order_by(
                avg_rate_subquery.c.average_run_rate.desc().nullslast()
            )
    elif sort_by == "x_factor":
        x_factor_calc = case(
            (
                and_(Product.cop.isnot(None), Product.cop != 0),
                cast(Product.asp, Float) / cast(Product.cop, Float),
            ),
            else_=None,
        )
        if sort_dir == "asc":
            paginated_query = paginated_query.order_by(x_factor_calc.asc().nullslast())
        else:
            paginated_query = paginated_query.order_by(x_factor_calc.desc().nullslast())
    else:
        # Default sort
        paginated_query = paginated_query.order_by(
            avg_rate_subquery.c.average_run_rate.desc().nullslast(),
            Product.available_stock.desc().nullslast(),
        )

    paginated_results = paginated_query.paginate(
        page=page, per_page=per_page, error_out=False
    )

    data_for_schema = []
    for row in paginated_results.items:
        (
            p_id,
            p_sku,
            p_name,
            p_img,
            col_name,
            proc_types_list,
            avail_stock,
            avg_rr,
            high_rr,
            max_stock,
            v_count,
            x_fact,
            v_names,
            asp_val,
            cop_val,
            is_bundle_val,
        ) = row

        proc_list = proc_types_list.split(", ") if proc_types_list else []

        data_for_schema.append(
            {
                "id": p_id,
                "sku": p_sku,
                "name": p_name or "N/A",
                "image_url": safe_image_url(p_img),
                "collection_name": col_name or "N/A",
                "procurement_types": proc_list,
                "live_stock": avail_stock if avail_stock is not None else 0,
                "avg_drr": float(avg_rr) if avg_rr is not None else 0.0,
                "highest_drr": float(high_rr) if high_rr is not None else None,
                "max_stock": max_stock if max_stock is not None else 0,
                "vendor_count": v_count,
                "x_factor": float(x_fact) if x_fact is not None else None,
                "vendor_names": v_names,
                "asp": float(asp_val) if asp_val is not None else None,
                "cop": float(cop_val) if cop_val is not None else None,
                "is_bundle": is_bundle_val if is_bundle_val is not None else False,
            }
        )

    final_response = {
        "data": combined_dashboard_list_schema.dump(data_for_schema),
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
