from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required, api_key_required
from core.libs.bulk_import_sales import (
    bulk_import_sales_data,
    bulk_import_top_80_sales_data,
    bulk_import_mtd_sales_data,
    bulk_import_combined_sales_data,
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
from core.models.sales.sales_data import SalesData, TopSalesData, ChannelKPIData
from core.libs.response import APIResponse
from .schemas import sales_dashboard_list_schema
import datetime
import calendar
from core.models.sales.sales_data import ProductMTDSales
from core.models.app_settings import AppSettings
from core.models.user.user import User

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
    return bulk_import_combined_sales_data()


@sales_resources.route("/import-mtd", methods=["POST"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 7])
def import_mtd_sales(user_id, user_role):
    """API endpoint to upload MTD data."""
    return bulk_import_mtd_sales_data()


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
    # page = request.args.get("page", 1, type=int)
    # per_page = request.args.get("per_page", 30, type=int)
    # end_date_str = request.args.get("end_date")

    # # Product and Tag Filters
    # owner_name = request.args.get("owner_name", type=str)
    # collection_id = request.args.get("collection_id", type=int)
    # product_type = request.args.get("product_type", type=str)
    # value = request.args.get("value", type=str)
    # utilization = request.args.get("utilization", type=str)

    # # --- FIX START: Get the search_term from the request ---
    # search_term = request.args.get("search_term", type=str)
    # # --- FIX END ---

    # # SalesData Filters
    # channels_str = request.args.get("channels", type=str)

    # # 2. --- Set up date range ---
    # if end_date_str:
    #     end_date = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
    # else:
    #     end_date = datetime.date.today()
    # start_date = end_date - datetime.timedelta(days=29)

    # # 3. --- Build the main query to find QUALIFYING product IDs ---
    # qualifying_products_query = db.session.query(Product.id).join(
    #     SalesData, Product.sku == SalesData.item_code
    # )

    # # Apply date filter (most important)
    # qualifying_products_query = qualifying_products_query.filter(
    #     SalesData.order_date.between(start_date, end_date)
    # )

    # # Apply channel filter
    # if channels_str and channels_str.lower() != "all channels":
    #     channels_list = [channel.strip().lower() for channel in channels_str.split(",")]
    #     if channels_list:
    #         qualifying_products_query = qualifying_products_query.filter(
    #             func.lower(SalesData.channel_name).in_(channels_list)
    #         )

    # # --- FIX START: Apply search filter on Product name or SKU ---
    # if search_term:
    #     search_pattern = f"%{search_term}%"
    #     qualifying_products_query = qualifying_products_query.filter(
    #         or_(Product.name.ilike(search_pattern), Product.sku.ilike(search_pattern))
    #     )
    # # --- FIX END ---

    # # Apply product attribute filters
    # if product_type and product_type.lower() != "all types":
    #     qualifying_products_query = qualifying_products_query.filter(
    #         Product.type == product_type
    #     )
    # if value and value.lower() != "all values":
    #     qualifying_products_query = qualifying_products_query.filter(
    #         Product.value == value
    #     )
    # if utilization and utilization.lower() != "all utilizations":
    #     qualifying_products_query = qualifying_products_query.filter(
    #         Product.utilization == utilization
    #     )

    # # Apply owner/collection filters (requires another join)
    # if collection_id or (owner_name and owner_name.lower() != "all owners"):
    #     qualifying_products_query = qualifying_products_query.join(
    #         Product.tag_links
    #     ).join(ProductTag.tag)
    #     if collection_id and str(collection_id).lower() != "all collections":
    #         qualifying_products_query = qualifying_products_query.filter(
    #             Tag.id == collection_id
    #         )
    #     if owner_name and owner_name.lower() != "all owners":
    #         qualifying_products_query = qualifying_products_query.filter(
    #             Tag.owners == owner_name
    #         )

    # # Ensure we only get unique product IDs
    # qualifying_products_query = qualifying_products_query.distinct()

    # # 4. --- Paginate the QUALIFYING products ---
    # # (The rest of the function remains exactly the same as before)

    # paginated_query = (
    #     db.session.query(
    #         Product.id,
    #         Product.sku,
    #         Product.name,
    #         Product.image_url,
    #         Product.value,
    #         Product.utilization,
    #         Product,  # Reference for tags
    #     )
    #     .filter(Product.id.in_(select(qualifying_products_query.subquery())))
    #     .options(subqueryload(Product.tag_links).joinedload(ProductTag.tag))
    # )

    # paginated_query = paginated_query.order_by(
    #     case(
    #         (Product.value == ProductValueEnum.HIGH, 1),
    #         (Product.value == ProductValueEnum.LOW, 2),
    #         else_=3,
    #     ),
    #     case(
    #         (Product.utilization == ProductUtilizationEnum.HIGH, 1),
    #         (Product.utilization == ProductUtilizationEnum.LOW, 2),
    #         else_=3,
    #     ),
    #     Product.id,
    # )

    # paginated_results = paginated_query.paginate(
    #     page=page, per_page=per_page, error_out=False
    # )
    # products_on_page = paginated_results.items
    # product_ids_on_page = [p.id for p in products_on_page]

    # # 5. --- Fetch sales data ONLY for the products on the current page ---
    # sales_by_product = {}
    # if product_ids_on_page:
    #     sales_query = (
    #         db.session.query(
    #             Product.id.label("product_id"),
    #             SalesData.order_date,
    #             func.sum(SalesData.order_quantity).label("total_quantity"),
    #         )
    #         .join(Product, Product.sku == SalesData.item_code)
    #         .filter(
    #             Product.id.in_(product_ids_on_page),
    #             SalesData.order_date.between(start_date, end_date),
    #         )
    #         .group_by(Product.id, SalesData.order_date)
    #     )

    #     if channels_str and channels_str.lower() != "all channels":
    #         channels_list = [
    #             channel.strip().lower() for channel in channels_str.split(",")
    #         ]
    #         if channels_list:
    #             sales_query = sales_query.filter(
    #                 func.lower(SalesData.channel_name).in_(channels_list)
    #             )

    #     sales_results = sales_query.all()

    #     for sale in sales_results:
    #         if sale.product_id not in sales_by_product:
    #             sales_by_product[sale.product_id] = {}
    #         sales_by_product[sale.product_id][sale.order_date] = sale.total_quantity

    # # 6. --- Format the final response ---
    # data_for_schema = []
    # for row in products_on_page:
    #     # Unpack the tuple based on the query above
    #     p_id, p_sku, p_name, p_img, p_val, p_util, product_obj = row

    #     tag = product_obj.tag_links[0].tag if product_obj.tag_links else None
    #     product_sales_data = sales_by_product.get(p_id, {})

    #     daily_metrics = [
    #         {"date": date, "total_quantity": qty}
    #         for date, qty in product_sales_data.items()
    #     ]

    #     data_for_schema.append(
    #         {
    #             "id": p_id,
    #             "sku": p_sku,
    #             "image_url": safe_image_url(p_img),
    #             "value": p_val.value if p_val else None,
    #             "utilization": p_util.value if p_util else None,
    #             "owner_name": tag.owners if tag else "N/A",
    #             "collection_name": tag.name if tag else "N/A",
    #             "channel": channels_str if channels_str else "All Channels",
    #             "daily_metrics": sorted(daily_metrics, key=lambda x: x["date"]),
    #         }
    #     )
    # final_response = {
    #     "data": sales_dashboard_list_schema.dump(data_for_schema),
    #     "pagination": {
    #         "total_items": paginated_results.total,
    #         "total_pages": paginated_results.pages,
    #         "current_page": page,
    #         "per_page": per_page,
    #         "has_next": paginated_results.has_next,
    #         "has_prev": paginated_results.has_prev,
    #     },
    # }
    final_response = {
        "data": True,
        "pagination": {
            "total_items": 0,
            "total_pages": 0,
            "current_page": 0,
            "per_page": 0,
            "has_next": 0,
            "has_prev": 0,
        },
    }
    return APIResponse.respond(final_response, 200)


# @sales_resources.route("/dashboard/top-80-matrix", methods=["GET"])
# @check_jwt
# @cache.cached(timeout=900, query_string=True)
# def get_top_80_matrix(user_id, user_role):
#     metric = request.args.get("metric", "qty")  # 'qty' or 'revenue'

#     results = (
#         db.session.query(TopSalesData, Product)
#         .join(Product, Product.sku == TopSalesData.product_id)
#         .all()
#     )

#     matrix = {}
#     for row in results:
#         top = row.TopSalesData
#         product = row.Product
#         ch = top.channel_name

#         if ch not in matrix:
#             matrix[ch] = {"channel": ch, "products": [], "total_metric": 0}

#         # 1. Determine active value for sorting/totaling
#         val = top.qty_yesterday if metric == "qty" else top.sale_amount_yesterday
#         matrix[ch]["total_metric"] += val

#         # 2. Build the base product data
#         product_data = {
#             "sku": top.product_id,
#             "name": top.product_name,
#             "image": product.image_url,
#             "live_inv": product.available_stock,
#             "min_max": f"{product.min_stock}/{product.max_stock}",
#             "display_value": val,  # This remains for sorting logic
#             "drr": getattr(product, "daily_run_rate", 0),
#             "value_tag": getattr(product, "value", ""),
#             "utilization_tag": getattr(product, "utilization", ""),
#             "lead_time": getattr(product, "vendor_lead_time", 14) or 14,
#         }

#         # 3. Dynamically add columns based on the metric
#         if metric == "qty":
#             product_data.update(
#                 {
#                     "yesterday": top.qty_yesterday,
#                     "period_7d": top.qty_last7d,
#                     "period_30d": top.qty_last30d,
#                     "type": "Quantity",
#                 }
#             )
#         else:
#             product_data.update(
#                 {
#                     "yesterday": top.sale_amount_yesterday,
#                     "period_7d": top.sale_amount_last7d,  # Ensure these fields exist in your model
#                     "period_30d": top.sale_amount_last30d,
#                     "type": "Revenue",
#                 }
#             )

#         matrix[ch]["products"].append(product_data)

#     # Sorting logic
#     sorted_channels = sorted(
#         matrix.values(), key=lambda x: x["total_metric"], reverse=True
#     )

#     for ch_data in sorted_channels:
#         ch_data["products"] = sorted(
#             ch_data["products"],
#             key=lambda x: x["display_value"],
#             reverse=True,
#         )

#     return APIResponse.respond(sorted_channels, 200)


@sales_resources.route("/dashboard/top-80-dates", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
def get_top_80_available_dates(user_id, user_role):
    dates = (
        db.session.query(func.distinct(TopSalesData.metric_date))
        .order_by(TopSalesData.metric_date.desc())
        .all()
    )

    return APIResponse.respond(
        {"dates": [d[0].isoformat() for d in dates]},
        200,
    )


@sales_resources.route("/dashboard/top-80-matrix", methods=["GET"])
@check_jwt
@cache.cached(timeout=7200, query_string=True)
def get_top_80_matrix(user_id, user_role):
    date_str = request.args.get("date")

    if date_str:
        selected_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
    else:
        # Default to latest available date
        selected_date = db.session.query(func.max(TopSalesData.metric_date)).scalar()
    unique_tags_query = db.session.query(Tag.name).order_by(Tag.name.asc()).all()
    unique_tags_list = [t.name for t in unique_tags_query]
    # Fetch all data in one join
    results = (
        db.session.query(
            TopSalesData,  # We keep this as it's a small table of metrics
            Product.image_url,
            Product.available_stock,
            Product.min_stock,
            Product.max_stock,
            Product.daily_run_rate,
            Product.vendor_lead_time,
            Product.value,
            Product.utilization,
            func.string_agg(Tag.name, ", ").label("tag_names"),
        )
        .join(Product, Product.sku == TopSalesData.product_id)
        .outerjoin(ProductTag, Product.id == ProductTag.product_id)
        .outerjoin(Tag, ProductTag.tag_id == Tag.id)
        .filter(TopSalesData.metric_date == selected_date)
        .group_by(
            TopSalesData.id,
            Product.id,
            # Add all selected Product columns to group_by for SQL standard compliance
            Product.image_url,
            Product.available_stock,
            Product.min_stock,
            Product.max_stock,
            Product.daily_run_rate,
            Product.vendor_lead_time,
            Product.value,
            Product.utilization,
        )
        .all()
    )

    kpi_records = ChannelKPIData.query.filter(
        ChannelKPIData.metric_date == selected_date
    ).all()
    kpi_lookup = {k.channel_name: k for k in kpi_records}

    matrix = {}
    all_skus_for_insights = []

    for row in results:
        top = row.TopSalesData
        ch = top.channel_name

        if ch not in matrix:
            is_shopify = ch.lower() == "shopify"
            lookup_key = "HDC" if is_shopify else ch
            kpi = kpi_lookup.get(lookup_key)
            matrix[ch] = {
                "channel": ch,
                "products": [],
                "total_revenue_yesterday": 0,
                "total_qty_yesterday": 0,
                "gmv": kpi.gmv if kpi else 0,
                "sale_amount": kpi.sale_amount if kpi else 0,
                "aov": kpi.aov if kpi else 0,
                "asp": kpi.asp if kpi else 0,
                "units_sold": kpi.units_sold if kpi else 0,
                "total_orders": kpi.total_orders if kpi else 0,
                "basket_size": kpi.basket_size if kpi else 0,
            }

            marketing_data = {}
            if is_shopify:
                # Aggregate from Meta and Google rows
                meta = kpi_lookup.get("Meta")
                google = kpi_lookup.get("Google Ads")

                # We only add these keys if values are > 0
                if meta and (meta.marketing_spend or meta.marketing_revenue):
                    marketing_data["fb_spend"] = meta.marketing_spend
                    marketing_data["fb_revenue"] = meta.marketing_revenue
                    marketing_data["fb_roas"] = meta.roas

                if google and (google.marketing_spend or google.marketing_revenue):
                    marketing_data["google_spend"] = google.marketing_spend
                    marketing_data["google_revenue"] = google.marketing_revenue
                    marketing_data["google_roas"] = google.roas
            else:
                # Standard channel marketing (Blinkit, Myntra, etc.)
                if kpi and (kpi.marketing_spend > 0 or kpi.marketing_revenue > 0):
                    marketing_data["marketing_spend"] = kpi.marketing_spend
                    marketing_data["marketing_revenue"] = kpi.marketing_revenue
                    marketing_data["marketing_roas"] = kpi.roas

            # Only merge marketing_data if it's not empty
            if marketing_data:
                matrix[ch]["marketing"] = marketing_data

        # Metrics for sorting/display
        prod_metrics = {
            "sku": top.product_id,
            "name": top.product_name,
            "image": safe_image_url(row.image_url),
            "tags": row.tag_names if row.tag_names else "",
            "live_inv": row.available_stock,
            "min_max": f"{row.min_stock}/{row.max_stock}",
            "drr": float(row.daily_run_rate or 0),
            "lead_time": row.vendor_lead_time or 14,
            "value_tag": row.value.value if row.value else "",
            "utilization_tag": row.utilization.value if row.utilization else "",
            # Quantities
            "qty_yesterday": top.qty_yesterday,
            "qty_7d": top.qty_last7d,
            "qty_30d": top.qty_last30d,
            # Revenue
            "rev_yesterday": top.sale_amount_yesterday,
            "rev_7d": top.sale_amount_last7d,
            "rev_30d": top.sale_amount_last30d,
            "channel": ch,
        }

        matrix[ch]["products"].append(prod_metrics)
        matrix[ch]["total_revenue_yesterday"] += top.sale_amount_yesterday
        matrix[ch]["total_qty_yesterday"] += top.qty_yesterday
        all_skus_for_insights.append(prod_metrics)

    # --- Backend "Smart Logic" Calculation ---
    insights = calculate_dashboard_insights(all_skus_for_insights)

    # Convert dictionary to sorted list of channels (Default sort by yesterday's revenue)
    sorted_channels = sorted(
        matrix.values(), key=lambda x: x["total_revenue_yesterday"], reverse=True
    )

    return APIResponse.respond(
        {
            "channels": sorted_channels,
            "insights": insights,
            "unique_tags": unique_tags_list,
        },
        200,
    )


def calculate_dashboard_insights(products):
    """Simplified aggregation for Top 3 SKUs by Yesterday's Volume/Value."""
    sku_aggregator = {}

    for p in products:
        sku = p["sku"]
        qty_yest = p.get("qty_yesterday", 0)
        # Using revenue_yesterday or sales_yesterday depending on your schema
        rev_yest = p.get("rev_yesterday", 0) or p.get("revenue_yesterday", 0)

        if sku not in sku_aggregator:
            sku_aggregator[sku] = {
                "sku": sku,
                "name": p["name"],
                "total_qty_yesterday": 0,
                "total_rev_yesterday": 0,
                # Keep these for the Stock Alerts logic
                "drr": p.get("drr", 0),
                "lead_time": p.get("lead_time", 14),
                "live_inv": p.get("live_inv", 0),
                "top_channel": p.get("channel", "N/A"),
                "max_qty": qty_yest,
            }

        sku_aggregator[sku]["total_qty_yesterday"] += qty_yest
        sku_aggregator[sku]["total_rev_yesterday"] += rev_yest

        # Track which channel is the biggest for this specific SKU (for the alert card)
        if qty_yest > sku_aggregator[sku]["max_qty"]:
            sku_aggregator[sku]["max_qty"] = qty_yest
            sku_aggregator[sku]["top_channel"] = p.get("channel", "N/A")

    # --- Sort to get Top 3 ---
    all_skus = list(sku_aggregator.values())

    # Sort by Qty
    top_qty = sorted(all_skus, key=lambda x: x["total_qty_yesterday"], reverse=True)[:3]
    # Sort by Revenue
    top_rev = sorted(all_skus, key=lambda x: x["total_rev_yesterday"], reverse=True)[:3]

    # --- Stock Alert Logic (Keep as is) ---
    stock_alerts = []
    for item in sku_aggregator.values():
        days_left = item["live_inv"] / item["drr"] if item["drr"] > 0 else 999
        safety_gap = days_left - item["lead_time"]
        if safety_gap < 3:
            stock_alerts.append(
                {
                    "sku": item["sku"],
                    "name": item["name"],
                    "days_left": round(days_left, 1),
                    "lead_time": item["lead_time"],
                    "safety_gap": round(safety_gap, 1),
                    "live_inv": item["live_inv"],
                    "drr": item["drr"],
                    "channel": item["top_channel"],
                }
            )

    return {
        "critical_sku_count": len(stock_alerts),
        "total_unique_skus": len(sku_aggregator),
        "top_movers": {
            "qty": [
                {"sku": x["sku"], "value": x["total_qty_yesterday"]} for x in top_qty
            ],
            "revenue": [
                {"sku": x["sku"], "value": x["total_rev_yesterday"]} for x in top_rev
            ],
        },
        "stock_alerts": sorted(
            stock_alerts, key=lambda x: (x["safety_gap"], -x["drr"])
        ),
    }


@sales_resources.route("/dashboard/risk-skus", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=7200, key_prefix="risk-skus")
def get_risk_dashboard(user_id, user_role):
    unique_tags = [
        t.name for t in db.session.query(Tag.name).order_by(Tag.name.asc()).all()
    ]
    display_name = case(
        (or_(User.name == None, User.name == ""), func.split_part(User.email, "@", 1)),
        else_=User.name,
    ).label("owner_name")

    # Fetch all finished goods with valid max stock
    results = (
        db.session.query(
            Product.sku,
            Product.name,
            Product.image_url,
            Product.available_stock,
            Product.daily_run_rate,
            Product.vendor_lead_time,
            Product.max_stock,
            Product.cop,
            display_name,
            Product.value,
            Product.utilization,
            func.string_agg(Tag.name, ", ").label("tags"),
        )
        .outerjoin(User, Product.sales_owner_id == User.id)
        .outerjoin(ProductTag, Product.id == ProductTag.product_id)  # Join to Tags
        .outerjoin(Tag, ProductTag.tag_id == Tag.id)
        .group_by(Product.id, User.id)
        .all()
    )

    overstock = []
    low_stock = []

    for (
        sku,
        name,
        img,
        avail,
        drr,
        lt,
        max_s,
        cop,
        owner_name,
        v_tag,
        u_tag,
        tags,
    ) in results:
        available = avail or 0
        drr_val = float(drr or 0)
        lt_val = lt or 14
        max_val = max_s or 0
        cop_val = float(cop or 0)
        owner = owner_name if owner_name else "Unassigned"

        # --- Low Stock Logic (Safety Gap) ---
        days_left = available / drr_val if drr_val > 0 else 999
        safety_gap = days_left - lt_val

        if safety_gap < 3:
            low_stock.append(
                {
                    "sku": sku,  # Use variable, not p.sku
                    "name": name,
                    "image_url": safe_image_url(img),
                    "owner": owner,
                    "tags": tags or "",
                    "value_tag": v_tag,
                    "utilization_tag": u_tag,
                    "days_left": round(days_left, 1),
                    "lead_time": lt_val,
                    "safety_gap": round(safety_gap, 1),
                    "available_stock": available,
                    "drr": drr_val,
                }
            )

        # --- Overstock Logic ---
        # Added check: max_val > 0 to avoid false overstock alerts
        if max_val > 0 and available > max_val:
            overstock_qty = available - max_val
            overstock.append(
                {
                    "sku": sku,
                    "name": name,
                    "image_url": safe_image_url(img),
                    "owner": owner,
                    "tags": tags or "",
                    "value_tag": v_tag,
                    "utilization_tag": u_tag,
                    "available_stock": available,
                    "cop": cop_val,
                    "max_stock": max_val,
                    "overstock_qty": overstock_qty,
                    "stuck_capital": round(overstock_qty * cop_val, 2),
                    "drr": drr_val,
                }
            )
        # BUFFER_DAYS = 3
        # OVERSTOCK_THRESHOLD = 15  # days

        # if drr_val > 0:
        #     days_of_cover = available / drr_val
        #     ideal_cover = lt_val + BUFFER_DAYS
        #     overstock_days = days_of_cover - ideal_cover

        #     if overstock_days > OVERSTOCK_THRESHOLD:
        #         excess_units = int(overstock_days * drr_val)

        #         overstock.append(
        #             {
        #                 "sku": sku,
        #                 "name": name,
        #                 "image_url": safe_image_url(img),
        #                 "owner": owner,
        #                 "tags": tags or "",
        #                 "value_tag": v_tag,
        #                 "utilization_tag": u_tag,
        #                 "available_stock": available,
        #                 "cop": cop_val,
        #                 "drr": drr_val,
        #                 "lead_time": lt_val,
        #                 "days_of_cover": round(days_of_cover, 1),
        #                 "overstock_days": round(overstock_days, 1),
        #                 "overstock_qty": excess_units,
        #                 "stuck_capital": round(excess_units * cop_val, 2),
        #             }
        #         )

    # Sorting logic: safety_gap ascending, then DRR descending
    low_stock.sort(key=lambda x: (x["safety_gap"], -x["drr"]))
    # Sorting overstock by highest capital stuck
    overstock.sort(key=lambda x: x["stuck_capital"], reverse=True)

    return APIResponse.respond(
        {
            "low_inventory": low_stock,
            "overstock": overstock,
            "total_count": len(results),
            "unique_tags": unique_tags,
        },
        200,
    )


@sales_resources.route("/dashboard/mtd-months", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=3600, key_prefix="mtd-months")
def get_mtd_available_months(user_id, user_role):
    """Returns distinct months available in the MTD table, sorted descending."""
    rows = (
        db.session.query(func.distinct(ProductMTDSales.month))
        .order_by(ProductMTDSales.month.desc())
        .all()
    )
    months = [r[0] for r in rows]
    return APIResponse.respond({"months": months}, 200)


@sales_resources.route("/dashboard/mtd-matrix", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=3600, query_string=True)
def get_mtd_matrix(user_id, user_role):
    """
    Fetches MTD sales data joined with product info and owners,
    pivoted for a grid view. Filtered by month (defaults to current month).
    """
    # 0. Month filter — default to current month
    selected_month = request.args.get(
        "month", datetime.datetime.now().strftime("%Y-%m")
    )

    # Get all available months for the dropdown
    available_months_rows = (
        db.session.query(func.distinct(ProductMTDSales.month))
        .order_by(ProductMTDSales.month.desc())
        .all()
    )
    available_months = [r[0] for r in available_months_rows]

    # 1. Fetch all MTD records with Product and Owner info
    # We use an outer join on Product to ensure we see the owner and category
    unique_tags = [
        t.name for t in db.session.query(Tag.name).order_by(Tag.name.asc()).all()
    ]

    display_name = case(
        (or_(User.name == None, User.name == ""), func.split_part(User.email, "@", 1)),
        else_=User.name,
    ).label("owner_name")

    latest_date_row = (
        db.session.query(TopSalesData.metric_date)
        .order_by(TopSalesData.metric_date.desc())
        .first()
    )
    progress_date = (
        latest_date_row[0] if latest_date_row else datetime.datetime.now().date()
    )

    results = (
        db.session.query(
            ProductMTDSales.sku,
            ProductMTDSales.channel_name,
            ProductMTDSales.qty_mtd,
            ProductMTDSales.sale_amount_mtd,
            ProductMTDSales.target_amount,
            Product.name,
            Product.image_url,
            Product.sales_owner_id,
            display_name,
            Product.value,
            Product.utilization,
            Product.available_stock,
            Product.daily_run_rate,
            func.string_agg(Tag.name, ", ").label("tags"),
        )
        .filter(ProductMTDSales.month == selected_month)
        .outerjoin(Product, Product.sku == ProductMTDSales.sku)
        .outerjoin(User, Product.sales_owner_id == User.id)
        .outerjoin(ProductTag, Product.id == ProductTag.product_id)
        .outerjoin(Tag, ProductTag.tag_id == Tag.id)
        .group_by(ProductMTDSales.id, Product.id, User.id)
        .all()
    )

    # 2. Pivot the data in Python
    # Structure: { sku: { sku, name, image, owner, channels: [...] } }
    sku_map = {}
    all_channels = set()

    for (
        sku,
        ch,
        qty,
        sale,
        target,
        p_name,
        p_img,
        p_owner_id,
        owner_name,
        v_tag,
        u_tag,
        stock,
        drr,
        tags,
    ) in results:
        all_channels.add(ch)

        if sku not in sku_map:
            final_owner = "Not assigned"
            if p_owner_id and owner_name and owner_name.strip() != "":
                final_owner = owner_name

            sku_map[sku] = {
                "sku": sku,
                "product_name": p_name if p_name else f"New SKU: {sku}",
                "image_url": safe_image_url(p_img),
                "sales_owner": final_owner,
                "value_tag": v_tag,
                "utilization_tag": u_tag,
                "tags": tags or "",  # Pass tags
                "available_stock": stock or 0,
                "drr": drr or 0,
                "channels": [],
            }

        sku_map[sku]["channels"].append(
            {
                "channel_name": ch,
                "qty_mtd": qty,
                "revenue_mtd": sale,
                "target": target,
            }
        )

    # 3. Get the last updated timestamp from AppSettings
    last_updated_setting = AppSettings.query.filter_by(
        setting_key="last_mtd_upload_time"
    ).first()
    last_updated = (
        last_updated_setting.setting_value if last_updated_setting else "Never"
    )

    # 4. Final Response Construction
    response_data = {
        "data": list(sku_map.values()),
        "available_channels": sorted(list(all_channels)),
        "last_updated": last_updated,
        "progress_date": progress_date.isoformat(),
        "unique_tags": unique_tags,
        "selected_month": selected_month,
        "available_months": available_months,
    }

    return APIResponse.respond(response_data, 200)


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


@sales_resources.route("/dashboard/risk-skus/export", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=7200, key_prefix="export-risk-sku")
def export_risk_dashboard_csv(user_id, user_role):
    import io
    import csv
    from flask import Response
    from datetime import date

    display_name = case(
        (or_(User.name == None, User.name == ""), func.split_part(User.email, "@", 1)),
        else_=User.name,
    ).label("owner_name")

    # Reuse your existing query logic for consistency
    results = (
        db.session.query(
            Product.sku,
            Product.name,
            Product.available_stock,
            Product.daily_run_rate,
            Product.vendor_lead_time,
            Product.max_stock,
            Product.cop,
            display_name,
            Product.value,
            Product.utilization,
            func.string_agg(Tag.name, ", ").label("tags"),
        )
        .outerjoin(User, Product.sales_owner_id == User.id)
        .outerjoin(ProductTag, Product.id == ProductTag.product_id)
        .outerjoin(Tag, ProductTag.tag_id == Tag.id)
        .group_by(Product.id, User.id)
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)

    # Headers matching your Risk UI columns
    writer.writerow(
        [
            "SKU",
            "Product Name",
            "Owner",
            "Tags",
            "Value",
            "Utilization",
            "Live Stock",
            "DRR",
            "Max Stock",
            "Lead Time",
            "Days Left",
            "Risk Status",
            "Overstock Qty",
            "Stuck Capital",
        ]
    )

    for r in results:
        available = r.available_stock or 0
        drr_val = float(r.daily_run_rate or 0.0)
        lt_val = r.vendor_lead_time or 14
        max_val = r.max_stock or 0
        cop_val = float(r.cop or 0.0)

        days_left = available / drr_val if drr_val > 0 else 999
        safety_gap = days_left - lt_val

        # Logic to determine risk category for the CSV
        status = "Healthy"
        overstock_qty = 0
        stuck_capital = 0.0

        if safety_gap < 3:
            status = "Low Inventory"
        elif max_val > 0 and available > max_val:
            status = "Overstock"
            overstock_qty = available - max_val
            stuck_capital = round(overstock_qty * cop_val, 2)

        writer.writerow(
            [
                r.sku,
                r.name,
                r.owner_name or "Unassigned",
                r.tags or "",
                r.value,
                r.utilization,
                available,
                drr_val,
                max_val,
                lt_val,
                round(days_left, 1),
                status,
                overstock_qty,
                stuck_capital,
            ]
        )

    output.seek(0)
    return Response(
        output,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment;filename=risk_analysis_export_{date.today()}.csv"
        },
    )


@sales_resources.route("/dashboard/mtd-matrix/export", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 7])
@cache.cached(timeout=7200, query_string=True)
def export_mtd_matrix_csv(user_id, user_role):
    import io, csv
    from flask import Response
    from datetime import datetime
    from calendar import monthrange

    # ------------------ MONTH FILTER ------------------
    selected_month = request.args.get("month", datetime.now().strftime("%Y-%m"))

    # ------------------ PROGRESS DATE ------------------
    latest_date_row = (
        db.session.query(TopSalesData.metric_date)
        .order_by(TopSalesData.metric_date.desc())
        .first()
    )

    progress_date = latest_date_row[0] if latest_date_row else datetime.now().date()
    day_of_month = progress_date.day
    total_days = monthrange(progress_date.year, progress_date.month)[1]

    def target_till_date(monthly_target):
        if not monthly_target:
            return 0
        return round((monthly_target / total_days) * day_of_month, 2)

    def achievement_pct(sales, ttd):
        if not ttd:
            return 0
        return round((sales / ttd) * 100, 2)

    # ------------------ DISPLAY NAME ------------------
    display_name = case(
        (or_(User.name == None, User.name == ""), func.split_part(User.email, "@", 1)),
        else_=User.name,
    ).label("owner_name")

    # ------------------ QUERY ------------------
    results = (
        db.session.query(
            ProductMTDSales.sku,
            ProductMTDSales.channel_name,
            ProductMTDSales.sale_amount_mtd,
            ProductMTDSales.qty_mtd,  # ✅ QTY
            ProductMTDSales.target_amount,
            Product.name,
            display_name,
            Product.value,
            Product.utilization,
            Product.available_stock,
            Product.daily_run_rate,
            func.string_agg(Tag.name, ", ").label("tags"),
        )
        .filter(ProductMTDSales.month == selected_month)
        .outerjoin(Product, Product.sku == ProductMTDSales.sku)
        .outerjoin(User, Product.sales_owner_id == User.id)
        .outerjoin(ProductTag, Product.id == ProductTag.product_id)
        .outerjoin(Tag, ProductTag.tag_id == Tag.id)
        .group_by(ProductMTDSales.id, Product.id, User.id)
        .all()
    )

    unique_channels = sorted(set(r.channel_name for r in results))

    # ------------------ DATA STRUCTURES ------------------
    sku_map = {}
    grand_totals = {
        "overall": {"qty": 0, "sales": 0, "month_target": 0},
        "channels": {
            ch: {"qty": 0, "sales": 0, "month_target": 0} for ch in unique_channels
        },
    }

    # ------------------ BUILD DATA ------------------
    for r in results:
        if r.sku not in sku_map:
            sku_map[r.sku] = {
                "info": [
                    r.sku,
                    r.name,
                    r.owner_name or "Unassigned",
                    r.tags or "",
                    r.value,
                    r.utilization,
                    r.available_stock or 0,
                    r.daily_run_rate or 0,
                ],
                "overall": {"qty": 0, "sales": 0, "month_target": 0},
                "channels": {
                    ch: {"qty": 0, "sales": 0, "month_target": 0}
                    for ch in unique_channels
                },
            }

        qty = r.qty_mtd or 0
        sales = r.sale_amount_mtd or 0
        target = r.target_amount or 0

        # Channel data
        sku_map[r.sku]["channels"][r.channel_name]["qty"] = qty
        sku_map[r.sku]["channels"][r.channel_name]["sales"] = sales
        sku_map[r.sku]["channels"][r.channel_name]["month_target"] = target

        # Overall data
        sku_map[r.sku]["overall"]["qty"] += qty
        sku_map[r.sku]["overall"]["sales"] += sales
        sku_map[r.sku]["overall"]["month_target"] += target

        # Grand totals
        grand_totals["overall"]["qty"] += qty
        grand_totals["overall"]["sales"] += sales
        grand_totals["overall"]["month_target"] += target

        grand_totals["channels"][r.channel_name]["qty"] += qty
        grand_totals["channels"][r.channel_name]["sales"] += sales
        grand_totals["channels"][r.channel_name]["month_target"] += target

    # ------------------ CALCULATIONS ------------------
    for sku in sku_map.values():
        o = sku["overall"]
        o["target_till"] = target_till_date(o["month_target"])
        o["pct"] = achievement_pct(o["sales"], o["target_till"])

        for ch in unique_channels:
            d = sku["channels"][ch]
            d["target_till"] = target_till_date(d["month_target"])
            d["pct"] = achievement_pct(d["sales"], d["target_till"])

    for scope in ["overall"]:
        gt = grand_totals[scope]
        gt["target_till"] = target_till_date(gt["month_target"])
        gt["pct"] = achievement_pct(gt["sales"], gt["target_till"])

    for ch in unique_channels:
        gt = grand_totals["channels"][ch]
        gt["target_till"] = target_till_date(gt["month_target"])
        gt["pct"] = achievement_pct(gt["sales"], gt["target_till"])

    # ------------------ CSV OUTPUT ------------------
    output = io.StringIO()
    writer = csv.writer(output)

    header_row_1 = [
        "SKU",
        "Product Name",
        "Owner",
        "Collections",
        "Value",
        "Utilization",
        "Stock",
        "DRR",
        "OVERALL",
        "",
        "",
        "",
        "",
    ]

    header_row_2 = [
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Qty",
        "Sales",
        "Target Till Date",
        "% Achieved",
        "Month Target",
    ]

    for ch in unique_channels:
        header_row_1.extend([ch.upper(), "", "", "", ""])
        header_row_2.extend(
            ["Qty", "Sales", "Target Till Date", "% Achieved", "Month Target"]
        )

    writer.writerow(header_row_1)
    writer.writerow(header_row_2)

    # ------------------ GRAND TOTAL ROW ------------------
    total_row = ["ALL SKUS TOTAL", "", "", "", "", "", "", ""]

    total_row.extend(
        [
            grand_totals["overall"]["qty"],
            grand_totals["overall"]["sales"],
            grand_totals["overall"]["target_till"],
            grand_totals["overall"]["pct"],
            grand_totals["overall"]["month_target"],
        ]
    )

    for ch in unique_channels:
        gt = grand_totals["channels"][ch]
        total_row.extend(
            [
                gt["qty"],
                gt["sales"],
                gt["target_till"],
                gt["pct"],
                gt["month_target"],
            ]
        )

    writer.writerow(total_row)

    # ------------------ SKU ROWS ------------------
    for sku in sku_map.values():
        row = list(sku["info"])

        o = sku["overall"]
        row.extend(
            [
                o["qty"],
                o["sales"],
                o["target_till"],
                o["pct"],
                o["month_target"],
            ]
        )

        for ch in unique_channels:
            d = sku["channels"][ch]
            row.extend(
                [
                    d["qty"],
                    d["sales"],
                    d["target_till"],
                    d["pct"],
                    d["month_target"],
                ]
            )

        writer.writerow(row)

    output.seek(0)

    return Response(
        output,
        mimetype="text/csv",
        headers={
            "Content-Disposition": f"attachment;filename=mtd_matrix_{progress_date}.csv"
        },
    )
