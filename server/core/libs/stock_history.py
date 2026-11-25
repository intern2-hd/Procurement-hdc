from core import db
from core.libs import helpers
from core.models.product.stock_adjustment_history import StockAdjustmentHistory
from core.models.product.product import Product
from core.models.Worker.ManufacturingPlan import ManufacturingPlan


def record_stock_adjustment(
    sku_id: int,
    previous_stock: int,
    new_stock: int,
    updated_by: int = None,
    plan_id: int = None,
    action_source: str = "Manufacturing Plan",
    remarks: str = None,
    sku: str = None,
    product_name: str = None,
    plan_name: str = None,
) -> StockAdjustmentHistory:
    """
    Creates and attaches a StockAdjustmentHistory record to the current db.session.
    Commits atomically with the surrounding transaction.
    """
    if not sku or not product_name:
        prod = db.session.get(Product, sku_id)
        if prod:
            if not sku:
                sku = prod.sku
            if not product_name:
                product_name = prod.name

    if plan_id and not plan_name:
        plan = db.session.get(ManufacturingPlan, plan_id)
        if plan:
            plan_name = plan.plan_name

    prev_val = int(previous_stock or 0)
    new_val = int(new_stock or 0)

    entry = StockAdjustmentHistory(
        sku_id=sku_id,
        sku=sku or str(sku_id),
        product_name=product_name,
        previous_stock=prev_val,
        new_stock=new_val,
        difference=new_val - prev_val,
        plan_id=plan_id,
        plan_name=plan_name,
        action_source=action_source,
        remarks=remarks,
        updated_by=updated_by,
        updated_at=helpers.get_ist_now_aware(),
    )
    db.session.add(entry)
    return entry

