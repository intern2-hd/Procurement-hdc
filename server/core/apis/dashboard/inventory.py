from flask import Blueprint, request
from sqlalchemy.orm import joinedload, subqueryload
from sqlalchemy import func, case, Float, cast, and_, or_
from core import db
from core.models.product.product import (
    Product,
    ProductTag,
    ProductValueEnum,
    ProductUtilizationEnum,
    TypeEnum,
)
from core.models.product.tag import Tag
from core.models.product.daily_metrics import ProductDailyMetrics
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import inventory_dashboard_list_schema, inventory_scorecard_schema
import datetime

inventory_dashboard_bp = Blueprint("inventory_dashboard_bp", __name__)


def _get_filtered_product_ids_subquery():
    """
    Endpoint for fetching paginated and filtered inventory dashboard data,
    including a daily stock performance scorecard.
    """
    # --- Get Date and Pagination Parameters ---
    end_date_str = request.args.get("end_date")
    if end_date_str:
        end_date = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
    else:
        end_date = datetime.date.today()
    start_date = end_date - datetime.timedelta(days=29)

    # active_product_ids_subquery = (
    #     db.session.query(ProductDailyMetrics.product_id)
    #     .filter(ProductDailyMetrics.date.between(start_date, end_date))
    #     .distinct()
    #     .subquery()
    # )
    # base_product_query = Product.query.filter(
    #     Product.id.in_(active_product_ids_subquery)
    # )
    base_product_query = Product.query

    # Get other filter parameters
    owner_name = request.args.get("owner_name", type=str)
    collection_id = request.args.get("collection_id", type=int)
    product_type = request.args.get("product_type", type=str)
    value = request.args.get("value", type=str)
    utilization = request.args.get("utilization", type=str)
    search_term = request.args.get("search_term", type=str)

    # Apply all filters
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

    return base_product_query.with_entities(Product.id).subquery(), start_date, end_date


def _calculate_scorecard(filtered_product_ids_subquery, start_date, end_date):
    """
    Helper function to calculate the scorecard data.
    """
    scorecard_results = (
        db.session.query(
            func.count(ProductDailyMetrics.id).label("total_metrics"),
            func.sum(
                case(
                    (
                        and_(
                            ProductDailyMetrics.available_stock
                            < ProductDailyMetrics.min_stock,
                            ProductDailyMetrics.available_stock
                            > 0,  # Exclude zero stock
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("crosses"),
            func.sum(
                case(
                    (
                        ProductDailyMetrics.available_stock
                        > ProductDailyMetrics.max_stock,
                        1,
                    ),
                    else_=0,
                )
            ).label("exclamations"),
            func.sum(
                case(
                    (
                        and_(
                            ProductDailyMetrics.available_stock
                            >= ProductDailyMetrics.min_stock,
                            ProductDailyMetrics.available_stock
                            <= ProductDailyMetrics.max_stock,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("ticks"),
            func.sum(  # Add this section to count zeros
                case(
                    (ProductDailyMetrics.available_stock == 0, 1),
                    else_=0,
                )
            ).label("zeros"),
            func.sum(
                case(
                    (
                        ProductDailyMetrics.available_stock
                        < ProductDailyMetrics.min_stock,
                        func.greatest(
                            0,
                            cast(ProductDailyMetrics.available_stock, Float)
                            / cast(ProductDailyMetrics.min_stock, Float),
                        ),
                    ),
                    else_=0,
                )
            ).label("crosses_score"),
            func.sum(
                case(
                    (
                        ProductDailyMetrics.available_stock
                        > ProductDailyMetrics.max_stock,
                        func.greatest(
                            0,
                            cast(ProductDailyMetrics.max_stock, Float)
                            / cast(ProductDailyMetrics.available_stock, Float),
                        ),
                    ),
                    else_=0,
                )
            ).label("exclamations_score"),
        )
        .filter(
            ProductDailyMetrics.product_id.in_(filtered_product_ids_subquery),
            ProductDailyMetrics.date.between(start_date, end_date),
        )
        .first()
    )

    ticks = scorecard_results.ticks or 0
    exclamations = scorecard_results.exclamations or 0
    crosses = scorecard_results.crosses or 0
    zeros = scorecard_results.zeros or 0
    crosses_score = scorecard_results.crosses_score or 0
    exclamations_score = scorecard_results.exclamations_score or 0
    total_metrics_evaluated = scorecard_results.total_metrics or 0
    tick_score = ticks * 1
    zero_score = zeros * 0
    achieved_score = tick_score + zero_score + crosses_score + exclamations_score
    total_possible_score = total_metrics_evaluated * 1.0
    score_percentage = (
        (achieved_score / total_possible_score * 100) if total_possible_score > 0 else 0
    )

    scorecard_data = {
        "score_percentage": round(score_percentage, 2),
        "ticks": ticks,
        "exclamations": exclamations,
        "crosses": crosses,
        "zeros": zeros,
        "total_metrics": total_metrics_evaluated,
    }
    return scorecard_data


@inventory_dashboard_bp.route("/inventory/scorecard", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_inventory_scorecard(user_id, user_role):
    """
    Endpoint for fetching ONLY the inventory scorecard data.
    """
    filtered_product_ids_subquery, start_date, end_date = (
        _get_filtered_product_ids_subquery()
    )

    # --- FIX STARTS HERE ---
    # Calculate scorecards using the 'end_date' from the filter
    one_day_start = end_date - datetime.timedelta(days=0)
    seven_day_start = end_date - datetime.timedelta(days=6)
    thirty_day_start = end_date - datetime.timedelta(days=29)

    one_day_scorecard = _calculate_scorecard(
        filtered_product_ids_subquery, one_day_start, end_date
    )
    seven_day_scorecard = _calculate_scorecard(
        filtered_product_ids_subquery, seven_day_start, end_date
    )
    thirty_day_scorecard = _calculate_scorecard(
        filtered_product_ids_subquery, thirty_day_start, end_date
    )
    # --- FIX ENDS HERE ---

    response_data = {
        "one_day_scorecard": one_day_scorecard,
        "seven_day_scorecard": seven_day_scorecard,
        "thirty_day_scorecard": thirty_day_scorecard,
    }

    return APIResponse.respond(
        response_data,
        200,
    )


# --- ENDPOINT 2: PAGINATED ITEMS ---
@inventory_dashboard_bp.route("/inventory/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_inventory_items(user_id, user_role):
    """
    Endpoint for fetching ONLY the paginated list of inventory items.
    """
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)

    filtered_product_ids_subquery, start_date, end_date = (
        _get_filtered_product_ids_subquery()
    )

    avg_rate_subquery = (
        db.session.query(
            ProductDailyMetrics.product_id,
            func.avg(cast(ProductDailyMetrics.sales_rate, Float)).label(
                "average_run_rate"
            ),
            func.max(cast(ProductDailyMetrics.sales_rate, Float)).label(
                "highest_run_rate"
            ),
            func.min(ProductDailyMetrics.date).label("highest_run_rate_date"),
        )
        .filter(ProductDailyMetrics.date.between(start_date, end_date))
        .group_by(ProductDailyMetrics.product_id)
        .subquery()
    )

    paginated_query = (
        db.session.query(
            Product,
            avg_rate_subquery.c.average_run_rate,
            avg_rate_subquery.c.highest_run_rate,
            avg_rate_subquery.c.highest_run_rate_date,
        )
        .outerjoin(avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id)
        .filter(Product.id.in_(filtered_product_ids_subquery))
        .options(subqueryload(Product.tag_links).joinedload(ProductTag.tag))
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

    product_ids_on_page = [p.id for p, _, _, _ in results]
    metrics_by_product = {}
    if product_ids_on_page:
        metrics = (
            db.session.query(ProductDailyMetrics)
            .filter(
                ProductDailyMetrics.product_id.in_(product_ids_on_page),
                ProductDailyMetrics.date.between(start_date, end_date),
            )
            .all()
        )
        for metric in metrics:
            if metric.product_id not in metrics_by_product:
                metrics_by_product[metric.product_id] = []
            metrics_by_product[metric.product_id].append(metric)

    data_for_schema = []
    for product, avg_rate, highest_run_rate, highest_run_rate_date in results:
        tag = product.tag_links[0].tag if product.tag_links else None
        product_metrics = sorted(
            metrics_by_product.get(product.id, []), key=lambda m: m.date, reverse=True
        )
        highest_daily_run_rate_date_formatted = None
        if highest_run_rate_date:
            highest_daily_run_rate_date_formatted = highest_run_rate_date.isoformat()
        data_for_schema.append(
            {
                "id": product.id,
                "sku": product.sku,
                "image_url": product.image_url,
                "value": product.value.value if product.value else None,
                "utilization": (
                    product.utilization.value if product.utilization else None
                ),
                "owner_name": tag.owners if tag else "N/A",
                "collection_name": tag.name if tag else "N/A",
                "average_run_rate": float(avg_rate) if avg_rate is not None else 0.0,
                "daily_metrics": product_metrics,
                "highest_daily_run_rate": (
                    str(highest_run_rate) if highest_run_rate is not None else None
                ),
                "highest_daily_run_rate_date": highest_daily_run_rate_date_formatted,
            }
        )

    final_response = {
        "data": inventory_dashboard_list_schema.dump(data_for_schema),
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
