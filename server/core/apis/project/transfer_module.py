import os
from core.libs.azure_blob import get_sas_url


def safe_image_url(url):
    return get_sas_url(url, is_image=True) if url else None


from flask import Blueprint, request
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs import helpers
from core.models.user.user import User
from core.models.Project.Transfer import Transfer, TransferTicket
from core.models.Project.Ticket import Ticket
from core.models.Project.Ticket_sku import TicketSku
from core.models.product.product import Product
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink
from core.apis.project.Ticket import send_sent_sku_info_email
from core.libs.production_lead_time_service import complete_mfg_ticket_link
from flask_mail import Message
from sqlalchemy.orm.attributes import flag_modified

project_transfer_bp = Blueprint("project_transfer", __name__)


def send_transfer_sent_email(transfer_id, items, updater_email):
    try:
        mail = helpers.setup_mail()

        recipients = [
            "nagji@hairdramacompany.com",
            "sabina.shaikh@hairdramacompany.com",
            "utsav@hairdramacompany.com",
            "Preksha@hairdramacompany.com",
        ]

        cc_list = ["bhaskar@hairdramacompany.com"]
        if updater_email:
            cc_list.append(updater_email)

        table_rows = ""
        for ticket_id, sku, qty, is_f in items:
            table_rows += f"""
            <tr>
                <td style="padding:8px; border:1px solid #ddd;">{ticket_id}</td>
                <td style="padding:8px; border:1px solid #ddd;">{sku}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">{qty}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">{"Yes" if is_f else "No"}</td>
            </tr>
            """

        html_body = f"""
        <p>Hello,</p>
        <p>A new transfer (Transfer ID: <b>{transfer_id}</b>) has been dispatched from Production to Warehouse by <b>{updater_email}</b>.</p>
        <p><b>Dispatch Date:</b> {helpers.get_ist_now()}</p>

        <table style="width:100%; border-collapse: collapse; border: 1px solid #ddd;">
            <thead>
                <tr style="background-color: #f2f2f2;">
                    <th style="padding:8px; border:1px solid #ddd; text-align:left;">Ticket ID</th>
                    <th style="padding:8px; border:1px solid #ddd; text-align:left;">SKU</th>
                    <th style="padding:8px; border:1px solid #ddd; text-align:center;">Sent Qty</th>
                    <th style="padding:8px; border:1px solid #ddd; text-align:center;">Final Dispatch?</th>
                </tr>
            </thead>
            <tbody>{table_rows}</tbody>
        </table>
        <p>Regards,<br><b>Tech Team – HDC</b></p>
        """

        msg = Message(
            subject=f"Transfer Dispatched - ID #{transfer_id}",
            recipients=list(set(recipients)),
            cc=list(set(cc_list)),
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)
        return True
    except Exception as e:
        print(f"❌ Mail failed: {e}")
        return False


@project_transfer_bp.route("/available-tickets", methods=["GET"])
@check_jwt
def available_tickets(user_id, user_role):
    try:
        tickets = (
            db.session.query(Ticket)
            .filter(
                Ticket.assigned_department == "Production",
                Ticket.status != "Completed",
                Ticket.is_locked == False,
            )
            .all()
        )

        results = [
            {"id": t.project_id, "project_name": t.project_name} for t in tickets
        ]
        return APIResponse.respond(results, 200)
    except Exception as e:
        raise HDCoError(message=str(e), status_code=500)


@project_transfer_bp.route("/create", methods=["POST"])
@check_jwt
def create_transfer(user_id, user_role):
    try:
        new_transfer = Transfer(status="Draft", created_by=user_id, updated_by=user_id)
        db.session.add(new_transfer)
        db.session.commit()
        return APIResponse.respond(
            {
                "transfer_id": new_transfer.id,
                "message": "Transfer created successfully",
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route("/<int:transfer_id>/add-tickets", methods=["POST"])
@check_jwt
def add_tickets(user_id, user_role, transfer_id):
    try:
        data = request.json
        ticket_ids = data.get("ticket_ids", [])

        if not ticket_ids:
            return APIResponse.respond({"message": "ticket_ids is required"}, 400)

        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return APIResponse.respond({"message": "Transfer not found"}, 404)

        if transfer.status != "Draft":
            return APIResponse.respond(
                {"message": "Can only add tickets to Draft transfers"}, 400
            )

        for tid in ticket_ids:
            # Check if ticket already added
            existing_tt = (
                db.session.query(TransferTicket)
                .filter_by(transfer_id=transfer_id, ticket_id=tid)
                .first()
            )
            if existing_tt:
                continue

            ticket = db.session.query(Ticket).get(tid)
            if not ticket:
                continue

            tt = TransferTicket(
                transfer_id=transfer_id,
                ticket_id=tid,
                skus_payload={},  # Will be populated on save draft/send
            )
            db.session.add(tt)

        db.session.commit()
        return APIResponse.respond({"message": "Tickets added successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route(
    "/<int:transfer_id>/remove-ticket/<int:ticket_id>", methods=["DELETE"]
)
@check_jwt
def remove_ticket(user_id, user_role, transfer_id, ticket_id):
    try:
        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return APIResponse.respond({"message": "Transfer not found"}, 404)

        if transfer.status != "Draft":
            return APIResponse.respond(
                {"message": "Can only remove tickets from Draft transfers"}, 400
            )

        tt = (
            db.session.query(TransferTicket)
            .filter_by(transfer_id=transfer_id, ticket_id=ticket_id)
            .first()
        )
        if not tt:
            return APIResponse.respond(
                {"message": "Ticket not found in this transfer"}, 404
            )

        db.session.delete(tt)
        db.session.commit()

        return APIResponse.respond({"message": "Ticket removed successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route("/<int:transfer_id>/save-draft", methods=["PUT"])
@check_jwt
def save_draft(user_id, user_role, transfer_id):
    try:
        data = request.json
        skus_data = data.get("skus", [])
        tickets_final = data.get("tickets_final", {})  # { "2333": True, "2334": False }

        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return APIResponse.respond({"message": "Transfer not found"}, 404)

        if transfer.status != "Draft":
            return APIResponse.respond(
                {"message": "Only Draft transfers can be updated"}, 400
            )

        # Group skus by transfer_ticket_id
        for tt in transfer.transfer_tickets:
            payload = dict(tt.skus_payload or {})

            # Store per-ticket is_final in payload metadata
            is_final_for_ticket = tickets_final.get(str(tt.ticket_id), False)
            payload["_is_final"] = is_final_for_ticket

            for sku_data in skus_data:
                if sku_data.get("transfer_ticket_id") == tt.id:
                    sku_id_str = str(sku_data.get("sku_id"))
                    if sku_id_str not in payload:
                        payload[sku_id_str] = {}
                    payload[sku_id_str]["sent_qty"] = sku_data.get("sent_qty", 0)
            tt.skus_payload = payload
            flag_modified(tt, "skus_payload")

        transfer.updated_by = user_id
        db.session.commit()
        return APIResponse.respond({"message": "Transfer updated successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route("/<int:transfer_id>/send", methods=["PUT"])
@check_jwt
def send_transfer(user_id, user_role, transfer_id):
    try:
        data = request.json
        print("send skus data", data)
        skus_data = data.get("skus", [])
        tickets_final = data.get("tickets_final", {})  # { "2333": True, "2334": False }

        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return APIResponse.respond({"message": "Transfer not found"}, 404)

        if transfer.status != "Draft":
            return APIResponse.respond(
                {"message": "Only Draft transfers can be sent"}, 400
            )

        transfer.status = "Sent"
        transfer.sent_at = helpers.get_ist_now()
        transfer.updated_by = user_id

        mail_items = []
        pending_tasks = []
        user = db.session.query(User).get(user_id)
        updater_email = user.email if user else "Unknown"

        # Bulk load products and ticketskus
        ticket_ids = [tt.ticket_id for tt in transfer.transfer_tickets]
        all_ticket_skus = (
            db.session.query(TicketSku)
            .filter(TicketSku.ticket_id.in_(ticket_ids))
            .all()
            if ticket_ids
            else []
        )
        sku_ids = [s.get("sku_id") for s in skus_data if s.get("sku_id")]
        all_products = (
            db.session.query(Product).filter(Product.id.in_(sku_ids)).all()
            if sku_ids
            else []
        )
        all_tickets = (
            db.session.query(Ticket).filter(Ticket.project_id.in_(ticket_ids)).all()
            if ticket_ids
            else []
        )

        tsku_map = {(tsku.ticket_id, tsku.sku_id): tsku for tsku in all_ticket_skus}
        product_map = {p.id: p for p in all_products}
        ticket_map = {t.project_id: t for t in all_tickets}

        for tt in transfer.transfer_tickets:
            payload = dict(tt.skus_payload or {})
            ticket = ticket_map.get(tt.ticket_id)
            if not ticket:
                continue

            is_final_for_ticket = tickets_final.get(str(tt.ticket_id), False)
            payload["_is_final"] = is_final_for_ticket
            updated_count = 0

            for sku_data in skus_data:
                if sku_data.get("transfer_ticket_id") == tt.id:
                    sku_id = sku_data.get("sku_id")
                    sku_id_str = str(sku_id)
                    sent_qty = sku_data.get("sent_qty", 0)

                    if sku_id_str not in payload:
                        payload[sku_id_str] = {}
                    payload[sku_id_str]["sent_qty"] = sent_qty

                    ticket_sku = tsku_map.get((tt.ticket_id, sku_id))
                    if ticket_sku and sent_qty > 0:
                        old_qty = ticket_sku.sent_qty or 0
                        new_qty = old_qty + sent_qty

                        # 🔒 Validation: Check manufacturing workflow checkmarks if sending full qty
                        from core.models.Worker.ManufacturingTicketLink import (
                            ManufacturingTicketLink,
                        )

                        links = (
                            db.session.query(ManufacturingTicketLink)
                            .filter(
                                ManufacturingTicketLink.ticket_id == tt.ticket_id,
                                ManufacturingTicketLink.sku_id == sku_id,
                            )
                            .all()
                        )

                        if links and new_qty >= ticket_sku.qty:
                            for link in links:
                                incomplete = []
                                completed = []
                                if not link.is_material_issued:
                                    incomplete.append("Material Issued")
                                else:
                                    completed.append("Material Issued")
                                if not link.is_production_complete:
                                    incomplete.append("Production Complete")
                                else:
                                    completed.append("Production Complete")
                                if not link.tally_entry_complete:
                                    incomplete.append("Tally Entry")
                                else:
                                    completed.append("Tally Entry")
                                    
                                if link.has_variance and not link.is_variance_resolved:
                                    incomplete.append("Variance Resolution")
                                elif link.has_variance and link.is_variance_resolved:
                                    completed.append("Variance Resolution")

                                if incomplete:
                                    product = product_map.get(sku_id)
                                    sku_code = (
                                        product.sku if product else f"SKU#{sku_id}"
                                    )
                                    pending_str = ", ".join(incomplete)
                                    completed_str = (
                                        ", ".join(completed) if completed else "None"
                                    )
                                    pending_tasks.append({
                                        "ticket_id": tt.ticket_id,
                                        "sku_code": sku_code,
                                        "pending": incomplete,
                                        "completed": completed
                                    })
                                    # We don't rollback/return here anymore, we collect them.

                        if pending_tasks:
                            # Skip the rest of the updates for this SKU if we already know we're gonna fail
                            continue

                        ticket_sku.sent_qty = new_qty
                        ticket_sku.sent_qty_added_at = transfer.sent_at

                        history = ticket_sku.sent_history or []
                        if not isinstance(history, list):
                            history = []
                        history.append(
                            {
                                "qty": new_qty,
                                "delta": sent_qty,
                                "updated_at": str(helpers.get_ist_now()),
                                "updated_by_email": updater_email,
                            }
                        )
                        ticket_sku.sent_history = list(history)

                        updated_count += 1
                        product = product_map.get(sku_id)
                        mail_items.append(
                            (
                                tt.ticket_id,
                                product.sku if product else f"ID:{sku_id}",
                                sent_qty,
                                is_final_for_ticket,
                            )
                        )

            tt.skus_payload = payload
            flag_modified(tt, "skus_payload")

            # Lock the Ticket and set final status
            ticket.is_locked = True
            ticket.is_final = is_final_for_ticket
            ticket.updated_by = user_id

            log_msg = f"Sent quantities updated via Transfer #{transfer_id} — {updated_count} SKU(s)"
            if is_final_for_ticket:
                log_msg += " (marked as final)"
            ticket.add_log(log_msg, updater_email)

        if pending_tasks:
            db.session.rollback()
            return APIResponse.respond({
                "message": "Cannot send full quantity. Some manufacturing workflow checkmarks are pending.",
                "pending_tasks": pending_tasks
            }, 400)

        db.session.commit()

        from flask import current_app
        import threading

        app_obj = current_app._get_current_object()

        def _send_mail(app_context, m_items, u_id):
            with app_context.app_context():
                from core.libs.helpers import send_transfer_sent_email_combined

                updater = db.session.get(User, u_id)
                updater_email_addr = updater.email if updater else "Unknown"
                try:
                    send_transfer_sent_email_combined(
                        app_context, transfer_id, m_items, updater_email_addr
                    )
                except Exception as mail_e:
                    print(
                        f"Failed to send combined send email for transfer {transfer_id}: {mail_e}"
                    )

        threading.Thread(target=_send_mail, args=(app_obj, mail_items, user_id)).start()

        return APIResponse.respond({"message": "Transfer sent successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route("/<int:transfer_id>/receive", methods=["PUT"])
@check_jwt
def receive_transfer(user_id, user_role, transfer_id):
    try:
        data = request.json
        skus_data = data.get("skus", [])

        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return APIResponse.respond({"message": "Transfer not found"}, 404)

        if transfer.status != "Sent":
            return APIResponse.respond(
                {"message": "Only Sent transfers can be received"}, 400
            )

        transfer.status = "Completed"
        transfer.completed_at = helpers.get_ist_now()
        transfer.updated_by = user_id

        user = db.session.query(User).get(user_id)
        updater_email = user.email if user else "Unknown"

        vinculum_batch_id = data.get("vinculum_batch_id")
        if vinculum_batch_id and str(vinculum_batch_id).strip():
            transfer.vinculum_batch_id = str(vinculum_batch_id).strip()
            transfer.vinculum_updated_at = helpers.get_ist_now()
            transfer.vinculum_updated_by = updater_email

        # Bulk load
        ticket_ids = [tt.ticket_id for tt in transfer.transfer_tickets]
        all_ticket_skus = (
            db.session.query(TicketSku)
            .filter(TicketSku.ticket_id.in_(ticket_ids))
            .all()
            if ticket_ids
            else []
        )
        tsku_map = {(tsku.ticket_id, tsku.sku_id): tsku for tsku in all_ticket_skus}
        all_tickets = (
            db.session.query(Ticket).filter(Ticket.project_id.in_(ticket_ids)).all()
            if ticket_ids
            else []
        )
        ticket_map = {t.project_id: t for t in all_tickets}

        for tt in transfer.transfer_tickets:
            payload = dict(tt.skus_payload or {})
            ticket = ticket_map.get(tt.ticket_id)
            if not ticket:
                continue

            for sku_data in skus_data:
                if sku_data.get("transfer_ticket_id") == tt.id:
                    sku_id = sku_data.get("sku_id")
                    sku_id_str = str(sku_id)
                    received_qty = sku_data.get("received_qty", 0)
                    bin_str = sku_data.get("bin", None)

                    if sku_id_str not in payload:
                        payload[sku_id_str] = {}
                    payload[sku_id_str]["received_qty"] = received_qty
                    payload[sku_id_str]["bin"] = bin_str

                    if bin_str:
                        product = db.session.query(Product).get(sku_id)
                        if product:
                            product.bin = bin_str

                    ticket_sku = tsku_map.get((tt.ticket_id, sku_id))
                    if ticket_sku and received_qty > 0:
                        old_qty = ticket_sku.completion_qty or 0
                        new_qty = old_qty + received_qty

                        ticket_sku.completion_qty = new_qty
                        ticket_sku.completion_qty_added_at = transfer.completed_at

                        history = ticket_sku.completion_history or []
                        if not isinstance(history, list):
                            history = []
                        history.append(
                            {
                                "qty": new_qty,
                                "delta": received_qty,
                                "updated_at": str(helpers.get_ist_now()),
                                "updated_by_email": updater_email,
                            }
                        )
                        ticket_sku.completion_history = list(history)
                        flag_modified(ticket_sku, "completion_history")

                        # Set Vinculum complete if qty matches
                        if ticket_sku.completion_qty >= ticket_sku.qty:
                            mfg_links = (
                                db.session.query(ManufacturingTicketLink)
                                .filter(
                                    ManufacturingTicketLink.ticket_id == tt.ticket_id,
                                    ManufacturingTicketLink.sku_id == sku_id,
                                )
                                .all()
                            )
                            for mfg_link in mfg_links:
                                mfg_link.is_qc_complete = True
                                mfg_link.is_vinculum_updated = True
                                complete_mfg_ticket_link(mfg_link)

            # We DO NOT unlock/complete here anymore. It will be done via email action.
            is_final = payload.get("_is_final", False)
            log_msg = f"Received quantities updated via Transfer #{transfer_id}"
            if is_final:
                log_msg += " (marked as final)"
            ticket.add_log(log_msg, updater_email)

            tt.skus_payload = payload
            flag_modified(tt, "skus_payload")

        db.session.commit()

        from flask import current_app
        import threading

        app_obj = current_app._get_current_object()
        host_url = helpers.get_api_base_url(request.host_url)

        def _send_receive_mail(app_context, t_id, u_email, h_url):
            with app_context.app_context():
                transfer = db.session.query(Transfer).get(t_id)
                combined_items = []
                transfer_is_final = False
                for tt in transfer.transfer_tickets:
                    payload = tt.skus_payload or {}
                    if payload.get("_is_final", False):
                        transfer_is_final = True
                    for sku_id_str, sku_info in payload.items():
                        if sku_id_str == "_is_final":
                            continue
                        try:
                            r_qty = int(sku_info.get("received_qty", 0))
                        except (ValueError, TypeError):
                            r_qty = 0

                        print(f"DEBUG MAIL: sku_id={sku_id_str}, received_qty={r_qty}")

                        if r_qty > 0:
                            product = db.session.query(Product).get(int(sku_id_str))

                            # Push to hero allocation bucket
                            try:
                                from core.apis.planner.hero_planner import (
                                    push_to_hero_allocation_bucket,
                                )

                                push_to_hero_allocation_bucket(
                                    product.sku, r_qty, "TICKET", tt.ticket_id
                                )
                                print(
                                    f"DEBUG MAIL: pushed {r_qty} of {product.sku} to hero bucket"
                                )
                            except Exception as e:
                                print(
                                    f"Failed to push ticket allocation to hero bucket: {e}"
                                )

                            combined_items.append(
                                {
                                    "ticket_id": tt.ticket_id,
                                    "sku": (
                                        product.sku if product else f"ID:{sku_id_str}"
                                    ),
                                    "qty": r_qty,
                                    "bin": sku_info.get("bin")
                                    or (product.bin if product else ""),
                                }
                            )

                print(f"DEBUG MAIL: combined_items = {combined_items}")
                if combined_items:
                    try:
                        from core.libs.helpers import (
                            send_transfer_receive_email_combined,
                        )

                        print(
                            "DEBUG MAIL: Calling send_transfer_receive_email_combined"
                        )
                        send_transfer_receive_email_combined(
                            app_context=app_context,
                            transfer_id=t_id,
                            mail_items=combined_items,
                            is_final=transfer_is_final,
                            updater_email=u_email,
                            host_url=h_url,
                        )
                    except Exception as mail_err:
                        print(
                            f"Failed to send combined receive email for transfer {t_id}: {mail_err}"
                        )

        threading.Thread(
            target=_send_receive_mail,
            args=(app_obj, transfer_id, updater_email, host_url),
        ).start()

        return APIResponse.respond({"message": "Transfer received successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route("/list", methods=["GET"])
@check_jwt
def list_transfers(user_id, user_role):
    try:
        status_filter = request.args.get("status")
        query = db.session.query(Transfer)

        if status_filter:
            if status_filter == "Active":
                query = query.filter(Transfer.status != "Completed")
            else:
                query = query.filter(Transfer.status == status_filter)

        transfers = query.order_by(Transfer.id.desc()).all()
        results = []
        for t in transfers:
            ticket_ids = [tt.ticket_id for tt in t.transfer_tickets]
            creator = db.session.query(User).get(t.created_by)

            results.append(
                {
                    "id": t.id,
                    "status": t.status,
                    "vinculum_batch_id": t.vinculum_batch_id,
                    "vinculum_updated_at": (
                        t.vinculum_updated_at.isoformat()
                        if t.vinculum_updated_at
                        else None
                    ),
                    "vinculum_updated_by": t.vinculum_updated_by,
                    "created_at": t.created_at.isoformat() if t.created_at else None,
                    "created_by_name": creator.email if creator else "Unknown",
                    "ticket_ids": ticket_ids,
                    "ticket_count": len(ticket_ids),
                }
            )
        return APIResponse.respond(results, 200)
    except Exception as e:
        raise HDCoError(message=str(e), status_code=500)


@project_transfer_bp.route("/<int:transfer_id>", methods=["GET"])
@check_jwt
def get_transfer_details(user_id, user_role, transfer_id):
    try:
        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            raise HDCoError(message="Transfer not found", status_code=404)

        skus_details = []
        tickets_final = {}

        # 1. Gather all ticket IDs and bulk fetch TicketSkus
        ticket_ids = [tt.ticket_id for tt in transfer.transfer_tickets]
        if ticket_ids:
            all_ticket_skus = (
                db.session.query(TicketSku)
                .filter(TicketSku.ticket_id.in_(ticket_ids))
                .all()
            )
            all_tickets = db.session.query(Ticket).filter(Ticket.project_id.in_(ticket_ids)).all()
        else:
            all_ticket_skus = []
            all_tickets = []
            
        ticket_map = {t.project_id: t for t in all_tickets}
        ticket_names = {t.project_id: t.project_name for t in all_tickets}

        # 2. Gather all sku IDs and bulk fetch Products
        sku_ids = [tsku.sku_id for tsku in all_ticket_skus]
        if sku_ids:
            all_products = (
                db.session.query(Product).filter(Product.id.in_(sku_ids)).all()
            )
        else:
            all_products = []

        product_map = {p.id: p for p in all_products}
        tsku_map = {}
        for tsku in all_ticket_skus:
            tsku_map.setdefault(tsku.ticket_id, []).append(tsku)

        for tt in transfer.transfer_tickets:
            payload = tt.skus_payload or {}
            tickets_final[tt.ticket_id] = payload.get("_is_final", False)

            skus = tsku_map.get(tt.ticket_id, [])

            for tsku in skus:
                product = product_map.get(tsku.sku_id)
                sku_id_str = str(tsku.sku_id)
                sku_info = payload.get(sku_id_str, {})

                # Fetch bin from payload, fallback to product.bin
                bin_value = sku_info.get("bin")
                if not bin_value and product:
                    bin_value = product.bin

                skus_details.append(
                    {
                        "transfer_ticket_id": tt.id,
                        "ticket_id": tt.ticket_id,
                        "sku_id": tsku.sku_id,
                        "sku": product.sku if product else f"ID:{tsku.sku_id}",
                        "product_name": product.name if product else "",
                        "image_url": (
                            safe_image_url(product.image_url) if product else None
                        ),
                        "uom": product.unit_of_measure if product else "",
                        "assigned_qty": tsku.qty,
                        "sent_qty": sku_info.get("sent_qty", 0),
                        "received_qty": sku_info.get("received_qty", 0),
                        "completion_qty": tsku.completion_qty or 0,
                        "bin": bin_value or "",
                    }
                )

        return APIResponse.respond(
            {
                "id": transfer.id,
                "status": transfer.status,
                "vinculum_batch_id": transfer.vinculum_batch_id,
                "vinculum_updated_at": (
                    transfer.vinculum_updated_at.isoformat()
                    if transfer.vinculum_updated_at
                    else None
                ),
                "vinculum_updated_by": transfer.vinculum_updated_by,
                "tickets_final": tickets_final,
                "ticket_names": ticket_names,
                "skus": skus_details,
            },
            200,
        )
    except Exception as e:
        raise HDCoError(message=str(e), status_code=500)


@project_transfer_bp.route("/<int:transfer_id>/vinculum-batch", methods=["PUT"])
@check_jwt
def update_vinculum_batch(user_id, user_role, transfer_id):
    try:
        data = request.json or {}
        batch_id = data.get("vinculum_batch_id", "")
        batch_id_clean = batch_id.strip() if batch_id else None

        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return APIResponse.respond({"message": "Transfer not found"}, 404)

        user = db.session.query(User).get(user_id)
        updater_email = user.email if user else "Unknown"

        transfer.vinculum_batch_id = batch_id_clean
        transfer.vinculum_updated_at = helpers.get_ist_now()
        transfer.vinculum_updated_by = updater_email

        db.session.commit()
        return APIResponse.respond(
            {
                "message": "Vinculum Batch ID updated successfully",
                "vinculum_batch_id": transfer.vinculum_batch_id,
            },
            200,
        )
    except Exception as e:
        db.session.rollback()
        return APIResponse.respond({"message": str(e)}, 500)


@project_transfer_bp.route("/direct-update-status", methods=["GET", "POST"])
def direct_update_status():
    from core.libs.helpers import verify_email_action_token

    token = request.values.get("token") or request.args.get("token") or (request.json.get("token") if request.is_json else None)
    if not token:
        return "No token provided.", 400

    try:
        data = verify_email_action_token(token, salt="ticket-email-action")
    except Exception as e:
        return f"Invalid or expired token: {e}", 400

    transfer_id = data.get("ticket_id")
    action = data.get("action")
    email = data.get("email")

    if action != "transfer_unlock":
        return "Invalid action type.", 400

    try:
        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            return "Transfer not found.", 404

        # POST: Process unlock & save optional vinculum_batch_id
        if request.method == "POST":
            batch_id_raw = request.form.get("vinculum_batch_id") or (request.json.get("vinculum_batch_id") if request.is_json else "")
            batch_id = batch_id_raw.strip() if batch_id_raw else None

            if batch_id:
                transfer.vinculum_batch_id = batch_id
                transfer.vinculum_updated_at = helpers.get_ist_now()
                transfer.vinculum_updated_by = email

            unlocked_count = 0
            completed_count = 0

            for tt in transfer.transfer_tickets:
                payload = tt.skus_payload or {}
                is_final = payload.get("_is_final", False)
                ticket = db.session.query(Ticket).get(tt.ticket_id)
                if ticket:
                    if ticket.is_locked:
                        ticket.is_locked = False
                        unlocked_count += 1

                    if is_final and ticket.status != "Completed":
                        ticket.status = "Completed"
                        completed_count += 1

                    batch_info = f" (Vinculum Batch ID: {transfer.vinculum_batch_id})" if transfer.vinculum_batch_id else ""
                    log_msg = f"Ticket unlocked via Transfer #{transfer_id} Email Action{batch_info}."
                    if is_final:
                        log_msg = f"Ticket marked as Completed via Transfer #{transfer_id} Email Action{batch_info}."
                    ticket.add_log(log_msg, email)

            db.session.commit()

            batch_badge = (
                f'<span style="background-color: #d1fae5; color: #065f46; font-weight: bold; padding: 4px 10px; border-radius: 6px; font-family: monospace;">{transfer.vinculum_batch_id}</span>'
                if transfer.vinculum_batch_id
                else '<span style="color: #6b7280; font-style: italic;">Not provided (can be added later via portal)</span>'
            )

            html_response = f"""
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Transfer #{transfer_id} - Action Successful</title>
                <style>
                    body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f3f4f6; color: #1f2937; margin: 0; padding: 30px 15px; display: flex; justify-content: center; align-items: center; min-height: 80vh; }}
                    .card {{ background: white; max-width: 520px; width: 100%; border-radius: 16px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1); padding: 32px; text-align: center; border: 1px solid #e5e7eb; }}
                    .icon-circle {{ width: 64px; height: 64px; background-color: #ecfdf5; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px; color: #10b981; font-size: 32px; }}
                    h2 {{ margin: 0 0 10px; color: #111827; font-size: 24px; }}
                    p {{ color: #4b5563; font-size: 14px; line-height: 1.5; margin: 6px 0; }}
                    .details-box {{ background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; margin: 20px 0; text-align: left; font-size: 13px; }}
                    .detail-row {{ display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #f3f4f6; }}
                    .detail-row:last-child {{ border-bottom: none; }}
                    .detail-label {{ color: #6b7280; font-weight: 500; }}
                    .detail-value {{ color: #111827; font-weight: 600; }}
                    .btn-portal {{ display: inline-block; background-color: #7c3aed; color: white; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px; margin-top: 15px; }}
                </style>
            </head>
            <body>
                <div class="card">
                    <div class="icon-circle">&#10003;</div>
                    <h2>Action Completed!</h2>
                    <p>Transfer <b>#{transfer_id}</b> has been processed successfully by <b>{email}</b>.</p>
                    <div class="details-box">
                        <div class="detail-row">
                            <span class="detail-label">Transfer ID:</span>
                            <span class="detail-value">#{transfer_id}</span>
                        </div>
                        <div class="detail-row">
                            <span class="detail-label">Tickets Processed:</span>
                            <span class="detail-value">{len(transfer.transfer_tickets)}</span>
                        </div>
                        <div class="detail-row">
                            <span class="detail-label">Tickets Unlocked:</span>
                            <span class="detail-value">{unlocked_count}</span>
                        </div>
                        <div class="detail-row">
                            <span class="detail-label">Vinculum Batch ID:</span>
                            <span class="detail-value">{batch_badge}</span>
                        </div>
                    </div>
                    <p style="color: #6b7280; font-size: 13px;">The tickets are now ready for further production updates or have been completed.</p>
                    <a href="https://procure.hairdrama.in/project-house/Tickets" class="btn-portal">Open Tickets Portal</a>
                </div>
            </body>
            </html>
            """
            return html_response

        # GET: Display verification & optional Vinculum Batch ID entry form
        tickets = [db.session.query(Ticket).get(tt.ticket_id) for tt in transfer.transfer_tickets]
        locked_count = sum(1 for t in tickets if t and t.is_locked)
        is_transfer_final = any((tt.skus_payload or {}).get("_is_final", False) for tt in transfer.transfer_tickets)

        # Collect SKU list for display
        items_summary = []
        for tt in transfer.transfer_tickets:
            payload = tt.skus_payload or {}
            for sku_id_str, sku_info in payload.items():
                if sku_id_str == "_is_final":
                    continue
                try:
                    r_qty_int = int(sku_info.get("received_qty", 0))
                except (ValueError, TypeError):
                    r_qty_int = 0
                if r_qty_int > 0:
                    product = db.session.query(Product).get(int(sku_id_str))
                    sku_code = product.sku if product else f"SKU #{sku_id_str}"
                    bin_val = sku_info.get("bin") or (product.bin if product else "-")
                    items_summary.append({"sku": sku_code, "bin": bin_val, "qty": r_qty_int})

        table_rows_html = "".join([
            f'<tr><td style="padding: 8px; border-bottom: 1px solid #e5e7eb; font-weight: 600;">{it["sku"]}</td>'
            f'<td style="padding: 8px; border-bottom: 1px solid #e5e7eb; text-align: center;">{it["bin"]}</td>'
            f'<td style="padding: 8px; border-bottom: 1px solid #e5e7eb; text-align: center; font-weight: bold; color: #7c3aed;">{it["qty"]}</td></tr>'
            for it in items_summary
        ]) if items_summary else '<tr><td colspan="3" style="text-align: center; padding: 12px; color: #9ca3af;">No received SKUs recorded</td></tr>'

        existing_batch = transfer.vinculum_batch_id or ""
        button_label = "Mark as Completed" if is_transfer_final else "Unlock Tickets"
        if locked_count == 0 and existing_batch:
            status_banner = f'<div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 8px; padding: 10px; font-size: 13px; margin-bottom: 15px;">&#10003; Tickets are already unlocked. Current Vinculum Batch: <b>{existing_batch}</b></div>'
            button_label = "Update Vinculum Batch ID"
        elif locked_count == 0:
            status_banner = '<div style="background-color: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; border-radius: 8px; padding: 10px; font-size: 13px; margin-bottom: 15px;">ℹ Tickets are already unlocked. You can enter and save the Vinculum Batch ID below.</div>'
            button_label = "Save Vinculum Batch ID"
        else:
            status_banner = f'<div style="background-color: #fef3c7; border: 1px solid #fde68a; color: #92400e; border-radius: 8px; padding: 10px; font-size: 13px; margin-bottom: 15px;">Action Required: {locked_count} ticket(s) currently locked.</div>'

        html_get = f"""
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Transfer #{transfer_id} - Unlock Tickets</title>
            <style>
                body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f3f4f6; color: #1f2937; margin: 0; padding: 30px 15px; display: flex; justify-content: center; align-items: center; min-height: 80vh; }}
                .card {{ background: white; max-width: 580px; width: 100%; border-radius: 16px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1); padding: 32px; border: 1px solid #e5e7eb; }}
                .header {{ display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e7eb; padding-bottom: 16px; margin-bottom: 20px; }}
                h2 {{ margin: 0; color: #7c3aed; font-size: 20px; font-weight: 700; }}
                .badge {{ background-color: #ede9fe; color: #6d28d9; padding: 4px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; }}
                table {{ width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 20px; }}
                th {{ background-color: #f9fafb; padding: 8px; border-bottom: 2px solid #e5e7eb; color: #6b7280; text-align: left; }}
                .form-group {{ margin-bottom: 20px; text-align: left; }}
                label {{ display: block; font-weight: 600; font-size: 14px; margin-bottom: 6px; color: #374151; }}
                .optional-tag {{ font-size: 12px; font-weight: normal; color: #6b7280; }}
                input[type="text"] {{ width: 100%; box-sizing: border-box; padding: 12px 14px; border: 1.5px solid #d1d5db; border-radius: 8px; font-size: 14px; font-family: monospace; outline: none; transition: border-color 0.2s; }}
                input[type="text"]:focus {{ border-color: #7c3aed; box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.15); }}
                .hint {{ font-size: 12px; color: #6b7280; margin-top: 6px; line-height: 1.4; }}
                .btn-submit {{ width: 100%; background-color: #7c3aed; color: white; border: none; padding: 14px; border-radius: 8px; font-size: 15px; font-weight: 600; cursor: pointer; transition: background-color 0.2s; }}
                .btn-submit:hover {{ background-color: #6d28d9; }}
            </style>
        </head>
        <body>
            <div class="card">
                <div class="header">
                    <h2>Transfer #{transfer_id} Submission</h2>
                    <span class="badge">{transfer.status}</span>
                </div>
                {status_banner}
                <p style="font-size: 13px; color: #4b5563; margin-top: 0;">Production received summary for transfer tickets:</p>
                <table>
                    <thead>
                        <tr>
                            <th>SKU</th>
                            <th style="text-align: center;">BIN</th>
                            <th style="text-align: center;">Received Qty</th>
                        </tr>
                    </thead>
                    <tbody>
                        {table_rows_html}
                    </tbody>
                </table>
                <form method="POST" action="/project/transfer/direct-update-status">
                    <input type="hidden" name="token" value="{token}">
                    <div class="form-group">
                        <label for="vinculum_batch_id">Vinculum Batch ID <span class="optional-tag">(Optional)</span></label>
                        <input type="text" id="vinculum_batch_id" name="vinculum_batch_id" value="{existing_batch}" placeholder="e.g. 093edd4a6f58 (Leave blank if not available yet)">
                        <div class="hint">
                            Paste the Batch ID generated after uploading into Vinculum WMS (Stock Adjustment).<br>
                            <b>Optional:</b> You can leave this blank and unlock now; it can be added later in the portal.
                        </div>
                    </div>
                    <button type="submit" class="btn-submit">{button_label}</button>
                </form>
            </div>
        </body>
        </html>
        """
        return html_get
    except Exception as e:
        db.session.rollback()
        return f"Error: {str(e)}", 500


@project_transfer_bp.route("/<int:transfer_id>", methods=["DELETE"])
@check_jwt
def delete_transfer(user_id, user_role, transfer_id):
    try:
        transfer = db.session.query(Transfer).get(transfer_id)
        if not transfer:
            raise HDCoError(message="Transfer not found", status_code=404)

        if transfer.status != "Draft":
            raise HDCoError(
                message="Only Draft transfers can be deleted.", status_code=400
            )

        # Delete associated transfer_tickets
        for tt in transfer.transfer_tickets:
            db.session.delete(tt)

        db.session.delete(transfer)
        db.session.commit()
        return APIResponse.respond({"message": "Transfer deleted successfully"}, 200)
    except Exception as e:
        db.session.rollback()
        raise HDCoError(message=str(e), status_code=500)

def auto_create_draft_transfer(mfg_link, user_id):
    """
    Automatically creates a Draft transfer for a completed manufacturing ticket link.
    """
    ticket = db.session.query(Ticket).get(mfg_link.ticket_id)
    if not ticket:
        raise HDCoError(message=f"Ticket {mfg_link.ticket_id} not found.", status_code=404)
        
    if ticket.is_locked:
        raise HDCoError(
            message=f"Ticket {mfg_link.ticket_id} is currently locked by a previous transfer. Please unlock it before marking production complete.",
            status_code=400
        )
        
    new_transfer = Transfer(status="Draft", created_by=user_id, updated_by=user_id)
    db.session.add(new_transfer)
    db.session.flush()
    
    tt = TransferTicket(
        transfer_id=new_transfer.id,
        ticket_id=ticket.project_id,
        skus_payload={
            str(mfg_link.sku_id): {
                "sent_qty": mfg_link.completed_qty or mfg_link.qty
            }
        }
    )
    db.session.add(tt)


@project_transfer_bp.route("/<int:transfer_id>/send-pending-mail", methods=["POST"])
@check_jwt
def send_pending_mail(user_id, user_role, transfer_id):
    try:
        data = request.json
        pending_tasks = data.get("pending_tasks", [])

        if not pending_tasks:
            return APIResponse.respond({"message": "No pending tasks provided."}, 400)

        mail = helpers.setup_mail()

        recipients = [
            "utsav@hairdramacompany.com",
            "Preksha@hairdramacompany.com",
            "inv.ahmd@hairdramacompany.com",
            "bhuvi@hairdramacompany.com"
        ]

        user = db.session.query(User).get(user_id)
        sender_email = user.email if user else "Unknown"

        cc_list = [sender_email] if sender_email != "Unknown" else []

        table_rows = ""
        for task in pending_tasks:
            ticket_id = task.get("ticket_id", "")
            sku = task.get("sku_code", "")
            pending = ", ".join(task.get("pending", []))
            table_rows += f"""
            <tr>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">{ticket_id}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">{sku}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center; color: red;">{pending}</td>
            </tr>
            """

        html_body = f"""
        <p>Hello Team,</p>
        <p>From production, the following items are ready to transfer (Transfer ID: <b>{transfer_id}</b>) but have pending manufacturing tasks.</p>
        <p><b>Please complete your remaining tasks as soon as possible</b> so the transfer can be completed.</p>
        <p><b>Sender:</b> {sender_email}</p>
        
        <table style="width:100%; border-collapse: collapse; border: 1px solid #ddd; margin-top: 20px;">
            <thead>
                <tr style="background-color: #f2f2f2;">
                    <th style="padding:8px; border:1px solid #ddd; text-align:center;">Ticket ID</th>
                    <th style="padding:8px; border:1px solid #ddd; text-align:center;">SKU</th>
                    <th style="padding:8px; border:1px solid #ddd; text-align:center;">Pending Tasks</th>
                </tr>
            </thead>
            <tbody>{table_rows}</tbody>
        </table>
        <br/>
        <p>Regards,<br><b>Tech Team – HDC</b></p>
        """

        msg = Message(
            subject=f"URGENT: Pending Manufacturing Tasks for Transfer #{transfer_id}",
            recipients=list(set(recipients)),
            cc=list(set(cc_list)),
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return APIResponse.respond({"message": "Reminder email sent successfully"}, 200)
    except Exception as e:
        print(f"❌ Mail failed: {e}")
        return APIResponse.respond({"message": str(e)}, 500)

