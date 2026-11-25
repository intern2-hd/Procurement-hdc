from core import db
from core.libs import helpers
from core.models.product.bom_history import BOMHistory
from core.models.product.product import Product


def record_bom_event(
    parent_id: int,
    component_sku: str,
    action: str,
    action_source: str,
    performed_by: int = None,
    component_id: int = None,
    component_name: str = None,
    parent_sku: str = None,
    context_id: str = None,
    old_data: dict = None,
    new_data: dict = None,
    remarks: str = None,
) -> BOMHistory:
    """
    Creates and attaches a BOMHistory record to the current db.session.
    Commits atomically with the surrounding transaction.
    """
    if not parent_sku and parent_id:
        parent_p = db.session.get(Product, parent_id)
        if parent_p:
            parent_sku = parent_p.sku

    if not component_name and component_id:
        comp_p = db.session.get(Product, component_id)
        if comp_p:
            component_name = comp_p.name
            if not component_sku:
                component_sku = comp_p.sku

    entry = BOMHistory(
        parent_id=parent_id,
        parent_sku=parent_sku,
        component_id=component_id,
        component_sku=component_sku or "UNKNOWN",
        component_name=component_name,
        action=action,
        action_source=action_source,
        context_id=str(context_id) if context_id is not None else None,
        performed_by=performed_by,
        performed_at=helpers.get_ist_now_aware(),
        old_data=old_data,
        new_data=new_data,
        remarks=remarks,
    )
    db.session.add(entry)
    return entry


def record_bom_events_bulk(events: list[dict]) -> list[BOMHistory]:
    """
    Efficiently logs multiple BOM history events in a single batch.
    Each item in `events` should be a dict with kwargs matching `record_bom_event`.
    """
    if not events:
        return []

    # Cache products for fast SKU/name lookup without redundant queries
    parent_ids = {e.get("parent_id") for e in events if e.get("parent_id") and not e.get("parent_sku")}
    component_ids = {e.get("component_id") for e in events if e.get("component_id") and (not e.get("component_sku") or not e.get("component_name"))}

    all_ids = parent_ids | component_ids
    product_map = {}
    if all_ids:
        rows = Product.query.filter(Product.id.in_(all_ids)).all()
        product_map = {p.id: p for p in rows}

    now = helpers.get_ist_now_aware()
    history_records = []

    for e in events:
        p_id = e.get("parent_id")
        p_sku = e.get("parent_sku")
        if not p_sku and p_id in product_map:
            p_sku = product_map[p_id].sku

        c_id = e.get("component_id")
        c_sku = e.get("component_sku")
        c_name = e.get("component_name")
        if c_id in product_map:
            if not c_sku:
                c_sku = product_map[c_id].sku
            if not c_name:
                c_name = product_map[c_id].name

        entry = BOMHistory(
            parent_id=p_id,
            parent_sku=p_sku,
            component_id=c_id,
            component_sku=c_sku or "UNKNOWN",
            component_name=c_name,
            action=e.get("action"),
            action_source=e.get("action_source"),
            context_id=str(e.get("context_id")) if e.get("context_id") is not None else None,
            performed_by=e.get("performed_by"),
            performed_at=now,
            old_data=e.get("old_data"),
            new_data=e.get("new_data"),
            remarks=e.get("remarks"),
        )
        history_records.append(entry)

    db.session.add_all(history_records)
    return history_records
