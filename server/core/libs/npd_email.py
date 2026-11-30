import os
import logging
import threading
from flask import current_app
from flask_mail import Mail, Message
from core import db
from core.models.user.user import User
from core.models.Project.Notification_ticket import TicketNotification

logger = logging.getLogger(__name__)

# Email Configuration (LIVE: sends to real recipients; TEST: redirects to utsav@hairdramacompany.com)
NPD_MAIL_MODE = os.getenv("NPD_MAIL_MODE", "LIVE").upper()
TEST_RECIPIENT = "utsav@hairdramacompany.com"
PORTAL_BASE_URL = os.getenv("PORTAL_URL", "https://procure.hairdrama.in").rstrip("/")


def get_mail_client():
    current_app.config["MAIL_SERVER"] = "smtp.gmail.com"
    current_app.config["MAIL_PORT"] = int(os.getenv("MAIL_PORT", 465))
    current_app.config["MAIL_USE_TLS"] = False
    current_app.config["MAIL_USE_SSL"] = True
    current_app.config["MAIL_USERNAME"] = os.getenv("MAIL_USERNAME")
    current_app.config["MAIL_PASSWORD"] = os.getenv("MAIL_PASSWORD")
    current_app.config["MAIL_DEFAULT_SENDER"] = os.getenv("MAIL_DEFAULT_SENDER")
    current_app.config["MAIL_DEBUG"] = False
    return Mail(current_app)


def _resolve_recipients(intended_recipients):
    """
    If NPD_MAIL_MODE is 'TEST', redirect all emails to utsav@hairdramacompany.com
    and annotate the subject/body with the intended recipients.
    """
    clean_list = [r.strip() for r in intended_recipients if r and str(r).strip()]
    clean_list = list(set(clean_list))

    if NPD_MAIL_MODE == "TEST":
        logger.info(
            f"[NPD EMAIL - TEST MODE] Redirecting email intended for {clean_list} to {TEST_RECIPIENT}"
        )
        return [TEST_RECIPIENT], True, ", ".join(clean_list)
    return clean_list, False, ", ".join(clean_list)


def _send_email_async(app, subject, html_body, recipients):
    """Executes mail.send within the background thread with app context."""
    with app.app_context():
        try:
            final_recipients, is_test, original_str = _resolve_recipients(recipients)
            if not final_recipients:
                logger.warning("[NPD EMAIL] No valid recipients to send email.")
                return

            if is_test:
                subject = f"[TEST MODE - To: {original_str}] {subject}"
                test_banner = f"""
                <div style="background-color: #fff3cd; border: 1px solid #ffeeba; color: #856404; padding: 12px; margin-bottom: 20px; border-radius: 8px; font-size: 13px;">
                    <strong>[NPD EMAIL TEST MODE ACTIVE]</strong><br>
                    Original Intended Recipients: <strong>{original_str}</strong><br>
                    This email was redirected for test verification to <strong>{TEST_RECIPIENT}</strong>.
                </div>
                """
                html_body = test_banner + html_body

            mail = get_mail_client()
            msg = Message(
                subject=subject,
                recipients=final_recipients,
                html=html_body,
            )
            mail.send(msg)
            logger.info(f"[NPD EMAIL] Successfully sent '{subject}' to {final_recipients}")
        except Exception as e:
            logger.error(f"[NPD EMAIL ERROR] Failed to send email '{subject}': {str(e)}", exc_info=True)


def dispatch_email(subject, html_body, recipients):
    """Dispatches email safely in a background daemon thread."""
    app = current_app._get_current_object()
    thread = threading.Thread(
        target=_send_email_async,
        args=(app, subject, html_body, recipients),
        daemon=True,
    )
    thread.start()


def create_in_app_notification(recipient_id, sender_id, event_type, title, message, npd_ticket_id):
    """Creates a persistent TicketNotification in database for a user."""
    try:
        notification = TicketNotification(
            recipient_id=recipient_id,
            sender_id=sender_id,
            event_type=event_type,
            title=title,
            message=message,
            ticket_type="NPD-Ticket",
            npd_ticket_id=npd_ticket_id,
            is_read=False,
        )
        db.session.add(notification)
    except Exception as e:
        logger.error(f"[NPD NOTIFICATION ERROR] Failed to create in-app notification: {e}")


def _render_email_template(header_title, badge_text, badge_color, intro_text, details_dict, action_url, action_label):
    details_html = ""
    for label, val in details_dict.items():
        if val is not None:
            details_html += f"""
            <tr>
                <td style="padding: 10px 14px; border-bottom: 1px solid #f1f5f9; color: #64748b; font-weight: 600; width: 35%; font-size: 13px;">{label}</td>
                <td style="padding: 10px 14px; border-bottom: 1px solid #f1f5f9; color: #0f172a; font-weight: 500; font-size: 13px;">{val}</td>
            </tr>
            """

    return f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; }}
            .container {{ max-width: 620px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }}
            .header {{ background: #0f172a; padding: 24px 32px; color: #ffffff; }}
            .header h1 {{ margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }}
            .badge {{ display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-top: 8px; background-color: {badge_color}; color: #ffffff; }}
            .body-content {{ padding: 32px; }}
            .intro {{ font-size: 15px; color: #334155; line-height: 1.6; margin-top: 0; margin-bottom: 24px; }}
            .table-box {{ width: 100%; border-collapse: collapse; border: 1px solid #f1f5f9; border-radius: 12px; overflow: hidden; margin-bottom: 28px; background-color: #ffffff; }}
            .btn {{ display: inline-block; background-color: #2563eb; color: #ffffff !important; padding: 12px 28px; border-radius: 10px; font-weight: 700; text-decoration: none; font-size: 14px; box-shadow: 0 4px 10px rgba(37, 99, 235, 0.25); }}
            .footer {{ background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 18px 32px; font-size: 12px; color: #94a3b8; text-align: center; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>{header_title}</h1>
                <div class="badge">{badge_text}</div>
            </div>
            <div class="body-content">
                <p class="intro">{intro_text}</p>
                <table class="table-box">
                    <tbody>
                        {details_html}
                    </tbody>
                </table>
                <div style="text-align: center; margin-top: 30px; margin-bottom: 10px;">
                    <a href="{action_url}" class="btn" target="_blank">{action_label}</a>
                </div>
            </div>
            <div class="footer">
                HairDrama Internal Enterprise Portal &bull; New Product Development Lifecycle Management
            </div>
        </div>
    </body>
    </html>
    """


# -------------------------------------------------------------
# STAGE 1: TICKET CREATION & APPROVAL
# -------------------------------------------------------------

def notify_stage1_ticket_created(ticket, approver_emails):
    """Notifies approvers when a new NPD ticket is created and awaits Stage 1 approval."""
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    owner_name = (ticket.owner.name or ticket.owner.email) if ticket.owner else "Ticket Owner"

    # In-App Notifications
    for email in approver_emails:
        u = User.query.filter_by(email=email).first()
        if u:
            create_in_app_notification(
                recipient_id=u.id,
                sender_id=ticket.created_by,
                event_type="NPD_STAGE1_APPROVAL_REQUIRED",
                title=f"NPD Ticket #{ticket.id} Needs Approval",
                message=f"New NPD Ticket '{ticket.project_name}' created by {owner_name}. Please review and approve.",
                npd_ticket_id=ticket.id,
            )

    # Email
    subject = f"Action Required: NPD Ticket #{ticket.id} Pending Approval - {ticket.project_name}"
    html = _render_email_template(
        header_title=f"NPD Ticket #{ticket.id}",
        badge_text="Stage 1: Pending Approval",
        badge_color="#d97706",
        intro_text=f"A new product development ticket has been raised by <strong>{owner_name}</strong> and is currently awaiting your review and approval.",
        details_dict={
            "Ticket ID": f"#{ticket.id}",
            "Product / Project": ticket.project_name,
            "Owner": f"{owner_name} ({ticket.owner.email if ticket.owner else ''})",
            "Deadline": ticket.deadline.strftime("%Y-%m-%d") if ticket.deadline else "N/A",
            "Remarks": ticket.remarks or "None provided",
        },
        action_url=ticket_url,
        action_label="Review & Approve Ticket",
    )
    dispatch_email(subject, html, approver_emails)


def notify_stage1_ticket_approved(ticket, approver):
    """Notifies ticket owner that Stage 1 has been approved and they should upload the moodboard."""
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    approver_name = (approver.name or approver.email) if approver else "Approver"

    # In-App Notification
    create_in_app_notification(
        recipient_id=ticket.owner_id,
        sender_id=approver.id if approver else None,
        event_type="NPD_STAGE1_APPROVED",
        title=f"NPD Ticket #{ticket.id} Approved (Stage 1)",
        message=f"Ticket '{ticket.project_name}' has been approved by {approver_name}. You can now upload the Moodboard.",
        npd_ticket_id=ticket.id,
    )

    # Email
    if ticket.owner and ticket.owner.email:
        subject = f"Approved: NPD Ticket #{ticket.id} (Stage 1) - Upload Moodboard"
        html = _render_email_template(
            header_title=f"NPD Ticket #{ticket.id} Approved",
            badge_text="Stage 1 Approved: Raised",
            badge_color="#2563eb",
            intro_text=f"Great news! Your NPD ticket has been approved by <strong>{approver_name}</strong>. Please proceed to upload moodboard reference images/videos for Stage 2 review.",
            details_dict={
                "Ticket ID": f"#{ticket.id}",
                "Product / Project": ticket.project_name,
                "Approved By": f"{approver_name} ({approver.email if approver else ''})",
                "Next Step": "Upload Moodboard Assets & Fill Creative Brief (Stage 2)",
            },
            action_url=ticket_url,
            action_label="Complete Stage 2 Now",
        )
        dispatch_email(subject, html, [ticket.owner.email])


def notify_stage1_ticket_rejected(ticket, approver):
    """Notifies ticket owner that Stage 1 ticket was rejected."""
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    approver_name = (approver.name or approver.email) if approver else "Approver"

    create_in_app_notification(
        recipient_id=ticket.owner_id,
        sender_id=approver.id if approver else None,
        event_type="NPD_STAGE1_REJECTED",
        title=f"NPD Ticket #{ticket.id} Rejected",
        message=f"Ticket '{ticket.project_name}' was rejected by {approver_name}.",
        npd_ticket_id=ticket.id,
    )

    if ticket.owner and ticket.owner.email:
        subject = f"Rejected: NPD Ticket #{ticket.id} - {ticket.project_name}"
        html = _render_email_template(
            header_title=f"NPD Ticket #{ticket.id} Rejected",
            badge_text="Ticket Rejected",
            badge_color="#dc2626",
            intro_text=f"Your NPD ticket has been reviewed and rejected by <strong>{approver_name}</strong>.",
            details_dict={
                "Ticket ID": f"#{ticket.id}",
                "Product / Project": ticket.project_name,
                "Status": "Rejected",
            },
            action_url=ticket_url,
            action_label="View Ticket Details",
        )
        dispatch_email(subject, html, [ticket.owner.email])


# -------------------------------------------------------------
# STAGE 2: MOODBOARD UPLOAD & APPROVAL
# -------------------------------------------------------------

def notify_stage2_moodboard_uploaded(ticket, uploader, file_name, approver_emails):
    """Notifies approvers when moodboard attachments are uploaded."""
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    uploader_name = (uploader.name or uploader.email) if uploader else "Ticket Owner"

    for email in approver_emails:
        u = User.query.filter_by(email=email).first()
        if u:
            create_in_app_notification(
                recipient_id=u.id,
                sender_id=uploader.id if uploader else None,
                event_type="NPD_MOODBOARD_APPROVAL_REQUIRED",
                title=f"Stage 2 Review: Ticket #{ticket.id}",
                message=f"Moodboard asset '{file_name}' uploaded for '{ticket.project_name}'. Stage 2 approval needed.",
                npd_ticket_id=ticket.id,
            )

    subject = f"Review Required: Moodboard & Brief for NPD Ticket #{ticket.id}"
    html = _render_email_template(
        header_title=f"NPD Ticket #{ticket.id} Moodboard & Brief",
        badge_text="Stage 2: Moodboard & Brief Review",
        badge_color="#4f46e5",
        intro_text=f"Moodboard assets have been updated by <strong>{uploader_name}</strong> for <strong>{ticket.project_name}</strong>. Please review the moodboard and creative brief for Stage 2 signoff.",
        details_dict={
            "Ticket ID": f"#{ticket.id}",
            "Product / Project": ticket.project_name,
            "Latest Asset": file_name,
            "Uploaded By": f"{uploader_name} ({uploader.email if uploader else ''})",
        },
        action_url=ticket_url,
        action_label="Review Moodboard & Brief",
    )
    dispatch_email(subject, html, approver_emails)


def notify_stage2_moodboard_approved(ticket, approver):
    """Notifies ticket owner that Stage 2 (moodboard & creative brief) is approved."""
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    approver_name = (approver.name or approver.email) if approver else "Approver"

    create_in_app_notification(
        recipient_id=ticket.owner_id,
        sender_id=approver.id if approver else None,
        event_type="NPD_MOODBOARD_APPROVED",
        title=f"Stage 2 Approved for Ticket #{ticket.id}",
        message=f"Moodboard and Creative Brief for '{ticket.project_name}' approved by {approver_name}. Proceed to Stage 3 Task Execution.",
        npd_ticket_id=ticket.id,
    )

    if ticket.owner and ticket.owner.email:
        subject = f"Approved: Stage 2 (Moodboard & Brief) for NPD Ticket #{ticket.id}"
        html = _render_email_template(
            header_title=f"Stage 2 Approved (Moodboard & Brief)",
            badge_text="Stage 2 Approved: In-Progress",
            badge_color="#10b981",
            intro_text=f"The Moodboard and Creative Brief for <strong>{ticket.project_name}</strong> have been approved by <strong>{approver_name}</strong>. The ticket is now in Stage 3 for task execution and SKU creation.",
            details_dict={
                "Ticket ID": f"#{ticket.id}",
                "Product / Project": ticket.project_name,
                "Approved By": f"{approver_name} ({approver.email if approver else ''})",
                "Next Steps": "1. Fill Creative Brief &bull; 2. Track NPD Tasks Progress",
            },
            action_url=ticket_url,
            action_label="Open Stage 3 Workspace",
        )
        dispatch_email(subject, html, [ticket.owner.email])


def notify_stage2_moodboard_rejected(ticket, approver):
    """Notifies ticket owner that moodboard was rejected and needs revision."""
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    approver_name = (approver.name or approver.email) if approver else "Approver"

    create_in_app_notification(
        recipient_id=ticket.owner_id,
        sender_id=approver.id if approver else None,
        event_type="NPD_MOODBOARD_REJECTED",
        title=f"Moodboard Rejected: Ticket #{ticket.id}",
        message=f"Moodboard for '{ticket.project_name}' was rejected by {approver_name}. Please re-upload revised references.",
        npd_ticket_id=ticket.id,
    )

    if ticket.owner and ticket.owner.email:
        subject = f"Revision Needed: Moodboard Rejected for NPD Ticket #{ticket.id}"
        html = _render_email_template(
            header_title=f"Moodboard Revision Required",
            badge_text="Moodboard Rejected",
            badge_color="#dc2626",
            intro_text=f"The uploaded moodboard for <strong>{ticket.project_name}</strong> was rejected by <strong>{approver_name}</strong>. Please upload updated references.",
            details_dict={
                "Ticket ID": f"#{ticket.id}",
                "Product / Project": ticket.project_name,
                "Action Needed": "Re-upload Moodboard Assets",
            },
            action_url=ticket_url,
            action_label="Upload Revised Moodboard",
        )
        dispatch_email(subject, html, [ticket.owner.email])


# -------------------------------------------------------------
# STAGE 3: TASK ASSIGNMENT & ESCALATION NOTIFICATIONS
# -------------------------------------------------------------

def notify_task_assigned(task, assigner):
    """Notifies the assignee of a new or updated NPD task."""
    ticket = task.ticket
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{task.npd_ticket_id}"
    assigner_name = (assigner.name or assigner.email) if assigner else "Manager"

    create_in_app_notification(
        recipient_id=task.owner_id,
        sender_id=assigner.id if assigner else None,
        event_type="NPD_TASK_ASSIGNED",
        title=f"New Task Assigned: NPD Ticket #{task.npd_ticket_id}",
        message=f"You have been assigned: '{task.task_details}'. Due: {task.deadline}.",
        npd_ticket_id=task.npd_ticket_id,
    )

    if task.owner and task.owner.email:
        subject = f"New NPD Task Assigned: '{task.task_details}' (Ticket #{task.npd_ticket_id})"
        html = _render_email_template(
            header_title=f"NPD Task Assigned",
            badge_text="Task: Pending",
            badge_color="#2563eb",
            intro_text=f"You have been assigned a task for NPD Project <strong>{ticket.project_name if ticket else ''}</strong> by <strong>{assigner_name}</strong>.",
            details_dict={
                "NPD Ticket": f"#{task.npd_ticket_id} - {ticket.project_name if ticket else ''}",
                "Task": task.task_details,
                "Target Deadline": task.deadline.strftime("%Y-%m-%d") if task.deadline else "N/A",
                "Designated Escalation Manager": (
                    task.designated_manager.name or task.designated_manager.email
                ) if task.designated_manager else "Default Escalation Matrix",
            },
            action_url=ticket_url,
            action_label="View & Update Task",
        )
        dispatch_email(subject, html, [task.owner.email])


def notify_task_escalated(task, escalated_by=None):
    """
    Sends escalation notice when a task deadline passes or is manually escalated.
    Recipients: BOTH the Task Owner and the Designated Escalation Manager.
    """
    ticket = task.ticket
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{task.npd_ticket_id}"
    owner_name = (task.owner.name or task.owner.email) if task.owner else "Task Owner"
    manager_name = (
        (task.designated_manager.name or task.designated_manager.email)
        if task.designated_manager
        else "Manager"
    )

    recipients = []
    if task.owner and task.owner.email:
        recipients.append(task.owner.email)
        create_in_app_notification(
            recipient_id=task.owner_id,
            sender_id=escalated_by.id if escalated_by else None,
            event_type="NPD_TASK_ESCALATED",
            title=f"⚠️ TASK ESCALATED: NPD Ticket #{task.npd_ticket_id}",
            message=f"Task '{task.task_details}' is overdue and has been escalated to {manager_name}.",
            npd_ticket_id=task.npd_ticket_id,
        )

    if task.designated_manager and task.designated_manager.email:
        recipients.append(task.designated_manager.email)
        create_in_app_notification(
            recipient_id=task.designated_manager_id,
            sender_id=escalated_by.id if escalated_by else None,
            event_type="NPD_TASK_ESCALATED_MANAGER",
            title=f"⚠️ ESCALATION ALERT: Overdue Task for Ticket #{task.npd_ticket_id}",
            message=f"Task '{task.task_details}' assigned to {owner_name} is overdue/escalated.",
            npd_ticket_id=task.npd_ticket_id,
        )

    if recipients:
        subject = f"⚠️ [ESCALATION] NPD Task Overdue: '{task.task_details}' (Ticket #{task.npd_ticket_id})"
        html = _render_email_template(
            header_title="Task Escalation Alert",
            badge_text="Status: ESCALATED / OVERDUE",
            badge_color="#dc2626",
            intro_text=f"This task is pending past its deadline and has been escalated to management for intervention.",
            details_dict={
                "NPD Ticket": f"#{task.npd_ticket_id} - {ticket.project_name if ticket else ''}",
                "Task Details": task.task_details,
                "Assigned Task Owner": f"{owner_name} ({task.owner.email if task.owner else ''})",
                "Designated Manager": f"{manager_name} ({task.designated_manager.email if task.designated_manager else ''})",
                "Original Deadline": task.deadline.strftime("%Y-%m-%d") if task.deadline else "N/A",
                "Revised Deadline": (
                    task.revised_deadline.strftime("%Y-%m-%d")
                    if task.revised_deadline
                    else "None"
                ),
                "Status": task.status,
            },
            action_url=ticket_url,
            action_label="Resolve Task Now",
        )
        dispatch_email(subject, html, recipients)


# -------------------------------------------------------------
# STAGE 3: MARGIN CALCULATOR APPROVAL WORKFLOW NOTIFICATIONS
# -------------------------------------------------------------

def notify_margin_calculator_submitted(ticket, margin_calc, submitter, submission_notes=None, channel_name=None):
    """
    Sends email to Vivek Sir and Utsav when a user submits a channel margin calculator for review/approval.
    """
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    submitter_name = (submitter.name or submitter.email) if submitter else "Team Member"
    submitter_email = submitter.email if submitter else ""

    recipients = ["vivek.pawar@hairdramacompany.com", "utsav@hairdramacompany.com"]
    if submitter_email and submitter_email not in recipients:
        recipients.append(submitter_email)

    channel_label = channel_name or "Channel Margins"

    # In-app notification for ticket owner
    create_in_app_notification(
        recipient_id=ticket.owner_id,
        sender_id=submitter.id if submitter else None,
        event_type="NPD_MARGIN_SUBMITTED",
        title=f"Margin Review: {channel_label} (Ticket #{ticket.id})",
        message=f"'{channel_label}' margin calculations submitted by {submitter_name} for review & approval by Vivek Sir.",
        npd_ticket_id=ticket.id,
    )

    # Build channel summary snippet
    calc_list = margin_calc.calculators or []
    channel_names = ", ".join([c.get("name") or "Channel" for c in calc_list]) if calc_list else "Channel Margins"

    subject = f"Review Required: {channel_label} Margin Submitted for NPD Ticket #{ticket.id} ({ticket.project_name})"
    html = _render_email_template(
        header_title=f"NPD Margin Review: {channel_label}",
        badge_text="Status: Pending Approval",
        badge_color="#f59e0b",
        intro_text=f"<strong>{submitter_name}</strong> has submitted <strong>{channel_label}</strong> margin calculations for <strong>{ticket.project_name}</strong> and requested your review & sign-off.",
        details_dict={
            "Ticket ID": f"#{ticket.id}",
            "Product / Project": ticket.project_name,
            "Channel Submitted": channel_label,
            "Submitted By": f"{submitter_name} ({submitter_email})",
            "All Ticket Channels": f"{len(calc_list)} ({channel_names})",
            "Submission Remarks": submission_notes or "Ready for approval",
            "Target Approver": "Vivek Pawar (vivek.pawar@hairdramacompany.com)",
        },
        action_url=ticket_url,
        action_label="Review & Approve Margins",
    )
    dispatch_email(subject, html, recipients)


def notify_margin_calculator_approved(
    ticket, margin_calc, approver, approval_remarks=None, channel_name=None, submitter_id=None
):
    """
    Sends email confirmation when Vivek Sir approves a channel margin calculator.
    """
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    approver_name = (approver.name or approver.email) if approver else "Vivek Pawar"
    approver_email = approver.email if approver else "vivek.pawar@hairdramacompany.com"

    recipients = ["vivek.pawar@hairdramacompany.com", "utsav@hairdramacompany.com"]
    if margin_calc.submitter and margin_calc.submitter.email and margin_calc.submitter.email not in recipients:
        recipients.append(margin_calc.submitter.email)
    if ticket.owner and ticket.owner.email and ticket.owner.email not in recipients:
        recipients.append(ticket.owner.email)

    channel_label = channel_name or "Channel Margins"
    target_recipient = submitter_id or margin_calc.submitted_by or ticket.owner_id

    create_in_app_notification(
        recipient_id=target_recipient,
        sender_id=approver.id if approver else None,
        event_type="NPD_MARGIN_APPROVED",
        title=f"✅ Margin Approved: {channel_label} (Ticket #{ticket.id})",
        message=f"'{channel_label}' margins for '{ticket.project_name}' approved by {approver_name}.",
        npd_ticket_id=ticket.id,
    )

    subject = f"✅ Approved: {channel_label} Margin Signed Off for Ticket #{ticket.id} ({ticket.project_name})"
    html = _render_email_template(
        header_title=f"NPD Margin Approved: {channel_label}",
        badge_text="Status: APPROVED & FINALIZED",
        badge_color="#10b981",
        intro_text=f"The <strong>{channel_label}</strong> margin calculations for <strong>{ticket.project_name}</strong> have been formally approved by <strong>{approver_name}</strong>.",
        details_dict={
            "Ticket ID": f"#{ticket.id}",
            "Product / Project": ticket.project_name,
            "Approved Channel": channel_label,
            "Approved By": f"{approver_name} ({approver_email})",
            "Approval Remarks": approval_remarks or "Approved as final margin structure",
            "Approved At": helpers.get_ist_now_datetime().strftime("%d-%b-%Y %I:%M %p"),
        },
        action_url=ticket_url,
        action_label="View Final Approved Margins",
    )
    dispatch_email(subject, html, recipients)


def notify_margin_calculator_rejected(
    ticket, margin_calc, approver, rejection_remarks=None, channel_name=None, submitter_id=None
):
    """
    Sends email when changes/revisions are requested for a channel margin calculator.
    """
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"
    approver_name = (approver.name or approver.email) if approver else "Approver"

    recipients = ["utsav@hairdramacompany.com"]
    if margin_calc.submitter and margin_calc.submitter.email and margin_calc.submitter.email not in recipients:
        recipients.append(margin_calc.submitter.email)
    if ticket.owner and ticket.owner.email and ticket.owner.email not in recipients:
        recipients.append(ticket.owner.email)

    channel_label = channel_name or "Channel Margins"
    target_recipient = submitter_id or margin_calc.submitted_by or ticket.owner_id

    create_in_app_notification(
        recipient_id=target_recipient,
        sender_id=approver.id if approver else None,
        event_type="NPD_MARGIN_REJECTED",
        title=f"Revision Requested: {channel_label} (Ticket #{ticket.id})",
        message=f"'{channel_label}' margins for '{ticket.project_name}' returned for revision by {approver_name}. Notes: {rejection_remarks or 'Review inputs'}",
        npd_ticket_id=ticket.id,
    )

    subject = f"Revision Needed: {channel_label} Margin for Ticket #{ticket.id} ({ticket.project_name})"
    html = _render_email_template(
        header_title=f"Margin Revision Required: {channel_label}",
        badge_text="Status: Revision Requested",
        badge_color="#dc2626",
        intro_text=f"The <strong>{channel_label}</strong> margin calculations for <strong>{ticket.project_name}</strong> have been reviewed by <strong>{approver_name}</strong> and returned with revision notes.",
        details_dict={
            "Ticket ID": f"#{ticket.id}",
            "Product / Project": ticket.project_name,
            "Channel": channel_label,
            "Reviewed By": approver_name,
            "Feedback / Notes": rejection_remarks or "Please revise calculations and re-submit",
            "Next Steps": "Update values/formulas in this channel and re-submit for review",
        },
        action_url=ticket_url,
        action_label="Revise Margin Calculator",
    )
    dispatch_email(subject, html, recipients)


def notify_task_owners_status_reminder(ticket, owner, tasks, sender=None):
    """
    Sends a consolidated reminder email to a task owner listing all their active tasks
    for an NPD ticket, asking for status update or reason for delay.
    """
    if not owner or not owner.email or not tasks:
        return

    owner_name = (owner.name or owner.email.split("@")[0].capitalize())
    sender_name = (sender.name or sender.email) if sender else "Management / Dev Team"
    ticket_url = f"{PORTAL_BASE_URL}/project-house/npd-tickets/{ticket.id}"

    # Build tasks table rows
    task_rows_html = ""
    for idx, tk in enumerate(tasks, start=1):
        dl_str = tk.deadline.strftime("%d-%b-%Y") if tk.deadline else "No deadline"
        if tk.revised_deadline:
            dl_str += f" <span style='color: #ea580c; font-size: 11px;'>(Rev: {tk.revised_deadline.strftime('%d-%b-%Y')})</span>"

        status_color = "#16a34a" if tk.status == "Completed" else "#ea580c" if tk.status == "In-Progress" else "#dc2626" if tk.status in ["Overdue", "Escalated"] else "#64748b"
        task_rows_html += f"""
        <tr>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; font-weight: 700; color: #0f172a; width: 50%;">
                {idx}. {tk.task_details}
            </td>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 12px; font-weight: 600; color: #334155; white-space: nowrap;">
                {dl_str}
            </td>
            <td style="padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; white-space: nowrap;">
                <span style="display: inline-block; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; color: #ffffff; background-color: {status_color};">
                    {tk.status}
                </span>
            </td>
        </tr>
        """

    subject = f"[Action Required] Task Status Reminder: NPD Ticket #{ticket.id} - {ticket.project_name}"
    intro_text = f"""
    Hello <strong>{owner_name}</strong>,<br><br>
    This is a friendly reminder regarding your assigned task(s) for NPD Project <strong>#{ticket.id}: {ticket.project_name}</strong>.<br><br>
    <div style="background-color: #f1f5f9; border-left: 4px solid #7c3aed; padding: 12px 16px; border-radius: 4px; font-size: 13px; color: #1e293b; line-height: 1.5;">
        <strong>Next Steps Required:</strong><br>
        &bull; <strong>If completed:</strong> Please open the ticket portal and update the task status to <strong>Completed</strong>.<br>
        &bull; <strong>If in-progress or delayed:</strong> Please update the ticket with your latest status and reason for delay, or reply directly to this email.
    </div>
    """

    html = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; }}
            .container {{ max-width: 650px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }}
            .header {{ background: linear-gradient(135deg, #1e1b4b 0%, #312e81 100%); padding: 24px 32px; color: #ffffff; }}
            .header h1 {{ margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }}
            .badge {{ display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-top: 8px; background-color: #7c3aed; color: #ffffff; }}
            .body-content {{ padding: 32px; }}
            .intro {{ font-size: 14px; color: #334155; line-height: 1.6; margin-top: 0; margin-bottom: 20px; }}
            .table-box {{ width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; margin-top: 16px; margin-bottom: 24px; }}
            .table-box th {{ background-color: #f8fafc; padding: 10px 12px; font-size: 11px; text-transform: uppercase; font-weight: 800; color: #64748b; text-align: left; border-bottom: 1px solid #e2e8f0; }}
            .btn {{ display: inline-block; background-color: #7c3aed; color: #ffffff !important; padding: 12px 28px; border-radius: 10px; font-weight: 700; text-decoration: none; font-size: 14px; box-shadow: 0 4px 10px rgba(124, 58, 237, 0.25); }}
            .footer {{ background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 32px; font-size: 11px; color: #94a3b8; text-align: center; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>NPD Task Status Check & Reminder</h1>
                <div class="badge">NPD Ticket #{ticket.id}</div>
            </div>
            <div class="body-content">
                <div class="intro">{intro_text}</div>
                <table class="table-box">
                    <thead>
                        <tr>
                            <th>Task Description</th>
                            <th>Deadline</th>
                            <th style="text-align: right;">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {task_rows_html}
                    </tbody>
                </table>
                <div style="text-align: center; margin-top: 24px; margin-bottom: 8px;">
                    <a href="{ticket_url}" class="btn" target="_blank">Open Ticket & Update Status</a>
                </div>
            </div>
            <div class="footer">
                HairDrama Internal Enterprise Portal &bull; New Product Development Task Governance &bull; Sent by {sender_name}
            </div>
        </div>
    </body>
    </html>
    """

    create_in_app_notification(
        recipient_id=owner.id,
        sender_id=sender.id if sender else None,
        event_type="NPD_TASK_REMINDER",
        title=f"Task Status Reminder: Ticket #{ticket.id}",
        message=f"Reminder to update status or delay reason for your {len(tasks)} assigned task(s) on '{ticket.project_name}'.",
        npd_ticket_id=ticket.id,
    )

    dispatch_email(subject, html, [owner.email])


