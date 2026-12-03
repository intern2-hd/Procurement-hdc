import os
import threading
import datetime
from flask import current_app
from flask_mail import Mail, Message
from core import app
from core.models.procurement.porter import Porter
from core.models.user.user import User


def setup_mail():
    """
    Initializes and returns the Flask-Mail client using current application configuration.
    """
    current_app.config["MAIL_SERVER"] = "smtp.gmail.com"
    current_app.config["MAIL_PORT"] = os.getenv("MAIL_PORT", 465)
    current_app.config["MAIL_USE_TLS"] = False
    current_app.config["MAIL_USE_SSL"] = True
    current_app.config["MAIL_USERNAME"] = os.getenv("MAIL_USERNAME")
    current_app.config["MAIL_PASSWORD"] = os.getenv("MAIL_PASSWORD")
    current_app.config["MAIL_DEFAULT_SENDER"] = os.getenv("MAIL_DEFAULT_SENDER")
    current_app.config["MAIL_DEBUG"] = False
    return Mail(current_app)


def _format_date(date_val):
    if not date_val:
        return "N/A"
    if isinstance(date_val, str):
        try:
            dt = datetime.datetime.strptime(date_val[:10], "%Y-%m-%d").date()
            return dt.strftime("%d %b %Y")
        except Exception:
            return date_val
    elif hasattr(date_val, "strftime"):
        return date_val.strftime("%d %b %Y")
    return str(date_val)


def _send_closed_email_for_claim(primary_expense, all_items, closer=None):
    """
    Constructs and sends a simple, direct email notification to the expense creator that the expense is Closed.
    """
    try:
        creator = primary_expense.creator or (
            User.query.get(primary_expense.added_by) if primary_expense.added_by else None
        )

        creator_email = creator.email if creator and creator.email else None
        creator_name = (
            creator.name if creator and creator.name
            else (creator.email if creator else "User")
        )

        total_amount = sum(float(item.amount or 0) for item in all_items)

        # Build recipients
        recipients = []
        if creator_email:
            recipients.append(creator_email.strip())
        else:
            default_recipient = os.getenv("MAILRECIPIENT") or os.getenv("MAIL_RECIPIENT")
            if default_recipient:
                recipients.append(default_recipient.strip())

        if not recipients:
            app.logger.warning(
                f"No recipient email found for closed Porter expense #{primary_expense.id}"
            )
            return False

        cc_list = []
        cc_env = os.getenv("CC")
        if cc_env:
            cc_list.extend([e.strip() for e in cc_env.split(",") if e.strip()])
        if closer and closer.email and closer.email.strip() not in recipients:
            cc_list.append(closer.email.strip())

        recipients = list(dict.fromkeys(recipients))
        cc_list = [e for e in list(dict.fromkeys(cc_list)) if e not in recipients]

        subject = f"Porter Expense #{primary_expense.id} Closed - {primary_expense.title}"

        # Comment row if present
        comment_row = ""
        if primary_expense.comment and primary_expense.comment.strip():
            comment_row = f"""
            <tr>
                <td style="padding: 6px 0; font-weight: bold; color: #555; vertical-align: top;">Comment:</td>
                <td style="padding: 6px 0; color: #333;">{primary_expense.comment.strip()}</td>
            </tr>
            """

        # Sub-items table if multi-item claim
        sub_items_table = ""
        if len(all_items) > 1:
            table_rows = ""
            for item in all_items:
                comment_cell = item.comment or "-"
                table_rows += f"""
                <tr style="border-bottom: 1px solid #eee;">
                    <td style="padding: 8px; font-family: monospace;">#{item.id}</td>
                    <td style="padding: 8px;">{item.title}</td>
                    <td style="padding: 8px;">{_format_date(item.exp_date)}</td>
                    <td style="padding: 8px; font-weight: bold; text-align: right;">₹{float(item.amount or 0):,.2f}</td>
                    <td style="padding: 8px; color: #666;">{comment_cell}</td>
                </tr>
                """

            sub_items_table = f"""
            <div style="margin-top: 18px; max-width: 600px;">
                <p style="font-weight: bold; margin-bottom: 8px; color: #333;">Breakdown of Items in this Claim ({len(all_items)} items):</p>
                <table style="width: 100%; border-collapse: collapse; border: 1px solid #ddd; font-size: 13px;">
                    <thead>
                        <tr style="background-color: #f5f5f5; text-align: left; border-bottom: 1px solid #ddd;">
                            <th style="padding: 8px;">ID</th>
                            <th style="padding: 8px;">Title</th>
                            <th style="padding: 8px;">Date</th>
                            <th style="padding: 8px; text-align: right;">Amount</th>
                            <th style="padding: 8px;">Comment</th>
                        </tr>
                    </thead>
                    <tbody>
                        {table_rows}
                    </tbody>
                    <tfoot>
                        <tr style="background-color: #fafafa; font-weight: bold; border-top: 1px solid #ddd;">
                            <td colspan="3" style="padding: 8px; text-align: right;">Total Amount:</td>
                            <td style="padding: 8px; text-align: right; color: #111;">₹{total_amount:,.2f}</td>
                            <td></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            """

        html_body = f"""
        <div style="font-family: Arial, sans-serif; font-size: 14px; color: #333; line-height: 1.6;">
            <p>Dear {creator_name},</p>
            <p>Your Porter expense claim has been marked as <strong>Closed</strong>.</p>

            <div style="background-color: #f9f9f9; border: 1px solid #e5e5e5; padding: 14px 18px; border-radius: 6px; margin: 15px 0; max-width: 480px;">
                <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                    <tr>
                        <td style="padding: 6px 0; font-weight: bold; width: 120px; color: #555;">Expense ID:</td>
                        <td style="padding: 6px 0; font-family: monospace; font-weight: bold;">#{primary_expense.id}</td>
                    </tr>
                    <tr>
                        <td style="padding: 6px 0; font-weight: bold; color: #555;">Title:</td>
                        <td style="padding: 6px 0;">{primary_expense.title}</td>
                    </tr>
                    <tr>
                        <td style="padding: 6px 0; font-weight: bold; color: #555;">Date:</td>
                        <td style="padding: 6px 0;">{_format_date(primary_expense.exp_date)}</td>
                    </tr>
                    <tr>
                        <td style="padding: 6px 0; font-weight: bold; color: #555;">Amount:</td>
                        <td style="padding: 6px 0; font-weight: bold; color: #111;">₹{total_amount:,.2f}</td>
                    </tr>
                    <tr>
                        <td style="padding: 6px 0; font-weight: bold; color: #555;">Status:</td>
                        <td style="padding: 6px 0; color: #059669; font-weight: bold;">Closed</td>
                    </tr>
                    {comment_row}
                </table>
            </div>

            {sub_items_table}

            <p style="margin-top: 20px;">Regards,<br><b>HairDrama Company</b></p>
        </div>
        """

        mail = setup_mail()
        msg = Message(
            subject=subject,
            recipients=recipients,
            cc=cc_list,
            html=html_body,
            sender=os.getenv("MAIL_DEFAULT_SENDER"),
        )
        mail.send(msg)
        app.logger.info(
            f"Simple closed notification email sent for Porter expense #{primary_expense.id} to {recipients}"
        )
        return True

    except Exception as e:
        app.logger.exception(
            f"Failed to send closed notification email for Porter expense #{primary_expense.id}: {e}"
        )
        return False


def send_porter_closed_email_async(porter_id, closer_user_id=None):
    """
    Asynchronously sends a simple 'Claim Closed' email for the specified Porter expense ID (and its parent claim batch).
    """
    def task():
        with app.app_context():
            try:
                porter = Porter.query.get(porter_id)
                if not porter:
                    return

                # If this expense is a child, find the root parent
                if porter.parent_id:
                    root_expense = Porter.query.get(porter.parent_id) or porter
                else:
                    root_expense = porter

                children = Porter.query.filter_by(parent_id=root_expense.id).all()
                all_items = [root_expense] + [c for c in children if c.id != root_expense.id]

                closer = User.query.get(closer_user_id) if closer_user_id else root_expense.closer

                _send_closed_email_for_claim(root_expense, all_items, closer=closer)
            except Exception as e:
                app.logger.exception(f"Error in async porter closed email task for #{porter_id}: {e}")

    thread = threading.Thread(target=task, daemon=True)
    thread.start()


def send_bulk_porter_closed_emails_async(porter_ids, closer_user_id=None):
    """
    Asynchronously sends simple 'Claim Closed' emails for multiple closed Porter expenses,
    grouping them by root claim so recipients receive one consolidated email per claim batch.
    """
    def task():
        with app.app_context():
            try:
                if not porter_ids:
                    return

                expenses = Porter.query.filter(Porter.id.in_(porter_ids)).all()
                if not expenses:
                    return

                closer = User.query.get(closer_user_id) if closer_user_id else None

                # Find root IDs for all target expenses
                processed_root_ids = set()

                for exp in expenses:
                    root_id = exp.parent_id if exp.parent_id else exp.id
                    if root_id in processed_root_ids:
                        continue
                    processed_root_ids.add(root_id)

                    root_expense = Porter.query.get(root_id)
                    if not root_expense:
                        root_expense = exp

                    children = Porter.query.filter_by(parent_id=root_expense.id).all()
                    all_items = [root_expense] + [c for c in children if c.id != root_expense.id]

                    _send_closed_email_for_claim(root_expense, all_items, closer=closer)

            except Exception as e:
                app.logger.exception(f"Error in bulk async porter closed email task: {e}")

    thread = threading.Thread(target=task, daemon=True)
    thread.start()
