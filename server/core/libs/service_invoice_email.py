import html
import os
import re
from datetime import date, datetime, timedelta
from decimal import Decimal

from flask import current_app
from flask_mail import Mail, Message

from core.libs import helpers
from core.models.procurement.service_invoice import service_invoice_user_display_name

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def setup_mail():
    """Initializes and returns a Flask-Mail instance using environment settings."""
    mail_port = int(os.getenv("MAIL_PORT") or 465)
    current_app.config["MAIL_SERVER"] = os.getenv("MAIL_SERVER", "smtp.gmail.com")
    current_app.config["MAIL_PORT"] = mail_port
    current_app.config["MAIL_USE_TLS"] = False
    current_app.config["MAIL_USE_SSL"] = True
    current_app.config["MAIL_USERNAME"] = os.getenv("MAIL_USERNAME")
    current_app.config["MAIL_PASSWORD"] = os.getenv("MAIL_PASSWORD")
    current_app.config["MAIL_DEFAULT_SENDER"] = (
        os.getenv("MAIL_DEFAULT_SENDER") or os.getenv("MAIL_USERNAME")
    )
    current_app.config["MAIL_DEBUG"] = False
    return Mail(current_app)


def _esc(value, fallback="—"):
    """Safely HTML-escapes a display value with a clean placeholder fallback."""
    if value is None:
        return fallback
    text = str(value).strip()
    if not text:
        return fallback
    return html.escape(text, quote=True)


def _format_inr(amount):
    """Formats a numeric amount in Indian Rupee grouping with 2 decimals."""
    if amount is None:
        return "—"
    try:
        dec = Decimal(str(amount)).quantize(Decimal("0.01"))
    except Exception:
        return _esc(amount)
    sign = "-" if dec < 0 else ""
    dec = abs(dec)
    whole, frac = f"{dec:.2f}".split(".")
    if len(whole) <= 3:
        grouped = whole
    else:
        last_three = whole[-3:]
        remaining = whole[:-3]
        parts = []
        while remaining:
            parts.append(remaining[-2:])
            remaining = remaining[:-2]
        parts.reverse()
        grouped = ",".join(parts) + "," + last_three
    return f"&#8377;{sign}{grouped}.{frac}"


def _format_date(value):
    """Formats a date or ISO date string cleanly as '26 Nov 2026'."""
    if not value:
        return "—"
    if isinstance(value, datetime):
        return value.strftime("%d %b %Y")
    if isinstance(value, date):
        return value.strftime("%d %b %Y")
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").strftime("%d %b %Y")
    except ValueError:
        return _esc(value)


def _format_short_datetime(value):
    """Formats a datetime cleanly as '26 Nov, 11:51 AM'."""
    if not value:
        return "—"
    if isinstance(value, str):
        parsed = _to_naive_ist(value)
        if parsed is None:
            return _esc(value)
        value = parsed
    try:
        return value.strftime("%d %b, %I:%M %p")
    except Exception:
        return _esc(value)


def _to_naive_ist(value):
    """Normalizes datetime/ISO strings to naive IST datetime for range comparisons."""
    if not value:
        return None
    if isinstance(value, str):
        text = value.strip()
        try:
            value = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            try:
                value = datetime.strptime(text[:19], "%Y-%m-%d %H:%M:%S")
            except ValueError:
                return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return datetime.combine(value, datetime.min.time())
    if getattr(value, "tzinfo", None) is not None:
        return value.replace(tzinfo=None)
    return value


def _default_reporting_window(now_ist):
    """
    Computes the bi-weekly reporting window back to the previous Wednesday or Friday:
      - Wednesday -> previous Friday (5 days ago)
      - Friday    -> previous Wednesday (2 days ago)
      - Other day -> most recent Wednesday or Friday strictly before today
    """
    today = now_ist.date()
    days_back = 1
    while (today - timedelta(days=days_back)).weekday() not in {2, 4}:
        days_back += 1
    start_dt = datetime.combine(today - timedelta(days=days_back), datetime.min.time())
    return start_dt, now_ist, days_back


def _in_window(dt_value, window_start, window_end):
    normalized = _to_naive_ist(dt_value)
    if normalized is None:
        return False
    return window_start <= normalized <= window_end


def normalize_recipient_emails(raw_emails):
    """Filters invalid email strings and deduplicates case-insensitively."""
    cleaned = []
    seen = set()
    for raw in raw_emails or []:
        if not isinstance(raw, str):
            continue
        email = raw.strip()
        if not email or not EMAIL_PATTERN.match(email):
            continue
        key = email.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(email)
    return cleaned


def _stat_pill(label, value_html, value_color="#18181b", sub_text=None, accent=False):
    border_bottom = "border-bottom:2px solid #6366f1;" if accent else ""
    sub_html = (
        f'<br><small style="font-size:9px;color:#71717a;">{html.escape(sub_text)}</small>'
        if sub_text
        else ""
    )
    return (
        f'<span style="display:inline-block;padding:5px 10px;border-radius:4px;'
        f"background:#f4f4f5;color:#52525b;margin-right:6px;margin-bottom:6px;"
        f'font-size:11px;border:1px solid #e4e4e7;{border_bottom}vertical-align:top;">'
        f'{html.escape(label)} <b style="color:{value_color};">{value_html}</b>{sub_html}'
        "</span>"
    )


def _tag(text, bg, color, border):
    return (
        f'<span style="display:inline-block;padding:2px 7px;border-radius:4px;'
        f"font-size:10px;font-weight:600;white-space:nowrap;margin-top:2px;"
        f'background:{bg};color:{color};border:1px solid {border};">'
        f"{text}</span>"
    )


def _due_tag_html(invoice, today_ist):
    due = invoice.purchase_booking_due_date
    if not due:
        return _tag("No due date", "#f1f5f9", "#475569", "#cbd5e1")
    if due < today_ist:
        days = (today_ist - due).days
        if invoice.status == "Invoice Uploaded":
            return _tag(f"Overdue {days}d", "#fef2f2", "#b91c1c", "#fecaca")
        return _tag(f"Past Due {days}d", "#fffbeb", "#92400e", "#fde68a")
    if due == today_ist:
        return _tag("Due Today", "#fffbeb", "#92400e", "#fde68a")
    days_left = (due - today_ist).days
    return _tag(f"Due in {days_left}d", "#f1f5f9", "#475569", "#cbd5e1")


def _status_tag_html(status):
    if status == "Invoice Uploaded":
        return _tag("Invoice Uploaded", "#fffbeb", "#92400e", "#fde68a")
    if status == "Purchase Booking Complete":
        return _tag("Purchase Booking Complete", "#eff6ff", "#1d4ed8", "#bfdbfe")
    return _tag(_esc(status), "#f0fdf4", "#15803d", "#bbf7d0")


def _build_open_and_overdue_table(open_invoices, today_ist):
    """Builds a clean table with inline styles for all open and overdue rows."""
    if not open_invoices:
        return (
            '<div style="font-size:12px;color:#16a34a;padding:12px;font-weight:500;'
            'background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;">'
            "All uploaded service invoices are closed. No open or overdue invoices."
            "</div>"
        )

    th_style = (
        "padding:8px 10px;text-align:left;font-size:9.5px;font-weight:700;"
        "text-transform:uppercase;letter-spacing:.5px;color:#71717a;"
        "background:#fafafa;border-bottom:1px solid #e4e4e7;white-space:nowrap;"
    )

    rows_html = ""
    for inv in open_invoices:
        due = inv.purchase_booking_due_date
        is_overdue_uploaded = (
            inv.status == "Invoice Uploaded" and due is not None and due < today_ist
        )
        is_past_due = due is not None and due < today_ist
        row_bg = "#fff7f7" if is_overdue_uploaded else "#ffffff"
        due_color = "#b91c1c" if is_overdue_uploaded else ("#d97706" if is_past_due else "#27272a")
        due_weight = "700" if is_past_due else "400"
        assignee_name = (
            service_invoice_user_display_name(inv.assignee)
            if inv.assigned_to is not None
            else "Unassigned"
        )
        val_line = (
            f'<br><small style="color:#71717a;">{_format_inr(inv.invoice_value)}</small>'
            if inv.invoice_value is not None
            else ""
        )
        td_base = "padding:8px 10px;border-bottom:1px solid #f4f4f5;vertical-align:middle;"
        rows_html += (
            f'<tr bgcolor="{row_bg}" style="background:{row_bg};">'
            f'<td style="{td_base}font-weight:700;color:#27272a;">#{inv.id}</td>'
            f'<td style="{td_base}color:#27272a;"><b>{_esc(inv.vendor_name)}</b><br>'
            f'<small style="color:#71717a;">{_esc(inv.purchase_order_number)}</small>{val_line}</td>'
            f'<td style="{td_base}color:#27272a;">{_esc(assignee_name)}</td>'
            f'<td style="{td_base}color:{due_color};font-weight:{due_weight};">{_format_date(due)}<br>{_due_tag_html(inv, today_ist)}</td>'
            f'<td style="{td_base}color:#27272a;">{_esc(inv.purchase_booking_voucher_number)}</td>'
            f'<td style="{td_base}">{_status_tag_html(inv.status)}</td>'
            f'<td style="{td_base}color:#52525b;white-space:nowrap;">{_format_short_datetime(inv.updated_at or inv.created_at)}</td>'
            "</tr>"
        )

    return (
        '<div style="width:100%;overflow-x:auto;margin-bottom:8px;border:1px solid #e4e4e7;border-radius:6px;">'
        '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:11.5px;background:#fff;">'
        "<thead><tr>"
        f'<th align="left" style="{th_style}">ID #</th>'
        f'<th align="left" style="{th_style}">Vendor / PO</th>'
        f'<th align="left" style="{th_style}">Assigned To</th>'
        f'<th align="left" style="{th_style}">Due Date</th>'
        f'<th align="left" style="{th_style}">Voucher #</th>'
        f'<th align="left" style="{th_style}">Status</th>'
        f'<th align="left" style="{th_style}">Updated</th>'
        "</tr></thead>"
        f"<tbody>{rows_html}</tbody>"
        "</table>"
        "</div>"
    )


def build_service_invoice_summary_report(
    invoices,
    start_dt=None,
    end_dt=None,
    days=None,
):
    """
    Builds a high-level Service Invoice summary email for Finance & Procurement:
      - Recently updated count in the reporting window (+ newly uploaded)
      - Closed (Payment Complete) count in period & total
      - Currently open count
      - Overdue count (measured against Invoice Uploaded) & highest overdue days
      - Each tab count (All, Invoice Uploaded, Purchase Booking, Payment Complete)
      - Table with all open and overdue rows
    """
    now_ist = helpers.get_ist_now_datetime()
    today_ist = now_ist.date()
    generated_label = now_ist.strftime("%d %b %Y, %I:%M %p IST")

    if start_dt is not None and end_dt is not None:
        window_start = _to_naive_ist(start_dt)
        window_end = _to_naive_ist(end_dt)
        window_days = max(1, (window_end.date() - window_start.date()).days)
    elif days is not None:
        window_start = datetime.combine(
            today_ist - timedelta(days=days), datetime.min.time()
        )
        window_end = now_ist
        window_days = days
    else:
        window_start, window_end, window_days = _default_reporting_window(now_ist)

    period_label = (
        f"{window_start.strftime('%d %b %Y')} &ndash; {window_end.strftime('%d %b %Y')}"
    )
    period_label_plain = (
        f"{window_start.strftime('%d %b %Y')} – {window_end.strftime('%d %b %Y')}"
    )
    window_tag = (
        f"Last {window_days} day" if window_days == 1 else f"Last {window_days} days"
    )

    all_invoices = list(invoices or [])
    open_invoices = [
        inv for inv in all_invoices if inv.status != "Payment Complete"
    ]
    closed_invoices = [
        inv for inv in all_invoices if inv.status == "Payment Complete"
    ]

    tab_all = len(all_invoices)
    tab_invoice_uploaded = sum(
        1 for inv in all_invoices if inv.status == "Invoice Uploaded"
    )
    tab_purchase_booking = sum(
        1 for inv in all_invoices if inv.status == "Purchase Booking Complete"
    )
    tab_payment_complete = len(closed_invoices)

    overdue_uploaded_days = [
        (today_ist - inv.purchase_booking_due_date).days
        for inv in open_invoices
        if inv.status == "Invoice Uploaded"
        and inv.purchase_booking_due_date is not None
        and inv.purchase_booking_due_date < today_ist
    ]
    overdue_invoice_uploaded = len(overdue_uploaded_days)
    highest_overdue_days = max(overdue_uploaded_days) if overdue_uploaded_days else 0

    overdue_purchase_booking = sum(
        1
        for inv in open_invoices
        if inv.status == "Purchase Booking Complete"
        and inv.purchase_booking_due_date is not None
        and inv.purchase_booking_due_date < today_ist
    )

    recently_updated_count = sum(
        1
        for inv in all_invoices
        if _in_window(inv.updated_at or inv.created_at, window_start, window_end)
    )
    newly_uploaded_in_range = sum(
        1
        for inv in all_invoices
        if _in_window(inv.created_at, window_start, window_end)
    )

    closed_in_range = 0
    for inv in closed_invoices:
        if inv.payment_date is not None:
            if window_start.date() <= inv.payment_date <= window_end.date():
                closed_in_range += 1
                continue
        if _in_window(inv.updated_at, window_start, window_end):
            closed_in_range += 1

    open_invoices_sorted = sorted(
        open_invoices,
        key=lambda inv: (
            0
            if (
                inv.status == "Invoice Uploaded"
                and inv.purchase_booking_due_date is not None
                and inv.purchase_booking_due_date < today_ist
            )
            else (
                1
                if (
                    inv.purchase_booking_due_date is not None
                    and inv.purchase_booking_due_date < today_ist
                )
                else 2
            ),
            inv.purchase_booking_due_date or date.max,
            -(inv.id or 0),
        ),
    )

    summary = {
        "window_start": window_start.strftime("%Y-%m-%d %H:%M:%S"),
        "window_end": window_end.strftime("%Y-%m-%d %H:%M:%S"),
        "period": period_label_plain,
        "recently_updated_in_range": recently_updated_count,
        "newly_uploaded_in_range": newly_uploaded_in_range,
        "closed_in_range": closed_in_range,
        "closed_total": tab_payment_complete,
        "currently_open": len(open_invoices),
        "overdue": overdue_invoice_uploaded,
        "overdue_against_invoice_uploaded": overdue_invoice_uploaded,
        "highest_overdue_days": highest_overdue_days,
        "past_due_purchase_booking": overdue_purchase_booking,
        "tabs": {
            "all": tab_all,
            "invoice_uploaded": tab_invoice_uploaded,
            "purchase_booking": tab_purchase_booking,
            "payment_complete": tab_payment_complete,
        },
        "generated_at_ist": generated_label,
    }

    app_base_url = os.getenv(
        "APP_BASE_URL", "https://internal.hairdramacompany.com"
    ).rstrip("/")
    tracker_url = f"{app_base_url}/procurement/service-invoice-tracker"

    overview_pills = "".join(
        [
            _stat_pill(
                "Recently Updated",
                str(recently_updated_count),
                sub_text=f"{newly_uploaded_in_range} newly uploaded",
                accent=True,
            ),
            _stat_pill(
                "Closed (Period)",
                str(closed_in_range),
                value_color="#16a34a",
                sub_text=f"Total closed {tab_payment_complete}",
                accent=True,
            ),
            _stat_pill(
                "Currently Open",
                str(len(open_invoices)),
                value_color="#4f46e5",
                sub_text="Uploaded + Booking",
            ),
            _stat_pill(
                "Overdue (Invoice Uploaded)",
                f"{overdue_invoice_uploaded}/{tab_invoice_uploaded}",
                value_color="#dc2626" if overdue_invoice_uploaded > 0 else "#18181b",
                sub_text="vs Invoice Uploaded",
            ),
            (
                _stat_pill(
                    "Highest Overdue",
                    f"{highest_overdue_days}d",
                    value_color="#dc2626",
                )
                if highest_overdue_days > 0
                else ""
            ),
            (
                _stat_pill(
                    "Past Due (Booking)",
                    str(overdue_purchase_booking),
                    value_color="#d97706",
                )
                if overdue_purchase_booking > 0
                else ""
            ),
        ]
    )

    tab_pills = "".join(
        [
            _stat_pill("All", str(tab_all)),
            _stat_pill(
                "Invoice Uploaded",
                str(tab_invoice_uploaded),
                value_color="#d97706",
                sub_text=f"{overdue_invoice_uploaded} overdue"
                if overdue_invoice_uploaded > 0
                else None,
            ),
            _stat_pill(
                "Purchase Booking",
                str(tab_purchase_booking),
                value_color="#4f46e5",
                sub_text=f"{overdue_purchase_booking} past due"
                if overdue_purchase_booking > 0
                else None,
            ),
            _stat_pill(
                "Payment Complete",
                str(tab_payment_complete),
                value_color="#16a34a",
            ),
        ]
    )

    sec_hdr_style = (
        "font-size:11.5px;font-weight:700;text-transform:uppercase;"
        "letter-spacing:.6px;color:#52525b;padding-bottom:8px;"
        "border-bottom:1px solid #e4e4e7;margin-bottom:14px;margin-top:4px;"
    )

    open_table_html = _build_open_and_overdue_table(open_invoices_sorted, today_ist)

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Service Invoice Summary</title>
  <style>
    body {{
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      background: #f4f4f5; color: #18181b; font-size: 13px; line-height: 1.5; margin: 0; padding: 0;
    }}
    @media (max-width: 500px) {{
      .shell {{ margin: 0 !important; border-radius: 0 !important; border: none !important; }}
      .hdr, .bd {{ padding: 16px !important; }}
    }}
  </style>
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;background:#f4f4f5;color:#18181b;font-size:13px;line-height:1.5;margin:0;padding:12px;">
<div class="shell" style="max-width:680px;margin:12px auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #e4e4e7;">
  <div class="hdr" style="background:#fafafa;padding:20px 24px;border-bottom:1px solid #e4e4e7;">
    <div style="font-size:10px;color:#71717a;font-weight:600;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px;">
      Hair Drama Company &middot; Internal
    </div>
    <div style="font-size:17px;font-weight:700;color:#18181b;margin-bottom:4px;">
      &#128203; Service Invoice Summary
    </div>
    <div style="font-size:11px;color:#71717a;">
      {period_label}
    </div>
  </div>
  <div class="bd" style="padding:20px 24px;">
    <div style="{sec_hdr_style}">
      Service Invoices
      <span style="float:right;font-size:9.5px;font-weight:600;color:#6366f1;letter-spacing:.3px;text-transform:none;">&#x21BB; {html.escape(window_tag)}</span>
    </div>
    <div style="margin-bottom:14px;">
      {overview_pills}
    </div>

    <hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0;" />

    <div style="{sec_hdr_style}">
      Tab Counts
      <a href="{html.escape(tracker_url, quote=True)}" style="color:#6366f1;font-size:10px;font-weight:600;text-decoration:none;float:right;text-transform:none;letter-spacing:0;">Open Tracker &rarr;</a>
    </div>
    <div style="margin-bottom:14px;">
      {tab_pills}
    </div>

    <hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0;" />

    <div style="{sec_hdr_style}">
      Open &amp; Overdue Invoices ({len(open_invoices_sorted)})
    </div>
    {open_table_html}
  </div>
  <div style="background:#fafafa;border-top:1px solid #e4e4e7;padding:14px 24px;text-align:center;font-size:10.5px;color:#71717a;">
    Hair Drama Company &middot; Service Invoice Summary<br/>
    Auto-report &middot; Wednesday &amp; Friday Morning &middot; Generated {html.escape(generated_label)}<br/>
    <a href="{html.escape(tracker_url, quote=True)}" style="color:#6366f1;text-decoration:none;font-weight:600;">Open Service Invoice Tracker &rarr;</a>
  </div>
</div>
</body>
</html>"""

    html_body = re.sub(r">\s*\n\s*<", "><", html_body).strip()

    subject = (
        f"Service Invoice Summary: {len(open_invoices)} Open "
        f"({overdue_invoice_uploaded} Overdue) | {tab_payment_complete} Closed "
        f"— {now_ist.strftime('%d %b %Y')}"
    )
    return {
        "subject": subject,
        "html": html_body,
        "summary": summary,
        "invoices_included": len(open_invoices_sorted),
    }


def send_service_invoice_summary_email(recipients, subject, html_body):
    """Sends the Service Invoice summary email via Flask-Mail SMTP."""
    cleaned_recipients = normalize_recipient_emails(recipients)
    if not cleaned_recipients:
        raise ValueError("No valid recipient email addresses found.")

    mail_username = os.getenv("MAIL_USERNAME")
    mail_password = os.getenv("MAIL_PASSWORD")
    if not mail_username or not mail_password:
        raise RuntimeError(
            "Email credentials are missing: MAIL_USERNAME and MAIL_PASSWORD must be configured."
        )

    mail = setup_mail()
    sender = os.getenv("MAIL_DEFAULT_SENDER") or mail_username
    msg = Message(
        subject=subject,
        recipients=cleaned_recipients,
        html=html_body,
        sender=sender,
    )
    with mail.connect() as conn:
        conn.send(msg)
    return cleaned_recipients
