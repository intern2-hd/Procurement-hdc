from flask import Blueprint, request
from sqlalchemy import func, and_, or_, cast, String
from core import db, cache
from core.models.procurement.pr import PR
from core.models.procurement.rfq import RFQ
from core.models.procurement.mr import MR
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import datetime
from collections import defaultdict

procurement_dashboard_bp = Blueprint("procurement_dashboard_bp", __name__)


def format_delta(delta):
    if not delta:
        return "N/A"
    seconds = int(delta.total_seconds())
    if seconds < 0:
        return "0s"

    days = seconds // 86400
    hours = (seconds % 86400) // 3600
    minutes = (seconds % 3600) // 60

    parts = []
    if days > 0:
        parts.append(f"{days}d")
    if hours > 0:
        parts.append(f"{hours}h")
    if minutes > 0:
        parts.append(f"{minutes}m")

    return " ".join(parts) if parts else "0m"


@procurement_dashboard_bp.route("/overview", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_procurement_overview(user_id, user_role):
    try:
        end_date_str = request.args.get("end_date")
        start_date_str = request.args.get("start_date")

        # Defaults: Today and 30 days ago
        end_date = (
            datetime.datetime.strptime(end_date_str, "%Y-%m-%d")
            if end_date_str
            else datetime.datetime.now()
        )
        if start_date_str:
            start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d")
        else:
            start_date = end_date - datetime.timedelta(days=30)

        # Set time to start of start_date and end of end_date
        start_dt = start_date.replace(hour=0, minute=0, second=0, microsecond=0)
        end_dt = end_date.replace(hour=23, minute=59, second=59, microsecond=999999)

        # 1. TOTAL RAISED: PRs created in [start, end]
        prs_raised = (
            db.session.query(PR)
            .filter(PR.created_at >= start_dt, PR.created_at <= end_dt)
            .all()
        )
        raised_count = len(prs_raised)
        raised_ids = [p.id for p in prs_raised]

        # 2. STATUS TRACKING for the Cohort
        # Find closure status for the PRs raised in this period
        closed_cohort_count = 0
        closed_pr_ids = []
        completion_dates = {}  # prid -> date

        if raised_ids:
            status_query = (
                db.session.query(
                    SkuPRBifurcation.prid,
                    func.count(SkuPRBifurcation.id).label("total_skus"),
                    func.count(MR.po_drive_id).label("released_skus"),
                    func.max(MR.po_released_date).label("final_release_date"),
                )
                .outerjoin(MR, SkuPRBifurcation.mrid == MR.id)
                .filter(SkuPRBifurcation.prid.in_(raised_ids))
                .group_by(SkuPRBifurcation.prid)
                .all()
            )

            for row in status_query:
                # PR is closed if EVERY SKU has a released PO (po_drive_id logic)
                if row.total_skus == row.released_skus and row.total_skus > 0:
                    closed_cohort_count += 1
                    closed_pr_ids.append(row.prid)
                    if row.final_release_date:
                        completion_dates[row.prid] = row.final_release_date

        # 3. STILL OPEN TODAY: Count entries in the cohort where is_new is still True
        total_still_open = sum(1 for p in prs_raised if p.is_new)

        # 4. VELOCITY: Raised vs Closed per day
        velocity_map = {}
        curr = start_dt.date()
        while curr <= end_dt.date():
            velocity_map[curr.strftime("%Y-%m-%d")] = {"raised": 0, "closed": 0}
            curr += datetime.timedelta(days=1)

        for pr in prs_raised:
            d_str = pr.created_at.strftime("%Y-%m-%d")
            if d_str in velocity_map:
                velocity_map[d_str]["raised"] += 1

        for p_date in completion_dates.values():
            if p_date:
                d_str = p_date.strftime("%Y-%m-%d")
                if d_str in velocity_map:
                    velocity_map[d_str]["closed"] += 1

        # 5. STAGE SLA DATA (Cohort only)
        all_relevant_pr_ids = raised_ids
        if not all_relevant_pr_ids:
            return APIResponse.respond(
                {
                    "summary": {
                        "total_raised": raised_count,
                        "total_closed": closed_cohort_count,
                        "total_open": total_still_open,
                    },
                    "stages": [],
                    "overall_sla": {
                        "avg": "N/A",
                        "min": "N/A",
                        "max": "N/A",
                        "count": 0,
                    },
                    "velocity": [],
                },
                200,
            )

        bifurcations = SkuPRBifurcation.query.filter(
            SkuPRBifurcation.prid.in_(all_relevant_pr_ids)
        ).all()
        rfqs = {
            r.id: r
            for r in RFQ.query.filter(
                RFQ.id.in_(list(set(b.rfqid for b in bifurcations if b.rfqid)))
            ).all()
        }
        mrs = {
            m.id: m
            for m in MR.query.filter(
                MR.id.in_(list(set(b.mrid for b in bifurcations if b.mrid)))
            ).all()
        }

        all_user_ids = set()
        for pid in all_relevant_pr_ids:
            p = PR.query.get(pid)
            if p:
                all_user_ids.add(p.created_by)
                if p.pr_reviewed_by:
                    all_user_ids.add(p.pr_reviewed_by)
                if p.pr_approved_by:
                    all_user_ids.add(p.pr_approved_by)
        for mr in mrs.values():
            if mr.mr_review_by:
                all_user_ids.add(mr.mr_review_by)
            if mr.po_created_by:
                all_user_ids.add(mr.po_created_by)
            if mr.po_review_by:
                all_user_ids.add(mr.po_review_by)
            if mr.po_approved_by:
                all_user_ids.add(mr.po_approved_by)
        for rfq in rfqs.values():
            if rfq.created_by:
                all_user_ids.add(rfq.created_by)
        users = {
            u.id: u.name or u.email
            for u in User.query.filter(User.id.in_(list(all_user_ids))).all()
        }

        pr_lifecycle_data = []
        bifs_by_pr = defaultdict(list)
        for b in bifurcations:
            bifs_by_pr[b.prid].append(b)

        for pid in all_relevant_pr_ids:
            pr = PR.query.get(pid)
            if not pr:
                continue
            pr_bifs = bifs_by_pr[pid]
            pr_rfqs = sorted(
                [rfqs[b.rfqid] for b in pr_bifs if b.rfqid in rfqs],
                key=lambda x: x.created_at,
            )
            pr_mrs = sorted(
                [mrs[b.mrid] for b in pr_bifs if b.mrid in mrs],
                key=lambda x: x.created_at,
            )
            first_rfq, first_mr = pr_rfqs[0] if pr_rfqs else None, (
                pr_mrs[0] if pr_mrs else None
            )

            lifecycle = {
                "id": pr.id,
                "created_at": pr.created_at,
                "created_by": pr.created_by,
                "pr_reviewed_at": pr.pr_reviewed_date,
                "pr_reviewed_by": pr.pr_reviewed_by,
                "pr_approved_at": pr.pr_approved_date,
                "pr_approved_by": pr.pr_approved_by,
                "rfq_raised_at": first_rfq.created_at if first_rfq else None,
                "rfq_raised_by": first_rfq.created_by if first_rfq else None,
                "po_raised_at": first_mr.created_at if first_mr else None,
                "po_raised_by": first_mr.created_by if first_mr else None,
                "po_req_reviewed_at": first_mr.mr_review_date if first_mr else None,
                "po_req_reviewed_by": first_mr.mr_review_by if first_mr else None,
                "po_created_at": first_mr.po_created_date if first_mr else None,
                "po_created_by": first_mr.po_created_by if first_mr else None,
                "po_reviewed_at": first_mr.po_review_date if first_mr else None,
                "po_reviewed_by": first_mr.po_review_by if first_mr else None,
                "po_approved_at": first_mr.po_approved_date if first_mr else None,
                "po_approved_by": first_mr.po_approved_by if first_mr else None,
                "po_released_at": (
                    first_mr.po_released_date
                    if first_mr and first_mr.po_released_date
                    else None
                ),
                "po_released_by": first_mr.po_released_by if first_mr else None,
            }
            pr_lifecycle_data.append(lifecycle)

        stage_configs = [
            (
                "PR Create to PR Review",
                "created_at",
                "pr_reviewed_at",
                "pr_reviewed_by",
            ),
            (
                "PR Review to PR Approve",
                "pr_reviewed_at",
                "pr_approved_at",
                "pr_approved_by",
            ),
            (
                "PR Approve to RFQ Raise",
                "pr_approved_at",
                "rfq_raised_at",
                "rfq_raised_by",
            ),
            ("RFQ Raise to PO Raise", "rfq_raised_at", "po_raised_at", "po_raised_by"),
            (
                "PO Raise to PO Request Review",
                "po_raised_at",
                "po_req_reviewed_at",
                "po_req_reviewed_by",
            ),
            (
                "PO Request Review to PO Create",
                "po_req_reviewed_at",
                "po_created_at",
                "po_created_by",
            ),
            (
                "PO Create to PO Review",
                "po_created_at",
                "po_reviewed_at",
                "po_reviewed_by",
            ),
            (
                "PO Review to PO Approve",
                "po_reviewed_at",
                "po_approved_at",
                "po_approved_by",
            ),
            (
                "PO Approve to PO Release",
                "po_approved_at",
                "po_released_at",
                "po_released_by",
            ),
        ]

        stage_stats, overall_seconds = [], []
        for label, start_key, end_key, person_key in stage_configs:
            deltas, p_deltas, p_counts, count_eligible = (
                [],
                defaultdict(list),
                defaultdict(int),
                0,
            )
            for item in pr_lifecycle_data:
                s, e, p = item.get(start_key), item.get(end_key), item.get(person_key)
                if e:
                    count_eligible += 1
                    if p:
                        p_counts[p] += 1
                    if s:
                        diff = (e - s).total_seconds()
                        if diff >= 0:
                            deltas.append(diff)
                            if p:
                                p_deltas[p].append(diff)

            if count_eligible > 0:
                avg_s = sum(deltas) / len(deltas) if deltas else 0
                p_wise = []
                # Include anyone who did an action (p_counts) or has a duration (p_deltas)
                all_pids = set(p_counts.keys()) | set(p_deltas.keys())
                for pid in all_pids:
                    ds = p_deltas.get(pid, [])
                    p_avg_s = sum(ds) / len(ds) if ds else 0
                    contri = (
                        (p_counts[pid] / count_eligible) * 100
                        if count_eligible > 0
                        else 0
                    )
                    p_wise.append(
                        {
                            "id": pid,
                            "name": users.get(pid, f"User {pid}"),
                            "avg_time": (
                                format_delta(datetime.timedelta(seconds=p_avg_s))
                                if ds
                                else "N/A"
                            ),
                            "count": p_counts[pid],
                            "contribution": round(contri, 1),
                        }
                    )

                stage_stats.append(
                    {
                        "stage": label,
                        "avg_time": format_delta(datetime.timedelta(seconds=avg_s)),
                        "min_time": format_delta(
                            datetime.timedelta(seconds=min(deltas))
                        ),
                        "max_time": format_delta(
                            datetime.timedelta(seconds=max(deltas))
                        ),
                        "avg_seconds": avg_s,
                        "count": count_eligible,
                        "person_wise": sorted(
                            p_wise, key=lambda x: x["count"], reverse=True
                        ),
                    }
                )
            else:
                stage_stats.append(
                    {
                        "stage": label,
                        "avg_time": "N/A",
                        "min_time": "N/A",
                        "max_time": "N/A",
                        "avg_seconds": 0,
                        "count": 0,
                        "person_wise": [],
                    }
                )

        for item in pr_lifecycle_data:
            # Overall SLA calculation for the cohort
            s, e = item.get("created_at"), item.get("po_released_at")
            if s and e:
                diff = (e - s).total_seconds()
                if diff >= 0:
                    overall_seconds.append(diff)

        overall_sla = {
            "avg": (
                format_delta(
                    datetime.timedelta(
                        seconds=sum(overall_seconds) / len(overall_seconds)
                    )
                )
                if overall_seconds
                else "N/A"
            ),
            "min": (
                format_delta(datetime.timedelta(seconds=min(overall_seconds)))
                if overall_seconds
                else "N/A"
            ),
            "max": (
                format_delta(datetime.timedelta(seconds=max(overall_seconds)))
                if overall_seconds
                else "N/A"
            ),
            "count": len(overall_seconds),
        }

        velocity_list = []
        curr = start_dt.date()
        while curr <= end_dt.date():
            d_str = curr.strftime("%Y-%m-%d")
            v = velocity_map.get(d_str, {"raised": 0, "closed": 0})
            velocity_list.append(
                {"date": d_str, "raised": v["raised"], "closed": v["closed"]}
            )
            curr += datetime.timedelta(days=1)

        return APIResponse.respond(
            {
                "summary": {
                    "total_raised": raised_count,
                    "total_closed": closed_cohort_count,
                    "total_open": total_still_open,
                },
                "stages": stage_stats,
                "overall_sla": overall_sla,
                "velocity": velocity_list,
            },
            200,
        )
    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)
