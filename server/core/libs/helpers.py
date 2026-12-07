import random
import string
from datetime import datetime, timezone


from flask_mail import Mail, Message

from flask import current_app, send_file
import os

import pytz


import io


import threading

import pandas as pd
import requests
from io import BytesIO
import re
from pypdf import PdfReader
import pdfplumber
from pdf2image import convert_from_path
from typing import Dict, List, Optional

import pytesseract
import PIL.Image
import gc
from flask import render_template_string
from thefuzz import process, fuzz


DEFAULT_PROD_API_BASE_URL = "https://ca-procure-api-prod-v2.calmglacier-0065ac67.centralindia.azurecontainerapps.io"


def get_api_base_url(request_host_url: Optional[str] = None) -> str:
    """Return the public backend API base URL without a trailing slash."""
    configured = (
        os.getenv("API_BASE_URL")
        or os.getenv("BACKEND_URL")
        or ""
    ).strip().rstrip("/")
    if configured:
        return configured

    if request_host_url:
        base_url = request_host_url.strip().rstrip("/")
        if (
            base_url
            and "localhost" not in base_url
            and "127.0.0.1" not in base_url
            and "ngrok" not in base_url
        ):
            if base_url.startswith("http://"):
                base_url = "https://" + base_url[len("http://"):]
            return base_url

    return DEFAULT_PROD_API_BASE_URL


# def setup_mail(app): # Add app parameter
#     # Use app.config instead of current_app.config
#     if not app.config.get("MAIL_SERVER"):
#         app.config.update(
#             MAIL_SERVER="smtp.gmail.com",
#             MAIL_PORT=int(os.getenv("MAILPORT", 465)),
#             MAIL_USE_TLS=False,
#             MAIL_USE_SSL=True,
#             MAIL_USERNAME=os.getenv("MAILUSERNAME"),
#             MAIL_PASSWORD=os.getenv("MAILPASSWORD"),
#             MAIL_DEFAULT_SENDER=os.getenv("MAILDEFAULTSENDER")
#         )

#     # Initialize Mail with the specific app instance
#     mail = Mail(app)
#     return mail


def setup_mail():
    current_app.config["MAIL_SERVER"] = "smtp.gmail.com"
    current_app.config["MAIL_PORT"] = os.getenv("MAILPORT")
    current_app.config["MAIL_USE_TLS"] = False
    current_app.config["MAIL_USE_SSL"] = True
    current_app.config["MAIL_USERNAME"] = os.getenv("MAILUSERNAME")
    current_app.config["MAIL_PASSWORD"] = os.getenv("MAILPASSWORD")
    current_app.config["MAIL_DEFAULT_SENDER"] = os.getenv("MAILDEFAULTSENDER")

    current_app.config["MAIL_DEBUG"] = False
    mail = Mail(current_app)
    return mail


def async_task(func):
    """Decorator to run function in background thread with app context"""

    def wrapper(*args, **kwargs):
        # Capture the actual app object from the proxy
        app = current_app._get_current_object()
        thread = threading.Thread(
            target=func,
            args=(app, *args),  # Pass app as the first argument
            kwargs=kwargs,
            daemon=True,
        )
        thread.start()

    return wrapper


def get_ist_now():
    """Returns the current IST time as a datetime object."""
    india_timezone = pytz.timezone("Asia/Kolkata")
    ist_now = datetime.now(pytz.utc).astimezone(india_timezone)
    return ist_now.strftime("%Y-%m-%d %H:%M:%S")


def get_today_date():
    """Returns the current IST date as a datetime object."""
    india_timezone = pytz.timezone("Asia/Kolkata")
    ist_now = datetime.now(pytz.utc).astimezone(india_timezone)
    return ist_now.strftime("%Y-%m-%d")


def get_ist_now_datetime():
    """Returns the current IST time as a NAIVE datetime object.
    Use this for columns defined as db.DateTime() WITHOUT timezone=True
    (e.g. PR, MR stage timestamps). Naive IST is stored as-is by PostgreSQL.
    """
    india_timezone = pytz.timezone("Asia/Kolkata")
    ist_now = datetime.now(pytz.utc).astimezone(india_timezone)
    return ist_now.replace(tzinfo=None)


def get_ist_now_aware():
    """Returns the current IST time as a TIMEZONE-AWARE datetime object.
    Use this for columns defined as db.DateTime(timezone=True)
    (e.g. PurchaseListAccessToken.expires_at, Issue.created_at)
    and for comparing with tz-aware values from such columns.
    """
    india_timezone = pytz.timezone("Asia/Kolkata")
    return datetime.now(pytz.utc).astimezone(india_timezone)


def get_utc_now():
    """Returns the current UTC time as a datetime object."""
    return datetime.now(timezone.utc)


def get_view_date(datestring):
    """Returns the date in dd-mm-yyyy format. Handles both string and datetime objects."""
    if not datestring:
        return ""
    if isinstance(datestring, str):
        dateobj = datetime.strptime(datestring, "%Y-%m-%d")
    else:
        dateobj = datestring
    formatted_date = dateobj.strftime("%d-%m-%Y")
    return formatted_date


def get_view_timestamp(dt_obj):
    """Returns a formatted timestamp like '28th Jan, 2026 06:20 PM'."""
    if not dt_obj:
        return ""

    if isinstance(dt_obj, str):
        try:
            # Try to parse standard ISO format or the one returned by get_ist_now
            dt_obj = datetime.strptime(dt_obj, "%Y-%m-%d %H:%M:%S")
        except ValueError:
            try:
                dt_obj = datetime.fromisoformat(dt_obj)
            except ValueError:
                return dt_obj

    # Day suffix (st, nd, rd, th)
    day = dt_obj.day
    if 10 <= day <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")

    # Format: 28th Jan, 2026 06:20 PM
    return dt_obj.strftime(f"{day}{suffix} %b, %Y %I:%M %p")


def get_view_date_ordinal(dt_obj):
    """Returns a formatted date like '28th Jan, 2026'."""
    if not dt_obj:
        return ""

    if isinstance(dt_obj, str):
        try:
            # Try parsing common formats
            if " " in dt_obj:
                dt_obj = datetime.strptime(dt_obj.split()[0], "%Y-%m-%d")
            else:
                dt_obj = datetime.strptime(dt_obj, "%Y-%m-%d")
        except ValueError:
            return dt_obj

    # Day suffix (st, nd, rd, th)
    day = dt_obj.day
    if 10 <= day <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")

    return dt_obj.strftime(f"{day}{suffix} %b, %Y")


def format_number(number):
    """Format number to remove trailing decimals."""
    if number.is_integer():
        return f"{int(number)}"
    else:
        return f"{number:.10f}".rstrip("0").rstrip(".")


def generate_otp(length=6):
    return "".join(random.choices(string.digits, k=length))


# send email system


def send_email(subject, recipients, body=None, html=None, sender=None):
    try:
        mail = setup_mail()  # ✅ get configured Mail instance

        permanent = os.getenv("MAILPERMANENTRECIPIENT")
        if permanent:
            if isinstance(recipients, list):
                recipients.append(permanent)
            else:
                recipients = [recipients, permanent]

        msg = Message(subject=subject, recipients=recipients, sender=sender or None)

        if body:
            msg.body = body
        if html:
            msg.html = html

        print("[EMAIL] Preparing to send email...")
        with mail.connect() as conn:

            conn.send(msg)

        print("[EMAIL] Email sent successfully")
        return True
    except Exception as e:
        print(f"Email sending failed: {e}")
        return False


def send_access_request_email(subject, recipients, body=None, html=None, sender=None):
    """Send access-request notification email only to the specified recipients (no MAILPERMANENTRECIPIENT)."""
    try:
        mail = setup_mail()
        recipient_list = recipients if isinstance(recipients, list) else [recipients]
        msg = Message(subject=subject, recipients=recipient_list, sender=sender or None)

        if body:
            msg.body = body
        if html:
            msg.html = html

        with mail.connect() as conn:
            conn.send(msg)

        return True
    except Exception as e:
        print(f"Access request email sending failed: {e}")
        return False


def send_warehouse_email(subject, recipients, html=None, body=None, attachments=None, timeout=15):
    """
    Direct email sender for Warehouse module.
    Bypasses permanent recipients and sends ONLY to the provided list.
    """
    try:
        mail = setup_mail()  # Reuse your existing config logic

        # Create message without looking at os.getenv("MAILPERMANENTRECIPIENT")
        msg = Message(
            subject=subject,
            recipients=recipients if isinstance(recipients, list) else [recipients],
            sender=current_app.config.get("MAIL_DEFAULT_SENDER"),
        )

        if html:
            msg.html = html
        if body:
            msg.body = body

        if attachments:
            for att in attachments:
                msg.attach(att["filename"], att["content_type"], att["data"])

        print(f"[EMAIL] Sending warehouse-only email to: {recipients}")
        _send_message_with_timeout(mail, msg, timeout=timeout)

        print("[EMAIL] Warehouse email sent successfully")
        return True
    except Exception as e:
        print(f"[EMAIL] Warehouse email failed: {e}")
        return False


def _send_message_with_timeout(mail, msg, timeout=15):
    """Send a Flask-Mail Message with an explicit SMTP socket timeout."""
    if current_app.config.get("MAIL_SUPPRESS_SEND") or current_app.testing:
        with mail.connect() as conn:
            conn.send(msg)
        return

    import smtplib
    import time
    from flask_mail import BadHeaderError, sanitize_address, sanitize_addresses

    if not msg.send_to:
        raise AssertionError("No recipients have been added")
    if not msg.sender:
        raise AssertionError("The message does not specify a sender")
    if msg.has_bad_headers():
        raise BadHeaderError

    if msg.date is None:
        msg.date = time.time()

    smtp_timeout = float(
        timeout if timeout is not None else (current_app.config.get("MAIL_TIMEOUT") or 15)
    )
    server = current_app.config.get("MAIL_SERVER") or "smtp.gmail.com"
    port = int(current_app.config.get("MAIL_PORT") or 465)
    use_ssl = bool(current_app.config.get("MAIL_USE_SSL"))
    use_tls = bool(current_app.config.get("MAIL_USE_TLS"))
    username = current_app.config.get("MAIL_USERNAME")
    password = current_app.config.get("MAIL_PASSWORD")

    if use_ssl:
        host = smtplib.SMTP_SSL(server, port, timeout=smtp_timeout)
    else:
        host = smtplib.SMTP(server, port, timeout=smtp_timeout)

    try:
        if use_tls:
            host.starttls()
        if username and password:
            host.login(username, password)
        host.sendmail(
            sanitize_address(msg.sender),
            list(sanitize_addresses(msg.send_to)),
            msg.as_bytes(),
            msg.mail_options,
            msg.rcpt_options,
        )
    finally:
        try:
            host.quit()
        except Exception:
            host.close()


def send_email_ticket(subject, recipients, body=None, html=None, sender=None):
    try:
        mail = setup_mail()  # ✅ get configured Mail instance

        msg = Message(subject=subject, recipients=recipients, sender=sender or None)

        if body:
            msg.body = body
        if html:
            msg.html = html

        print("[EMAIL] Preparing to send email...")
        with mail.connect() as conn:

            conn.send(msg)

        print("[EMAIL] Email sent successfully")
        return True
    except Exception as e:
        print(f"Email sending failed: {e}")
        return False


def send_access_request_email(subject, recipients, body=None, html=None, sender=None):
    """Send access-request notification email only to the specified recipients (no MAILPERMANENTRECIPIENT)."""
    try:
        mail = setup_mail()
        recipient_list = recipients if isinstance(recipients, list) else [recipients]
        msg = Message(subject=subject, recipients=recipient_list, sender=sender or None)

        if body:
            msg.body = body
        if html:
            msg.html = html

        with mail.connect() as conn:
            conn.send(msg)

        return True
    except Exception as e:
        print(f"Access request email sending failed: {e}")
        return False


def send_email_on_invoice_creation(subject, recipients, invoice_data):
    """
    Sends an email notification when a new PO Invoice is created.
    """
    try:
        mail = setup_mail()
        permanent = os.getenv("MAILPERMANENTRECIPIENT")

        msg = Message(
            subject=subject,
            recipients=recipients,
            sender=os.getenv("MAILSENDER") or None,
        )
        msg.body = (
            f"A new PO Invoice has been uploaded.\n\n"
            f"File Name: {invoice_data.get('file_name')}\n"
            f"Invoice ID: {invoice_data.get('invoice_id')}\n"
            f"PO Number: {invoice_data.get('po_number')}\n"
            f"Uploaded by: {invoice_data.get('invoice_uploaded_by_email')}"
            f"Thanks for your support. Tech Team - HDC.\n\n"
        )
        with mail.connect() as conn:
            conn.send(msg)
        print("✅ Invoice creation email sent successfully.")
        return True
    except Exception as e:
        print(f"Email sending failed on invoice creation: {e}")
        return False


def send_email_on_Grn_creation(subject, recipients, invoice_data):
    """
    Sends an email notification when a new PO Invoice is created.
    """
    try:
        mail = setup_mail()

        msg = Message(
            subject=subject,
            recipients=recipients,
            sender=os.getenv("MAILSENDER") or None,
        )
        msg.body = (
            f"A new PO Invoice GRN has been uploaded.\n\n"
            f"File Name: {invoice_data.get('file_name')}\n"
            f"Invoice ID: {invoice_data.get('invoice_id')}\n"
            f"PO Number: {invoice_data.get('po_number')}\n"
            f"GRN Number: {invoice_data.get('grn_number')}\n"
            f"Thanks for your support. Tech Team - HDC.\n\n"
        )
        with mail.connect() as conn:
            conn.send(msg)
        print("✅ Grn-creation email sent successfully.")
        return True
    except Exception as e:
        print(f"Email sending failed on GRN creation: {e}")
        return False

    # in ticket section use for reminder main to owner_id to email


def build_reminder_html(tickets_list):
    """Generates the HTML table body for the reminder email."""
    html = f"""
    <p>Dear Ticket Owner,</p>
    <p>The following **{len(tickets_list)}** tickets assigned to you are marked as **OVERDUE** or **New/In-Progress** with an approaching deadline. Please take immediate action to update their status or complete the required tasks.</p>
    <table border="1" cellpadding="5" cellspacing="0" style="width: 100%; border-collapse: collapse;">
        <thead>
            <tr style="background-color: #f2f2f2;">
                <th style="padding: 8px;">Ticket ID</th>
                <th style="padding: 8px;">Project Name</th>
                <th style="padding: 8px;">Current Status</th>
                <th style="padding: 8px; color: red;">Deadline Date</th>

            </tr>
        </thead>
        <tbody>
    """
    for ticket in tickets_list:
        # Highlight overdue rows
        row_style = (
            "background-color: #ffe6e6;" if ticket.get("urgency") == "OVERDUE" else ""
        )
        html += f"""
            <tr style="{row_style}">
                <td style="padding: 8px; text-align: center;">{ticket.get('project_id')}</td>
                <td style="padding: 8px;">{ticket.get('project_name')}</td>
                <td style="padding: 8px; text-align: center;">{ticket.get('status')}</td>
                <td style="padding: 8px; text-align: center;">{ticket.get('deadline_date')}</td>

            </tr>
        """
    html += """
        </tbody>
    </table>
    <br>
    <p>Thanks for your prompt attention. Tech Team - HDC.</p>
    """
    return html


# def send_inventory_update_email(
#     main_recipient,
#     cc_recipients,
#     ticket_id,
#     sku_list,
# ):
#     """
#     Sends an email with a primary recipient and CCs.
#     """
#     try:
#         mail = setup_mail()

#         # # -------- Bulk Godown Block (ONLY for Bulk tickets) --------
#         # bulk_godown_html = (
#         #     f"""
#         #     <p style="margin: 10px 0;">
#         #         <strong>Bulk Godown:</strong>
#         #         <span style="color:#0d6efd; font-weight:bold;">
#         #             {bulk_godown}
#         #         </span>
#         #     </p>
#         #     """
#         #     if bulk_godown
#         #     else ""
#         # )

#         # -------- SKU Table Rows --------
#         table_rows = "".join(
#             [
#                 f"""
#                 <tr>
#                     <td style="padding:8px; border:1px solid #ddd;">
#                         {item['sku']}
#                     </td>
#                     <td style="padding:8px; border:1px solid #ddd; text-align:center;">
#                         {item['qty']}
#                     </td>
#                     <td style="padding:8px; border:1px solid #ddd; text-align:center;">
#                         {item['bin']}
#                     </td>
#                 </tr>
#                 """
#                 for item in sku_list
#             ]
#         )

#         subject = f"Action Required: Ticket #{ticket_id} Production Submission"
#         ticket_url = "https://procure.hairdrama.in/project-house/Tickets"

#         # -------- HTML BODY --------
#         html_body = f"""
#         <p>Hi Bhaskar,</p>

#         <p>
#             A completion update has been submitted for
#             <strong>Production Ticket #{ticket_id}</strong>.
#         </p>


#         <div style="background-color:#f8f9fa; padding:15px; border-left:4px solid #007bff;">
#             <strong>Next Steps:</strong>
#             <ol>
#                 <li>
#                     Update the SKU quantities and BIN locations in
#                     <strong>Vinculum</strong>.
#                 </li>
#                 <li>
#                     Change the ticket status to
#                     <span style="color:#28a745; font-weight:bold;">Completed</span>
#                     on the portal.
#                 </li>
#             </ol>
#             <p>
#                 <a href="{ticket_url}"
#                    style="display:inline-block; padding:10px 18px;
#                           background-color:#007bff; color:white;
#                           text-decoration:none; border-radius:4px;">
#                     Open Tickets Portal
#                 </a>
#             </p>
#         </div>

#         <br>

#         <table style="width:100%; border-collapse:collapse; font-family:sans-serif;">
#             <tr style="background-color:#f2f2f2;">
#                 <th style="padding:8px; border:1px solid #ddd;">SKU / Item Code</th>
#                 <th style="padding:8px; border:1px solid #ddd;">Completion Qty</th>
#                 <th style="padding:8px; border:1px solid #ddd;">Bin Location</th>
#             </tr>
#             {table_rows}
#         </table>

#         <p style="margin-top:20px;">
#             Thanks,<br>
#             <strong>Tech Team – HDC</strong>
#         </p>
#         """

#         msg = Message(
#             subject=subject,
#             recipients=[main_recipient],
#             cc=cc_recipients,
#             html=html_body,
#             sender=os.getenv("MAILDEFAULTSENDER"),
#         )

#         with mail.connect() as conn:
#             conn.send(msg)

#         return True

#     except Exception as e:
#         print(f"❌ Email FAILED: {e}")
#         return False


from itsdangerous import URLSafeTimedSerializer


def generate_email_action_token(ticket_id, action, email):
    secret = (
        current_app.secret_key
        or os.getenv("FLASK_SECRET_KEY")
        or "HFnUN7O3kJHwDAjPuUYoZ-P3L_8yKAsgYiwz_eNT6ZQ"
    )
    serializer = URLSafeTimedSerializer(secret)
    return serializer.dumps(
        {
            "ticket_id": ticket_id,
            "action": action,  # "unlock" | "complete"
            "email": email,
        },
        salt="ticket-email-action",
    )


def verify_email_action_token(token, salt="ticket-email-action", max_age=86400):
    secret = (
        current_app.secret_key
        or os.getenv("FLASK_SECRET_KEY")
        or "HFnUN7O3kJHwDAjPuUYoZ-P3L_8yKAsgYiwz_eNT6ZQ"
    )
    serializer = URLSafeTimedSerializer(secret)
    try:
        return serializer.loads(token, salt=salt, max_age=max_age)
    except Exception as e:
        fallback_key = "HFnUN7O3kJHwDAjPuUYoZ-P3L_8yKAsgYiwz_eNT6ZQ"
        if secret != fallback_key:
            try:
                serializer_fallback = URLSafeTimedSerializer(fallback_key)
                return serializer_fallback.loads(token, salt=salt, max_age=max_age)
            except Exception:
                pass
        raise e


def send_inventory_update_email(
    main_recipient,
    cc_recipients,
    ticket_id,
    sku_list,
    action,
):
    """
    Sends an email with a primary recipient and CCs.
    Includes a one-click email action to mark ticket as Completed.
    """
    try:
        mail = setup_mail()
        if not main_recipient:
            print("❌ Email skipped: main_recipient is None")
            return False

        # ---- Defensive guards (MANDATORY) ----
        if not cc_recipients:
            cc_recipients = []

        if not sku_list:
            sku_list = []
        if action == "unlock":
            button_text = "Unlock Ticket"
            button_color = "#f59e0b"
            email_subject = f"Action Required: Unlock Ticket #{ticket_id}"
            action_label = "unlock this ticket for further production updates"
        else:
            button_text = "Mark Ticket as Completed"
            button_color = "#28a745"
            email_subject = f"Action Required: Complete Ticket #{ticket_id}"
            action_label = "mark this ticket as completed"

        # ---- Generate secure email action token ----
        token = generate_email_action_token(
            ticket_id=ticket_id,
            action=action,
            email=main_recipient,
        )

        action_url = f"https://ca-procure-api-prod-v2.calmglacier-0065ac67.centralindia.azurecontainerapps.io/project/ticket/direct-update-status?token={token}"

        ticket_url = "https://procure.hairdrama.in/project-house/Tickets"

        # ---- SKU Table Rows ----
        table_rows = "".join(
            [
                f"""
                <tr>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">
                        Inventory Increase
                    </td>
                    <td style="padding:8px; border:1px solid #ddd;">
                        {item.get('sku', '-')}
                    </td>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">
                        {item.get('bin', '-')}
                    </td>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">

                    </td>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">
                        {item.get('qty', '-')}
                    </td>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">
                        Misc
                    </td>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">
                        Increase Inventory
                    </td>
                </tr>
                """
                for item in sku_list
            ]
        )

        subject = f"Action Required: Ticket #{ticket_id} Production Submission"

        # ---- HTML BODY ----
        html_body = f"""
        <p>Hi Drashty,</p>

        <p>
Production has submitted the following quantities for
<strong>Ticket #{ticket_id}</strong>.
</p>

<p>
Please update the received quantities and BIN locations in
<strong>Vinculum</strong>.
</p>

<p>
Once verified, you may <strong>{action_label}</strong>
using the button below.
</p>

            <p>
                <a href="{action_url}"
   style="display:inline-block;padding:12px 24px;
          background-color:{button_color};
          color:#ffffff;text-decoration:none;
          border-radius:5px;font-weight:bold;">
   {button_text}
</a>
            </p>

            <p style="font-size:12px; color:#666;">
                Or manage manually via the portal:
            </p>

            <p>
                <a href="{ticket_url}"
                   style="display:inline-block; padding:10px 18px;
                          background-color:#007bff; color:white;
                          text-decoration:none; border-radius:4px;">
                    Open Tickets Portal
                </a>
            </p>
        </div>

        <br>

        <table style="width:100%; border-collapse:collapse; font-family:sans-serif;">
            <tr style="background-color:#f2f2f2;">
                <th style="padding:8px; border:1px solid #ddd;">Stock adj Mode</th>
                <th style="padding:8px; border:1px solid #ddd;">SKU</th>
                <th style="padding:8px; border:1px solid #ddd;">Adjusted Bin</th>
                <th style="padding:8px; border:1px solid #ddd;">ID</th>
                <th style="padding:8px; border:1px solid #ddd;">Qty</th>
                <th style="padding:8px; border:1px solid #ddd;">Reason</th>
                <th style="padding:8px; border:1px solid #ddd;">Remarks</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Thanks,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=[main_recipient],
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Email FAILED: {e}")
        return False


def send_sent_sku_info_email(
    main_recipients,
    cc_recipients,
    ticket_id,
    sku_list,
):
    try:
        mail = setup_mail()

        if not main_recipients or not sku_list:
            return False

        subject = f"Ticket #{ticket_id} – Sent Quantities Update"

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{item['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">
                    {item['qty']}
                </td>
            </tr>
            """
            for item in sku_list
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            The following SKUs have been <strong>sent</strong> for
            <strong>Ticket #{ticket_id}</strong>.
        </p>

        <table style="width:100%;border-collapse:collapse;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Sent Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Sent SKU mail failed: {e}")
        return False


def send_packaging_stock_journal_email(
    main_recipients,
    cc_recipients,
    ticket_id,
    sku_list,
):
    try:
        mail = setup_mail()

        if not main_recipients or not sku_list:
            return False

        subject = "Packaging SKU – Tally Update – Stock Journal Entry Required"

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{item['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">
                    {item['received_qty']}
                </td>
            </tr>
            """
            for item in sku_list
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            The following <strong>Packaging SKUs</strong> have been received for
            <strong>Ticket #{ticket_id}</strong>.
        </p>

        <p>
            Please create the <strong>Stock Journal Entry in Tally</strong> and
            share the corresponding <strong>Voucher Number</strong> so the ticket
            can be closed.
        </p>

        <table style="width:100%;border-collapse:collapse;margin-top:10px;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Received Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Packaging stock journal mail failed: {e}")
        return False


# ---------------------------------------------------------------------------
# Assembling (WH-Packaging) ticket flow — component deduction sheet emails.
# Recipients are placeholders; update to real distribution lists.
# ---------------------------------------------------------------------------

# Production distribution lists for Assembling flow:
ASSEMBLING_VINCULUM_TO = ["nagji@hairdramacompany.com"]
ASSEMBLING_VINCULUM_CC = ["tulsiram.prajapat@hairdramacompany.com"]
ASSEMBLING_PACKAGING_TO = ["bhaskar@hairdramacompany.com"]
ASSEMBLING_PACKAGING_CC = ["tulsiram.prajapat@hairdramacompany.com"]
ASSEMBLING_PRODUCTION_TO = ["inv.ahmd@hairdramacompany.com"]
ASSEMBLING_PRODUCTION_CC = ["preksha@hairdramacompany.com"]
ASSEMBLING_TRANSFER_TO = ["nagji@hairdramacompany.com"]
ASSEMBLING_TRANSFER_CC = [
    "tulsiram.prajapat@hairdramacompany.com",
    "bhaskar@hairdramacompany.com",
    "inv.ahmd@hairdramacompany.com",
    "preksha@hairdramacompany.com",
]


def send_assembling_vinculum_email(
    main_recipients,
    cc_recipients,
    ticket_id,
    project_name,
    bundle_summary,
    attachment_bytes,
    attachment_filename,
):
    """Sends the Vinculum stock-reduction request with the exploded component sheet attached."""
    try:
        mail = setup_mail()

        if not main_recipients or not bundle_summary:
            return False

        subject = (
            f"Assembling Ticket #{ticket_id} — Vinculum Inventory Reduction Required"
        )

        bundle_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{b['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">{b['qty']}</td>
            </tr>
            """
            for b in bundle_summary
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            Please reduce the qty for the following bundles for
            <strong>Ticket #{ticket_id}</strong> ({project_name or "N/A"}) with the
            requested quantity below. The exploded component-level stock
            adjustment sheet is attached — please process it in Vinculum.
        </p>

        <table style="width:100%;border-collapse:collapse;margin-top:10px;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">Bundle SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Requested Qty</th>
            </tr>
            {bundle_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )
        msg.attach(
            filename=attachment_filename,
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            data=attachment_bytes,
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling Vinculum mail failed: {e}")
        return False


def send_assembling_packaging_email(
    main_recipients, cc_recipients, ticket_id, packaging_list
):
    """Notifies the packaging team to record Tally consumption for assembling packaging materials."""
    try:
        mail = setup_mail()

        if not main_recipients or not packaging_list:
            return False

        subject = f"Assembling Ticket #{ticket_id} — Packaging Material Consumption"

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{item['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">{item['qty']}</td>
            </tr>
            """
            for item in packaging_list
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            Please add the consumption entry in <strong>Tally</strong> for the
            below packaging materials used against <strong>Ticket #{ticket_id}</strong>,
            and add the corresponding <strong>Voucher Number in Procure</strong>.
        </p>

        <p style="color:#b00020;"><strong>Note: Please do NOT close this ticket.</strong>
        The voucher number here is only for our confirmation records.</p>

        <table style="width:100%;border-collapse:collapse;margin-top:10px;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">Packaging SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling Packaging mail failed: {e}")
        return False


def send_assembling_production_issue_email(
    main_recipients, cc_recipients, ticket_id, production_list
):
    """Notifies the production team to issue raw material / semi-finished items to the assembly unit."""
    try:
        mail = setup_mail()

        if not main_recipients or not production_list:
            return False

        subject = f"Assembling Ticket #{ticket_id} — Material Issue Required"

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{item['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">{item['qty']}</td>
            </tr>
            """
            for item in production_list
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            Please issue the following raw material / semi-finished items to the
            Assembly unit for <strong>Ticket #{ticket_id}</strong>.
        </p>

        <table style="width:100%;border-collapse:collapse;margin-top:10px;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling Production issue mail failed: {e}")
        return False


def send_assembling_material_transfer_email(
    main_recipients, cc_recipients, ticket_id, transfer_items
):
    """
    Notifies Nagji bhai to make the transfer entry in Tally from Production/Packaging Godown
    to Production Assembling for the required components, and enter the Transfer Voucher Number in Procure.
    transfer_items is a list of {"sku": str, "qty": int, "type": "Production Material" | "Packaging Material"}
    """
    try:
        mail = setup_mail()

        if not main_recipients or not transfer_items:
            return False

        subject = f"Assembling Ticket #{ticket_id} — Material Transfer to Production Assembling Required"

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:10px 12px;border:1px solid #cbd5e1;font-weight:600;font-family:monospace;">{item['sku']}</td>
                <td style="padding:10px 12px;border:1px solid #cbd5e1;text-align:center;">
                    <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;{'background-color:#e0e7ff;color:#3730a3;' if 'Packaging' in item.get('type', '') else 'background-color:#fef3c7;color:#92400e;'}">
                        {item.get('type', 'Material')}
                    </span>
                </td>
                <td style="padding:10px 12px;border:1px solid #cbd5e1;text-align:center;font-weight:bold;font-size:13px;color:#0f172a;">{item['qty']}</td>
            </tr>
            """
            for item in transfer_items
        )

        html_body = f"""
        <p>Hello Nagji bhai,</p>

        <p>
            Please make the transfer entry in <strong>Tally</strong> from <strong>Production / Packaging Godown</strong>
            to <strong>Production Assembling</strong> for the materials listed below for <strong>Ticket #{ticket_id}</strong>,
            and enter the corresponding <strong>Transfer Voucher Number in Procure</strong>.
        </p>

        <table style="width:100%;border-collapse:collapse;margin-top:12px;border:1px solid #cbd5e1;">
            <tr style="background:#f1f5f9;">
                <th style="padding:10px 12px;border:1px solid #cbd5e1;text-align:left;font-size:12px;color:#475569;">Component SKU</th>
                <th style="padding:10px 12px;border:1px solid #cbd5e1;text-align:center;font-size:12px;color:#475569;">Material Type</th>
                <th style="padding:10px 12px;border:1px solid #cbd5e1;text-align:center;font-size:12px;color:#475569;">Required Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:16px;color:#475569;font-size:13px;">
            After entering the transfer voucher in Tally, please record the voucher number under <strong>Ticket #{ticket_id}</strong> in Procure.
        </p>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAIL_DEFAULT_SENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling material transfer mail to Nagji bhai failed: {e}")
        return False


def send_assembling_bundle_inventory_increase_email(
    main_recipients,
    cc_recipients,
    ticket_id,
    project_name,
    bundle_summary,
    attachment_bytes,
    attachment_filename,
):
    """Sends the Vinculum stock-increase request for received/assembled bundle
    quantities, with the exploded bundle-level stock adjustment sheet attached."""
    try:
        mail = setup_mail()

        if not main_recipients or not bundle_summary:
            return False

        subject = (
            f"Assembling Ticket #{ticket_id} — Vinculum Inventory Increase Required"
        )

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{b['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">{b['qty']}</td>
            </tr>
            """
            for b in bundle_summary
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            Please do an inventory <strong>increase</strong> for the following
            bundles for <strong>Ticket #{ticket_id}</strong> ({project_name or "N/A"})
            with the received quantity below. The stock adjustment sheet is attached.
        </p>

        <table style="width:100%;border-collapse:collapse;margin-top:10px;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">Bundle SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Received Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )
        msg.attach(
            filename=attachment_filename,
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            data=attachment_bytes,
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling bundle inventory-increase mail failed: {e}")
        return False


def send_assembling_bundle_production_entry_email(
    main_recipients, cc_recipients, ticket_id, bundle_summary, is_final
):
    """Notifies Tally to make the production entry for received bundle quantities,
    then either unlock the ticket (more rounds coming) or close it (final round)."""
    try:
        mail = setup_mail()

        if not main_recipients or not bundle_summary:
            return False

        subject = f"Assembling Ticket #{ticket_id} — Production Entry Required"

        table_rows = "".join(
            f"""
            <tr>
                <td style="padding:8px;border:1px solid #ddd;">{b['sku']}</td>
                <td style="padding:8px;border:1px solid #ddd;text-align:center;">{b['qty']}</td>
            </tr>
            """
            for b in bundle_summary
        )

        action_text = (
            "then <strong>Close the ticket</strong> — this is the final round."
            if is_final
            else "then <strong>Unlock the ticket</strong> so the next received qty round can be added."
        )

        html_body = f"""
        <p>Hello,</p>

        <p>
            Please make the production entry in <strong>Tally</strong> for the
            below bundle SKUs received against <strong>Ticket #{ticket_id}</strong>,
            and {action_text}
        </p>

        <table style="width:100%;border-collapse:collapse;margin-top:10px;">
            <tr style="background:#f2f2f2;">
                <th style="padding:8px;border:1px solid #ddd;">Bundle SKU</th>
                <th style="padding:8px;border:1px solid #ddd;">Received Qty</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=main_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling bundle production-entry mail failed: {e}")
        return False


def send_assembling_unlock_notification_email(
    to_recipients, cc_recipients, ticket_id, is_final
):
    """Notifies the owner (To) and requester + actor (CC) that an Assembling
    ticket's bundle-qty round was unlocked, or that the ticket was closed."""
    try:
        mail = setup_mail()

        if not to_recipients:
            return False

        if is_final:
            subject = f"Assembling Ticket #{ticket_id} — Closed"
            action_text = "has been <strong>closed</strong> after the final production entry confirmation."
        else:
            subject = f"Assembling Ticket #{ticket_id} — Unlocked"
            action_text = "has been <strong>unlocked</strong> and is ready for the next received qty round."

        html_body = f"""
        <p>Hello,</p>

        <p>
            Ticket <strong>#{ticket_id}</strong> {action_text}
        </p>

        <p style="margin-top:20px;">
            Regards,<br>
            <strong>Tech Team – HDC</strong>
        </p>
        """

        msg = Message(
            subject=subject,
            recipients=to_recipients,
            cc=cc_recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        return True

    except Exception as e:
        print(f"❌ Assembling unlock notification mail failed: {e}")
        return False


def send_status_update_email(
    recipients, ticket_id, old_status, new_status, project_name, remarks=None
):
    """Sends an email notification when a ticket status changes."""
    try:
        mail = setup_mail()
        subject = f"🔔 Status Updated: Ticket #{ticket_id} [{new_status}]"

        remarks_html = f"<p><strong>Remarks:</strong> {remarks}</p>" if remarks else ""

        html_body = f"""
        <p>Hello,</p>
        <p>The status of ticket <strong>#{ticket_id} ({project_name})</strong> has been updated.</p>
        <div style="padding: 10px; border: 1px solid #eee; background-color: #f9f9f9;">
            <p><strong>Previous Status:</strong> {old_status}</p>
            <p><strong>New Status:</strong> <span style="color: #007bff; font-weight: bold;">{new_status}</span></p>
            {remarks_html}
        </div>
        <p>You can view the details here: <a href="https://procure.hairdrama.in/project-house/Tickets">Tickets Portal</a></p>
        <p>Thanks,<br>Tech Team - HDC</p>
        """

        msg = Message(
            subject=subject,
            recipients=recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)
        return True
    except Exception as e:
        print(f"❌ Status email failed: {e}")
        return False


def send_ticket_reminder_email(owner_email, tickets_list):
    """
    Constructs and sends an urgent ticket reminder email in a background thread.

    :param owner_email: The email address of the ticket owner (string).
    :param tickets_list: List of urgent ticket dictionaries.
    """
    try:
        subject = f"🚨 Urgent Action Required: {len(tickets_list)} Tickets Are OVERDUE or Approaching Deadline"

        # Construct the email body
        html_body = build_reminder_html(tickets_list)

        # Use the existing 'send_email' function
        success = send_email_ticket(
            subject=subject, recipients=[owner_email], html=html_body
        )

        if success:
            print(f"✅ Background reminder email sent to {owner_email}")
        else:
            print(f"❌ Background reminder email FAILED for {owner_email}")

        return success

    except Exception as e:
        print(f"Error in async email task for {owner_email}: {e}")
        return False


# Ticket-created email system


def send_ticket_email_async(subject, recipients, body=None, html=None, sender=None):
    """
    Run email sending in background thread
    """

    app = current_app._get_current_object()

    def task():
        with app.app_context():
            send_email_ticket(
                subject=subject,
                recipients=recipients,
                body=body,
                html=html,
                sender=sender,
            )

    print("ticket mail creation runned..")

    thread = threading.Thread(target=task)
    thread.daemon = True
    thread.start()


def ticket_created_email(ticket, created_by_name):
    return f"""
    <html>
      <body style="font-family: Arial, sans-serif; background:#f9fafb; padding:20px;">
        <div style="max-width:600px; margin:auto; background:#ffffff; padding:20px; border-radius:8px;">

          <h2 style="color:#2563eb;">📌 New Ticket Assigned</h2>

          <p><strong>Ticket ID:</strong> {ticket.project_id}</p>
          <p><strong>Project:</strong> {ticket.project_name}</p>
          <p><strong>Ticket Type:</strong> {ticket.ticket_type}</p>
          <p><strong>Department:</strong> {ticket.assigned_department or "N/A"}</p>
          <p><strong>Deadline:</strong> {ticket.deadline_date or "N/A"}</p>
          <p><strong>Created By:</strong> {created_by_name}</p>

          <hr />

          <p><strong>Remarks:</strong></p>
          <p style="background:#f3f4f6; padding:10px; border-radius:4px;">
            {ticket.remarks or "No remarks provided"}
          </p>

          <br />
          <p>Please log in to the system to take action.</p>

          <p style="color:#6b7280; font-size:12px;">
            HairDrama Internal Ticketing System
          </p>

          <p style="color:#6b7280; font-size:12px;">
            Tech Team - HDC.
          </p>
        </div>
      </body>
    </html>
    """


def extract_blinkit_rows(file_path):

    print("READING FILE:", file_path)

    # Read Excel directly from local file
    df = pd.read_excel(file_path, engine="openpyxl")

    print("COLUMNS:", df.columns.tolist())
    print("TOTAL ROWS:", len(df))

    rows = []

    for _, r in df.iterrows():

        item_code_raw = r.get("Item Code")
        qty_raw = r.get("Quantity")
        mrp_raw = r.get("MRP")
        upc_raw = r.get("Product UPC")
        desc_raw = r.get("Product Description")
        unit_cost_raw = r.get("Landing Rate")

        # Normalize item code
        item_code = str(item_code_raw).replace(".0", "").strip()

        # Skip invalid/header/footer rows
        if item_code.lower() in ["nan", "", "total", "total amount"]:
            continue

        # -----------------------
        # Quantity
        # -----------------------
        qty = None

        try:
            if pd.notna(qty_raw):
                qty = int(float(qty_raw))
        except:
            qty = None

        # -----------------------
        # MRP
        # -----------------------
        mrp = None

        try:
            if pd.notna(mrp_raw):
                mrp = float(mrp_raw)
        except:
            mrp = None

        # -----------------------
        # Barcode
        # -----------------------
        barcode = None

        if pd.notna(upc_raw):
            barcode = str(upc_raw).replace(".0", "").strip()

        # -----------------------
        # Unit Cost
        # -----------------------
        unit_cost = None

        try:
            if pd.notna(unit_cost_raw):
                unit_cost = float(unit_cost_raw)
        except:
            unit_cost = None

        rows.append(
            {
                "item_code": item_code,
                "qty": qty,
                "mrp": mrp,
                "barcode": barcode,
                "product_description": (
                    str(desc_raw).strip() if pd.notna(desc_raw) else None
                ),
                "unit_cost": unit_cost,
            }
        )

    print("FINAL ROWS:", len(rows))

    return rows


def _norm(s: str) -> str:
    return s.replace("\xa0", " ").strip()


GST_REGEX = r"\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z0-9]{2}\b"


def extract_delivered_to_gstin(text: str) -> Optional[str]:
    """
    Extract GSTIN that appears AFTER Delivered To / Ship To section
    """
    text = text.upper()

    # Find Delivered To / Ship To position
    m = re.search(r"(DELIVERED\s+TO|SHIP\s+TO)", text)
    if not m:
        return None

    start_idx = m.end()

    # Look ahead only in the next reasonable block (e.g. 1500 chars)
    delivered_section = text[start_idx : start_idx + 1500]

    gst_match = re.search(GST_REGEX, delivered_section)
    return gst_match.group(0) if gst_match else None


def extract_blinkit_pdf_fields(pdf_path: str) -> Dict[str, Optional[str]]:
    """
    Extracts: ro_number, address_raw, address_lines, pincode, city, phone
    with correct priority for City + Pincode lines.
    """
    reader = PdfReader(pdf_path)
    text = ""
    for page in reader.pages:
        text += (page.extract_text() or "") + "\n"

    print("Extracting Blinkit PDF fields...", text)

    text = text.replace("\xa0", " ").strip()
    raw_lines = text.splitlines()
    lines = [_norm(l) for l in raw_lines]
    non_empty_idx = [i for i, l in enumerate(lines) if l]

    # ---------------------------------------------------------
    # RO NUMBER
    # ---------------------------------------------------------
    ro_number = None
    m = re.search(r"R\.?O\.?\s*Number\s*[:\-]?\s*([0-9A-Za-z]+)", text, re.I)
    if m:
        ro_number = m.group(1).strip()

    # ---------------------------------------------------------
    # PHONE
    # ---------------------------------------------------------
    phone = None

    # Prefer Blinkit SPOC Phone No
    spoct = re.search(
        r"Blinkit\s+SPOC\s+Phone\s+No[:\-]?\s*([\+\d\s\-()]+)", text, re.I
    )
    if spoct:
        phone_raw = spoct.group(1)
        phone = re.sub(r"\D", "", phone_raw)[-10:]

    # Fallback: any valid 10-digit mobile number starting 6-9
    if not phone:
        p2 = re.search(r"(?:\+91[\-\s]?)?([6-9]\d{9})", text)
        if p2:
            phone = p2.group(1)

    # ---------------------------------------------------------
    # GST NUMBER  (NEW)
    # ---------------------------------------------------------
    all_gstins = re.findall(GST_REGEX, text)

    gst_number = all_gstins[0] if all_gstins else None
    delivered_to_gst_no = extract_delivered_to_gstin(text)

    # Safety: avoid duplicate assignment
    if delivered_to_gst_no == gst_number:

        delivered_to_gst_no = all_gstins[1] if len(all_gstins) > 1 else None

    # ---------------------------------------------------------
    # NET AMOUNT / TOTAL AMOUNT (NEW)
    # ---------------------------------------------------------
    net_amount = None

    amount_patterns = [
        r"Net\s*Amount\s*[:\-]?\s*([\d,]+\.\d+)",
        r"Net\s*Payable\s*[:\-]?\s*([\d,]+\.\d+)",
        r"Total\s*Amount\s*[:\-]?\s*([\d,]+\.\d+)",
        r"Total\s*[:\-]?\s*([\d,]+\.\d+)",
    ]

    for pat in amount_patterns:
        m = re.search(pat, text, re.I)
        if m:
            amt = m.group(1)
            amt = amt.replace(",", "")
            net_amount = float(amt)
            break

    # ---------------------------------------------------------
    # ADDRESS BLOCK IDENTIFICATION
    # ---------------------------------------------------------
    def collect_address_block(start_idx: int, max_lines: int = 20) -> List[str]:
        stop_keywords = re.compile(
            r"\b(invoice|gst|gstin|items|item|description|total|#|HSN|Seller|Date|R\.O\.)\b",
            re.I,
        )
        block = []
        for j in range(start_idx, min(len(lines), start_idx + max_lines)):
            ln = lines[j]
            if not ln:
                break
            if stop_keywords.search(ln):
                break
            block.append(ln)
        return block

    # Identify Delivered To block(s)
    candidates = []

    for i, ln in enumerate(lines):
        if (
            re.fullmatch(r"Delivered", ln, re.I)
            or re.search(r"Delivered\s*To", ln, re.I)
            or re.search(r"Delivered\s*By", ln, re.I)
        ):

            # Same line content "Delivered To: XYZ"
            same_line_after = re.sub(r"(?i).*Delivered\s*To[:\-]?\s*", "", ln).strip()
            if same_line_after:
                block = [same_line_after] + collect_address_block(i + 1)
                candidates.append({"start_idx": i, "block": block})
                continue

            # Multi-line Delivered / To / :
            next_nonempty = None
            for k in range(i + 1, min(i + 6, len(lines))):
                if lines[k]:
                    next_nonempty = k
                    break

            start_line_idx = next_nonempty

            if start_line_idx is not None and re.fullmatch(
                r"To", lines[start_line_idx], re.I
            ):
                next_after_to = None
                for k in range(start_line_idx + 1, min(start_line_idx + 6, len(lines))):
                    if lines[k]:
                        next_after_to = k
                        break
                start_line_idx = next_after_to

            if start_line_idx is not None:
                block = collect_address_block(start_line_idx)
                candidates.append({"start_idx": start_line_idx, "block": block})

    # Fallback if no Delivered found
    if not candidates:
        for i, ln in enumerate(lines):
            if re.search(r"Delivered\s*To", ln, re.I):
                after = re.sub(r"(?i).*Delivered\s*To[:\-]?\s*", "", ln).strip()
                block = (
                    [after] + collect_address_block(i + 1)
                    if after
                    else collect_address_block(i + 1)
                )
                candidates.append({"start_idx": i, "block": block})

    # Pick best block
    def score_block(block):
        joined = " ".join(block).lower()
        score = 0

        if "blink commerce" in joined or "blinkit" in joined or "blink" in joined:
            score += 50
        if re.search(r"\b\d{6}\b", joined):
            score += 30
        if len(block) >= 2:
            score += 10
        if re.search(r"\b(survey|taluk|district|village|street|road|lane)\b", joined):
            score += 10

        return score

    chosen_block = None
    if candidates:
        chosen_block = max(candidates, key=lambda c: score_block(c["block"]))["block"]

    # Fallback if still nothing
    if not chosen_block:
        for i, ln in enumerate(lines):
            if "blink" in ln.lower():
                chosen_block = [ln] + collect_address_block(i + 1)
                break

    # ---------------------------------------------------------
    # ADDRESS FIELD BUILD
    # ---------------------------------------------------------
    address_lines = chosen_block or []
    address_raw = "\n".join(address_lines).strip() if address_lines else None

    # PINCODE: last 6-digit in block
    pincode = None
    if address_raw:
        found_pins = re.findall(r"\b(\d{6})\b", address_raw)
        if found_pins:
            pincode = found_pins[-1]

    # ---------------------------------------------------------
    # CITY: Highest priority = last line: "CityName 641402"
    # ---------------------------------------------------------
    city = None
    if address_lines:
        last_line = address_lines[-1].strip()
        m = re.match(r"^([A-Za-z\s]+)\s+(\d{6})$", last_line)
        if m:
            city = m.group(1).strip()
            if not pincode:
                pincode = m.group(2).strip()

    # ---------------------------------------------------------
    # CITY FALLBACK 2: previous pincode-based heuristic
    # ---------------------------------------------------------
    if not city and address_lines:
        last = address_lines[-1]
        if pincode and pincode in last:
            before = last.split(pincode)[0].strip(" ,-")
            if before:
                city = before.split()[0].strip(",")
        else:
            m = re.match(r"([A-Za-z\s]+)\s+\d{6}", last)
            if m:
                city = m.group(1).strip()

    # ---------------------------------------------------------
    # WAREHOUSE NAME (NEW)
    # ---------------------------------------------------------
    warehouse_name = None
    for ln in lines:
        if "BCPL" in ln.upper():
            warehouse_name = ln.strip()
            break

    return {
        "ro_number": ro_number,
        "address_raw": address_raw,
        "address_lines": address_lines,
        "pincode": pincode,
        "city": city,
        "phone": phone,
        "gst_number": gst_number,
        "delivered_to_gst_no": delivered_to_gst_no,
        "net_amount": net_amount,
        "warehouse_name": warehouse_name,
    }


def _extract_amount(text: str) -> Optional[float]:
    amount_patterns = [
        r"Net\s*Amount\s*[:\-]?\s*₹?\s*([\d,]+\.\d+)",
        r"Grand\s*Total\s*[:\-]?\s*₹?\s*([\d,]+\.\d+)",
        r"Total\s*Invoice\s*Value\s*[:\-]?\s*₹?\s*([\d,]+\.\d+)",
    ]

    for pat in amount_patterns:
        m = re.search(pat, text, re.I)
        if m:
            return float(m.group(1).replace(",", ""))

    return None


# ---------------------------------------------------------
# Address Extraction (Vinculum-style)
# ---------------------------------------------------------
def _extract_address(lines) -> Optional[str]:
    """
    Vinculum invoices usually have:
    Ship To / Bill To blocks
    """

    stop_keywords = re.compile(
        r"\b(gst|gstin|invoice|total|amount|item|hsn|date)\b", re.I
    )

    candidates = []

    for i, ln in enumerate(lines):
        if re.search(r"(Ship\s*To|Delivery\s*Address)", ln, re.I):
            block = []

            for j in range(i + 1, min(i + 15, len(lines))):
                l = lines[j]
                if not l:
                    break
                if stop_keywords.search(l):
                    break
                block.append(l)

            if block:
                candidates.append(block)

    if not candidates:
        return None

    # Pick the longest block (most reliable)
    chosen = max(candidates, key=len)
    return " ".join(chosen).strip()


def _extract_ro_number(text: str):
    match = re.search(
        r"Extern\s*Order\s*No\s*[:\-]?\s*([0-9A-Za-z\-\/]+)", text, re.IGNORECASE
    )
    return match.group(1).strip() if match else None


def _extract_billing_address(text: str):
    """
    Extract multiline Billing Address block
    Stops at GST / Total / Invoice keywords
    """
    if not text:
        return None

    text = text.replace("\xa0", " ")

    # 1️⃣ Find the Billing/Shipping Address block
    match = re.search(
        r"(Billing Address\s*Shipping Address|Shipping Address\s*Billing Address|Shipping Address|Billing Address)(.*)",
        text,
        re.IGNORECASE | re.DOTALL,
    )

    if not match:
        return None

    address_block = match.group(2)

    # 2️⃣ Stop at known terminating keywords
    stop_keywords = [
        r"\bGSTIN\b",
        r"\bPAN\b",
        r"\bPAN/IT\b",
        r"\bIndia\b",
        r"\bContact\b",
    ]

    for kw in stop_keywords:
        split = re.split(kw, address_block, flags=re.IGNORECASE)
        address_block = split[0]

    # 3️⃣ Stop at STATE + PINCODE (authoritative end)
    state_pin_match = re.search(
        r"(.*?(Haryana|Delhi|UP|Uttar Pradesh|Maharashtra|Karnataka|Gujarat|Tamil Nadu)[\s,\-]*\d{6})",
        address_block,
        re.IGNORECASE | re.DOTALL,
    )

    if state_pin_match:
        address_block = state_pin_match.group(1)

    # 4️⃣ Cleanup formatting
    lines = address_block.splitlines()

    cleaned_lines = []
    for line in lines:
        line = line.strip()
        if not line:
            continue
        cleaned_lines.append(line)

    address = " ".join(cleaned_lines)

    # Normalize spaces
    address = re.sub(r"\s+", " ", address)

    return address.strip()


def extract_vinculum_table_items(pdf_path: str) -> List[Dict]:
    """
    Extract line items and their corresponding MRP from Vinculum Invoice PDF table.
    Columns: S.No | Item Code | HSN | Qty | MRP | Unit Price | ...
    """
    items = []
    if not pdf_path or not os.path.exists(pdf_path):
        return items

    try:
        with pdfplumber.open(pdf_path) as pdf:
            for page in pdf.pages:
                tables = page.extract_tables() or []
                for table in tables:
                    if not table or len(table) < 2:
                        continue

                    header_idx = None
                    col_code = None
                    col_mrp = None
                    col_qty = None
                    col_hsn = None

                    # Locate the table header containing 'MRP' and 'Item Code'
                    for r_idx, row in enumerate(table):
                        row_str = " ".join(str(c or "").lower() for c in row)
                        if "mrp" in row_str and any(
                            k in row_str for k in ["item", "code", "s.no"]
                        ):
                            header_idx = r_idx
                            for c_idx, cell in enumerate(row):
                                cell_text = (
                                    str(cell or "").strip().lower().replace("\n", " ")
                                )
                                if any(
                                    k in cell_text
                                    for k in ["item code", "item", "description"]
                                ):
                                    col_code = c_idx
                                elif cell_text == "mrp" or "mrp" in cell_text:
                                    col_mrp = c_idx
                                elif "qty" in cell_text or "quantity" in cell_text:
                                    col_qty = c_idx
                                elif "hsn" in cell_text:
                                    col_hsn = c_idx
                            break

                    if (
                        header_idx is not None
                        and col_code is not None
                        and col_mrp is not None
                    ):
                        for row in table[header_idx + 1 :]:
                            if not row or len(row) <= max(col_code, col_mrp):
                                continue

                            code_val = str(row[col_code] or "").strip()
                            mrp_val_str = str(row[col_mrp] or "").strip()

                            # Skip header repeats, totals, empty or charge rows
                            if (
                                not code_val
                                or code_val.lower()
                                in ["total", "none", "rate", "amt", "subtotal"]
                                or "charge" in code_val.lower()
                            ):
                                continue
                            if (
                                "item code" in code_val.lower()
                                or "mrp" in code_val.lower()
                            ):
                                continue

                            mrp_clean = re.sub(r"[^\d.]", "", mrp_val_str)
                            try:
                                mrp_float = float(mrp_clean) if mrp_clean else None
                            except ValueError:
                                mrp_float = None

                            if mrp_float is None or mrp_float <= 0:
                                continue

                            qty_val_str = (
                                str(row[col_qty] or "").strip()
                                if col_qty is not None and len(row) > col_qty
                                else ""
                            )
                            qty_clean = re.sub(r"[^\d]", "", qty_val_str)
                            qty_int = int(qty_clean) if qty_clean else None

                            sku_match = re.search(r"([A-Za-z]{2,5}-\d{3,5})", code_val)
                            sku_code = (
                                sku_match.group(1).upper()
                                if sku_match
                                else code_val.split("\n")[0].strip()
                            )

                            hsn_val = (
                                str(row[col_hsn] or "").strip()
                                if col_hsn is not None and len(row) > col_hsn
                                else None
                            )

                            items.append(
                                {
                                    "raw_code": code_val.replace("\n", " "),
                                    "sku": sku_code,
                                    "mrp": mrp_float,
                                    "qty": qty_int,
                                    "hsn": hsn_val,
                                }
                            )
    except Exception as e:
        print(f"⚠️ extract_vinculum_table_items error: {e}")

    return items


def _extract_mrp(text: str) -> Optional[float]:
    if not text:
        return None

    # Direct labeled patterns (e.g. "Total MRP : 499.00", "MRP: 499", "M.R.P. - 499.00")
    mrp_patterns = [
        r"(?:Total\s*MRP|Total\s*M\.R\.P\.?)\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d+)?)",
        r"Max(?:imum)?\s*Retail\s*Price\s*[:\-]?\s*₹?\s*([\d,]+(?:\.\d+)?)",
        r"\bMRP\s*[:\-]\s*₹?\s*([\d,]+(?:\.\d+)?)",
        r"\bM\.R\.P\.?\s*[:\-]\s*₹?\s*([\d,]+(?:\.\d+)?)",
    ]

    for pat in mrp_patterns:
        m = re.search(pat, text, re.I)
        if m:
            try:
                val = float(m.group(1).replace(",", "").strip())
                if val > 0:
                    return val
            except (ValueError, TypeError):
                continue

    return None


def extract_vinculum_invoice_fields(pdf_path: str) -> dict:
    """
    Extract required fields from Vinculum invoice PDF
    """

    our_gst = "24AAGCH4798B1ZK"

    reader = PdfReader(pdf_path)
    text = ""
    for page in reader.pages:
        text += (page.extract_text() or "") + "\n"

    text = text.replace("\xa0", " ").strip()

    gst_pattern = r"\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]\b"
    all_gst_matches = re.findall(gst_pattern, text)

    # Filter out our_gst and take the first different one found
    client_gst = next((g for g in all_gst_matches if g != our_gst), None)

    # Extract items directly from the table
    table_items = extract_vinculum_table_items(pdf_path)

    if table_items:
        extracted_mrp = table_items[0].get("mrp")
        total_mrp = round(sum((it.get("mrp") or 0) for it in table_items), 2)
    else:
        extracted_mrp = _extract_mrp(text)
        total_mrp = extracted_mrp

    extracted = {
        "ro_number": _extract_ro_number(text),
        "gst_no": client_gst,
        "net_amount": _extract_amount(text),
        "ship_address": _extract_billing_address(text),
        "mrp": extracted_mrp,
        "total_mrp": total_mrp,
        "items": table_items,
        "raw_text": text[:5000],  # optional debug
    }

    return extracted


# amazon file section
def find_header_row(df):
    for i, row in df.iterrows():
        for cell in row:
            if str(cell).strip().lower() == "merchant sku":
                return i
    return None


def extract_amazon_metadata(raw_df):
    metadata = {}

    for _, row in raw_df.iterrows():
        key = str(row[0]).strip().lower()
        value = row[1] if len(row) > 1 else None

        if key == "shipment id":
            metadata["shipment_id"] = value
        elif key == "total skus":
            metadata["total_skus"] = int(value)
        elif key == "total units":
            metadata["total_units"] = int(value)

    return metadata


def extract_amazon_fba_rows(file_path):
    if file_path.startswith("http"):
        response = requests.get(file_path)
        raw_df = pd.read_excel(BytesIO(response.content), header=None)
    else:
        raw_df = pd.read_excel(file_path, header=None)

    # ✅ Extract metadata
    metadata = extract_amazon_metadata(raw_df)
    shipment_id = metadata.get("shipment_id")

    header_row = find_header_row(raw_df)
    if header_row is None:
        raise ValueError("Merchant SKU header not found")

    # ✅ Read actual table
    if file_path.startswith("http"):
        df = pd.read_excel(BytesIO(response.content), header=header_row)
    else:
        df = pd.read_excel(file_path, header=header_row)

    # Normalize columns
    df.columns = (
        df.columns.astype(str)
        .str.strip()
        .str.lower()
        .str.replace(" ", "_")
        .str.replace("?", "", regex=False)
    )

    print("AMAZON COLUMNS:", df.columns.tolist())

    rows = []
    sku_set = set()
    total_units = 0

    for _, r in df.iterrows():
        sku_raw = r.get("merchant_sku")
        if pd.isna(sku_raw):
            continue

        sku = str(sku_raw).strip()
        if sku.lower() in ["", "nan", "total"]:
            continue

        title_sku = r.get("title")
        if pd.isna(title_sku):
            continue

        product_description = str(title_sku).strip()
        if product_description.lower() in ["", "nan", "total"]:
            continue

        shipped_qty = int(float(r["shipped"])) if pd.notna(r.get("shipped")) else None

        unit_cost = float(r["mrp"]) if pd.notna(r.get("mrp")) else None

        cogs = float(r["cogs"]) if pd.notna(r.get("cogs")) else None

        rows.append(
            {
                # ✅ Shipment ID as external order number
                "external_order_number": shipment_id,
                "sku": sku,
                "product_description": product_description,
                "asin": str(r.get("asin")).strip() if pd.notna(r.get("asin")) else None,
                "fnsku": (
                    str(r.get("fnsku")).strip() if pd.notna(r.get("fnsku")) else None
                ),
                "shipped_qty": shipped_qty,
                "unit_cost": unit_cost,
                "cogs": cogs,
            }
        )

        sku_set.add(sku)
        if shipped_qty:
            total_units += shipped_qty

    return {
        "rows": rows,
        "total_skus": metadata.get("total_skus", len(sku_set)),
        "total_units": metadata.get("total_units", total_units),
        "shipment_id": shipment_id,
    }


def extract_amazon_pdf_fields(pdf_path: str) -> dict:
    text = ""
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text(layout=True)
            if page_text:
                text += page_text + "\n"

    text = text.replace("\xa0", " ")
    lines = text.splitlines()

    address_lines = []
    ship_state = None
    gst_no = None
    capture_address = False

    # 1. GST NUMBER - Get the second one (Ship To)
    # This regex looks for 15-digit GST formats
    gst_matches = re.findall(
        r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}", text
    )
    if len(gst_matches) >= 2:
        gst_no = gst_matches[1]  # Take the 2nd GSTIN
    elif gst_matches:
        gst_no = gst_matches[0]

    # 2. PLACE OF SUPPLY
    state_match = re.search(
        r"Place\s+of\s+supply\s*:\s*([A-Z\s]+?)(?:\(|$)", text, re.I
    )
    if state_match:
        ship_state = state_match.group(1).strip()

    # 3. ADDRESS BLOCK
    for line in lines:
        kw_match = re.search(
            r"(?:Care\s*of|C/O|Ship\s*To|Delivery\s*Address)\s*[:\-]", line, re.I
        )
        if kw_match:
            capture_address = True
            start_idx = kw_match.end()
            end_idx = line.find("Place of supply")
            content = line[start_idx : end_idx if end_idx != -1 else None].strip()
            if content:
                address_lines.append(content)
            continue

        if capture_address:
            # If we hit GSTIN, stop capturing address
            if "GSTIN" in line:
                capture_address = False
                # Check line for pincode
                potential_pin = line[35:85].strip()
                pin_match = re.search(r"\b(\d{6})\b", potential_pin)
                if pin_match:
                    address_lines.append(pin_match.group(1))
                continue

            # Slice the line for the middle column
            # We use a slice and then regex-split to avoid the 3rd column
            middle_chunk = line[35:85].strip()

            # Remove noise if the slice touched the 3rd column
            clean_part = re.split(
                r"Place of|Code:|State/UT|\d{2}\)", middle_chunk, flags=re.I
            )[0].strip()

            if clean_part:
                address_lines.append(clean_part)

    # Final Address Cleanup
    # Remove duplicates like "Amazon Seller Services" appearing twice
    seen = set()
    final_address_list = []
    for l in address_lines:
        if l.lower() not in seen:
            final_address_list.append(l)
            seen.add(l.lower())

    address_raw = "\n".join(final_address_list).strip()

    # 4. PINCODE Extraction
    ship_pincode = None
    if address_raw:
        pins = re.findall(r"\b(\d{6})\b", address_raw)
        if pins:
            ship_pincode = pins[-1]
    if not ship_pincode and text:
        pins = re.findall(r"\b(\d{6})\b", text)
        if pins:
            ship_pincode = pins[0]

    # 5. NET AMOUNT
    net_amount = None
    amount_patterns = [
        r"Total\s+Value\s+of\s+Goods\s+Incl\.?\s+Tax\s*[:\-]?\s*([\d,]+\.\d+)",
        r"Grand\s+Total\s*[:\-]?\s*([\d,]+\.\d+)",
        r"Total\s*[:\-]?\s*([\d,]+\.\d+)",
    ]
    for pat in amount_patterns:
        m = re.search(pat, text, re.I)
        if m:
            net_amount = float(m.group(1).replace(",", ""))
            break

    return {
        "address_raw": address_raw,
        "ship_pincode": ship_pincode,
        "ship_state": ship_state,
        "gst_no": gst_no,
        "net_amount": net_amount,
    }


def safe_filename(name: str) -> str:
    """
    Remove spaces & unsafe chars for OneDrive URLs
    """
    name = name.strip()
    name = re.sub(r"[^\w\-.]", "_", name)  # replace spaces & ()
    return name


def extract_text_from_pdf_or_image(file_path: str) -> str:
    try:
        ext = os.path.splitext(file_path)[1].lower()
        full_text = ""

        # 1. Try Extracting Digital Text First (Fast & 0 RAM cost)
        with pdfplumber.open(file_path) as pdf:
            for page in pdf.pages:
                page_text = page.extract_text() or ""
                if page_text.strip():
                    full_text += page_text + "\n"

        if full_text.strip():
            return full_text.strip()

        # 2. If Scanned, use Tesseract (Lightweight OCR)
        # We lower the DPI to 200 to save RAM during conversion
        images = convert_from_path(file_path, dpi=200)

        for img in images:
            # Convert to grayscale to help Tesseract and save memory
            img = img.convert("L")
            page_ocr = pytesseract.image_to_string(img)
            full_text += page_ocr + "\n"

            # Explicitly clear image from memory
            img.close()

        return full_text.strip()
    except Exception as e:
        current_app.logger.exception(f"OCR failed: {e}")
        return ""


def _clean_gstin(s: str) -> str:
    return re.sub(r"\s+", "", s)


def extract_eway_bill_fields(file_path: str) -> Dict[str, Optional[str]]:
    # 1. Get Text (Optimized for speed/RAM)
    text = extract_text_from_pdf_or_image(file_path)
    text = text.replace("\xa0", " ").strip()

    lines = [l.strip() for l in text.splitlines() if l.strip()]
    joined_text = " ".join(lines)

    extracted = {}

    # --------------------------------------------------
    # 1. E-WAY BILL NUMBER (Handle "Unique No." format)
    # --------------------------------------------------
    # In your log: "Unique No. 6220 2691 5669"
    m = re.search(r"Unique\s*No\.?\s*([\d\s]{10,25})", text, re.I)
    eway_bill_no = re.sub(r"\s+", "", m.group(1)) if m else None
    extracted["eway_bill_no"] = eway_bill_no

    # --------------------------------------------------
    # 2. GSTINs (Cleaned of spaces automatically)
    # --------------------------------------------------
    # Supplier
    supp_m = re.search(
        r"GSTIN\s*of\s*Supplier\s*([0-9A-Z\s]{15,20})", joined_text, re.I
    )
    extracted["gstin_of_suppliar"] = _clean_gstin(supp_m.group(1)) if supp_m else None

    # Recipient (Handles "06AAF CG984..." from your log)
    recp_m = re.search(
        r"GSTIN\s*of\s*Recipient\s*([0-9A-Z\s]{15,20})", joined_text, re.I
    )
    extracted["gstin_of_recipient"] = _clean_gstin(recp_m.group(1)) if recp_m else None

    # --------------------------------------------------
    # 3. PLACE OF DELIVERY & PINCODE (Robust Logic)
    # --------------------------------------------------
    place_of_delivery = None
    pincode = None

    for i, ln in enumerate(lines):
        if "Place of Delivery" in ln:
            # First, check if address is on the SAME line
            # "Place of Delivery Gurugram,HARYANA-124105"
            content_on_same_line = re.sub(
                r"Place\s*of\s*Delivery", "", ln, flags=re.I
            ).strip()

            if len(content_on_same_line) > 5:
                place_of_delivery = content_on_same_line
            else:
                # Fallback to multi-line block if same-line is empty
                block = []
                for j in range(i + 1, min(i + 4, len(lines))):
                    if re.search(
                        r"\b(Document|Value|HSN|Transporter)\b", lines[j], re.I
                    ):
                        break
                    block.append(lines[j])
                place_of_delivery = " ".join(block).strip()
            break

    # Extract Pincode from the extracted place or from the broad text
    if place_of_delivery:
        pin_m = re.search(r"(\d{6})", place_of_delivery)
        pincode = pin_m.group(1) if pin_m else None

    # Global fallback for Pincode if Place logic failed
    if not pincode:
        pin_m = re.search(r"Place\s*of\s*Delivery.*?(\d{6})", joined_text, re.I)
        pincode = pin_m.group(1) if pin_m else None

    extracted["place_of_delivery"] = place_of_delivery
    extracted["pincode_of_delivery"] = pincode

    # --------------------------------------------------
    # 4. VALUE OF GOODS
    # --------------------------------------------------
    val_m = re.search(r"Value\s*of\s*Goods\s*([\d,.]+)", joined_text, re.I)
    extracted["net_amount"] = float(val_m.group(1).replace(",", "")) if val_m else None

    # --------------------------------------------------
    # 5. DOCUMENT DATE
    # --------------------------------------------------
    date_m = re.search(
        r"Doc(?:ument)?\.?\s*Date\s*[:\-]?\s*([\d/\-]{8,10})", joined_text, re.I
    )
    extracted["doc_date"] = date_m.group(1).strip() if date_m else None

    extracted["raw_extracted"] = {"text_sample": text[:1000]}

    # Memory cleanup for low RAM instances
    gc.collect()
    return extracted


def send_ewaybill_dispatch_approval_mail(
    user_name, ticket_id, project_name, eway_bill_no, view_url, deadline_date
):
    return f"""
    <html>
      <body style="font-family: Arial, sans-serif; background:#f9fafb; padding:20px;">
        <div style="max-width:600px; margin:auto; background:#ffffff; padding:20px; border-radius:8px; border-top: 4px solid #2563eb;">
          <h2 style="color:#2563eb;">🚚 E-Way Bill Approval Required</h2>
          <p>Hello <strong>{user_name}</strong>,</p>
          <p>An E-Way Bill has been uploaded for your project and requires your approval for dispatch.</p>

          <div style="background:#f3f4f6; padding:15px; border-radius:4px; margin:15px 0;">
            <p style="margin:5px 0;"><strong>Ticket ID:</strong> #{ticket_id}</p>
            <p style="margin:5px 0;"><strong>Project:</strong> {project_name}</p>
            <p style="margin:5px 0;"><strong>E-Way Bill No:</strong> {eway_bill_no or "Not Extracted"}</p>
            <p style="margin:5px 0; color: #dc2626;"><strong>Deadline:</strong> {deadline_date or "N/A"}</p>
          </div>

          <p>Please click the button below to view the document:</p>
          <div style="text-align: center; margin: 25px 0;">
            <a href="{view_url}" style="background:#2563eb; color:white; padding:12px 25px; text-decoration:none; border-radius:5px; font-weight:bold; display:inline-block;">View E-Way Bill</a>
          </div>

          <p style="color:#6b7280; font-size:12px;">Tech Team - HDC.</p>
        </div>
      </body>
    </html>
    """


def send_Vinculum_dispatch_approval_mail(
    user_name, ticket_id, project_name, eway_bill_no, view_url, deadline_date
):
    return f"""
    <html>
      <body style="font-family: Arial, sans-serif; background:#f9fafb; padding:20px;">
        <div style="max-width:600px; margin:auto; background:#ffffff; padding:20px; border-radius:8px; border-top: 4px solid #2563eb;">
          <h2 style="color:#2563eb;">🚚 Vinculum Bill Approval Required</h2>
          <p>Hello <strong>{user_name}</strong>,</p>
          <p>An Vinculum Invoice has been uploaded for your project and requires your approval for dispatch.</p>

          <div style="background:#f3f4f6; padding:15px; border-radius:4px; margin:15px 0;">
            <p style="margin:5px 0;"><strong>Ticket ID:</strong> #{ticket_id}</p>
            <p style="margin:5px 0;"><strong>Project:</strong> {project_name}</p>
            <p style="margin:5px 0;"><strong>E-Way Bill No:</strong> {eway_bill_no or "Not Extracted"}</p>
            <p style="margin:5px 0; color: #dc2626;"><strong>Deadline:</strong> {deadline_date or "N/A"}</p>
          </div>

          <p>Please click the button below to view the document:</p>
          <div style="text-align: center; margin: 25px 0;">
            <a href="{view_url}" style="background:#2563eb; color:white; padding:12px 25px; text-decoration:none; border-radius:5px; font-weight:bold; display:inline-block;">View E-Way Bill</a>
          </div>

          <p style="color:#6b7280; font-size:12px;">Tech Team - HDC.</p>
        </div>
      </body>
    </html>
    """


@async_task
def send_approval_mail_async(
    app, subject, recipients, html_body, attachment_path=None, attachment_filename=None
):
    with app.app_context():
        try:
            mail = setup_mail()
            msg = Message(
                subject=subject,
                recipients=recipients,
                html=html_body,
                sender=app.config.get("MAIL_DEFAULT_SENDER"),
            )

            # --- ATTACHMENT LOGIC ---
            if attachment_path and os.path.exists(attachment_path):
                with open(attachment_path, "rb") as fp:
                    msg.attach(
                        filename=attachment_filename or "attachment",
                        content_type="application/octet-stream",
                        data=fp.read(),
                    )

            with mail.connect() as conn:
                conn.send(msg)
            print(f"✅ Email sent to {recipients}")
        except Exception as e:
            print(f"❌ Email failed: {str(e)}")


def trigger_eway_bill_approval(user_data, ticket_data):
    # 1. Generate the HTML body using your template function
    html_content = send_ewaybill_dispatch_approval_mail(
        user_name=user_data["name"],
        ticket_id=ticket_data["id"],
        project_name=ticket_data["project"],
        eway_bill_no=ticket_data["eway_bill"],
        view_url="https://your-app.com/view/123",
        deadline_date="2025-12-30",
    )

    # 2. Get the real App Object (crucial for async/threading)
    app = current_app._get_current_object()

    # 3. Call your async function
    send_approval_mail_async(
        app=app,
        subject=f"Action Required: E-Way Bill Approval - #{ticket_data['id']}",
        recipients=[user_data["email"]],
        html_body=html_content,
    )


def extract_pmn_rows(file_source):
    try:
        if str(file_source).startswith("http"):
            response = requests.get(file_source)
            df = pd.read_excel(BytesIO(response.content))
        else:
            df = pd.read_excel(file_source)

        # Fix any inner newlines or extra spaces in columns
        df.columns = [" ".join(str(c).split()).strip() for c in df.columns]

        def safe_get(r_obj, possible_names):
            for name in possible_names:
                target = " ".join(name.split()).lower()
                for k in r_obj.keys():
                    k_str = " ".join(str(k).split()).lower()
                    if k_str == target and pd.notna(r_obj[k]):
                        return str(r_obj[k])
            return None

        rows = []
        # Trackers for the "Order Level" data
        current_name, current_addr, current_phone = None, None, None
        current_city, current_state, current_pincode = None, None, None
        current_deadline, current_remarks = None, None

        for _, r in df.iterrows():
            raw_sku = r.get("Sku") or r.get("SKU")
            sku = str(raw_sku).replace(".0", "").strip() if pd.notna(raw_sku) else None

            if not sku or sku.lower() in ["nan", "total", ""]:
                continue

            # Update Fill-Down trackers only if new data is present in this row
            if pd.notna(r.get("Name")):
                current_name = str(r.get("Name")).strip()
            if pd.notna(r.get("Address")):
                current_addr = str(r.get("Address")).strip()
            if pd.notna(r.get("Phone No")):
                current_phone = str(r.get("Phone No")).replace(".0", "").strip()

            val_city = safe_get(r, ["CITY OF FINAL DESTINATION", "City", "CITY"])
            if val_city is not None:
                current_city = val_city.strip()

            val_state = safe_get(r, ["STATE OF FINAL DESTINATION", "State", "STATE"])
            if val_state is not None:
                current_state = val_state.strip()

            val_pincode = safe_get(
                r,
                ["PINCODE OF FINAL DESTINATION", "Pincode", "PINCODE", "Zip", "Postal"],
            )
            if val_pincode is not None:
                current_pincode = val_pincode.replace(".0", "").strip()

            # New trackers for Deadline and Remarks
            if pd.notna(r.get("Deadline")):
                current_deadline = r.get("Deadline")
            if pd.notna(r.get("Remarks")):
                current_remarks = str(r.get("Remarks")).strip()

            qty = 1
            try:
                if pd.notna(r.get("Quantity")):
                    qty = int(float(r.get("Quantity")))
            except:
                pass

            rows.append(
                {
                    "name": current_name or "Unknown",
                    "phone_no": current_phone,
                    "sku": sku,
                    "qty": qty,
                    "address": current_addr,
                    "city": current_city,
                    "state": current_state,
                    "pincode": current_pincode,
                    "deadline": current_deadline,  # Pass this to the API
                    "remarks": current_remarks,  # Pass this to the API
                }
            )
        return rows
    except Exception as e:
        print(f"Error: {e}")
        return []


def send_pmn_upload_notification_mail(ticket_id, project_name, remarks):
    return f"""
    <html>
      <body style="font-family: Arial, sans-serif; background:#f9fafb; padding:20px;">
        <div style="max-width:600px; margin:auto; background:#ffffff; padding:20px; border-radius:8px; border-top: 4px solid #10b981;">
          <h2 style="color:#10b981;">📝 PMN File Uploaded</h2>
          <p>Hello,</p>
          <p>This is a <strong>gentle reminder</strong> that a new PMN file has been uploaded for your ticket.</p>

          <div style="background:#f3f4f6; padding:15px; border-radius:4px; margin:15px 0;">
            <p style="margin:5px 0;"><strong>Ticket ID:</strong> #{ticket_id}</p>
            <p style="margin:5px 0;"><strong>Project:</strong> {project_name}</p>
            <p style="margin:5px 0;"><strong>Remarks:</strong> {remarks or "No remarks provided"}</p>
          </div>

          <p>Please login to the Internal Portal to generate the final Excel and process the dispatch.</p>
          <p style="color:#6b7280; font-size:12px; margin-top:20px;">Tech Team - HDC.</p>
        </div>
      </body>
    </html>
    """


def trigger_pmn_upload_mail(ticket_id, project_name, remarks, recipient_emails):
    # 1. Generate the HTML body
    html_content = send_pmn_upload_notification_mail(
        ticket_id=ticket_id, project_name=project_name, remarks=remarks
    )

    # 2. Call the async function exactly like your working E-Way Bill code
    # DO NOT pass 'app' here.
    send_approval_mail_async(
        subject=f"Notification: PMN File Uploaded - #{ticket_id}",
        recipients=recipient_emails,
        html_body=html_content,
    )


def render_export_upload_template(ticket_id, project_name, remarks, currency):
    return f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            .container {{ font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 8px; overflow: hidden; }}
            .header {{ background-color: #1a1a1a; color: #ffffff; padding: 20px; text-align: center; }}
            .content {{ padding: 30px; background-color: #ffffff; }}
            .badge {{ background-color: #10b981; color: white; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: bold; text-transform: uppercase; }}
            .details-table {{ width: 100%; border-collapse: collapse; margin: 20px 0; }}
            .details-table td {{ padding: 12px; border-bottom: 1px solid #eee; }}
            .label {{ font-weight: bold; color: #666; width: 30%; }}
            .value {{ color: #1a1a1a; }}
            .footer {{ background-color: #f9fafb; padding: 20px; text-align: center; font-size: 12px; color: #999; }}
            .attachment-info {{ background-color: #eef2ff; border-left: 4px solid #4f46e5; padding: 15px; margin-top: 20px; border-radius: 4px; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h2 style="margin:0;">HairDrama Co. Internal</h2>
            </div>
            <div class="content">
                <span class="badge">Export Order Updated</span>
                <h3 style="margin-top: 15px;">New File Uploaded</h3>
                <p>Hello Team,</p>
                <p>A new <strong>Export Order Proforma</strong> has been uploaded to the system. The SKUs have been automatically synchronized with the ticket.</p>

                <table class="details-table">
                    <tr>
                        <td class="label">Ticket ID</td>
                        <td class="value">#{ticket_id}</td>
                    </tr>
                    <tr>
                        <td class="label">Project</td>
                        <td class="value">{project_name}</td>
                    </tr>
                    <tr>
                        <td class="label">Currency</td>
                        <td class="value"><strong>{currency}</strong></td>
                    </tr>
                    <tr>
                        <td class="label">Remarks</td>
                        <td class="value">{remarks or "No remarks provided"}</td>
                    </tr>
                </table>

                <div class="attachment-info">
                    <p style="margin:0; color: #4338ca; font-weight: bold;">📎 Attachment Included</p>
                    <p style="margin:5px 0 0 0; font-size: 13px;">The original Proforma file is attached to this email for your immediate review.</p>
                </div>

                <p style="margin-top: 25px;">Please visit the Internal Portal to finalize the dispatch and generate the Packing List.</p>
            </div>
            <div class="footer">
                <p>Automated Notification from HairDrama Tech Team</p>
                <p>&copy; 2026 HairDrama Company</p>
            </div>
        </div>
    </body>
    </html>
    """


def trigger_export_upload_mail(ticket, currency, file_path, original_filename):
    recipient_emails = [
        "utsav@hairdramacompany.com",
    ]

    # 1. Generate HTML (using the template we discussed)
    html_content = render_export_upload_template(
        ticket_id=ticket.project_id,
        project_name=ticket.project_name,
        remarks=ticket.remarks,
        currency=currency,
    )

    # 2. Call universal async mailer
    # Note: Pass 'current_app._get_current_object()' as the first 'app' argument
    send_approval_mail_async(
        subject=f"New Export Order Uploaded - Ticket #{ticket.project_id}",
        recipients=recipient_emails,
        html_body=html_content,
        attachment_path=file_path,
        attachment_filename=original_filename,
    )


def to_float(val):
    return float(val.replace(",", "")) if val else 0.0


def extract_hamleys_po_data(pdf_source):
    if pdf_source.startswith("http"):
        response = requests.get(pdf_source)
        response.raise_for_status()
        pdf_file = io.BytesIO(response.content)
    else:
        pdf_file = pdf_source

    extracted_data = {"header": {}, "items": []}

    with pdfplumber.open(pdf_file) as pdf:
        # --- PAGE 1: HEADER & ADDRESS ---
        if len(pdf.pages) >= 1:
            page1 = pdf.pages[0]
            page1_text = page1.extract_text()
            print("page1 extracted data", page1_text)

            # Extract PO, GST, and Net Amount
            po_match = re.search(
                r"PO\s*NO\.?\s*[:.]?\s*(\d+)", page1_text, re.IGNORECASE
            )
            if not po_match:
                po_match = re.search(
                    r"PO\s*(?:Number|No)?\s*[:.]?\s*(\d+)", page1_text, re.IGNORECASE
                )
            extracted_data["header"]["external_no"] = (
                po_match.group(1) if po_match else None
            )

            OUR_GST = "24AAGCH4798B1ZK"

            gst_pattern = r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}"
            all_gst_found = re.findall(gst_pattern, page1_text)

            extracted_data["header"]["gst_no"] = next(
                (g for g in all_gst_found if g != OUR_GST), None
            )

            store_match = re.search(
                r"((?:RBL|RLHL|Reliance\s*Brands\s*Limited)[^\n]+)",
                page1_text,
                re.IGNORECASE,
            )
            extracted_data["header"]["store_name"] = (
                store_match.group(1).strip() if store_match else None
            )

            site_match = re.search(
                r"Site\s*:\s*([A-Za-z0-9]+)", page1_text, re.IGNORECASE
            )
            extracted_data["header"]["site_code"] = (
                site_match.group(1).strip() if site_match else None
            )

            val_match = re.search(
                r"Total Order Value\s*:\s*INR\s*([\d,.]+)", page1_text
            )
            if val_match:
                extracted_data["header"]["net_amount"] = float(
                    val_match.group(1).replace(",", "")
                )
            else:
                # Fallback: Sometimes it might just say "TOTAL" at the bottom of a table
                alt_val_match = re.search(r"TOTAL\s*INR\s*([\d,.]+)", page1_text)
                if alt_val_match:
                    extracted_data["header"]["net_amount"] = float(
                        alt_val_match.group(1).replace(",", "")
                    )

            # Extract Store Name and Address
            # Usually found after "Delivery Address :"
            if "Delivery Address :" in page1_text:
                # Get text between Delivery Address and the next major block
                raw_address = page1_text.split("Delivery Address :")[1].split("Tel :")[
                    0
                ]
                # Filter out the noise and join into a single clean string
                address_lines = [
                    l.strip() for l in raw_address.split("\n") if l.strip()
                ]
                extracted_data["header"]["ship_address"] = ", ".join(address_lines)

                # Pincode
                pin_match = re.search(r"(\d{6})", raw_address)
                extracted_data["header"]["pincode"] = (
                    pin_match.group(1) if pin_match else None
                )

        # --- PAGE 2: TABLE DATA ---
        for page_index in range(1, len(pdf.pages)):
            page_text = pdf.pages[page_index].extract_text()
            if not page_text:
                continue

            lines = [l.strip() for l in page_text.split("\n") if l.strip()]

            for i, line in enumerate(lines):
                # Article number (Hamleys usually starts with 4xxxxxx)
                article_match = re.search(r"\b(4\d{6,})\b", line)
                if not article_match:
                    continue

                try:
                    lookahead_block = " ".join(lines[i : i + 4])
                    ean_match = re.search(r"\b(\d{13})\b", lookahead_block)

                    if ean_match:
                        # Pattern: <qty> <UOM> <mrp> <base_cost> <tax_rate> <tax_amt> <total_base>
                        tm = re.search(
                            r"([\d,.]+)\s+[A-Za-z]{2,4}\s+([\d,.]+)\s+([\d,.]+)\s+(\d{1,2}(?:\.\d{1,2})?)\s+([\d,.]+)\s+([\d,.]+)",
                            lookahead_block,
                        )
                        if tm:
                            qty = to_float(tm.group(1))
                            mrp = to_float(tm.group(2))
                            base_cost = to_float(tm.group(3))
                            tax_rate = to_float(tm.group(4))
                        else:
                            nums = re.findall(
                                r"\d{1,3}(?:,\d{3})*\.\d{2}", lookahead_block
                            )
                            tax_match = re.search(
                                r"(\d{1,2}(?:\.\d{1,2})?)\s*%", lookahead_block
                            )
                            tax_rate = (
                                to_float(tax_match.group(1)) if tax_match else 18.0
                            )
                            qty = to_float(nums[0]) if len(nums) > 0 else 0.0
                            mrp = to_float(nums[1]) if len(nums) > 1 else 0.0
                            base_cost = to_float(nums[2]) if len(nums) > 2 else 0.0

                        item = {
                            "article_no": article_match.group(1),
                            "ean_code": ean_match.group(1),
                            "tax_rate": tax_rate,
                            "igst_percent": f"{tax_rate:.2f}",
                            "qty": qty,
                            "mrp": mrp,
                            "base_cost": base_cost,
                        }
                        extracted_data["items"].append(item)

                except Exception as e:
                    print(f"Row extraction error on page {page_index + 1}: {e}")

    return extracted_data


def normalize_gstin(gstin: str | None) -> str | None:
    if not gstin:
        return None

    gstin = gstin.upper().replace(" ", "")

    # OCR normalizations
    gstin = gstin.replace("Z", "7")  # common OCR error
    gstin = gstin.replace("O", "0")
    gstin = gstin.replace("I", "1")

    return gstin


def customization_ticket_email(ticket, created_by):
    """
    HTML Template specifically for Customization tickets with media links.
    """
    images = [att for att in ticket.attachments if att.file_type == "image"]
    voice = next(
        (att for att in ticket.attachments if att.file_type == "voice_message"),
        None,
    )

    # -------------------------------
    # Image previews
    # -------------------------------
    image_previews_html = ""
    for img in images:
        embed_url = img.file_url or ""
        if "download=1" not in embed_url:
            sep = "&" if "?" in embed_url else "?"
            embed_url = f"{embed_url}{sep}download=1"

        image_previews_html += f"""
        <div style="margin-bottom:16px; border:1px solid #e5e7eb; padding:12px; border-radius:8px; background:#ffffff;">
            <p style="font-size:12px; color:#6b7280; margin-bottom:8px;">
                {img.file_name}
            </p>
            <a href="{img.file_url}" target="_blank">
                <img src="{embed_url}"
                     alt="Reference Image"
                     style="max-width:100%; height:auto; border-radius:6px; display:block; margin:auto;">
            </a>
        </div>
        """

    # -------------------------------
    # Voice note block
    # -------------------------------
    voice_html = ""
    if voice:
        voice_html = f"""
        <div style="margin-top:20px; padding:16px; background:#f5f3ff;
                    border-left:4px solid #7c3aed; border-radius:6px;">
            <strong style="color:#5b21b6;">🎙️ Voice Instructions Attached</strong>
            <p style="font-size:14px; margin:10px 0; color:#374151;">
                The requester has shared a voice note with detailed customization instructions.
            </p>
            <a href="{voice.file_url}"
               style="display:inline-block; padding:10px 18px;
                      background:#7c3aed; color:#ffffff;
                      text-decoration:none; border-radius:6px;
                      font-weight:600;">
                ▶ Play Audio
            </a>
        </div>
        """

    return f"""
    <div style="font-family:Arial, Helvetica, sans-serif; color:#374151;
                line-height:1.6; max-width:650px; margin:auto;">

        <h2 style="color:#6d28d9; margin-bottom:8px;">
            🛠️ New Customization Ticket Created
        </h2>

        <p style="font-size:14px;">
            <strong>Ticket ID:</strong> #{ticket.project_id}<br>
            <strong>Project Name:</strong> {ticket.project_name}<br>
            <strong>Created By:</strong> {created_by}
        </p>

        <div style="background:#f9fafb; padding:16px;
                    border-radius:8px; border:1px solid #e5e7eb;
                    margin:20px 0;">
            <strong>📝 Requester Remarks</strong>
            <p style="margin-top:8px; font-size:14px;">
                {ticket.remarks or "No specific remarks provided."}
            </p>
        </div>

        <h3 style="border-bottom:1px solid #e5e7eb; padding-bottom:6px;">
            📦 Delivery Details
        </h3>

        <table style="width:100%; font-size:14px; margin-top:10px;">
            <tr>
                <td style="font-weight:600; width:120px;">Customer</td>
                <td>{ticket.customer_name or "N/A"}</td>
            </tr>
            <tr>
                <td style="font-weight:600;">Phone</td>
                <td>{ticket.customer_phone or "N/A"}</td>
            </tr>
            <tr>
                <td style="font-weight:600; vertical-align:top;">Address</td>
                <td>
                    {ticket.customer_address or ""}<br>
                    {ticket.shipped_to_city or ""},
                    {ticket.shipped_to_state.state_name if ticket.shipped_to_state else "N/A"}
                    {ticket.customer_pincode or ""}
                </td>
            </tr>
        </table>

        <h3 style="border-bottom:1px solid #e5e7eb;
                   padding-bottom:6px; margin-top:28px;">
            🖼️ Reference Attachments
        </h3>

        <div style="margin-top:15px;">
            {image_previews_html if images else "<p style='color:#9ca3af;'>No reference images provided.</p>"}
        </div>

        {voice_html}

        <div style="text-align:center; margin-top:32px;">
            <a href="https://procure.hairdrama.in/project-house/sub_project/{ticket.project_id}"
               style="background:#6d28d9; color:#ffffff;
                      padding:14px 28px; text-decoration:none;
                      border-radius:8px; font-weight:700;
                      display:inline-block;">
                View Full Ticket Details
            </a>
        </div>

        <hr style="margin:30px 0; border:none; border-top:1px solid #e5e7eb;">

        <p style="font-size:14px;">
            Thank you for your prompt attention to this customization request.
        </p>

        <p style="font-size:14px; margin-top:10px;">
            Thanks & Regards,<br>
            <strong>HDC Tech Team</strong>
        </p>

        <p style="text-align:center; font-size:11px; color:#9ca3af; margin-top:20px;">
            Note: If images do not load, please ensure you are logged into your
            organization’s SharePoint account in your browser.
        </p>
    </div>
    """


@async_task
def send_pendency_update_email(
    app, subject, items, action_type, updater_email, action_date=None, remark_text=None
):
    with app.app_context():
        try:
            mail = setup_mail()

            # 1. Base recipients (Common for both)
            recipients = [
                "nagji@hairdramacompany.com",
                "sabina.shaikh@hairdramacompany.com",
            ]
            # recipients = ["shiva@hairdramacompany.com"]

            # 2. Priority Specific (Add extra people if it's a priority update)
            if action_type == "Priority Update":
                priority_extras = [
                    "Preksha@hairdramacompany.com",
                    "banshi.makadiya@hairdramacompany.com",
                    "nilesh.waghela@hairdramacompany.com",
                    "kusum.chauhan@hairdramacompany.com",
                ]
                recipients.extend(priority_extras)

            # 3. Setup CC
            cc_list = []
            if updater_email:
                cc_list.append(updater_email)

            # Build Table Rows
            table_rows = ""
            for order, sku, qty in items:
                table_rows += f"""
                <tr>
                    <td style="padding:8px; border:1px solid #ddd;">{order}</td>
                    <td style="padding:8px; border:1px solid #ddd;">{sku}</td>
                    <td style="padding:8px; border:1px solid #ddd; text-align:center;">{qty if qty is not None else 0}</td>
                </tr>
                """

            html_body = f"""
            <p>Hello,</p>
            <p>The following items have been updated by <b>{updater_email}</b>:</p>
            <p><b>Action:</b> {action_type}</p>
            {f'<p><b>Dispatch Date:</b> {action_date}</p>' if action_date else ''}
            {f'<p><b>Remark:</b> {remark_text}</p>' if remark_text else ''}

            <table style="width:100%; border-collapse: collapse; border: 1px solid #ddd;">
                <thead>
                    <tr style="background-color: #f2f2f2;">
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">Order No</th>
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">SKU</th>
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">Open Qty</th>
                    </tr>
                </thead>
                <tbody>{table_rows}</tbody>
            </table>
            <p>Regards,<br><b>Tech Team – HDC</b></p>
            """

            msg = Message(
                subject=subject,
                recipients=list(set(recipients)),  # Use set to avoid duplicates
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


def extract_pincode_and_city(address: str):
    """
    Extracts pincode and city from address string.
    Example: 'Daimlerstrasse 25 85748 GARCHING BEI MÜNCHEN'
    """
    pincode = None
    city = None
    if not address:
        return pincode, city

    # Look for 5-6 digit codes followed by the city name
    match = re.search(r"(\d{5,6})\s+(.*)", str(address))
    if match:
        pincode = match.group(1)
        city = match.group(2).strip()

    return pincode, city


def extract_pincode_and_city(address: str):
    pincode, city = None, None
    if not address:
        return pincode, city

    # 1. Extract Pincode (5-6 digits)
    pin_match = re.search(r"(?:\b)(\d{5,6})(?:\b)", str(address))
    if pin_match:
        pincode = pin_match.group(1)

    # 🏙️ CITY FIX: Look for 'City:' or text after a comma
    city_match = re.search(r"City:\s*([^,]+)", str(address), re.IGNORECASE)
    if city_match:
        city = city_match.group(1).strip()
    else:
        parts = address.split(",")
        if len(parts) > 1:
            city = parts[-1].split(":")[-1].strip()
            # If city is just a number, it's a pincode, so clear it
            if city.isdigit():
                city = None

    return pincode, city

    # used for export couriere


def clean_float(val):
    if not val or str(val).strip().lower() in ["nan", "nat", ""]:
        return 0.0
    # Removes everything except numbers and dots
    cleaned = re.sub(r"[^\d.]", "", str(val).replace(",", "").strip())
    try:
        return float(cleaned) if cleaned else 0.0
    except ValueError:
        return 0.0


def extract_export_order_data(download_url: str):
    response = requests.get(download_url)
    response.raise_for_status()
    excel_file = BytesIO(response.content)

    # Read excel without headers to scan manually
    df = pd.read_excel(excel_file, sheet_name=0, header=None).fillna("")
    text_matrix = df.astype(str).values.tolist()

    header_data = {}
    items = []

    # --- FUZZY COLUMN SYNONYMS ---
    COLUMN_SYNONYMS = {
        "style": ["STYLE NO", "SKU CODE", "ITEM CODE", "ARTICLE", "MODEL"],
        "qty": ["QUANTITY", "QTY", "TOTAL PCS", "PCS", "PIECES"],
        "rate": ["PRICE", "RATE", "UNIT PRICE", "EURO"],
        "desc": ["DESCRIPTION", "PRODUCT CATEGORY", "ITEM NAME"],
        "hsn": ["HSN", "HS CODE", "STATISTICAL CODE"],
        "courier": [
            "Courier (Shipping charges)",
            "COURIER",
            "SHIPPING CHARGES",
            "FREIGHT",
            "TRANSPORT COST",
        ],
    }

    def get_value_after_keyword(row_list, keyword):
        for idx, cell in enumerate(row_list):
            if keyword.upper() in str(cell).upper():
                for next_cell in row_list[idx + 1 :]:
                    val = str(next_cell).strip()
                    if val and val.upper() not in [
                        "NAME",
                        "COMPANY",
                        "DATE",
                        "PI.NO",
                        "PHONE",
                        "EMAIL ADDRESS",
                    ]:
                        return val
        return ""

    # 1. HEADER EXTRACTION
    for i, row_list in enumerate(text_matrix):
        row_text = " ".join(row_list).upper()

        if "PI.NO" in row_text:
            header_data["invoice_no"] = get_value_after_keyword(row_list, "PI.NO")
        if "DATE" in row_text and "invoice_date" not in header_data:
            header_data["invoice_date"] = get_value_after_keyword(row_list, "DATE")
        if "NAME" in row_text and i < 15:
            val = get_value_after_keyword(row_list, "NAME")
            if val:
                header_data["buyer_name"] = val

        if "COMPANY" in row_text and i < 20 and "ship_name" not in header_data:
            print(f"DEBUG ROW {i} CELLS: {row_list}")
            val = get_value_after_keyword(row_list, "COMPANY")
            print(f"DEBUG COMPANY extracted value: '{val}'")
            if val and val.strip().lower() not in ("nat", "nan"):
                header_data["ship_name"] = val

        # Country & State Logic (State defaults to Country)
        if (
            "COUNTRY" in row_text or "DESTINATION" in row_text
        ) and "FINAL DESTINATION" not in row_text:
            country = get_value_after_keyword(
                row_list, "DESTINATION"
            ) or get_value_after_keyword(row_list, "COUNTRY")
            if country:
                if "ship_country" not in header_data:
                    header_data["ship_country"] = country
                    header_data["bill_country"] = country
                if "ship_state" not in header_data:
                    header_data["ship_state"] = country
                    header_data["bill_state"] = country

        if "COUNTRY OF FINAL DESTINATION" in row_text:
            country_val = get_value_after_keyword(
                row_list, "COUNTRY OF FINAL DESTINATION"
            )
            if country_val:
                print(
                    f"DEBUG EXPORT: Extracted COUNTRY from COUNTRY OF FINAL DESTINATION -> {country_val}"
                )
                header_data["ship_country"] = country_val
                header_data["bill_country"] = country_val
                if "ship_state" not in header_data:
                    header_data["ship_state"] = country_val
                    header_data["bill_state"] = country_val
            else:
                print(
                    "DEBUG EXPORT: Found 'COUNTRY OF FINAL DESTINATION' but value was empty."
                )

        if "STATE OF FINAL DESTINATION" in row_text:
            state_val = get_value_after_keyword(row_list, "STATE OF FINAL DESTINATION")
            if state_val:
                print(
                    f"DEBUG EXPORT: Extracted STATE from STATE OF FINAL DESTINATION -> {state_val}"
                )
                # Overwrite anything previously set by weak fallbacks
                header_data["ship_state"] = state_val
                header_data["bill_state"] = state_val
            else:
                print(
                    "DEBUG EXPORT: Found 'STATE OF FINAL DESTINATION' but value was empty."
                )

        if "CITY OF FINAL DESTINATION" in row_text:
            city_val = get_value_after_keyword(row_list, "CITY OF FINAL DESTINATION")
            if city_val:
                print(
                    f"DEBUG EXPORT: Extracted CITY from CITY OF FINAL DESTINATION -> {city_val}"
                )
                header_data["ship_city"] = city_val
                header_data["bill_city"] = city_val
            else:
                print(
                    "DEBUG EXPORT: Found 'CITY OF FINAL DESTINATION' but value was empty."
                )

        if "PINCODE OF FINAL DESTINATION" in row_text:
            pin_val = get_value_after_keyword(row_list, "PINCODE OF FINAL DESTINATION")
            if pin_val:
                print(
                    f"DEBUG EXPORT: Extracted PINCODE from PINCODE OF FINAL DESTINATION -> {pin_val}"
                )
                header_data["ship_pincode"] = pin_val
                header_data["bill_pincode"] = pin_val
            else:
                print(
                    "DEBUG EXPORT: Found 'PINCODE OF FINAL DESTINATION' but value was empty."
                )

        # Address Extraction
        if "INVOICE ADDRESS" in row_text:
            header_data["bill_address"] = get_value_after_keyword(
                row_list, "INVOICE ADDRESS"
            )

        if "DELIVERY ADDRESS" in row_text:
            ship_addr = get_value_after_keyword(row_list, "DELIVERY ADDRESS")
            header_data["ship_address"] = ship_addr
            if ship_addr:
                pin, city = extract_pincode_and_city(ship_addr)
                print(
                    f"DEBUG EXPORT: Extracted from DELIVERY ADDRESS -> Pincode: '{pin}', City: '{city}'"
                )

                if not header_data.get("ship_pincode"):
                    if pin:
                        print(
                            f"DEBUG EXPORT: Fallback applying Delivery Address Pincode -> {pin}"
                        )
                        header_data["ship_pincode"] = pin
                else:
                    print(
                        f"DEBUG EXPORT: Skipping Delivery Address Pincode fallback because already set -> {header_data.get('ship_pincode')}"
                    )

                if not header_data.get("ship_city"):
                    # Fallback city to country if city extraction fails
                    fallback_city = city if city else header_data.get("ship_country")
                    print(
                        f"DEBUG EXPORT: Fallback applying Delivery Address City -> {fallback_city}"
                    )
                    header_data["ship_city"] = fallback_city
                else:
                    print(
                        f"DEBUG EXPORT: Skipping Delivery Address City fallback because already set -> {header_data.get('ship_city')}"
                    )

        # Contact Exclusions
        if "PHONE" in row_text or "MOB" in row_text or "CONTACT" in row_text:
            phone_val = get_value_after_keyword(
                row_list, "PHONE"
            ) or get_value_after_keyword(row_list, "MOB")

            if phone_val:
                # 🚫 EMAIL FILTER: If it contains '@', it's not a phone number
                if "@" in phone_val:
                    header_data["bill_email"] = phone_val  # Move it to email instead
                else:
                    # 📱 PHONE VALIDATOR: Remove everything except digits and '+'
                    clean_phone = re.sub(r"[^\d+]", "", phone_val)

                    # Exclude company internal numbers
                    if not any(x in clean_phone for x in ["9873776819", "7229032443"]):
                        # Only assign if it actually looks like a phone number (at least 7 digits)
                        if len(re.sub(r"\D", "", clean_phone)) >= 7:
                            header_data["ship_phone"] = phone_val
                            header_data["bill_phone"] = phone_val

    # --- ADDRESS FALLBACKS ---
    if not header_data.get("bill_address") and header_data.get("ship_address"):
        header_data["bill_address"] = header_data.get("ship_address")

    if not header_data.get("bill_city"):
        header_data["bill_city"] = header_data.get("ship_city")

    if not header_data.get("bill_pincode"):
        header_data["bill_pincode"] = header_data.get("ship_pincode")

    # 2. DYNAMIC ITEM COLUMN MAPPING (FUZZY LOGIC)
    item_header_idx = None
    col_map = {}

    for i, row in enumerate(text_matrix):
        row_upper = [cell.upper().strip() for cell in row]

        # Check if row contains a keyword similar to "SKU CODE" or "STYLE NO"
        style_match = process.extractOne(
            "SKU CODE", row_upper, scorer=fuzz.token_set_ratio
        )
        if style_match and style_match[1] > 80:
            item_header_idx = i
            for target, synonyms in COLUMN_SYNONYMS.items():
                for idx, cell in enumerate(row_upper):
                    best_match = process.extractOne(
                        cell, synonyms, scorer=fuzz.token_set_ratio
                    )
                    if best_match and best_match[1] > 85:
                        col_map[target] = idx
                        break
            break

    # 3. EXTRACTION USING FUZZY MAP

    total_courier_value = 0.0
    if item_header_idx is not None:
        for i in range(item_header_idx + 1, len(text_matrix)):
            row_vals = text_matrix[i]
            style_idx = col_map.get("style", 3)
            style_no = str(row_vals[style_idx]).strip()

            row_text = " ".join([str(c) for c in row_vals]).upper()
            if "COURIER" in row_text or "SHIPPING CHARGES" in row_text:
                if total_courier_value == 0.0:  # Only take the first one found
                    for cell in reversed(row_vals):
                        clean_cell = str(cell).strip().upper()
                        if not clean_cell or clean_cell in ["NAT", "NAN"]:
                            continue
                        match = re.search(r"(\d+\.?\d*)", clean_cell)
                        if match:
                            try:
                                total_courier_value = float(match.group(1))
                                print(
                                    f"DEBUG: Found Courier Value: {total_courier_value}"
                                )
                                break
                            except:
                                continue
                continue

            if (
                not style_no
                or style_no.lower() in ["nan", ""]
                or "TOTAL" in style_no.upper()
            ):
                continue

            try:
                # Use regex to extract numbers only (handles € symbols or commas)
                qty_raw = str(row_vals[col_map.get("qty", 6)]).strip()
                qty = int(float(re.sub(r"[^\d.]", "", qty_raw)))

                rate_raw = str(row_vals[col_map.get("rate", 5)]).strip()
                rate = float(re.sub(r"[^\d.]", "", rate_raw.replace(",", "")))

                items.append(
                    {
                        "style_no": style_no,
                        "description": str(row_vals[col_map.get("desc", 2)]).strip(),
                        "hsn": str(row_vals[col_map.get("hsn", 0)]).strip(),
                        "qty": qty,
                        "rate": rate,
                        "amount": qty * rate,
                        "courier_charge": total_courier_value,  # Add courier charge to each item for now
                    }
                )
            except:
                continue

    if total_courier_value > 0 and items:
        items[0]["courier_charge"] = total_courier_value

    return {"header_data": header_data, "items": items}


def format_seconds_to_hms(seconds):
    """
    Converts seconds into a string format: 02h 45m 10s or 45m 10s
    """
    if not seconds:
        return "00m 00s"

    seconds = int(seconds)
    hours = seconds // 3600
    minutes = (seconds % 3600) // 60
    secs = seconds % 60

    if hours > 0:
        return f"{hours:02d}h {minutes:02d}m {secs:02d}s"
    return f"{minutes:02d}m {secs:02d}s"


def send_rm_request_email(worker_name, tasks_payload):
    try:
        # Assuming setup_mail() is your existing helper that configures Flask-Mail
        mail = setup_mail()

        # 1. Define RM Handlers
        recipients = ["inv.ahmd@hairdramacompany.com", "utsav@hairdramacompany.com"]

        subject = f"🚨 Raw Material Request - {worker_name}"

        # 2. Build the HTML Content
        task_sections = ""
        for task in tasks_payload:
            # Build Component Rows for this specific task
            component_rows = ""
            for comp in task["components"]:
                component_rows += f"""
                <tr>
                    <td style="padding:6px; border:1px solid #eee;">{comp['material_sku']}</td>
                    <td style="padding:6px; border:1px solid #eee; text-align:right; font-weight:bold; color:#2563eb;">
                        {comp['total_required']} {comp['uom']}
                    </td>
                </tr>
                """

            # Main Task Block
            task_sections += f"""
            <div style="margin-bottom: 25px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 15px; background-color: #ffffff;">
                <table width="100%">
                    <tr>
                        <td width="70">
                            <img src="{task['image_url']}" width="60" height="60" style="border-radius:6px; object-fit:cover;">
                        </td>
                        <td>
                            <b style="font-size:14px; color:#1e293b;">{task['sku_code']}</b><br>
                            <span style="font-size:12px; color:#64748b;">{task['product_name']}</span><br>
                            <span style="font-size:12px; font-weight:bold;">Assign Qty: {task['qty']}</span>
                        </td>
                    </tr>
                </table>
                <h4 style="margin: 10px 0 5px 0; font-size:12px; color:#475569;">Required Raw Materials:</h4>
                <table style="width:100%; border-collapse: collapse; font-size:11px;">
                    <thead style="background-color: #f8fafc;">
                        <tr>
                            <th style="padding:6px; border:1px solid #eee; text-align:left;">Material SKU</th>
                            <th style="padding:6px; border:1px solid #eee; text-align:right;">Pick Qty</th>
                        </tr>
                    </thead>
                    <tbody>{component_rows}</tbody>
                </table>
            </div>
            """

        html_body = f"""
        <div style="font-family: Arial, sans-serif; background-color: #f1f5f9; padding: 20px;">
            <h2 style="color: #0f172a;">Material Picking List</h2>
            <p>The following tasks have been assigned to <b>{worker_name}</b>. Please issue the materials listed below:</p>
            {task_sections}
            <p style="font-size:12px; color:#94a3b8;">Sent via Production Monitoring System</p>
        </div>
        """

        msg = Message(
            subject=subject,
            recipients=recipients,
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )
        # Send directly using the mail object
        mail.send(msg)
        print("✅ Mail Sent Successfully")
        return True
    except Exception as e:
        print(f"❌ RM Mail failed: {e}")
        return False


#     df.columns = [col.strip() for col in df.columns]

#     # Check for required SKU column
#     if "sku" not in [col.lower() for col in df.columns]:
#         raise ValueError("Missing required column: 'sku'")

#     # Get product model columns for mapping
#     product_columns = [col.key for col in db.inspect(Product).c]
#     column_mapping = _create_column_mapping(df.columns, product_columns)

#     if "sku" not in column_mapping:
#         raise ValueError("Missing 'sku' field matching product model")

#     # Filter relevant columns and remove rows with empty SKUs
#     tags_column = "tags" if "tags" in df.columns else None
#     relevant_columns = list(column_mapping.values())
#     if tags_column:
#         relevant_columns.append(tags_column)

#     df = df[relevant_columns].dropna(subset=[column_mapping["sku"]])

#     return df, column_mapping, tags_column


# def _create_column_mapping(df_columns, product_columns):
#     """Create mapping between DataFrame columns and product model columns."""
#     column_mapping = {}

#     for df_col in df_columns:
#         for model_col in product_columns:
#             if df_col.lower() == model_col.lower():
#                 column_mapping[model_col] = df_col
#                 break

#     return column_mapping


# def _process_products_in_batches(df_data, user_id):
#     """Process products in batches to handle large datasets efficiently."""
#     df, column_mapping, tags_column = df_data

#     BATCH_SIZE = 100
#     total_rows = len(df)
#     processed_count = 0

#     print(f"Processing {total_rows} valid products")

#     for i in range(0, total_rows, BATCH_SIZE):
#         batch_df = df.iloc[i : i + BATCH_SIZE]
#         batch_count = _process_batch(batch_df, column_mapping, tags_column, user_id)
#         processed_count += batch_count

#         print(f"Processed {processed_count}/{total_rows} products")

#     return processed_count


# def _process_batch(batch_df, column_mapping, tags_column, user_id):
#     """Process a single batch of products."""
#     batch_records = batch_df.to_dict("records")
#     upsert_records = []
#     sku_to_tags = {}

#     # Prepare records for upsert
#     for record in batch_records:
#         product_data = _prepare_product_data(record, column_mapping, user_id)
#         upsert_records.append(product_data)

#         # Extract tags for later processing
#         if tags_column and tags_column in record:
#             sku = record.get(column_mapping["sku"])
#             tag_names = _extract_tag_names(record.get(tags_column, ""))
#             if tag_names:
#                 sku_to_tags[sku] = tag_names

#     # Perform upsert
#     if upsert_records:
#         _upsert_products(upsert_records)
#         _process_product_tags(sku_to_tags, user_id)

#     return len(upsert_records)


# def _prepare_product_data(record, column_mapping, user_id):
#     """Prepare individual product data for upsert, skipping empty values."""
#     product_data = {
#         "updated_by": user_id,
#         "created_by": user_id,
#         "created_at": get_ist_now(),
#     }

#     for model_field, df_column in column_mapping.items():
#         value = record.get(df_column)

#         # Skip empty/null values to preserve existing database values
#         if _is_empty_value(value):
#             continue

#         # Special handling for specific fields
#         if model_field == "mrp":
#             try:
#                 product_data[model_field] = float(value)
#             except (ValueError, TypeError):
#                 # Skip invalid MRP values
#                 continue
#         elif model_field in ["barcode", "myntra_style_id"]:
#             product_data[model_field] = clean_barcode(value)
#         else:
#             product_data[model_field] = value

#     return product_data


# def _is_empty_value(value):
#     """Check if a value is considered empty and should be skipped."""
#     if pd.isna(value):
#         return True

#     if value is None:
#         return True

#     str_value = str(value).strip().lower()
#     empty_indicators = ["", "-", "nan", "null", "none", "n/a", "na"]

#     return str_value in empty_indicators


# def _extract_tag_names(tag_string):
#     """Extract and clean tag names from a comma-separated string."""
#     if not tag_string or _is_empty_value(tag_string):
#         return []

#     tag_names = [tag.strip() for tag in str(tag_string).split(",") if tag.strip()]
#     return [tag for tag in tag_names if not _is_empty_value(tag)]


# def _upsert_products(upsert_records):
#     """Perform bulk upsert of product records."""
#     insert_stmt = insert(Product).values(upsert_records)

#     # Create update dictionary excluding SKU and empty fields
#     update_dict = {}
#     for col in insert_stmt.excluded.keys():
#         if col != "sku":  # Don't update the SKU field
#             update_dict[col] = getattr(insert_stmt.excluded, col)

#     update_stmt = insert_stmt.on_conflict_do_update(
#         index_elements=["sku"], set_=update_dict
#     )

#     db.session.execute(update_stmt)
#     db.session.commit()


# def _process_product_tags(sku_to_tags, user_id):
#     """Process and link tags to products."""
#     for sku, tag_names in sku_to_tags.items():
#         product_obj = Product.get_by_sku(sku)
#         if not product_obj:
#             continue

#         _create_and_link_tags(product_obj, tag_names, user_id)


# def _create_and_link_tags(product_obj, tag_names, user_id):
#     """Create tags if they don't exist and link them to the product."""
#     # Get existing tags
#     existing_tags = db.session.query(Tag).filter(Tag.name.in_(tag_names)).all()
#     existing_tag_map = {tag.name: tag for tag in existing_tags}

#     # Create missing tags and link all tags to product
#     for tag_name in tag_names:
#         tag_obj = existing_tag_map.get(tag_name)

#         if not tag_obj:
#             # Create new tag
#             tag_obj = Tag(
#                 name=tag_name,
#                 created_by=user_id,
#                 updated_by=user_id,
#                 created_at=get_ist_now(),
#             )
#             db.session.add(tag_obj)
#             db.session.flush()  # Get tag.id

#         # Check if link already exists to prevent duplicates
#         existing_link = any(link.tag_id == tag_obj.id for link in product_obj.tag_links)

#         if not existing_link:
#             link = ProductTag(product_id=product_obj.id, tag_id=tag_obj.id)
#             db.session.add(link)

#     db.session.commit()


def generate_summary_html(owner_name, buckets):
    """Helper to build a clean HTML table for the email"""
    sections = ""

    titles = {
        "overdue": ("🔴 OVERDUE", "#ffebee", "#c62828"),
        "today": ("🟠 DUE TODAY", "#fff3e0", "#ef6c00"),
        "tomorrow": ("🔵 DUE TOMORROW", "#e3f2fd", "#1565c0"),
    }

    for key, (title, bg, text_color) in titles.items():
        if not buckets[key]:
            continue

        rows = ""
        for t in buckets[key]:
            formatted_date = (
                t.deadline_date.strftime("%d-%m-%Y") if t.deadline_date else "N/A"
            )
            rows += f"""
                <tr>
                    <td style="padding:8px; border:1px solid #ddd;">#{t.project_id}</td>
                    <td style="padding:8px; border:1px solid #ddd;">{t.project_name}</td>
                    <td style="padding:8px; border:1px solid #ddd;">{formatted_date}</td>
                    <td style="padding:8px; border:1px solid #ddd;">{t.status}</td>
                </tr>
            """

        sections += f"""
            <h3 style="color:{text_color}; background:{bg}; padding:10px;">{title}</h3>
            <table style="width:100%; border-collapse: collapse; margin-bottom:20px;">
                <thead>
                    <tr style="background:#f2f2f2;">
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">Ticket-Id</th>
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">Project</th>
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">Deadline</th>
                        <th style="padding:8px; border:1px solid #ddd; text-align:left;">Status</th>
                    </tr>
                </thead>
                <tbody>{rows}</tbody>
            </table>
        """

    return f"""
    <html>
        <body style="font-family: Arial, sans-serif;">
            <h2>Hello {owner_name},</h2>
            <p>Here is your daily task summary for Hairdrama Company:</p>
            {sections}
            <p>Please update the status of these tickets in the portal once completed.</p>
        </body>
    </html>
    """


GST_REGEX = r"\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z0-9]{2}\b"


# ---------------------------------------------------
# SAFE FLOAT
# ---------------------------------------------------


def safe_float(v):

    try:

        if pd.isna(v):
            return None

        v = str(v).replace(",", "").strip()

        if not v:
            return None

        return float(v)

    except:
        return None


# ---------------------------------------------------
# SAFE INT
# ---------------------------------------------------


def safe_int(v):

    try:

        if pd.isna(v):
            return None

        return int(float(v))

    except:
        return None


# ---------------------------------------------------
# NORMALIZE TEXT
# ---------------------------------------------------


def normalize_text(v):

    if pd.isna(v):
        return ""

    return str(v).replace("\xa0", " ").strip()


# ---------------------------------------------------
# CITY / STATE / PINCODE
# ---------------------------------------------------


def extract_city_state_pincode(address_text):

    city = None
    state = None
    pincode = None

    lines = [line.strip() for line in address_text.splitlines() if line.strip()]

    for line in lines:

        # Support both formats:
        #   "Bangalore, Karnataka, 562114"   (comma-separated pincode)
        #   "Bangalore, Karnataka - 562114"  (hyphen before pincode)
        match = re.search(r"([A-Za-z\s]+),\s*([A-Za-z\s]+)[\s,\-]+(\d{6})", line)

        if match:

            city = match.group(1).strip()

            state = match.group(2).strip()

            pincode = match.group(3).strip()

            break

    return city, state, pincode


# ---------------------------------------------------
# MAIN EXTRACT FUNCTION
# ---------------------------------------------------


def extract_swiggy_excel_data(file_url):

    # ---------------------------------------------------
    # DOWNLOAD OR READ FILE
    # ---------------------------------------------------

    if str(file_url).startswith("http://") or str(file_url).startswith("https://"):
        response = requests.get(file_url)
        excel_data = BytesIO(response.content)
    else:
        # Assuming it's a local file path
        with open(file_url, "rb") as f:
            excel_data = BytesIO(f.read())

    # ---------------------------------------------------
    # RAW EXCEL
    # ---------------------------------------------------

    raw_df = pd.read_excel(excel_data, header=None)

    # ---------------------------------------------------
    # FULL TEXT
    # ---------------------------------------------------

    full_text = "\n".join(
        [
            " ".join([normalize_text(cell) for cell in row if normalize_text(cell)])
            for _, row in raw_df.iterrows()
        ]
    )

    print("DEBUG FULL TEXT")
    print(full_text)

    # ---------------------------------------------------
    # PO NUMBER
    # ---------------------------------------------------

    po_number = None

    po_match = re.search(r"PO\s*No\s*[:\-]?\s*([A-Z0-9]+)", full_text, re.I)

    if po_match:

        po_number = po_match.group(1).strip()

    # ---------------------------------------------------
    # PO DATE
    # ---------------------------------------------------

    po_date = None

    date_match = re.search(
        r"PO\s*Date\s*[:\-]?\s*([A-Za-z]{3}\s+\d{1,2},\s+\d{4})", full_text, re.I
    )

    if date_match:

        try:

            po_date = datetime.strptime(date_match.group(1).strip(), "%b %d, %Y").date()

        except:

            po_date = None

    # ---------------------------------------------------
    # TOTAL AMOUNT
    # ---------------------------------------------------

    total_amount = None

    total_match = re.search(r"Grand\s+Total\s*\(INR\)\s*([\d,]+\.\d+)", full_text, re.I)

    if total_match:

        try:

            total_amount = float(total_match.group(1).replace(",", ""))

        except:

            total_amount = None

    # ---------------------------------------------------
    # PHONE
    # ---------------------------------------------------

    ship_phone = None

    all_numbers = re.findall(r"\b[6-9]\d{9}\b", full_text)

    blocked_numbers = ["9067666770"]

    valid_numbers = [num for num in all_numbers if num not in blocked_numbers]

    if valid_numbers:

        ship_phone = valid_numbers[0]

    # ---------------------------------------------------
    # SHIPPING ADDRESS
    # ---------------------------------------------------

    ship_address = None

    address_match = re.search(
        r"Shipping\s+Address(.*?)(?:S\.?\s*No|Item\s*Code)", full_text, re.S | re.I
    )

    if address_match:

        raw_block = address_match.group(1)

        raw_block = re.sub(r"\n+", "\n", raw_block)

        lines = [line.strip() for line in raw_block.splitlines() if line.strip()]

        cleaned_lines = []

        seen = set()

        for line in lines:

            lower_line = line.lower()

            # remove garbage header leftovers
            if lower_line in ["s.", "s", "s.no", "no"]:

                continue

            if line not in seen:

                cleaned_lines.append(line)

                seen.add(line)

        # Stop at lines that begin with metadata tags (GSTIN, PAN, Contact, etc.)
        TRIM_PREFIXES = (
            "gstin",
            "pan",
            "contact",
            "gst no",
            "gst:",
            "cin",
            "email",
            "tel:",
        )

        trimmed_lines = []
        for line in cleaned_lines:
            if any(line.lower().startswith(p) for p in TRIM_PREFIXES):
                break
            trimmed_lines.append(line)

        ship_address = "\n".join(trimmed_lines)

    print("FINAL ADDRESS")
    print(ship_address)

    # ---------------------------------------------------
    # CITY / STATE / PINCODE
    # ---------------------------------------------------

    ship_city = None
    ship_state = None
    ship_pincode = None

    if ship_address:

        (ship_city, ship_state, ship_pincode) = extract_city_state_pincode(ship_address)

    # ---------------------------------------------------
    # GST NUMBER
    # ---------------------------------------------------

    gst_no = None

    if ship_address:

        gst_match = re.search(GST_REGEX, ship_address)

        if gst_match:

            gst_no = gst_match.group(0)

    # ---------------------------------------------------
    # FIND HEADER ROW
    # ---------------------------------------------------

    header_row_index = None

    for idx, row in raw_df.iterrows():

        row_text = " ".join([normalize_text(x).lower() for x in row])

        if "item code" in row_text and "qty" in row_text:

            header_row_index = idx

            break

    if header_row_index is None:

        raise Exception("Could not identify item table header")

    # ---------------------------------------------------
    # READ TABLE
    # ---------------------------------------------------

    excel_data.seek(0)

    df = pd.read_excel(excel_data, header=header_row_index)

    # ---------------------------------------------------
    # NORMALIZE COLUMNS
    # ---------------------------------------------------

    normalized_columns = []

    for col in df.columns:

        col = normalize_text(col).lower()

        col = re.sub(r"\s+", " ", col)

        normalized_columns.append(col)

    df.columns = normalized_columns

    print("DEBUG COLUMNS")
    print(df.columns.tolist())

    # ---------------------------------------------------
    # COLUMN INDEXES
    # ---------------------------------------------------

    unit_base_cost_idx = None
    igst_rate_idx = None
    igst_amount_idx = None

    for idx, col in enumerate(df.columns):

        # unit base cost
        if "unit base cost" in col:

            unit_base_cost_idx = idx

        # igst rate column
        if col == "igst":

            igst_rate_idx = idx

            # next unnamed column = amount
            if idx + 1 < len(df.columns):

                igst_amount_idx = idx + 1

    # ---------------------------------------------------
    # ITEMS
    # ---------------------------------------------------

    items = []

    for _, r in df.iterrows():

        item_code = normalize_text(r.get("item code")).replace(".0", "")

        if not item_code:
            continue

        if item_code.lower() in ["total", "nan"]:
            continue

        # -----------------------------------
        # VALUES
        # -----------------------------------

        unit_base_cost = None

        if unit_base_cost_idx is not None:

            unit_base_cost = safe_float(r.iloc[unit_base_cost_idx])

        igst_rate = 0

        if igst_rate_idx is not None:

            igst_rate = safe_float(r.iloc[igst_rate_idx]) or 0

        igst_amount = None

        if igst_amount_idx is not None:

            igst_amount = safe_float(r.iloc[igst_amount_idx])

        # -----------------------------------
        # GST ADDITION
        # -----------------------------------

        final_unit_cost = unit_base_cost

        if unit_base_cost and igst_rate:

            gst_value = (unit_base_cost * igst_rate) / 100

            final_unit_cost = round(unit_base_cost + gst_value, 3)

        print("BASE:", unit_base_cost, "IGST:", igst_rate, "FINAL:", final_unit_cost)

        # -----------------------------------
        # ITEM
        # -----------------------------------

        item = {
            "item_code": item_code,
            "product_description": normalize_text(r.get("item desc")),
            "hsn_code": normalize_text(r.get("hsn code")),
            "qty": safe_int(r.get("qty")),
            "mrp": safe_float(r.get("mrp")),
            # FINAL COST WITH GST
            "unit_base_cost": final_unit_cost,
            "taxable_value": safe_float(r.get("taxable value (inr)")),
            "gst_percent": igst_rate,
            "gst_amount": igst_amount,
            "total_amount": safe_float(r.get("total (inr)")),
            # SHIPPING
            "ship_address": ship_address,
            "ship_city": ship_city,
            "ship_state": ship_state,
            "ship_pincode": ship_pincode,
            "ship_phone": ship_phone,
            "gst_no": gst_no,
        }

        items.append(item)

    # ---------------------------------------------------
    # RESPONSE
    # ---------------------------------------------------

    return {
        "po_number": po_number,
        "po_date": po_date,
        "vendor_name": "Swiggy",
        "total_amount": total_amount,
        "items": items,
    }


GST_REGEX = r"\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[A-Z0-9]\b"


def clean_text(text):

    if not text:
        return ""

    text = text.replace("\xa0", " ")

    # normalize spaces
    text = re.sub(r"[ \t]+", " ", text)

    # normalize line breaks
    text = re.sub(r"\n+", "\n", text)

    return text.strip()


def extract_swiggy_vinculum_invoice_fields(pdf_path):
    """
    Extract required data from Swiggy Vinculum Invoice PDF
    """

    # ---------------------------------------------------
    # READ PDF
    # ---------------------------------------------------

    reader = PdfReader(pdf_path)

    text = ""

    for page in reader.pages:

        page_text = page.extract_text() or ""

        text += page_text + "\n"

    text = clean_text(text)

    print("FULL PDF TEXT")
    print(text)

    # ---------------------------------------------------
    # EXTERNAL ORDER NO
    # ---------------------------------------------------

    external_order_no = None

    ext_match = re.search(r"Extern\s+Order\s+No\s*:\s*([A-Z0-9]+)", text, re.I)

    if ext_match:

        external_order_no = ext_match.group(1).strip()

    # ---------------------------------------------------
    # ORDER NO
    # ---------------------------------------------------

    order_no = None

    order_match = re.search(r"(?<!Extern\s)Order\s+No\s*:\s*([A-Z0-9]+)", text, re.I)

    if order_match:

        order_no = order_match.group(1).strip()

    # ---------------------------------------------------
    # INVOICE NO
    # ---------------------------------------------------

    invoice_no = None

    invoice_match = re.search(r"Invoice\s+No\s*:\s*([A-Z0-9\/\-]+)", text, re.I)

    if invoice_match:

        invoice_no = invoice_match.group(1).strip()

    # ---------------------------------------------------
    # GRAND TOTAL
    # ---------------------------------------------------

    grand_total = None

    grand_match = re.search(r"Grand\s+Total\s+([0-9,]+\.\d+)", text, re.I)

    if grand_match:

        try:

            grand_total = float(grand_match.group(1).replace(",", ""))

        except:

            grand_total = None

    # ---------------------------------------------------
    # ADDRESS BLOCK
    # ---------------------------------------------------

    billing_address = ""
    shipping_address = ""

    address_match = re.search(
        r"Billing\s+Address\s+Shipping\s+Address(.*?)(?:S\.No|Item\s+Code)",
        text,
        re.S | re.I,
    )

    if address_match:

        full_address_block = address_match.group(1).strip()

        full_address_block = clean_text(full_address_block)

        # ---------------------------------------------------
        # SPLIT DUPLICATE BLOCKS
        # Usually same address repeated twice
        # ---------------------------------------------------

        lines = [x.strip() for x in full_address_block.split("\n") if x.strip()]

        # Split into 2 equal halves if duplicated
        mid = len(lines) // 2

        first_half = lines[:mid]
        second_half = lines[mid:]

        billing_address = "\n".join(first_half)

        shipping_address = "\n".join(second_half)

        # fallback
        if not shipping_address:
            shipping_address = billing_address

    # ---------------------------------------------------
    # GST FROM SHIPPING ADDRESS
    # ---------------------------------------------------

    ship_gstin_number = None

    if shipping_address:

        gst_match = re.search(GST_REGEX, shipping_address)

        if gst_match:

            ship_gstin_number = gst_match.group(0)

    # ---------------------------------------------------
    # CITY / STATE / PINCODE
    # ---------------------------------------------------

    ship_city = None
    ship_state = None
    ship_pincode = None

    if shipping_address:

        city_match = re.search(
            r"([A-Za-z\s]+),\s*([A-Za-z\s]+)-(\d{6})", shipping_address, re.I
        )

        if city_match:

            ship_city = city_match.group(1).strip()

            ship_state = city_match.group(2).strip()

            ship_pincode = city_match.group(3).strip()

    # ---------------------------------------------------
    # FINAL RESPONSE
    # ---------------------------------------------------

    extracted = {
        "external_order_no": external_order_no,
        "order_no": order_no,
        "invoice_no": invoice_no,
        "grand_total": grand_total,
        "billing_address": billing_address,
        "shipping_address": shipping_address,
        "ship_city": ship_city,
        "ship_state": ship_state,
        "ship_pincode": ship_pincode,
        "ship_gst": ship_gstin_number,
        "raw_text": text[:5000],
    }

    print("EXTRACTED DATA")
    print(extracted)

    return extracted


# Content tIcket mail integration../
def social_ticket_created_email(
    ticket,
    created_by_name,
):

    return f"""
    <html>
      <body style="
        font-family: Arial, sans-serif;
        background:#f4f6f9;
        padding:20px;
      ">

        <div style="
          max-width:650px;
          margin:auto;
          background:#ffffff;
          border-radius:10px;
          padding:30px;
          border:1px solid #e5e7eb;
        ">

          <h2 style="
            color:#2563eb;
            margin-bottom:20px;
          ">
            📱 New Content Ticket Assigned
          </h2>

          <table style="
            width:100%;
            border-collapse:collapse;
          ">

            <tr>
              <td style="padding:8px 0;">
                <strong>Ticket Number:</strong>
              </td>

              <td>
                {ticket.ticket_number}
              </td>
            </tr>



            <tr>
              <td style="padding:8px 0;">
                <strong>Subject:</strong>
              </td>

              <td>
                {ticket.subject}
              </td>
            </tr>

            <tr>
              <td style="padding:8px 0;">
                <strong>Ticket Type:</strong>
              </td>

              <td>
                <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:12px;font-weight:bold;background:#ede9fe;color:#6d28d9;">
                  {getattr(ticket, 'ticket_type', 'Content') or 'Content'}
                </span>
                {f'<span style="margin-left:8px;font-size:12px;color:#6b7280;">(Ref: {ticket.reference_ticket.ticket_number if ticket.reference_ticket else f"#{ticket.reference_ticket_id}"})</span>' if ticket.reference_ticket_id else ''}
              </td>
            </tr>

            <tr>
              <td style="padding:8px 0;">
                <strong>Priority:</strong>
              </td>

              <td>
                {ticket.priority}
              </td>
            </tr>

            <tr>
              <td style="padding:8px 0;">
                <strong>Status:</strong>
              </td>

              <td>
                {ticket.status}
              </td>
            </tr>



            <tr>
              <td style="padding:8px 0;">
                <strong>Deadline:</strong>
              </td>

              <td>
                {ticket.deadline_date or "N/A"}
              </td>
            </tr>

            <tr>
              <td style="padding:8px 0;">
                <strong>Created By:</strong>
              </td>

              <td>
                {created_by_name}
              </td>
            </tr>

          </table>

          <hr style="
            margin:25px 0;
            border:none;
            border-top:1px solid #e5e7eb;
          " />

          <h3 style="margin-bottom:10px;">
            📝 Description
          </h3>

          <div style="
            background:#f9fafb;
            padding:15px;
            border-radius:8px;
            line-height:1.6;
            color:#374151;
          ">
            {ticket.description or "No description provided"}
          </div>

          {
            f'''
            <div style="margin-top:20px;">
              <a href="{ticket.source_link}"
                 style="
                    display:inline-block;
                    background:#2563eb;
                    color:white;
                    text-decoration:none;
                    padding:10px 16px;
                    border-radius:8px;
                 ">
                Open Source Link
              </a>
            </div>
            '''
            if ticket.source_link
            else ""
          }

          <p style="
            margin-top:35px;
            color:#6b7280;
            font-size:12px;
          ">
            HairDrama Internal Social Ticketing System
          </p>

        </div>
      </body>
    </html>
    """


def social_ticket_update_email(
    ticket,
    changes,
    updated_by_name,
):

    changes_html = "".join(
        [
            f"""
        <li style="margin-bottom:8px;">
            {change}
        </li>
        """
            for change in changes
        ]
    )

    return f"""
    <html>

      <body style="
        font-family: Arial, sans-serif;
        background:#f3f4f6;
        padding:20px;
      ">

        <div style="
          max-width:650px;
          margin:auto;
          background:white;
          border-radius:10px;
          padding:30px;
          border:1px solid #e5e7eb;
        ">

          <h2 style="
            color:#2563eb;
            margin-bottom:20px;
          ">
            🔄 Social Ticket Updated
          </h2>

          <p>
            <strong>Ticket:</strong>
            {ticket.ticket_number}
          </p>

          <p>
            <strong>Subject:</strong>
            {ticket.subject}
          </p>

          <p>
            <strong>Updated By:</strong>
            {updated_by_name}
          </p>

          <p>
            <strong>Ticket Type:</strong>
            <span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:12px;font-weight:bold;background:#ede9fe;color:#6d28d9;">
              {getattr(ticket, 'ticket_type', 'Content') or 'Content'}
            </span>
          </p>

          <p>
            <strong>Current Status:</strong>
            {ticket.status}
          </p>

          <hr style="
            margin:25px 0;
            border:none;
            border-top:1px solid #e5e7eb;
          " />

          <h3>
            📝 Changes Made
          </h3>

          <ul style="
            line-height:1.7;
            color:#374151;
          ">
            {changes_html}
          </ul>

          <div style="
            margin-top:25px;
            padding:15px;
            background:#f9fafb;
            border-radius:8px;
          ">

            <strong>Description:</strong>

            <p style="
              margin-top:10px;
              color:#4b5563;
              line-height:1.6;
            ">
              {ticket.description or "No description"}
            </p>

          </div>

          <p style="
            margin-top:35px;
            font-size:12px;
            color:#6b7280;
          ">
            HairDrama Internal Social Ticketing System
          </p>

        </div>

      </body>

    </html>
    """


def send_transfer_sent_email_combined(
    app_context, transfer_id, mail_items, updater_email
):
    html_content = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #333;">
        <h2>Transfer #{transfer_id} Dispatched</h2>
        <p>The following items have been sent via Transfer #{transfer_id} by {updater_email}:</p>
        <table border="1" cellpadding="5" cellspacing="0" style="border-collapse: collapse; width: 100%;">
          <tr style="background-color: #f2f2f2;">
            <th>Ticket ID</th>
            <th>SKU</th>
            <th>Sent Qty</th>
            <th>Final Dispatch?</th>
          </tr>
    """
    for tkt_id, sku, qty, is_final in mail_items:
        html_content += f"""
          <tr>
            <td>{tkt_id}</td>
            <td>{sku}</td>
            <td>{qty}</td>
            <td>{'Yes' if is_final else 'No'}</td>
          </tr>
        """
    html_content += """
        </table>
      </body>
    </html>
    """

    recipients = override_recipients or [
        "nagji@hairdramacompany.com",
        "sabina.shaikh@hairdramacompany.com",
        "utsav@hairdramacompany.com",
        "Preksha@hairdramacompany.com",
    ]

    with app_context.app_context():
        send_warehouse_email(
            subject=f"Transfer #{transfer_id} Dispatched from Production",
            recipients=recipients,
            html=html_content,
        )


def send_transfer_receive_email_combined(
    app_context,
    transfer_id,
    mail_items,
    is_final,
    updater_email,
    host_url,
    override_recipients=None,
):
    with app_context.app_context():
        from core.libs.helpers import generate_email_action_token

        token = generate_email_action_token(
            ticket_id=transfer_id,
            action="transfer_unlock",
            email="utsav@hairdramacompany.com",
        )

    # We will point the action url to a new transfer endpoint using host_url
    action_url = f"https://ca-procure-api-prod-v2.calmglacier-0065ac67.centralindia.azurecontainerapps.io/project/transfer/direct-update-status?token={token}"
    ticket_url = "https://procure.hairdrama.in/project-house/Tickets"

    button_text = "Mark as Completed" if is_final else "Unlock Tickets"
    button_color = "#28a745" if is_final else "#f59e0b"
    action_text = (
        "mark these tickets as completed"
        if is_final
        else "unlock these tickets for further production updates"
    )

    table_rows = "".join(
        [
            f"""
            <tr>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">Inventory Increase</td>
                <td style="padding:8px; border:1px solid #ddd;">{item.get('sku', '-')}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">{item.get('bin', '-')}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;"></td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">{item.get('qty', '-')}</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">Misc</td>
                <td style="padding:8px; border:1px solid #ddd; text-align:center;">Increase Inventory</td>
            </tr>
            """
            for item in mail_items
        ]
    )

    html_content = f"""
    <div style="font-family: Arial, sans-serif; color: #333; max-width: 800px; margin: auto;">
        <p>Hi Drashty,</p>
        <p>Production has submitted the following quantities for <b>Transfer #{transfer_id}</b>.</p>
        <p>Please update the received quantities and BIN locations in <b>Vinculum</b>.</p>
        <p style="background: #fdf6b2; border-left: 4px solid #f59e0b; padding: 10px 14px; border-radius: 4px; font-size: 13px; color: #723b13;">
            <b>Vinculum Import Tip:</b> Copy the table below into Vinculum Excel import format. When you click <b>{button_text}</b>, you can enter the generated <b>Vinculum Batch ID</b> (e.g. <code>093edd4a6f58</code>) to link it to this transfer. It is optional &mdash; you can also leave it empty or add it later in the portal.
        </p>
        <p>Once verified, you may <b>{action_text}</b> using the button below:</p>

        <p>
            <a href="{action_url}"
               style="display:inline-block; padding:12px 20px; font-weight:bold;
                      background-color:{button_color}; color:white;
                      text-decoration:none; border-radius:4px;">
                {button_text}
            </a>
        </p>

        <p style="color:#666; font-size:12px; margin-top:20px;">Or manage manually via the portal:</p>
        <p>
            <a href="{ticket_url}"
               style="display:inline-block; padding:10px 18px;
                      background-color:#007bff; color:white;
                      text-decoration:none; border-radius:4px;">
                Open Tickets Portal
            </a>
        </p>

        <br>
        <table style="width:100%; border-collapse:collapse; font-family:sans-serif;">
            <tr style="background-color:#f2f2f2;">
                <th style="padding:8px; border:1px solid #ddd;">Stock adj Mode</th>
                <th style="padding:8px; border:1px solid #ddd;">SKU</th>
                <th style="padding:8px; border:1px solid #ddd;">Adjusted Bin</th>
                <th style="padding:8px; border:1px solid #ddd;">ID</th>
                <th style="padding:8px; border:1px solid #ddd;">Qty</th>
                <th style="padding:8px; border:1px solid #ddd;">Reason</th>
                <th style="padding:8px; border:1px solid #ddd;">Remarks</th>
            </tr>
            {table_rows}
        </table>

        <p style="margin-top:20px;">
            Thanks,<br>
            <b>Tech Team – HDC</b>
        </p>
    </div>
    """

    recipients = override_recipients or [
        "nagji@hairdramacompany.com",
        "sabina.shaikh@hairdramacompany.com",
        "utsav@hairdramacompany.com",
        "Preksha@hairdramacompany.com",
    ]

    send_warehouse_email(
        subject=f"Action Required: Transfer #{transfer_id} Production Submission",
        recipients=recipients,
        html=html_content,
    )


# ---------------------------------------------------------------------------
# Procurement Dashboard Email Templates & Helpers
# ---------------------------------------------------------------------------

PROCUREMENT_KPI_REPORT_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Procurement KPI Summary Report</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      background: #f4f4f5; color: #18181b; font-size: 13px; line-height: 1.5;
    }

    /* Shell */
    .shell { max-width: 680px; margin: 20px auto; background: #fff; border-radius: 8px; overflow: hidden; border: 1px solid #e4e4e7; }

    /* Header */
    .hdr { background: #18181b; padding: 20px 24px; }
    .hdr-brand { font-size: 10px; color: #71717a; font-weight: 500; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 4px; }
    .hdr-title { font-size: 17px; font-weight: 600; color: #fff; margin-bottom: 4px; }
    .hdr-meta  { font-size: 11px; color: #a1a1aa; }

    /* Body */
    .bd { padding: 20px 24px; }

    /* Section header */
    .sec-hdr {
      font-size: 11.5px; font-weight: 700; text-transform: uppercase;
      letter-spacing: .6px; color: #52525b;
      padding-bottom: 8px; border-bottom: 1px solid #e4e4e7; margin-bottom: 14px; margin-top: 10px;
    }

    /* Stat strip */
    .stats { margin-bottom: 16px; }
    .stat-pill {
      display: inline-block; padding: 4px 10px; border-radius: 4px;
      background: #f4f4f5; color: #52525b; margin-right: 6px; margin-bottom: 6px; font-size: 11px; border: 1px solid #e4e4e7;
    }
    .stat-pill b { color: #18181b; }
    .stat-pill.green b { color: #16a34a; }
    .stat-pill.red   b { color: #dc2626; }
    .stat-pill.amber b { color: #d97706; }
    .stat-pill.indigo b { color: #4f46e5; }

    /* KPI row table (email-safe horizontal layout) */
    .kpi-table { width: 100%; border-collapse: separate; border-spacing: 8px 0; margin-bottom: 16px; margin-left: -4px; margin-right: -4px; }
    .kpi-table td { vertical-align: top; width: 33.33%; padding: 0 4px; }
    .kpi-card { border: 1px solid #e4e4e7; border-radius: 6px; padding: 14px 12px; background: #fafafa; height: 100%; }
    .kpi-card.rose   { border-left: 3px solid #f43f5e; }
    .kpi-card.indigo { border-left: 3px solid #6366f1; }
    .kpi-card.amber  { border-left: 3px solid #f59e0b; }
    .kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; color: #94a3b8; margin-bottom: 8px; }
    .kpi-value { font-size: 24px; font-weight: 800; color: #18181b; line-height: 1; margin-bottom: 4px; }
    .kpi-value.red    { color: #dc2626; }
    .kpi-value.indigo { color: #4338ca; }
    .kpi-sub  { font-size: 10.5px; color: #71717a; }

    /* Divider */
    .divider { border: none; border-top: 1px solid #e4e4e7; margin: 24px 0; }

    /* Footer */
    .ftr { background: #fafafa; border-top: 1px solid #e4e4e7; padding: 16px 24px; text-align: center; font-size: 10.5px; color: #a1a1aa; }
    .ftr a { color: #6366f1; }

    /* Mobile */
    @media (max-width: 500px) {
      .shell { margin: 0; border-radius: 0; border: none; }
      .hdr, .bd { padding: 16px; }
      .kpi-table, .kpi-table tr, .kpi-table td { display: block; width: 100%; margin: 0; padding: 0; }
      .kpi-card { margin-bottom: 12px; }
    }

    /* Week tag — marks period-scoped KPIs */
    .wk { display: inline-block; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; color: #6366f1; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 3px; padding: 0px 5px; vertical-align: middle; margin-left: 3px; line-height: 16px; }

    /* Blink-alert for critical numbers */
    @keyframes blink-red { 0%,100%{color:#dc2626;} 50%{color:#fca5a5;} }
    .blink-alert { animation: blink-red 1.4s ease-in-out infinite; font-weight: 800; }
  </style>
</head>
<body>
<div class="shell">

  <!-- ══ HEADER ══════════════════════════════════════════════════ -->
  <div class="hdr">
    <div class="hdr-brand">Hair Drama Company · Internal</div>
    <div class="hdr-title">📋 Operations Report (KPI Summary)</div>
    <div class="hdr-meta">{{ period }}</div>
  </div>

  <div class="bd">

    <!-- ════════════════════════════════════════════════════════════
         SECTION 1: PR → PO
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">PR → PO</div>

    <!-- Stats -->
    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Raised <b>{{ pr_raised }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Released <b>{{ pr_closed }}/{{ pr_raised }}</b></span>
      <span class="stat-pill amber">Pending <b>{{ pending_prs | length }}</b></span>
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Crossed 48H SLA <b>{{ pr_crossed_count }}/{{ pr_raised }}</b></span>
      {% if pr_overall_avg and pr_overall_avg != 'N/A' %}
      <span class="stat-pill indigo" style="border-bottom:2px solid #6366f1;">Avg End-to-End <b>{{ pr_overall_avg }}</b></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 2: PO ANALYTICS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">PO Analytics <span style="font-size:11.5px; font-weight:normal; color:#71717a;">(FG/RM/PM/JW only)</span><span style="float:right; font-size:9.5px; font-weight:600; color:#6366f1; letter-spacing:.3px;">↻ Last 7 days</span></div>

    <div class="stats">
      <span class="stat-pill">Released POs <b>{{ po_analytics.released_po }}</b></span>
      <span class="stat-pill indigo">PO Amount <b>₹{{ po_analytics.total_amount_formatted }}</b></span>
      <span class="stat-pill indigo">PO Values ≥ ₹1L <b>{{ po_analytics.high_value_pos_count }}</b><br><small style="font-size:9px; color:#71717a;">₹{{ po_analytics.high_value_pos_amount_formatted }}</small></span>
      <span class="stat-pill amber">Total SKUs Ordered <b>{{ po_analytics.total_skus }}</b></span>
      <span class="stat-pill">Single Vendor SKUs <b>{{ po_analytics.single_vendor_skus_ratio }}</b></span>
      <span class="stat-pill {{ 'red' if po_analytics.cost_increased_skus.vs_previous.count > 0 else '' }}">Price ↑ vs Prev PO <b>{{ po_analytics.cost_increased_skus.vs_previous.count }} SKUs</b><br><small style="font-size:9px; color:#71717a;">₹{{ po_analytics.cost_increased_skus.vs_previous.total_amount_formatted }}</small></span>
      <span class="stat-pill {{ 'red' if po_analytics.cost_increased_skus.vs_lowest.count > 0 else '' }}">Price ↑ vs Lowest Ever <b>{{ po_analytics.cost_increased_skus.vs_lowest.count }} SKUs</b><br><small style="font-size:9px; color:#71717a;">₹{{ po_analytics.cost_increased_skus.vs_lowest.total_amount_formatted }}</small></span>
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 3: OVERDUE PO
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Overdue PO</div>

    <div class="stats">
      <span class="stat-pill {{ 'red' if overdue_po_summary.count > 0 else '' }}">Total <b class="{{ 'blink-alert' if overdue_po_summary.count > 0 else '' }}">{{ overdue_po_summary.count }}</b></span>
      <span class="stat-pill red">Highest Overdue <b>{{ overdue_po_summary.highest_overdue }}</b></span>
      {% if overdue_po_summary.advance_paid.count > 0 %}
      <span class="stat-pill amber">Adv. Paid at Risk <b>{{ overdue_po_summary.advance_paid.count }}</b><br><small style="font-size:9px; color:#71717a;">₹{{ overdue_po_summary.advance_paid.total_amount_formatted }} · Highest {{ overdue_po_summary.advance_paid.highest_overdue }}</small></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 4: PARCEL RECIEVED
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Parcel Recieved</div>

    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Inward <b>{{ ge_inward }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Closed <b>{{ ge_closed }}/{{ ge_inward }}</b></span>
      <span class="stat-pill amber">Pending <b>{{ pending_ges | length }}</b></span>
      <span class="stat-pill amber" style="border-bottom:2px solid #6366f1;">Purchase Booking Pending <b>{{ ge_pb_pending }}/{{ ge_inward }}</b></span>
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Crossed 48H SLA <b>{{ ge_crossed_count }}/{{ ge_inward }}</b></span>
      {% if ge_overall_avg and ge_overall_avg != 'N/A' %}
      <span class="stat-pill indigo" style="border-bottom:2px solid #6366f1;">Avg End-to-End <b>{{ ge_overall_avg }}</b></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 5: BULK TICKETS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Bulk Tickets</div>

    {% set bt_raised = bulk_tickets.ahmedabad.new_raised + bulk_tickets.delhi.new_raised %}
    {% set bt_closed = bulk_tickets.ahmedabad.closed + bulk_tickets.delhi.closed %}
    {% set bt_open = bulk_tickets.ahmedabad.main_total + bulk_tickets.delhi.main_total %}
    {% set bt_overdue_open = bulk_tickets.ahmedabad.overdue_open + bulk_tickets.delhi.overdue_open %}
    {% set bt_overdue_closed = bulk_tickets.ahmedabad.overdue_closed + bulk_tickets.delhi.overdue_closed %}

    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Raised <b>{{ bt_raised }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Closed <b>{{ bt_closed }}/{{ bt_raised }}</b></span>
      <span class="stat-pill indigo">Currently Open <b>{{ bt_open }}</b></span>
      <span class="stat-pill {{ 'red' if bt_overdue_open > 0 else '' }}">Overdue (Open) <b>{{ bt_overdue_open }}</b></span>
      <span class="stat-pill {{ 'amber' if bt_overdue_closed > 0 else '' }}" style="border-bottom:2px solid #6366f1;">Overdue (Closed) <b>{{ bt_overdue_closed }}</b></span>
      {% set bt_ho_open  = [bulk_tickets.ahmedabad.highest_overdue_open_days,  bulk_tickets.delhi.highest_overdue_open_days]  | max %}
      {% set bt_ho_closed = [bulk_tickets.ahmedabad.highest_overdue_closed_days, bulk_tickets.delhi.highest_overdue_closed_days] | max %}
      {% if bt_ho_open > 0 %}
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Highest Overdue (Open) <b>{{ bt_ho_open }}d</b></span>
      {% endif %}
      {% if bt_ho_closed > 0 %}
      <span class="stat-pill amber" style="border-bottom:2px solid #6366f1;">Highest Overdue (Closed) <b>{{ bt_ho_closed }}d</b></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 6: CONTENT TICKETS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Content Tickets</div>

    {% set ct_open = content_tickets.main_total %}

    <!-- Stats -->
    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Raised <b>{{ content_tickets.new_raised }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Closed <b>{{ content_tickets.closed }}/{{ content_tickets.new_raised }}</b></span>
      <span class="stat-pill indigo">Open <b>{{ ct_open }}</b></span>
      <span class="stat-pill {{ 'red' if content_tickets.overdue_open > 0 else '' }}">Overdue (Open) <b>{{ content_tickets.overdue_open }}</b></span>
      <span class="stat-pill {{ 'amber' if content_tickets.overdue_closed > 0 else '' }}" style="border-bottom:2px solid #6366f1;">Overdue (Closed) <b>{{ content_tickets.overdue_closed }}</b></span>
      {% if content_tickets.highest_overdue_open_days > 0 %}
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Highest Overdue (Open) <b>{{ content_tickets.highest_overdue_open_days }}d</b></span>
      {% endif %}
      {% if content_tickets.highest_overdue_closed_days > 0 %}
      <span class="stat-pill amber" style="border-bottom:2px solid #6366f1;">Highest Overdue (Closed) <b>{{ content_tickets.highest_overdue_closed_days }}d</b></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 7: QC FAILED
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">QC Failed &ge;5% <span style="float:right; font-size:9.5px; font-weight:600; color:#6366f1; letter-spacing:.3px;">&#x21BB; Last 7 days</span></div>

    <div class="stats">
      <span class="stat-pill">Received for QC <b>{{ qc_kpis.parcel_received }}</b></span>
      <span class="stat-pill {{ 'red' if qc_kpis.qc_failed > 0 else '' }}">QC Failed <b>{{ qc_kpis.qc_failed }}</b><br><small style="font-size:9px; color:#71717a;">{{ qc_kpis.qc_failed_qty }} units failed / {{ qc_kpis.qc_received_qty }} received</small></span>
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 8: PRODUCTION INSIGHTS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Production Insights <span style="float:right; font-size:9.5px; font-weight:600; color:#6366f1; letter-spacing:.3px;">&#x21BB; Last 7 days</span></div>

    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">
        BOM vs Actuals &ge;5%
        <b>{{ production_insights.sku_variance_count }} SKU{{ 's' if production_insights.sku_variance_count != 1 else '' }}</b>
        {% if production_insights.sku_variance_count > 0 and production_insights.highest_variance_pct > 0 %}
        <br><small style="font-size:9px; color:#71717a;">
          Highest: {{ '+' if production_insights.highest_variance_is_over else '-' }}{{ production_insights.highest_variance_pct }}%
          {{ 'over-consumed' if production_insights.highest_variance_is_over else 'under-consumed' }}
        </small>
        {% endif %}
      </span>
      {% if production_insights.unresolved_total > 0 %}
      <span class="stat-pill amber">Unresolved <b>{{ production_insights.unresolved_total }}</b><br><small style="font-size:9px; color:#71717a;">all-time pending</small></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 9: PENDENCY SUMMARY
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Order Pendency Summary</div>

    <div class="stats">
      {% if pendency_kpis.priority_qty > 0 %}
      <span class="stat-pill amber">Priority Qty <b>{{ pendency_kpis.priority_qty }}</b></span>
      {% endif %}
      {% if pendency_kpis.days_gt_45 > 0 %}
      <span class="stat-pill red">&gt; 45 days <b>{{ pendency_kpis.days_gt_45 }}</b></span>
      {% endif %}
      {% if pendency_kpis.days_21_45 > 0 %}
      <span class="stat-pill amber">21–45 days <b>{{ pendency_kpis.days_21_45 }}</b></span>
      {% endif %}
      {% if pendency_kpis.days_11_20 > 0 %}
      <span class="stat-pill">11–20 days <b>{{ pendency_kpis.days_11_20 }}</b></span>
      {% endif %}
      {% if pendency_kpis.days_5_10 > 0 %}
      <span class="stat-pill">5–10 days <b>{{ pendency_kpis.days_5_10 }}</b></span>
      {% endif %}
      {% if pendency_kpis.days_lt_5 > 0 %}
      <span class="stat-pill">&lt; 5 days <b>{{ pendency_kpis.days_lt_5 }}</b></span>
      {% endif %}
      {% if pendency_kpis.grand_total > 0 %}
      <span class="stat-pill indigo">Grand Total <b>{{ pendency_kpis.grand_total }}</b></span>
      {% endif %}
      {% if pendency_kpis.available_qty > 0 %}
      <span class="stat-pill">Vinculum Qty <b>{{ pendency_kpis.available_qty }}</b></span>
      {% endif %}
      {% if pendency_kpis.gap_qty > 0 %}
      <span class="stat-pill red">Gap Qty <b>{{ pendency_kpis.gap_qty }}</b></span>
      {% endif %}
      {% if pendency_kpis.total_pendency_ticket_qty > 0 or pendency_kpis.total_pendency_completed_qty > 0 %}
      <span class="stat-pill">Pendency Tickets <b>{{ pendency_kpis.total_pendency_completed_qty }} / {{ pendency_kpis.total_pendency_ticket_qty }}</b></span>
      {% endif %}
      {% if pendency_kpis.total_inventory_ticket_qty > 0 or pendency_kpis.total_inventory_completed_qty > 0 %}
      <span class="stat-pill">Inventory Tickets <b>{{ pendency_kpis.total_inventory_completed_qty }} / {{ pendency_kpis.total_inventory_ticket_qty }}</b></span>
      {% endif %}
    </div>

  </div>

  <!-- ══ FOOTER ══════════════════════════════════════════════════ -->
  <div class="ftr">
    Hair Drama Company · Operations Report<br/>
    <a href="mailto:vivek.pawar@hairdramacompany.com">vivek.pawar</a>
    &amp; <a href="mailto:priyanka@hairdramacompany.com">priyanka</a>
    · Auto-report · Do not reply
  </div>

</div>
</body>
</html>
"""

PROCUREMENT_DETAILED_REPORT_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Procurement Detailed Report</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      background: #f4f4f5; color: #18181b; font-size: 13px; line-height: 1.5;
    }

    /* Shell */
    .shell { max-width: 680px; margin: 20px auto; background: #fff; border-radius: 8px; overflow: hidden; border: 1px solid #e4e4e7; }

    /* Header */
    .hdr { background: #18181b; padding: 20px 24px; }
    .hdr-brand { font-size: 10px; color: #71717a; font-weight: 500; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 4px; }
    .hdr-title { font-size: 17px; font-weight: 600; color: #fff; margin-bottom: 4px; }
    .hdr-meta  { font-size: 11px; color: #a1a1aa; }

    /* Body */
    .bd { padding: 20px 24px; }

    /* Section header */
    .sec-hdr {
      font-size: 11.5px; font-weight: 700; text-transform: uppercase;
      letter-spacing: .6px; color: #52525b;
      padding-bottom: 8px; border-bottom: 1px solid #e4e4e7; margin-bottom: 14px; margin-top: 10px;
    }
    .sec-hdr a { color: #6366f1; font-size: 10px; font-weight: 600; text-decoration: none; float: right; }

    .sub-hdr {
      font-size: 11.5px; font-weight: 600; color: #3f3f46; margin: 16px 0 8px 0; background: #f4f4f5; padding: 8px 12px; border-radius: 6px; border-left: 3px solid #6366f1;
    }
    .sub-hdr.alert {
      border-left: 3px solid #fca5a5; background: #fef2f2; color: #991b1b;
    }

    /* Stat strip */
    .stats { margin-bottom: 16px; }
    .stat-pill {
      display: inline-block; padding: 4px 10px; border-radius: 4px;
      background: #f4f4f5; color: #52525b; margin-right: 6px; margin-bottom: 6px; font-size: 11px; border: 1px solid #e4e4e7;
    }
    .stat-pill b { color: #18181b; }
    .stat-pill.green b { color: #16a34a; }
    .stat-pill.red   b { color: #dc2626; }
    .stat-pill.amber b { color: #d97706; }
    .stat-pill.indigo b { color: #4f46e5; }

    /* Data table wrapper for responsiveness */
    .table-wrapper {
      width: 100%;
      overflow-x: auto;
      overflow-y: auto;
      max-height: 360px; /* ~10 rows */
      -webkit-overflow-scrolling: touch;
      margin-bottom: 16px;
      border: 1px solid #e4e4e7;
      border-radius: 6px;
    }

    /* Data table */
    .dt { width: 100%; border-collapse: collapse; font-size: 11.5px; background: #fff; min-width: 500px; }
    .dt thead { position: sticky; top: 0; z-index: 1; }
    .dt th {
      padding: 8px 10px; text-align: left; font-size: 9.5px; font-weight: 700;
      text-transform: uppercase; letter-spacing: .5px; color: #71717a;
      background: #fafafa; border-bottom: 1px solid #e4e4e7; white-space: nowrap;
    }
    .dt td { padding: 8px 10px; border-bottom: 1px solid #f4f4f5; vertical-align: middle; color: #27272a; }
    .dt tr:last-child td { border-bottom: none; }
    .dt tr.ov { background: #fff7f7; }
    .dt tr.adv { background: #fffbeb; }
    .dt td.bold { font-weight: 700; }
    .dt td.muted { color: #a1a1aa; font-style: italic; text-align: center; }
    .dt td.right { text-align: right; }
    .dt td.rose { color: #b91c1c; font-weight: 700; }
    .dt td.amber-t { color: #d97706; font-weight: 700; }
    .dt td.indigo-t { color: #4338ca; font-weight: 700; }

    /* Tags */
    .tag {
      display: inline-block; padding: 2px 7px; border-radius: 4px;
      font-size: 10px; font-weight: 600; white-space: nowrap;
    }
    .tag-red    { background: #fef2f2; color: #b91c1c; }
    .tag-amber  { background: #fffbeb; color: #92400e; }
    .tag-blue   { background: #eff6ff; color: #1d4ed8; }
    .tag-slate  { background: #f1f5f9; color: #475569; }
    .tag-green  { background: #f0fdf4; color: #15803d; }
    .tag-indigo { background: #eef2ff; color: #4338ca; }

    /* Bottleneck card */
    .bn { background: #fafafa; border: 1px solid #e4e4e7; border-left: 3px solid #6366f1; border-radius: 6px; padding: 12px 14px; font-size: 11.5px; margin-top: 14px; margin-bottom: 14px; }
    .bn-lbl { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #94a3b8; margin-bottom: 4px; }
    .bn-stage { font-weight: 700; color: #18181b; }
    .bn-time  { color: #6366f1; font-weight: 700; }

    /* KPI row table (email-safe horizontal layout) */
    .kpi-table { width: 100%; border-collapse: separate; border-spacing: 8px 0; margin-bottom: 16px; margin-left: -4px; margin-right: -4px; }
    .kpi-table td { vertical-align: top; width: 33.33%; padding: 0 4px; }
    .kpi-card { border: 1px solid #e4e4e7; border-radius: 6px; padding: 14px 12px; background: #fafafa; height: 100%; }
    .kpi-card.rose   { border-left: 3px solid #f43f5e; }
    .kpi-card.amber  { border-left: 3px solid #f59e0b; }
    .kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; color: #94a3b8; margin-bottom: 8px; }
    .kpi-value { font-size: 24px; font-weight: 800; color: #18181b; line-height: 1; margin-bottom: 4px; }
    .kpi-value.red    { color: #dc2626; }
    .kpi-value.indigo { color: #4338ca; }
    .kpi-sub  { font-size: 10.5px; color: #71717a; }
    .kpi-link { font-size: 10.5px; color: #6366f1; font-weight: 600; text-decoration: none; display: inline-block; margin-top: 4px; }

    /* Divider */
    .divider { border: none; border-top: 1px solid #e4e4e7; margin: 24px 0; }

    /* All clear */
    .all-clear { font-size: 12px; color: #16a34a; padding: 12px; font-weight: 500; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; margin-bottom: 16px; }

    /* Link */
    .lnk { color: #6366f1; font-size: 10.5px; font-weight: 600; text-decoration: none; white-space: nowrap; }

    /* Footer */
    .ftr { background: #fafafa; border-top: 1px solid #e4e4e7; padding: 16px 24px; text-align: center; font-size: 10.5px; color: #a1a1aa; }
    .ftr a { color: #6366f1; }

    /* Mobile */
    @media (max-width: 500px) {
      .shell { margin: 0; border-radius: 0; border: none; }
      .hdr, .bd { padding: 16px; }
      .dt th, .dt td { padding: 6px 8px; font-size: 11px; }
      .kpi-table, .kpi-table tr, .kpi-table td { display: block; width: 100%; margin: 0; padding: 0; }
      .kpi-card { margin-bottom: 12px; }
      .hide-sm { display: none !important; }
    }

    /* Week tag — marks period-scoped KPIs */
    .wk { display: inline-block; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; color: #6366f1; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 3px; padding: 0px 5px; vertical-align: middle; margin-left: 3px; line-height: 16px; }

    /* Blink-alert for critical numbers */
    @keyframes blink-red { 0%,100%{color:#dc2626;} 50%{color:#fca5a5;} }
    .blink-alert { animation: blink-red 1.4s ease-in-out infinite; font-weight: 800; }
  </style>
</head>
<body>
<div class="shell">

  <!-- ══ HEADER ══════════════════════════════════════════════════ -->
  <div class="hdr">
    <div class="hdr-brand">Hair Drama Company · Internal</div>
    <div class="hdr-title">📋 Operations Report</div>
    <div class="hdr-meta">{{ period }}</div>
  </div>

  <div class="bd">

    <!-- ════════════════════════════════════════════════════════════
         SECTION 1: PR → PO
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      PR → PO
      <a href="{{ app_base_url }}/dashboard/procurement">View Dashboard →</a>
    </div>

    <!-- Stats -->
    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Raised <b>{{ pr_raised }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Released <b>{{ pr_closed }}/{{ pr_raised }}</b></span>
      <span class="stat-pill amber">Pending <b>{{ pending_prs | length }}</b></span>
      {% if pr_overall_avg and pr_overall_avg != 'N/A' %}
      <span class="stat-pill indigo" style="border-bottom:2px solid #6366f1;">Avg End-to-End <b>{{ pr_overall_avg }}</b></span>
      {% endif %}
    </div>

    <!-- ⚠️ Overdue PRs -->
    {% set overdue_prs = pending_prs | selectattr("crossed_48h") | list %}
    {% if overdue_prs %}
    <div class="sub-hdr alert">⚠️ {{ overdue_prs | length }} PR{{ 's' if overdue_prs | length != 1 else '' }} Crossed 48H — Action Required</div>
    <div class="table-wrapper">
      <table class="dt">
        <thead><tr>
          <th>PR #</th><th>Stuck At</th><th class="hide-sm">Since</th>
          <th>Total Time</th><th>Owner</th><th></th>
        </tr></thead>
        <tbody>
          {% for pr in overdue_prs %}
          <tr class="ov">
            <td class="bold">{{ pr.pr_id }}</td>
            <td>{{ pr.current_stage }}</td>
            <td class="hide-sm">{{ pr.created_date }}</td>
            <td><span class="tag tag-red">{{ pr.total_time }}</span></td>
            <td><span class="tag tag-slate">{{ pr.responsible }}</span></td>
            <td><a class="lnk" href="{{ app_base_url }}/procurement/prs?id={{ pr.pr_id }}">Open →</a></td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
    {% endif %}

    <!-- Pending PRs within SLA -->
    {% set normal_prs = pending_prs | rejectattr("crossed_48h") | list %}
    {% if normal_prs %}
    <div class="sub-hdr">📋 {{ normal_prs | length }} Pending PR{{ 's' if normal_prs | length != 1 else '' }}</div>
    <div class="table-wrapper">
      <table class="dt">
        <thead><tr>
          <th>PR #</th><th>Stuck At</th><th class="hide-sm">Since</th>
          <th>Time in Stage</th><th>Owner</th><th></th>
        </tr></thead>
        <tbody>
          {% for pr in normal_prs %}
          <tr>
            <td class="bold">{{ pr.pr_id }}</td>
            <td>{{ pr.current_stage }}</td>
            <td class="hide-sm">{{ pr.created_date }}</td>
            <td><span class="tag tag-amber">{{ pr.time_in_stage }}</span></td>
            <td><span class="tag tag-slate">{{ pr.responsible }}</span></td>
            <td><a class="lnk" href="{{ app_base_url }}/procurement/prs?id={{ pr.pr_id }}">Open →</a></td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
    {% endif %}

    {% if not pending_prs %}
    <div class="all-clear">✅ No pending PRs — all clear!</div>
    {% endif %}

    <!-- Bottleneck -->
    {% if pr_bottleneck %}
    <div class="bn">
      <div class="bn-lbl">🔍 Period Bottleneck</div>
      <span class="bn-stage">{{ pr_bottleneck.stage_name }}</span>
      &nbsp;·&nbsp;<span class="bn-time">{{ pr_bottleneck.avg_time }}</span> avg
      &nbsp;·&nbsp;<span class="tag tag-slate">{{ pr_bottleneck.actionable_person }}</span>
    </div>
    {% endif %}

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 2: PO ANALYTICS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      PO Analytics <span style="font-size:11.5px; font-weight:normal; color:#71717a;">(FG/RM/PM/JW only)</span><span style="float:right; font-size:9.5px; font-weight:600; color:#6366f1; letter-spacing:.3px;">↻ Last 7 days</span>
      <a href="{{ app_base_url }}/dashboard/procurement">View Dashboard →</a>
    </div>

    <div class="stats">
      <span class="stat-pill">Released POs <b>{{ po_analytics.released_po }}</b></span>
      <span class="stat-pill indigo">PO Amount <b>₹{{ po_analytics.total_amount_formatted }}</b></span>
      <span class="stat-pill indigo">PO Values ≥ ₹1L <b>{{ po_analytics.high_value_pos_count }}</b><br><small style="font-size:9px; color:#71717a;">₹{{ po_analytics.high_value_pos_amount_formatted }}</small></span>
      <span class="stat-pill amber">Total SKUs Ordered <b>{{ po_analytics.total_skus }}</b></span>
      <span class="stat-pill">Single Vendor SKUs <b>{{ po_analytics.single_vendor_skus_ratio }}</b></span>
      <span class="stat-pill {{ 'red' if po_analytics.cost_increased_skus.vs_previous.count > 0 else '' }}">Price ↑ vs Prev PO <b>{{ po_analytics.cost_increased_skus.vs_previous.count }} SKUs</b><br><small style="font-size:9px; color:#71717a;">₹{{ po_analytics.cost_increased_skus.vs_previous.total_amount_formatted }}</small></span>
      <span class="stat-pill {{ 'red' if po_analytics.cost_increased_skus.vs_lowest.count > 0 else '' }}">Price ↑ vs Lowest Ever <b>{{ po_analytics.cost_increased_skus.vs_lowest.count }} SKUs</b><br><small style="font-size:9px; color:#71717a;">₹{{ po_analytics.cost_increased_skus.vs_lowest.total_amount_formatted }}</small></span>
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 3: OVERDUE PO
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      Overdue PO
      <a href="{{ app_base_url }}/procurement/open-purchase-order">View All →</a>
    </div>

    <div class="stats">
      <span class="stat-pill {{ 'red' if overdue_po_summary.count > 0 else '' }}">Total <b class="{{ 'blink-alert' if overdue_po_summary.count > 0 else '' }}">{{ overdue_po_summary.count }}</b></span>
      <span class="stat-pill red">Highest Overdue <b>{{ overdue_po_summary.highest_overdue }}</b></span>
      {% if overdue_po_summary.advance_paid.count > 0 %}
      <span class="stat-pill amber">Adv. Paid at Risk <b>{{ overdue_po_summary.advance_paid.count }}</b><br><small style="font-size:9px; color:#71717a;">₹{{ overdue_po_summary.advance_paid.total_amount_formatted }} · Highest {{ overdue_po_summary.advance_paid.highest_overdue }}</small></span>
      {% endif %}
    </div>

    {% if overdue_po_summary['items'] %}
    <div class="sub-hdr alert" style="margin-top:12px;">⚠️ Top Overdue Purchase Orders</div>
    <div class="table-wrapper">
      <table class="dt">
        <thead><tr>
          <th>PO #</th><th>Vendor</th><th class="hide-sm">Due Date</th>
          <th>Overdue</th><th>Total Value</th><th></th>
        </tr></thead>
        <tbody>
          {% for po in overdue_po_summary['items'][:15] %}
          <tr class="ov">
            <td class="bold">{{ po.order_number }}</td>
            <td>{{ po.party_name }}</td>
            <td class="hide-sm">{{ po.due_on }}</td>
            <td><span class="tag tag-red">{{ po.overdue }}</span></td>
            <td>₹{{ po.total_value_formatted }}</td>
            <td><a class="lnk" href="{{ app_base_url }}/procurement/open-purchase-order?po={{ po.order_number }}">Open →</a></td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
    {% endif %}

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 4: PARCEL RECIEVED
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">Parcel Recieved</div>

    <!-- Stats -->
    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Inward <b>{{ ge_inward }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Closed <b>{{ ge_closed }}/{{ ge_inward }}</b></span>
      <span class="stat-pill amber">Pending <b>{{ pending_ges | length }}</b></span>
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Crossed 48H SLA <b>{{ ge_crossed_count }}/{{ ge_inward }}</b></span>
      {% if ge_overall_avg and ge_overall_avg != 'N/A' %}
      <span class="stat-pill indigo" style="border-bottom:2px solid #6366f1;">Avg End-to-End <b>{{ ge_overall_avg }}</b></span>
      {% endif %}
    </div>

    <!-- ⚠️ Overdue Gate Entries -->
    {% set overdue_ges = pending_ges | selectattr("crossed_48h") | list %}
    {% if overdue_ges %}
    <div class="sub-hdr alert">⚠️ {{ overdue_ges | length }} Gate Entr{{ 'ies' if overdue_ges | length != 1 else 'y' }} Crossed 48H — Action Required</div>
    <div class="table-wrapper">
      <table class="dt">
        <thead><tr>
          <th>GE #</th><th>Vendor</th><th>Status</th>
          <th class="hide-sm">In Since</th><th>Total</th><th>Owner</th>
        </tr></thead>
        <tbody>
          {% for ge in overdue_ges %}
          <tr class="ov">
            <td class="bold">{{ ge.gate_entry_no }}</td>
            <td>{{ ge.vendor_name }}</td>
            <td><span class="tag tag-red">{{ ge.current_status }}</span></td>
            <td class="hide-sm">{{ ge.in_since }}</td>
            <td><span class="tag tag-red">{{ ge.total_time }}</span></td>
            <td><span class="tag tag-slate">{{ ge.responsible }}</span></td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
    {% endif %}

    <!-- Pending GEs within SLA -->
    {% set normal_ges = pending_ges | rejectattr("crossed_48h") | list %}
    {% if normal_ges %}
    <div class="sub-hdr">📥 {{ normal_ges | length }} Pending GE{{ 's' if normal_ges | length != 1 else '' }}</div>
    <div class="table-wrapper">
      <table class="dt">
        <thead><tr>
          <th>GE #</th><th>Vendor</th><th>Status</th>
          <th class="hide-sm">In Since</th><th>Time in Stage</th><th>Owner</th>
        </tr></thead>
        <tbody>
          {% for ge in normal_ges %}
          <tr>
            <td class="bold">{{ ge.gate_entry_no }}</td>
            <td>{{ ge.vendor_name }}</td>
            <td><span class="tag tag-blue">{{ ge.current_status }}</span></td>
            <td class="hide-sm">{{ ge.in_since }}</td>
            <td><span class="tag tag-amber">{{ ge.time_in_stage }}</span></td>
            <td><span class="tag tag-slate">{{ ge.responsible }}</span></td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
    {% endif %}

    {% if not pending_ges %}
    <div class="all-clear">✅ No pending gate entries — all clear!</div>
    {% endif %}

    {% if ge_bottleneck %}
    <div class="bn">
      <div class="bn-lbl">🔍 Period Bottleneck</div>
      <span class="bn-stage">{{ ge_bottleneck.stage_name }}</span>
      &nbsp;·&nbsp;<span class="bn-time">{{ ge_bottleneck.avg_time }}</span> avg
      &nbsp;·&nbsp;<span class="tag tag-slate">{{ ge_bottleneck.actionable_person }}</span>
    </div>
    {% endif %}

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 5: BULK TICKETS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      Bulk Tickets
      <a href="{{ app_base_url }}/tickets">View All →</a>
    </div>

    {% set bt_raised = bulk_tickets.ahmedabad.new_raised + bulk_tickets.delhi.new_raised %}
    {% set bt_closed = bulk_tickets.ahmedabad.closed + bulk_tickets.delhi.closed %}
    {% set bt_open = bulk_tickets.ahmedabad.main_total + bulk_tickets.delhi.main_total %}
    {% set bt_overdue_open = bulk_tickets.ahmedabad.overdue_open + bulk_tickets.delhi.overdue_open %}
    {% set bt_overdue_closed = bulk_tickets.ahmedabad.overdue_closed + bulk_tickets.delhi.overdue_closed %}

    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Raised <b>{{ bt_raised }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Closed <b>{{ bt_closed }}/{{ bt_raised }}</b></span>
      <span class="stat-pill indigo">Currently Open <b>{{ bt_open }}</b></span>
      <span class="stat-pill {{ 'red' if bt_overdue_open > 0 else '' }}">Overdue (Open) <b>{{ bt_overdue_open }}</b></span>
      <span class="stat-pill {{ 'amber' if bt_overdue_closed > 0 else '' }}" style="border-bottom:2px solid #6366f1;">Overdue (Closed) <b>{{ bt_overdue_closed }}</b></span>
      {% set bt_ho_open  = [bulk_tickets.ahmedabad.highest_overdue_open_days,  bulk_tickets.delhi.highest_overdue_open_days]  | max %}
      {% set bt_ho_closed = [bulk_tickets.ahmedabad.highest_overdue_closed_days, bulk_tickets.delhi.highest_overdue_closed_days] | max %}
      {% if bt_ho_open > 0 %}
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Highest Overdue (Open) <b>{{ bt_ho_open }}d</b></span>
      {% endif %}
      {% if bt_ho_closed > 0 %}
      <span class="stat-pill amber" style="border-bottom:2px solid #6366f1;">Highest Overdue (Closed) <b>{{ bt_ho_closed }}d</b></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 6: CONTENT TICKETS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      Content Tickets
      <a href="{{ app_base_url }}/social-tickets">View All →</a>
    </div>

    {% set ct_open = content_tickets.main_total %}

    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">Raised <b>{{ content_tickets.new_raised }}</b></span>
      <span class="stat-pill green" style="border-bottom:2px solid #6366f1;">Closed <b>{{ content_tickets.closed }}/{{ content_tickets.new_raised }}</b></span>
      <span class="stat-pill indigo">Open <b>{{ ct_open }}</b></span>
      <span class="stat-pill {{ 'red' if content_tickets.overdue_open > 0 else '' }}">Overdue (Open) <b>{{ content_tickets.overdue_open }}</b></span>
      <span class="stat-pill {{ 'amber' if content_tickets.overdue_closed > 0 else '' }}" style="border-bottom:2px solid #6366f1;">Overdue (Closed) <b>{{ content_tickets.overdue_closed }}</b></span>
      {% if content_tickets.highest_overdue_open_days > 0 %}
      <span class="stat-pill red" style="border-bottom:2px solid #6366f1;">Highest Overdue (Open) <b>{{ content_tickets.highest_overdue_open_days }}d</b></span>
      {% endif %}
      {% if content_tickets.highest_overdue_closed_days > 0 %}
      <span class="stat-pill amber" style="border-bottom:2px solid #6366f1;">Highest Overdue (Closed) <b>{{ content_tickets.highest_overdue_closed_days }}d</b></span>
      {% endif %}
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 7: QC FAILED
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      QC Failed &ge;5% <span style="float:right; font-size:9.5px; font-weight:600; color:#6366f1; letter-spacing:.3px;">&#x21BB; Last 7 days</span>
      <a href="{{ app_base_url }}/procurement/gate-entry">View GE →</a>
    </div>

    <div class="stats">
      <span class="stat-pill">Received for QC <b>{{ qc_kpis.parcel_received }}</b></span>
      <span class="stat-pill {{ 'red' if qc_kpis.qc_failed > 0 else '' }}">QC Failed <b>{{ qc_kpis.qc_failed }}</b><br><small style="font-size:9px; color:#71717a;">{{ qc_kpis.qc_failed_qty }} units failed / {{ qc_kpis.qc_received_qty }} received</small></span>
    </div>

    <hr class="divider"/>

    <!-- ════════════════════════════════════════════════════════════
         SECTION 8: PRODUCTION INSIGHTS
    ═════════════════════════════════════════════════════════════ -->
    <div class="sec-hdr">
      Production Insights
      <span style="float:right; font-size:9.5px; font-weight:600; color:#6366f1; letter-spacing:.3px;">&#x21BB; Last 7 days</span>
    </div>

    <div class="stats">
      <span class="stat-pill" style="border-bottom:2px solid #6366f1;">
        BOM vs Actuals &ge;5%
        <b>{{ production_insights.sku_variance_count }} SKU{{ 's' if production_insights.sku_variance_count != 1 else '' }}</b>
        {% if production_insights.sku_variance_count > 0 and production_insights.highest_variance_pct > 0 %}
        <br><small style="font-size:9px; color:#71717a;">
          Highest: {{ '+' if production_insights.highest_variance_is_over else '-' }}{{ production_insights.highest_variance_pct }}%
          {{ 'over-consumed' if production_insights.highest_variance_is_over else 'under-consumed' }}
        </small>
        {% endif %}
      </span>
      {% if production_insights.unresolved_total > 0 %}
      <span class="stat-pill amber">Unresolved <b>{{ production_insights.unresolved_total }}</b><br><small style="font-size:9px; color:#71717a;">all-time pending</small></span>
      {% endif %}
    </div>

  </div>

  <!-- ══ FOOTER ══════════════════════════════════════════════════ -->
  <div class="ftr">
    Hair Drama Company · Operations Report<br/>
    <a href="mailto:vivek.pawar@hairdramacompany.com">vivek.pawar</a>
    &amp; <a href="mailto:priyanka@hairdramacompany.com">priyanka</a>
    · Auto-report · Do not reply
  </div>

</div>
</body>
</html>
"""


def send_procurement_kpi_report_email(recipients, **context):
    """
    Renders the KPI summary operations report and sends it to recipients.
    """
    if not recipients:
        return False
    html = render_template_string(PROCUREMENT_KPI_REPORT_TEMPLATE, **context)
    period = context.get("period", "")
    subject = f"📋 Operations Report (KPI Summary) — {period}"

    mail = setup_mail()
    msg = Message(subject=subject, recipients=recipients, html=html)
    with mail.connect() as conn:
        conn.send(msg)
    return True


def send_procurement_detailed_report_email(recipients, **context):
    """
    Renders the Detailed operations report and sends it to recipients.
    """
    if not recipients:
        return False
    html = render_template_string(PROCUREMENT_DETAILED_REPORT_TEMPLATE, **context)
    period = context.get("period", "")
    subject = f"📋 Operations Report — {period}"

    mail = setup_mail()
    msg = Message(subject=subject, recipients=recipients, html=html)
    with mail.connect() as conn:
        conn.send(msg)
    return True


def delete_file_later(filepath, delay=120):
    """Delete file after a short delay (same pattern as mr.py PO release)."""
    import threading
    import time
    import logging

    def _delete():
        time.sleep(delay)
        try:
            if os.path.exists(filepath):
                os.remove(filepath)
                logging.info(f"Deleted report screenshot after delay: {filepath}")
        except Exception as e:
            logging.error(f"Error deleting report screenshot after delay: {e}")

    threading.Thread(target=_delete, daemon=True).start()


def save_procurement_report_screenshot(template_type="kpi", url_root=None, **context):
    """
    Renders the procurement KPI report HTML and saves it as a temporary JPEG
    inside server/upload/. The image is served via /upload/<filename> and automatically
    deleted after 120 seconds (same lifecycle as mr.py PO release to vendors).

    Args:
        template_type : "kpi" (default) or "detailed"
        url_root      : Captured request.url_root from Flask request
        **context     : All Jinja2 template variables (same as email context)

    Returns:
        dict: {"token": str, "path": str, "public_url": str}
    """
    import imgkit
    import logging
    import uuid

    template_str = (
        PROCUREMENT_KPI_REPORT_TEMPLATE
        if template_type == "kpi"
        else PROCUREMENT_DETAILED_REPORT_TEMPLATE
    )
    rendered_html = render_template_string(template_str, **context)

    # ── Locate wkhtmltoimage binary ──────────────────────────────────────────
    import shutil

    wkhtmltoimage_bin = (
        os.getenv("WKHTMLTOIMAGEPATH")
        or shutil.which("wkhtmltoimage")
        or "/usr/bin/wkhtmltoimage"
    )
    if not wkhtmltoimage_bin and shutil.which("wkhtmltoimage"):
        wkhtmltoimage_bin = shutil.which("wkhtmltoimage")

    config = (
        imgkit.config(wkhtmltoimage=wkhtmltoimage_bin)
        if wkhtmltoimage_bin
        and (os.path.exists(wkhtmltoimage_bin) or shutil.which(wkhtmltoimage_bin))
        else None
    )

    options = {
        "format": "png",
        "width": 750,
        "quiet": "",
        "enable-local-file-access": "",
    }

    # ── Save into server/upload/ (served by the existing /upload/<filename> route) ──
    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
    os.makedirs(upload_dir, exist_ok=True)
    token = uuid.uuid4().hex
    png_filename = f"ops_report_{token}.png"
    png_path = os.path.abspath(os.path.join(upload_dir, png_filename))

    jpeg_filename = f"ops_report_{token}.jpeg"
    jpeg_path = os.path.abspath(os.path.join(upload_dir, jpeg_filename))

    try:
        imgkit.from_string(rendered_html, png_path, options=options, config=config)

        # Convert PNG to optimized JPEG (WhatsApp template standard)
        from PIL import Image

        with Image.open(png_path) as img:
            rgb_img = img.convert("RGB")
            rgb_img.save(jpeg_path, "JPEG", quality=90, optimize=True)

        # Remove temporary raw PNG
        try:
            if os.path.exists(png_path):
                os.remove(png_path)
        except OSError:
            pass

        file_size = os.path.getsize(jpeg_path)
        logging.info(
            f"Report screenshot converted to JPEG → {jpeg_path} (size: {file_size} bytes)"
        )
        if file_size < 1000:
            logging.error(
                f"Report screenshot is suspiciously small ({file_size} bytes) — wkhtmltoimage/Pillow may have failed silently!"
            )
    except Exception as e:
        for p in (png_path, jpeg_path):
            try:
                if os.path.exists(p):
                    os.remove(p)
            except OSError:
                pass
        logging.error(f"imgkit / jpeg conversion failed: {e}")
        raise

    img_filename = jpeg_filename
    img_path = jpeg_path

    # Build public URL (fixed production URL: https://hairdrama-internal-pbdh.onrender.com)
    base_url = (url_root or "").rstrip("/")
    if (
        not base_url
        or "localhost" in base_url
        or "127.0.0.1" in base_url
        or "ngrok" in base_url
    ):
        base_url = "https://ca-procure-api-prod-v2.calmglacier-0065ac67.centralindia.azurecontainerapps.io"
    elif base_url.startswith("http://"):
        base_url = "https://" + base_url[len("http://") :]
    public_url = f"{base_url}/upload/{img_filename}"

    logging.info(f"Report image public URL → {public_url}")

    # Delete the image after 300 seconds delay (gives BhashSMS and OpenWA time to download)
    delete_file_later(img_path, delay=300)

    return {"token": token, "path": img_path, "public_url": public_url}


# ---------------------------------------------------------------------------
# High-Value PO Review Email Notification Template & Sender
# ---------------------------------------------------------------------------

HIGH_VALUE_PO_REVIEW_EMAIL_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>High Value Purchase Order Review Notification</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background: #f1f5f9; color: #0f172a; font-size: 13px; line-height: 1.5; padding: 0; margin: 0;
    }
    .shell { max-width: 680px; margin: 20px auto; background: #ffffff; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .hdr { background: #0f172a; padding: 24px; color: #ffffff; }
    .hdr-brand { font-size: 10px; color: #94a3b8; font-weight: 600; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 6px; }
    .hdr-title { font-size: 18px; font-weight: 700; color: #ffffff; margin-bottom: 4px; }
    .hdr-subtitle { font-size: 12px; color: #cbd5e1; line-height: 1.4; }
    .badge-alert { display: inline-block; background: #fef3c7; color: #92400e; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 4px; margin-top: 8px; text-transform: uppercase; letter-spacing: 0.5px; }

    .bd { padding: 24px; }

    /* Overview Card */
    .summary-grid { width: 100%; border-collapse: collapse; margin-bottom: 24px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; }
    .summary-grid td { padding: 12px 14px; vertical-align: top; border-bottom: 1px solid #f1f5f9; font-size: 12.5px; }
    .summary-label { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 3px; }
    .summary-val { font-size: 13px; font-weight: 600; color: #0f172a; word-break: break-word; }
    .summary-val.highlight { font-size: 18px; font-weight: 800; color: #4338ca; }

    .sec-hdr { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; color: #475569; padding-bottom: 8px; border-bottom: 2px solid #e2e8f0; margin-bottom: 14px; }

    /* Items Table Wrapper with Vertical Scroll */
    .table-wrapper {
      width: 100%;
      max-height: 420px;
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      margin-bottom: 20px;
      background: #ffffff;
    }
    .items-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .items-table th { background: #f8fafc; padding: 10px 12px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #64748b; text-align: left; border-bottom: 1px solid #e2e8f0; position: sticky; top: 0; z-index: 1; }
    .items-table td { padding: 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; color: #1e293b; }
    .items-table tr:last-child td { border-bottom: none; }

    .sku-img { width: 68px; height: 68px; border-radius: 6px; object-fit: cover; border: 1px solid #cbd5e1; display: block; margin: auto; }
    .sku-placeholder { width: 68px; height: 68px; border-radius: 6px; background: #f1f5f9; border: 1px dashed #cbd5e1; display: block; margin: auto; text-align: center; line-height: 68px; font-size: 10px; color: #94a3b8; font-weight: 600; }

    .mobile-sku-list { display: none; }
    .sku-mobile-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      margin: 10px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0,0,0,0.03);
    }

    .btn-container { text-align: center; margin: 24px 0 12px 0; }
    .btn-action { display: inline-block; background: #4f46e5; color: #ffffff !important; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 13px; letter-spacing: .3px; }

    .ftr { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; font-size: 11px; color: #94a3b8; line-height: 1.6; }
    .ftr a { color: #6366f1; text-decoration: none; }

    /* Mobile Responsive Styles */
    @media only screen and (max-width: 600px) {
      body { background: #ffffff; }
      .shell { margin: 0 !important; border-radius: 0 !important; border: none !important; width: 100% !important; max-width: 100% !important; box-shadow: none !important; }
      .hdr { padding: 18px 16px !important; }
      .hdr-title { font-size: 16px !important; }
      .hdr-subtitle { font-size: 11.5px !important; }
      .bd { padding: 16px !important; }

      .summary-grid, .summary-grid tbody, .summary-grid tr, .summary-grid td { display: block !important; width: 100% !important; box-sizing: border-box !important; }
      .summary-grid td { padding: 10px 12px !important; border-bottom: 1px solid #e2e8f0 !important; }
      .summary-grid tr:last-child td:last-child { border-bottom: none !important; }
      .summary-val.highlight { font-size: 16px !important; }

      /* Toggle Desktop Table to Mobile Cards */
      .items-table { display: none !important; }
      .mobile-sku-list { display: block !important; width: 100% !important; padding: 6px 0 !important; }
      .table-wrapper { max-height: 420px !important; overflow-y: auto !important; overflow-x: hidden !important; background: #f8fafc !important; }

      .btn-container { margin: 20px 0 8px 0 !important; }
      .btn-action { display: block !important; width: 100% !important; box-sizing: border-box !important; text-align: center !important; padding: 12px !important; font-size: 13px !important; }

      .ftr { padding: 14px 16px !important; font-size: 10.5px !important; }
    }
  </style>
</head>
<body>
<div class="shell">
  <!-- Header -->
  <div class="hdr">
    <div class="hdr-brand">Hair Drama Company · Procurement</div>
    <div class="hdr-title">📋 High Value PO Review Notification</div>
    <div class="hdr-subtitle">PO #{% if po_number %}{{ po_number }}{% else %}MR-{{ mrid }}{% endif %} (MR #{{ mrid }}) has been reviewed and requires final approval.</div>
    <div class="badge-alert">⚠️ PO Total ≥ ₹1,00,000</div>
  </div>

  <div class="bd">
    <!-- Summary Details -->
    <table class="summary-grid">
      <tr>
        <td style="width: 50%;">
          <div class="summary-label">Total PO Value</div>
          <div class="summary-val highlight">₹{{ total_amount }}</div>
        </td>
        <td style="width: 50%;">
          <div class="summary-label">Vendor Name</div>
          <div class="summary-val">{{ vendor_name }}</div>
        </td>
      </tr>
      <tr>
        <td>
          <div class="summary-label">PO Number / MR ID</div>
          <div class="summary-val">{% if po_number %}{{ po_number }}{% else %}N/A{% endif %} (MR #{{ mrid }})</div>
        </td>
        <td>
          <div class="summary-label">PO Owner (Created By)</div>
          <div class="summary-val">{{ owner_name }}</div>
        </td>
      </tr>
      <tr>
        <td>
          <div class="summary-label">Reviewed By</div>
          <div class="summary-val">{{ reviewer_name }}</div>
        </td>
        <td>
          <div class="summary-label">Reviewed Date</div>
          <div class="summary-val">{{ review_date }}</div>
        </td>
      </tr>
    </table>

    <!-- SKUs Section -->
    <div class="sec-hdr">Ordered SKUs Breakdown ({{ items | length }} Item{{ 's' if items | length != 1 else '' }})</div>
    <div class="table-wrapper">
      <!-- Desktop Table View -->
      <table class="items-table">
        <thead>
          <tr>
            <th style="width: 80px; text-align: center;">Image</th>
            <th>SKU Code & Name</th>
            <th style="text-align: center; width: 55px;">Qty</th>
            <th style="text-align: right; width: 80px;">Rate</th>
            <th style="text-align: right; width: 95px;">Total Value</th>
            <th style="text-align: left; width: 120px;">Remarks</th>
          </tr>
        </thead>
        <tbody>
          {% for item in items %}
          <tr>
            <td style="text-align: center;">
              {% if item.image_url %}
              <img src="{{ item.image_url }}" alt="{{ item.sku_code }}" class="sku-img" />
              {% else %}
              <div class="sku-placeholder">No Image</div>
              {% endif %}
            </td>
            <td>
              <div style="font-weight: 700; color: #0f172a; font-size: 13px;">{{ item.sku_code }}</div>
              <div style="font-size: 11.5px; color: #64748b; margin-top: 3px; line-height: 1.3;">{{ item.sku_name or '-' }}</div>
            </td>
            <td style="text-align: center; font-weight: 600;">{{ item.qty }}</td>
            <td style="text-align: right; color: #475569;">₹{{ item.rate }}</td>
            <td style="text-align: right; font-weight: 700; color: #0f172a;">₹{{ item.total_value }}</td>
            <td style="color: #475569; font-size: 11.5px; line-height: 1.3;">{{ item.remarks or '-' }}</td>
          </tr>
          {% endfor %}
        </tbody>
      </table>

      <!-- Mobile Card List View (Image on top, Details below) -->
      <div class="mobile-sku-list">
        {% for item in items %}
        <div class="sku-mobile-card">
          <!-- Image Section -->
          <div style="background: #f8fafc; padding: 14px; text-align: center; border-bottom: 1px solid #f1f5f9;">
            {% if item.image_url %}
            <img src="{{ item.image_url }}" alt="{{ item.sku_code }}" style="width: 140px; height: 140px; border-radius: 8px; object-fit: cover; border: 1px solid #cbd5e1; display: inline-block;" />
            {% else %}
            <div style="width: 140px; height: 140px; border-radius: 8px; background: #f1f5f9; border: 1px dashed #cbd5e1; display: inline-block; text-align: center; line-height: 140px; font-size: 11px; color: #94a3b8; font-weight: 600;">No Image Available</div>
            {% endif %}
          </div>

          <!-- Details Section Below Image -->
          <div style="padding: 12px 14px;">
            <div style="font-weight: 700; color: #0f172a; font-size: 14px; line-height: 1.3;">{{ item.sku_code }}</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px; margin-bottom: 10px; line-height: 1.4;">{{ item.sku_name or '-' }}</div>

            <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
              <tr>
                <td style="padding: 8px 10px; border-right: 1px solid #f1f5f9; width: 30%;">
                  <div style="font-size: 9.5px; text-transform: uppercase; color: #94a3b8; font-weight: 700; margin-bottom: 2px;">Qty</div>
                  <div style="font-size: 13px; font-weight: 600; color: #1e293b;">{{ item.qty }}</div>
                </td>
                <td style="padding: 8px 10px; border-right: 1px solid #f1f5f9; width: 35%; text-align: center;">
                  <div style="font-size: 9.5px; text-transform: uppercase; color: #94a3b8; font-weight: 700; margin-bottom: 2px;">Rate</div>
                  <div style="font-size: 13px; font-weight: 600; color: #1e293b;">{{ item.rate }}</div>
                </td>
                <td style="padding: 8px 10px; width: 35%; text-align: right;">
                  <div style="font-size: 9.5px; text-transform: uppercase; color: #94a3b8; font-weight: 700; margin-bottom: 2px;">Total Value</div>
                  <div style="font-size: 14px; font-weight: 800; color: #4338ca;">₹{{ item.total_value }}</div>
                </td>
              </tr>
            </table>

            {% if item.remarks and item.remarks != '-' %}
            <div style="margin-top: 8px; font-size: 11.5px; color: #475569; background: #f8fafc; padding: 6px 10px; border-radius: 4px; border: 1px solid #e2e8f0; line-height: 1.4;">
              <span style="font-weight: 700; color: #334155; font-size: 10px; text-transform: uppercase;">Remarks:</span> {{ item.remarks }}
            </div>
            {% endif %}
          </div>
        </div>
        {% endfor %}
      </div>
    </div>

    <!-- CTA Button -->
    <div class="btn-container">
      <a href="{{ portal_url }}" class="btn-action">View & Approve PO in Portal →</a>
    </div>
  </div>

  <!-- Footer -->
  <div class="ftr">
    Hair Drama Company · Procurement System<br/>
    This is an automated notification triggered upon PO Review for PO values exceeding ₹1 Lakh.<br/>
    <a href="mailto:vivek.pawar@hairdramacompany.com">vivek.pawar</a> &amp; <a href="mailto:priyanka@hairdramacompany.com">priyanka</a>
  </div>
</div>
</body>
</html>
"""


def send_high_value_po_review_email(recipients, **context):
    """
    Renders and sends the High-Value PO Review Notification email to recipients.
    """
    if not recipients:
        return False
    html = render_template_string(HIGH_VALUE_PO_REVIEW_EMAIL_TEMPLATE, **context)
    po_number = context.get("po_number", "")
    mrid = context.get("mrid", "")
    total_amount = context.get("total_amount", "")
    vendor_name = context.get("vendor_name", "")

    po_display = f"PO #{po_number}" if po_number else f"MR #{mrid}"
    subject = f"🚨 High Value PO Raised (₹{total_amount}) - {vendor_name}"

    mail = setup_mail()
    msg = Message(subject=subject, recipients=recipients, html=html)
    with mail.connect() as conn:
        conn.send(msg)
    return True


# ---------------------------------------------------------------------------
# Vendor Terms Acceptance — Screenshot & PDF Merge Helpers
# ---------------------------------------------------------------------------

VENDOR_TERMS_HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Purchase Order &amp; Quality Terms Acceptance</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: #ffffff;
      color: #0f172a;
      padding: 28px 32px;
      font-size: 11.5px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    .brand-bar {
      height: 4px;
      background: linear-gradient(90deg, #0f172a 0%, #3b82f6 50%, #10b981 100%);
      border-radius: 2px;
      margin-bottom: 18px;
    }
    table.header-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 18px;
    }
    .brand-title {
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.5px;
    }
    .brand-subtitle {
      font-size: 11px;
      color: #64748b;
      margin-top: 2px;
      font-weight: 500;
    }
    .badge-accepted {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 700;
      background: #ecfdf5;
      color: #047857;
      border: 1px solid #a7f3d0;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .meta-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 8px 0;
      margin-bottom: 16px;
    }
    .meta-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 9px 12px;
      vertical-align: top;
    }
    .meta-lbl {
      font-size: 9px;
      color: #64748b;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 3px;
    }
    .meta-txt {
      font-size: 12px;
      font-weight: 700;
      color: #0f172a;
    }
    .meta-txt.mono {
      font-family: 'Consolas', 'Courier New', monospace;
      color: #1e40af;
    }
    .card {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      overflow: hidden;
      margin-bottom: 15px;
    }
    .card-hdr {
      background: #f8fafc;
      padding: 7px 12px;
      border-bottom: 1px solid #e2e8f0;
      font-size: 10.5px;
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .card-body {
      padding: 12px;
    }
    table.data-tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    table.data-tbl th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 6px 8px;
      border-bottom: 1px solid #cbd5e1;
      text-align: left;
    }
    table.data-tbl td {
      padding: 6.5px 8px;
      border-bottom: 1px solid #f1f5f9;
      color: #1e293b;
    }
    table.data-tbl tr:nth-child(even) td { background: #fafafa; }
    table.data-tbl tr.tot-row td {
      background: #f8fafc;
      border-top: 1.5px solid #cbd5e1;
      font-weight: 700;
      color: #0f172a;
    }
    .text-r { text-align: right; }
    .text-c { text-align: center; }
    .badge-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 700;
    }
    .pill-green { background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; }
    .pill-red { background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; }
    .pill-blue { background: #e0e7ff; color: #3730a3; border: 1px solid #c7d2fe; }
    .pill-amber { background: #fef3c7; color: #92400e; border: 1px solid #fde68a; }
    .pill-gray { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }
    .summary-tbl {
      width: 100%;
    }
    .gt-box {
      background: #f8fafc;
      border: 1.5px solid #0f172a;
      border-radius: 6px;
      padding: 8px 16px;
      display: inline-block;
      text-align: right;
    }
    .gt-lbl { font-size: 9.5px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.5px; }
    .gt-val { font-size: 18px; font-weight: 800; color: #0f172a; margin-top: 1px; }
    .policy-tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .policy-tbl td {
      padding: 8px 10px;
      border-bottom: 1px solid #f1f5f9;
      border-right: 1px solid #f1f5f9;
      vertical-align: middle;
    }
    .policy-tbl td:last-child { border-right: none; }
    .policy-tbl tr:last-child td { border-bottom: none; }
    .policy-lbl {
      font-weight: 600;
      color: #475569;
      background: #f8fafc;
      width: 25%;
    }
    .policy-val {
      width: 25%;
    }
    .accept-box {
      background: #f0fdf4;
      border: 1.5px solid #86efac;
      border-radius: 6px;
      padding: 12px 16px;
      margin-top: 16px;
    }
    .accept-title { font-size: 12px; font-weight: 700; color: #166534; margin-bottom: 4px; }
    .accept-desc { font-size: 11px; color: #1e293b; line-height: 1.5; }
    .remarks-card {
      margin-top: 8px;
      background: #ffffff;
      border: 1px solid #bbf7d0;
      border-radius: 4px;
      padding: 6px 10px;
      font-size: 11px;
      color: #334155;
    }
    .ftr {
      margin-top: 18px;
      text-align: center;
      font-size: 9px;
      color: #94a3b8;
      border-top: 1px solid #e2e8f0;
      padding-top: 8px;
    }
  </style>
</head>
<body>
  <div class="brand-bar"></div>

  <!-- Header -->
  <table class="header-table">
    <tr>
      <td>
        <div class="brand-title">HAIR DRAMA CO.</div>
        <div class="brand-subtitle">
          {% if has_terms %}
          Purchase Order Review &amp; Official Terms Acceptance Record
          {% else %}
          Purchase Order Delivery &amp; Payment Schedule Annexure
          {% endif %}
        </div>
      </td>
      <td class="text-r">
        {% if has_terms %}
        <span class="badge-accepted">[ACCEPTED] Terms Officially Accepted</span>
        {% else %}
        <span class="badge-accepted" style="background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe;">Official Schedule Annexure</span>
        {% endif %}
      </td>
    </tr>
  </table>

  <!-- Meta Grid -->
  <table class="meta-table">
    <tr>
      <td class="meta-box" style="width:25%;">
        <div class="meta-lbl">Purchase Order No.</div>
        <div class="meta-txt mono">{{ po_number or "N/A" }}</div>
      </td>
      <td class="meta-box" style="width:30%;">
        <div class="meta-lbl">Vendor Name</div>
        <div class="meta-txt">{{ vendor_name }} {% if vendor_code %}<span style="font-size:10px;color:#64748b;font-weight:normal;">(#{{ vendor_code }})</span>{% endif %}</div>
      </td>
      <td class="meta-box" style="width:22%;">
        <div class="meta-lbl">PO Issue Date</div>
        <div class="meta-txt">{{ date_issued or "—" }}</div>
      </td>
      <td class="meta-box" style="width:23%;">
        <div class="meta-lbl">Delivery Date</div>
        <div class="meta-txt">{{ delivery_date or "To be scheduled" }}</div>
      </td>
    </tr>
  </table>

  <!-- Section: SKUs -->
  <div class="card">
    <div class="card-hdr">1. Purchase Order Item Details (SKUs)</div>
    <div style="padding:0;">
      <table class="data-tbl">
        <thead>
          <tr>
            <th class="text-c" style="width:28px;">#</th>
            <th style="width:140px;">SKU Code</th>
            <th>Item Name / Description</th>
            <th class="text-c" style="width:45px;">UOM</th>
            <th class="text-r" style="width:75px;">Unit Rate</th>
            <th class="text-r" style="width:60px;">Quantity</th>
            <th class="text-c" style="width:50px;">GST (%)</th>
            <th class="text-r" style="width:90px;">Excl. Tax (Rs.)</th>
            <th class="text-r" style="width:95px;">Total Incl. Tax</th>
          </tr>
        </thead>
        <tbody>
          {% for item in skus %}
          <tr>
            <td class="text-c" style="color:#64748b;">{{ loop.index }}</td>
            <td style="font-family:'Consolas','Courier New',monospace;font-weight:700;white-space:nowrap;">{{ item.sku }}</td>
            <td>{{ item.name or item.sku }}</td>
            <td class="text-c">{{ item.uom or "Units" }}</td>
            <td class="text-r">Rs. {{ item.rate_formatted }}</td>
            <td class="text-r" style="font-weight:700;">{{ item.qty_formatted }}</td>
            <td class="text-c">{{ item.tax_formatted }}</td>
            <td class="text-r">Rs. {{ item.amount_before_tax_formatted }}</td>
            <td class="text-r" style="font-weight:700;">Rs. {{ item.amount_after_tax_formatted }}</td>
          </tr>
          {% endfor %}
          <tr class="tot-row">
            <td colspan="5" class="text-r">Total SKU Units &amp; Amounts:</td>
            <td class="text-r">{{ total_qty }}</td>
            <td class="text-c">—</td>
            <td class="text-r">Rs. {{ total_sku_before_tax }}</td>
            <td class="text-r">Rs. {{ total_sku_after_tax }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <!-- Section: Extra Charges (if any) -->
  {% if extra_charges and extra_charges|length > 0 %}
  <div class="card">
    <div class="card-hdr">2. Extra Charges Bifurcation</div>
    <div style="padding:0;">
      <table class="data-tbl">
        <thead>
          <tr>
            <th class="text-c" style="width:28px;">#</th>
            <th>Charge Description / Remarks</th>
            <th class="text-r" style="width:110px;">Amount (Excl. Tax)</th>
            <th class="text-c" style="width:65px;">Tax (%)</th>
            <th class="text-r" style="width:120px;">Total (Incl. Tax)</th>
          </tr>
        </thead>
        <tbody>
          {% for ec in extra_charges %}
          <tr>
            <td class="text-c" style="color:#64748b;">{{ loop.index }}</td>
            <td style="font-weight:600;">{{ ec.remarks }}</td>
            <td class="text-r">Rs. {{ ec.amount_formatted }}</td>
            <td class="text-c">{{ ec.tax_formatted }}</td>
            <td class="text-r" style="font-weight:700;">Rs. {{ ec.amount_after_tax_formatted }}</td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
  </div>
  {% endif %}

  <!-- Section: Total Financial Summary -->
  <div class="card">
    <div class="card-hdr">{{ "3" if (extra_charges and extra_charges|length > 0) else "2" }}. Total Amount &amp; Financial Summary</div>
    <div class="card-body">
      <table class="summary-tbl">
        <tr>
          <td style="vertical-align:top;width:55%;font-size:11px;color:#475569;">
            <div style="margin-bottom:4px;"><strong>Payment Terms:</strong> {{ payment_terms or "Standard / As per agreed terms" }}</div>
            {% if advances and advances|length > 0 %}
            <div style="margin-top:6px;"><strong>Advance Payments:</strong>
              {% for adv in advances %}
              <span class="badge-pill pill-amber" style="margin-right:4px;margin-bottom:3px;">{{ adv.unit_type }}: Rs. {{ adv.calculated_amount_formatted }} {% if adv.due_date %}(Due: {{ adv.due_date }}){% endif %}</span>
              {% endfor %}
            </div>
            {% endif %}
            <div style="margin-top:6px;font-size:10px;color:#64748b;">
              SKU Subtotal (Excl. Tax): <strong>Rs. {{ total_sku_before_tax }}</strong> &middot; Total SKU Tax: <strong>Rs. {{ total_sku_tax_formatted }}</strong>
              {% if total_extra_after_tax and total_extra_after_tax != '0.00' %}
              &middot; Extra Charges: <strong>Rs. {{ total_extra_after_tax }}</strong>
              {% endif %}
            </div>
          </td>
          <td style="vertical-align:top;width:45%;" class="text-r">
            <div class="gt-box">
              <div class="gt-lbl">Grand Total PO Amount</div>
              <div class="gt-val">Rs. {{ grand_total }}</div>
              <div style="font-size:9.5px;color:#64748b;margin-top:2px;">Inclusive of all SKUs, Taxes &amp; Extra Charges</div>
            </div>
          </td>
        </tr>
      </table>
    </div>
  </div>

  <!-- Section: Delivery Timelines (if delivery parts exist) -->
  {% if delivery_timelines and delivery_timelines|length > 0 %}
  <div class="card">
    <div class="card-hdr">{{ "4" if (extra_charges and extra_charges|length > 0) else "3" }}. Delivery Schedule Breakdown</div>
    <div style="padding:0;">
      <table class="data-tbl">
        <thead>
          <tr>
            <th class="text-c" style="width:28px;">#</th>
            <th>Delivery Milestone</th>
            <th>SKU / Item</th>
            <th>Scheduled Date</th>
            <th class="text-r" style="width:90px;">Quantity</th>
          </tr>
        </thead>
        <tbody>
          {% for dt in delivery_timelines %}
          <tr>
            <td class="text-c" style="color:#64748b;">{{ loop.index }}</td>
            <td style="font-weight:600;">{{ dt.delivery_label }}</td>
            <td style="font-family:'Consolas','Courier New',monospace;">{{ dt.sku }}</td>
            <td>{{ dt.delivery_date }}</td>
            <td class="text-r" style="font-weight:700;">{{ dt.quantity_formatted }} Units</td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
  </div>
  {% endif %}

  <!-- Section: Payment Schedule Breakdown (if payment timelines exist) -->
  {% if payment_timelines and payment_timelines|length > 0 %}
  <div class="card">
    <div class="card-hdr">Payment Schedule Breakdown</div>
    <div style="padding:0;">
      <table class="data-tbl">
        <thead>
          <tr>
            <th class="text-c" style="width:28px;">#</th>
            <th>Payment Milestone / Type</th>
            <th>Scheduled Payment Date</th>
            <th class="text-r" style="width:130px;">Amount (Rs.)</th>
          </tr>
        </thead>
        <tbody>
          {% for pt in payment_timelines %}
          <tr>
            <td class="text-c" style="color:#64748b;">{{ loop.index }}</td>
            <td>
              <span class="badge-pill {% if 'Advance' in (pt.payment_label or '') %}pill-amber{% else %}pill-blue{% endif %}">{{ pt.payment_label or "Post-paid" }}</span>
            </td>
            <td>{{ pt.payment_date }}</td>
            <td class="text-r" style="font-weight:700;">Rs. {{ pt.amount_formatted }}</td>
          </tr>
          {% endfor %}
        </tbody>
      </table>
    </div>
  </div>
  {% endif %}

  <!-- Section: Quality, Return & Logistic Terms (only if Quality Terms were configured) -->
  {% if has_terms %}
  <div class="card">
    <div class="card-hdr">Quality, Return &amp; Transportation Policy</div>
    <div style="padding:0;">
      <table class="policy-tbl">
        <tr>
          <td class="policy-lbl">Return Allowed</td>
          <td class="policy-val">
            <span class="badge-pill {% if return_allowed %}pill-green{% else %}pill-red{% endif %}">{{ "Yes (Returns Accepted)" if return_allowed else "No (Returns Not Allowed)" }}</span>
          </td>
          <td class="policy-lbl">Replacement Policy</td>
          <td class="policy-val">
            <span class="badge-pill {% if replacement_allowed %}pill-green{% else %}pill-red{% endif %}">{{ "Yes (Replacements Allowed)" if replacement_allowed else "No" }}</span>
          </td>
        </tr>
        <tr>
          <td class="policy-lbl">Replacement Window</td>
          <td class="policy-val">{{ (replacement_days_limit ~ " Days from Delivery") if replacement_days_limit else "Standard Policy" }}</td>
          <td class="policy-lbl">Fault Tolerance Defect Limit</td>
          <td class="policy-val">{{ (fault_tolerance_percentage_formatted) if fault_tolerance_percentage_formatted else "0% (Zero Tolerance)" }}</td>
        </tr>
        <tr>
          <td class="policy-lbl">Mode of Transportation</td>
          <td class="policy-val"><span class="badge-pill pill-blue">{{ mode_of_transportation or "Road" }}</span></td>
          <td class="policy-lbl">Transport Cost Responsibility</td>
          <td class="policy-val">
            <strong>{{ transport_cost_responsibility or "Vendor" }}</strong>
            {% if transport_cost_responsibility == "SPLIT" or (vendor_transport_percentage_formatted is not none and company_transport_percentage_formatted is not none) %}
            <span style="font-size:10px;color:#64748b;">(Vendor: {{ vendor_transport_percentage_formatted }} / Company: {{ company_transport_percentage_formatted }})</span>
            {% endif %}
          </td>
        </tr>
      </table>
    </div>
  </div>

  <!-- Acceptance Box -->
  <div class="accept-box">
    <div class="accept-title">[VERIFIED] Formally Accepted &amp; Verified by Vendor</div>
    <div class="accept-desc">
      The vendor <strong>{{ vendor_name }}</strong> has reviewed, verified, and officially accepted all Purchase Order details, item specifications, delivery timelines, payment schedules, and Quality &amp; Return terms for <strong>{{ po_number or ("MR #" ~ mrid) }}</strong> on <strong>{{ accepted_at }}</strong>.
    </div>
    {% if vendor_remarks %}
    <div class="remarks-card">
      <strong>Vendor Remarks / Notes:</strong> {{ vendor_remarks }}
    </div>
    {% endif %}
  </div>
  {% else %}
  <!-- Section: Logistic Details (when standard annexure with logistics configured) -->
  {% if has_logistic_details %}
  <div class="card">
    <div class="card-hdr">Logistic Details</div>
    <div style="padding:0;">
      <table class="policy-tbl">
        <tr>
          <td class="policy-lbl" style="width:25%;">Mode of Transport</td>
          <td class="policy-val" style="width:25%;"><span class="badge-pill pill-blue">{{ mode_of_transportation or "Road" }}</span></td>
          <td class="policy-lbl" style="width:25%;">Transport Cost Bearer</td>
          <td class="policy-val" style="width:25%;">
            <strong>{{ transport_cost_responsibility or "Vendor" }}</strong>
            {% if transport_cost_responsibility == "SPLIT" or (vendor_transport_percentage_formatted is not none and company_transport_percentage_formatted is not none) %}
            <span style="font-size:10px;color:#64748b;">(Vendor: {{ vendor_transport_percentage_formatted }} / Company: {{ company_transport_percentage_formatted }})</span>
            {% endif %}
          </td>
        </tr>
      </table>
    </div>
  </div>
  {% endif %}

  <!-- Notice Box for Standard Schedule Annexure -->
  <div class="accept-box" style="background:#f8fafc;border:1.5px solid #cbd5e1;">
    <div class="accept-title" style="color:#0f172a;">Official Purchase Order Delivery &amp; Payment Schedule</div>
    <div class="accept-desc" style="color:#334155;">
      This schedule forms an official annexure to Purchase Order <strong>{{ po_number or ("MR #" ~ mrid) }}</strong> issued by Hair Drama Company to <strong>{{ vendor_name }}</strong>. Please adhere strictly to the scheduled delivery parts, item quantities, and payment milestones specified above.
    </div>
  </div>
  {% endif %}

  <!-- Footer -->
  <div class="ftr">
    Hair Drama Company &middot; Official Procurement &middot; Generated on {{ accepted_at }}
  </div>
</body>
</html>"""


def render_vendor_terms_html(q_terms, mr, vendor_name, skus_data=None, **extra_context):
    """
    Renders a comprehensive, professional HTML page summarising the complete
    accepted Purchase Order details and Quality & Return Terms for PDF generation.

    Args:
        q_terms       : QualityReturnTerms ORM instance
        mr            : MR ORM instance
        vendor_name   : str — vendor display name
        skus_data     : list[dict] — itemized SKU data
        **extra_context: optional additional context (delivery_timelines, payment_timelines, etc.)

    Returns:
        str: Rendered HTML string
    """
    from jinja2 import Template
    import datetime

    def _fmt_money(v):
        try:
            return f"{float(v):,.2f}"
        except (ValueError, TypeError):
            return "0.00"

    def _fmt_qty(v):
        try:
            val = float(v)
            return f"{int(val):,}" if val == int(val) else f"{val:,.2f}"
        except (ValueError, TypeError):
            return "0"

    def _fmt_pct(v):
        if v is None:
            return None
        try:
            val = float(v)
            return f"{int(val)}%" if val == int(val) else f"{val}%"
        except (ValueError, TypeError):
            return f"{v}%"

    accepted_at = (
        q_terms.vendor_response_at.strftime("%d %b %Y, %I:%M %p")
        if q_terms and getattr(q_terms, "vendor_response_at", None)
        else datetime.datetime.now().strftime("%d %b %Y, %I:%M %p")
    )
    transport_responsibility = None
    if q_terms and getattr(q_terms, "transport_cost_responsibility", None):
        raw = q_terms.transport_cost_responsibility
        transport_responsibility = raw.value if hasattr(raw, "value") else str(raw)
    elif getattr(mr, "logistic_cost_bearer", None):
        transport_responsibility = mr.logistic_cost_bearer
    elif extra_context.get("logistic_cost_bearer"):
        transport_responsibility = extra_context.get("logistic_cost_bearer")

    mode_of_transport = (
        (getattr(q_terms, "mode_of_transportation", None) if q_terms else None)
        or getattr(mr, "logistic_mode_of_transport", None)
        or extra_context.get("logistic_mode_of_transport")
    )

    v_pct = (
        q_terms.vendor_transport_percentage
        if q_terms and getattr(q_terms, "vendor_transport_percentage", None) is not None
        else (
            getattr(mr, "logistic_vendor_percentage", None)
            if getattr(mr, "logistic_vendor_percentage", None) is not None
            else extra_context.get("logistic_vendor_percentage")
        )
    )
    c_pct = (
        q_terms.company_transport_percentage
        if q_terms
        and getattr(q_terms, "company_transport_percentage", None) is not None
        else (
            getattr(mr, "logistic_company_percentage", None)
            if getattr(mr, "logistic_company_percentage", None) is not None
            else extra_context.get("logistic_company_percentage")
        )
    )

    if transport_responsibility == "VENDOR" and v_pct is None:
        v_pct = 100
        c_pct = 0
    elif transport_responsibility == "COMPANY" and c_pct is None:
        v_pct = 0
        c_pct = 100

    has_logistic_details = bool(mode_of_transport or transport_responsibility)

    # Process and format SKUs
    raw_skus = skus_data or []
    formatted_skus = []
    tot_qty_val = 0.0
    tot_sku_before_val = 0.0
    tot_sku_after_val = 0.0

    for s in raw_skus:
        rate = float(s.get("rate") or 0.0)
        qty = float(s.get("qty") or 0.0)
        tax = float(s.get("tax") or 0.0)
        amt_before = s.get("amount_before_tax")
        if amt_before is None:
            amt_before = round(rate * qty, 2)
        else:
            amt_before = float(amt_before)

        amt_after = s.get("amount_after_tax")
        if amt_after is None:
            amt_after = round(amt_before * (1 + (tax / 100.0)), 2)
        else:
            amt_after = float(amt_after)

        tot_qty_val += qty
        tot_sku_before_val += amt_before
        tot_sku_after_val += amt_after

        formatted_skus.append(
            {
                "sku": s.get("sku") or f"SKU-{s.get('skuid', '')}",
                "name": s.get("name") or s.get("sku") or "Item",
                "uom": s.get("uom") or "Units",
                "rate": rate,
                "rate_formatted": _fmt_money(rate),
                "qty": qty,
                "qty_formatted": _fmt_qty(qty),
                "tax": tax,
                "tax_formatted": _fmt_pct(tax),
                "amount_before_tax": amt_before,
                "amount_before_tax_formatted": _fmt_money(amt_before),
                "amount_after_tax": amt_after,
                "amount_after_tax_formatted": _fmt_money(amt_after),
            }
        )

    # Extra charges formatting
    raw_extra = extra_context.get("extra_charges") or []
    formatted_extra = []
    tot_extra_val = 0.0
    for ec in raw_extra:
        amt = float(ec.get("amount") or 0.0)
        tax = float(ec.get("tax") or 0.0)
        amt_after = ec.get("amount_after_tax") or round(amt * (1 + (tax / 100.0)), 2)
        tot_extra_val += float(amt_after)
        formatted_extra.append(
            {
                "remarks": ec.get("remarks") or "Extra Charge",
                "amount": amt,
                "amount_formatted": _fmt_money(amt),
                "tax": tax,
                "tax_formatted": _fmt_pct(tax),
                "amount_after_tax": amt_after,
                "amount_after_tax_formatted": _fmt_money(amt_after),
            }
        )

    # Delivery timelines formatting
    raw_delivery = extra_context.get("delivery_timelines") or []
    formatted_delivery = []
    for dt in raw_delivery:
        qty = float(dt.get("quantity") or 0.0)
        formatted_delivery.append(
            {
                "delivery_label": dt.get("delivery_label") or "Delivery",
                "sku": dt.get("sku") or "Item",
                "delivery_date": dt.get("delivery_date") or "Scheduled",
                "quantity": qty,
                "quantity_formatted": _fmt_qty(qty),
            }
        )

    # Payment timelines formatting
    raw_payments = extra_context.get("payment_timelines") or []
    formatted_payments = []
    for pt in raw_payments:
        amt = float(pt.get("amount") or 0.0)
        formatted_payments.append(
            {
                "payment_label": pt.get("payment_label") or "Payment",
                "payment_date": pt.get("payment_date") or "As per agreed terms",
                "amount": amt,
                "amount_formatted": _fmt_money(amt),
            }
        )

    # Advances formatting
    raw_advances = extra_context.get("advances") or []
    formatted_advances = []
    for adv in raw_advances:
        calc_amt = float(adv.get("calculated_amount") or 0.0)
        formatted_advances.append(
            {
                "unit_type": adv.get("unit_type") or "Amount",
                "value": adv.get("value") or 0.0,
                "due_date": adv.get("due_date"),
                "calculated_amount": calc_amt,
                "calculated_amount_formatted": _fmt_money(calc_amt),
            }
        )

    # Grand total calculation
    mr_total = extra_context.get("total_amount") or (
        getattr(mr, "total_amount", None) if mr else None
    )
    grand_total_val = (
        float(mr_total) if mr_total else (tot_sku_after_val + tot_extra_val)
    )

    tot_sku_tax_val = max(0.0, tot_sku_after_val - tot_sku_before_val)

    context = {
        "mrid": getattr(mr, "id", "") if mr else "",
        "po_number": getattr(mr, "po_number", "") if mr else "",
        "vendor_name": vendor_name,
        "vendor_code": extra_context.get("vendor_code")
        or getattr(mr, "vendor_code", None),
        "date_issued": extra_context.get("date_issued"),
        "delivery_date": extra_context.get("delivery_date"),
        "accepted_at": accepted_at,
        "skus": formatted_skus,
        "total_qty": _fmt_qty(tot_qty_val),
        "total_sku_before_tax": _fmt_money(tot_sku_before_val),
        "total_sku_tax_formatted": _fmt_money(tot_sku_tax_val),
        "total_sku_after_tax": _fmt_money(tot_sku_after_val),
        "extra_charges": formatted_extra,
        "total_extra_after_tax": _fmt_money(tot_extra_val),
        "grand_total": _fmt_money(grand_total_val),
        "delivery_timelines": formatted_delivery,
        "payment_timelines": formatted_payments,
        "payment_terms": extra_context.get("payment_terms")
        or getattr(mr, "payment_terms", "Standard"),
        "advances": formatted_advances,
        "has_terms": q_terms is not None,
        "has_logistic_details": has_logistic_details,
        "return_allowed": getattr(q_terms, "return_allowed", True) if q_terms else None,
        "replacement_allowed": (
            getattr(q_terms, "replacement_allowed", True) if q_terms else None
        ),
        "replacement_days_limit": (
            getattr(q_terms, "replacement_days_limit", None) if q_terms else None
        ),
        "fault_tolerance_percentage_formatted": (
            _fmt_pct(q_terms.fault_tolerance_percentage)
            if q_terms
            and getattr(q_terms, "fault_tolerance_percentage", None) is not None
            else None
        ),
        "transport_cost_responsibility": transport_responsibility,
        "vendor_transport_percentage_formatted": (
            _fmt_pct(v_pct) if v_pct is not None else None
        ),
        "company_transport_percentage_formatted": (
            _fmt_pct(c_pct) if c_pct is not None else None
        ),
        "mode_of_transportation": mode_of_transport,
        "vendor_remarks": getattr(q_terms, "vendor_remarks", None) if q_terms else None,
    }
    return Template(VENDOR_TERMS_HTML_TEMPLATE).render(**context)


def generate_terms_images(q_terms, mr, vendor_name, skus_data=None, **extra_context):
    """
    Renders the accepted-terms HTML and converts it to one or more PNG files.
    Splits vertically into up to 3 equal parts if the rendered page is very tall
    (height > 1.41 * width).  Uses the same imgkit/wkhtmltoimage pipeline as
    save_procurement_report_screenshot().

    Returns:
        list[str]: Absolute paths to the generated PNG file(s) in upload/.
    """
    import imgkit
    import shutil
    import uuid
    import logging
    from PIL import Image

    html = render_vendor_terms_html(
        q_terms, mr, vendor_name, skus_data, **extra_context
    )

    possible_bins = [
        os.getenv("WKHTMLTOIMAGE_PATH"),
        shutil.which("wkhtmltoimage"),
        r"C:\Program Files\wkhtmltopdf\bin\wkhtmltoimage.exe",
        r"C:\Program Files (x86)\wkhtmltopdf\bin\wkhtmltoimage.exe",
        "/usr/bin/wkhtmltoimage",
        "/usr/local/bin/wkhtmltoimage",
    ]
    wkhtmltoimage_bin = next(
        (b for b in possible_bins if b and os.path.exists(b)), None
    )
    if not wkhtmltoimage_bin and shutil.which("wkhtmltoimage"):
        wkhtmltoimage_bin = shutil.which("wkhtmltoimage")

    config = (
        imgkit.config(wkhtmltoimage=wkhtmltoimage_bin)
        if wkhtmltoimage_bin
        and (os.path.exists(wkhtmltoimage_bin) or shutil.which(wkhtmltoimage_bin))
        else None
    )

    options = {
        "format": "png",
        "width": 750,
        "quiet": "",
        "enable-local-file-access": "",
    }

    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
    os.makedirs(upload_dir, exist_ok=True)

    token = uuid.uuid4().hex

    # Try imgkit first if wkhtmltoimage binary is configured and available
    if config:
        try:
            full_png_path = os.path.abspath(
                os.path.join(upload_dir, f"terms_{token}_full.png")
            )
            imgkit.from_string(html, full_png_path, options=options, config=config)

            with Image.open(full_png_path) as img:
                w, h = img.size

            # A4 proportion threshold: split only when height > 1.41 × width
            slice_height = int(w * 1.41)
            if h <= slice_height:
                logging.info(
                    f"[TermsImages] Single PNG generated for MR {mr.id}: {full_png_path}"
                )
                return [full_png_path]

            # Split into up to 3 equal vertical slices
            n_parts = min(3, -(-h // slice_height))  # ceiling division
            part_paths = []
            with Image.open(full_png_path) as img:
                actual_slice = h // n_parts
                for i in range(n_parts):
                    top = i * actual_slice
                    bottom = top + actual_slice if i < n_parts - 1 else h
                    part_img = img.crop((0, top, w, bottom))
                    part_path = os.path.abspath(
                        os.path.join(upload_dir, f"terms_{token}_part{i + 1}.png")
                    )
                    part_img.save(part_path, "PNG")
                    part_paths.append(part_path)

            try:
                os.remove(full_png_path)
            except OSError:
                pass

            logging.info(
                f"[TermsImages] {len(part_paths)} PNG part(s) generated for MR {mr.id}"
            )
            return part_paths
        except Exception as imgkit_err:
            logging.warning(
                f"[TermsImages] imgkit rendering failed: {imgkit_err}. Falling back to xhtml2pdf."
            )

    # Pure Python xhtml2pdf fallback (no external binaries needed, works everywhere)
    from xhtml2pdf import pisa

    terms_pdf_path = os.path.abspath(os.path.join(upload_dir, f"terms_{token}.pdf"))
    with open(terms_pdf_path, "wb") as f_out:
        pisa_status = pisa.CreatePDF(html, dest=f_out, encoding="utf-8")
    if pisa_status.err:
        logging.warning(f"[TermsImages] xhtml2pdf reported: {pisa_status.err}")

    logging.info(
        f"[TermsImages] Terms PDF generated via xhtml2pdf for MR {mr.id}: {terms_pdf_path}"
    )
    return [terms_pdf_path]


def build_accepted_terms_pdf(po_drive_id, terms_image_paths, po_number):
    """
    Downloads the original PO PDF from Azure (direct SDK or SAS URL fallback),
    converts each terms PNG (or PDF) to PDF pages, appends those pages after
    the original PO pages, and writes the merged PDF to upload/.

    Args:
        po_drive_id (str)       : Azure blob path stored in mr.po_drive_id
        terms_image_paths       : list[str] — local PNG or PDF paths from generate_terms_images
        po_number (str)         : Used to derive the output filename

    Returns:
        str: Absolute path to the merged PDF file in upload/.
    """
    import requests
    import logging
    from io import BytesIO
    from PIL import Image
    from pypdf import PdfReader, PdfWriter
    from core.libs.azure_blob import download_blob_bytes, get_sas_url

    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
    os.makedirs(upload_dir, exist_ok=True)

    # 1. Fetch the original PO PDF (try direct Azure SDK download first, then SAS URL, then local file)
    po_pdf_bytes = None
    if po_drive_id:
        if os.path.isabs(str(po_drive_id)) and os.path.exists(str(po_drive_id)):
            try:
                with open(po_drive_id, "rb") as f:
                    po_pdf_bytes = BytesIO(f.read())
            except Exception as read_local_err:
                logging.warning(
                    f"[TermsPDF] Reading local PO file failed: {read_local_err}"
                )
        else:
            try:
                raw_bytes = download_blob_bytes(str(po_drive_id))
                po_pdf_bytes = BytesIO(raw_bytes)
                logging.info(
                    f"[TermsPDF] Successfully downloaded PO PDF directly via Azure SDK ({len(raw_bytes)} bytes)"
                )
            except Exception as direct_err:
                logging.warning(
                    f"[TermsPDF] Direct Azure SDK download failed: {direct_err}. Attempting SAS URL download..."
                )
                try:
                    po_sas_url = get_sas_url(po_drive_id, expiry_hours=1)
                    resp = requests.get(
                        po_sas_url,
                        timeout=60,
                        headers={"ngrok-skip-browser-warning": "true"},
                    )
                    resp.raise_for_status()
                    po_pdf_bytes = BytesIO(resp.content)
                except Exception as sas_err:
                    logging.error(
                        f"[TermsPDF] Failed to fetch PO PDF via SAS URL: {sas_err}"
                    )

    # 2. Setup writer
    writer = PdfWriter()
    original_pages_count = 0
    if po_pdf_bytes:
        try:
            reader = PdfReader(po_pdf_bytes)
            for page in reader.pages:
                writer.add_page(page)
            original_pages_count = len(reader.pages)
        except Exception as read_err:
            logging.error(f"[TermsPDF] Failed to read PO PDF pages: {read_err}")

    # 3. Convert each terms PNG or PDF → PDF page and append
    for item_path in terms_image_paths:
        if not item_path or not os.path.exists(item_path):
            continue
        if str(item_path).lower().endswith(".pdf"):
            try:
                terms_pdf_reader = PdfReader(item_path)
                for page in terms_pdf_reader.pages:
                    writer.add_page(page)
                logging.info(
                    f"[TermsPDF] Appended {len(terms_pdf_reader.pages)} page(s) from terms PDF: {item_path}"
                )
            except Exception as pdf_err:
                logging.error(
                    f"[TermsPDF] Failed to read terms PDF {item_path}: {pdf_err}"
                )
        else:
            try:
                with Image.open(item_path) as img:
                    rgb_img = img.convert("RGB")
                    png_pdf_bytes = BytesIO()
                    rgb_img.save(png_pdf_bytes, format="PDF", resolution=150)
                    png_pdf_bytes.seek(0)
                    terms_reader = PdfReader(png_pdf_bytes)
                    for page in terms_reader.pages:
                        writer.add_page(page)
            except Exception as img_err:
                logging.error(
                    f"[TermsPDF] Failed to read terms image {item_path}: {img_err}"
                )

    # 4. Write merged PDF to upload/
    safe_po = (po_number or "unknown").replace("/", "_").replace("\\", "_")
    merged_filename = f"{safe_po}_accepted_terms.pdf"
    merged_path = os.path.abspath(os.path.join(upload_dir, merged_filename))

    with open(merged_path, "wb") as f:
        writer.write(f)

    logging.info(
        f"[TermsPDF] Merged PDF -> {merged_path} "
        f"({original_pages_count} PO page(s) + {len(terms_image_paths)} terms page(s))"
    )
    return merged_path


# ─────────────────────────────────────────────────────────────────────────────
#  Ticket Completion Progress Summary Email  (used by cron)
# ─────────────────────────────────────────────────────────────────────────────


def send_ticket_completion_summary_email(
    recipients, cc_recipients, tickets_data, report_date=None
):
    """
    Sends a rich HTML daily summary email showing cumulative SKU completion
    progress for every active ticket that has at least one SKU with history.

    tickets_data: list of dicts, each containing:
        {
          ticket_id, ticket_name, ticket_type, status,
          assigned_department, owner_email,
          skus: [
            {
              sku, assigned_qty, completion_qty,
              daily_breakdown: { "YYYY-MM-DD": delta, ... }
            },
            ...
          ]
        }
    """
    try:
        mail = setup_mail()
        if not recipients or not tickets_data:
            return False

        from datetime import datetime as _dt, timedelta as _td, timezone as _tz

        IST = _tz(_td(hours=5, minutes=30))
        if report_date:
            today_iso = str(report_date)[:10]
            today_date = _dt.strptime(today_iso, "%Y-%m-%d").date()
            today_str = today_date.strftime("%d %b %Y")
        else:
            now_ist = _dt.now(IST)
            today_str = now_ist.strftime("%d %b %Y")
            today_iso = now_ist.strftime("%Y-%m-%d")
            today_date = now_ist.date()

        # ── Build one "ticket card" per ticket ──────────────────────────────
        ticket_cards_html = ""

        for t in tickets_data:
            ticket_id = t.get("ticket_id", "—")
            ticket_name = t.get("ticket_name", "—")
            ticket_type = t.get("ticket_type", "—")
            status = t.get("status", "—")
            dept = t.get("assigned_department", "—")
            owner_email = t.get("owner_email") or "—"
            raw_deadline = t.get("deadline_date")
            skus = t.get("skus", [])

            # Deadline evaluation
            deadline_display = "—"
            is_overdue = False
            days_overdue = 0
            is_due_today = False

            if raw_deadline:
                try:
                    if isinstance(raw_deadline, str):
                        dl_obj = _dt.strptime(raw_deadline[:10], "%Y-%m-%d").date()
                    elif hasattr(raw_deadline, "date"):
                        dl_obj = raw_deadline.date()
                    else:
                        dl_obj = raw_deadline

                    deadline_display = dl_obj.strftime("%d %b %Y")
                    if dl_obj < today_date:
                        is_overdue = True
                        days_overdue = (today_date - dl_obj).days
                    elif dl_obj == today_date:
                        is_due_today = True
                except Exception:
                    deadline_display = str(raw_deadline)

            # Deadline badges and text styling
            if is_overdue:
                deadline_badge = f"""<span style="display:inline-block; padding:4px 10px; background-color:#fee2e2; color:#b91c1c; border:1px solid #f87171; border-radius:20px; font-size:11px; font-weight:700; letter-spacing:0.3px; margin-right:6px;">&#9889; Overdue: {deadline_display} ({days_overdue}d ago)</span>"""
                deadline_row_html = f"""<span style="color:#b91c1c; font-weight:700;">&#9889; Deadline: {deadline_display} ({days_overdue} day{"s" if days_overdue > 1 else ""} overdue)</span>"""
            elif is_due_today:
                deadline_badge = f"""<span style="display:inline-block; padding:4px 10px; background-color:#fef3c7; color:#b45309; border:1px solid #fde68a; border-radius:20px; font-size:11px; font-weight:700; letter-spacing:0.3px; margin-right:6px;">&#9200; Due Today: {deadline_display}</span>"""
                deadline_row_html = f"""<span style="color:#b45309; font-weight:700;">&#9200; Deadline: Today ({deadline_display})</span>"""
            elif raw_deadline:
                deadline_badge = f"""<span style="display:inline-block; padding:4px 10px; background-color:#f1f5f9; color:#475569; border:1px solid #cbd5e1; border-radius:20px; font-size:11px; font-weight:600; margin-right:6px;">&#128197; Due: {deadline_display}</span>"""
                deadline_row_html = f"""<span style="color:#334155; font-weight:600;">&#128197; Deadline: {deadline_display}</span>"""
            else:
                deadline_badge = ""
                deadline_row_html = (
                    '<span style="color:#94a3b8;">&#128197; Deadline: —</span>'
                )

            # Status badge styles (high contrast pill)
            status_styles = {
                "Raised": "background-color:#fef3c7; color:#b45309; border:1px solid #fde68a;",
                "Accepted": "background-color:#dbeafe; color:#1d4ed8; border:1px solid #bfdbfe;",
                "In Progress": "background-color:#ede9fe; color:#6d28d9; border:1px solid #ddd6fe;",
                "On Hold": "background-color:#fee2e2; color:#b91c1c; border:1px solid #fecaca;",
                "Completed": "background-color:#dcfce7; color:#15803d; border:1px solid #bbf7d0;",
            }
            st_style = status_styles.get(
                status,
                "background-color:#f1f5f9; color:#475569; border:1px solid #cbd5e1;",
            )

            # ── Build SKU rows ────────────────────────────────────────────
            sku_rows_html = ""
            for sku in skus:
                completion_qty = sku.get("completion_qty", 0)
                if not completion_qty or completion_qty <= 0:
                    continue

                sku_code = sku.get("sku", "—")
                assigned_qty = sku.get("assigned_qty", 0)
                daily = sku.get("daily_breakdown", {})
                today_qty = daily.get(today_iso, 0)

                # Strictly filter: ONLY include SKUs that had completion qty added TODAY (> 0)
                if not today_qty or today_qty <= 0:
                    continue

                completion_qty = sku.get("completion_qty", 0)
                sku_code = sku.get("sku", "—")
                assigned_qty = sku.get("assigned_qty", 0)

                # Progress percentage (cap at 100%)
                pct = (
                    min(int((completion_qty / assigned_qty) * 100), 100)
                    if assigned_qty
                    else 0
                )
                bar_color = (
                    "#16a34a" if pct >= 100 else ("#d97706" if pct >= 50 else "#2563eb")
                )

                # Today's completed qty badge
                today_badge = f"""<span style="display:inline-block; background-color:#dcfce7; color:#15803d; border:1px solid #bbf7d0; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:700;">+{today_qty:,} today</span>"""

                sku_rows_html += f"""
                <tr bgcolor="#ffffff" style="background-color:#ffffff;">
                    <td style="padding:12px 14px; font-weight:700; color:#0f172a; border-bottom:1px solid #e2e8f0; font-size:13px; font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">
                        {sku_code}
                    </td>
                    <td align="center" style="padding:12px 14px; text-align:center; color:#334155; font-weight:600; border-bottom:1px solid #e2e8f0; font-size:13px;">
                        {assigned_qty:,}
                    </td>
                    <td align="center" style="padding:12px 14px; text-align:center; border-bottom:1px solid #e2e8f0; font-size:13px;">
                        <div>
                            <strong style="font-size:15px; color:{bar_color};">{completion_qty:,}</strong>
                            <span style="color:#94a3b8; font-size:11px; font-weight:500;"> / {assigned_qty:,}</span>
                        </div>
                        <div style="margin-top:4px;">
                            {today_badge}
                        </div>
                    </td>
                    <td align="center" style="padding:12px 14px; text-align:center; border-bottom:1px solid #e2e8f0;">
                        <div style="display:inline-block; vertical-align:middle;">
                            <div style="background-color:#e2e8f0; border-radius:6px; height:8px; width:75px; display:inline-block; vertical-align:middle; overflow:hidden;">
                                <div style="height:8px; width:{pct}%; background-color:{bar_color}; border-radius:6px;"></div>
                            </div>
                            <span style="display:inline-block; vertical-align:middle; margin-left:6px; font-size:12px; font-weight:700; color:{bar_color}; min-width:32px; text-align:right;">
                                {pct}%
                            </span>
                        </div>
                    </td>
                </tr>"""

            if not sku_rows_html:
                continue

            ticket_cards_html += f"""
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse; background-color:#ffffff; border:1px solid #cbd5e1; border-radius:10px; overflow:hidden; margin-bottom:24px;">
                <!-- Ticket Card Header -->
                <tr>
                    <td bgcolor="#f8fafc" style="background-color:#f8fafc; border-bottom:1px solid #e2e8f0; padding:14px 18px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse;">
                            <tr>
                                <td style="vertical-align:middle;">
                                    <span style="display:inline-block; background-color:#e0e7ff; color:#4338ca; font-weight:800; font-size:13px; padding:3px 8px; border-radius:6px; letter-spacing:0.5px; border:1px solid #c7d2fe;">#{ticket_id}</span>
                                    <span style="color:#0f172a; font-size:15px; font-weight:800; margin-left:8px; vertical-align:middle;">{ticket_name}</span>
                                </td>
                                <td align="right" style="vertical-align:middle; text-align:right; white-space:nowrap;">
                                    {deadline_badge}
                                    <span style="display:inline-block; padding:4px 12px; {st_style} border-radius:20px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.5px;">
                                        {status}
                                    </span>
                                </td>
                            </tr>
                            <tr>
                                <td colspan="2" style="padding-top:8px;">
                                    <span style="font-size:12px; color:#64748b; font-weight:500;">
                                        &#127991; <span style="color:#334155; font-weight:600;">{ticket_type}</span>
                                        &nbsp;&nbsp;&bull;&nbsp;&nbsp;
                                        &#127970; <span style="color:#334155; font-weight:600;">{dept}</span>
                                        &nbsp;&nbsp;&bull;&nbsp;&nbsp;
                                        &#128100; <span style="color:#334155;">{owner_email}</span>
                                        &nbsp;&nbsp;&bull;&nbsp;&nbsp;
                                        {deadline_row_html}
                                    </span>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
                <!-- SKU Table -->
                <tr>
                    <td style="padding:0;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse; font-size:13px;">
                            <thead>
                                <tr bgcolor="#f1f5f9" style="background-color:#f1f5f9;">
                                    <th align="left" style="padding:10px 14px; text-align:left; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0;">SKU</th>
                                    <th align="center" style="padding:10px 14px; text-align:center; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0;">Target Qty</th>
                                    <th align="center" style="padding:10px 14px; text-align:center; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0;">Completed (Total & Today)</th>
                                    <th align="center" style="padding:10px 14px; text-align:center; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0; width:130px;">Progress</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sku_rows_html}
                            </tbody>
                        </table>
                    </td>
                </tr>
            </table>"""

        if not ticket_cards_html:
            logging.info(
                "[Daily Completion Report] No tickets had completion quantity added today. Skipping email."
            )
            return False

        # ── Full email HTML ────────────────────────────────────────────────
        html_body = f"""<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Daily Completion Progress Report</title>
</head>
<body style="margin:0; padding:0; background-color:#f1f5f9; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#f1f5f9" style="background-color:#f1f5f9; table-layout:fixed; width:100%;">
  <tr>
    <td align="center" style="padding:28px 12px;">

      <!-- Main Container Card -->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:680px; width:100%; background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 16px rgba(15,23,42,0.08); border:1px solid #e2e8f0;">

        <!-- Top Hero Header (Solid Dark Navy with explicit bgcolor) -->
        <tr>
          <td bgcolor="#0f172a" style="background-color:#0f172a; color:#ffffff; padding:28px 24px; text-align:center;">
            <div style="font-size:11px; font-weight:700; color:#93c5fd; text-transform:uppercase; letter-spacing:2px; margin-bottom:6px;">
              HAIR DRAMA COMPANY
            </div>
            <h1 style="margin:0; font-size:22px; font-weight:800; color:#ffffff !important; line-height:1.3; letter-spacing:-0.3px;">
              &#128202; Daily Completion Progress Report
            </h1>
            <div style="margin-top:10px;">
              <span style="display:inline-block; background-color:#1e293b; color:#cbd5e1; border:1px solid #334155; padding:4px 14px; border-radius:20px; font-size:12px; font-weight:600;">
                &#128197; {today_str}
              </span>
            </div>
          </td>
        </tr>

        <!-- Intro Content -->
        <tr>
          <td style="padding:24px 24px 8px; background-color:#ffffff;">
            <p style="margin:0 0 20px; font-size:14px; color:#475569; line-height:1.6;">
              Below is the <strong>cumulative SKU completion progress</strong> for all active tickets that have at least one completion entry recorded. Each SKU provides a day-by-day breakdown of quantity added.
            </p>

            {ticket_cards_html}

          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td bgcolor="#f8fafc" style="background-color:#f8fafc; border-top:1px solid #e2e8f0; padding:22px 24px; text-align:center;">
            <p style="margin:0; font-size:12px; color:#64748b; line-height:1.5;">
              This is an automated daily report from the <strong style="color:#0f172a;">HDC Procurement System</strong>.
            </p>
            <div style="margin-top:12px;">
              <a href="https://procure.hairdrama.in/project-house/Tickets"
                 style="display:inline-block; background-color:#2563eb; color:#ffffff !important; font-size:12px; font-weight:600; padding:8px 18px; border-radius:6px; text-decoration:none;">
                View All Tickets &rarr;
              </a>
            </div>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>"""

        subject = f"Daily Completion Progress Report — {today_str}"

        msg = Message(
            subject=subject,
            recipients=recipients,
            cc=cc_recipients or [],
            html=html_body,
            sender=os.getenv("MAILDEFAULTSENDER"),
        )

        with mail.connect() as conn:
            conn.send(msg)

        print(f"Completion progress summary email sent to {recipients}")
        return True

    except Exception as e:
        print(f"Completion progress summary email FAILED: {e}")
        return False


# ─────────────────────────────────────────────────────────────────────────────
#  Ticket Completion Progress Summary Screenshot  (used by cron OpenWA WhatsApp)
# ─────────────────────────────────────────────────────────────────────────────


def save_ticket_completion_summary_screenshot(
    tickets_data, url_root=None, report_date=None
):
    """
    Renders the ticket completion summary email HTML and saves it as a temporary JPEG
    inside server/upload/. The image is served via /upload/<filename> and automatically
    deleted after 300 seconds (same lifecycle as reports.py / save_procurement_report_screenshot).

    Args:
        tickets_data : list of dicts with ticket and SKU progress data
        url_root     : Captured request.url_root from Flask request

    Returns:
        dict: {"token": str, "path": str, "public_url": str}
    """
    import imgkit
    import logging
    import uuid
    import shutil
    from PIL import Image
    from datetime import datetime as _dt, timedelta as _td, timezone as _tz

    if not tickets_data:
        return None

    IST = _tz(_td(hours=5, minutes=30))
    if report_date:
        today_iso = str(report_date)[:10]
        today_date = _dt.strptime(today_iso, "%Y-%m-%d").date()
        today_str = today_date.strftime("%d %b %Y")
    else:
        now_ist = _dt.now(IST)
        today_str = now_ist.strftime("%d %b %Y")
        today_iso = now_ist.strftime("%Y-%m-%d")
        today_date = now_ist.date()

    # ── Build one "ticket card" per ticket ──────────────────────────────
    ticket_cards_html = ""

    for t in tickets_data:
        ticket_id = t.get("ticket_id", "—")
        ticket_name = t.get("ticket_name", "—")
        ticket_type = t.get("ticket_type", "—")
        status = t.get("status", "—")
        dept = t.get("assigned_department", "—")
        owner_email = t.get("owner_email") or "—"
        raw_deadline = t.get("deadline_date")
        skus = t.get("skus", [])

        # Deadline evaluation
        deadline_display = "—"
        is_overdue = False
        days_overdue = 0
        is_due_today = False

        if raw_deadline:
            try:
                if isinstance(raw_deadline, str):
                    dl_obj = _dt.strptime(raw_deadline[:10], "%Y-%m-%d").date()
                elif hasattr(raw_deadline, "date"):
                    dl_obj = raw_deadline.date()
                else:
                    dl_obj = raw_deadline

                deadline_display = dl_obj.strftime("%d %b %Y")
                if dl_obj < today_date:
                    is_overdue = True
                    days_overdue = (today_date - dl_obj).days
                elif dl_obj == today_date:
                    is_due_today = True
            except Exception:
                deadline_display = str(raw_deadline)

        # Deadline badges and text styling
        if is_overdue:
            deadline_badge = f"""<span style="display:inline-block; padding:4px 10px; background-color:#fee2e2; color:#b91c1c; border:1px solid #f87171; border-radius:20px; font-size:11px; font-weight:700; letter-spacing:0.3px; margin-right:6px;">&#9889; Overdue: {deadline_display} ({days_overdue}d ago)</span>"""
            deadline_row_html = f"""<span style="color:#b91c1c; font-weight:700;">&#9889; Deadline: {deadline_display} ({days_overdue} day{"s" if days_overdue > 1 else ""} overdue)</span>"""
        elif is_due_today:
            deadline_badge = f"""<span style="display:inline-block; padding:4px 10px; background-color:#fef3c7; color:#b45309; border:1px solid #fde68a; border-radius:20px; font-size:11px; font-weight:700; letter-spacing:0.3px; margin-right:6px;">&#9200; Due Today: {deadline_display}</span>"""
            deadline_row_html = f"""<span style="color:#b45309; font-weight:700;">&#9200; Deadline: Today ({deadline_display})</span>"""
        elif raw_deadline:
            deadline_badge = f"""<span style="display:inline-block; padding:4px 10px; background-color:#f1f5f9; color:#475569; border:1px solid #cbd5e1; border-radius:20px; font-size:11px; font-weight:600; margin-right:6px;">&#128197; Due: {deadline_display}</span>"""
            deadline_row_html = f"""<span style="color:#334155; font-weight:600;">&#128197; Deadline: {deadline_display}</span>"""
        else:
            deadline_badge = ""
            deadline_row_html = (
                '<span style="color:#94a3b8;">&#128197; Deadline: —</span>'
            )

        # Status badge styles (high contrast pill)
        status_styles = {
            "Raised": "background-color:#fef3c7; color:#b45309; border:1px solid #fde68a;",
            "Accepted": "background-color:#dbeafe; color:#1d4ed8; border:1px solid #bfdbfe;",
            "In Progress": "background-color:#ede9fe; color:#6d28d9; border:1px solid #ddd6fe;",
            "On Hold": "background-color:#fee2e2; color:#b91c1c; border:1px solid #fecaca;",
            "Completed": "background-color:#dcfce7; color:#15803d; border:1px solid #bbf7d0;",
        }
        st_style = status_styles.get(
            status, "background-color:#f1f5f9; color:#475569; border:1px solid #cbd5e1;"
        )

        # ── Build SKU rows ────────────────────────────────────────────
        sku_rows_html = ""
        for sku in skus:

            completion_qty = sku.get("completion_qty", 0)
            if not completion_qty or completion_qty <= 0:
                continue

            sku_code = sku.get("sku", "—")
            assigned_qty = sku.get("assigned_qty", 0)

            daily = sku.get("daily_breakdown", {})
            today_qty = daily.get(today_iso, 0)

            # Strictly filter: ONLY include SKUs that had completion qty added TODAY (> 0)
            if not today_qty or today_qty <= 0:
                continue

            completion_qty = sku.get("completion_qty", 0)
            sku_code = sku.get("sku", "—")
            assigned_qty = sku.get("assigned_qty", 0)

            # Progress percentage (cap at 100%)
            pct = (
                min(int((completion_qty / assigned_qty) * 100), 100)
                if assigned_qty
                else 0
            )
            bar_color = (
                "#16a34a" if pct >= 100 else ("#d97706" if pct >= 50 else "#2563eb")
            )

            # Today's completed qty badge
            today_badge = f"""<span style="display:inline-block; background-color:#dcfce7; color:#15803d; border:1px solid #bbf7d0; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:700;">+{today_qty:,} today</span>"""

            sku_rows_html += f"""
            <tr bgcolor="#ffffff" style="background-color:#ffffff;">
                <td style="padding:12px 14px; font-weight:700; color:#0f172a; border-bottom:1px solid #e2e8f0; font-size:13px; font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">
                    {sku_code}
                </td>
                <td align="center" style="padding:12px 14px; text-align:center; color:#334155; font-weight:600; border-bottom:1px solid #e2e8f0; font-size:13px;">
                    {assigned_qty:,}
                </td>
                <td align="center" style="padding:12px 14px; text-align:center; border-bottom:1px solid #e2e8f0; font-size:13px;">
                    <div>
                        <strong style="font-size:15px; color:{bar_color};">{completion_qty:,}</strong>
                        <span style="color:#94a3b8; font-size:11px; font-weight:500;"> / {assigned_qty:,}</span>
                    </div>
                    <div style="margin-top:4px;">
                        {today_badge}
                    </div>
                </td>
                <td align="center" style="padding:12px 14px; text-align:center; border-bottom:1px solid #e2e8f0;">
                    <div style="display:inline-block; vertical-align:middle;">
                        <div style="background-color:#e2e8f0; border-radius:6px; height:8px; width:75px; display:inline-block; vertical-align:middle; overflow:hidden;">
                            <div style="height:8px; width:{pct}%; background-color:{bar_color}; border-radius:6px;"></div>
                        </div>
                        <span style="display:inline-block; vertical-align:middle; margin-left:6px; font-size:12px; font-weight:700; color:{bar_color}; min-width:32px; text-align:right;">
                            {pct}%
                        </span>
                    </div>
                </td>
            </tr>"""

        if not sku_rows_html:
            continue

        ticket_cards_html += f"""
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse; background-color:#ffffff; border:1px solid #cbd5e1; border-radius:10px; overflow:hidden; margin-bottom:24px;">
            <!-- Ticket Card Header -->
            <tr>
                <td bgcolor="#f8fafc" style="background-color:#f8fafc; border-bottom:1px solid #e2e8f0; padding:14px 18px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse;">
                        <tr>
                            <td style="vertical-align:middle;">
                                <span style="display:inline-block; background-color:#e0e7ff; color:#4338ca; font-weight:800; font-size:13px; padding:3px 8px; border-radius:6px; letter-spacing:0.5px; border:1px solid #c7d2fe;">#{ticket_id}</span>
                                <span style="color:#0f172a; font-size:15px; font-weight:800; margin-left:8px; vertical-align:middle;">{ticket_name}</span>
                            </td>
                            <td align="right" style="vertical-align:middle; text-align:right; white-space:nowrap;">
                                {deadline_badge}
                                <span style="display:inline-block; padding:4px 12px; {st_style} border-radius:20px; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.5px;">
                                    {status}
                                </span>
                            </td>
                        </tr>
                        <tr>
                            <td colspan="2" style="padding-top:8px;">
                                <span style="font-size:12px; color:#64748b; font-weight:500;">
                                    &#127991; <span style="color:#334155; font-weight:600;">{ticket_type}</span>
                                    &nbsp;&nbsp;&bull;&nbsp;&nbsp;
                                    &#127970; <span style="color:#334155; font-weight:600;">{dept}</span>
                                    &nbsp;&nbsp;&bull;&nbsp;&nbsp;
                                    &#128100; <span style="color:#334155;">{owner_email}</span>
                                    &nbsp;&nbsp;&bull;&nbsp;&nbsp;
                                    {deadline_row_html}
                                </span>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
            <!-- SKU Table -->
            <tr>
                <td style="padding:0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse; font-size:13px;">
                        <thead>
                            <tr bgcolor="#f1f5f9" style="background-color:#f1f5f9;">
                                <th align="left" style="padding:10px 14px; text-align:left; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0;">SKU</th>
                                <th align="center" style="padding:10px 14px; text-align:center; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0;">Target Qty</th>
                                <th align="center" style="padding:10px 14px; text-align:center; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0;">Completed (Total & Today)</th>
                                <th align="center" style="padding:10px 14px; text-align:center; color:#475569; font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.5px; border-bottom:2px solid #e2e8f0; width:130px;">Progress</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sku_rows_html}
                        </tbody>
                    </table>
                </td>
            </tr>
        </table>"""

    if not ticket_cards_html:
        logging.info(
            "[Daily Completion Screenshot] No tickets had completion quantity added today. Skipping screenshot."
        )
        return None

    # ── Full email HTML ────────────────────────────────────────────────
    html_body = f"""<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Daily Completion Progress Report</title>
</head>
<body style="margin:0; padding:0; background-color:#f1f5f9; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="#f1f5f9" style="background-color:#f1f5f9; table-layout:fixed; width:100%;">
  <tr>
    <td align="center" style="padding:28px 12px;">

      <!-- Main Container Card -->
      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:680px; width:100%; background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 16px rgba(15,23,42,0.08); border:1px solid #e2e8f0;">

        <!-- Top Hero Header (Solid Dark Navy with explicit bgcolor) -->
        <tr>
          <td bgcolor="#0f172a" style="background-color:#0f172a; color:#ffffff; padding:28px 24px; text-align:center;">
            <div style="font-size:11px; font-weight:700; color:#93c5fd; text-transform:uppercase; letter-spacing:2px; margin-bottom:6px;">
              HAIR DRAMA COMPANY
            </div>
            <h1 style="margin:0; font-size:22px; font-weight:800; color:#ffffff !important; line-height:1.3; letter-spacing:-0.3px;">
              &#128202; Daily Completion Progress Report
            </h1>
            <div style="margin-top:10px;">
              <span style="display:inline-block; background-color:#1e293b; color:#cbd5e1; border:1px solid #334155; padding:4px 14px; border-radius:20px; font-size:12px; font-weight:600;">
                &#128197; {today_str}
              </span>
            </div>
          </td>
        </tr>

        <!-- Intro Content -->
        <tr>
          <td style="padding:24px 24px 8px; background-color:#ffffff;">
            <p style="margin:0 0 20px; font-size:14px; color:#475569; line-height:1.6;">
              Below is the <strong>cumulative SKU completion progress</strong> for all active tickets that have at least one completion entry recorded.
            </p>

            {ticket_cards_html}

          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td bgcolor="#f8fafc" style="background-color:#f8fafc; border-top:1px solid #e2e8f0; padding:22px 24px; text-align:center;">
            <p style="margin:0; font-size:12px; color:#64748b; line-height:1.5;">
              This is an automated daily report from the <strong style="color:#0f172a;">HDC Procurement System</strong>.
            </p>
            <div style="margin-top:12px;">
              <a href="https://procure.hairdrama.in/project-house/Tickets"
                 style="display:inline-block; background-color:#2563eb; color:#ffffff !important; font-size:12px; font-weight:600; padding:8px 18px; border-radius:6px; text-decoration:none;">
                View All Tickets &rarr;
              </a>
            </div>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>"""

    # ── Locate wkhtmltoimage binary ──────────────────────────────────────────
    wkhtmltoimage_bin = (
        os.getenv("WKHTMLTOIMAGEPATH")
        or shutil.which("wkhtmltoimage")
        or "/usr/bin/wkhtmltoimage"
    )

    config = (
        imgkit.config(wkhtmltoimage=wkhtmltoimage_bin)
        if wkhtmltoimage_bin
        and (os.path.exists(wkhtmltoimage_bin) or shutil.which(wkhtmltoimage_bin))
        else None
    )

    options = {
        "format": "png",
        "width": 750,
        "quiet": "",
        "enable-local-file-access": "",
    }

    # ── Save into server/upload/ (served by the existing /upload/<filename> route) ──
    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
    os.makedirs(upload_dir, exist_ok=True)
    token = uuid.uuid4().hex
    png_filename = f"completion_summary_{token}.png"
    png_path = os.path.abspath(os.path.join(upload_dir, png_filename))

    jpeg_filename = f"completion_summary_{token}.jpeg"
    jpeg_path = os.path.abspath(os.path.join(upload_dir, jpeg_filename))

    try:
        imgkit.from_string(html_body, png_path, options=options, config=config)

        # Convert PNG to optimized JPEG (WhatsApp template standard)
        with Image.open(png_path) as img:
            rgb_img = img.convert("RGB")
            rgb_img.save(jpeg_path, "JPEG", quality=90, optimize=True)

        # Remove temporary raw PNG
        try:
            if os.path.exists(png_path):
                os.remove(png_path)
        except OSError:
            pass

        file_size = os.path.getsize(jpeg_path)
        logging.info(
            f"Completion progress screenshot converted to JPEG -> {jpeg_path} (size: {file_size} bytes)"
        )
        if file_size < 1000:
            logging.error(
                f"Completion progress screenshot is suspiciously small ({file_size} bytes) — wkhtmltoimage/Pillow may have failed silently!"
            )
    except Exception as e:
        for p in (png_path, jpeg_path):
            try:
                if os.path.exists(p):
                    os.remove(p)
            except OSError:
                pass
        logging.error(f"imgkit / jpeg conversion failed: {e}")
        raise

    img_filename = jpeg_filename
    img_path = jpeg_path

    # Build public URL (fixed production URL: https://hairdrama-internal-pbdh.onrender.com)
    base_url = (url_root or "").rstrip("/")
    if "ngrok" in base_url:
        pass
    elif not base_url or "localhost" in base_url or "127.0.0.1" in base_url:
        base_url = "https://ahoy-magnify-caddy.ngrok-free.dev"
    elif base_url.startswith("http://"):
        base_url = "https://" + base_url[len("http://") :]
    public_url = f"{base_url}/upload/{img_filename}"

    print(f"Completion progress report screenshot generated: {public_url}")

    # Delete the image after 300 seconds delay (gives WhatsApp/OpenWA time to download)
    delete_file_later(img_path, delay=300)

    return {"token": token, "path": img_path, "public_url": public_url}


# ─────────────────────────────────────────────────────────────────────────────
#  Warehouse SKU Planning Matrix Screenshot Generator (for WhatsApp Cron)
# ─────────────────────────────────────────────────────────────────────────────


def save_planning_matrix_screenshot(
    matrix_data: dict,
    url_root: str = None,
    summary_only: bool = False,
    sku_slice: tuple = None,
    part_label: str = None,
) -> dict:
    """
    Renders the Warehouse SKU Planning Matrix into a high-resolution, ultra-crisp image
    and saves it to server/upload/, returning public_url for OpenWA.
    When summary_only=True, renders just the Executive Header, Date Columns, and
    Bottom Demand Summary Row (omitting detailed SKU rows).
    When sku_slice is provided, renders a chunk (e.g. Part 1: SKUs 1-22) to avoid
    WhatsApp's vertical downscaling and compression blur.
    """
    import os
    import shutil
    import uuid
    import logging
    from PIL import Image
    import imgkit
    from datetime import datetime as _dt, timedelta as _td, timezone as _tz

    IST = _tz(_td(hours=5, minutes=30))
    now_ist = _dt.now(IST)
    today_date = now_ist.date()
    today_str = today_date.strftime("%Y-%m-%d")

    grand_total = matrix_data.get("grand_total", 0)
    grand_completed = matrix_data.get("grand_completed", 0)
    overdue_qty = matrix_data.get("overdue_qty", 0)
    today_qty = matrix_data.get("today_qty", 0)
    upcoming_qty = matrix_data.get("upcoming_qty", 0)
    sku_count = matrix_data.get("sku_count", 0)
    ticket_count = matrix_data.get("ticket_count", 0)
    deadlines = matrix_data.get("deadlines", [])
    all_sku_rows = matrix_data.get("sku_rows", [])

    # Always compute complete column totals over ALL SKUs so bottom row is 100% accurate
    col_totals = {d: {"qty": 0, "completed": 0} for d in deadlines}
    for r in all_sku_rows:
        dates_map = r.get("dates", {})
        for dl in deadlines:
            cell = dates_map.get(dl)
            if cell and cell.get("qty", 0) > 0:
                col_totals[dl]["qty"] += cell.get("qty", 0)
                col_totals[dl]["completed"] += cell.get("completion_qty", 0)

    # Determine which rows to render
    if summary_only:
        render_rows = []
    elif sku_slice:
        start_idx, end_idx = sku_slice
        render_rows = (
            all_sku_rows[start_idx:end_idx]
            if end_idx is not None
            else all_sku_rows[start_idx:]
        )
    else:
        render_rows = all_sku_rows

    accent_colors = ["#2563eb", "#059669", "#d97706", "#4f46e5"]

    # Column headers HTML
    th_cols_html = ""
    for idx, dl in enumerate(deadlines):
        if dl == "No Deadline":
            th_cols_html += """
            <th align="center" style="padding:14px 12px; background-color:#f1f5f9; color:#475569; font-size:11px; text-transform:uppercase; border:1px solid #cbd5e1; width:150px;">
                <div>NO DEADLINE</div>
            </th>"""
        else:
            try:
                d_obj = _dt.strptime(dl[:10], "%Y-%m-%d").date()
                day_name = d_obj.strftime("%a").upper()
                date_disp = d_obj.strftime("%d %b")
                diff = (d_obj - today_date).days

                if diff < 0:
                    badge = f'<div style="display:inline-block; margin-top:4px; padding:2px 8px; background-color:#fee2e2; color:#991b1b; border-radius:12px; font-size:10px; font-weight:800;">{abs(diff)}d overdue</div>'
                    th_color = "#991b1b"
                elif diff == 0:
                    badge = '<div style="display:inline-block; margin-top:4px; padding:2px 8px; background-color:#fef3c7; color:#92400e; border-radius:12px; font-size:10px; font-weight:800;">TODAY</div>'
                    th_color = "#92400e"
                else:
                    badge = f'<div style="display:inline-block; margin-top:4px; font-size:10px; color:#475569; font-weight:700;">in {diff}d</div>'
                    th_color = "#0f172a"

                th_cols_html += f"""
                <th align="center" style="padding:14px 12px; background-color:#f1f5f9; color:{th_color}; border:1px solid #cbd5e1; width:150px;">
                    <div style="font-size:11px; font-weight:800; color:#475569; text-transform:uppercase;">{day_name}</div>
                    <div style="font-size:17px; font-weight:900; margin-top:2px; color:#0f172a;">{date_disp}</div>
                    {badge}
                </th>"""
            except Exception:
                th_cols_html += f"""<th align="center" style="padding:12px; background-color:#f1f5f9; border:1px solid #cbd5e1;">{dl}</th>"""

    # Rows HTML
    tbody_html = ""
    for r in render_rows:
        sku_code = r.get("sku_code", "—")
        prod_name = r.get("product_name", "")
        planned_total = r.get("planned_total", 0)
        completed_total = r.get("completed_total", 0)
        pct = r.get("pct", 0)
        dates_map = r.get("dates", {})

        pct_badge_color = (
            "#15803d" if pct >= 80 else ("#b45309" if pct >= 50 else "#1d4ed8")
        )
        pct_badge_bg = (
            "#dcfce7" if pct >= 80 else ("#fef3c7" if pct >= 50 else "#dbeafe")
        )

        cells_html = ""
        for idx, dl in enumerate(deadlines):
            cell = dates_map.get(dl)
            if not cell or cell.get("qty", 0) <= 0:
                cells_html += '<td align="center" style="padding:14px 10px; border:1px solid #cbd5e1; color:#94a3b8; font-size:14px; font-weight:700;">-</td>'
            else:
                q = cell.get("qty", 0)
                cq = cell.get("completion_qty", 0)
                t_ids = cell.get("ticket_ids", [])
                line_color = accent_colors[idx % len(accent_colors)]
                t_badge = (
                    f'<div style="color:#64748b; font-size:10px; font-weight:700; margin-top:2px;">#{t_ids[0]}</div>'
                    if t_ids
                    else ""
                )
                comp_badge = (
                    f'<div style="color:#15803d; font-size:12px; font-weight:900; margin-top:4px;">✓ {cq:,}</div>'
                    if cq > 0
                    else ""
                )

                cells_html += f"""
                <td align="center" style="padding:14px 10px; border:1px solid #cbd5e1; vertical-align:middle;">
                    <div style="font-size:17px; font-weight:900; color:{line_color if q > 5000 else '#0f172a'};">{q:,}</div>
                    <div style="width:50px; height:3px; background-color:{line_color}; border-radius:2px; margin:4px auto 0;"></div>
                    {comp_badge}
                    {t_badge}
                </td>"""

        tbody_html += f"""
        <tr style="background-color:#ffffff;">
            <!-- SKU Column (High contrast dark fonts for instant readability) -->
            <td style="padding:14px 16px; border:1px solid #cbd5e1; vertical-align:middle;">
                <div style="display:flex; align-items:flex-start; gap:12px;">
                    <div style="width:40px; height:40px; border-radius:8px; background:linear-gradient(135deg, #f8fafc, #e2e8f0); border:1px solid #cbd5e1; display:flex; align-items:center; justify-content:center; font-size:16px; flex-shrink:0;">
                        📦
                    </div>
                    <div style="flex:1; min-width:0;">
                        <div style="display:flex; align-items:center; gap:6px;">
                            <span style="font-size:15px; font-weight:900; color:#020617; font-family:'SFMono-Regular',Consolas,monospace;">{sku_code}</span>
                            <span style="font-size:9px; font-weight:800; background-color:#ede9fe; color:#6d28d9; padding:2px 6px; border-radius:4px; text-transform:uppercase;">SET</span>
                            <span style="font-size:9px; font-weight:800; background-color:#f1f5f9; color:#475569; padding:2px 6px; border-radius:4px; text-transform:uppercase;">PCS</span>
                        </div>
                        <div style="font-size:13px; font-weight:600; color:#1e293b; margin-top:3px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:250px;">
                            {prod_name}
                        </div>
                        <div style="margin-top:6px; display:flex; align-items:center; justify-content:space-between;">
                            <div>
                                <span style="font-size:13px; font-weight:900; color:#1d4ed8;">{completed_total:,}</span>
                                <span style="font-size:12px; color:#475569; font-weight:700;"> / {planned_total:,}</span>
                            </div>
                            <span style="font-size:11px; font-weight:900; background-color:{pct_badge_bg}; color:{pct_badge_color}; padding:2px 8px; border-radius:12px;">
                                {pct}%
                            </span>
                        </div>
                        <div style="width:100%; height:4px; background-color:#e2e8f0; border-radius:2px; margin-top:4px; overflow:hidden;">
                            <div style="width:{pct}%; height:4px; background-color:#1d4ed8; border-radius:2px;"></div>
                        </div>
                    </div>
                </div>
            </td>

            {cells_html}

            <!-- Consolidated Total Column -->
            <td align="center" style="padding:14px 12px; border:1px solid #cbd5e1; background-color:#faf5ff; vertical-align:middle;">
                <div style="font-size:18px; font-weight:900; color:#4338ca;">{planned_total:,}</div>
                <div style="width:70px; height:3px; background-color:#818cf8; border-radius:2px; margin:4px auto 0;"></div>
                <div style="font-size:11px; font-weight:800; color:#4338ca; margin-top:4px;">{completed_total:,} done - {pct}%</div>
            </td>
        </tr>"""

    # Bottom summary row HTML
    total_cells_html = ""
    for idx, dl in enumerate(deadlines):
        tq = col_totals[dl]["qty"]
        tc = col_totals[dl]["completed"]
        pct_col = min(100, int((tc / tq) * 100)) if tq else 0
        line_color = accent_colors[idx % len(accent_colors)]
        comp_text = (
            f'<div style="font-size:12px; color:#86efac; font-weight:900; margin-top:4px;">✓ {tc:,} · {pct_col}%</div>'
            if tc > 0
            else '<div style="font-size:12px; color:#64748b; margin-top:4px;">—</div>'
        )

        total_cells_html += f"""
        <td align="center" style="padding:16px 10px; border:1px solid #1e293b; vertical-align:middle;">
            <div style="font-size:19px; font-weight:900; color:#ffffff;">{tq:,}</div>
            <div style="width:60px; height:3px; background-color:{line_color}; border-radius:2px; margin:4px auto 0;"></div>
            {comp_text}
        </td>"""

    grand_pct = (
        min(100, int((grand_completed / grand_total) * 100)) if grand_total else 0
    )

    if summary_only:
        badge_text = "EXECUTIVE SUMMARY"
        badge_style = "background-color:rgba(16,185,129,0.25); color:#6ee7b7; border:1px solid rgba(110,231,183,0.4);"
        sub_title = (
            "Daily Summary by Packing Deadline · Total Demand &amp; Packed Status"
        )
        sku_col_title = "METRIC / STATUS"
        sku_col_sub = f"Consolidated totals across {sku_count} SKUs"
    elif part_label:
        badge_text = part_label
        badge_style = "background-color:rgba(99,102,241,0.25); color:#a5b4fc; border:1px solid rgba(165,180,252,0.3);"
        sub_title = f"Effective Deadline · Packing &amp; Assembly Schedule ({len(render_rows)} of {sku_count} SKUs)"
        sku_col_title = "SKU &amp; PRODUCT DETAILS"
        sku_col_sub = "Packed ✓ / Planned qty · High priority items highlighted"
    else:
        badge_text = "FULL MATRIX REPORT"
        badge_style = "background-color:rgba(99,102,241,0.25); color:#a5b4fc; border:1px solid rgba(165,180,252,0.3);"
        sub_title = "Effective Deadline · Packing &amp; Assembly Schedule"
        sku_col_title = "SKU &amp; PRODUCT DETAILS"
        sku_col_sub = "Packed ✓ / Planned qty · SET items highlighted"

    full_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Warehouse SKU Planning Matrix</title>
<style>
  * {{ box-sizing: border-box; }}
  body {{ margin:0; padding:20px; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; background-color:#0b0f19; color:#0f172a; -webkit-font-smoothing:antialiased; }}
  .matrix-wrapper {{ max-width:1400px; margin:0 auto; background-color:#ffffff; border-radius:16px; overflow:hidden; box-shadow:0 25px 60px rgba(0,0,0,0.4); border:2px solid #1e293b; }}
  table {{ border-collapse:collapse; width:100%; }}
</style>
</head>
<body>

<div class="matrix-wrapper">

  <!-- Header -->
  <div style="background-color:#020617; padding:18px 24px; color:#ffffff; position:relative; border-bottom:1px solid #1e293b;">
    <div style="position:absolute; top:0; left:0; right:0; height:4px; background:linear-gradient(90deg, #3b82f6, #6366f1, #10b981);"></div>

    <div style="display:flex; justify-content:space-between; align-items:center;">
      <div style="display:flex; align-items:center; gap:12px;">
        <div style="width:38px; height:38px; border-radius:10px; background-color:rgba(99,102,241,0.2); border:1px solid rgba(99,102,241,0.4); display:flex; align-items:center; justify-content:center; font-size:20px;">
          📊
        </div>
        <div>
          <div style="display:flex; align-items:center; gap:8px;">
            <h1 style="margin:0; font-size:18px; font-weight:900; letter-spacing:-0.3px; color:#ffffff;">Warehouse SKU Planning Matrix</h1>
            <span style="font-size:10px; font-weight:800; {badge_style} padding:3px 10px; border-radius:12px; text-transform:uppercase;">{badge_text}</span>
          </div>
          <p style="margin:3px 0 0; font-size:12px; color:#94a3b8; font-weight:600;">{sub_title}</p>
        </div>
      </div>

      <!-- KPI Pills -->
      <div style="display:flex; align-items:center; gap:12px; font-size:12px; background-color:#0f172a; padding:8px 18px; border-radius:10px; border:1px solid #334155;">
        <span style="color:#94a3b8; font-weight:600;">Total:</span>
        <strong style="color:#ffffff; font-size:14px; font-weight:900;">{grand_total:,}</strong>
        <span style="color:#334155;">|</span>
        <strong style="color:#f87171; font-weight:900;">{overdue_qty:,}</strong> <span style="color:#f87171; font-weight:700;">overdue</span>
        <span style="color:#334155;">|</span>
        <strong style="color:#fbbf24; font-weight:900;">{today_qty:,}</strong> <span style="color:#fbbf24; font-weight:700;">today</span>
        <span style="color:#334155;">|</span>
        <strong style="color:#34d399; font-weight:900;">{upcoming_qty:,}</strong> <span style="color:#34d399; font-weight:700;">upcoming</span>
        <span style="color:#334155;">|</span>
        <span style="color:#94a3b8; font-weight:700;">{sku_count} SKUs · {ticket_count} tickets</span>
      </div>
    </div>
  </div>

  <!-- Table -->
  <div style="overflow-x:auto;">
    <table>
      <thead>
        <tr>
          <th align="left" style="padding:14px 18px; background-color:#f1f5f9; color:#1e293b; font-size:11px; font-weight:900; text-transform:uppercase; letter-spacing:0.5px; border:1px solid #cbd5e1; width:300px;">
            <div>{sku_col_title}</div>
            <div style="font-size:10px; color:#64748b; font-weight:700; text-transform:none; margin-top:2px;">{sku_col_sub}</div>
          </th>
          {th_cols_html}
          <th align="center" style="padding:14px 16px; background-color:#faf5ff; color:#6d28d9; font-size:11px; font-weight:900; text-transform:uppercase; letter-spacing:0.5px; border:1px solid #cbd5e1; width:170px;">
            CONSOLIDATED TOTAL
          </th>
        </tr>
      </thead>
      <tbody>
        {tbody_html}
      </tbody>
      <tfoot>
        <tr style="background-color:#020617; color:#ffffff;">
          <td style="padding:16px 20px; border:1px solid #1e293b;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:14px; font-weight:900; text-transform:uppercase; letter-spacing:0.5px; color:#ffffff;">TOTAL DEMAND</span>
              <span style="font-size:11px; font-weight:800; background-color:#1e293b; color:#94a3b8; padding:2px 8px; border-radius:6px;">{sku_count} SKUs</span>
            </div>
            <div style="font-size:13px; color:#4ade80; font-weight:900; margin-top:4px;">
              ✓ {grand_completed:,} packed
              <span style="display:inline-block; margin-left:6px; font-size:10px; background-color:rgba(74,222,128,0.2); color:#4ade80; padding:1px 6px; border-radius:10px; font-weight:900;">{grand_pct}%</span>
            </div>
            <div style="width:100%; height:4px; background-color:#1e293b; border-radius:2px; margin-top:6px; overflow:hidden;">
              <div style="width:{grand_pct}%; height:4px; background-color:#4ade80; border-radius:2px;"></div>
            </div>
          </td>
          {total_cells_html}
          <td align="center" style="padding:16px 12px; background-color:#312e81; border:1px solid #4338ca;">
            <div style="font-size:22px; font-weight:900; color:#ffffff;">{grand_total:,}</div>
            <div style="width:70px; height:3px; background-color:#a5b4fc; border-radius:2px; margin:4px auto 0;"></div>
            <div style="font-size:13px; color:#86efac; font-weight:900; margin-top:4px;">✓ {grand_completed:,} · {grand_pct}%</div>
          </td>
        </tr>
      </tfoot>
    </table>
  </div>

</div>

</body>
</html>"""

    # Locate wkhtmltoimage
    wkhtmltoimage_bin = (
        os.getenv("WKHTMLTOIMAGE_PATH")
        or shutil.which("wkhtmltoimage")
        or "/usr/bin/wkhtmltoimage"
    )

    config = (
        imgkit.config(wkhtmltoimage=wkhtmltoimage_bin)
        if wkhtmltoimage_bin
        and (os.path.exists(wkhtmltoimage_bin) or shutil.which(wkhtmltoimage_bin))
        else None
    )

    # Use zoom 1.35 and 1400 width to render high-DPI crystal clear fonts
    options = {
        "format": "png",
        "width": 1400,
        "zoom": "1.35",
        "quality": 100,
        "enable-local-file-access": None,
        "disable-smart-width": None,
    }

    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
    os.makedirs(upload_dir, exist_ok=True)
    token = uuid.uuid4().hex

    if summary_only:
        file_prefix = "matrix_summary"
    elif part_label and "PART 1" in part_label.upper():
        file_prefix = "matrix_part1"
    elif part_label and "PART 2" in part_label.upper():
        file_prefix = "matrix_part2"
    else:
        file_prefix = "matrix_report"

    png_filename = f"{file_prefix}_{token}.png"
    png_path = os.path.abspath(os.path.join(upload_dir, png_filename))
    jpeg_filename = f"{file_prefix}_{token}.jpeg"
    jpeg_path = os.path.abspath(os.path.join(upload_dir, jpeg_filename))

    try:
        imgkit.from_string(full_html, png_path, options=options, config=config)

        # Save with subsampling=0 to prevent text edge blur and preserve 100% color crispness
        with Image.open(png_path) as img:
            rgb_img = img.convert("RGB")
            rgb_img.save(jpeg_path, "JPEG", quality=95, optimize=True, subsampling=0)

        try:
            if os.path.exists(png_path):
                os.remove(png_path)
        except OSError:
            pass
    except Exception as e:
        for p in (png_path, jpeg_path):
            try:
                if os.path.exists(p):
                    os.remove(p)
            except OSError:
                pass
        logging.error(f"Planning matrix imgkit failed: {e}")
        raise

    base_url = (
        os.getenv("SERVER_PUBLIC_URL")
        or os.getenv("RENDER_EXTERNAL_URL")
        or (url_root or "").rstrip("/")
    )
    if "ngrok" in base_url:
        pass
    elif not base_url or "localhost" in base_url or "127.0.0.1" in base_url:
        base_url = "https://ahoy-magnify-caddy.ngrok-free.dev"
    elif base_url.startswith("http://"):
        base_url = "https://" + base_url[len("http://") :]
    public_url = f"{base_url}/upload/{jpeg_filename}"

    delete_file_later(jpeg_path, delay=300)

    return {"token": token, "path": jpeg_path, "public_url": public_url}


# ---------------------------------------------------------------------------
# Warehouse Ticket – SKU Stock-Shortage Email
# ---------------------------------------------------------------------------

WAREHOUSE_TICKET_SKU_RECIPIENT = "bhavin.solanki@hairdramacompany.com"


def _build_warehouse_ticket_sku_email_html(
    ticket_id: int,
    ticket_name: str,
    deadline,
    short_stock_items: list,
) -> str:
    """
    Builds an HTML email body for the Warehouse Ticket SKU stock-shortage
    notification.

    short_stock_items: list of dicts with keys:
        - sku_code     : str        – product SKU / code
        - sku_name     : str        – product name
        - is_bundle    : bool       – whether the parent product is a bundle
        - component    : str | None – component SKU code (bundles only)
        - required_qty : int/float  – shortfall deficit (requested − available)
    """

    deadline_str = str(deadline) if deadline else "N/A"

    if not short_stock_items:
        shortage_rows = """
            <tr>
              <td colspan="5"
                  style="text-align:center; padding:16px; color:#6b7280; font-style:italic;">
                All SKUs have sufficient stock.
              </td>
            </tr>"""
    else:
        rows = []
        for item in short_stock_items:
            sku_code = item.get("sku_code", "—")
            sku_name = item.get("sku_name", "—")
            required_qty = item.get("required_qty", 0)
            is_bundle = item.get("is_bundle", False)
            component = item.get("component", None)

            badge = (
                '<span style="background:#fef3c7;color:#92400e;font-size:11px;'
                'padding:2px 6px;border-radius:4px;font-weight:600;">Bundle</span>'
                if is_bundle
                else '<span style="background:#e0f2fe;color:#0369a1;font-size:11px;'
                'padding:2px 6px;border-radius:4px;font-weight:600;">Single</span>'
            )

            component_cell = (
                f'<td style="padding:10px 12px; border-bottom:1px solid #e5e7eb; '
                f'font-size:13px; color:#374151;">{component or "—"}</td>'
            )

            rows.append(
                f"""<tr>
              <td style="padding:10px 12px; border-bottom:1px solid #e5e7eb; font-size:13px; color:#374151;">{sku_code}</td>
              <td style="padding:10px 12px; border-bottom:1px solid #e5e7eb; font-size:13px; color:#374151;">{sku_name}</td>
              <td style="padding:10px 12px; border-bottom:1px solid #e5e7eb; font-size:13px; text-align:center;">{badge}</td>
              {component_cell}
              <td style="padding:10px 12px; border-bottom:1px solid #e5e7eb; font-size:13px; font-weight:700; color:#dc2626; text-align:center;">{required_qty}</td>
            </tr>"""
            )
        shortage_rows = "\n".join(rows)

    alert_block = (
        ""
        if not short_stock_items
        else f"""
        <div style="background:#fef2f2; border:1px solid #fca5a5; border-radius:6px;
                    padding:12px 16px; margin-bottom:20px;">
          <p style="margin:0; color:#b91c1c; font-size:14px; font-weight:600;">
            ⚠️ {len(short_stock_items)} SKU(s) have insufficient stock for this ticket.
          </p>
        </div>"""
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Warehouse Ticket – SKU Stock Alert</title>
</head>
<body style="margin:0; padding:0; font-family:Arial, sans-serif; background:#f3f4f6;">
<table width="100%" cellpadding="0" cellspacing="0"
       style="background:#f3f4f6; padding:30px 0;">
  <tr>
    <td align="center">
      <table width="620" cellpadding="0" cellspacing="0"
             style="background:#ffffff; border-radius:10px;
                    box-shadow:0 2px 8px rgba(0,0,0,0.08); overflow:hidden;">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#1d4ed8,#2563eb);
                     padding:24px 28px;">
            <h1 style="margin:0; color:#ffffff; font-size:20px; font-weight:700;">
              📦 Warehouse Ticket – SKU Stock Alert
            </h1>
            <p style="margin:6px 0 0; color:#bfdbfe; font-size:13px;">
              SKUs were saved on ticket #{ticket_id}. Stock shortage details below.
            </p>
          </td>
        </tr>

        <!-- Ticket Details -->
        <tr>
          <td style="padding:24px 28px 8px;">
            {alert_block}
            <table cellpadding="0" cellspacing="0"
                   style="width:100%; border:1px solid #e5e7eb; border-radius:6px;
                          background:#f9fafb; margin-bottom:20px;">
              <tr>
                <td style="padding:12px 16px; font-size:13px; color:#6b7280;
                           border-bottom:1px solid #e5e7eb; width:35%;">
                  <strong>Ticket ID</strong>
                </td>
                <td style="padding:12px 16px; font-size:14px; color:#111827;
                           border-bottom:1px solid #e5e7eb; font-weight:600;">
                  #{ticket_id}
                </td>
              </tr>
              <tr>
                <td style="padding:12px 16px; font-size:13px; color:#6b7280;
                           border-bottom:1px solid #e5e7eb;">
                  <strong>Ticket Name</strong>
                </td>
                <td style="padding:12px 16px; font-size:14px; color:#111827;
                           border-bottom:1px solid #e5e7eb;">
                  {ticket_name or "N/A"}
                </td>
              </tr>
              <tr>
                <td style="padding:12px 16px; font-size:13px; color:#6b7280;">
                  <strong>Deadline</strong>
                </td>
                <td style="padding:12px 16px; font-size:14px; color:#111827;">
                  {deadline_str}
                </td>
              </tr>
            </table>

            <!-- SKU Table -->
            <h3 style="color:#1e3a8a; font-size:15px; margin:0 0 10px;">
              SKU Stock Status
            </h3>
            <table cellpadding="0" cellspacing="0"
                   style="width:100%; border:1px solid #e5e7eb; border-radius:6px;
                          border-collapse:collapse; font-size:13px;">
              <thead>
                <tr style="background:#eff6ff;">
                  <th style="padding:10px 12px; text-align:left; font-size:12px;
                             font-weight:700; color:#1d4ed8;
                             border-bottom:2px solid #bfdbfe;">SKU Code</th>
                  <th style="padding:10px 12px; text-align:left; font-size:12px;
                             font-weight:700; color:#1d4ed8;
                             border-bottom:2px solid #bfdbfe;">SKU Name</th>
                  <th style="padding:10px 12px; text-align:center; font-size:12px;
                             font-weight:700; color:#1d4ed8;
                             border-bottom:2px solid #bfdbfe;">Type</th>
                  <th style="padding:10px 12px; text-align:left; font-size:12px;
                             font-weight:700; color:#1d4ed8;
                             border-bottom:2px solid #bfdbfe;">Component SKU</th>
                  <th style="padding:10px 12px; text-align:center; font-size:12px;
                             font-weight:700; color:#dc2626;
                             border-bottom:2px solid #bfdbfe;">Required Qty</th>
                </tr>
              </thead>
              <tbody>
                {shortage_rows}
              </tbody>
            </table>
          </td>
        </tr>

        <!-- Footer -->
        <tr>

          <td style="padding:20px 28px; border-top:1px solid #e5e7eb;
                     background:#f9fafb; text-align:center;">
            <p style="margin:0; font-size:11px; color:#9ca3af;">
              This is an automated notification from the HairDrama Internal System.
              &nbsp;|&nbsp; Tech Team – HDC
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>"""


def send_warehouse_ticket_sku_email(
    ticket_id: int,
    ticket_name: str,
    deadline,
    short_stock_items: list,
) -> None:
    """
    Sends an HTML stock-shortage notification email asynchronously when SKUs
    are saved on a Warehouse Ticket.  Only fires when short_stock_items is
    non-empty.

    After the email is sent, renders the same HTML to a JPEG (saved in
    server/upload/) and sends it to WhatsApp via OpenWA:
        - Phone : +919106581212
        - Chat ID: 40145143247025@lid

    short_stock_items: list of dicts (see _build_warehouse_ticket_sku_email_html).
    """
    # WhatsApp target (fixed per project spec)
    _WA_CHAT_ID = "40145143247025@lid"
    _WA_PHONE = "+919106581212"
    # ── WhatsApp target (fixed per project spec) ───────────────────────────

    app = current_app._get_current_object()

    def _html_to_jpeg(html_body: str) -> dict | None:
        """
        Renders *html_body* to a JPEG using the same imgkit/Pillow pipeline
        as save_procurement_report_screenshot().

        Returns {"path": str, "public_url": str} on success, None on failure.
        """
        import uuid
        import shutil
        import logging
        import imgkit
        from PIL import Image

        # ── wkhtmltoimage binary ─────────────────────────────────────────────
        wkhtmltoimage_bin = (
            os.getenv("WKHTMLTOIMAGEPATH")
            or shutil.which("wkhtmltoimage")
            or "/usr/bin/wkhtmltoimage"
        )
        config = (
            imgkit.config(wkhtmltoimage=wkhtmltoimage_bin)
            if wkhtmltoimage_bin
            and (os.path.exists(wkhtmltoimage_bin) or shutil.which(wkhtmltoimage_bin))
            else None
        )

        options = {
            "format": "png",
            "width": 750,
            "quiet": "",
            "enable-local-file-access": "",
        }

        # ── Save into server/upload/ ─────────────────────────────────────────
        upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
        os.makedirs(upload_dir, exist_ok=True)

        token = uuid.uuid4().hex
        png_filename = f"wh_ticket_sku_{token}.png"
        jpeg_filename = f"wh_ticket_sku_{token}.jpeg"
        png_path = os.path.abspath(os.path.join(upload_dir, png_filename))
        jpeg_path = os.path.abspath(os.path.join(upload_dir, jpeg_filename))

        try:
            imgkit.from_string(html_body, png_path, options=options, config=config)

            with Image.open(png_path) as img:
                rgb_img = img.convert("RGB")
                rgb_img.save(jpeg_path, "JPEG", quality=90, optimize=True)

            try:
                if os.path.exists(png_path):
                    os.remove(png_path)
            except OSError:
                pass

            file_size = os.path.getsize(jpeg_path)
            if file_size < 1000:
                logging.warning(
                    f"[WH-Ticket-SKU] Screenshot suspiciously small "
                    f"({file_size} bytes) — wkhtmltoimage may have failed silently."
                )

        except Exception as exc:
            for p in (png_path, jpeg_path):
                try:
                    if os.path.exists(p):
                        os.remove(p)
                except OSError:
                    pass
            logging.error(f"[WH-Ticket-SKU] imgkit/Pillow failed: {exc}")
            return None

        # ── Build public URL ─────────────────────────────────────────────────
        base_url = "https://ca-procure-api-prod-v2.calmglacier-0065ac67.centralindia.azurecontainerapps.io"
        public_url = f"{base_url}/upload/{jpeg_filename}"

        logging.info(f"[WH-Ticket-SKU] Screenshot saved → {public_url}")

        # Auto-delete after 300 s (gives OpenWA enough time to download)
        delete_file_later(jpeg_path, delay=300)

        return {"path": jpeg_path, "public_url": public_url}

    def _task():
        with app.app_context():
            # ── 1. Build HTML body ───────────────────────────────────────────
            html_body = _build_warehouse_ticket_sku_email_html(
                ticket_id=ticket_id,
                ticket_name=ticket_name,
                deadline=deadline,
                short_stock_items=short_stock_items,
            )

            # ── 2. Send email ────────────────────────────────────────────────
            try:
                mail = setup_mail()
                subject = (
                    f"⚠️ Stock Alert – Ticket #{ticket_id} SKUs Updated"
                    if short_stock_items
                    else f"✅ Ticket #{ticket_id} SKUs Updated"
                )
                msg = Message(
                    subject=subject,
                    recipients=[WAREHOUSE_TICKET_SKU_RECIPIENT],
                    html=html_body,
                    sender=os.getenv("MAILDEFAULTSENDER"),
                )
                with mail.connect() as conn:
                    conn.send(msg)
                print(
                    f"✅ Warehouse ticket SKU email sent for ticket #{ticket_id} "
                    f"to {WAREHOUSE_TICKET_SKU_RECIPIENT}"
                )
            except Exception as exc:
                print(
                    f"❌ Warehouse ticket SKU email FAILED for ticket #{ticket_id}: {exc}"
                )

            # ── 3. Render HTML → JPEG ────────────────────────────────────────
            try:
                result = _html_to_jpeg(html_body)
                if not result:
                    print(
                        f"[WH-Ticket-SKU] Screenshot generation failed for ticket #{ticket_id} — skipping WhatsApp send."
                    )
                    return

                # ── 4. Send screenshot via OpenWA ────────────────────────────
                from core.libs.openwa import send_image_to_whatsapp

                shortage_note = (
                    f"⚠️ *{len(short_stock_items)} SKU(s)* have insufficient stock."
                    if short_stock_items
                    else "✅ All SKUs have sufficient stock."
                )
                caption = (
                    f"📦 *Warehouse Ticket #{ticket_id}* – SKU Stock Alert\n"
                    f"*Name:* {ticket_name or 'N/A'}\n"
                    f"*Deadline:* {deadline or 'N/A'}\n"
                    f"{shortage_note}"
                )

                success = send_image_to_whatsapp(
                    image_url=result["public_url"],
                    caption=caption,
                    targets=[_WA_CHAT_ID],
                )

                if success:
                    print(
                        f"✅ WhatsApp screenshot sent for ticket #{ticket_id} "
                        f"to {_WA_PHONE} ({_WA_CHAT_ID})"
                    )
                else:
                    print(
                        f"❌ WhatsApp screenshot send FAILED for ticket #{ticket_id} "
                        f"to {_WA_PHONE} ({_WA_CHAT_ID})"
                    )

            except Exception as exc:
                print(
                    f"❌ WhatsApp screenshot step FAILED for ticket #{ticket_id}: {exc}"
                )

    thread = threading.Thread(target=_task, daemon=True)
    thread.start()


# ---------------------------------------------------------------------------
# Job Work PO – Material Issue Page Generator
# ---------------------------------------------------------------------------


def generate_jobwork_material_html(
    plan_name: str,
    sku_sections: list,
) -> str:
    """
    Build a self-contained HTML page that shows the Job Work material issue
    details to be appended to the vendor PO PDF.

    Args:
        plan_name    : The job work plan name (e.g. "JWP-2024-001").
        sku_sections : list of dicts, one per master SKU:
                       {
                         "master_sku": str,
                         "master_sku_name": str,
                         "issue_rows": list of {component_sku, component_name, issued_qty, uom}
                       }

    Returns:
        HTML string (UTF-8 encoded, ready for imgkit).
    """

    def _build_rows(issue_rows: list) -> str:
        if not issue_rows:
            return """
        <tr>
            <td colspan="4" style="padding:12px;text-align:center;color:#888;">
                No material issued records found.
            </td>
        </tr>"""
        row_html = ""
        for i, row in enumerate(issue_rows):
            bg = "#f9f9f9" if i % 2 == 0 else "#ffffff"
            component_sku = row.get("component_sku") or "—"
            component_name = row.get("component_name") or "—"
            qty_raw = row.get("issued_qty")
            try:
                qty_str = f"{float(qty_raw):g}" if qty_raw is not None else "—"
            except (TypeError, ValueError):
                qty_str = str(qty_raw) if qty_raw else "—"
            uom = row.get("uom") or "—"
            row_html += f"""
        <tr style="background:{bg};">
            <td style="padding:8px 12px;border-bottom:1px solid #e0e0e0;">{component_sku}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e0e0e0;">{component_name}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e0e0e0;text-align:center;">{qty_str}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e0e0e0;text-align:center;">{uom}</td>
        </tr>"""
        return row_html

    sections_html = ""
    for sec in sku_sections:
        master_sku = sec.get("master_sku") or "—"
        master_sku_name = sec.get("master_sku_name") or ""
        desc_html = (
            f'<span style="font-size:12px;color:#666;font-style:italic;margin-left:6px;">{master_sku_name}</span>'
            if master_sku_name
            else ""
        )
        rows_html = _build_rows(sec.get("issue_rows", []))
        sections_html += f"""
  <div class="sku-section">
    <div class="sku-section-header">
      <span class="sku-label">Master SKU:</span>
      <span class="sku-badge">{master_sku}</span>
      {desc_html}
    </div>
    <table>
      <thead>
        <tr>
          <th>Component SKU</th>
          <th>Name</th>
          <th>Qty Issued</th>
          <th>UOM</th>
        </tr>
      </thead>
      <tbody>
        {rows_html}
      </tbody>
    </table>
  </div>"""

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<style>
  body {{
    font-family: 'Segoe UI', Arial, sans-serif;
    margin: 0;
    padding: 24px 32px;
    color: #1a1a1a;
    background: #ffffff;
  }}
  .page-header {{
    border-bottom: 3px solid #1a1a1a;
    margin-bottom: 22px;
    padding-bottom: 10px;
  }}
  .page-header h2 {{
    margin: 0 0 2px 0;
    font-size: 18px;
    color: #111;
  }}
  .page-header .plan-name {{
    font-size: 13px;
    color: #555;
    margin: 0;
  }}
  .sku-section {{
    margin-bottom: 28px;
  }}
  .sku-section-header {{
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
  }}
  .sku-label {{
    font-size: 13px;
    font-weight: 600;
    color: #333;
  }}
  .sku-badge {{
    display: inline-block;
    background: #1a1a1a;
    color: #ffffff;
    padding: 3px 12px;
    border-radius: 4px;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.5px;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }}
  thead tr {{
    background: #1a1a1a;
    color: #ffffff;
  }}
  thead th {{
    padding: 10px 12px;
    text-align: left;
    font-weight: 600;
  }}
  thead th:nth-child(3),
  thead th:nth-child(4) {{
    text-align: center;
  }}
  .footer {{
    margin-top: 20px;
    font-size: 11px;
    color: #666;
    text-align: right;
  }}
</style>
</head>
<body>
  <div class="page-header">
    <h2>Job Work – Material Issued</h2>
    <p class="plan-name">{plan_name}</p>
  </div>
  {sections_html}
  <div class="footer">
    Hair Drama Company Procurement System
  </div>
</body>
</html>"""
    return html


def append_jobwork_html_to_po_pdf(
    po_filepath: str,
    html_body: str,
    output_filepath: str | None = None,
) -> str:
    """
    Converts *html_body* to a PDF page using xhtml2pdf (pure Python, no
    external binaries required) and appends it as the last page of the PO PDF.

    Falls back to a plain reportlab table if xhtml2pdf is not available.

    Args:
        po_filepath    : Absolute path to the existing PO PDF.
        html_body      : HTML string (from generate_jobwork_material_html).
        output_filepath: Where to write the combined PDF.
                         Defaults to po_filepath (in-place replacement).

    Returns:
        Path to the combined PDF (same as output_filepath or po_filepath).

    Raises:
        Exception on any failure — caller should catch and log.
    """
    import uuid
    import logging
    from pypdf import PdfReader, PdfWriter
    from io import BytesIO

    if output_filepath is None:
        output_filepath = po_filepath

    upload_dir = os.path.join(os.path.dirname(__file__), "..", "..", "upload")
    os.makedirs(upload_dir, exist_ok=True)
    token = uuid.uuid4().hex
    annex_pdf_path = os.path.abspath(os.path.join(upload_dir, f"jw_annex_{token}.pdf"))

    try:
        annex_pdf_bytes = None

        # ── Strategy 1: xhtml2pdf (pure Python, no wkhtmltoimage needed) ─────
        try:
            from xhtml2pdf import pisa

            buf = BytesIO()
            result = pisa.CreatePDF(html_body, dest=buf, encoding="utf-8")
            if not result.err:
                annex_pdf_bytes = buf.getvalue()
                logging.info(
                    "[JobWork Annex] xhtml2pdf rendered annex page successfully."
                )
            else:
                logging.warning(
                    f"[JobWork Annex] xhtml2pdf reported errors: {result.err}"
                )
        except ImportError:
            logging.warning(
                "[JobWork Annex] xhtml2pdf not available, falling back to imgkit."
            )
        except Exception as xhtml_err:
            logging.warning(
                f"[JobWork Annex] xhtml2pdf failed: {xhtml_err}. Falling back to imgkit."
            )

        # ── Strategy 2: imgkit + wkhtmltoimage (requires binary on PATH) ─────
        if annex_pdf_bytes is None:
            try:
                import shutil
                import imgkit
                from PIL import Image

                wkhtmltoimage_bin = (
                    os.getenv("WKHTMLTOIMAGE_PATH")
                    or shutil.which("wkhtmltoimage")
                    or "/usr/bin/wkhtmltoimage"
                )
                config = (
                    imgkit.config(wkhtmltoimage=wkhtmltoimage_bin)
                    if wkhtmltoimage_bin
                    and (
                        os.path.exists(wkhtmltoimage_bin)
                        or shutil.which(wkhtmltoimage_bin)
                    )
                    else None
                )
                options = {
                    "format": "png",
                    "width": 794,
                    "quiet": "",
                    "enable-local-file-access": "",
                }
                png_path = os.path.abspath(
                    os.path.join(upload_dir, f"jw_annex_{token}.png")
                )
                imgkit.from_string(html_body, png_path, options=options, config=config)

                try:
                    from reportlab.lib.pagesizes import A4
                    from reportlab.pdfgen import canvas as rl_canvas
                    from reportlab.lib.utils import ImageReader

                    with Image.open(png_path) as img:
                        img_rgb = img.convert("RGB")
                        img_w, img_h = img_rgb.size
                        a4_w, a4_h = A4
                        scale = a4_w / img_w
                        scaled_h = img_h * scale
                        buf = BytesIO()
                        c = rl_canvas.Canvas(buf, pagesize=(a4_w, scaled_h))
                        img_buf = BytesIO()
                        img_rgb.save(img_buf, format="PNG")
                        img_buf.seek(0)
                        c.drawImage(
                            ImageReader(img_buf), 0, 0, width=a4_w, height=scaled_h
                        )
                        c.save()
                        annex_pdf_bytes = buf.getvalue()
                except ImportError:
                    import img2pdf

                    with Image.open(png_path) as img:
                        img_rgb = img.convert("RGB")
                        img_buf = BytesIO()
                        img_rgb.save(img_buf, format="PNG")
                        img_buf.seek(0)
                    annex_pdf_bytes = img2pdf.convert(img_buf.getvalue())

                # clean up temp PNG
                try:
                    if os.path.exists(png_path):
                        os.remove(png_path)
                except OSError:
                    pass

                logging.info("[JobWork Annex] imgkit rendered annex page successfully.")

            except Exception as imgkit_err:
                logging.warning(
                    f"[JobWork Annex] imgkit failed: {imgkit_err}. Will try reportlab table fallback."
                )

        # ── Strategy 3: Pure reportlab table (no HTML rendering) ─────────────
        if annex_pdf_bytes is None:
            try:
                from reportlab.lib.pagesizes import A4
                from reportlab.lib.styles import getSampleStyleSheet
                from reportlab.lib.units import mm
                from reportlab.platypus import (
                    SimpleDocTemplate,
                    Table,
                    TableStyle,
                    Paragraph,
                    Spacer,
                )
                from reportlab.lib import colors

                buf = BytesIO()
                doc = SimpleDocTemplate(
                    buf,
                    pagesize=A4,
                    leftMargin=15 * mm,
                    rightMargin=15 * mm,
                    topMargin=15 * mm,
                    bottomMargin=15 * mm,
                )
                styles = getSampleStyleSheet()
                story = []
                story.append(
                    Paragraph("Job Work – Material Issue Annex", styles["Heading1"])
                )
                story.append(Spacer(1, 6 * mm))

                # Parse rows from HTML heuristically — just emit a note
                story.append(
                    Paragraph(
                        "Please refer to the Job Work material issue records in the system.",
                        styles["Normal"],
                    )
                )
                doc.build(story)
                annex_pdf_bytes = buf.getvalue()
                logging.info("[JobWork Annex] reportlab fallback annex generated.")
            except Exception as rl_err:
                logging.error(
                    f"[JobWork Annex] All rendering strategies failed. Last error: {rl_err}"
                )
                raise

        # ── Merge PO PDF + annex PDF ──────────────────────────────────────────
        writer = PdfWriter()

        with open(po_filepath, "rb") as f_po:
            po_reader = PdfReader(f_po)
            for page in po_reader.pages:
                writer.add_page(page)

        annex_reader = PdfReader(BytesIO(annex_pdf_bytes))
        for page in annex_reader.pages:
            writer.add_page(page)

        combined_buf = BytesIO()
        writer.write(combined_buf)
        combined_bytes = combined_buf.getvalue()

        with open(output_filepath, "wb") as f_out:
            f_out.write(combined_bytes)

        logging.info(
            f"[JobWork Annex] Combined PO PDF written -> {output_filepath} "
            f"({len(combined_bytes)} bytes)"
        )
        return output_filepath

    finally:
        # Clean up temporary annex PDF if it was written to disk
        try:
            if os.path.exists(annex_pdf_path):
                os.remove(annex_pdf_path)
        except OSError:
            pass


def append_schedule_annexure_to_po_pdf(po_filepath: str, mr, vendor_name: str) -> str:
    """
    Appends the official 'Delivery & Payment Schedule Annexure' page to the PO PDF
    if the MR has delivery or payment timelines configured, and Quality & Return
    terms were NOT set (since terms flow handles this upon vendor acceptance).

    SAFEGUARDS:
    1. If Quality & Return terms exist for this MR, returns po_filepath untouched.
    2. If neither delivery_timeline nor payment_timeline has records (e.g. legacy PO),
       returns po_filepath untouched.
    3. Entire process is wrapped in try/except; on any failure, logs the error and
       returns original po_filepath so PO release NEVER fails or crashes.
    """
    import logging
    from core.models.procurement.MRDeliveryTimeline import MRDeliveryTimeline
    from core.models.procurement.MRPaymentTimeline import MRPaymentTimeline
    from core.models.procurement.QualityReturnTerms import QualityReturnTerms
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
    from core.models.procurement.ExtraChargesBifurcation import ExtraChargesBifurcation
    from core.models.procurement.po_advance import POAdvance
    from core.models.product.product import Product

    try:
        if not po_filepath or not os.path.exists(po_filepath) or not mr:
            return po_filepath

        # Safeguard 1: If Quality & Return terms exist, terms pipeline handles this upon acceptance
        q_terms = QualityReturnTerms.query.filter_by(mrid=mr.id).first()
        if q_terms:
            return po_filepath

        # Safeguard 2: Fetch timelines & logistics; if empty (legacy PO), do nothing
        timelines = MRDeliveryTimeline.get_by_mrid(mr.id) or []
        payment_timelines = MRPaymentTimeline.get_by_mrid(mr.id) or []
        has_logistics = bool(
            getattr(mr, "logistic_mode_of_transport", None)
            or getattr(mr, "logistic_cost_bearer", None)
        )

        if not timelines and not payment_timelines and not has_logistics:
            logging.info(
                f"[POScheduleAnnex] MR #{mr.id} has no delivery/payment timelines or logistic details — skipping annexure."
            )
            return po_filepath

        logging.info(
            f"[POScheduleAnnex] MR #{mr.id} has {len(timelines)} delivery parts, "
            f"{len(payment_timelines)} payment milestones. Generating Schedule Annexure..."
        )

        # Products map for SKU descriptions
        prod_map = {}
        try:
            all_prods = Product.query.all()
            prod_map = {p.id: p for p in all_prods}
        except Exception as p_err:
            logging.warning(f"[POScheduleAnnex] Product fetch warning: {p_err}")

        # SKUs data
        skus_data = []
        try:
            bifs = SkuPRBifurcation.query.filter_by(mrid=mr.id).all()
            for b in bifs:
                prod = prod_map.get(b.skuid) if b.skuid in prod_map else None
                rate_val = float(b.rate) if b.rate is not None else 0.0
                qty_val = float(b.qty) if b.qty is not None else 0.0
                tax_val = (
                    float(b.tax) if b.tax is not None and float(b.tax) >= 0 else 0.0
                )
                amt_before = (
                    float(b.amount_before_tax)
                    if b.amount_before_tax is not None
                    else round(rate_val * qty_val, 2)
                )
                amt_after = (
                    float(b.amount_after_tax)
                    if b.amount_after_tax is not None
                    else round(amt_before * (1 + (tax_val / 100.0)), 2)
                )
                uom_val = (
                    b.uom
                    or (
                        getattr(prod, "unit_of_measure", None)
                        or getattr(prod, "uom", None)
                    )
                    or "Units"
                )
                skus_data.append(
                    {
                        "skuid": b.skuid,
                        "sku": b.sku or (prod.sku if prod else f"SKU-{b.skuid}"),
                        "name": prod.name if prod else (b.sku or "Item"),
                        "qty": qty_val,
                        "rate": rate_val,
                        "tax": tax_val,
                        "uom": uom_val,
                        "amount_before_tax": amt_before,
                        "amount_after_tax": amt_after,
                    }
                )
        except Exception as sku_err:
            logging.warning(f"[POScheduleAnnex] SKU fetch warning: {sku_err}")

        # Delivery timelines data
        delivery_timelines_data = []
        delivery_date_display = None
        try:
            for tl in timelines:
                tl_prod = prod_map.get(tl.skuid) if tl.skuid in prod_map else None
                delivery_timelines_data.append(
                    {
                        "id": tl.id,
                        "delivery_label": tl.delivery_label or "Delivery",
                        "delivery_date": (
                            tl.delivery_date.strftime("%b %d, %Y")
                            if tl.delivery_date
                            else None
                        ),
                        "quantity": (
                            float(tl.quantity) if tl.quantity is not None else 0.0
                        ),
                        "skuid": tl.skuid,
                        "sku": tl_prod.sku if tl_prod else f"SKU-{tl.skuid}",
                    }
                )
            valid_dates = [t.delivery_date for t in timelines if t.delivery_date]
            if valid_dates:
                min_date = min(valid_dates)
                max_date = max(valid_dates)
                delivery_date_display = (
                    min_date.strftime("%b %d, %Y")
                    if min_date == max_date
                    else f"{min_date.strftime('%b %d, %Y')} – {max_date.strftime('%b %d, %Y')}"
                )
        except Exception as dt_err:
            logging.warning(
                f"[POScheduleAnnex] Delivery timeline formatting warning: {dt_err}"
            )

        if not delivery_date_display:
            if getattr(mr, "po_due_date", None):
                delivery_date_display = mr.po_due_date.strftime("%b %d, %Y")
            elif getattr(mr, "revised_po_due_date", None):
                delivery_date_display = mr.revised_po_due_date.strftime("%b %d, %Y")
            else:
                delivery_date_display = "To be scheduled"

        # Payment timelines data
        payment_timelines_data = []
        try:
            for pt in payment_timelines:
                payment_timelines_data.append(
                    {
                        "id": pt.id,
                        "payment_label": pt.payment_label or "Payment",
                        "payment_date": (
                            pt.payment_date.strftime("%b %d, %Y")
                            if pt.payment_date
                            else None
                        ),
                        "amount": float(pt.amount) if pt.amount is not None else 0.0,
                    }
                )
        except Exception as pt_err:
            logging.warning(
                f"[POScheduleAnnex] Payment timeline formatting warning: {pt_err}"
            )

        # Extra charges data
        extra_charges_data = []
        try:
            ecs = ExtraChargesBifurcation.get_by_mrid(mr.id) or []
            for ec in ecs:
                amt = float(ec.amount) if ec.amount is not None else 0.0
                tax = float(ec.tax) if ec.tax is not None else 0.0
                extra_charges_data.append(
                    {
                        "id": ec.id,
                        "remarks": ec.remarks or "Extra Charge",
                        "amount": amt,
                        "tax": tax,
                        "amount_after_tax": round(amt * (1 + (tax / 100.0)), 2),
                    }
                )
        except Exception as ec_err:
            logging.warning(f"[POScheduleAnnex] Extra charges warning: {ec_err}")

        # Advances data
        advances_data = []
        try:
            advs = (
                POAdvance.query.filter_by(mr_id=mr.id).all()
                if hasattr(POAdvance, "mr_id")
                else []
            )
            for adv in advs:
                advances_data.append(
                    {
                        "id": adv.id,
                        "unit_type": str(adv.unit_type) if adv.unit_type else "Amount",
                        "value": float(adv.value) if adv.value is not None else 0.0,
                        "due_date": (
                            adv.due_date.strftime("%b %d, %Y") if adv.due_date else None
                        ),
                        "calculated_amount": (
                            float(adv.calculated_amount)
                            if adv.calculated_amount is not None
                            else 0.0
                        ),
                    }
                )
        except Exception as adv_err:
            logging.warning(f"[POScheduleAnnex] Advances warning: {adv_err}")

        date_issued = (
            mr.date.strftime("%b %d, %Y") if getattr(mr, "date", None) else None
        )

        extra_context = {
            "vendor_code": mr.vendor_code,
            "date_issued": date_issued,
            "delivery_date": delivery_date_display,
            "delivery_timelines": delivery_timelines_data,
            "payment_timelines": payment_timelines_data,
            "extra_charges": extra_charges_data,
            "advances": advances_data,
            "payment_terms": mr.payment_terms or "Standard",
            "total_amount": (
                float(mr.total_amount) if mr.total_amount is not None else 0.0
            ),
            "logistic_mode_of_transport": getattr(
                mr, "logistic_mode_of_transport", None
            ),
            "logistic_cost_bearer": getattr(mr, "logistic_cost_bearer", None),
            "logistic_vendor_percentage": getattr(
                mr, "logistic_vendor_percentage", None
            ),
            "logistic_company_percentage": getattr(
                mr, "logistic_company_percentage", None
            ),
        }

        # Generate schedule images (PNGs)
        temp_files = []
        try:
            image_paths = generate_terms_images(
                None, mr, vendor_name, skus_data, **extra_context
            )
            temp_files.extend(image_paths)

            if image_paths:
                merged_pdf_path = build_accepted_terms_pdf(
                    po_filepath,
                    image_paths,
                    mr.po_number,
                )
                logging.info(
                    f"[POScheduleAnnex] Successfully merged Delivery & Payment Schedule to PO PDF for MR #{mr.id}: {merged_pdf_path}"
                )
                return merged_pdf_path
        finally:
            for tf in temp_files:
                try:
                    if tf and os.path.exists(tf):
                        os.remove(tf)
                except OSError:
                    pass

    except Exception as annex_err:
        logging.error(
            f"[POScheduleAnnex] Failed to append schedule annexure to PO PDF for MR #{getattr(mr, 'id', None)}: {annex_err}",
            exc_info=True,
        )

    # Return original file on any error or if no changes made
    return po_filepath
