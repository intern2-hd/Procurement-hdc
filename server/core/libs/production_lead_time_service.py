from datetime import datetime
from dateutil import parser
from core import db
from core.libs import helpers
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink
from core.models.Worker.ProductionDailyPlan import ProductionDispatch
from core.models.product.product import Product, TypeEnum


def force_naive_datetime(val):
    """Converts strings or timezone-aware datetimes to naive datetimes."""
    if not val:
        return None
    if isinstance(val, str):
        val = parser.parse(val)
    if hasattr(val, "tzinfo") and val.tzinfo is not None:
        return val.replace(tzinfo=None)
    return val


def is_sfg_product(product):
    """Checks whether a product is Semi-Finished Goods (SFG)."""
    if not product:
        return False
    if getattr(product, "type", None) == TypeEnum.semi_finished:
        return True
    if getattr(product, "type", None) and getattr(product.type, "value", None) == "semi_finished":
        return True
    # Also check SKU prefix convention (e.g. EBND, ESFG)
    sku = (getattr(product, "sku", "") or "").upper()
    if sku.startswith("EBND-") or sku.startswith("ESFG-"):
        return True
    return False


def get_batch_start_time(link):
    """
    Determines the start time of a batch in ManufacturingTicketLink:
    1. link.batch_created_at if explicitly tracked
    2. ProductionDispatch.created_at (from link.daily_plan_id)
    3. link.created_at fallback
    """
    if link.batch_created_at:
        return force_naive_datetime(link.batch_created_at)

    if link.daily_plan_id:
        dispatch = db.session.get(ProductionDispatch, link.daily_plan_id)
        if dispatch and dispatch.created_at:
            return force_naive_datetime(dispatch.created_at)

    if link.created_at:
        return force_naive_datetime(link.created_at)

    return None


def get_batch_completion_time(link, is_sfg=False):
    """
    Determines the completion time of a batch:
    - If link.completed_at is populated, return it.
    - Otherwise, falls back to link.updated_at.
    """
    if link.completed_at:
        return force_naive_datetime(link.completed_at)

    if link.updated_at:
        return force_naive_datetime(link.updated_at)

    return None


def calculate_link_lead_time(link, is_sfg=False):
    """
    Calculates the turnaround duration of a specific batch link in days.
    Returns float (e.g., 3.2 days, minimum 1.0 day).
    """
    start = get_batch_start_time(link)
    end = get_batch_completion_time(link, is_sfg=is_sfg)

    if not start or not end:
        return None

    diff_seconds = (end - start).total_seconds()
    if diff_seconds < 0:
        return None

    # Calculate days, rounded to 1 decimal place, minimum 1.0 day
    days = max(1.0, round(diff_seconds / 86400.0, 1))
    return days


def calculate_and_update_production_lead_time(sku_id, session=None):
    """
    Calculates the rolling average lead time for a SKU across completed batches:
    - SFG products: tracked until tally_entry_complete == True
    - FG products: tracked until is_vinculum_updated == True
    Applies the 5 -> 3 -> 1 tier rule:
    - >= 5 completed batches: average of last 5
    - 3 or 4 completed batches: average of last 3
    - 1 or 2 completed batches: average of last 1
    - 0 completed batches: no update
    Updates Product.vendor_lead_time.
    """
    curr_session = session or db.session
    product = curr_session.get(Product, sku_id)
    if not product:
        return None

    is_sfg = is_sfg_product(product)

    query = curr_session.query(ManufacturingTicketLink).filter(
        ManufacturingTicketLink.sku_id == sku_id
    )

    if is_sfg:
        # SFG finishes at Tally voucher submission
        query = query.filter(ManufacturingTicketLink.tally_entry_complete == True)
    else:
        # FG finishes when Vinculum is updated
        query = query.filter(ManufacturingTicketLink.is_vinculum_updated == True)

    completed_links = query.all()
    if not completed_links:
        return product.vendor_lead_time

    valid_batches = []
    for link in completed_links:
        lt = link.lead_time_days
        if lt is None or lt <= 0:
            lt = calculate_link_lead_time(link, is_sfg=is_sfg)
            if lt is not None:
                link.lead_time_days = lt

        comp_time = get_batch_completion_time(link, is_sfg=is_sfg)
        if lt is not None and comp_time is not None:
            valid_batches.append((comp_time, lt))

    if not valid_batches:
        return product.vendor_lead_time

    # Sort by completion date descending (most recent first)
    valid_batches.sort(key=lambda x: x[0], reverse=True)

    count = len(valid_batches)
    if count >= 5:
        sample = valid_batches[:5]
    elif count >= 3:
        sample = valid_batches[:3]
    elif count >= 1:
        sample = valid_batches[:1]
    else:
        sample = []

    if sample:
        total_days = sum(item[1] for item in sample)
        avg_days = max(1, round(total_days / len(sample)))
        product.vendor_lead_time = avg_days

    return product.vendor_lead_time


def complete_mfg_ticket_link(link, is_sfg=None, session=None):
    """
    Helper called whenever a link reaches its completion stage:
    - Sets completed_at
    - Computes lead_time_days
    - Updates Product.vendor_lead_time
    """
    if not link:
        return

    curr_session = session or db.session
    now = helpers.get_ist_now()

    if not link.completed_at:
        link.completed_at = now

    if is_sfg is None:
        product = link.product or curr_session.get(Product, link.sku_id)
        is_sfg = is_sfg_product(product)

    lt = calculate_link_lead_time(link, is_sfg=is_sfg)
    if lt is not None:
        link.lead_time_days = lt

    if link.sku_id:
        calculate_and_update_production_lead_time(link.sku_id, session=curr_session)


def backfill_all_production_lead_times():
    """
    Utility function to backfill lead_time_days and vendor_lead_time
    for all completed batches across all SKUs in the database.
    """
    all_links = (
        db.session.query(ManufacturingTicketLink)
        .filter(
            (ManufacturingTicketLink.is_vinculum_updated == True)
            | (ManufacturingTicketLink.tally_entry_complete == True)
        )
        .all()
    )

    updated_skus = set()
    for link in all_links:
        product = db.session.get(Product, link.sku_id)
        is_sfg = is_sfg_product(product)

        # Check if completed based on type
        is_completed = (
            link.tally_entry_complete if is_sfg else link.is_vinculum_updated
        )
        if not is_completed:
            continue

        if not link.completed_at and link.updated_at:
            link.completed_at = link.updated_at

        lt = calculate_link_lead_time(link, is_sfg=is_sfg)
        if lt is not None:
            link.lead_time_days = lt
            updated_skus.add(link.sku_id)

    db.session.flush()

    for sku_id in updated_skus:
        calculate_and_update_production_lead_time(sku_id)

    db.session.commit()
    return len(updated_skus)
