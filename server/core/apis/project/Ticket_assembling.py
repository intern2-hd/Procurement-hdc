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
from sqlalchemy.orm import selectinload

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
    ASSEMBLING_VINCULUM_TO,
    ASSEMBLING_VINCULUM_CC,
    ASSEMBLING_PACKAGING_TO,
    ASSEMBLING_PACKAGING_CC,
    ASSEMBLING_PRODUCTION_TO,
    ASSEMBLING_PRODUCTION_CC,
)

from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.product.product import Product, TypeEnum
from core.models.product.bombing import ProductBombing, ProductBOM
from core.models.product.BOMMaterial import BOMMaterial
from core.apis.dashboard.inventory import get_direct_components
from core.apis.project.Ticket import get_user_email_by_id

from openpyxl import Workbook
from openpyxl.styles import Font
from io import BytesIO

ticket_assembling_resources = Blueprint("ticket_assembling_resources", __name__)

ASSEMBLING_TICKET_TYPE = "Assembling"
ASSEMBLING_DEPARTMENT = "WH-Packaging"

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


def _build_bom_maps():
    new_bom_map = {}
    for bm in BOMMaterial.query.all():
        new_bom_map.setdefault(bm.parent_id, []).append(bm)

    product_bom_map = {}
    for pbom in ProductBOM.query.all():
        product_bom_map.setdefault(pbom.parent_id, []).append(pbom)

    old_bom_map = {}
    for pb in ProductBombing.query.all():
        old_bom_map.setdefault(pb.product_id, []).append(pb)

    return new_bom_map, product_bom_map, old_bom_map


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

        all_products = Product.query.all()
        product_by_id = {p.id: p for p in all_products}
        product_by_sku = {p.sku: p for p in all_products}

        new_bom_map, product_bom_map, old_bom_map = _build_bom_maps()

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

        # --- Send all required mails. All-or-nothing: if any required mail
        # fails, roll back (discard bin overrides) and do not lock the ticket. ---
        vinculum_sent = send_assembling_vinculum_email(
            main_recipients=ASSEMBLING_VINCULUM_TO,
            cc_recipients=ASSEMBLING_VINCULUM_CC,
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

        if packaging_list:
            packaging_sent = send_assembling_packaging_email(
                main_recipients=ASSEMBLING_PACKAGING_TO,
                cc_recipients=ASSEMBLING_PACKAGING_CC,
                ticket_id=ticket_id,
                packaging_list=[
                    {"sku": i["product"].sku, "qty": i["qty"]} for i in packaging_list
                ],
            )
            if not packaging_sent:
                db.session.rollback()
                return APIResponse.respond(
                    {
                        "message": "Failed to send the Packaging notification email. No changes were saved."
                    },
                    500,
                )

        if production_list:
            production_sent = send_assembling_production_issue_email(
                main_recipients=ASSEMBLING_PRODUCTION_TO,
                cc_recipients=ASSEMBLING_PRODUCTION_CC,
                ticket_id=ticket_id,
                production_list=[
                    {"sku": i["product"].sku, "qty": i["qty"]} for i in production_list
                ],
            )
            if not production_sent:
                db.session.rollback()
                return APIResponse.respond(
                    {
                        "message": "Failed to send the Production notification email. No changes were saved."
                    },
                    500,
                )

        # --- All mails sent — now commit everything together ---
        ticket.is_component_sheet_downloaded = True
        ticket.component_sheet_downloaded_at = helpers.get_ist_now()

        if not production_list:
            # Nothing to issue — auto-confirm.
            ticket.is_production_issue_confirmed = True
            ticket.production_issue_confirmed_at = helpers.get_ist_now()

        updater_email = get_user_email_by_id(user_id)
        ticket.add_log(
            "Component deduction sheet downloaded — Vinculum/Packaging/Production notifications sent",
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
