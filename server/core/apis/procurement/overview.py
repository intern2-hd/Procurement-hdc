from flask import Blueprint, request
from sqlalchemy import func, and_, or_, cast, String
from core import db, cache
from core.models.procurement.pr import PR
from core.models.procurement.rfq import RFQ
from core.models.procurement.mr import MR
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.gate_entry_point import GateEntry
from core.models.procurement.open_purchase_order import OpenPurchaseOrder
from core.models.procurement.QC_Batch import QCBatch
from core.models.user.user import User
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
import datetime
from collections import defaultdict

procurement_dashboard_bp = Blueprint("procurement_dashboard_bp", __name__)


def format_delta(delta):
    if delta is None:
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
                        "avg_time": (
                            format_delta(datetime.timedelta(seconds=avg_s))
                            if deltas
                            else "N/A"
                        ),
                        "min_time": (
                            format_delta(datetime.timedelta(seconds=min(deltas)))
                            if deltas
                            else "N/A"
                        ),
                        "max_time": (
                            format_delta(datetime.timedelta(seconds=max(deltas)))
                            if deltas
                            else "N/A"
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


@procurement_dashboard_bp.route("/decision-making", methods=["GET"])
@check_jwt
@role_required([1, 2, 3, 4, 5, 7, 9])
def get_procurement_decision_making(user_id, user_role):
    try:
        end_date_str = request.args.get("end_date")
        start_date_str = request.args.get("start_date")

        end_date = (
            datetime.datetime.strptime(end_date_str, "%Y-%m-%d")
            if end_date_str
            else datetime.datetime.now()
        )
        if start_date_str:
            start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d")
        else:
            start_date = end_date - datetime.timedelta(days=30)

        start_dt = start_date.replace(hour=0, minute=0, second=0, microsecond=0)
        end_dt = end_date.replace(hour=23, minute=59, second=59, microsecond=999999)
        today_start = datetime.datetime.now().replace(
            hour=0, minute=0, second=0, microsecond=0
        )

        # -------------------------------------------------------------
        # 1. PR to PO Metrics
        # -------------------------------------------------------------
        prs_raised = (
            db.session.query(PR)
            .filter(PR.created_at >= start_dt, PR.created_at <= end_dt)
            .all()
        )
        raised_count = len(prs_raised)
        raised_ids = [p.id for p in prs_raised]

        closed_cohort_count = 0
        total_still_open = sum(1 for p in prs_raised if p.is_new)
        pr_overall_seconds = []

        pr_within_sla_seconds = []
        pr_crossed_sla_seconds = []
        within_sla_count = 0
        crossed_sla_count = 0

        stage_times_overall = defaultdict(list)
        stage_times_within_sla = defaultdict(list)
        stage_times_crossed_sla = defaultdict(list)

        max_time_pr_overall = None
        max_time_overall_sec = -1
        max_time_pr_within = None
        max_time_within_sec = -1
        max_time_pr_crossed = None
        max_time_crossed_sec = -1

        stage_all_times = defaultdict(list)
        stage_configs = [
            ("PR Create to PR Review", "created_at", "pr_reviewed_at"),
            ("PR Review to PR Approve", "pr_reviewed_at", "pr_approved_at"),
            ("PR Approve to RFQ Raise", "pr_approved_at", "rfq_raised_at"),
            ("RFQ Raise to PO Raise", "rfq_raised_at", "po_raised_at"),
            ("PO Raise to PO Request Review", "po_raised_at", "po_req_reviewed_at"),
            ("PO Req Review to PO Create", "po_req_reviewed_at", "po_created_at"),
            ("PO Create to PO Review", "po_created_at", "po_reviewed_at"),
            ("PO Review to PO Approve", "po_reviewed_at", "po_approved_at"),
            ("PO Approve to PO Release", "po_approved_at", "po_released_at"),
        ]

        ACTIONABLE_PERSONS = {
            "PR Create to PR Review": "Bhavin",
            "PR Review to PR Approve": "Vivek",
            "PR Approve to RFQ Raise": "Abhishek Chavada",
            "RFQ Raise to PO Raise": "Abhishek Chavada",
            "PO Raise to PO Request Review": "Bhavin",
            "PO Req Review to PO Create": "Bhaskar",
            "PO Create to PO Review": "Bhavin",
            "PO Review to PO Approve": "Vivek",
            "PO Approve to PO Release": "Bhaskar",
            "Gate Entry to GRN/QC Done": "Shavez",
            "GRN/QC Done to Purchase Booking": "Inder",
        }

        if raised_ids:
            # Need complete PR lifecycle to calculate staged SLA & bottlenecks
            bifurcations = SkuPRBifurcation.query.filter(
                SkuPRBifurcation.prid.in_(raised_ids)
            ).all()
            bifs_by_pr = defaultdict(list)
            for b in bifurcations:
                bifs_by_pr[b.prid].append(b)

            rfq_ids = list(set(b.rfqid for b in bifurcations if b.rfqid))
            mr_ids = list(set(b.mrid for b in bifurcations if b.mrid))

            rfqs = (
                {r.id: r for r in RFQ.query.filter(RFQ.id.in_(rfq_ids)).all()}
                if rfq_ids
                else {}
            )
            mrs = (
                {m.id: m for m in MR.query.filter(MR.id.in_(mr_ids)).all()}
                if mr_ids
                else {}
            )

            for pid in raised_ids:
                pr = next((p for p in prs_raised if p.id == pid), None)
                if not pr:
                    continue
                pr_bifs = bifs_by_pr[pid]

                # PR is closed if EVERY SKU has a released PO
                is_closed = False
                if pr_bifs:
                    total_skus = len(pr_bifs)
                    released_skus = sum(
                        1 for b in pr_bifs if b.mrid in mrs and mrs[b.mrid].po_drive_id
                    )
                    is_closed = total_skus == released_skus and total_skus > 0

                if is_closed:
                    closed_cohort_count += 1

                pr_rfqs = sorted(
                    [rfqs[b.rfqid] for b in pr_bifs if b.rfqid in rfqs],
                    key=lambda x: x.created_at,
                )
                pr_mrs = sorted(
                    [mrs[b.mrid] for b in pr_bifs if b.mrid in mrs],
                    key=lambda x: x.created_at,
                )
                first_rfq = pr_rfqs[0] if pr_rfqs else None
                first_mr = pr_mrs[0] if pr_mrs else None

                lifecycle = {
                    "created_at": pr.created_at,
                    "pr_reviewed_at": pr.pr_reviewed_date,
                    "pr_approved_at": pr.pr_approved_date,
                    "rfq_raised_at": first_rfq.created_at if first_rfq else None,
                    "po_raised_at": first_mr.created_at if first_mr else None,
                    "po_req_reviewed_at": first_mr.mr_review_date if first_mr else None,
                    "po_created_at": first_mr.po_created_date if first_mr else None,
                    "po_reviewed_at": first_mr.po_review_date if first_mr else None,
                    "po_approved_at": first_mr.po_approved_date if first_mr else None,
                    "po_released_at": first_mr.po_released_date if first_mr else None,
                }

                pr_stage_diffs = {}
                for label, ks, ke in stage_configs:
                    ts, te = lifecycle.get(ks), lifecycle.get(ke)
                    if ts and te:
                        s_diff = (te - ts).total_seconds()
                        if s_diff >= 0:
                            pr_stage_diffs[label] = s_diff
                            stage_times_overall[label].append(s_diff)

                s, e = lifecycle["created_at"], lifecycle["po_released_at"]
                if s and e:
                    diff = (e - s).total_seconds()
                    if diff >= 0:
                        pr_overall_seconds.append(diff)

                        # Max overall time update
                        if diff > max_time_overall_sec:
                            max_time_overall_sec = diff
                            max_s_name = "N/A"
                            max_s_sec = -1
                            for label, sd in pr_stage_diffs.items():
                                if sd > max_s_sec:
                                    max_s_sec = sd
                                    max_s_name = label
                            max_time_pr_overall = {
                                "pr_id": pr.id,
                                "total_time": format_delta(
                                    datetime.timedelta(seconds=diff)
                                ),
                                "worst_stage": max_s_name,
                                "worst_stage_time": (
                                    format_delta(datetime.timedelta(seconds=max_s_sec))
                                    if max_s_sec >= 0
                                    else "N/A"
                                ),
                                "actionable_person": ACTIONABLE_PERSONS.get(
                                    max_s_name, "N/A"
                                ),
                            }

                        if diff <= (48 * 3600):
                            within_sla_count += 1
                            pr_within_sla_seconds.append(diff)
                            for label, sd in pr_stage_diffs.items():
                                stage_times_within_sla[label].append(sd)

                            if diff > max_time_within_sec:
                                max_time_within_sec = diff
                                max_s_name = "N/A"
                                max_s_sec = -1
                                for label, sd in pr_stage_diffs.items():
                                    if sd > max_s_sec:
                                        max_s_sec = sd
                                        max_s_name = label
                                max_time_pr_within = {
                                    "pr_id": pr.id,
                                    "total_time": format_delta(
                                        datetime.timedelta(seconds=diff)
                                    ),
                                    "worst_stage": max_s_name,
                                    "worst_stage_time": (
                                        format_delta(
                                            datetime.timedelta(seconds=max_s_sec)
                                        )
                                        if max_s_sec >= 0
                                        else "N/A"
                                    ),
                                    "actionable_person": ACTIONABLE_PERSONS.get(
                                        max_s_name, "N/A"
                                    ),
                                }
                        else:
                            crossed_sla_count += 1
                            pr_crossed_sla_seconds.append(diff)
                            for label, sd in pr_stage_diffs.items():
                                stage_times_crossed_sla[label].append(sd)

                            if diff > max_time_crossed_sec:
                                max_time_crossed_sec = diff
                                max_s_name = "N/A"
                                max_s_sec = -1
                                for label, sd in pr_stage_diffs.items():
                                    if sd > max_s_sec:
                                        max_s_sec = sd
                                        max_s_name = label
                                max_time_pr_crossed = {
                                    "pr_id": pr.id,
                                    "total_time": format_delta(
                                        datetime.timedelta(seconds=diff)
                                    ),
                                    "worst_stage": max_s_name,
                                    "worst_stage_time": (
                                        format_delta(
                                            datetime.timedelta(seconds=max_s_sec)
                                        )
                                        if max_s_sec >= 0
                                        else "N/A"
                                    ),
                                    "actionable_person": ACTIONABLE_PERSONS.get(
                                        max_s_name, "N/A"
                                    ),
                                }

        def get_worst(st_times):
            w_metrics = None
            w_time = -1
            for l, tms in st_times.items():
                if tms:
                    avg = sum(tms) / len(tms)
                    if avg > w_time:
                        w_time = avg
                        w_metrics = {
                            "stage_name": l,
                            "avg_time": format_delta(datetime.timedelta(seconds=avg)),
                            "min_time": format_delta(
                                datetime.timedelta(seconds=min(tms))
                            ),
                            "max_time": format_delta(
                                datetime.timedelta(seconds=max(tms))
                            ),
                            "count": len(tms),
                            "actionable_person": ACTIONABLE_PERSONS.get(l, "N/A"),
                        }
            return w_metrics

        pr_metrics = {
            "raised": raised_count,
            "closed": closed_cohort_count,
            "pending": total_still_open,
            "overall": {
                "avg_time": (
                    format_delta(
                        datetime.timedelta(
                            seconds=sum(pr_overall_seconds) / len(pr_overall_seconds)
                        )
                    )
                    if pr_overall_seconds
                    else "N/A"
                ),
                "min_time": (
                    format_delta(datetime.timedelta(seconds=min(pr_overall_seconds)))
                    if pr_overall_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(datetime.timedelta(seconds=max(pr_overall_seconds)))
                    if pr_overall_seconds
                    else "N/A"
                ),
                "max_time_details": max_time_pr_overall,
                "worst_average_stage": get_worst(stage_times_overall),
            },
            "within_sla": {
                "count": within_sla_count,
                "avg_time": (
                    format_delta(
                        datetime.timedelta(
                            seconds=sum(pr_within_sla_seconds)
                            / len(pr_within_sla_seconds)
                        )
                    )
                    if pr_within_sla_seconds
                    else "N/A"
                ),
                "min_time": (
                    format_delta(datetime.timedelta(seconds=min(pr_within_sla_seconds)))
                    if pr_within_sla_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(datetime.timedelta(seconds=max(pr_within_sla_seconds)))
                    if pr_within_sla_seconds
                    else "N/A"
                ),
                "max_time_details": max_time_pr_within,
                "worst_average_stage": get_worst(stage_times_within_sla),
            },
            "crossed_sla": {
                "count": crossed_sla_count,
                "avg_time": (
                    format_delta(
                        datetime.timedelta(
                            seconds=sum(pr_crossed_sla_seconds)
                            / len(pr_crossed_sla_seconds)
                        )
                    )
                    if pr_crossed_sla_seconds
                    else "N/A"
                ),
                "min_time": (
                    format_delta(
                        datetime.timedelta(seconds=min(pr_crossed_sla_seconds))
                    )
                    if pr_crossed_sla_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(
                        datetime.timedelta(seconds=max(pr_crossed_sla_seconds))
                    )
                    if pr_crossed_sla_seconds
                    else "N/A"
                ),
                "max_time_details": max_time_pr_crossed,
                "worst_average_stage": get_worst(stage_times_crossed_sla),
            },
        }

        # -------------------------------------------------------------
        # 2. Gate Entry Metrics
        # -------------------------------------------------------------
        gate_entries = GateEntry.query.filter(
            GateEntry.in_time >= start_dt, GateEntry.in_time <= end_dt
        ).all()
        ge_in = sum(1 for ge in gate_entries if ge.is_inward)
        ge_out = sum(1 for ge in gate_entries if not ge.is_inward)

        ge_closed = sum(
            1
            for ge in gate_entries
            if ge.is_inward and (ge.status.lower() == "closed" or ge.closed_at)
        )
        ge_pending = ge_in - ge_closed

        # Pre-fetch PO due dates to check reliability
        ge_po_numbers = list(set([ge.po_number for ge in gate_entries if ge.po_number]))
        ge_mrs = (
            MR.query.filter(MR.po_number.in_(ge_po_numbers)).all()
            if ge_po_numbers
            else []
        )
        ge_po_due_map = {
            m.po_number: m.po_due_date for m in ge_mrs if m.po_number and m.po_due_date
        }

        location_stats = defaultdict(int)
        ge_seconds = []
        ge_within_sla_seconds = []
        ge_crossed_sla_seconds = []
        ge_within_sla_count = 0
        ge_crossed_sla_count = 0

        inward_seconds = []
        booking_seconds = []
        vendor_invoice_seconds = []
        inward_within_count = 0
        inward_crossed_count = 0
        booking_within_count = 0
        booking_crossed_count = 0

        ge_times_overall = defaultdict(list)
        ge_times_within_sla = defaultdict(list)
        ge_times_crossed_sla = defaultdict(list)

        max_ge_overall_sec = -1
        max_time_ge_overall = None
        max_ge_within_sec = -1
        max_time_ge_within = None
        max_ge_crossed_sec = -1
        max_time_ge_crossed = None

        vendor_reliability = defaultdict(
            lambda: {"on_time": 0, "late": 0, "internal_sla_met": 0}
        )
        total_deliveries = 0
        on_time_deliveries = 0
        late_deliveries = 0
        total_internal_sla_met = 0

        ge_ids = [ge.id for ge in gate_entries]
        qc_batches = (
            QCBatch.query.filter(QCBatch.gate_entry_id.in_(ge_ids)).all()
            if ge_ids
            else []
        )
        ge_qc_map = defaultdict(list)
        for qcb in qc_batches:
            ge_qc_map[qcb.gate_entry_id].append(qcb)

        for ge in gate_entries:
            loc = ge.location or "Unknown"
            location_stats[loc] += 1

            # Reliability Check (Only for non-provisional/registered vendors)
            if not ge.is_provisional_vendor:
                if ge.po_number and ge.po_number in ge_po_due_map:
                    due_date = ge_po_due_map[ge.po_number]
                    inward_date = ge.in_time.date()
                    v_name = ge.vendor_name or ge.parcel_name or "Unknown Vendor"
                    v_name = v_name.strip() if v_name else "Unknown Vendor"
                    if not v_name:
                        v_name = "Unknown Vendor"

                    total_deliveries += 1
                    if inward_date <= due_date:
                        vendor_reliability[v_name]["on_time"] += 1
                        on_time_deliveries += 1
                    else:
                        vendor_reliability[v_name]["late"] += 1
                        late_deliveries += 1

            if ge.closed_at and ge.in_time:
                diff = (ge.closed_at - ge.in_time).total_seconds()

                if diff >= 0:
                    # Calculate QC Done time for this GE
                    ge_qcs = ge_qc_map.get(ge.id, [])
                    qc_done_at = None
                    if ge_qcs:
                        qc_done_at = max(
                            (q.end_time for q in ge_qcs if q.end_time), default=None
                        )
                    # Fallback if flag is set but no batches found with end_time
                    if not qc_done_at and ge.qc_completed:
                        qc_done_at = ge.updated_at

                    # Determine when both GRN and QC are finished based on QC requirement
                    is_qc = ge.is_qc_required if ge.is_qc_required is not None else True

                    grn_qc_done_at = None
                    if is_qc:
                        if ge.grn_done_at and qc_done_at:
                            grn_qc_done_at = max(ge.grn_done_at, qc_done_at)
                    else:
                        grn_qc_done_at = ge.grn_done_at

                    # For Challan flow, we wait for invoice. We exclude this wait time from overall SLA.
                    invoice_wait_seconds = 0
                    if ge.is_challan_flow and grn_qc_done_at and ge.invoice_received_at:
                        if ge.invoice_received_at > grn_qc_done_at:
                            invoice_wait_seconds = (
                                ge.invoice_received_at - grn_qc_done_at
                            ).total_seconds()
                            vendor_invoice_seconds.append(invoice_wait_seconds)

                    # Adjusted diff for SLA (Internal Process Time)
                    adjusted_diff = max(0, diff - invoice_wait_seconds)
                    ge_seconds.append(adjusted_diff)

                    # Check internal SLA metric for vendor reliability (using adjusted_diff)
                    if (
                        not ge.is_provisional_vendor
                        and ge.po_number
                        and ge.po_number in ge_po_due_map
                    ):
                        v_name = ge.vendor_name or ge.parcel_name or "Unknown Vendor"
                        v_name = v_name.strip() if v_name else "Unknown Vendor"
                        if not v_name:
                            v_name = "Unknown Vendor"

                        if adjusted_diff <= (48 * 3600):
                            vendor_reliability[v_name]["internal_sla_met"] += 1
                            total_internal_sla_met += 1

                    # Inward SLA check
                    if grn_qc_done_at:
                        inward_diff = (grn_qc_done_at - ge.in_time).total_seconds()
                        if inward_diff >= 0:
                            inward_seconds.append(inward_diff)
                            if inward_diff <= (48 * 3600):
                                inward_within_count += 1
                            else:
                                inward_crossed_count += 1

                    # Start of Booking stage
                    # If challan flow, start after invoice received and grn/qc done
                    # If regular flow, start after grn/qc done
                    booking_start_at = grn_qc_done_at
                    if ge.is_challan_flow and ge.invoice_received_at:
                        if grn_qc_done_at:
                            booking_start_at = max(
                                grn_qc_done_at, ge.invoice_received_at
                            )
                        else:
                            booking_start_at = ge.invoice_received_at

                    # Booking SLA check
                    pb_end_at = ge.purchase_booking_done_at or ge.closed_at
                    if booking_start_at and pb_end_at:
                        booking_diff = (pb_end_at - booking_start_at).total_seconds()
                        if booking_diff >= 0:
                            booking_seconds.append(booking_diff)
                            if booking_diff <= (48 * 3600):
                                booking_within_count += 1
                            else:
                                booking_crossed_count += 1

                    ge_stages = [
                        (
                            "Gate Entry to GRN/QC Done",
                            ge.in_time,
                            grn_qc_done_at,
                        ),
                        (
                            "GRN/QC Done to Purchase Booking",
                            booking_start_at,
                            ge.purchase_booking_done_at or ge.closed_at,
                        ),
                    ]

                    ge_stage_diffs = {}
                    for label, ts, te in ge_stages:
                        if ts and te:
                            s_diff = (te - ts).total_seconds()
                            if s_diff >= 0:
                                ge_stage_diffs[label] = s_diff
                                ge_times_overall[label].append(s_diff)

                    if adjusted_diff > max_ge_overall_sec:
                        max_ge_overall_sec = adjusted_diff
                        m_n = "N/A"
                        m_s = -1
                        for l, sd in ge_stage_diffs.items():
                            if sd > m_s:
                                m_s = sd
                                m_n = l
                        max_time_ge_overall = {
                            "gate_entry_no": ge.gate_entry_no,
                            "vendor_name": ge.vendor_name or ge.parcel_name,
                            "total_time": format_delta(
                                datetime.timedelta(seconds=adjusted_diff)
                            ),
                            "worst_stage": m_n,
                            "worst_stage_time": (
                                format_delta(datetime.timedelta(seconds=m_s))
                                if m_s >= 0
                                else "N/A"
                            ),
                            "actionable_person": ACTIONABLE_PERSONS.get(m_n, "N/A"),
                        }

                    if adjusted_diff <= (48 * 3600):
                        ge_within_sla_count += 1
                        ge_within_sla_seconds.append(adjusted_diff)
                        for l, sd in ge_stage_diffs.items():
                            ge_times_within_sla[l].append(sd)

                        if adjusted_diff > max_ge_within_sec:
                            max_ge_within_sec = adjusted_diff
                            m_n = "N/A"
                            m_s = -1
                            for l, sd in ge_stage_diffs.items():
                                if sd > m_s:
                                    m_s = sd
                                    m_n = l
                            max_time_ge_within = {
                                "gate_entry_no": ge.gate_entry_no,
                                "vendor_name": ge.vendor_name or ge.parcel_name,
                                "total_time": format_delta(
                                    datetime.timedelta(seconds=adjusted_diff)
                                ),
                                "worst_stage": m_n,
                                "worst_stage_time": (
                                    format_delta(datetime.timedelta(seconds=m_s))
                                    if m_s >= 0
                                    else "N/A"
                                ),
                                "actionable_person": ACTIONABLE_PERSONS.get(m_n, "N/A"),
                            }
                    else:
                        ge_crossed_sla_count += 1
                        ge_crossed_sla_seconds.append(adjusted_diff)
                        for l, sd in ge_stage_diffs.items():
                            ge_times_crossed_sla[l].append(sd)

                        if adjusted_diff > max_ge_crossed_sec:
                            max_ge_crossed_sec = adjusted_diff
                            m_n = "N/A"
                            m_s = -1
                            for l, sd in ge_stage_diffs.items():
                                if sd > m_s:
                                    m_s = sd
                                    m_n = l
                            max_time_ge_crossed = {
                                "gate_entry_no": ge.gate_entry_no,
                                "vendor_name": ge.vendor_name or ge.parcel_name,
                                "total_time": format_delta(
                                    datetime.timedelta(seconds=adjusted_diff)
                                ),
                                "worst_stage": m_n,
                                "worst_stage_time": (
                                    format_delta(datetime.timedelta(seconds=m_s))
                                    if m_s >= 0
                                    else "N/A"
                                ),
                                "actionable_person": ACTIONABLE_PERSONS.get(m_n, "N/A"),
                            }

        # Vendor Scorecard Format
        vendor_scorecard = []
        for v, stats in vendor_reliability.items():
            t = stats["on_time"] + stats["late"]
            if t > 0:
                vendor_scorecard.append(
                    {
                        "vendor_name": v,
                        "on_time": stats["on_time"],
                        "late": stats["late"],
                        "total": t,
                        "reliability_score": round((stats["on_time"] / t) * 100, 1),
                        "internal_sla_score": round(
                            (stats["internal_sla_met"] / t) * 100, 1
                        ),
                    }
                )
        vendor_scorecard.sort(
            key=lambda x: (
                x["reliability_score"],
                x["internal_sla_score"],
                -x["total"],
            ),
            reverse=True,
        )

        avg_inward = (
            sum(inward_seconds) / len(inward_seconds) if inward_seconds else None
        )
        avg_booking = (
            sum(booking_seconds) / len(booking_seconds) if booking_seconds else None
        )
        avg_invoice = (
            sum(vendor_invoice_seconds) / len(vendor_invoice_seconds)
            if vendor_invoice_seconds
            else None
        )

        ge_metrics = {
            "total_inward": ge_in,
            "total_outward": ge_out,
            "closed": ge_closed,
            "pending": ge_pending,
            "locations": [{"name": k, "count": v} for k, v in location_stats.items()],
            "inward_sla": {
                "within_count": inward_within_count,
                "crossed_count": inward_crossed_count,
                "avg_time": (
                    format_delta(datetime.timedelta(seconds=avg_inward))
                    if avg_inward is not None
                    else "N/A"
                ),
                "min_time": (
                    format_delta(datetime.timedelta(seconds=min(inward_seconds)))
                    if inward_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(datetime.timedelta(seconds=max(inward_seconds)))
                    if inward_seconds
                    else "N/A"
                ),
            },
            "booking_sla": {
                "within_count": booking_within_count,
                "crossed_count": booking_crossed_count,
                "avg_time": (
                    format_delta(datetime.timedelta(seconds=avg_booking))
                    if avg_booking is not None
                    else "N/A"
                ),
                "min_time": (
                    format_delta(datetime.timedelta(seconds=min(booking_seconds)))
                    if booking_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(datetime.timedelta(seconds=max(booking_seconds)))
                    if booking_seconds
                    else "N/A"
                ),
            },
            "vendor_invoice_delay": {
                "avg_time": (
                    format_delta(datetime.timedelta(seconds=avg_invoice))
                    if avg_invoice is not None
                    else "N/A"
                ),
                "min_time": (
                    format_delta(
                        datetime.timedelta(seconds=min(vendor_invoice_seconds))
                    )
                    if vendor_invoice_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(
                        datetime.timedelta(seconds=max(vendor_invoice_seconds))
                    )
                    if vendor_invoice_seconds
                    else "N/A"
                ),
                "count": len(vendor_invoice_seconds),
            },
            "overall": {
                "avg_time": (
                    format_delta(
                        datetime.timedelta(seconds=sum(ge_seconds) / len(ge_seconds))
                    )
                    if ge_seconds
                    else "N/A"
                ),
                "min_time": (
                    format_delta(datetime.timedelta(seconds=min(ge_seconds)))
                    if ge_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(datetime.timedelta(seconds=max(ge_seconds)))
                    if ge_seconds
                    else "N/A"
                ),
                "max_time_details": max_time_ge_overall,
                "worst_average_stage": get_worst(ge_times_overall),
            },
            "within_sla": {
                "count": ge_within_sla_count,
                "avg_time": (
                    format_delta(
                        datetime.timedelta(
                            seconds=sum(ge_within_sla_seconds)
                            / len(ge_within_sla_seconds)
                        )
                    )
                    if ge_within_sla_seconds
                    else "N/A"
                ),
                "min_time": (
                    format_delta(datetime.timedelta(seconds=min(ge_within_sla_seconds)))
                    if ge_within_sla_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(datetime.timedelta(seconds=max(ge_within_sla_seconds)))
                    if ge_within_sla_seconds
                    else "N/A"
                ),
                "max_time_details": max_time_ge_within,
                "worst_average_stage": get_worst(ge_times_within_sla),
            },
            "crossed_sla": {
                "count": ge_crossed_sla_count,
                "avg_time": (
                    format_delta(
                        datetime.timedelta(
                            seconds=sum(ge_crossed_sla_seconds)
                            / len(ge_crossed_sla_seconds)
                        )
                    )
                    if ge_crossed_sla_seconds
                    else "N/A"
                ),
                "min_time": (
                    format_delta(
                        datetime.timedelta(seconds=min(ge_crossed_sla_seconds))
                    )
                    if ge_crossed_sla_seconds
                    else "N/A"
                ),
                "max_time": (
                    format_delta(
                        datetime.timedelta(seconds=max(ge_crossed_sla_seconds))
                    )
                    if ge_crossed_sla_seconds
                    else "N/A"
                ),
                "max_time_details": max_time_ge_crossed,
                "worst_average_stage": get_worst(ge_times_crossed_sla),
            },
            "reliability": {
                "total_measured": total_deliveries,
                "on_time": on_time_deliveries,
                "late": late_deliveries,
                "internal_sla_score": (
                    round((total_internal_sla_met / total_deliveries) * 100, 1)
                    if total_deliveries > 0
                    else 0.0
                ),
                "scorecard": vendor_scorecard,  # Return all vendors
            },
        }

        # -------------------------------------------------------------
        # 3. Overdue POs
        # -------------------------------------------------------------
        open_pos_all = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.is_open == True
        ).all()

        pos_in_range = OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.date >= start_dt.date(),
            OpenPurchaseOrder.date <= end_dt.date(),
        ).all()
        new_po_released_in_range_count = len(set(p.order_number for p in pos_in_range))
        closed_po_in_range_count = len(
            set(p.order_number for p in pos_in_range if not p.is_open)
        )

        # We will keep `overdue_table` for open pos which are overdue to display the list,
        # but risk metrics are calculated across all open pos.
        all_open_po_numbers = list(set(p.order_number for p in open_pos_all))

        from core.models.procurement.payment import POAdvance, Payment
        from core.models.procurement.mr_type import MRType
        from sqlalchemy.orm import selectinload

        mrs_for_open_pos = (
            MR.query.options(selectinload(MR.advances))
            .filter(MR.po_number.in_(all_open_po_numbers))
            .all()
            if all_open_po_numbers
            else []
        )
        po_to_owner = {m.po_number: m.owner for m in mrs_for_open_pos if m.po_number}

        mr_type_ids = list(set(m.type for m in mrs_for_open_pos if m.type))
        mr_types = (
            MRType.query.filter(MRType.id.in_(mr_type_ids)).all() if mr_type_ids else []
        )
        type_id_to_name = {t.id: t.name for t in mr_types}
        po_to_type = {
            m.po_number: type_id_to_name.get(m.type, "Unknown Type")
            for m in mrs_for_open_pos
            if m.po_number
        }

        # Calculate Advance from Payment Table (unique list of open POs)
        payments = Payment.query.filter(
            Payment.po_number.in_(all_open_po_numbers),
            Payment.payment_type == "Advance",
        ).all()

        po_to_advance = {}
        for p in payments:
            if p.po_number:
                po_to_advance[p.po_number] = po_to_advance.get(p.po_number, 0) + float(
                    p.amount
                )

        users_for_owners = (
            User.query.filter(User.id.in_(list(set(po_to_owner.values())))).all()
            if po_to_owner
            else []
        )
        user_map = {
            u.id: u.email.split("@")[0] if u.email else "Unknown"
            for u in users_for_owners
        }

        overdue_table = []
        oldest_due_on = None
        total_advance_all_open = 0.0

        # Risk Categories:
        # 1. New + Overdue of Focus Types
        # 2. Only Overdue of Focus Types
        total_risk_all_focus = 0.0
        total_risk_overdue_focus = 0.0

        focus_types = [
            "finished goods",
            "raw material",
            "packaging material",
            "job work",
            "packaging",
        ]

        po_groups_all = defaultdict(list)
        for po in open_pos_all:
            po_groups_all[po.order_number].append(po)

        for order_number, pos_list in po_groups_all.items():
            party_name = pos_list[0].party_name
            items_summary = ", ".join(set(po.item_name for po in pos_list))
            ordered_quantity = sum(po.ordered_quantity for po in pos_list)
            balance_quantity = sum(po.balance_quantity for po in pos_list)

            due_on_dt = (
                min(po.due_on for po in pos_list if po.due_on)
                if any(po.due_on for po in pos_list)
                else None
            )
            days_overdue = 0
            is_overdue = False
            if due_on_dt:
                due_dt = datetime.datetime.combine(due_on_dt, datetime.time.min)
                days_overdue = (today_start - due_dt).days
                if days_overdue > 0:
                    is_overdue = True

                # Update oldest due_on
                if not oldest_due_on or due_on_dt < oldest_due_on:
                    oldest_due_on = due_on_dt

            advance_amount = po_to_advance.get(order_number, 0.0)
            received_value = sum(
                (p.ordered_quantity - p.balance_quantity) * (p.rate or 0)
                for p in pos_list
            )
            advance_at_risk = max(0.0, float(advance_amount) - float(received_value))

            total_advance_all_open += advance_amount
            po_type_name = po_to_type.get(order_number, "Unknown Type")
            is_focus = po_type_name.lower() in focus_types

            if is_focus:
                total_risk_all_focus += advance_at_risk

            if is_overdue and is_focus:
                total_risk_overdue_focus += advance_at_risk

            if is_overdue:
                owner_id = po_to_owner.get(order_number)
                owner_name = user_map.get(owner_id, "System") if owner_id else "Unknown"

                overdue_table.append(
                    {
                        "order_number": order_number,
                        "items_summary": items_summary,
                        "party_name": party_name,
                        "ordered_quantity": ordered_quantity,
                        "balance_quantity": balance_quantity,
                        "due_on": due_on_dt.strftime("%Y-%m-%d") if due_on_dt else None,
                        "days_overdue": days_overdue,
                        "owner_name": owner_name,
                        "advance_at_risk": advance_at_risk,
                        "po_type": po_type_name,
                    }
                )

        overdue_table.sort(key=lambda x: x["days_overdue"], reverse=True)
        overdue_count_live = len(overdue_table)

        po_metrics = {
            "new_released_in_range": new_po_released_in_range_count,
            "closed_in_range": closed_po_in_range_count,
            "live_overdue_count": overdue_count_live,
            "oldest_due_date": (
                oldest_due_on.strftime("%Y-%m-%d") if oldest_due_on else "N/A"
            ),
            "total_advance_open": total_advance_all_open,
            "total_risk_all_focus": total_risk_all_focus,
            "total_risk_overdue_focus": total_risk_overdue_focus,
        }

        return APIResponse.respond(
            {
                "pr_metrics": pr_metrics,
                "gate_entry_metrics": ge_metrics,
                "overdue_pos": overdue_table,
                "po_metrics": po_metrics,
            },
            200,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)
