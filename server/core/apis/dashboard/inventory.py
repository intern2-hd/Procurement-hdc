from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from sqlalchemy import func, case, Float, cast, and_, or_, select, text, exists
from sqlalchemy.orm import aliased, subqueryload
from sqlalchemy import literal_column
from sqlalchemy.dialects.postgresql import array_agg
from sqlalchemy import literal_column
from sqlalchemy.dialects.postgresql import array_agg
from core import db, cache
from core.models.product.product import (
    Product,
    ProductTag,
    ProductValueEnum,
    ProductUtilizationEnum,
    ProductProcurementType,
    ProcurementType,
    TypeEnum,
    ProductStatusEnum,
)
from core.models.product.bombing import ProductBombing, ProductBOM
from core.models.product.BOMMaterial import BOMMaterial
from core.models.product.tag import Tag
from core.models.product.category.category import productCategory
from core.models.product.category.sub_category import productSubCategory
from core.models.product.daily_metrics import ProductDailyMetrics
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from .schemas import inventory_dashboard_list_schema
import datetime
from core.models.sales.sales_data import ProductMTDSales

inventory_dashboard_bp = Blueprint("inventory_dashboard_bp", __name__)


def get_direct_components(
    parent_id, product_by_id, product_by_sku, new_bom_map, product_bom_map, old_bom_map
):
    # 1. Check BOMMaterial (new)
    if parent_id in new_bom_map and len(new_bom_map[parent_id]) > 0:
        return [
            {
                "component_id": bm.component_id,
                "qty_per_unit": bm.qty_per_unit,
                "level": bm.level or 1,
            }
            for bm in new_bom_map[parent_id]
        ]

    # 2. Check ProductBOM (tally/intermediate)
    if parent_id in product_bom_map and len(product_bom_map[parent_id]) > 0:
        return [
            {
                "component_id": pbom.component_id,
                "qty_per_unit": pbom.qty_per_unit,
                "level": pbom.level or 1,
            }
            for pbom in product_bom_map[parent_id]
        ]

    # 3. Check ProductBombing (old)
    if parent_id in old_bom_map and len(old_bom_map[parent_id]) > 0:
        components = []
        for pb in old_bom_map[parent_id]:
            comp_prod = product_by_sku.get(pb.sku)
            if comp_prod:
                components.append(
                    {
                        "component_id": comp_prod.id,
                        "qty_per_unit": pb.quantity,
                        "level": 1,
                    }
                )
        return components

    return []


# --- REFACTORED HELPER FUNCTION (FROM YOUR 'AFTER' CODE) ---
# --- REFACTORED HELPER FUNCTION (CORRECTED) ---
def _get_filtered_products_query():
    """
    Returns the base filtered query object for products and the date range.
    """
    end_date_str = request.args.get("end_date")
    end_date = (
        datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
        if end_date_str
        else datetime.date.today()
    )
    start_date = end_date - datetime.timedelta(days=29)

    base_product_query = Product.query
    base_product_query = base_product_query.filter(
        and_(
            or_(
                Product.status != "inactive",
                Product.status == None,
            ),
            Product.is_bundle == False,
        )
    )
    owner_name = request.args.get("owner_name", type=str)
    collection_id = request.args.get("collection_id", type=int)
    product_type = request.args.get("product_type", type=str)
    value = request.args.get("value", type=str)
    utilization = request.args.get("utilization", type=str)
    search_term = request.args.get("search_term", type=str)

    # --- NEW FILTERS: Get values from request ---
    category_id = request.args.get("category_id", type=int)
    subcategory_id = request.args.get("subcategory_id", type=int)

    # This handles the array from the frontend multiselect.
    procurement_type_ids = request.args.getlist("procurement_type_ids[]", type=int)
    if not procurement_type_ids:
        procurement_type_ids = request.args.getlist("procurement_type_ids", type=int)
    # --- END NEW FILTERS ---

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

    # The join for filtering is added here, as before.
    if collection_id or owner_name:
        base_product_query = base_product_query.join(Product.tag_links).join(
            ProductTag.tag
        )
        if collection_id:
            base_product_query = base_product_query.filter(Tag.id == collection_id)
        if owner_name:
            base_product_query = base_product_query.filter(Tag.owners == owner_name)

    # --- NEW FILTERS: Apply to the query (CORRECTED) ---

    # 1. Procurement Type (Many-to-Many Join)
    if procurement_type_ids:
        base_product_query = base_product_query.join(
            ProductProcurementType, Product.id == ProductProcurementType.product_id
        ).filter(ProductProcurementType.procurement_type_id.in_(procurement_type_ids))

    # 2. Category (Direct Column)
    if category_id:
        # Corrected: Your model uses 'category'
        base_product_query = base_product_query.filter(Product.category == category_id)

    # 3. Subcategory (Direct Column)
    if subcategory_id:
        # Corrected: Your model uses 'sub_category'
        base_product_query = base_product_query.filter(
            Product.sub_category == subcategory_id
        )
    # --- END NEW FILTERS ---

    status_filter = request.args.get("status_filter", type=str)
    status_date_str = request.args.get("status_date", type=str)

    if status_filter and status_date_str:
        try:
            status_date = datetime.datetime.strptime(status_date_str, "%Y-%m-%d").date()

            # This JOIN is essential for filtering by daily status
            base_product_query = base_product_query.join(
                ProductDailyMetrics, Product.id == ProductDailyMetrics.product_id
            )

            # Filter to the specific date from the scorecard
            base_product_query = base_product_query.filter(
                ProductDailyMetrics.date == status_date
            )

            # Apply the specific status condition
            if status_filter == "zero_stock":
                base_product_query = base_product_query.filter(
                    ProductDailyMetrics.available_stock == 0
                )
            elif status_filter == "understock":
                base_product_query = base_product_query.filter(
                    and_(
                        ProductDailyMetrics.available_stock
                        < ProductDailyMetrics.min_stock,
                        ProductDailyMetrics.available_stock > 0,
                    )
                )
            elif status_filter == "overstock":
                base_product_query = base_product_query.filter(
                    ProductDailyMetrics.available_stock > ProductDailyMetrics.max_stock
                )
            elif status_filter == "in_stock":
                base_product_query = base_product_query.filter(
                    and_(
                        ProductDailyMetrics.available_stock
                        >= ProductDailyMetrics.min_stock,
                        ProductDailyMetrics.available_stock
                        <= ProductDailyMetrics.max_stock,
                    )
                )
        except (ValueError, TypeError):
            # If the date or filter is invalid, do nothing and continue safely
            pass

    return base_product_query, start_date, end_date


# --- SCORECARD CALCULATION LOGIC (UNCHANGED) ---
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


# --- SCORECARD ENDPOINT ---
@inventory_dashboard_bp.route("/inventory/scorecard", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_inventory_scorecard(user_id, user_role):
    """
    Endpoint for fetching ONLY the inventory scorecard data.
    """
    filtered_products_query, start_date, end_date = _get_filtered_products_query()
    # We still create the subquery of IDs here, which is the correct pattern.
    filtered_product_ids_subquery = filtered_products_query.with_entities(
        Product.id
    ).subquery()

    one_day_start = end_date
    seven_day_start = end_date - datetime.timedelta(days=6)
    thirty_day_start = start_date  # Same as end_date - 29 days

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
    return APIResponse.respond(response_data, 200)


@inventory_dashboard_bp.route("/inventory/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_inventory_items(user_id, user_role):
    """
    Endpoint for fetching ONLY the paginated list of inventory items.
    """
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)

    # 1. Get the filtered product IDs using the helper, same as the original code's logic.
    # This separates the "filtering" step from the "data fetching" step.
    base_filtered_query, start_date, end_date = _get_filtered_products_query()
    filtered_product_ids_subquery = base_filtered_query.with_entities(
        Product.id
    ).subquery()

    # 2. CTE to aggregate daily metrics into a JSON array for each product.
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

    # 3. Subquery for average run rate.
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

    # 4. Subquery for highest run rate.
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

    # tag_alias = aliased(Tag)
    # category_alias = aliased(productCategory)
    # subcategory_alias = aliased(productSubCategory)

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

    # 5. Build the final paginated query from scratch.
    # We use OUTERJOINs to ensure we get all products, even those without tags.
    # Then, we filter the results using the subquery of IDs from step 1.
    paginated_query = (
        base_filtered_query.outerjoin(  # Use the query object from helper which contains filters
            metrics_cte, Product.id == metrics_cte.c.product_id
        )
        .outerjoin(avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id)
        .outerjoin(
            highest_rate_subquery, Product.id == highest_rate_subquery.c.product_id
        )
        .outerjoin(
            procurement_types_subquery,
            Product.id == procurement_types_subquery.c.product_id,
        )
        .outerjoin(productCategory, Product.category == productCategory.id)
        .outerjoin(productSubCategory, Product.sub_category == productSubCategory.id)
        .outerjoin(tag_subquery, Product.id == tag_subquery.c.product_id)
        # Eagerly load the M2M relationships (Tags and Procurement Types)
        # .options(subqueryload(Product.tag_links).joinedload(ProductTag.tag))
        # Select the Product object and external fields
        .with_entities(
            Product.id,
            Product.sku,
            Product.name,
            Product.image_url,
            Product.value,
            Product.utilization,
            Product.available_stock,
            Product.min_stock,
            Product.max_stock,
            avg_rate_subquery.c.average_run_rate,
            highest_rate_subquery.c.highest_run_rate,
            highest_rate_subquery.c.highest_run_rate_date,
            metrics_cte.c.daily_metrics_json,
            productCategory.code.label("category_code"),
            productSubCategory.code.label("subcategory_code"),
            procurement_types_subquery.c.procurement_types_list,
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
        )
        .group_by(
            Product.id,
            avg_rate_subquery.c.average_run_rate,
            highest_rate_subquery.c.highest_run_rate,
            highest_rate_subquery.c.highest_run_rate_date,
            metrics_cte.c.daily_metrics_json,
            productCategory.code,
            productSubCategory.code,
            procurement_types_subquery.c.procurement_types_list,
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
        )
    )

    # 6. Apply sorting logic.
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

    paginated_query = paginated_query.filter(
        Product.id.in_(filtered_product_ids_subquery)
    )

    paginated_results = paginated_query.paginate(
        page=page, per_page=per_page, error_out=False
    )

    # 7. Process the results into the final format.
    data_for_schema = []
    for row in paginated_results.items:
        # Unpack based on the order in .with_entities() above
        (
            p_id,
            p_sku,
            p_name,
            p_img,
            p_val,
            p_util,
            p_avail,
            p_min,
            p_max,
            avg_rate,
            highest_run_rate,
            highest_run_rate_date,
            daily_metrics_json,
            category_code,
            subcategory_code,
            procurement_types_list,
            owner_name,
            collection_name,
        ) = row

        # --- NEW LOGIC: Extract the FIRST Owner/Collection from the ORM object ---
        # tag_link = product_obj.tag_links[0] if product_obj.tag_links else None
        # tag = tag_link.tag if tag_link else None
        # owner_name = tag.owners if tag and tag.owners else "N/A"
        # collection_name = tag.name if tag and tag.name else "N/A"

        proc_types = (
            procurement_types_list.split(", ") if procurement_types_list else []
        )

        # NEW LOGIC: Extract ALL Procurement Types and join them
        # proc_types = [
        #     pt_link.procurement_type.name
        #     for pt_link in product.procurement_type_links
        #     if pt_link.procurement_type
        # ]
        proc_types = (
            procurement_types_list.split(", ") if procurement_types_list else []
        )

        data_for_schema.append(
            {
                "id": p_id,
                "sku": p_sku,
                "name": p_name,  # HoverCard needs this
                "image_url": safe_image_url(p_img),
                "value": p_val.value if p_val else None,
                "utilization": p_util.value if p_util else None,
                "owner_name": owner_name,
                "collection_name": collection_name,
                "average_run_rate": float(avg_rate) if avg_rate is not None else 0.0,
                "daily_metrics": daily_metrics_json or [],
                "highest_daily_run_rate": (
                    str(highest_run_rate) if highest_run_rate is not None else None
                ),
                "highest_daily_run_rate_date": (
                    highest_run_rate_date.isoformat() if highest_run_rate_date else None
                ),
                "category_code": category_code or "N/A",
                "subcategory_code": subcategory_code or "N/A",
                "procurement_types": proc_types,
                "live_available_stock": p_avail,
                "min_stock": p_min,  # Required for table status icons
                "max_stock": p_max,  # Required for table status icons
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


@inventory_dashboard_bp.route("/inventory/items_by_status", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_inventory_items_by_status(user_id, user_role):
    """
    Fetch product list for drill-down modal + ticket summary fields.
    """

    # -------------------------------------------------------------------------
    # 1️⃣ Subquery: OPEN PO
    # -------------------------------------------------------------------------
    open_po_subquery = (
        db.session.query(
            OpenPurchaseOrder.item_name.label("sku"),
            func.sum(OpenPurchaseOrder.balance_quantity).label(
                "total_balance_quantity"
            ),
            func.count(OpenPurchaseOrder.item_name).label("open_po_count"),
            array_agg(OpenPurchaseOrder.due_on).label("due_dates"),
        )
        .filter(OpenPurchaseOrder.is_open == True)
        .group_by(OpenPurchaseOrder.item_name)
        .subquery()
    )

    # -------------------------------------------------------------------------
    # 2️⃣ Subquery: AVG RUN RATE (30 days window)
    # -------------------------------------------------------------------------
    status_date_str = request.args.get("status_date", type=str)
    try:
        end_date = datetime.datetime.strptime(status_date_str, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        end_date = datetime.date.today()

    start_date = end_date - datetime.timedelta(days=29)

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

    # -------------------------------------------------------------------------
    # 3️⃣ ORM CTE: ticket_summary_cte (Pendency + Inventory)
    # -------------------------------------------------------------------------
    ticket_summary_cte = (
        db.session.query(
            Product.sku.label("sku"),
            func.sum(
                case(
                    (Ticket.ticket_type == "Pendency", TicketSku.qty),
                    else_=0,
                )
            ).label("total_pendency_ticket_qty"),
            func.sum(
                case(
                    (Ticket.ticket_type == "Pendency", TicketSku.completion_qty),
                    else_=0,
                )
            ).label("total_pendency_completed_qty"),
            func.sum(
                case(
                    (Ticket.ticket_type == "Inventory", TicketSku.qty),
                    else_=0,
                )
            ).label("total_inventory_ticket_qty"),
            func.sum(
                case(
                    (Ticket.ticket_type == "Inventory", TicketSku.completion_qty),
                    else_=0,
                )
            ).label("total_inventory_completed_qty"),
        )
        .select_from(TicketSku)
        .join(Ticket, TicketSku.ticket_id == Ticket.project_id)
        .join(Product, TicketSku.sku_id == Product.id)
        .filter(
            Ticket.ticket_type.in_(["Pendency", "Inventory"]),
            Ticket.status.notin_(["Completed", "Cancelled"]),
            Ticket.parent_id.is_(None),
        )
        .group_by(Product.sku)
        .cte("ticket_summary_cte")
    )

    # -------------------------------------------------------------------------
    # 4️⃣ Filtered base query from main inventory dashboard
    # -------------------------------------------------------------------------
    base_filtered_query, _, _ = _get_filtered_products_query()

    # -------------------------------------------------------------------------
    # 5️⃣ Final Query (JOIN all + JOIN ticket_summary_cte)
    # -------------------------------------------------------------------------
    results = (
        base_filtered_query.outerjoin(
            open_po_subquery, Product.sku == open_po_subquery.c.sku
        )
        .outerjoin(avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id)
        .outerjoin(ticket_summary_cte, Product.sku == ticket_summary_cte.c.sku)
        .with_entities(
            Product.sku,
            Product.name,
            Product.image_url,
            # Live stock from Product table
            Product.available_stock.label("live_available_stock"),
            # Historical snapshot from metrics table
            ProductDailyMetrics.available_stock,
            ProductDailyMetrics.min_stock,
            ProductDailyMetrics.max_stock,
            open_po_subquery.c.total_balance_quantity,
            open_po_subquery.c.open_po_count,
            open_po_subquery.c.due_dates,
            avg_rate_subquery.c.average_run_rate,
            # Ticket summary fields
            ticket_summary_cte.c.total_pendency_ticket_qty,
            ticket_summary_cte.c.total_pendency_completed_qty,
            ticket_summary_cte.c.total_inventory_ticket_qty,
            ticket_summary_cte.c.total_inventory_completed_qty,
        )
        .order_by(avg_rate_subquery.c.average_run_rate.desc().nullslast(), Product.name)
        .all()
    )

    # -------------------------------------------------------------------------
    # 6️⃣ Build response JSON
    # -------------------------------------------------------------------------
    data = []
    for row in results:

        due_dates_list = [d.isoformat() for d in row.due_dates] if row.due_dates else []

        open_po_count = row.open_po_count or 0
        has_open_po_str = f"Yes ({open_po_count})" if open_po_count > 0 else "No"

        data.append(
            {
                "sku": row.sku,
                "name": row.name,
                "image_url": safe_image_url(row.image_url),
                # Live stock
                "live_available_stock": row.live_available_stock or 0,
                # Historic stock
                "available_stock": row.available_stock or 0,
                "min_stock": row.min_stock or 0,
                "max_stock": row.max_stock or 0,
                "average_run_rate": float(row.average_run_rate or 0),
                "total_balance_quantity": row.total_balance_quantity or 0,
                "has_open_po": has_open_po_str,
                "due_dates": sorted(due_dates_list),
                # Ticket Summary
                "total_pendency_ticket_qty": row.total_pendency_ticket_qty or 0,
                "total_pendency_completed_qty": row.total_pendency_completed_qty or 0,
                "total_inventory_ticket_qty": row.total_inventory_ticket_qty or 0,
                "total_inventory_completed_qty": row.total_inventory_completed_qty or 0,
            }
        )

    return APIResponse.respond({"items": data}, 200)


@inventory_dashboard_bp.route("/inventory/items/export", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def export_inventory_items_csv(user_id, user_role):
    """
    Exports filtered inventory items to a CSV file.
    """
    import io
    import csv
    from flask import Response
    import datetime

    end_date_str = request.args.get("end_date") or datetime.date.today().strftime(
        "%Y-%m-%d"
    )

    base_filtered_query, start_date, end_date = _get_filtered_products_query()

    # Reuse subqueries from the main items endpoint for consistency
    metrics_cte = (
        select(
            ProductDailyMetrics.product_id,
            func.jsonb_agg(
                func.jsonb_build_object(
                    "date",
                    ProductDailyMetrics.date,
                    "available_stock",
                    ProductDailyMetrics.available_stock,
                ).op("ORDER BY")(ProductDailyMetrics.date.desc())
            ).label("daily_metrics_json"),
        )
        .where(ProductDailyMetrics.date.between(start_date, end_date))
        .group_by(ProductDailyMetrics.product_id)
        .cte("metrics_cte")
    )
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
    stock_snapshot_subquery = (
        db.session.query(
            ProductDailyMetrics.product_id,
            ProductDailyMetrics.min_stock,
            ProductDailyMetrics.max_stock,
        )
        .filter(ProductDailyMetrics.date == end_date)
        .subquery()
    )

    procurement_types_subquery = (
        db.session.query(
            ProductProcurementType.product_id,
            func.string_agg(ProcurementType.name.distinct(), ", ").label(
                "procurement_types"
            ),
        )
        .join(
            ProcurementType,
            ProductProcurementType.procurement_type_id == ProcurementType.id,
        )
        .group_by(ProductProcurementType.product_id)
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

    tag_alias = aliased(Tag)
    # --- NEW: Alias category and subcategory models ---
    category_alias = aliased(productCategory)
    subcategory_alias = aliased(productSubCategory)

    # Build the final query WITHOUT pagination
    full_query = (
        db.session.query(
            Product.sku,
            Product.name,
            Product.value,
            Product.utilization,
            Product.available_stock.label("live_stock"),
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
            avg_rate_subquery.c.average_run_rate,
            metrics_cte.c.daily_metrics_json,
            stock_snapshot_subquery.c.min_stock,
            stock_snapshot_subquery.c.max_stock,
            procurement_types_subquery.c.procurement_types,
            category_alias.code.label("category_code"),
            subcategory_alias.code.label("subcategory_code"),
        )
        .outerjoin(metrics_cte, Product.id == metrics_cte.c.product_id)
        .outerjoin(avg_rate_subquery, Product.id == avg_rate_subquery.c.product_id)
        .outerjoin(
            stock_snapshot_subquery,
            Product.id == stock_snapshot_subquery.c.product_id,
        )
        # --- NEW: Add all joins ---
        .outerjoin(category_alias, Product.category == category_alias.id)
        .outerjoin(subcategory_alias, Product.sub_category == subcategory_alias.id)
        .outerjoin(
            procurement_types_subquery,
            Product.id == procurement_types_subquery.c.product_id,
        )
        .outerjoin(
            tag_subquery,
            Product.id == tag_subquery.c.product_id,
        )
        .filter(
            Product.id.in_(base_filtered_query.with_entities(Product.id).subquery())
        )
        # --- NEW: Group by all non-aggregated columns ---
        .group_by(
            Product.id,
            Product.sku,
            Product.name,
            Product.value,
            Product.utilization,
            Product.available_stock,
            tag_subquery.c.owner_name,
            tag_subquery.c.collection_name,
            procurement_types_subquery.c.procurement_types,
            avg_rate_subquery.c.average_run_rate,
            metrics_cte.c.daily_metrics_json,
            category_alias.code,
            subcategory_alias.code,
            stock_snapshot_subquery.c.min_stock,
            stock_snapshot_subquery.c.max_stock,
        )
    )

    # Apply the same sorting
    full_query = full_query.order_by(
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

    results = full_query.all()

    # Generate CSV in-memory
    output = io.StringIO()
    writer = csv.writer(output)

    # Write headers
    headers = [
        "SKU",
        "Name",
        "Owner",
        "Collection",
        "Category",  # --- NEW ---
        "Subcategory",  # --- NEW ---
        "Procurement Type",  # --- NEW ---
        "Value",
        "Utilization",
        "Live Stock",
        "Min Stock (End Date)",
        "Max Stock (End Date)",
        f"Avg Run Rate ({start_date.strftime('%b %d')} - {end_date.strftime('%b %d')})",
    ]
    for i in range(7):
        day = end_date - datetime.timedelta(days=i)
        headers.append(f"{day.strftime('%b %d')}")
    writer.writerow(headers)

    # Write data rows
    for row in results:
        # Prepare stock data for the last 7 days
        stock_by_date = {
            m["date"]: m["available_stock"] for m in (row.daily_metrics_json or [])
        }
        stock_row_values = []
        for i in range(7):
            day = end_date - datetime.timedelta(days=i)
            stock_row_values.append(stock_by_date.get(day.isoformat(), ""))

        writer.writerow(
            [
                row.sku,
                row.name,
                row.owner_name or "N/A",
                row.collection_name or "N/A",
                row.category_code or "N/A",
                row.subcategory_code or "N/A",
                row.procurement_types or "N/A",
                row.value.value if row.value else "N/A",
                row.utilization.value if row.utilization else "N/A",
                row.live_stock,
                row.min_stock if row.min_stock is not None else "N/A",
                row.max_stock if row.max_stock is not None else "N/A",
                f"{float(row.average_run_rate or 0.0):.2f}",
                *stock_row_values,
            ]
        )

    output.seek(0)
    return Response(
        output,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment;filename=inventory_dashboard_export_{end_date_str}.csv"
        },
    )


@inventory_dashboard_bp.route("/inventory/bundles", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_bundle_inventory(user_id, user_role):
    """
    Fetches ALL bundle products and calculates the max number of bundles
    that can be built based on the available stock of their components (BOM),
    IGNORING standard inventory dashboard filters.
    """

    # 1. Base Query: Find approved, active, BOM-ready bundle finished goods
    base_bundle_query = (
        Product.query.filter(
            Product.is_bundle == True,
            Product.type == TypeEnum.finished_goods,
            Product.status == ProductStatusEnum.active,
            Product.has_bom == True,
            Product.is_product_approved == True,
        )
        .order_by(Product.name)
        .all()
    )

    # Pre-fetch maps for components resolution
    new_bom_map = {}
    for bm in BOMMaterial.query.all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    all_products = Product.query.all()
    product_by_id = {p.id: p for p in all_products}
    product_by_sku = {p.sku: p for p in all_products}

    response_data = []
    for b in base_bundle_query:
        direct = get_direct_components(
            b.id,
            product_by_id,
            product_by_sku,
            new_bom_map,
            product_bom_map,
            old_bom_map,
        )

        bom_components = []
        calculated_qty = 99999999
        for comp in direct:
            comp_prod = product_by_id.get(comp["component_id"])
            if comp_prod:
                avail = comp_prod.available_stock or 0
                req = comp["qty_per_unit"]
                bom_components.append(
                    {
                        "component_sku": comp_prod.sku,
                        "component_name": comp_prod.name,
                        "required_qty": req,
                        "available_qty": avail,
                        "image_url": safe_image_url(comp_prod.image_url),
                    }
                )
                if req > 0:
                    limiting = int(avail // req)
                    if limiting < calculated_qty:
                        calculated_qty = limiting

        if calculated_qty == 99999999:
            calculated_qty = 0

        response_data.append(
            {
                "id": b.id,
                "sku": b.sku,
                "name": b.name,
                "image_url": safe_image_url(b.image_url),
                "available_qty": b.available_stock or 0,
                "calculated_available_qty": calculated_qty,
                "bom_components": bom_components,
                "is_bundle": True,
            }
        )

    return APIResponse.respond(response_data, 200)


@inventory_dashboard_bp.route("/inventory/individual-skus", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=900, query_string=True)
def get_individual_skus(user_id, user_role):
    """
    Fetches ALL individual (non-bundle) finished goods that are active and not discontinued,
    formatted as virtual bundles where each SKU is its own sole component.
    """
    query = Product.query.filter(
        Product.is_bundle == False,
        Product.type == TypeEnum.finished_goods,
        and_(
            Product.status != ProductStatusEnum.discontinued,
            or_(
                Product.status != ProductStatusEnum.discontinued,
                Product.status.is_(None),
            ),
        ),
    )

    individual_products = query.order_by(Product.name).all()

    response_data = []
    for row in individual_products:
        # Since it has no BOM, its calculated available qty is simply its own available stock
        available_qty = row.available_stock or 0

        # We return a virtual BOM containing itself as the sole component
        bom_components = [
            {
                "component_sku": row.sku,
                "component_name": row.name,
                "required_qty": 1.0,
                "available_qty": available_qty,
                "image_url": safe_image_url(row.image_url),
            }
        ]

        response_data.append(
            {
                "id": row.id,
                "sku": row.sku,
                "name": row.name,
                "image_url": safe_image_url(row.image_url),
                "available_qty": available_qty,
                "calculated_available_qty": available_qty,
                "bom_components": bom_components,
                "is_bundle": False,
            }
        )

    return APIResponse.respond(response_data, 200)


import pandas as pd
import uuid
from sqlalchemy.dialects.postgresql import insert
import re


def _extract_qty_and_uom(val):
    if pd.isna(val) or val == "":
        return 0.0

    val_str = str(val).strip()
    # Matches the number part (including decimals)
    num_match = re.search(r"(\d+(\.\d+)?)", val_str)
    # Matches the first word/alphabetical part after the number
    # unit_match = re.search(r"[a-zA-Z]+", val_str)

    qty = float(num_match.group(1)) if num_match else 0.0
    # uom = unit_match.group(0) if unit_match else None
    # print(f"[DEBUG] Extracting from '{val_str}': Qty={qty}")

    return qty


def _parse_tally_mra_to_bom(file):
    # Read the file (Handling CSV vs XLSX if needed)
    df = pd.read_excel(file, skiprows=1)
    df.columns = [c.strip() for c in df.columns]

    bom_entries = []
    sku_meta_map = {}
    parent_stack = {}

    for _, row in df.iterrows():
        fg_sku = str(row.get("FG Item Name", "")).strip()
        explode = str(row.get("Explode", "")).strip()
        group_name = str(row.get("Group Name", "")).strip().lower()
        rm_sku = str(row.get("Raw Material", "")).strip()

        # ---------- ROOT (Finished Good) ----------
        if (
            fg_sku
            and fg_sku.lower() != "nan"
            and (not explode or explode.lower() == "nan")
        ):
            parent_stack = {0: fg_sku}
            # Only add to map if not already there, or keep uom None to prevent overwrite
            if fg_sku not in sku_meta_map:
                sku_meta_map[fg_sku] = {
                    "type": TypeEnum.finished_goods,
                    "uom": None,  # We don't want to extract/overwrite UOM for FG
                    "is_fg": True,
                }
                # print(f"[DEBUG] Found Root FG: {fg_sku}")
            continue

        # ---------- BOM LEVELS (Components) ----------
        if explode.startswith("L-"):
            level = int(explode.split("-")[1])
            if not rm_sku or rm_sku.lower() == "nan":
                continue

            p_type = TypeEnum.raw_material
            if "raw materials" in group_name:
                p_type = TypeEnum.raw_material
            elif "wip" in group_name or "semi finished" in group_name:
                p_type = TypeEnum.semi_finished

            # Extract Qty and UOM only for components
            qty = _extract_qty_and_uom(row.get("Required"))

            sku_meta_map[rm_sku] = {
                "type": p_type,
                "uom": None,
                "is_fg": False,
            }

            parent_sku = parent_stack.get(level - 1)
            if parent_sku:
                bom_entries.append(
                    {
                        "parent_sku": parent_sku,
                        "component_sku": rm_sku,
                        "qty_per_unit": qty,
                        "level": level,
                        "uom": None,
                    }
                )
            parent_stack[level] = rm_sku

    return bom_entries, sku_meta_map


@inventory_dashboard_bp.route("/production/upload-bom", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 7])
def upload_tally_bom_master(user_id, user_role):
    if "file" not in request.files:
        return APIResponse.respond({"message": "No file uploaded"}, 400)

    file = request.files["file"]

    try:
        bom_data, sku_meta_map = _parse_tally_mra_to_bom(file)

        # ---------- 1. UPSERT PRODUCTS ----------
        product_payload = [
            {
                "sku": sku,
                "name": f"Auto-created from Tally BOM ({sku})",
                "type": meta["type"],
                "unit_of_measure": meta["uom"],
                "status": ProductStatusEnum.active,
            }
            for sku, meta in sku_meta_map.items()
        ]

        if product_payload:
            # print("\n[DEBUG] --- PRODUCT UPSERT PAYLOAD ---")
            # for item in product_payload:
            #     print(
            #         f"SKU: {item['sku']} | Type: {item['type']} | UOM: {item['unit_of_measure']}"
            #     )
            # print("[DEBUG] -------------------------------\n")
            stmt = insert(Product).values(product_payload)
            stmt = stmt.on_conflict_do_update(
                index_elements=["sku"],
                set_={
                    "type": stmt.excluded.type,
                },
            )
            db.session.execute(stmt)

        # ---------- 2. MAP SKU → ID ----------
        skus = list(sku_meta_map.keys())
        products = Product.query.filter(Product.sku.in_(skus)).all()
        sku_to_id = {p.sku: p.id for p in products}

        # ---------- 3. UPSERT BOM (NO DELETE) ----------
        if bom_data:
            bom_payload = [
                {
                    "parent_id": sku_to_id[b["parent_sku"]],
                    "component_id": sku_to_id[b["component_sku"]],
                    "qty_per_unit": b["qty_per_unit"],
                    "level": b["level"],
                }
                for b in bom_data
                if b["parent_sku"] in sku_to_id and b["component_sku"] in sku_to_id
            ]

            if bom_payload:
                bom_stmt = insert(ProductBOM).values(bom_payload)
                bom_stmt = bom_stmt.on_conflict_do_update(
                    index_elements=["parent_id", "component_id"],
                    set_={
                        "qty_per_unit": bom_stmt.excluded.qty_per_unit,
                        "level": bom_stmt.excluded.level,
                    },
                )
                db.session.execute(bom_stmt)

        db.session.commit()
        cache.clear()

        return APIResponse.respond(
            {
                "message": "BOM uploaded successfully",
                "products_processed": len(sku_meta_map),
                "bom_relations_processed": len(bom_data),
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


def get_normalized_mtd_demand(month=None):
    """
    Returns:
    {
      sku: {
        target: float,
        sales: float
      }
    }
    """
    if not month:
        month = datetime.datetime.now().strftime("%Y-%m")

    rows = (
        db.session.query(
            ProductMTDSales.sku,
            func.sum(ProductMTDSales.target_qty).label("target"),
            func.sum(ProductMTDSales.qty_mtd).label("sales"),
        )
        .filter(ProductMTDSales.month == month)
        .group_by(ProductMTDSales.sku)
        .all()
    )

    return {
        r.sku: {
            "target": float(r.target or 0),
            "sales": float(r.sales or 0),
        }
        for r in rows
        if (r.target or 0) > 0 or (r.sales or 0) > 0
    }


def resolve_bundle_demand(mtd_map):
    resolved = {}

    products = Product.query.filter(Product.sku.in_(mtd_map.keys())).all()

    bundle_ids = [p.id for p in products if p.is_bundle]

    # Pre-fetch maps for fallback resolving
    new_bom_map = {}
    for bm in BOMMaterial.query.filter(BOMMaterial.parent_id.in_(bundle_ids)).all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.filter(ProductBOM.parent_id.in_(bundle_ids)).all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.filter(
        ProductBombing.product_id.in_(bundle_ids)
    ).all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    all_products = Product.query.all()
    product_by_id = {p.id: p for p in all_products}
    product_by_sku = {p.sku: p for p in all_products}

    prod_lookup = {p.sku: p for p in products}

    for sku, data in mtd_map.items():
        prod = prod_lookup.get(sku)
        if not prod:
            continue

        if prod.is_bundle:
            direct = get_direct_components(
                prod.id,
                product_by_id,
                product_by_sku,
                new_bom_map,
                product_bom_map,
                old_bom_map,
            )
            for c in direct:
                comp_prod = product_by_id.get(c["component_id"])
                if comp_prod:
                    resolved.setdefault(comp_prod.sku, {"target": 0, "sales": 0})
                    resolved[comp_prod.sku]["target"] += (
                        data["target"] * c["qty_per_unit"]
                    )
                    resolved[comp_prod.sku]["sales"] += (
                        data["sales"] * c["qty_per_unit"]
                    )
        else:
            resolved.setdefault(sku, {"target": 0, "sales": 0})
            resolved[sku]["target"] += data["target"]
            resolved[sku]["sales"] += data["sales"]

    return resolved


def get_sku_master(sku_demand_map):
    skus = list(sku_demand_map.keys())

    is_inhouse_sq = (
        exists()
        .where(
            and_(
                ProductProcurementType.product_id == Product.id,
                ProductProcurementType.procurement_type_id == ProcurementType.id,
                ProcurementType.name.ilike("%In-house%"),
            )
        )
        .correlate(Product)
    )

    has_bom_sq = or_(
        exists().where(ProductBOM.parent_id == Product.id).correlate(Product),
        exists().where(BOMMaterial.parent_id == Product.id).correlate(Product),
        exists().where(ProductBombing.product_id == Product.id).correlate(Product),
    )

    rows = (
        db.session.query(
            Product.id,
            Product.sku,
            Product.name,
            Product.image_url,
            Product.available_stock,
            Product.max_stock,
            is_inhouse_sq.label("is_inhouse"),
            has_bom_sq.label("has_bom"),
        )
        .filter(Product.sku.in_(skus))
        .all()
    )

    return rows


@inventory_dashboard_bp.route("/production/sku-planning", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=3600, query_string=True)
def sku_planning_view(user_id, user_role):
    selected_month = request.args.get(
        "month", datetime.datetime.now().strftime("%Y-%m")
    )
    mtd = get_normalized_mtd_demand(selected_month)
    resolved = resolve_bundle_demand(mtd)
    rows = get_sku_master(resolved)

    results = []
    warnings = []

    for r in rows:
        d = resolved[r.sku]
        demand = max(d["target"], d["sales"], r.max_stock or 0)
        remaining = max(0, demand - d["sales"])
        net_required = max(0, remaining - (r.available_stock or 0))

        if r.is_inhouse and not r.has_bom:
            warnings.append({"sku": r.sku, "reason": "Missing BOM"})

        results.append(
            {
                "sku": r.sku,
                "name": r.name,
                "image_url": safe_image_url(r.image_url),
                "is_inhouse": r.is_inhouse,
                "has_bom": r.has_bom,
                "planning_demand": demand,
                "remaining_requirement": remaining,
                "available_stock": r.available_stock,
                "net_required": net_required,
            }
        )

    return APIResponse.respond({"data": results, "warnings": warnings}, 200)


def resolve_raw_materials_requirements(
    production_plan,
    product_by_id,
    product_by_sku,
    new_bom_map,
    product_bom_map,
    old_bom_map,
):
    raw_requirements = {}
    queue = [(p_id, needed_qty, 1) for p_id, needed_qty in production_plan]

    while queue:
        p_id, needed_qty, depth = queue.pop(0)
        if needed_qty <= 0 or depth > 10:
            continue

        direct = get_direct_components(
            p_id,
            product_by_id,
            product_by_sku,
            new_bom_map,
            product_bom_map,
            old_bom_map,
        )

        for c in direct:
            comp_id = c["component_id"]
            comp_qty = needed_qty * c["qty_per_unit"]
            comp_prod = product_by_id.get(comp_id)
            if not comp_prod:
                continue

            if comp_prod.type and comp_prod.type.value == "Raw Material":
                raw_requirements[comp_id] = (
                    raw_requirements.get(comp_id, 0.0) + comp_qty
                )
            else:
                available_wip = comp_prod.available_stock or 0
                wip_needed = max(0.0, comp_qty - available_wip)
                if wip_needed > 0:
                    queue.append((comp_id, wip_needed, depth + 1))

    return raw_requirements


def build_bom_tree_list(
    parent_id,
    net_req,
    depth,
    path,
    product_by_id,
    product_by_sku,
    new_bom_map,
    product_bom_map,
    old_bom_map,
    results_list,
    visited=None,
):
    if visited is None:
        visited = set()

    if parent_id in visited or depth > 10:
        return
    visited.add(parent_id)

    direct = get_direct_components(
        parent_id,
        product_by_id,
        product_by_sku,
        new_bom_map,
        product_bom_map,
        old_bom_map,
    )

    for c in direct:
        comp_id = c["component_id"]
        qty_per_unit = c["qty_per_unit"]
        comp_qty = net_req * qty_per_unit
        comp_prod = product_by_id.get(comp_id)
        if not comp_prod:
            continue

        stock = float(comp_prod.available_stock or 0.0)
        gap = max(0.0, comp_qty - stock)

        current_path = f"{path}.{comp_id}" if path else str(comp_id)

        results_list.append(
            {
                "sku": comp_prod.sku,
                "name": comp_prod.name,
                "image_url": safe_image_url(comp_prod.image_url),
                "level": f"L-{depth}",
                "uom": comp_prod.unit_of_measure,
                "qty_per_unit": qty_per_unit,
                "total_required": round(comp_qty, 2),
                "available_stock": stock,
                "net_required": round(gap, 2),
                "path": current_path,
            }
        )

        wip_needed = max(0.0, comp_qty - stock)
        if comp_prod.type and comp_prod.type.value != "Raw Material":
            build_bom_tree_list(
                comp_id,
                wip_needed,
                depth + 1,
                current_path,
                product_by_id,
                product_by_sku,
                new_bom_map,
                product_bom_map,
                old_bom_map,
                results_list,
                visited.copy(),
            )


@inventory_dashboard_bp.route("/production/raw-materials", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=3600, query_string=True)
def raw_material_view(user_id, user_role):
    selected_month = request.args.get(
        "month", datetime.datetime.now().strftime("%Y-%m")
    )
    mtd = get_normalized_mtd_demand(selected_month)
    resolved = resolve_bundle_demand(mtd)
    if not resolved:
        return APIResponse.respond([], 200)

    rows = get_sku_master(resolved)
    production_plan = []
    for r in rows:
        if not (r.is_inhouse and r.has_bom):
            continue
        d = resolved[r.sku]
        demand = max(d["target"], d["sales"], r.max_stock or 0)
        remaining = max(0, demand - d["sales"])
        net_required = max(0, remaining - (r.available_stock or 0))
        if net_required > 0:
            production_plan.append((r.id, net_required))

    if not production_plan:
        return APIResponse.respond([], 200)

    # Pre-fetch maps for components resolution
    new_bom_map = {}
    for bm in BOMMaterial.query.all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    all_products = Product.query.all()
    product_by_id = {p.id: p for p in all_products}
    product_by_sku = {p.sku: p for p in all_products}

    raw_reqs = resolve_raw_materials_requirements(
        production_plan,
        product_by_id,
        product_by_sku,
        new_bom_map,
        product_bom_map,
        old_bom_map,
    )

    results = []
    for comp_id, total_req in raw_reqs.items():
        comp_prod = product_by_id.get(comp_id)
        if comp_prod:
            results.append(
                {
                    "sku": comp_prod.sku,
                    "name": comp_prod.name,
                    "image_url": safe_image_url(comp_prod.image_url),
                    "uom": comp_prod.unit_of_measure,
                    "total_required": round(total_req, 2),
                    "available_stock": comp_prod.available_stock or 0,
                    "net_required": max(
                        0.0, round(total_req - (comp_prod.available_stock or 0), 2)
                    ),
                }
            )

    return APIResponse.respond(results, 200)


@inventory_dashboard_bp.route("/production/bom-tree/<string:sku>", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_bom_tree(user_id, user_role, sku):
    parent_prod = Product.query.filter_by(sku=sku).first()
    if not parent_prod:
        return APIResponse.respond([], 200)

    net_required_input = request.args.get("net_required", type=float) or 0.0

    # Pre-fetch maps for components resolution
    new_bom_map = {}
    for bm in BOMMaterial.query.all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    all_products = Product.query.all()
    product_by_id = {p.id: p for p in all_products}
    product_by_sku = {p.sku: p for p in all_products}

    results_list = []
    build_bom_tree_list(
        parent_prod.id,
        net_required_input,
        1,
        "",
        product_by_id,
        product_by_sku,
        new_bom_map,
        product_bom_map,
        old_bom_map,
        results_list,
    )

    results_list.sort(key=lambda x: x["path"])
    for item in results_list:
        item.pop("path", None)

    return APIResponse.respond(results_list, 200)
