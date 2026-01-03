# File: .../endpoints/sales.py

# --- Imports ---
from flask import Blueprint, request
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required, api_key_required
from core.libs.bulk_import_sales import (
    bulk_import_sales_data,
    bulk_import_top_80_sales_data,
)
from sqlalchemy.orm import subqueryload
from sqlalchemy import func, case, and_, or_
from core import db, cache
from sqlalchemy import select
from core.models.product.product import (
    Product,
    ProductTag,
    ProductValueEnum,
    ProductUtilizationEnum,
)
from core.models.product.tag import Tag
from core.models.sales.sales_data import SalesData, TopSalesData
from core.libs.response import APIResponse
from .schemas import sales_dashboard_list_schema
import datetime

sales_resources = Blueprint("sales_resources", __name__)


# --- Existing Route (Unchanged) ---
@sales_resources.route("/import", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 7])
def import_sales_data(user_id, user_role):
    """API endpoint to upload sales data."""
    return bulk_import_sales_data()


@sales_resources.route("/direct-sales-import", methods=["POST"], strict_slashes=False)
@api_key_required
def update_sales_via_api():
    return bulk_import_sales_data()


@sales_resources.route("/import-top-80", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 7])
def import_top_80_sales(user_id, user_role):
    """API endpoint to upload Top 80% sales snapshot."""
    return bulk_import_top_80_sales_data()


@sales_resources.route("/direct-import-top-80", methods=["POST"], strict_slashes=False)
@api_key_required
def update_top_sales_via_api():
    return bulk_import_top_80_sales_data()


# --- REFACTORED Sales Dashboard Route ---
@sales_resources.route("/dashboard/items", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_sales_items(user_id, user_role):
    """
    Endpoint for fetching paginated and filtered sales dashboard data.
    This version corrects the filtering logic to be sales-driven and includes search.
    """
    # 1. --- Get all request parameters ---
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 30, type=int)
    end_date_str = request.args.get("end_date")

    # Product and Tag Filters
    owner_name = request.args.get("owner_name", type=str)
    collection_id = request.args.get("collection_id", type=int)
    product_type = request.args.get("product_type", type=str)
    value = request.args.get("value", type=str)
    utilization = request.args.get("utilization", type=str)

    # --- FIX START: Get the search_term from the request ---
    search_term = request.args.get("search_term", type=str)
    # --- FIX END ---

    # SalesData Filters
    channels_str = request.args.get("channels", type=str)

    # 2. --- Set up date range ---
    if end_date_str:
        end_date = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
    else:
        end_date = datetime.date.today()
    start_date = end_date - datetime.timedelta(days=29)

    # 3. --- Build the main query to find QUALIFYING product IDs ---
    qualifying_products_query = db.session.query(Product.id).join(
        SalesData, Product.sku == SalesData.item_code
    )

    # Apply date filter (most important)
    qualifying_products_query = qualifying_products_query.filter(
        SalesData.order_date.between(start_date, end_date)
    )

    # Apply channel filter
    if channels_str and channels_str.lower() != "all channels":
        channels_list = [channel.strip().lower() for channel in channels_str.split(",")]
        if channels_list:
            qualifying_products_query = qualifying_products_query.filter(
                func.lower(SalesData.channel_name).in_(channels_list)
            )

    # --- FIX START: Apply search filter on Product name or SKU ---
    if search_term:
        search_pattern = f"%{search_term}%"
        qualifying_products_query = qualifying_products_query.filter(
            or_(Product.name.ilike(search_pattern), Product.sku.ilike(search_pattern))
        )
    # --- FIX END ---

    # Apply product attribute filters
    if product_type and product_type.lower() != "all types":
        qualifying_products_query = qualifying_products_query.filter(
            Product.type == product_type
        )
    if value and value.lower() != "all values":
        qualifying_products_query = qualifying_products_query.filter(
            Product.value == value
        )
    if utilization and utilization.lower() != "all utilizations":
        qualifying_products_query = qualifying_products_query.filter(
            Product.utilization == utilization
        )

    # Apply owner/collection filters (requires another join)
    if collection_id or (owner_name and owner_name.lower() != "all owners"):
        qualifying_products_query = qualifying_products_query.join(
            Product.tag_links
        ).join(ProductTag.tag)
        if collection_id and str(collection_id).lower() != "all collections":
            qualifying_products_query = qualifying_products_query.filter(
                Tag.id == collection_id
            )
        if owner_name and owner_name.lower() != "all owners":
            qualifying_products_query = qualifying_products_query.filter(
                Tag.owners == owner_name
            )

    # Ensure we only get unique product IDs
    qualifying_products_query = qualifying_products_query.distinct()

    # 4. --- Paginate the QUALIFYING products ---
    # (The rest of the function remains exactly the same as before)

    paginated_query = Product.query.filter(
        Product.id.in_(select(qualifying_products_query.subquery()))
    ).options(subqueryload(Product.tag_links).joinedload(ProductTag.tag))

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
        Product.id,
    )

    paginated_results = paginated_query.paginate(
        page=page, per_page=per_page, error_out=False
    )
    products_on_page = paginated_results.items
    product_ids_on_page = [p.id for p in products_on_page]

    # 5. --- Fetch sales data ONLY for the products on the current page ---
    sales_by_product = {}
    if product_ids_on_page:
        sales_query = (
            db.session.query(
                Product.id.label("product_id"),
                SalesData.order_date,
                func.sum(SalesData.order_quantity).label("total_quantity"),
            )
            .join(Product, Product.sku == SalesData.item_code)
            .filter(
                Product.id.in_(product_ids_on_page),
                SalesData.order_date.between(start_date, end_date),
            )
            .group_by(Product.id, SalesData.order_date)
        )

        if channels_str and channels_str.lower() != "all channels":
            channels_list = [
                channel.strip().lower() for channel in channels_str.split(",")
            ]
            if channels_list:
                sales_query = sales_query.filter(
                    func.lower(SalesData.channel_name).in_(channels_list)
                )

        sales_results = sales_query.all()

        for sale in sales_results:
            if sale.product_id not in sales_by_product:
                sales_by_product[sale.product_id] = {}
            sales_by_product[sale.product_id][sale.order_date] = sale.total_quantity

    # 6. --- Format the final response ---
    data_for_schema = []
    for product in products_on_page:
        tag = product.tag_links[0].tag if product.tag_links else None

        product_sales_data = sales_by_product.get(product.id, {})

        daily_metrics = [
            {"date": date, "total_quantity": qty}
            for date, qty in product_sales_data.items()
        ]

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
                "channel": channels_str if channels_str else "All Channels",
                "daily_metrics": sorted(daily_metrics, key=lambda x: x["date"]),
            }
        )

    final_response = {
        "data": sales_dashboard_list_schema.dump(data_for_schema),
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


@sales_resources.route("/dashboard/top-80-matrix", methods=["GET"])
@check_jwt
@cache.cached(timeout=900, query_string=True)
def get_top_80_matrix(user_id, user_role):
    metric = request.args.get("metric", "qty")  # 'qty' or 'revenue'

    results = (
        db.session.query(TopSalesData, Product)
        .join(Product, Product.sku == TopSalesData.product_id)
        .all()
    )

    matrix = {}
    for row in results:
        top = row.TopSalesData
        product = row.Product
        ch = top.channel_name

        if ch not in matrix:
            matrix[ch] = {"channel": ch, "products": [], "total_metric": 0}

        # 1. Determine active value for sorting/totaling
        val = top.qty_yesterday if metric == "qty" else top.sale_amount_yesterday
        matrix[ch]["total_metric"] += val

        # 2. Build the base product data
        product_data = {
            "sku": top.product_id,
            "name": top.product_name,
            "image": product.image_url,
            "live_inv": product.available_stock,
            "min_max": f"{product.min_stock}/{product.max_stock}",
            "display_value": val,  # This remains for sorting logic
            "drr": getattr(product, "daily_run_rate", 0),
            "value_tag": getattr(product, "value", ""),
            "utilization_tag": getattr(product, "utilization", ""),
            "lead_time": getattr(product, "vendor_lead_time", 14) or 14,
        }

        # 3. Dynamically add columns based on the metric
        if metric == "qty":
            product_data.update(
                {
                    "yesterday": top.qty_yesterday,
                    "period_7d": top.qty_last7d,
                    "period_30d": top.qty_last30d,
                    "type": "Quantity",
                }
            )
        else:
            product_data.update(
                {
                    "yesterday": top.sale_amount_yesterday,
                    "period_7d": top.sale_amount_last7d,  # Ensure these fields exist in your model
                    "period_30d": top.sale_amount_last30d,
                    "type": "Revenue",
                }
            )

        matrix[ch]["products"].append(product_data)

    # Sorting logic
    sorted_channels = sorted(
        matrix.values(), key=lambda x: x["total_metric"], reverse=True
    )

    for ch_data in sorted_channels:
        ch_data["products"] = sorted(
            ch_data["products"],
            key=lambda x: x["display_value"],
            reverse=True,
        )

    return APIResponse.respond(sorted_channels, 200)


@sales_resources.route("/channels", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_sales_channels(user_id, user_role):
    """
    Returns distinct channel names from sales_data table.
    Used to populate channel filter dropdown.
    """
    channels = (
        db.session.query(func.distinct(SalesData.channel_name))
        .filter(SalesData.channel_name.isnot(None))
        .filter(SalesData.channel_name != "")
        .order_by(SalesData.channel_name.asc())
        .all()
    )

    # Flatten list of tuples → list of strings
    channel_list = [c[0] for c in channels]

    return APIResponse.respond({"channels": channel_list}, 200)
