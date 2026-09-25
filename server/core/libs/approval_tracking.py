from core import db
from core.models.product.approval_event import ProductApprovalEvent
from core.libs import helpers
import datetime as dt_module


def _to_naive(val):
    """
    Convert any timestamp to a naive datetime for consistent arithmetic.

    All timestamps in the product system are stored as IST values inside
    UTC-tagged timestamptz columns (via helpers.get_ist_now()).  Stripping
    tzinfo gives us the raw IST value so subtraction between two such
    timestamps produces the correct duration.
    """
    if val is None:
        return None
    if isinstance(val, str):
        try:
            val = dt_module.datetime.fromisoformat(val)
        except ValueError:
            try:
                val = dt_module.datetime.strptime(val, "%Y-%m-%d %H:%M:%S")
            except ValueError:
                return None
    if hasattr(val, "tzinfo") and val.tzinfo is not None:
        val = val.replace(tzinfo=None)
    return val


def get_smart_time(product_id, previous_stage):
    """
    Return the reference naive-IST timestamp for time_taken calculation.

    Stage 2 fields        → measured from product.created_at
    Stage 3 fields        → measured from max(completed_at) of Stage 2
    Stage 4 fields        → measured from max(completed_at) of Stage 3
    Parallel (Stage 0)    → measured from product.created_at
    """
    if previous_stage is None or previous_stage <= 1:
        from core.models.product.product import Product

        p = Product.get_by_id(product_id)
        return _to_naive(p.created_at)

    last_event = (
        ProductApprovalEvent.query.filter_by(
            product_id=product_id, stage=previous_stage
        )
        .order_by(ProductApprovalEvent.completed_at.desc())
        .first()
    )
    if last_event:
        return _to_naive(last_event.completed_at)

    # Fallback to creation time if no events exist for the previous stage
    return get_smart_time(product_id, 1)


def is_changed_in_session(obj, attrs):
    """Check if any of the given attributes changed on the SQLAlchemy object in the current session."""
    from sqlalchemy.orm import object_session
    from sqlalchemy.orm.attributes import get_history

    session = object_session(obj)
    if not session or obj.id is None:
        return True  # New object or unattached, treat as everything changed

    if obj in session.new:
        return True

    for attr in attrs:
        if hasattr(obj, attr):
            hist = get_history(obj, attr)
            if hist.has_changes():
                # Strictly check if added and deleted values are actually different
                if hist.added and hist.deleted:
                    val1 = hist.added[0]
                    val2 = hist.deleted[0]
                    # Treat empty strings and None as the same logically
                    if (val1 == "" and val2 is None) or (val1 is None and val2 == ""):
                        continue
                    if str(val1) != str(val2):
                        return True
                else:
                    return True
    return False


def track_field(product, field_name, stage, is_filled, user_id, attrs_to_check):
    """Create / update / delete a single field-level approval event."""
    event = ProductApprovalEvent.query.filter_by(
        product_id=product.id, field_name=field_name
    ).first()

    if product.is_product_approved:
        # If already approved, freeze completion tracking (don't create/delete events),
        # but DO update the 'updated_at' and 'updated_by_id' if they edit the field.
        if event and is_filled and is_changed_in_session(product, attrs_to_check):
            now_str = helpers.get_ist_now()
            event.updated_at = now_str
            if user_id:
                event.updated_by_id = user_id
        return

    if is_filled:
        # Use get_ist_now() → IST string, same convention as product.created_at
        now_str = helpers.get_ist_now()
        now_naive = dt_module.datetime.strptime(now_str, "%Y-%m-%d %H:%M:%S")

        if not event:
            start_time = get_smart_time(product.id, stage - 1 if stage > 0 else 1)
            time_taken = None
            if start_time:
                diff = (now_naive - start_time).total_seconds()
                time_taken = max(diff, 0)  # Never negative

            event = ProductApprovalEvent(
                product_id=product.id,
                field_name=field_name,
                stage=stage,
                completed_at=now_str,
                updated_at=now_str,
                action_by_id=user_id,
                updated_by_id=user_id,
                time_taken_seconds=time_taken,
            )
            db.session.add(event)
        else:
            # Field already tracked – only update if the specific field actually changed
            if is_changed_in_session(product, attrs_to_check):
                event.updated_at = now_str
                if user_id:
                    event.updated_by_id = user_id
    else:
        # Field was cleared → do not remove the event to preserve action_by_id
        # and completed tracking. We only update if it actually changed to cleared.
        if event and is_changed_in_session(product, attrs_to_check):
            now_str = helpers.get_ist_now()
            event.updated_at = now_str
            if user_id:
                event.updated_by_id = user_id


def track_product_approval_events(product, user_id=None):
    """
    Evaluate every approval-relevant field on *product* and upsert /
    delete the corresponding ProductApprovalEvent rows.

    Stage mapping (matches get_pending_stage_info):
      Stage 2 – Core Data Completion: name, description, mrp, asp,
               cogs, weight/height/length/width, hsn,
               min_batch_qty (In-House only), bom (In-House/Job-Work only)
      Stage 3 – Barcode: barcode, barcode_sheet_downloaded
      Stage 4 – ERP Sync: vinculum, tally
      Parallel (0) – competitor_price, min_launch_qty, bom_packaging

    Fields already filled at creation time are recorded as Stage 2
    events with time_taken ≈ 0 (since they were given at creation).
    """
    if product.is_product_approved:
        return

    # ── Stage 2: Core Data Completion ───────────────────────────────
    track_field(
        product,
        "name",
        2,
        bool(product.name and str(product.name).strip()),
        user_id,
        ["name"],
    )
    track_field(
        product,
        "description",
        2,
        bool(product.description and str(product.description).strip()),
        user_id,
        ["description"],
    )
    track_field(
        product, "mrp", 2, bool(product.mrp and product.mrp > 0), user_id, ["mrp"]
    )
    track_field(
        product, "asp", 2, bool(product.asp and product.asp > 0), user_id, ["asp"]
    )
    track_field(
        product, "cogs", 2, bool(product.cogs and product.cogs > 0), user_id, ["cogs"]
    )
    track_field(
        product,
        "classification",
        2,
        bool(product.classification),
        user_id,
        ["classification"],
    )
    track_field(product, "hsn", 2, bool(product.hsn), user_id, ["hsn"])

    # Dimensions – only if requires_dimensions is not explicitly False
    requires_dimensions = product.requires_dimensions is not False
    if requires_dimensions:
        track_field(
            product,
            "weight",
            2,
            bool(product.weight and product.weight > 0),
            user_id,
            ["weight"],
        )
        track_field(
            product,
            "height",
            2,
            bool(product.height_dimension and product.height_dimension > 0),
            user_id,
            ["height_dimension"],
        )
        track_field(
            product,
            "width",
            2,
            bool(product.width_dimension and product.width_dimension > 0),
            user_id,
            ["width_dimension"],
        )
        track_field(
            product,
            "length",
            2,
            bool(product.length_dimension and product.length_dimension > 0),
            user_id,
            ["length_dimension"],
        )

    # BOM & Min Batch – only for In-House (1) or Job-Work (3)
    is_in_house = False
    is_inhouse_only = False
    if product.procurement_type_links:
        is_in_house = any(
            pt.procurement_type_id in (1, 3) for pt in product.procurement_type_links
        )
        is_inhouse_only = any(
            pt.procurement_type_id == 1 for pt in product.procurement_type_links
        )

    if is_in_house:
        track_field(product, "bom", 2, bool(product.has_bom), user_id, ["has_bom"])
    if is_inhouse_only:
        track_field(
            product,
            "min_batch_qty",
            2,
            bool(product.min_batch_qty and product.min_batch_qty > 0),
            user_id,
            ["min_batch_qty"],
        )

    # ── Stage 3: Barcode ────────────────────────────────────────────
    requires_barcode = product.requires_barcode_sku is not False
    if requires_barcode:
        track_field(
            product,
            "barcode",
            3,
            bool(product.barcode and str(product.barcode).strip()),
            user_id,
            ["barcode"],
        )
        track_field(
            product,
            "barcode_sheet_downloaded",
            3,
            bool(product.is_barcode_downloaded),
            user_id,
            ["is_barcode_downloaded"],
        )

    # ── Stage 4: ERP Sync ───────────────────────────────────────────
    track_field(
        product,
        "vinculum",
        4,
        bool(product.created_in_vinculum),
        user_id,
        ["created_in_vinculum"],
    )
    track_field(
        product,
        "tally",
        4,
        bool(product.created_in_tally),
        user_id,
        ["created_in_tally"],
    )

    # ── Parallel (Stage 0) ──────────────────────────────────────────
    track_field(
        product,
        "competitor_price",
        0,
        bool(product.competitor_price),
        user_id,
        ["competitor_price"],
    )
    track_field(
        product,
        "min_launch_qty",
        0,
        bool(product.min_launch_qty),
        user_id,
        ["min_launch_qty"],
    )

    if product.is_bundle:
        from core.models.product.BOMMaterial import BOMMaterial
        from core.models.product.product import Product as ComponentProduct, TypeEnum

        has_packaging = (
            BOMMaterial.query.join(
                ComponentProduct,
                BOMMaterial.component_id == ComponentProduct.id,
            )
            .filter(
                BOMMaterial.parent_id == product.id,
                ComponentProduct.type == TypeEnum.packaging,
            )
            .first()
            is not None
        )
        # Note: Packaging is harder to track via history since it involves relationships.
        # Passing an empty array means it won't be easily detected as "changed" unless it switches from False to True.
        track_field(product, "bom_packaging", 0, has_packaging, user_id, [])

    db.session.commit()
