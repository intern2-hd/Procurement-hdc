from flask import Blueprint, request
from sqlalchemy import func, case, Float, cast, and_, or_, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import aliased
from core import db, cache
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

    # ... existing code ...
    return base_product_query.with_entities(Product.id).subquery(), start_date, end_date


def _calculate_all_scorecards_in_one_query(
    filtered_product_ids_subquery,
    one_day_start,
    seven_day_start,
    thirty_day_start,
    end_date,
):
    """
    Calculates 1-day, 7-day, and 30-day scorecards in a single database query.
    """

    def sum_case(condition):
        return func.sum(case((condition, 1), else_=0))

    def sum_score_case(condition, score_calculation):
        return func.sum(case((condition, score_calculation), else_=0))

    crosses_condition = and_(
        ProductDailyMetrics.available_stock < ProductDailyMetrics.min_stock,
        ProductDailyMetrics.available_stock > 0,
    )
    exclamations_condition = (
        ProductDailyMetrics.available_stock > ProductDailyMetrics.max_stock
    )
    ticks_condition = and_(
        ProductDailyMetrics.available_stock >= ProductDailyMetrics.min_stock,
        ProductDailyMetrics.available_stock <= ProductDailyMetrics.max_stock,
    )
    zeros_condition = ProductDailyMetrics.available_stock == 0

    crosses_score_calc = func.greatest(
        0,
        cast(ProductDailyMetrics.available_stock, Float)
        / cast(ProductDailyMetrics.min_stock, Float),
    )
    exclamations_score_calc = func.greatest(
        0,
        cast(ProductDailyMetrics.max_stock, Float)
        / cast(ProductDailyMetrics.available_stock, Float),
    )

    results = (
        db.session.query(
            # 30-Day Metrics
            sum_case(
                ProductDailyMetrics.date.between(thirty_day_start, end_date)
            ).label("total_metrics_30d"),
            sum_case(
                and_(
                    crosses_condition,
                    ProductDailyMetrics.date.between(thirty_day_start, end_date),
                )
            ).label("crosses_30d"),
            sum_case(
                and_(
                    exclamations_condition,
                    ProductDailyMetrics.date.between(thirty_day_start, end_date),
                )
            ).label("exclamations_30d"),
            sum_case(
                and_(
                    ticks_condition,
                    ProductDailyMetrics.date.between(thirty_day_start, end_date),
                )
            ).label("ticks_30d"),
            sum_case(
                and_(
                    zeros_condition,
                    ProductDailyMetrics.date.between(thirty_day_start, end_date),
                )
            ).label("zeros_30d"),
            sum_score_case(
                and_(
                    crosses_condition,
                    ProductDailyMetrics.date.between(thirty_day_start, end_date),
                ),
                crosses_score_calc,
            ).label("crosses_score_30d"),
            sum_score_case(
                and_(
                    exclamations_condition,
                    ProductDailyMetrics.date.between(thirty_day_start, end_date),
                ),
                exclamations_score_calc,
            ).label("exclamations_score_30d"),
            # 7-Day Metrics
            sum_case(ProductDailyMetrics.date.between(seven_day_start, end_date)).label(
                "total_metrics_7d"
            ),
            sum_case(
                and_(
                    crosses_condition,
                    ProductDailyMetrics.date.between(seven_day_start, end_date),
                )
            ).label("crosses_7d"),
            sum_case(
                and_(
                    exclamations_condition,
                    ProductDailyMetrics.date.between(seven_day_start, end_date),
                )
            ).label("exclamations_7d"),
            sum_case(
                and_(
                    ticks_condition,
                    ProductDailyMetrics.date.between(seven_day_start, end_date),
                )
            ).label("ticks_7d"),
            sum_case(
                and_(
                    zeros_condition,
                    ProductDailyMetrics.date.between(seven_day_start, end_date),
                )
            ).label("zeros_7d"),
            sum_score_case(
                and_(
                    crosses_condition,
                    ProductDailyMetrics.date.between(seven_day_start, end_date),
                ),
                crosses_score_calc,
            ).label("crosses_score_7d"),
            sum_score_case(
                and_(
                    exclamations_condition,
                    ProductDailyMetrics.date.between(seven_day_start, end_date),
                ),
                exclamations_score_calc,
            ).label("exclamations_score_7d"),
            # 1-Day Metrics
            sum_case(ProductDailyMetrics.date == one_day_start).label(
                "total_metrics_1d"
            ),
            sum_case(
                and_(crosses_condition, ProductDailyMetrics.date == one_day_start)
            ).label("crosses_1d"),
            sum_case(
                and_(exclamations_condition, ProductDailyMetrics.date == one_day_start)
            ).label("exclamations_1d"),
            sum_case(
                and_(ticks_condition, ProductDailyMetrics.date == one_day_start)
            ).label("ticks_1d"),
            sum_case(
                and_(zeros_condition, ProductDailyMetrics.date == one_day_start)
            ).label("zeros_1d"),
            sum_score_case(
                and_(crosses_condition, ProductDailyMetrics.date == one_day_start),
                crosses_score_calc,
            ).label("crosses_score_1d"),
            sum_score_case(
                and_(exclamations_condition, ProductDailyMetrics.date == one_day_start),
                exclamations_score_calc,
            ).label("exclamations_score_1d"),
        )
        .filter(
            ProductDailyMetrics.product_id.in_(filtered_product_ids_subquery),
            ProductDailyMetrics.date.between(thirty_day_start, end_date),
        )
        .first()
    )

    def format_scorecard(period_results):
        ticks = period_results.get("ticks", 0) or 0
        exclamations = period_results.get("exclamations", 0) or 0
        crosses = period_results.get("crosses", 0) or 0
        zeros = period_results.get("zeros", 0) or 0
        crosses_score = period_results.get("crosses_score", 0) or 0
        exclamations_score = period_results.get("exclamations_score", 0) or 0
        total_metrics = period_results.get("total_metrics", 0) or 0

        achieved_score = (ticks * 1) + (zeros * 0) + crosses_score + exclamations_score
        total_possible_score = total_metrics * 1.0
        score_percentage = (
            (achieved_score / total_possible_score * 100)
            if total_possible_score > 0
            else 0
        )

        return {
            "score_percentage": round(score_percentage, 2),
            "ticks": ticks,
            "exclamations": exclamations,
            "crosses": crosses,
            "zeros": zeros,
            "total_metrics": total_metrics,
        }

    one_day_data = {
        "ticks": results.ticks_1d,
        "exclamations": results.exclamations_1d,
        "crosses": results.crosses_1d,
        "zeros": results.zeros_1d,
        "crosses_score": results.crosses_score_1d,
        "exclamations_score": results.exclamations_score_1d,
        "total_metrics": results.total_metrics_1d,
    }

    seven_day_data = {
        "ticks": results.ticks_7d,
        "exclamations": results.exclamations_7d,
        "crosses": results.crosses_7d,
        "zeros": results.zeros_7d,
        "crosses_score": results.crosses_score_7d,
        "exclamations_score": results.exclamations_score_7d,
        "total_metrics": results.total_metrics_7d,
    }

    thirty_day_data = {
        "ticks": results.ticks_30d,
        "exclamations": results.exclamations_30d,
        "crosses": results.crosses_30d,
        "zeros": results.zeros_30d,
        "crosses_score": results.crosses_score_30d,
        "exclamations_score": results.exclamations_score_30d,
        "total_metrics": results.total_metrics_30d,
    }

    return (
        format_scorecard(one_day_data),
        format_scorecard(seven_day_data),
        format_scorecard(thirty_day_data),
    )


def _calculate_scorecard(filtered_product_ids_subquery, start_date, end_date):
    # ... existing code ...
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
# ... existing code ...
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_inventory_scorecard(user_id, user_role):
    """
    Endpoint for fetching ONLY the inventory scorecard data.
    """
    filtered_product_ids_subquery, start_date, end_date = (
        _get_filtered_product_ids_subquery()
    )

    # Define date ranges
    one_day_start = end_date
    seven_day_start = end_date - datetime.timedelta(days=6)
    thirty_day_start = end_date - datetime.timedelta(days=29)

    # Calculate all scorecards in one go
    one_day_scorecard, seven_day_scorecard, thirty_day_scorecard = (
        _calculate_all_scorecards_in_one_query(
            filtered_product_ids_subquery,
            one_day_start,
            seven_day_start,
            thirty_day_start,
            end_date,
        )
    )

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
# ... existing code ...


# --- ENDPOINT 2: PAGINATED ITEMS ---
@inventory_dashboard_bp.route("/inventory/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
# ... existing code ...
@cache.cached(timeout=900, query_string=True)
def get_inventory_items(user_id, user_role):
    """
    Endpoint for fetching ONLY the paginated list of inventory items.
    """
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)

    filtered_product_ids_subquery, start_date, end_date = (
        _get_filtered_product_ids_subquery()
    )

    # CTE to aggregate daily metrics into a JSON array for each product.
    # This is a PostgreSQL-specific feature using jsonb_agg.
    metrics_cte = (
        select(
            ProductDailyMetrics.product_id,
            func.jsonb_agg(
                func.jsonb_build_object(
                    "date",
                    ProductDailyMetrics.date,
                    "available_stock",
                    ProductDailyMetrics.available_stock,
                    "min_stock",
                    ProductDailyMetrics.min_stock,
                    "max_stock",
                    ProductDailyMetrics.max_stock,
                    "sales_rate",
                    ProductDailyMetrics.sales_rate,
                ).op("ORDER BY")(ProductDailyMetrics.date.desc())
            ).label("daily_metrics_json"),
        )
        .where(ProductDailyMetrics.date.between(start_date, end_date))
        .group_by(ProductDailyMetrics.product_id)
        .cte("metrics_cte")
    )

    # Subquery for average run rate (remains the same)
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

    # Subquery for highest run rate (remains the same)
    ranked_metrics_subquery = (
        db.session.query(
            ProductDailyMetrics.product_id,
            ProductDailyMetrics.sales_rate,
            ProductDailyMetrics.date,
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
            ranked_metrics_subquery.c.date.label("highest_run_rate_date"),
        )
        .filter(ranked_metrics_subquery.c.rank == 1)
        .subquery()
    )

    # Aliasing the tag table for a cleaner join
    tag_alias = aliased(Tag)

    # Main paginated query, now joining our JSON CTE
    paginated_query = (
        db.session.query(
            Product,
            avg_rate_subquery.c.average_run_rate,
            highest_rate_subquery.c.highest_run_rate,
            highest_rate_subquery.c.highest_run_rate_date,
            metrics_cte.c.daily_metrics_json,
            tag_alias.owners.label("owner_name"),
            tag_alias.name.label("collection_name"),
        )
        .join(Product.tag_links)
        .join(tag_alias, ProductTag.tag)
        .outerjoin(metrics_cte, Product.id == metrics_cte.c.product_id)
        .outerjoin(avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id)
        .outerjoin(
            highest_rate_subquery, Product.id == highest_rate_subquery.c.product_id
        )
        .filter(Product.id.in_(filtered_product_ids_subquery))
    )

    # Order by clause (remains the same)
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

    # The processing loop is now vastly simpler and faster
    data_for_schema = []
    for (
        product,
        avg_rate,
        highest_run_rate,
        highest_run_rate_date,
        daily_metrics_json,
        owner_name,
        collection_name,
    ) in paginated_results.items:
        data_for_schema.append(
            {
                "id": product.id,
                "sku": product.sku,
                "image_url": product.image_url,
                "value": product.value.value if product.value else None,
                "utilization": (
                    product.utilization.value if product.utilization else None
                ),
                "owner_name": owner_name or "N/A",
                "collection_name": collection_name or "N/A",
                "average_run_rate": float(avg_rate) if avg_rate is not None else 0.0,
                "daily_metrics": daily_metrics_json or [],  # Already JSON!
                "highest_daily_run_rate": (
                    str(highest_run_rate) if highest_run_rate is not None else None
                ),
                "highest_daily_run_rate_date": (
                    highest_run_rate_date.isoformat() if highest_run_rate_date else None
                ),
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
