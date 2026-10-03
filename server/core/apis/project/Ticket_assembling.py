"""
Assembling (WH-Packaging) ticket flow.

Handles the "Download Component Deduction Sheet" action: explodes the bundle
SKUs on an Assembling ticket into their level-1 BOM components (using the
same 3-table fallback as the Bundle Inventory tab), buckets the aggregated
components by product type, and sends the corresponding notification mails.

Also handles the two follow-up one-way confirmations for this flow:
production-issue confirmation and the Tally voucher number for packaging
consumption.
"""

import base64

from flask import Blueprint, request
from sqlalchemy import or_
from sqlalchemy.orm import selectinload
from sqlalchemy.orm.attributes import flag_modified

from core import db
from core.libs import helpers
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from core.libs.helpers import (
    send_assembling_vinculum_email,
    send_assembling_packaging_email,
    send_assembling_production_issue_email,
    send_assembling_bundle_inventory_increase_email,
    send_assembling_bundle_production_entry_email,
    send_assembling_unlock_notification_email,
    send_assembling_material_transfer_email,
    ASSEMBLING_VINCULUM_TO,
    ASSEMBLING_VINCULUM_CC,
    ASSEMBLING_PACKAGING_TO,
    ASSEMBLING_PACKAGING_CC,
    ASSEMBLING_PRODUCTION_TO,
    ASSEMBLING_PRODUCTION_CC,
    ASSEMBLING_TRANSFER_TO,
    ASSEMBLING_TRANSFER_CC,
)

from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.product.product import Product, TypeEnum
from core.models.product.bombing import ProductBombing, ProductBOM
from core.models.product.BOMMaterial import BOMMaterial
from core.models.user.user import User
from core.apis.dashboard.inventory import get_direct_components
from core.apis.project.Ticket import get_user_email_by_id

from openpyxl import Workbook
from openpyxl.styles import Font
from io import BytesIO

ticket_assembling_resources = Blueprint("ticket_assembling_resources", __name__)

ASSEMBLING_TICKET_TYPE = "Assembling"
ASSEMBLING_DEPARTMENT = "WH-Packaging"

# Bundle received-qty round: only this role or these specific users may unlock.
ASSEMBLING_UNLOCK_ROLE = 7
ASSEMBLING_UNLOCK_USER_IDS = (6, 12)

# ==============================================================================
# 🧪 TEST MODE TOGGLE FOR ASSEMBLING EMAILS
#
# Set to True  -> ALL emails (Vinculum, Packaging, Production, Unlock) go ONLY
#                 to ASSEMBLING_TEST_EMAIL (utsav@hairdramacompany.com).
#                 No other staff receives any emails during testing.
# Set to False -> PRODUCTION MODE. Sends to official team lists and adds
#                 ticket owner, requester, and actor to CC.
# ==============================================================================
ASSEMBLING_TEST_EMAIL_MODE = True
ASSEMBLING_TEST_EMAIL = "utsav@hairdramacompany.com"


def _resolve_recipients(main_to, default_cc, dynamic_cc=None):
    """Returns (main_recipients, cc_recipients) based on ASSEMBLING_TEST_EMAIL_MODE."""
    if ASSEMBLING_TEST_EMAIL_MODE:
        return [ASSEMBLING_TEST_EMAIL], [ASSEMBLING_TEST_EMAIL]
    merged_cc = list(set((default_cc or []) + (dynamic_cc or [])))
    return list(main_to or []), merged_cc

VINCULUM_SHEET_HEADERS = [
    "Stock adj Mode",
    "SKU",
    "Adjusted Bin",
    "ID",
    "Qty",
    "Reason",
    "Remarks",
    "IMEI No",
    "Lottable01",
    "Lottable02",
    "Lottable03",
    "Lottable04",
    "Lottable05",
    "Lottable06",
    "Lot",
    "LocCode",
]


def _build_bom_maps(bundle_ids):
    """Loads only the BOM rows for the given bundle (parent) ids — not the
    entire BOM tables. bundle_ids is typically 1-10 ids (the SKUs on one
    ticket), so this keeps both the query size and memory footprint small
    regardless of how large the product/BOM catalog is."""
    # These rows are read-only (never mutated), so pull only the columns
    # get_direct_components actually needs instead of full ORM rows — skips
    # uom/audit/image columns and avoids ORM identity-map overhead.
    new_bom_map = {}
    bm_rows = (
        BOMMaterial.query.filter(BOMMaterial.parent_id.in_(bundle_ids))
        .with_entities(
            BOMMaterial.parent_id,
            BOMMaterial.component_id,
            BOMMaterial.qty_per_unit,
            BOMMaterial.level,
        )
        .all()
    )
    for r in bm_rows:
        new_bom_map.setdefault(r.parent_id, []).append(r)

    product_bom_map = {}
    pbom_rows = (
        ProductBOM.query.filter(ProductBOM.parent_id.in_(bundle_ids))
        .with_entities(
            ProductBOM.parent_id,
            ProductBOM.component_id,
            ProductBOM.qty_per_unit,
            ProductBOM.level,
        )
        .all()
    )
    for r in pbom_rows:
        product_bom_map.setdefault(r.parent_id, []).append(r)

    old_bom_map = {}
    pb_rows = (
        ProductBombing.query.filter(ProductBombing.product_id.in_(bundle_ids))
        .with_entities(
            ProductBombing.product_id,
            ProductBombing.sku,
            ProductBombing.quantity,
        )
        .all()
    )
    for r in pb_rows:
        old_bom_map.setdefault(r.product_id, []).append(r)

    return new_bom_map, product_bom_map, old_bom_map


def _fetch_needed_products(ticket, new_bom_map, product_bom_map, old_bom_map):
    """Builds product_by_id / product_by_sku maps containing only the bundle
    SKUs themselves (already loaded via the ticket's skus relationship) plus
    whatever component products the filtered BOM rows actually reference —
    instead of loading the entire products table."""
    component_ids = set()
    for rows in new_bom_map.values():
        component_ids.update(bm.component_id for bm in rows)
    for rows in product_bom_map.values():
        component_ids.update(pbom.component_id for pbom in rows)

    old_skus_needed = set()
    for rows in old_bom_map.values():
        old_skus_needed.update(pb.sku for pb in rows)

    filters = []
    if component_ids:
        filters.append(Product.id.in_(component_ids))
    if old_skus_needed:
        filters.append(Product.sku.in_(old_skus_needed))

    needed_products = Product.query.filter(or_(*filters)).all() if filters else []

    product_by_id = {p.id: p for p in needed_products}
    product_by_sku = {p.sku: p for p in needed_products}

    # Bundle products are already loaded (selectinload) — no extra query needed.
    for ts in ticket.skus:
        if ts.sku:
            product_by_id.setdefault(ts.sku.id, ts.sku)
            product_by_sku.setdefault(ts.sku.sku, ts.sku)

    return product_by_id, product_by_sku


def _aggregate_components(
    ticket, product_by_id, product_by_sku, new_bom_map, product_bom_map, old_bom_map
):
    """Explodes every bundle SKU on the ticket into level-1 BOM components and
    aggregates required qty per component (unique across all bundles)."""
    aggregated = {}
    bundle_summary = []

    for ts in ticket.skus:
        bundle_product = ts.sku
        if not bundle_product:
            continue

        bundle_summary.append({"sku": bundle_product.sku, "qty": ts.qty})

        components = get_direct_components(
            bundle_product.id,
            product_by_id,
            product_by_sku,
            new_bom_map,
            product_bom_map,
            old_bom_map,
        )

        for comp in components:
            comp_id = comp["component_id"]
            required = (comp["qty_per_unit"] or 0) * (ts.qty or 0)
            aggregated[comp_id] = aggregated.get(comp_id, 0) + required

    return aggregated, bundle_summary


def _bucket_components(aggregated, product_by_id):
    finished_goods_list = []
    packaging_list = []
    production_list = []

    for comp_id, qty in aggregated.items():
        product = product_by_id.get(comp_id)
        if not product:
            continue

        if product.type == TypeEnum.finished_goods:
            finished_goods_list.append({"product": product, "qty": qty})
        elif product.type == TypeEnum.packaging:
            packaging_list.append({"product": product, "qty": qty})
        elif product.type in (TypeEnum.raw_material, TypeEnum.semi_finished):
            production_list.append({"product": product, "qty": qty})

    return finished_goods_list, packaging_list, production_list


def _build_vinculum_sheet(finished_goods_list):
    wb = Workbook()
    ws = wb.active
    ws.title = "Stock Adjustment"
    ws.append(VINCULUM_SHEET_HEADERS)
    for cell in ws[1]:
        cell.font = Font(bold=True)

    for item in finished_goods_list:
        product = item["product"]
        ws.append(
            [
                "Inventory Reduce",
                product.sku,
                product.bin,
                "",
                item["qty"],
                "Misc",
                "Reduce Inventory",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
            ]
        )

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output.getvalue()


def _build_bundle_sheet(rows):
    """rows: list of {"ticket_sku": TicketSku, "received_qty": int}"""
    wb = Workbook()
    ws = wb.active
    ws.title = "Stock Adjustment"
    ws.append(VINCULUM_SHEET_HEADERS)
    for cell in ws[1]:
        cell.font = Font(bold=True)

    for row in rows:
        product = row["ticket_sku"].sku
        ws.append(
            [
                "Inventory Increase",
                product.sku,
                product.bin,
                "",
                row["received_qty"],
                "Misc",
                "Increase Inventory",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                "",
            ]
        )

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output.getvalue()


@ticket_assembling_resources.route(
    "/assembling/<int:ticket_id>/download-deduction-sheet",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def download_assembling_deduction_sheet(user_id, user_role, ticket_id):
    try:
        data = request.get_json(silent=True) or {}
        raw_overrides = data.get("bin_overrides") or {}
        # keys may arrive as strings (JSON) - normalize to str for lookup
        bin_overrides = {str(k): v for k, v in raw_overrides.items()}

        ticket = (
            db.session.query(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(Ticket.project_id == ticket_id)
            .first()
        )
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        if (
            ticket.ticket_type != ASSEMBLING_TICKET_TYPE
            or ticket.assigned_department != ASSEMBLING_DEPARTMENT
        ):
            return APIResponse.respond(
                {
                    "message": "This action is only available for Assembling / WH-Packaging tickets"
                },
                400,
            )

        if ticket.is_component_sheet_downloaded:
            return APIResponse.respond(
                {
                    "message": "Component deduction sheet has already been downloaded for this ticket. This can only be done once."
                },
                400,
            )

        if not ticket.skus:
            return APIResponse.respond(
                {"message": "No SKUs added to this ticket."}, 400
            )

        bundle_ids = [ts.sku_id for ts in ticket.skus]
        new_bom_map, product_bom_map, old_bom_map = _build_bom_maps(bundle_ids)
        product_by_id, product_by_sku = _fetch_needed_products(
            ticket, new_bom_map, product_bom_map, old_bom_map
        )

        aggregated, bundle_summary = _aggregate_components(
            ticket,
            product_by_id,
            product_by_sku,
            new_bom_map,
            product_bom_map,
            old_bom_map,
        )

        if not aggregated:
            return APIResponse.respond(
                {"message": "No BOM components found for the SKUs on this ticket."}, 400
            )

        finished_goods_list, packaging_list, production_list = _bucket_components(
            aggregated, product_by_id
        )

        if not finished_goods_list:
            return APIResponse.respond(
                {
                    "message": "No finished-goods components found for the bundles on this ticket."
                },
                400,
            )

        # --- Bin check (Vinculum/finished-goods list only) ---
        missing_bin_skus = []
        for item in finished_goods_list:
            product = item["product"]
            override_bin = bin_overrides.get(str(product.id))
            effective_bin = (override_bin or product.bin or "").strip()
            if not effective_bin:
                missing_bin_skus.append(
                    {"sku_id": product.id, "sku": product.sku, "name": product.name}
                )

        if missing_bin_skus:
            return APIResponse.respond(
                {
                    "message": "Missing bin location for some SKUs",
                    "missing_bin_skus": missing_bin_skus,
                },
                409,
            )

        # Apply bin overrides (kept uncommitted until all mails succeed)
        for item in finished_goods_list:
            product = item["product"]
            override_bin = bin_overrides.get(str(product.id))
            if override_bin:
                product.bin = override_bin.strip()
                db.session.add(product)

        file_bytes = _build_vinculum_sheet(finished_goods_list)
        filename = f"ticket_{ticket_id}_component_deduction_sheet.xlsx"

        # Fetch emails for CC lists (Owner, Requester, Action done by)
        dynamic_cc = []
        for uid in (ticket.owner_id, ticket.requester_id, user_id):
            if uid:
                email = get_user_email_by_id(uid)
                if email and email not in dynamic_cc:
                    dynamic_cc.append(email)

        vinculum_to, vinculum_cc = _resolve_recipients(
            ASSEMBLING_VINCULUM_TO, ASSEMBLING_VINCULUM_CC, dynamic_cc
        )
        transfer_to, transfer_cc = _resolve_recipients(
            ASSEMBLING_TRANSFER_TO, ASSEMBLING_TRANSFER_CC, dynamic_cc
        )

        # --- Send all required mails. All-or-nothing: if any required mail
        # fails, roll back (discard bin overrides) and do not lock the ticket. ---
        vinculum_sent = send_assembling_vinculum_email(
            main_recipients=vinculum_to,
            cc_recipients=vinculum_cc,
            ticket_id=ticket_id,
            project_name=ticket.project_name,
            bundle_summary=bundle_summary,
            attachment_bytes=file_bytes,
            attachment_filename=filename,
        )
        if not vinculum_sent:
            db.session.rollback()
            return APIResponse.respond(
                {
                    "message": "Failed to send the Vinculum notification email. No changes were saved."
                },
                500,
            )

        # Combined transfer list for Nagji bhai (both production components and packaging components)
        transfer_items = []
        for i in production_list:
            transfer_items.append(
                {
                    "sku": i["product"].sku,
                    "qty": i["qty"],
                    "type": "Production Material",
                }
            )
        for i in packaging_list:
            transfer_items.append(
                {
                    "sku": i["product"].sku,
                    "qty": i["qty"],
                    "type": "Packaging Material",
                }
            )

        if transfer_items:
            transfer_sent = send_assembling_material_transfer_email(
                main_recipients=transfer_to,
                cc_recipients=transfer_cc,
                ticket_id=ticket_id,
                transfer_items=transfer_items,
            )
            if not transfer_sent:
                db.session.rollback()
                return APIResponse.respond(
                    {
                        "message": "Failed to send the Material Transfer email to Nagji bhai. No changes were saved."
                    },
                    500,
                )

        # --- All mails sent — now commit everything together ---
        ticket.is_component_sheet_downloaded = True
        ticket.component_sheet_downloaded_at = helpers.get_ist_now()

        # Auto-confirm production issue since transfer request is sent directly to Nagji bhai
        ticket.is_production_issue_confirmed = True
        ticket.production_issue_confirmed_at = helpers.get_ist_now()

        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(
            "Component deduction sheet downloaded — Vinculum stock deduction & material transfer notification sent to Nagji bhai",
            updater_email,
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Component deduction sheet generated and notifications sent.",
                "ticket_id": ticket_id,
                "filename": filename,
                "file_base64": base64.b64encode(file_bytes).decode("utf-8"),
                "is_component_sheet_downloaded": ticket.is_component_sheet_downloaded,
                "component_sheet_downloaded_at": ticket.component_sheet_downloaded_at,
                "is_production_issue_confirmed": ticket.is_production_issue_confirmed,
                "production_issue_confirmed_at": ticket.production_issue_confirmed_at,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_assembling_resources.route(
    "/assembling/<int:ticket_id>/confirm-production-issue",
    methods=["PUT"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def confirm_assembling_production_issue(user_id, user_role, ticket_id):
    try:
        ticket = Ticket.query.filter_by(project_id=ticket_id).first()
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        if (
            ticket.ticket_type != ASSEMBLING_TICKET_TYPE
            or ticket.assigned_department != ASSEMBLING_DEPARTMENT
        ):
            return APIResponse.respond(
                {
                    "message": "This action is only available for Assembling / WH-Packaging tickets"
                },
                400,
            )

        if not ticket.is_component_sheet_downloaded:
            return APIResponse.respond(
                {
                    "message": "The notification mail for this ticket hasn't been sent yet. Please wait until it's sent before confirming material issue."
                },
                400,
            )

        if ticket.is_production_issue_confirmed:
            return APIResponse.respond(
                {
                    "message": "Production issue already confirmed for this ticket. This cannot be changed."
                },
                400,
            )

        ticket.is_production_issue_confirmed = True
        ticket.production_issue_confirmed_at = helpers.get_ist_now()

        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(
            "Production issue confirmed (materials issued to assembly unit)",
            updater_email,
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Production issue confirmed.",
                "ticket_id": ticket_id,
                "is_production_issue_confirmed": ticket.is_production_issue_confirmed,
                "production_issue_confirmed_at": ticket.production_issue_confirmed_at,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_assembling_resources.route(
    "/assembling/<int:ticket_id>/tally-voucher",
    methods=["PUT"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def set_assembling_tally_voucher(user_id, user_role, ticket_id):
    try:
        data = request.get_json() or {}
        voucher_no = data.get("tally_voucher_no")

        if not voucher_no or not isinstance(voucher_no, str) or not voucher_no.strip():
            return APIResponse.respond(
                {"message": "Invalid or missing tally_voucher_no"}, 400
            )

        ticket = Ticket.query.filter_by(project_id=ticket_id).first()
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        if (
            ticket.ticket_type != ASSEMBLING_TICKET_TYPE
            or ticket.assigned_department != ASSEMBLING_DEPARTMENT
        ):
            return APIResponse.respond(
                {
                    "message": "This action is only available for Assembling / WH-Packaging tickets"
                },
                400,
            )

        if not ticket.is_component_sheet_downloaded:
            return APIResponse.respond(
                {
                    "message": "The notification mail for this ticket hasn't been sent yet. Please wait until it's sent before adding the voucher number."
                },
                400,
            )

        if ticket.tally_voucher_number:
            return APIResponse.respond(
                {
                    "message": "Tally voucher number already set for this ticket. This cannot be changed."
                },
                400,
            )

        ticket.tally_voucher_number = voucher_no.strip()

        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(
            f"Tally voucher number added: {voucher_no.strip()}", updater_email
        )

        db.session.commit()

        return APIResponse.respond(
            {
                "message": "Tally voucher number saved.",
                "ticket_id": ticket_id,
                "tally_voucher_no": ticket.tally_voucher_number,
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_assembling_resources.route(
    "/assembling/<int:ticket_id>/save-bundle-received-qty",
    methods=["PUT"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def save_bundle_received_qty(user_id, user_role, ticket_id):
    """
    One round of "received/assembled bundle qty" for an Assembling ticket.
    Adds the received qty to completion_qty, stages it in sent_qty, generates
    the bundle inventory-increase sheet, sends the Vinculum + Tally mails
    (all-or-nothing), and locks the ticket until an authorized user unlocks it.
    """
    try:
        data = request.get_json(silent=True) or {}
        completion_skus = data.get("completion_skus", [])
        is_final = bool(data.get("is_final", False))
        raw_overrides = data.get("bin_overrides") or {}
        bin_overrides = {str(k): v for k, v in raw_overrides.items()}

        if not isinstance(completion_skus, list):
            return APIResponse.respond(
                {"message": "Invalid 'completion_skus' format. Expected a list."}, 400
            )

        ticket = (
            db.session.query(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(Ticket.project_id == ticket_id)
            .first()
        )
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        if (
            ticket.ticket_type != ASSEMBLING_TICKET_TYPE
            or ticket.assigned_department != ASSEMBLING_DEPARTMENT
        ):
            return APIResponse.respond(
                {
                    "message": "This action is only available for Assembling / WH-Packaging tickets"
                },
                400,
            )

        if ticket.is_locked:
            return APIResponse.respond(
                {
                    "message": "This ticket is locked pending a Tally production entry. Ask an authorized user to unlock it before adding another received qty round."
                },
                400,
            )

        if not ticket.is_component_sheet_downloaded:
            return APIResponse.respond(
                {
                    "message": "Download the component deduction sheet before adding received qty."
                },
                400,
            )

        if not ticket.is_production_issue_confirmed:
            return APIResponse.respond(
                {
                    "message": "Confirm production issue (materials issued to assembly unit) before adding received qty."
                },
                400,
            )

        if not ticket.tally_voucher_number:
            return APIResponse.respond(
                {
                    "message": "Add the packaging Tally voucher number before adding received qty."
                },
                400,
            )

        ticket_sku_map = {ts.sku_id: ts for ts in ticket.skus}
        if not ticket_sku_map:
            return APIResponse.respond(
                {"message": f"No SKUs found for Ticket {ticket_id}"}, 404
            )

        rows = []
        for item in completion_skus:
            sku_id = item.get("sku_id")
            new_qty = item.get("qty")
            received_qty = item.get("received_qty")

            if sku_id not in ticket_sku_map or received_qty is None:
                continue

            received_qty = int(received_qty)
            if received_qty <= 0:
                continue

            rows.append(
                {
                    "ticket_sku": ticket_sku_map[sku_id],
                    "qty": new_qty,
                    "received_qty": received_qty,
                    "product_tally_voucher_no": item.get("product_tally_voucher_no"),
                }
            )

        if not rows:
            return APIResponse.respond(
                {
                    "message": "Enter a received qty greater than 0 for at least one SKU."
                },
                400,
            )

        # --- Requested qty ceiling: cumulative completion_qty can never
        # exceed what was originally requested for that bundle SKU. ---
        for row in rows:
            ts = row["ticket_sku"]
            requested_qty = ts.qty or 0
            new_completion_qty = (
                row["qty"]
                if row["qty"] is not None
                else (ts.completion_qty or 0) + row["received_qty"]
            )
            if new_completion_qty > requested_qty:
                product = ts.sku
                sku_label = product.sku if product else f"SKU#{ts.sku_id}"
                return APIResponse.respond(
                    {
                        "message": f"Completion qty ({new_completion_qty}) cannot exceed the requested qty ({requested_qty}) for {sku_label}."
                    },
                    400,
                )

        # --- Bin check (bundle SKUs themselves) ---
        missing_bin_skus = []
        for row in rows:
            product = row["ticket_sku"].sku
            if not product:
                continue
            override_bin = bin_overrides.get(str(product.id))
            effective_bin = (override_bin or product.bin or "").strip()
            if not effective_bin:
                missing_bin_skus.append(
                    {"sku_id": product.id, "sku": product.sku, "name": product.name}
                )

        if missing_bin_skus:
            return APIResponse.respond(
                {
                    "message": "Missing bin location for some SKUs",
                    "missing_bin_skus": missing_bin_skus,
                },
                409,
            )

        # Apply bin overrides (kept uncommitted until all mails succeed)
        for row in rows:
            product = row["ticket_sku"].sku
            override_bin = bin_overrides.get(str(product.id))
            if override_bin:
                product.bin = override_bin.strip()
                db.session.add(product)

        file_bytes = _build_bundle_sheet(rows)
        filename = f"ticket_{ticket_id}_bundle_inventory_increase_sheet.xlsx"
        bundle_summary = [
            {"sku": row["ticket_sku"].sku.sku, "qty": row["received_qty"]}
            for row in rows
        ]

        # Fetch emails for CC lists (Owner, Requester, Action done by)
        dynamic_cc = []
        for uid in (ticket.owner_id, ticket.requester_id, user_id):
            if uid:
                email = get_user_email_by_id(uid)
                if email and email not in dynamic_cc:
                    dynamic_cc.append(email)

        vinculum_to, vinculum_cc = _resolve_recipients(
            ASSEMBLING_VINCULUM_TO, ASSEMBLING_VINCULUM_CC, dynamic_cc
        )
        packaging_to, packaging_cc = _resolve_recipients(
            ASSEMBLING_PACKAGING_TO, ASSEMBLING_PACKAGING_CC, dynamic_cc
        )

        # --- Send both required mails. All-or-nothing. ---
        vinculum_sent = send_assembling_bundle_inventory_increase_email(
            main_recipients=vinculum_to,
            cc_recipients=vinculum_cc,
            ticket_id=ticket_id,
            project_name=ticket.project_name,
            bundle_summary=bundle_summary,
            attachment_bytes=file_bytes,
            attachment_filename=filename,
        )
        if not vinculum_sent:
            db.session.rollback()
            return APIResponse.respond(
                {
                    "message": "Failed to send the Vinculum notification email. No changes were saved."
                },
                500,
            )

        production_entry_sent = send_assembling_bundle_production_entry_email(
            main_recipients=packaging_to,
            cc_recipients=packaging_cc,
            ticket_id=ticket_id,
            bundle_summary=bundle_summary,
            is_final=is_final,
        )
        if not production_entry_sent:
            db.session.rollback()
            return APIResponse.respond(
                {
                    "message": "Failed to send the Tally production entry email. No changes were saved."
                },
                500,
            )

        # --- All mails sent — now commit everything together ---
        common_voucher = (data.get("tally_voucher_no") or "").strip()
        updater_email = get_user_email_by_id(user_id)
        recorded_vouchers = []

        for row in rows:
            ts = row["ticket_sku"]
            received_qty = row["received_qty"]
            vno = (row.get("product_tally_voucher_no") or common_voucher or "").strip()

            if vno:
                ts.product_tally_voucher_no = vno

            if row["qty"] is not None:
                old_comp_qty = ts.completion_qty or 0
                new_comp_qty = int(row["qty"])
                if old_comp_qty != new_comp_qty:
                    ts.completion_qty = new_comp_qty
                    ts.completion_qty_added_at = helpers.get_ist_now()
                    history = ts.completion_history or []
                    if not isinstance(history, list):
                        history = []
                    hist_entry = {
                        "qty": new_comp_qty,
                        "delta": new_comp_qty - old_comp_qty,
                        "updated_at": helpers.get_ist_now(),
                        "updated_by_email": updater_email,
                    }
                    if vno:
                        hist_entry["tally_voucher_no"] = vno
                    history.append(hist_entry)
                    ts.completion_history = list(history)
                    flag_modified(ts, "completion_history")

            # Since voucher is entered with completion qty, no need to lock/stage in sent_qty
            ts.sent_qty = 0
            ts.sent_qty_added_at = helpers.get_ist_now()
            db.session.add(ts)

            if received_qty > 0 and vno:
                pcode = ts.sku.sku if ts.sku else f"SKU#{ts.sku_id}"
                recorded_vouchers.append(f"{pcode}: {vno} (+{received_qty} pcs)")

            # Push the assembled bundle quantity to the hero allocation bucket
            product = ts.sku
            if product and received_qty > 0:
                try:
                    from core.apis.planner.hero_planner import (
                        push_to_hero_allocation_bucket,
                    )

                    push_to_hero_allocation_bucket(
                        product.sku, received_qty, "TICKET_ASSEMBLING", ticket_id
                    )
                except Exception as e:
                    print(
                        f"Failed to push assembling ticket allocation to hero bucket: {e}"
                    )

        # Automatically leave ticket UNLOCKED!
        ticket.is_locked = False
        ticket.is_final = is_final

        if is_final:
            ticket.status = "Completed"
            ticket.completion_date = helpers.get_ist_now()

        total_received = sum(r["received_qty"] for r in rows)
        voucher_info = f" with vouchers [{', '.join(recorded_vouchers)}]" if recorded_vouchers else ""
        if is_final:
            log_msg = f"Final bundle received qty saved ({total_received} pcs){voucher_info} — ticket Completed"
        else:
            log_msg = f"Bundle received qty saved ({total_received} pcs){voucher_info} — ticket ready for next round"
        ticket.add_log(log_msg, updater_email)

        db.session.commit()

        return APIResponse.respond(
            {
                "message": (
                    "Bundle inventory-increase sheet generated and notifications sent. Ticket Completed."
                    if is_final
                    else "Bundle inventory-increase sheet generated and notifications sent. Ticket ready for next round."
                ),
                "ticket_id": ticket_id,
                "filename": filename,
                "file_base64": base64.b64encode(file_bytes).decode("utf-8"),
                "is_locked": ticket.is_locked,
                "is_final": ticket.is_final,
                "status": ticket.status,
                "skus": [
                    {
                        "sku_id": r["ticket_sku"].sku_id,
                        "completion_qty": r["ticket_sku"].completion_qty,
                        "sent_qty": r["ticket_sku"].sent_qty,
                        "product_tally_voucher_no": r["ticket_sku"].product_tally_voucher_no,
                        "completion_history": r["ticket_sku"].completion_history,
                    }
                    for r in rows
                ],
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)


@ticket_assembling_resources.route(
    "/assembling/<int:ticket_id>/unlock-bundle-qty",
    methods=["POST"],
    strict_slashes=False,
)
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9, 10])
def unlock_assembling_bundle_qty(user_id, user_role, ticket_id):
    """
    Unlocks the ticket after the Tally production entry is confirmed, resetting
    sent_qty to 0 for the next round — or, if the round was final, marks the
    ticket Completed. Restricted to a specific role/user set, separate from the
    generic /unlock-ticket endpoint used by other ticket types.
    """
    try:
        if (
            user_role != ASSEMBLING_UNLOCK_ROLE
            and user_id not in ASSEMBLING_UNLOCK_USER_IDS
        ):
            return APIResponse.respond(
                {"message": "You are not authorized to unlock this ticket."}, 403
            )

        ticket = (
            db.session.query(Ticket)
            .options(selectinload(Ticket.skus).selectinload(TicketSku.sku))
            .filter(Ticket.project_id == ticket_id)
            .first()
        )
        if not ticket:
            return APIResponse.respond(
                {"message": f"Ticket {ticket_id} not found"}, 404
            )

        if (
            ticket.ticket_type != ASSEMBLING_TICKET_TYPE
            or ticket.assigned_department != ASSEMBLING_DEPARTMENT
        ):
            return APIResponse.respond(
                {
                    "message": "This action is only available for Assembling / WH-Packaging tickets"
                },
                400,
            )

        if not ticket.is_locked:
            return APIResponse.respond(
                {
                    "message": f"Ticket {ticket_id} is already unlocked",
                    "ticket_id": ticket_id,
                },
                200,
            )

        # Parse voucher payload
        data = request.get_json(silent=True) or {}
        sku_vouchers_input = data.get("sku_vouchers") or []
        common_voucher = (data.get("tally_voucher_no") or "").strip()

        voucher_map = {}
        for item in sku_vouchers_input:
            sid = item.get("sku_id")
            vno = (item.get("tally_voucher_no") or "").strip()
            if sid and vno:
                try:
                    voucher_map[int(sid)] = vno
                except (ValueError, TypeError):
                    pass

        # Identify SKUs that were completed in this round (staged in sent_qty)
        round_skus = [ts for ts in ticket.skus if (ts.sent_qty or 0) > 0]
        if not round_skus:
            # Fallback: SKUs with completion_qty > 0 if sent_qty wasn't tracked
            round_skus = [ts for ts in ticket.skus if (ts.completion_qty or 0) > 0]

        # Validate that each produced SKU has a voucher number
        missing_voucher_skus = []
        for ts in round_skus:
            vno = voucher_map.get(ts.sku_id) or common_voucher
            if not vno:
                pcode = ts.sku.sku if ts.sku else f"SKU#{ts.sku_id}"
                missing_voucher_skus.append(pcode)

        if missing_voucher_skus:
            return APIResponse.respond(
                {
                    "message": f"Product Tally voucher number is required for: {', '.join(missing_voucher_skus)}"
                },
                400,
            )

        updater_email = get_user_email_by_id(user_id)
        recorded_vouchers = []

        # Apply voucher numbers to TicketSku and update latest completion_history entry
        for ts in ticket.skus:
            vno = voucher_map.get(ts.sku_id) or common_voucher
            if vno:
                ts.product_tally_voucher_no = vno
                if ts in round_skus:
                    history = ts.completion_history or []
                    if isinstance(history, list) and len(history) > 0:
                        history[-1]["tally_voucher_no"] = vno
                        ts.completion_history = list(history)
                        flag_modified(ts, "completion_history")

            if ts in round_skus or (vno and (ts.completion_qty or 0) > 0):
                pcode = ts.sku.sku if ts.sku else f"SKU#{ts.sku_id}"
                effective_vno = vno or ts.product_tally_voucher_no or "N/A"
                qty_added = ts.sent_qty or 0
                if qty_added > 0:
                    recorded_vouchers.append(f"{pcode}: {effective_vno} (+{qty_added} pcs)")
                else:
                    recorded_vouchers.append(f"{pcode}: {effective_vno}")

            # Reset sent_qty for next round
            ts.sent_qty = 0
            db.session.add(ts)

        was_final = ticket.is_final
        ticket.is_locked = False

        vouchers_summary = ", ".join(recorded_vouchers) if recorded_vouchers else "Recorded"

        if was_final:
            ticket.status = "Completed"
            if not ticket.completion_date:
                ticket.completion_date = helpers.get_ist_now()
            ticket.status_remarks = (
                f"Completed upon unlock (Final assembling round — Tally vouchers: {vouchers_summary})"
            )
            ticket.add_log(
                f"Ticket unlocked and marked Completed — Product Tally voucher(s) recorded: {vouchers_summary}",
                updater_email,
            )
        else:
            ticket.add_log(
                f"Ticket unlocked — Product Tally voucher(s) recorded: {vouchers_summary}. Ready for next assembling round",
                updater_email,
            )

        db.session.add(ticket)
        db.session.commit()

        # Best-effort notification — Owner (To), Requester + actor (Cc).
        # Not rolled back on failure: the unlock/close itself already happened.
        try:
            if ASSEMBLING_TEST_EMAIL_MODE:
                to_list = [ASSEMBLING_TEST_EMAIL]
                cc_list = []
            else:
                owner = db.session.get(User, ticket.owner_id)
                requester = db.session.get(User, ticket.requester_id)
                actor = db.session.get(User, user_id)

                to_list = [owner.email] if owner and owner.email else []
                cc_list = list({u.email for u in (requester, actor) if u and u.email})

            if to_list:
                send_assembling_unlock_notification_email(
                    to_recipients=to_list,
                    cc_recipients=cc_list,
                    ticket_id=ticket_id,
                    is_final=was_final,
                )
        except Exception as mail_err:
            print(f"⚠️ Assembling unlock notification mail failed: {mail_err}")

        return APIResponse.respond(
            {
                "message": f"Ticket {ticket_id} unlocked successfully",
                "ticket_id": ticket_id,
                "is_locked": ticket.is_locked,
                "status": ticket.status,
                "skus": [
                    {
                        "sku_id": ts.sku_id,
                        "sku_name": ts.sku.sku if ts.sku else None,
                        "qty": ts.qty,
                        "completion_qty": ts.completion_qty or 0,
                        "sent_qty": ts.sent_qty or 0,
                        "product_tally_voucher_no": ts.product_tally_voucher_no,
                        "completion_history": ts.completion_history,
                    }
                    for ts in ticket.skus
                ],
            },
            200,
        )

    except Exception as e:
        db.session.rollback()
        return HDCoError.server_error(rollback_db=True, error=e)
