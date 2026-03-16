from flask import Blueprint, request
from core import db
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required, api_key_required
from core.libs.helpers import get_ist_now
from core.models.issue import Issue, IssueStatus, IssuePriority
from core.models.warehouse.packing import PackingOrderItem, ImageIssueEnum
from core.models.product.product import Product
from sqlalchemy import func, case
import os
from datetime import timedelta
from flask_mail import Message
from core.libs.helpers import get_ist_now_datetime, setup_mail

issue_resources = Blueprint("issue_resources", __name__)


# @issue_resources.route("/sync-image-issues", methods=["POST"], strict_slashes=False)

# @check_jwt
# @role_required([1, 2, 7, 10])
# def sync_image_issues(user_id, user_role):
#     return _execute_sync()


@issue_resources.route(
    "/direct-sync-image-issues", methods=["POST"], strict_slashes=False
)
@api_key_required
def direct_sync_image_issues_route():
    return _execute_sync()


@issue_resources.route("/send-issues-digest", methods=["POST"], strict_slashes=False)
@api_key_required
def send_issues_digest_api():
    """
    Sends an email digest of issues.
    Table 1: Unresolved issues (All time backlog + highlight last 7 days?)
    Table 2: Resolved issues in last 7 days.
    """
    try:
        now = get_ist_now_datetime()
        seven_days_ago = now - timedelta(days=7)

        # 1. Fetch Data
        unresolved_issues = (
            Issue.query.filter(
                Issue.status.in_([IssueStatus.OPEN, IssueStatus.IN_PROGRESS])
            )
            .order_by(Issue.priority.asc(), Issue.created_at.asc())
            .all()
        )

        resolved_last_7 = (
            Issue.query.filter(
                Issue.status == IssueStatus.RESOLVED,
                Issue.resolved_at >= seven_days_ago,
            )
            .order_by(Issue.resolved_at.desc())
            .all()
        )

        total_unresolved = len(unresolved_issues)

        # 2. Build HTML Body
        html_body = f"""
        <html>
        <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
            <div style="max-width: 900px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px; background-color: #f9f9f9;">
                <h2 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px;">Issues Digest Report</h2>
                <p style="font-size: 14px; color: #7f8c8d;">Generated on: {now.strftime('%d-%m-%Y %H:%M')}</p>

                <div style="background-color: #fff; padding: 15px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); margin-bottom: 30px;">
                    <h3 style="color: #e74c3c; margin-top: 0;">1. Open & In-Progress Issues (Total: {total_unresolved})</h3>
                    <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                        <thead>
                            <tr style="background-color: #34495e; color: #fff; text-align: left;">
                                <th style="padding: 10px; border: 1px solid #ddd;">ID</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Type</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">SKU</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Description</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Assigned To</th>
                                <th style="padding: 10px; border: 1px solid #ddd; text-align: center;">Reps</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Status</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Priority</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Raised</th>
                                <th style="padding: 10px; border: 1px solid #ddd; text-align: center;">Age (Days)</th>
                            </tr>
                        </thead>
                        <tbody>
        """

        if not unresolved_issues:
            html_body += '<tr><td colspan="10" style="padding: 20px; text-align: center; color: #7f8c8d;">No unresolved issues found. Great job!</td></tr>'
        else:
            for issue in unresolved_issues:
                days_ago = (now - issue.created_at).days
                row_bg = "#fff"
                if days_ago >= 7:
                    row_bg = "#fff5f5"  # Highlight stale issues

                owner_name = (
                    issue.owner.name
                    if issue.owner and issue.owner.name
                    else (
                        issue.owner.email.split("@")[0]
                        if issue.owner and issue.owner.email
                        else "Unassigned"
                    )
                )

                priority_color = "#333"
                if issue.priority == IssuePriority.URGENT:
                    priority_color = "#c0392b; font-weight: bold;"
                elif issue.priority == IssuePriority.HIGH:
                    priority_color = "#d35400;"

                html_body += f"""
                            <tr style="background-color: {row_bg};">
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">#{issue.id}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.issue_type}</td>
                                <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">{issue.reference_id}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.description or '-'}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{owner_name}</td>
                                <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">{issue.report_count}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;"><span style="text-transform: capitalize;">{issue.status.value.replace('_', ' ')}</span></td>
                                <td style="padding: 8px; border: 1px solid #ddd; color: {priority_color}">{issue.priority.value.upper()}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.created_at.strftime('%d-%m-%Y')}</td>
                                <td style="padding: 8px; border: 1px solid #ddd; text-align: center; font-weight: bold;">{days_ago}</td>
                            </tr>
                """

        html_body += f"""
                        </tbody>
                    </table>
                </div>

                <div style="background-color: #fff; padding: 15px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                    <h3 style="color: #27ae60; margin-top: 0;">2. Recently Resolved (Last 7 Days: {len(resolved_last_7)})</h3>
                    <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
                        <thead>
                            <tr style="background-color: #2ecc71; color: #fff; text-align: left;">
                                <th style="padding: 10px; border: 1px solid #ddd;">ID</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Type</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">SKU</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Resolved By</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Raised</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Resolved</th>
                                <th style="padding: 10px; border: 1px solid #ddd;">Priority</th>
                            </tr>
                        </thead>
                        <tbody>
        """

        if not resolved_last_7:
            html_body += '<tr><td colspan="7" style="padding: 20px; text-align: center; color: #7f8c8d;">No issues resolved in the last 7 days.</td></tr>'
        else:
            for issue in resolved_last_7:
                owner_name = (
                    issue.owner.name
                    if issue.owner and issue.owner.name
                    else (
                        issue.owner.email.split("@")[0]
                        if issue.owner and issue.owner.email
                        else "System"
                    )
                )
                html_body += f"""
                            <tr>
                                <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">#{issue.id}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.issue_type}</td>
                                <td style="padding: 8px; border: 1px solid #ddd; font-family: monospace;">{issue.reference_id}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{owner_name}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.created_at.strftime('%d-%m-%Y')}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.resolved_at.strftime('%d-%m-%Y') if issue.resolved_at else '-'}</td>
                                <td style="padding: 8px; border: 1px solid #ddd;">{issue.priority.value.upper()}</td>
                            </tr>
                """

        html_body += """
                        </tbody>
                    </table>
                </div>

                <p style="margin-top: 30px; font-size: 12px; color: #95a5a6; text-align: center;">
                    This is an automated system report from the HairDrama Technical Dashboard.
                </p>
            </div>
        </body>
        </html>
        """

        # 3. Send Email
        mail = setup_mail()
        recipient_main = [
            "shiva@hairdramacompany.com",
            "shweta.sharma@hairdramacompany.com",
            "kusum.chauhan@hairdramacompany.com",
            "Preksha@hairdramacompany.com",
            "dharmendra.kumar@infotelgroup.in",
            "bhaskar@hairdramacompany.com",
            "Abhishek@hairdramacompany.com",
            "sanket@hairdramacompany.com",
            "mitva.shah@hairdramacompany.com",
            "sohan.lal@hairdramacompany.com",
            "aarti@hairdramacompany.com",
            "varun.sahal1@hairdramacompany.com",
            "priyanka@hairdramacompany.com",
            "chintan.bhatt@sharesquare.ae",
            "inder@hairdramacompany.com",
            "nagji@hairdramacompany.com",
            "deven.panchal@hairdramacompany.com",
            "shubhangin.mehta@hairdramacompany.com",
            "tulsiram.prajapat@hairdramacompany.com",
            "megha.mohandas@infotelgroup.in",
            "manali@hairdramacompany.com",
            "veerendra.kumar@hairdramacompany.com",
            "divya.wattal@hairdramacompany.com",
            "sandhya@hairdramacompany.com",
        ]
        cc_list = ["vivek.pawar@hairdramacompany.com"]
        # recipient_main = ["shiva@hairdramacompany.com"]
        # cc_list = ["shiva@hairdramacompany.com"]

        msg = Message(
            subject=f"🔍 Issue Tracker Digest: {total_unresolved} Pending | {len(resolved_last_7)} Resolved",
            recipients=recipient_main,
            cc=cc_list,
            html=html_body,
        )

        mail.send(msg)
        return APIResponse.respond(
            {
                "message": "Digest email sent successfully",
                "unresolved": total_unresolved,
                "resolved": len(resolved_last_7),
            },
            200,
        )

    except Exception as e:
        return HDCoError.server_error(False, e)


@issue_resources.route("/", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_issues(user_id, user_role):
    try:
        status = request.args.get("status")
        issue_type = request.args.get("type")

        query = Issue.query

        if status == "unassigned":
            query = query.filter(Issue.owner_id == None)
        elif status == "open":
            query = query.filter(
                Issue.status == IssueStatus.OPEN, Issue.owner_id != None
            )
        elif status and status != "all":
            try:
                query = query.filter(Issue.status == IssueStatus(status))
            except ValueError:
                return APIResponse.respond({"error": f"Invalid status: {status}"}, 400)

        if issue_type:
            query = query.filter(Issue.issue_type == issue_type)

        priority_order = case(
            (Issue.priority == IssuePriority.URGENT, 1),
            (Issue.priority == IssuePriority.HIGH, 2),
            (Issue.priority == IssuePriority.MEDIUM, 3),
            (Issue.priority == IssuePriority.LOW, 4),
            else_=5,
        )

        issues = query.order_by(
            priority_order.asc(),
            Issue.first_reported_at.asc(),
            Issue.report_count.desc(),
            Issue.id.asc(),
        ).all()
        return APIResponse.respond([i.to_dict() for i in issues], 200)
    except Exception as e:
        return HDCoError.server_error(False, e)


@issue_resources.route("/stats", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_issue_stats(user_id, user_role):
    try:
        # 1. Basic Status Counts
        unassigned_count = Issue.query.filter(Issue.owner_id == None).count()
        assigned_count = Issue.query.filter(
            Issue.status == IssueStatus.OPEN, Issue.owner_id != None
        ).count()
        in_progress_count = Issue.query.filter(
            Issue.status == IssueStatus.IN_PROGRESS
        ).count()
        resolved_count = Issue.query.filter(
            Issue.status == IssueStatus.RESOLVED
        ).count()

        # 2. Advanced Metrics (Velocity & Trends)
        now = get_ist_now_datetime()
        thirty_days_ago = now - timedelta(days=30)

        # Calculate Average Resolution Time (Velocity)
        all_resolved = Issue.query.filter(
            Issue.status == IssueStatus.RESOLVED, Issue.resolved_at.isnot(None)
        ).all()

        avg_res_time = 0
        if all_resolved:
            total_days = sum(
                (i.resolved_at - i.created_at).days
                for i in all_resolved
                if i.resolved_at and i.created_at
            )
            avg_res_time = round(total_days / len(all_resolved), 1)

        # Daily Trend (Last 30 Days)
        trend_query = (
            db.session.query(
                func.date(Issue.resolved_at).label("date"),
                func.count(Issue.id).label("count"),
            )
            .filter(
                Issue.status == IssueStatus.RESOLVED,
                Issue.resolved_at >= thirty_days_ago,
            )
            .group_by(func.date(Issue.resolved_at))
            .order_by(func.date(Issue.resolved_at))
            .all()
        )

        # Format trend data for frontend charts
        trend_map = {str(r.date): r.count for r in trend_query}
        trend_data = []
        for i in range(30):
            d = (now - timedelta(days=i)).date()
            d_str = str(d)
            trend_data.append(
                {"date": d.strftime("%d %b"), "resolved": trend_map.get(d_str, 0)}
            )
        trend_data.reverse()

        stats = {
            "unassigned": unassigned_count,
            "open": assigned_count,
            "in_progress": in_progress_count,
            "resolved": resolved_count,
            "velocity": avg_res_time,
            "trend": trend_data,
        }
        return APIResponse.respond(stats, 200)
    except Exception as e:
        return HDCoError.server_error(False, e)


@issue_resources.route("/", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def create_issue(user_id, user_role):
    data = request.get_json()
    issue_type = data.get("issue_type")
    ref_type = data.get("reference_type")
    ref_id = data.get("reference_id")
    description = data.get("description")
    priority = data.get("priority", "medium")

    if not all([issue_type, ref_type, ref_id]):
        return APIResponse.respond({"error": "Missing required fields"}, 400)

    try:
        from core.libs.helpers import get_ist_now_datetime

        now_dt = get_ist_now_datetime()

        # Check for existing open issue of same type+ref
        existing = (
            Issue.query.filter_by(
                issue_type=issue_type,
                reference_id=ref_id,
            )
            .filter(Issue.status != IssueStatus.CLOSED)
            .first()
        )

        if existing:
            existing.report_count += 1
            existing.last_reported_at = now_dt
            db.session.commit()
            return APIResponse.respond(existing.to_dict(), 200)

        new_issue = Issue(
            issue_type=issue_type,
            reference_type=ref_type,
            reference_id=ref_id,
            description=description,
            priority=IssuePriority(priority),
            reporter_id=str(user_id),
            created_at=now_dt,
            first_reported_at=now_dt,
            last_reported_at=now_dt,
        )
        db.session.add(new_issue)
        db.session.commit()
        return APIResponse.respond(new_issue.to_dict(), 201)
    except Exception as e:
        return HDCoError.server_error(True, e)


@issue_resources.route("/batch-update", methods=["POST"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])  # Admin and Managers
def batch_update_issues(user_id, user_role):
    data = request.get_json()
    issue_ids = data.get("issue_ids", [])
    new_status = data.get("status")
    new_owner_id = data.get("owner_id")
    remarks = data.get("remarks")

    if not issue_ids:
        return APIResponse.respond({"error": "No issue IDs provided"}, 400)

    try:
        from core.models.user.user import User

        updater = User.query.get(user_id)
        updater_email = (
            updater.email.split("@")[0]
            if updater and updater.email
            else f"User {user_id}"
        )

        issues = Issue.query.filter(Issue.id.in_(issue_ids)).all()
        now = get_ist_now()

        for issue in issues:
            log_parts = []
            if new_status and issue.status.value != new_status:
                old_s = issue.status.value
                issue.status = IssueStatus(new_status)
                log_parts.append(f"Status: {old_s} -> {new_status}")
                if new_status in ["resolved", "closed"]:
                    issue.resolved_at = now

            if new_owner_id and issue.owner_id != new_owner_id:
                target_user = User.query.get(new_owner_id)
                target_email = (
                    target_user.email.split("@")[0]
                    if target_user and target_user.email
                    else f"User {new_owner_id}"
                )
                issue.owner_id = new_owner_id
                log_parts.append(f"Assigned to: {target_email}")

            if log_parts or remarks:
                msg = remarks if remarks else ", ".join(log_parts)
                issue.remarks = (
                    issue.remarks or ""
                ) + f"\n[{now}] {msg} (by {updater_email})"

        db.session.commit()

        # --- Email Notification ---
        if new_owner_id:
            try:
                target_user = User.query.get(new_owner_id)
                if target_user:
                    send_assignment_email(issues, updater, target_user, remarks)
            except Exception as mail_err:
                print(f"Warning: Failed to send assignment email: {mail_err}")

        return APIResponse.respond({"message": f"Updated {len(issues)} issues"}, 200)
    except Exception as e:
        return HDCoError.server_error(True, e)


# Internal Sync Logic


def _execute_sync():
    try:
        from core.libs.helpers import get_ist_now_datetime

        now_dt = get_ist_now_datetime()

        from datetime import timedelta

        start = request.args.get("start")
        end = request.args.get("end")

        query = (
            db.session.query(
                Product.sku,
                Product.name,
                func.count(PackingOrderItem.id).label("occurrences"),
                func.max(PackingOrderItem.created_at).label("last_seen"),
            )
            .join(PackingOrderItem, Product.id == PackingOrderItem.product_id)
            .filter(PackingOrderItem.image_issue != ImageIssueEnum.none)
        )

        if start:
            query = query.filter(PackingOrderItem.created_at >= start)
        elif not end:
            # Default to last 30 days if no range is specified
            query = query.filter(
                PackingOrderItem.created_at >= (now_dt - timedelta(days=1))
            )

        if end:
            query = query.filter(PackingOrderItem.created_at <= end)

        results = query.group_by(Product.sku, Product.name).all()

        sync_count = 0
        for r in results:
            sku, name, occurrences, last_seen = r

            latest_item = (
                PackingOrderItem.query.join(Product)
                .filter(
                    Product.sku == sku,
                    PackingOrderItem.image_issue != ImageIssueEnum.none,
                )
                .order_by(PackingOrderItem.created_at.desc())
                .first()
            )

            issue_desc = (
                f"Image reported as {latest_item.image_issue.value} by Warehouse team."
            )

            existing_issue = Issue.query.filter_by(
                issue_type="IMAGE_ISSUE", reference_id=sku
            ).first()

            if existing_issue:
                if existing_issue.status != IssueStatus.CLOSED:
                    # Update counts and timestamps
                    if existing_issue.report_count != occurrences:
                        log_msg = (
                            f"[{now_dt}] Sync: Report count increased to {occurrences}."
                        )
                        existing_issue.remarks = (
                            existing_issue.remarks or ""
                        ) + f"\n{log_msg}"

                    existing_issue.report_count = occurrences
                    existing_issue.last_reported_at = last_seen
                    existing_issue.description = issue_desc
                    sync_count += 1
            else:
                log_msg = f"[{now_dt}] System: Issue created via Warehouse Sync."
                new_issue = Issue(
                    issue_type="IMAGE_ISSUE",
                    reference_type="SKU",
                    reference_id=sku,
                    description=issue_desc,
                    priority=(
                        IssuePriority.HIGH
                        if latest_item.image_issue == ImageIssueEnum.wrong
                        else IssuePriority.MEDIUM
                    ),
                    report_count=occurrences,
                    first_reported_at=last_seen,
                    last_reported_at=last_seen,
                    remarks=log_msg,
                    reporter_id="SYSTEM_WAREHOUSE",
                    created_at=now_dt,
                )
                db.session.add(new_issue)
                sync_count += 1

        db.session.commit()
        return APIResponse.respond(
            {"message": "Sync completed", "synced_records": sync_count}, 200
        )
    except Exception as e:
        return HDCoError.server_error(True, e)


@issue_resources.route("/skus", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 8, 9, 10, 11])
def get_sku_list(u_id, u_role):
    """Minimal SKU list for dropdowns."""
    try:
        from core.models.product.product import Product

        # Fetching only ID and SKU for performance
        results = (
            db.session.query(Product.id, Product.sku)
            .filter(Product.sku.isnot(None))
            .order_by(Product.sku.asc())
            .all()
        )

        return APIResponse.respond([{"id": r.id, "sku": r.sku} for r in results], 200)
    except Exception as e:
        return HDCoError.server_error(False, e)


# @issue_resources.route("/sync-image-issues", methods=["POST"])
# def sync_image_issues():
#     """
#     Sync logic to fetch issues from Warehouse Packing.
#     Bypasses JWT if X-API-KEY or X-Sync-Key is provided.
#     """
#     # 1. API Key Bypass (for automation)
#     incoming_key = (
#         request.headers.get("X-API-KEY") or
#         request.headers.get("X-Sync-Key") or
#         request.args.get("sync_key")
#     )

#     # Check against API_KEY in .env or fallback to secret key
#     internal_secret = os.getenv("API_KEY") or os.getenv("FLASK_SECRET_KEY")

#     if incoming_key and incoming_key == internal_secret:
#         return _execute_sync()

#     # 2. Standard JWT Auth (for UI clicks)
#     @check_jwt
#     @role_required([1, 2, 7, 10])
#     def wrapped_sync(user_id, user_role, *args, **kwargs):
#         return _execute_sync()


#     # We must invoke the wrapped function which now has JWT/Role protection
#     # Since check_jwt and role_required obtain data from 'request',
#     # calling it with empty args works as the decorators will inject them.
#     return wrapped_sync()
def send_assignment_email(issues, updater, new_owner, remarks=None):
    """Sends email notification when issues are assigned to a user."""
    from core.models.user.user import User
    from flask_mail import Message

    if not issues or not new_owner:
        return

    recipients = set()
    if new_owner.email:
        recipients.add(new_owner.email)
    if updater and updater.email:
        recipients.add(updater.email)

    # Collect reporters
    reporter_emails = []
    for issue in issues:
        if issue.reporter_id and str(issue.reporter_id).isdigit():
            reporter = User.query.get(int(issue.reporter_id))
            if reporter and reporter.email:
                recipients.add(reporter.email)
                reporter_emails.append(reporter.email)

    if not recipients:
        return

    cc_list = ["vivek.pawar@hairdramacompany.com"]

    subject = f"🔔 Issue Assignment: {len(issues)} Ticket(s) Assigned to {new_owner.name or new_owner.email.split('@')[0]}"

    issue_rows = ""
    for issue in issues:
        issue_rows += f"""
        <tr>
            <td style="padding: 10px; border: 1px solid #ddd;">#{issue.id}</td>
            <td style="padding: 10px; border: 1px solid #ddd;">{issue.issue_type}</td>
            <td style="padding: 10px; border: 1px solid #ddd; font-family: monospace;">{issue.reference_id}</td>
            <td style="padding: 10px; border: 1px solid #ddd;">{issue.description or '-'}</td>
            <td style="padding: 10px; border: 1px solid #ddd;">{issue.priority.value.upper()}</td>
        </tr>
        """

    html_body = f"""
    <html>
    <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6;">
        <div style="max-width: 800px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px; background-color: #fcfcfc;">
            <h2 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px;">Issue Assignment Notification</h2>

            <div style="background-color: #fff; padding: 15px; border-radius: 8px; border: 1px solid #e0e0e0; margin-bottom: 20px;">
                <p><strong>Assigned To:</strong> {new_owner.name or new_owner.email}</p>
                <p><strong>Assigned By:</strong> {updater.name or updater.email if updater else 'System'}</p>
                {f'<p><strong>Remarks:</strong> {remarks}</p>' if remarks else ''}
            </div>

            <h3 style="color: #2c3e50;">Assigned Issues List:</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                <thead>
                    <tr style="background-color: #34495e; color: #fff; text-align: left;">
                        <th style="padding: 10px; border: 1px solid #ddd;">ID</th>
                        <th style="padding: 10px; border: 1px solid #ddd;">Type</th>
                        <th style="padding: 10px; border: 1px solid #ddd;">SKU / Ref</th>
                        <th style="padding: 10px; border: 1px solid #ddd;">Description</th>
                        <th style="padding: 10px; border: 1px solid #ddd;">Priority</th>
                    </tr>
                </thead>
                <tbody>
                    {issue_rows}
                </tbody>
            </table>

            <p style="margin-top: 30px; font-size: 12px; color: #7f8c8d; text-align: center;">
                Please visit the dashboard to review and update these issues.
            </p>
        </div>
    </body>
    </html>
    """

    mail = setup_mail()
    msg = Message(
        subject=subject, recipients=list(recipients), cc=cc_list, html=html_body
    )
    mail.send(msg)
