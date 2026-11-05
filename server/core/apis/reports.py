# File: server/core/apis/reports.py
#
# Cron-safe procurement dashboard report endpoint.
# Protected by X-API-KEY header (api_key_required).
# Sends a rich HTML email to vivek.pawar@hairdramacompany.com
# and priyanka@hairdramacompany.com with:
#   - PR Pipeline Summary (raised / closed / pending)
#   - Crossed 48H SLA breakdown (per stage: avg / min / max / responsible)
#   - PO Approve → PO Release stage spotlight
#   - Inward Processing Workflow (GE Pipeline Summary)
#   - GE Crossed 48H SLA with per-ticket detail & stage breakdown
#   - GE All Stage Summary

from flask import Blueprint, request, current_app
import threading
import logging
from flask_mail import Mail, Message
from jinja2 import Environment, FileSystemLoader
from sqlalchemy import or_

import datetime
import os
from collections import defaultdict

from core import db
from core.models.procurement.pr import PR
from core.models.procurement.rfq import RFQ
from core.models.procurement.mr import MR
from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation
from core.models.procurement.gate_entry_point import GateEntry
from core.models.procurement.QC_Batch import QCBatch
from core.libs.response import APIResponse
from core.libs.exceptions import HDCoError
from core.libs.user_helper import api_key_required
from core.libs.helpers import (
    send_procurement_kpi_report_email,
    send_procurement_detailed_report_email,
    save_procurement_report_screenshot,
)
from core.libs.sms import send_operations_report_whatsapp
from core.libs.openwa import send_image_to_group as openwa_send_image_to_group
from core.models.Project.Ticket import Ticket
from core.models.Project.Social_Ticket import SocialTicket
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink

reports_bp = Blueprint("reports_bp", __name__)

# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------


def format_inr(number):
    if number is None:
        return "0"
    s = str(int(round(number)))
    if len(s) <= 3:
        return s
    last_three = s[-3:]
    remaining = s[:-3]
    parts = []
    while remaining:
        parts.append(remaining[-2:])
        remaining = remaining[:-2]
    parts.reverse()
    return ",".join(parts) + "," + last_three


ACTIONABLE_PERSONS = {
    "PR Create to PR Review": "Bhavin",
    "PR Review to PR Approve": "Vivek",
    "PR Approve to RFQ Raise": "Abhishek Chavada",
    "RFQ Raise to PO Raise": "Abhishek Chavada",
    "PO Raise to PO Request Review": "Bhavin",
    "PO Req Review to PO Create": "Abhishek Chavada",
    "PO Create to PO Review": "Bhavin",
    "PO Review to PO Approve": "Vivek",
    "PO Approve to PO Release": "Abhishek Chavada",
    "Gate Entry to GRN/QC Done": "Shavez",
    "GRN/QC Done to Purchase Booking": "Inder",
}

PR_STAGE_CONFIGS = [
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


def _fmt(delta):
    """Format a timedelta to a human-readable string."""
    if delta is None:
        return "N/A"
    seconds = int(delta.total_seconds())
    if seconds < 0:
        return "0s"
    days = seconds // 86400
    hours = (seconds % 86400) // 3600
    minutes = (seconds % 3600) // 60
    parts = []
    if days:
        parts.append(f"{days}d")
    if hours:
        parts.append(f"{hours}h")
    if minutes:
        parts.append(f"{minutes}m")
    return " ".join(parts) if parts else "0m"


def _fmt_sec(seconds):
    return _fmt(datetime.timedelta(seconds=seconds)) if seconds is not None else "N/A"


def _stage_summary(stage_times: dict) -> list:
    """
    Build a sorted list of stage summaries from stage_times (dict of label -> [seconds]).
    Returns rows sorted by avg_time descending.
    """
    rows = []
    for label, times in stage_times.items():
        if not times:
            continue
        avg = sum(times) / len(times)
        rows.append(
            {
                "stage_name": label,
                "avg_time": _fmt_sec(avg),
                "min_time": _fmt_sec(min(times)),
                "max_time": _fmt_sec(max(times)),
                "count": len(times),
                "responsible": ACTIONABLE_PERSONS.get(label, "N/A"),
            }
        )
    rows.sort(key=lambda r: r["count"], reverse=True)
    return rows


def _get_worst_avg(stage_times: dict):
    """Return the stage with the highest average time."""
    best = None
    best_avg = -1
    for label, times in stage_times.items():
        if not times:
            continue
        avg = sum(times) / len(times)
        if avg > best_avg:
            best_avg = avg
            best = {
                "stage_name": label,
                "avg_time": _fmt_sec(avg),
                "min_time": _fmt_sec(min(times)),
                "max_time": _fmt_sec(max(times)),
                "count": len(times),
                "actionable_person": ACTIONABLE_PERSONS.get(label, "N/A"),
            }
    return best


# ---------------------------------------------------------------------------
# Data aggregation  — mirrors the logic in overview.py /decision-making
# ---------------------------------------------------------------------------


def _collect_report_data(
    start_dt: datetime.datetime, end_dt: datetime.datetime
) -> dict:
    """
    Re-runs the dashboard query logic and returns a structured dict
    containing all data needed for the email template.
    """
    # ── 1. PR to PO Pipeline ─────────────────────────────────────────────
    prs_raised = (
        db.session.query(PR)
        .filter(PR.created_at >= start_dt, PR.created_at <= end_dt)
        .all()
    )
    raised_ids = [p.id for p in prs_raised]
    raised_count = len(prs_raised)
    closed_cohort_count = 0
    total_still_open = sum(1 for p in prs_raised if p.is_new)

    pr_overall_seconds = []
    pr_within_seconds = []
    pr_crossed_seconds = []
    within_count = 0
    crossed_count = 0

    stage_times_overall = defaultdict(list)
    stage_times_within = defaultdict(list)
    stage_times_crossed = defaultdict(list)

    max_time_pr_crossed = None
    max_crossed_sec = -1

    if raised_ids:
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

            # Closure check
            if pr_bifs:
                total_skus = len(pr_bifs)
                released_skus = sum(
                    1 for b in pr_bifs if b.mrid in mrs and mrs[b.mrid].po_drive_id
                )
                if total_skus == released_skus and total_skus > 0:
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
            for label, ks, ke in PR_STAGE_CONFIGS:
                ts, te = lifecycle.get(ks), lifecycle.get(ke)
                if ts and te:
                    s_diff = (te - ts).total_seconds()
                    if s_diff >= 0:
                        pr_stage_diffs[label] = s_diff
                        stage_times_overall[label].append(s_diff)

            s = lifecycle["created_at"]
            e = lifecycle["po_released_at"]
            if s and e:
                diff = (e - s).total_seconds()
                if diff >= 0:
                    pr_overall_seconds.append(diff)

                    if diff <= (48 * 3600):
                        within_count += 1
                        pr_within_seconds.append(diff)
                        for label, sd in pr_stage_diffs.items():
                            stage_times_within[label].append(sd)
                    else:
                        crossed_count += 1
                        pr_crossed_seconds.append(diff)
                        for label, sd in pr_stage_diffs.items():
                            stage_times_crossed[label].append(sd)

                        # Track worst case for crossed SLA
                        if diff > max_crossed_sec:
                            max_crossed_sec = diff
                            max_s_name = "N/A"
                            max_s_sec = -1
                            for label, sd in pr_stage_diffs.items():
                                if sd > max_s_sec:
                                    max_s_sec = sd
                                    max_s_name = label
                            max_time_pr_crossed = {
                                "pr_id": pr.id,
                                "total_time": _fmt_sec(diff),
                                "worst_stage": max_s_name,
                                "worst_stage_time": (
                                    _fmt_sec(max_s_sec) if max_s_sec >= 0 else "N/A"
                                ),
                                "actionable_person": ACTIONABLE_PERSONS.get(
                                    max_s_name, "N/A"
                                ),
                            }

    # PO Approve → PO Release stage spotlight (from overall stage_times)
    par_times = stage_times_overall.get("PO Approve to PO Release", [])
    po_approve_release = None
    if par_times:
        po_approve_release = {
            "avg_time": _fmt_sec(sum(par_times) / len(par_times)),
            "min_time": _fmt_sec(min(par_times)),
            "max_time": _fmt_sec(max(par_times)),
            "count": len(par_times),
            "responsible": ACTIONABLE_PERSONS.get("PO Approve to PO Release", "N/A"),
        }

    pr_data = {
        "raised": raised_count,
        "closed": closed_cohort_count,
        "pending": total_still_open,
        "within_count": within_count,
        "within_avg": (
            _fmt_sec(sum(pr_within_seconds) / len(pr_within_seconds))
            if pr_within_seconds
            else "N/A"
        ),
        "within_min": _fmt_sec(min(pr_within_seconds)) if pr_within_seconds else "N/A",
        "within_max": _fmt_sec(max(pr_within_seconds)) if pr_within_seconds else "N/A",
        "crossed_count": crossed_count,
        "crossed_avg": (
            _fmt_sec(sum(pr_crossed_seconds) / len(pr_crossed_seconds))
            if pr_crossed_seconds
            else "N/A"
        ),
        "crossed_min": (
            _fmt_sec(min(pr_crossed_seconds)) if pr_crossed_seconds else "N/A"
        ),
        "crossed_max": (
            _fmt_sec(max(pr_crossed_seconds)) if pr_crossed_seconds else "N/A"
        ),
        "overall_avg": (
            _fmt_sec(sum(pr_overall_seconds) / len(pr_overall_seconds))
            if pr_overall_seconds
            else "N/A"
        ),
        "overall_min": (
            _fmt_sec(min(pr_overall_seconds)) if pr_overall_seconds else "N/A"
        ),
        "overall_max": (
            _fmt_sec(max(pr_overall_seconds)) if pr_overall_seconds else "N/A"
        ),
        # Stage breakdowns
        "crossed_stages": _stage_summary(stage_times_crossed),
        "crossed_worst_avg": _get_worst_avg(stage_times_crossed),
        "crossed_worst_case": max_time_pr_crossed,
        # PO Approve → PO Release
        "po_approve_release": po_approve_release,
    }

    # ── 2. Gate Entry Pipeline ──────────────────────────────────────────
    gate_entries = GateEntry.query.filter(
        GateEntry.in_time >= start_dt,
        GateEntry.in_time <= end_dt,
        or_(
            GateEntry.process_type == None,
            GateEntry.process_type.notin_(["document", "free_sample"]),
        ),
    ).all()

    ge_in = sum(1 for ge in gate_entries if ge.is_inward)
    ge_out = sum(1 for ge in gate_entries if not ge.is_inward)
    ge_closed = sum(
        1
        for ge in gate_entries
        if ge.is_inward and (ge.status.lower() == "closed" or ge.closed_at)
    )
    ge_pending = ge_in - ge_closed

    ge_po_numbers = list(set(ge.po_number for ge in gate_entries if ge.po_number))
    ge_mrs = (
        MR.query.filter(MR.po_number.in_(ge_po_numbers)).all() if ge_po_numbers else []
    )
    ge_po_due_map = {
        m.po_number: m.po_due_date for m in ge_mrs if m.po_number and m.po_due_date
    }

    ge_ids = [ge.id for ge in gate_entries]
    qc_batches = (
        QCBatch.query.filter(QCBatch.gate_entry_id.in_(ge_ids)).all() if ge_ids else []
    )
    ge_qc_map = defaultdict(list)
    for qcb in qc_batches:
        ge_qc_map[qcb.gate_entry_id].append(qcb)

    ge_pb_pending = 0
    for ge in gate_entries:
        if not ge.is_inward:
            continue
        is_closed = ge.status.lower() == "closed" or ge.closed_at is not None
        if is_closed:
            continue

        ge_qcs = ge_qc_map.get(ge.id, [])
        qc_done_at = max((q.end_time for q in ge_qcs if q.end_time), default=None)
        if not qc_done_at and ge.qc_completed:
            qc_done_at = ge.updated_at

        is_qc = ge.is_qc_required if ge.is_qc_required is not None else True

        grn_done = (
            ge.grn_done_at is not None
            or bool(ge.grn_number)
            or ge.is_grn_required is False
            or ge.status in ["grn_done", "pending_pb"]
        )
        qc_done = (not is_qc) or (qc_done_at is not None or ge.qc_completed is True)
        pb_done = ge.purchase_booking_done_at is not None or bool(
            ge.purchase_booking_number
        )

        if grn_done and qc_done and not pb_done:
            ge_pb_pending += 1

    ge_seconds = []
    ge_within_seconds = []
    ge_crossed_seconds = []
    ge_within_count = 0
    ge_crossed_count = 0
    inward_seconds = []
    inward_within_count = 0
    inward_crossed_count = 0
    vendor_invoice_seconds = []

    ge_times_overall = defaultdict(list)
    ge_times_within = defaultdict(list)
    ge_times_crossed = defaultdict(list)

    max_ge_crossed_sec = -1
    max_time_ge_crossed = None

    # Collect individual crossed SLA entries for the table
    ge_crossed_entries = []

    for ge in gate_entries:
        if not (ge.closed_at and ge.in_time):
            continue

        diff = (ge.closed_at - ge.in_time).total_seconds()
        if diff < 0:
            continue

        ge_qcs = ge_qc_map.get(ge.id, [])
        qc_done_at = None
        if ge_qcs:
            qc_done_at = max((q.end_time for q in ge_qcs if q.end_time), default=None)
        if not qc_done_at and ge.qc_completed:
            qc_done_at = ge.updated_at

        is_qc = ge.is_qc_required if ge.is_qc_required is not None else True
        grn_qc_done_at = None
        if is_qc:
            if ge.grn_done_at and qc_done_at:
                grn_qc_done_at = max(ge.grn_done_at, qc_done_at)
        else:
            grn_qc_done_at = ge.grn_done_at

        # Vendor invoice wait exclusion
        invoice_wait_seconds = 0
        if ge.is_challan_flow and grn_qc_done_at and ge.invoice_received_at:
            if ge.invoice_received_at > grn_qc_done_at:
                invoice_wait_seconds = (
                    ge.invoice_received_at - grn_qc_done_at
                ).total_seconds()
                vendor_invoice_seconds.append(invoice_wait_seconds)

        adjusted_diff = max(0, diff - invoice_wait_seconds)
        ge_seconds.append(adjusted_diff)

        # Inward SLA
        if grn_qc_done_at:
            inward_diff = max(0.0, (grn_qc_done_at - ge.in_time).total_seconds())
            inward_seconds.append(inward_diff)
            if inward_diff <= (48 * 3600):
                inward_within_count += 1
            else:
                inward_crossed_count += 1

        booking_start_at = grn_qc_done_at or ge.in_time
        if ge.is_challan_flow and ge.invoice_received_at:
            if grn_qc_done_at:
                booking_start_at = max(grn_qc_done_at, ge.invoice_received_at)
            else:
                booking_start_at = ge.invoice_received_at

        ge_stages = [
            ("Gate Entry to GRN/QC Done", ge.in_time, grn_qc_done_at),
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

        if adjusted_diff <= (48 * 3600):
            ge_within_count += 1
            ge_within_seconds.append(adjusted_diff)
            for l, sd in ge_stage_diffs.items():
                ge_times_within[l].append(sd)
        else:
            ge_crossed_count += 1
            ge_crossed_seconds.append(adjusted_diff)
            for l, sd in ge_stage_diffs.items():
                ge_times_crossed[l].append(sd)

            # Identify worst stage for this crossed entry
            worst_stage_name = "N/A"
            worst_stage_sec = -1
            for l, sd in ge_stage_diffs.items():
                if sd > worst_stage_sec:
                    worst_stage_sec = sd
                    worst_stage_name = l

            ge_crossed_entries.append(
                {
                    "gate_entry_no": ge.gate_entry_no,
                    "vendor_name": ge.vendor_name or ge.parcel_name or "—",
                    "total_time": _fmt_sec(adjusted_diff),
                    "worst_stage": worst_stage_name,
                    "worst_stage_time": (
                        _fmt_sec(worst_stage_sec) if worst_stage_sec >= 0 else "N/A"
                    ),
                    "actionable_person": ACTIONABLE_PERSONS.get(
                        worst_stage_name, "N/A"
                    ),
                }
            )

            if adjusted_diff > max_ge_crossed_sec:
                max_ge_crossed_sec = adjusted_diff
                max_time_ge_crossed = {
                    "gate_entry_no": ge.gate_entry_no,
                    "vendor_name": ge.vendor_name or ge.parcel_name,
                    "total_time": _fmt_sec(adjusted_diff),
                    "worst_stage": worst_stage_name,
                    "worst_stage_time": (
                        _fmt_sec(worst_stage_sec) if worst_stage_sec >= 0 else "N/A"
                    ),
                    "actionable_person": ACTIONABLE_PERSONS.get(
                        worst_stage_name, "N/A"
                    ),
                }

    # Sort crossed entries by total time descending
    ge_crossed_entries.sort(
        key=lambda x: x["total_time"],
        reverse=True,
    )

    ge_data = {
        "inward": ge_in,
        "outward": ge_out,
        "closed": ge_closed,
        "pending": ge_pending,
        "pb_pending": ge_pb_pending,
        "within_count": ge_within_count,
        "within_avg": (
            _fmt_sec(sum(ge_within_seconds) / len(ge_within_seconds))
            if ge_within_seconds
            else "N/A"
        ),
        "within_min": _fmt_sec(min(ge_within_seconds)) if ge_within_seconds else "N/A",
        "within_max": _fmt_sec(max(ge_within_seconds)) if ge_within_seconds else "N/A",
        "crossed_count": ge_crossed_count,
        "crossed_avg": (
            _fmt_sec(sum(ge_crossed_seconds) / len(ge_crossed_seconds))
            if ge_crossed_seconds
            else "N/A"
        ),
        "crossed_min": (
            _fmt_sec(min(ge_crossed_seconds)) if ge_crossed_seconds else "N/A"
        ),
        "crossed_max": (
            _fmt_sec(max(ge_crossed_seconds)) if ge_crossed_seconds else "N/A"
        ),
        "overall_avg": (
            _fmt_sec(sum(ge_seconds) / len(ge_seconds)) if ge_seconds else "N/A"
        ),
        "overall_min": _fmt_sec(min(ge_seconds)) if ge_seconds else "N/A",
        "overall_max": _fmt_sec(max(ge_seconds)) if ge_seconds else "N/A",
        "inward_avg": (
            _fmt_sec(sum(inward_seconds) / len(inward_seconds))
            if inward_seconds
            else "N/A"
        ),
        "inward_within_count": inward_within_count,
        "inward_crossed_count": inward_crossed_count,
        # Stage breakdowns
        "all_stages": _stage_summary(ge_times_overall),
        "crossed_stages": _stage_summary(ge_times_crossed),
        "crossed_worst_avg": _get_worst_avg(ge_times_crossed),
        "crossed_worst_case": max_time_ge_crossed,
        "crossed_entries": ge_crossed_entries,
    }

    return {"pr": pr_data, "ge": ge_data}


# ---------------------------------------------------------------------------
# Pending items — ALL currently open PRs & GEs (not date-range scoped)
# ---------------------------------------------------------------------------


def _collect_pending_items(start_dt: datetime.datetime) -> dict:
    """
    Returns every currently open PR and GE with their current blocking stage,
    time stuck, responsible person, and whether they crossed 48H.
    GEs are scoped from start_dt (the report window start) so the list
    matches what the report period covers rather than a fixed lookback window.
    Sorted: crossed-48H first, then by total time descending.
    """
    now = datetime.datetime.now()

    # ── Pending PRs ──────────────────────────────────────────────────────────
    pending_prs_qs = (
        db.session.query(PR)
        .filter(PR.is_new == True)
        .order_by(PR.created_at.asc())
        .all()
    )
    pending_pr_ids = [p.id for p in pending_prs_qs]
    pending_pr_details = []

    if pending_pr_ids:
        bifs = SkuPRBifurcation.query.filter(
            SkuPRBifurcation.prid.in_(pending_pr_ids)
        ).all()
        bifs_by_pr = defaultdict(list)
        for b in bifs:
            bifs_by_pr[b.prid].append(b)

        rfq_ids = list(set(b.rfqid for b in bifs if b.rfqid))
        mr_ids = list(set(b.mrid for b in bifs if b.mrid))

        rfqs_map = (
            {r.id: r for r in RFQ.query.filter(RFQ.id.in_(rfq_ids)).all()}
            if rfq_ids
            else {}
        )
        mrs_map = (
            {m.id: m for m in MR.query.filter(MR.id.in_(mr_ids)).all()}
            if mr_ids
            else {}
        )

        for pr in pending_prs_qs:
            pr_bifs = bifs_by_pr[pr.id]
            pr_rfqs = sorted(
                [rfqs_map[b.rfqid] for b in pr_bifs if b.rfqid in rfqs_map],
                key=lambda x: x.created_at,
            )
            pr_mrs_list = sorted(
                [mrs_map[b.mrid] for b in pr_bifs if b.mrid in mrs_map],
                key=lambda x: x.created_at,
            )
            first_rfq = pr_rfqs[0] if pr_rfqs else None
            first_mr = pr_mrs_list[0] if pr_mrs_list else None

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

            # Walk stages — first one with a start but no end is the blocker
            current_stage = PR_STAGE_CONFIGS[0][0]
            time_in_stage_sec = max(0, (now - pr.created_at).total_seconds())
            responsible = ACTIONABLE_PERSONS.get(current_stage, "N/A")

            for label, ks, ke in PR_STAGE_CONFIGS:
                start_val = lifecycle.get(ks)
                end_val = lifecycle.get(ke)
                if start_val and not end_val:
                    current_stage = label
                    time_in_stage_sec = max(0, (now - start_val).total_seconds())
                    responsible = ACTIONABLE_PERSONS.get(label, "N/A")
                    break

            total_time_sec = max(0, (now - pr.created_at).total_seconds())
            crossed_48h = total_time_sec > (48 * 3600)

            pending_pr_details.append(
                {
                    "pr_id": pr.id,
                    "current_stage": current_stage,
                    "time_in_stage": _fmt_sec(time_in_stage_sec),
                    "time_in_stage_sec": time_in_stage_sec,
                    "total_time": _fmt_sec(total_time_sec),
                    "total_time_sec": total_time_sec,
                    "responsible": responsible,
                    "crossed_48h": crossed_48h,
                    "created_date": (
                        pr.created_at.strftime("%d %b") if pr.created_at else "—"
                    ),
                }
            )

        pending_pr_details.sort(
            key=lambda x: (-int(x["crossed_48h"]), -x["total_time_sec"])
        )

    # ── Pending GEs ──────────────────────────────────────────────────────────
    # Filter by start_dt (the report window start) so the list reflects
    # what arrived from the beginning of the chosen period and is still open.
    pending_ges_qs = (
        GateEntry.query.filter(
            GateEntry.is_inward == True,
            GateEntry.status != "closed",
            GateEntry.status != "invoice_processing",
            GateEntry.closed_at == None,
            GateEntry.in_time >= start_dt,
            or_(
                GateEntry.process_type == None,
                GateEntry.process_type.notin_(["document", "free_sample"]),
            ),
        )
        .order_by(GateEntry.in_time.asc())
        .all()
    )

    pending_ge_ids = [ge.id for ge in pending_ges_qs]
    pending_qc_batches = (
        QCBatch.query.filter(QCBatch.gate_entry_id.in_(pending_ge_ids)).all()
        if pending_ge_ids
        else []
    )
    pending_qc_map = defaultdict(list)
    for qcb in pending_qc_batches:
        pending_qc_map[qcb.gate_entry_id].append(qcb)

    pending_ge_details = []
    for ge in pending_ges_qs:
        if not ge.in_time:
            continue

        ge_qcs = pending_qc_map.get(ge.id, [])
        qc_done_at = max((q.end_time for q in ge_qcs if q.end_time), default=None)
        if not qc_done_at and ge.qc_completed:
            qc_done_at = ge.updated_at

        is_qc = ge.is_qc_required if ge.is_qc_required is not None else True

        if not ge.grn_done_at:
            current_status = "Awaiting GRN / QC"
            responsible = ACTIONABLE_PERSONS.get("Gate Entry to GRN/QC Done", "N/A")
            stage_start = ge.in_time
        elif is_qc and not qc_done_at:
            current_status = "QC In Progress"
            responsible = ACTIONABLE_PERSONS.get("Gate Entry to GRN/QC Done", "N/A")
            stage_start = ge.grn_done_at or ge.in_time
        elif not ge.purchase_booking_done_at:
            current_status = "Awaiting Purchase Booking"
            responsible = ACTIONABLE_PERSONS.get(
                "GRN/QC Done to Purchase Booking", "N/A"
            )
            if is_qc and ge.grn_done_at and qc_done_at:
                stage_start = max(ge.grn_done_at, qc_done_at)
            else:
                stage_start = ge.grn_done_at or ge.in_time
        else:
            current_status = "Booking Done / Pending Close"
            responsible = "—"
            stage_start = ge.purchase_booking_done_at

        time_in_stage_sec = max(0, (now - stage_start).total_seconds())
        total_time_sec = max(0, (now - ge.in_time).total_seconds())
        crossed_48h = total_time_sec > (48 * 3600)

        pending_ge_details.append(
            {
                "gate_entry_no": ge.gate_entry_no or f"GE#{ge.id}",
                "vendor_name": (ge.vendor_name or ge.parcel_name or "—")[:35],
                "current_status": current_status,
                "time_in_stage": _fmt_sec(time_in_stage_sec),
                "time_in_stage_sec": time_in_stage_sec,
                "total_time": _fmt_sec(total_time_sec),
                "total_time_sec": total_time_sec,
                "responsible": responsible,
                "crossed_48h": crossed_48h,
                "in_since": ge.in_time.strftime("%d %b, %I:%M %p"),
                "location": ge.location or "—",
            }
        )

    pending_ge_details.sort(
        key=lambda x: (-int(x["crossed_48h"]), -x["total_time_sec"])
    )

    return {
        "pending_prs": pending_pr_details,
        "pending_ges": pending_ge_details,
    }


# ---------------------------------------------------------------------------
# Ticket KPIs (Bulk & Content Tickets)
# ---------------------------------------------------------------------------


def _collect_bulk_ticket_kpis(
    start_dt: datetime.datetime, end_dt: datetime.datetime
) -> dict:
    """
    Returns location-wise (Ahmedabad & Delhi) breakdown metrics for Bulk Tickets:
      - ticket_type == 'Bulk'
      - Open main: status == 'Raised', parent_id IS NULL
      - overdue_open: open tickets (status == 'Raised') where deadline < today
      - overdue_closed: tickets closed in the period (start_dt..end_dt) that missed their deadline
      - newly raised in period (last 7 days)
      - closed in period (last 7 days)
    """
    from sqlalchemy import and_

    today_date = datetime.date.today()

    locations = ["Ahmedabad", "Delhi"]
    result = {}

    for loc in locations:
        loc_filter = Ticket.location == loc

        new_raised = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            loc_filter,
            Ticket.created_at >= start_dt,
            Ticket.created_at <= end_dt,
        ).count()

        # Closed from this week's cohort (created in period and closed)
        closed_tickets_period = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            loc_filter,
            Ticket.created_at >= start_dt,
            Ticket.created_at <= end_dt,
            Ticket.status != "Raised",
        ).all()
        closed_period = len(closed_tickets_period)

        # Overdue (Closed): tickets created in period and closed that missed their deadline
        overdue_closed = sum(
            1
            for t in closed_tickets_period
            if (t.revised_deadline or t.deadline_date)
            and (t.revised_deadline or t.deadline_date) < today_date
        )

        # Currently open: only main tickets (parent_id IS NULL) with status Raised
        open_mains = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            Ticket.status == "Raised",
            Ticket.parent_id.is_(None),
            loc_filter,
        ).all()
        main_total = len(open_mains)

        # Overdue (Open): open main tickets where deadline < today
        overdue_open = sum(
            1
            for t in open_mains
            if (t.revised_deadline or t.deadline_date)
            and (t.revised_deadline or t.deadline_date) < today_date
        )

        # Keep sub counts for backward compat
        open_subs = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            Ticket.status == "Raised",
            Ticket.parent_id.isnot(None),
            loc_filter,
        ).all()
        sub_total = len(open_subs)

        # Highest overdue (Open): max days past deadline among open main tickets
        overdue_open_days = [
            (today_date - (t.revised_deadline or t.deadline_date)).days
            for t in open_mains
            if (t.revised_deadline or t.deadline_date)
            and (t.revised_deadline or t.deadline_date) < today_date
        ]
        highest_overdue_open_days = max(overdue_open_days) if overdue_open_days else 0

        # Highest overdue (Closed): max days past deadline among cohort-closed tickets
        overdue_closed_days = [
            (today_date - (t.revised_deadline or t.deadline_date)).days
            for t in closed_tickets_period
            if (t.revised_deadline or t.deadline_date)
            and (t.revised_deadline or t.deadline_date) < today_date
        ]
        highest_overdue_closed_days = (
            max(overdue_closed_days) if overdue_closed_days else 0
        )

        result[loc.lower()] = {
            "new_raised": new_raised,
            "closed": closed_period,
            "main_total": main_total,
            "overdue_open": overdue_open,
            "overdue_closed": overdue_closed,
            "highest_overdue_open_days": highest_overdue_open_days,
            "highest_overdue_closed_days": highest_overdue_closed_days,
            # kept for template compat
            "main_overdue": overdue_open,
            "sub_total": sub_total,
            "sub_overdue": 0,
        }

    return result


def _collect_content_ticket_kpis(
    start_dt: datetime.datetime, end_dt: datetime.datetime
) -> dict:
    """
    Returns breakdown metrics for Content Tickets (SocialTicket model).
      - overdue_open:   currently open tickets past their deadline
      - overdue_closed: tickets created in period and closed that were already past their deadline
    """
    from sqlalchemy import and_

    today_date = datetime.date.today()
    closed_statuses = ["Completed", "Closed", "Cancelled"]

    new_raised = SocialTicket.query.filter(
        SocialTicket.created_at >= start_dt,
        SocialTicket.created_at <= end_dt,
    ).count()

    # Closed from this week's cohort (created in period and completed/closed)
    closed_tickets_period = SocialTicket.query.filter(
        SocialTicket.created_at >= start_dt,
        SocialTicket.created_at <= end_dt,
        SocialTicket.status.in_(["Completed", "Closed"]),
    ).all()
    closed_period = len(closed_tickets_period)

    # Overdue (Closed): tickets created in period and closed that were past their deadline
    overdue_closed = sum(
        1
        for t in closed_tickets_period
        if t.deadline_date and t.deadline_date < today_date
    )

    # Open tickets (all-time)
    open_mains = SocialTicket.query.filter(
        SocialTicket.parent_id.is_(None),
        SocialTicket.status.notin_(closed_statuses),
    ).all()
    main_total = len(open_mains)

    # Overdue (Open): open tickets currently past their deadline
    overdue_open = sum(
        1 for t in open_mains if t.deadline_date and t.deadline_date < today_date
    )

    # Open sub-tickets: only consider sub-tickets whose main parent ticket is currently open
    open_main_ids = [t.id for t in open_mains]
    if open_main_ids:
        open_subs = SocialTicket.query.filter(
            SocialTicket.parent_id.in_(open_main_ids),
            SocialTicket.status.notin_(closed_statuses),
        ).all()
    else:
        open_subs = []
    sub_total = len(open_subs)

    # Highest overdue (Open): max days past deadline among open main content tickets
    overdue_open_days = [
        (today_date - t.deadline_date).days
        for t in open_mains
        if t.deadline_date and t.deadline_date < today_date
    ]
    highest_overdue_open_days = max(overdue_open_days) if overdue_open_days else 0

    # Highest overdue (Closed): max days past deadline among cohort-closed tickets
    overdue_closed_days = [
        (today_date - t.deadline_date).days
        for t in closed_tickets_period
        if t.deadline_date and t.deadline_date < today_date
    ]
    highest_overdue_closed_days = max(overdue_closed_days) if overdue_closed_days else 0

    return {
        "new_raised": new_raised,
        "closed": closed_period,
        "main_total": main_total,
        "sub_total": sub_total,
        "overdue_open": overdue_open,
        "overdue_closed": overdue_closed,
        "highest_overdue_open_days": highest_overdue_open_days,
        "highest_overdue_closed_days": highest_overdue_closed_days,
        # kept for template compat
        "main_overdue": overdue_open,
        "sub_overdue": 0,
    }


# ---------------------------------------------------------------------------
# QC KPIs
# ---------------------------------------------------------------------------


def _collect_qc_kpis(start_dt: datetime.datetime, end_dt: datetime.datetime) -> dict:
    """
    Returns QC metrics for the period scoped to gate entries created in [start_dt, end_dt].

    - parcel_received : gate entries where is_inward=True AND has at least one QC batch
    - qc_failed       : distinct GEs where (total_failed_qty / total_received_qty) >= 5%
    - qc_failed_qty   : SUM of failed_qty across all QC-processed GEs in period
    - qc_received_qty : SUM of received_qty across all QC-processed GEs in period

    Threshold: a parcel is only flagged as QC Failed if its defect rate >= 5%.
    Minor defects (< 5% failure rate) are NOT counted as failures.
    """
    from core.models.procurement.QC_Batch import QCBatch, QCBatchItem
    from core.models.procurement.gate_entry_point import GateEntry

    # Get all gate entries (inward) in period
    ges_in_period = GateEntry.query.filter(
        GateEntry.is_inward == True,
        GateEntry.created_at >= start_dt,
        GateEntry.created_at <= end_dt,
    ).all()
    ge_ids_in_period = [g.id for g in ges_in_period]
    parcel_total = len(ge_ids_in_period)

    if not ge_ids_in_period:
        return {
            "parcel_received": 0,
            "qc_failed": 0,
            "qc_failed_qty": 0,
            "qc_received_qty": 0,
        }

    # QC batches for those GEs
    batches = QCBatch.query.filter(QCBatch.gate_entry_id.in_(ge_ids_in_period)).all()
    batch_ids = [b.id for b in batches]
    ge_ids_with_qc = set(b.gate_entry_id for b in batches)

    if not batch_ids:
        return {
            "parcel_received": parcel_total,
            "qc_failed": 0,
            "qc_failed_qty": 0,
            "qc_received_qty": 0,
        }

    # QC batch items
    items = QCBatchItem.query.filter(QCBatchItem.batch_id.in_(batch_ids)).all()

    # Aggregate received_qty and failed_qty per GE
    batch_to_ge = {b.id: b.gate_entry_id for b in batches}
    ge_recv = {}  # ge_id -> total received_qty
    ge_fail = {}  # ge_id -> total failed_qty

    for item in items:
        ge_id = batch_to_ge.get(item.batch_id)
        if ge_id is None:
            continue
        ge_recv[ge_id] = ge_recv.get(ge_id, 0) + (item.received_qty or 0)
        ge_fail[ge_id] = ge_fail.get(ge_id, 0) + (item.failed_qty or 0)

    # Apply 5% defect-rate threshold per GE
    # A GE is "QC Failed" only if failed_qty / received_qty >= 5%
    QC_FAIL_THRESHOLD = 0.05
    ge_failed_set = set()
    total_recv_qty = 0
    total_fail_qty = 0

    for ge_id in ge_ids_with_qc:
        recv = ge_recv.get(ge_id, 0)
        failed = ge_fail.get(ge_id, 0)
        # Grand totals always cover all QC-processed GEs (for the sub-label)
        total_recv_qty += recv
        total_fail_qty += failed
        # Flag as failed only if defect rate >= 5%
        if recv > 0 and (failed / recv) >= QC_FAIL_THRESHOLD:
            ge_failed_set.add(ge_id)

    return {
        "parcel_received": len(ge_ids_with_qc),  # GEs that went through QC
        "qc_failed": len(ge_failed_set),  # GEs with defect rate >= 5%
        "qc_failed_qty": total_fail_qty,
        "qc_received_qty": total_recv_qty,
    }


# ---------------------------------------------------------------------------
# Production Insights — BOM vs Actuals
# ---------------------------------------------------------------------------


def _collect_production_insights(
    start_dt: datetime.datetime, end_dt: datetime.datetime
) -> dict:
    """
    Returns Production Insights KPIs sourced from mfg_plan_ticket_links:

    - sku_variance_count : COUNT(DISTINCT sku_id) WHERE has_variance=True AND
                           created_at IN [start_dt, end_dt]
    - highest_variance_pct : MAX( abs(issued_qty - qty) / qty * 100 ) among
                             variance links in the period (proxy for worst BOM deviation)
    - highest_variance_is_over : True if the worst deviation is an over-consumption
    - unresolved_total : COUNT(*) of links with has_variance=True and
                         is_variance_resolved=False (all-time — backlog)
    """
    # Period-scoped links
    period_links = ManufacturingTicketLink.query.filter(
        ManufacturingTicketLink.has_variance == True,
        ManufacturingTicketLink.created_at >= start_dt,
        ManufacturingTicketLink.created_at <= end_dt,
    ).all()

    sku_ids_with_variance = set(lnk.sku_id for lnk in period_links if lnk.sku_id)
    sku_variance_count = len(sku_ids_with_variance)

    # Compute highest variance % as proxy using issued_qty vs qty (BOM required)
    highest_variance_pct = 0.0
    highest_variance_is_over = True  # True = over-consumption, False = under
    for lnk in period_links:
        if lnk.qty and lnk.qty > 0:
            deviation = (lnk.issued_qty or 0) - lnk.qty
            pct = abs(deviation / lnk.qty) * 100
            if pct > highest_variance_pct:
                highest_variance_pct = pct
                highest_variance_is_over = deviation >= 0

    # All-time unresolved variance (pending BOM correction)
    unresolved_total = ManufacturingTicketLink.query.filter(
        ManufacturingTicketLink.has_variance == True,
        ManufacturingTicketLink.is_variance_resolved == False,
    ).count()

    return {
        "sku_variance_count": sku_variance_count,
        "highest_variance_pct": round(highest_variance_pct, 1),
        "highest_variance_is_over": highest_variance_is_over,
        "unresolved_total": unresolved_total,
    }


# PO Analytics & Risk Control — mirrors overview.py Section 3
# ---------------------------------------------------------------------------


def _collect_po_analytics(
    start_dt: datetime.datetime, end_dt: datetime.datetime
) -> dict:
    """
    Returns PO analytics metrics scoped to Finished Goods, Raw Material,
    Packaging Material, and Job Work POs only (excludes Services & other expenses).

    Data Sources & Calculation Audit Trail
    ─────────────────────────────────────────────────────────────
    1. released_po
       Table   : mr
       Column  : vendor_informed_date
       Filter  : vendor_informed_date >= start_dt AND <= end_dt
                 AND type IN [1,2,3,4]  (FG/RM/PM/JW)
                 AND po_number IS NOT NULL
       Calc    : COUNT(DISTINCT po_number)

    2. closed_po
       Table   : mr  (same scope as released_po)
       Column  : grn
       Filter  : grn = True  (GRN done means PO fully closed)
       Calc    : COUNT(DISTINCT po_number) where grn is True from released set

    3. overdue_po
       Table   : OpenPurchaseOrder
       Columns : due_on, is_open
       Filter  : is_open = True AND due_on < today AND order_number in allowed_po_nums
       Calc    : COUNT(DISTINCT order_number)

    4. total_amount
       Table   : mr
       Column  : total_amount
       Filter  : same released_po filter
       Calc    : SUM(total_amount) across all released MRs in date range

    5. total_sku_value
       Table   : OpenPurchaseOrder  (for unit rate)
       Columns : rate, ordered_quantity, order_number
       Filter  : order_number IN released PO numbers
       Calc    : SUM(rate * ordered_quantity) per line item

    6. price_increased_skus
       Table   : OpenPurchaseOrder
       Columns : item_name, rate, date
       Filter  : item_name in skus from released POs; compare latest rate in
                 range vs latest rate before range (date < start_dt)
    """
    import datetime as _dt
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.mr import MR
    from core.models.procurement.rfq import RFQ
    from core.models.procurement.sku_pr_bifurcation import SkuPRBifurcation

    today_date = _dt.date.today()
    allowed_type_ids = [1, 2, 3, 4]

    # All-time allowed PO nums (date-independent; reused for pending/overdue)
    allowed_po_nums_all = set(
        p.order_number
        for p in OpenPurchaseOrder.query.join(
            MR, MR.po_number == OpenPurchaseOrder.order_number
        )
        .filter(
            MR.type.in_(allowed_type_ids),
            MR.po_number.isnot(None),
        )
        .all()
    )

    # Pending PO — all-time, no date filter, is_open = True
    pending_po_count = (
        len(
            set(
                p.order_number
                for p in OpenPurchaseOrder.query.filter(
                    OpenPurchaseOrder.order_number.in_(allowed_po_nums_all),
                    OpenPurchaseOrder.is_open == True,
                ).all()
            )
        )
        if allowed_po_nums_all
        else 0
    )

    # Overdue PO — all-time, no date filter, is_open = True AND due_on < today
    overdue_po_count = (
        len(
            set(
                p.order_number
                for p in OpenPurchaseOrder.query.filter(
                    OpenPurchaseOrder.order_number.in_(allowed_po_nums_all),
                    OpenPurchaseOrder.is_open == True,
                    OpenPurchaseOrder.due_on < today_date,
                ).all()
            )
        )
        if allowed_po_nums_all
        else 0
    )

    def _compute_for_range(s_dt, e_dt):
        from collections import defaultdict
        from core.models.procurement.sku_bifurcation import SkuBifurcation

        # 1. Released POs: mr.vendor_informed_date in [s_dt, e_dt]
        released_mrs = MR.query.filter(
            MR.vendor_informed_date.isnot(None),
            MR.vendor_informed_date >= s_dt,
            MR.vendor_informed_date <= e_dt,
            MR.type.in_(allowed_type_ids),
            MR.po_number.isnot(None),
        ).all()

        released_po_nums = set(m.po_number for m in released_mrs)
        released_mr_ids = [m.id for m in released_mrs]
        released_mr_map = {m.id: m for m in released_mrs}
        released_po_count = len(released_po_nums)

        # 2. Closed POs: ALL OPO lines for a released po_number must have is_open=False
        closed_po_count = 0
        for po_num in released_po_nums:
            lines = OpenPurchaseOrder.query.filter(
                OpenPurchaseOrder.order_number == po_num
            ).all()
            if lines and all(not p.is_open for p in lines):
                closed_po_count += 1

        # Total Amount: SUM(mr.total_amount)
        total_amount = sum(m.total_amount or 0.0 for m in released_mrs)

        # All SKUs: distinct skuid from sku_pr_bifurcation for released MR ids
        pr_bifs = (
            SkuPRBifurcation.query.filter(
                SkuPRBifurcation.mrid.in_(released_mr_ids)
            ).all()
            if released_mr_ids
            else []
        )
        total_skus = len(set(b.skuid for b in pr_bifs if b.skuid))

        # Single Vendor SKUs: rfqid from sku_pr_bifurcation -> rfq.vendor_code has no comma
        rfq_ids = set(b.rfqid for b in pr_bifs if b.rfqid)
        rfqs = RFQ.query.filter(RFQ.id.in_(rfq_ids)).all() if rfq_ids else []
        single_vendor_rfq_ids = set(
            r.id
            for r in rfqs
            if r.vendor_code
            and len([v.strip() for v in r.vendor_code.split(",") if v.strip()]) == 1
        )
        single_vendor_skus_count = len(
            set(
                b.skuid for b in pr_bifs if b.rfqid in single_vendor_rfq_ids and b.skuid
            )
        )
        single_vendor_skus_ratio = (
            f"{single_vendor_skus_count}/{total_skus}" if total_skus else "0/0"
        )

        # High Value POs: released MRs where total_amount >= 100,000 (1 lakh)
        high_value_mrs = [m for m in released_mrs if (m.total_amount or 0) >= 100000]
        high_value_pos_count = len(high_value_mrs)
        high_value_pos_amount = sum((m.total_amount or 0.0) for m in high_value_mrs)

        # Cost Increased SKUs — two sections: vs_previous and vs_lowest
        # Rate source: sku_bifurcation.rate (agreed unit rate per MR, no tax)
        # Cost increase amount = sum((current_unit_rate - prev_unit_rate) * qty) for cost-increased SKUs
        sku_bifs = (
            SkuBifurcation.query.filter(SkuBifurcation.mrid.in_(released_mr_ids)).all()
            if released_mr_ids
            else []
        )

        released_skuids = set(b.skuid for b in sku_bifs if b.skuid)
        all_time_bifs = (
            SkuBifurcation.query.filter(SkuBifurcation.skuid.in_(released_skuids)).all()
            if released_skuids
            else []
        )

        # Build per-skuid history: {skuid: [SkuBifurcation, ...]} sorted by mrid asc
        skuid_history = defaultdict(list)
        for b in all_time_bifs:
            if b.rate is not None and b.mrid is not None:
                skuid_history[b.skuid].append(b)
        for sk in skuid_history:
            skuid_history[sk].sort(key=lambda x: x.mrid)

        vs_prev_skuids = set()
        vs_prev_amount = 0.0
        vs_low_skuids = set()
        vs_low_amount = 0.0

        for b in sku_bifs:
            if not b.skuid or b.rate is None or b.mrid is None or not b.qty:
                continue

            history = skuid_history.get(b.skuid, [])
            if not history:
                continue

            # vs previous: compare to bif with highest mrid < current mrid for same skuid
            prior = [h for h in history if h.mrid < b.mrid]
            if prior:
                prev_bif = prior[-1]
                if b.rate > prev_bif.rate:
                    vs_prev_skuids.add(b.skuid)
                    vs_prev_amount += (b.rate - prev_bif.rate) * b.qty

            # vs lowest: compare to absolute minimum rate ever for this skuid
            lowest_rate = min(h.rate for h in history if h.rate is not None)
            if b.rate > lowest_rate:
                vs_low_skuids.add(b.skuid)
                vs_low_amount += (b.rate - lowest_rate) * b.qty

        return {
            "released_po": released_po_count,
            "closed_po": closed_po_count,
            "total_amount": total_amount,
            "total_amount_formatted": format_inr(total_amount),
            "total_skus": total_skus,
            "single_vendor_skus": single_vendor_skus_count,
            "single_vendor_skus_ratio": single_vendor_skus_ratio,
            "high_value_pos_count": high_value_pos_count,
            "high_value_pos_amount": high_value_pos_amount,
            "high_value_pos_amount_formatted": format_inr(high_value_pos_amount),
            "cost_increased_skus": {
                "vs_previous": {
                    "count": len(vs_prev_skuids),
                    "total_amount": vs_prev_amount,
                    "total_amount_formatted": format_inr(vs_prev_amount),
                },
                "vs_lowest": {
                    "count": len(vs_low_skuids),
                    "total_amount": vs_low_amount,
                    "total_amount_formatted": format_inr(vs_low_amount),
                },
            },
        }

    main = _compute_for_range(start_dt, end_dt)
    lw_end = _dt.datetime.combine(today_date - _dt.timedelta(days=1), _dt.time.max)
    lw_start = _dt.datetime.combine(today_date - _dt.timedelta(days=7), _dt.time.min)
    last_week = _compute_for_range(lw_start, lw_end)

    return {
        "pending_po": pending_po_count,
        "overdue_po": overdue_po_count,
        **main,
        "last_week": last_week,
    }


def _collect_overdue_po_summary() -> dict:
    import re
    import datetime as _dt
    from collections import defaultdict
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.mr import MR

    today_date = _dt.date.today()
    allowed_type_ids = [1, 2, 3, 4]

    allowed_po_nums = set(
        p.order_number
        for p in OpenPurchaseOrder.query.join(
            MR, MR.po_number == OpenPurchaseOrder.order_number
        )
        .filter(
            MR.type.in_(allowed_type_ids),
            MR.po_number.isnot(None),
        )
        .all()
    )

    overdue_lines = (
        OpenPurchaseOrder.query.filter(
            OpenPurchaseOrder.order_number.in_(allowed_po_nums),
            OpenPurchaseOrder.is_open == True,
            OpenPurchaseOrder.due_on < today_date,
        ).all()
        if allowed_po_nums
        else []
    )

    grouped = defaultdict(list)
    for line in overdue_lines:
        grouped[line.order_number].append(line)

    po_items = []
    max_days_overall = 0
    max_overdue_str_overall = "0 days"

    for order_number, lines in grouped.items():
        first = lines[0]
        due_dates = [l.due_on for l in lines if l.due_on]
        earliest_due = min(due_dates) if due_dates else None
        total_val = sum(l.value or 0.0 for l in lines)

        po_max_days = 0
        po_overdue_str = ""
        for l in lines:
            if l.overdue:
                match = re.search(r"\d+", l.overdue)
                if match:
                    d = int(match.group())
                    if d > po_max_days:
                        po_max_days = d
                        po_overdue_str = f"{d} days"

        if po_max_days > max_days_overall:
            max_days_overall = po_max_days
            max_overdue_str_overall = po_overdue_str or f"{max_days_overall} days"

        po_items.append(
            {
                "order_number": order_number,
                "party_name": first.party_name or "N/A",
                "due_on": earliest_due.strftime("%Y-%m-%d") if earliest_due else "N/A",
                "overdue": po_overdue_str
                or (
                    f"{(today_date - earliest_due).days} days"
                    if earliest_due
                    else "N/A"
                ),
                "overdue_days": po_max_days
                or ((today_date - earliest_due).days if earliest_due else 0),
                "total_value": total_val,
                "total_value_formatted": format_inr(total_val),
            }
        )

    po_items.sort(key=lambda x: x["overdue_days"], reverse=True)

    # Advance Paid POs: fetch from payments table where type='Advance' and PO is overdue/open
    from core.models.procurement.payment import Payment

    today_date_for_adv = _dt.date.today()
    # Get advance payments for POs that are currently overdue (is_open=True, due_on < today)
    overdue_po_numbers = set(item["order_number"] for item in po_items)

    adv_payments = (
        Payment.query.filter(
            Payment.payment_type == "Advance",
            Payment.po_number.isnot(None),
            Payment.po_number.in_(overdue_po_numbers),
        ).all()
        if overdue_po_numbers
        else []
    )

    # Group by PO number
    adv_grouped = defaultdict(list)
    for pay in adv_payments:
        adv_grouped[pay.po_number].append(pay)

    adv_po_count = len(adv_grouped)
    adv_total_amount = sum(float(pay.amount) for pay in adv_payments)

    # Highest overdue for advance-paid POs: max days from po_items that are in adv_grouped
    adv_max_days = 0
    adv_highest_overdue_str = "0 days"
    for item in po_items:
        if item["order_number"] in adv_grouped:
            d = item["overdue_days"]
            if d > adv_max_days:
                adv_max_days = d
                adv_highest_overdue_str = item["overdue"]

    return {
        "count": len(po_items),
        "highest_overdue": max_overdue_str_overall,
        "items": po_items,
        "advance_paid": {
            "count": adv_po_count,
            "total_amount": adv_total_amount,
            "total_amount_formatted": format_inr(adv_total_amount),
            "highest_overdue": adv_highest_overdue_str,
        },
    }


def _collect_pendency_kpis() -> dict:
    """
    Collects order pendency KPI metrics across aging buckets, available stock, gap, and tickets.
    Matches logic in /api/pendency/summary (pendency.py).
    """
    from sqlalchemy import text
    from core.models.Project.pendency import OrderSku
    from core.models.product.product import (
        Product,
        ProcurementType,
        ProductProcurementType,
    )
    from core.models.Project.Ticket import Ticket
    from core.models.Project.Ticket_sku import TicketSku

    order_sku_table = OrderSku.__tablename__
    product_table = Product.__tablename__
    procurement_type_table = ProcurementType.__tablename__
    product_procurement_type_table = ProductProcurementType.__tablename__
    ticket_table = Ticket.__tablename__
    ticket_sku_table = TicketSku.__tablename__

    sql_query = text(
        f"""
WITH product_types_cte AS (
    SELECT
        prod.sku,
        prod.id AS product_id,
        STRING_AGG(pt.name, ', ' ORDER BY pt.name) AS aggregated_procurement_types
    FROM
        {product_table} AS prod
    LEFT JOIN
        {product_procurement_type_table} AS ppt ON prod.id = ppt.product_id
    LEFT JOIN
        {procurement_type_table} AS pt ON ppt.procurement_type_id = pt.id
    GROUP BY
        prod.sku, prod.id
),
ticket_summary_cte AS (
    SELECT
        ts.sku_id,
        SUM(CASE WHEN t.ticket_type = 'Pendency' THEN ts.qty ELSE 0 END) AS total_pendency_ticket_qty,
        SUM(CASE WHEN t.ticket_type = 'Pendency' THEN ts.completion_qty ELSE 0 END) AS total_pendency_completed_qty,
        SUM(CASE WHEN t.ticket_type = 'Inventory' THEN ts.qty ELSE 0 END) AS total_inventory_ticket_qty,
        SUM(CASE WHEN t.ticket_type = 'Inventory' THEN ts.completion_qty ELSE 0 END) AS total_inventory_completed_qty
    FROM
        {ticket_sku_table} AS ts
    JOIN
        {ticket_table} AS t ON ts.ticket_id = t.project_id
    WHERE
        t.ticket_type IN ('Pendency', 'Inventory')
        AND t.status NOT IN ('Completed', 'Cancelled')
        AND t.parent_id IS NULL
    GROUP BY
        ts.sku_id
),
order_with_age AS (
    SELECT
        p.*,
        (EXTRACT(DAY FROM NOW() - p.order_date))::int AS age_days
    FROM
        {order_sku_table} p
    WHERE
        p.app_status != 'Closed'
)
SELECT
    p.sku,
    pt_cte.aggregated_procurement_types AS procurement_types,
    COALESCE(prod.available_stock, NULL) AS available_qty,
    prod.name,
    prod.image_url,

    SUM(CASE WHEN p.priority_flag = TRUE THEN p.open_qty ELSE 0 END) AS priority_qty,

    SUM(CASE WHEN p.age_days > 45 THEN p.open_qty ELSE 0 END) AS days_gt_45,

    SUM(CASE WHEN p.age_days BETWEEN 21 AND 45 THEN p.open_qty ELSE 0 END) AS days_21_45,

    SUM(CASE WHEN p.age_days BETWEEN 11 AND 20 THEN p.open_qty ELSE 0 END) AS days_11_20,

    SUM(CASE WHEN p.age_days BETWEEN 5 AND 10 THEN p.open_qty ELSE 0 END) AS days_5_10,

    SUM(CASE WHEN p.age_days < 5 THEN p.open_qty ELSE 0 END) AS days_lt_5,

    SUM(p.open_qty) AS grand_total,

    COALESCE(tsc.total_pendency_ticket_qty, 0) AS total_pendency_ticket_qty,
    COALESCE(tsc.total_pendency_completed_qty, 0) AS total_pendency_completed_qty,
    COALESCE(tsc.total_inventory_ticket_qty, 0) AS total_inventory_ticket_qty,
    COALESCE(tsc.total_inventory_completed_qty, 0) AS total_inventory_completed_qty

FROM
    order_with_age p
LEFT JOIN
    {product_table} prod ON p.sku = prod.sku
LEFT JOIN
    product_types_cte pt_cte ON prod.sku = pt_cte.sku
LEFT JOIN
    ticket_summary_cte tsc ON pt_cte.product_id = tsc.sku_id

GROUP BY
    p.sku,
    pt_cte.aggregated_procurement_types,
    prod.available_stock,
    prod.name,
    prod.image_url,
    tsc.total_pendency_ticket_qty,
    tsc.total_pendency_completed_qty,
    tsc.total_inventory_ticket_qty,
    tsc.total_inventory_completed_qty
"""
    )

    result = db.session.execute(sql_query).fetchall()

    priority_qty = 0
    days_gt_45 = 0
    days_21_45 = 0
    days_11_20 = 0
    days_5_10 = 0
    days_lt_5 = 0
    grand_total = 0
    available_qty = 0
    gap_qty = 0
    total_pendency_ticket_qty = 0
    total_pendency_completed_qty = 0
    total_inventory_ticket_qty = 0
    total_inventory_completed_qty = 0

    for row in result:
        d = row._asdict()
        row_priority = int(d.get("priority_qty") or 0)
        row_gt_45 = int(d.get("days_gt_45") or 0)
        row_21_45 = int(d.get("days_21_45") or 0)
        row_11_20 = int(d.get("days_11_20") or 0)
        row_5_10 = int(d.get("days_5_10") or 0)
        row_lt_5 = int(d.get("days_lt_5") or 0)
        row_grand = int(d.get("grand_total") or 0)
        row_avail = int(d.get("available_qty") or 0)
        row_pen_t_qty = int(d.get("total_pendency_ticket_qty") or 0)
        row_pen_c_qty = int(d.get("total_pendency_completed_qty") or 0)
        row_inv_t_qty = int(d.get("total_inventory_ticket_qty") or 0)
        row_inv_c_qty = int(d.get("total_inventory_completed_qty") or 0)

        priority_qty += row_priority
        days_gt_45 += row_gt_45
        days_21_45 += row_21_45
        days_11_20 += row_11_20
        days_5_10 += row_5_10
        days_lt_5 += row_lt_5
        grand_total += row_grand
        available_qty += row_avail
        total_pendency_ticket_qty += row_pen_t_qty
        total_pendency_completed_qty += row_pen_c_qty
        total_inventory_ticket_qty += row_inv_t_qty
        total_inventory_completed_qty += row_inv_c_qty

        row_gap = row_grand - row_avail - row_pen_t_qty + row_pen_c_qty
        if row_gap > 0:
            gap_qty += int(row_gap)

    return {
        "priority_qty": priority_qty,
        "days_gt_45": days_gt_45,
        "days_21_45": days_21_45,
        "days_11_20": days_11_20,
        "days_5_10": days_5_10,
        "days_lt_5": days_lt_5,
        "grand_total": grand_total,
        "available_qty": available_qty,
        "gap_qty": gap_qty,
        "total_pendency_ticket_qty": total_pendency_ticket_qty,
        "total_pendency_completed_qty": total_pendency_completed_qty,
        "total_inventory_ticket_qty": total_inventory_ticket_qty,
        "total_inventory_completed_qty": total_inventory_completed_qty,
    }


APP_BASE_URL = os.getenv("APP_BASE_URL", "https://internal.hairdramacompany.com")


@reports_bp.route("/operations-report", methods=["POST"], strict_slashes=False)
@api_key_required
def send_procurement_dashboard_report():
    """
    POST /api/reports/operations-report
    """
    try:
        end_date_str = request.args.get("end_date")
        start_date_str = request.args.get("start_date")

        today_date = datetime.date.today()

        if start_date_str and end_date_str:
            start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d").date()
            end_date = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
        elif start_date_str:
            start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d").date()
            end_date = today_date
        elif end_date_str:
            given_end = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
            end_date = given_end - datetime.timedelta(days=1)
            start_date = end_date - datetime.timedelta(days=6)
        # Default: no params → end = today - 2 days, range = 7 days
        else:
            end_date = today_date - datetime.timedelta(days=2)
            start_date = end_date - datetime.timedelta(days=6)

        # Safety guard: ensure start never exceeds end
        if start_date > end_date:
            start_date, end_date = end_date, start_date

        start_dt = datetime.datetime.combine(start_date, datetime.time.min)
        end_dt = datetime.datetime.combine(end_date, datetime.time.max)

        period_label = (
            f"{start_dt.strftime('%d %b %Y')} – {end_dt.strftime('%d %b %Y')}"
        )
        generated_at = datetime.datetime.now().strftime("%d %b %Y, %I:%M %p IST")

        # Collect data
        report = _collect_report_data(start_dt, end_dt)
        pending = _collect_pending_items(start_dt)
        po_data = _collect_po_analytics(start_dt, end_dt)
        overdue_po_summary = _collect_overdue_po_summary()
        bulk_tickets = _collect_bulk_ticket_kpis(start_dt, end_dt)
        content_tickets = _collect_content_ticket_kpis(start_dt, end_dt)
        qc_kpis = _collect_qc_kpis(start_dt, end_dt)
        production_insights = _collect_production_insights(start_dt, end_dt)
        pendency_kpis = _collect_pendency_kpis()
        pr = report["pr"]
        ge = report["ge"]

        # Classify recipients
        recipients = [
            "vivek.pawar@hairdramacompany.com",
            "priyanka@hairdramacompany.com",
            "shiva@hairdramacompany.com",
            "utsav@hairdramacompany.com",
        ]
        ceo_founder_emails = {
            "vivek.pawar@hairdramacompany.com",
            "priyanka@hairdramacompany.com",
            "shiva@hairdramacompany.com",
            "utsav@hairdramacompany.com",
        }
        kpi_recipients = [r for r in recipients if r in ceo_founder_emails]
        detailed_recipients = [r for r in recipients if r not in ceo_founder_emails]

        # Bundle all template context into a single dict — used for emails AND screenshot
        report_context = {
            "period": period_label,
            "generated_at": generated_at,
            "app_base_url": APP_BASE_URL,
            "pr_raised": pr["raised"],
            "pr_closed": pr["closed"],
            "pr_overall_avg": pr["overall_avg"],
            "pr_crossed_count": pr["crossed_count"],
            "pr_bottleneck": pr["crossed_worst_avg"],
            "ge_bottleneck": ge["crossed_worst_avg"],
            "ge_inward": ge["inward"],
            "ge_closed": ge["closed"],
            "ge_pb_pending": ge["pb_pending"],
            "ge_overall_avg": ge["overall_avg"],
            "ge_crossed_count": ge["crossed_count"],
            "pending_prs": pending["pending_prs"],
            "pending_ges": pending["pending_ges"],
            "po_analytics": po_data,
            "overdue_po_summary": overdue_po_summary,
            "bulk_tickets": bulk_tickets,
            "content_tickets": content_tickets,
            "qc_kpis": qc_kpis,
            "production_insights": production_insights,
            "pendency_kpis": pendency_kpis,
        }

        # Render and send KPI version (for CEO/founders)
        if kpi_recipients:
            send_procurement_kpi_report_email(
                recipients=kpi_recipients, **report_context
            )

        # Detailed version disabled — uncomment when detailed template is ready
        # if detailed_recipients:
        #     send_procurement_detailed_report_email(
        #         recipients=detailed_recipients,
        #         **report_context
        #     )

        # ── WhatsApp / Screenshot background thread ────────────────────────────
        _app = current_app._get_current_object()
        # Capture request.url_root here (before the background thread runs) —
        # same pattern as mr.py PO release so the image URL reflects the real server root.
        _url_root = request.url_root

        def _save_screenshot_bg():
            with _app.app_context():
                try:
                    # ── PRODUCTION: generate screenshot and send via temp URL ──
                    screenshot_info = save_procurement_report_screenshot(
                        template_type="kpi", url_root=_url_root, **report_context
                    )
                    image_path = (
                        screenshot_info.get("path")
                        if isinstance(screenshot_info, dict)
                        else None
                    )
                    image_url = (
                        screenshot_info.get("public_url")
                        if isinstance(screenshot_info, dict)
                        else None
                    )

                    # ── BhashSMS: individual WhatsApp notifications ────────
                    if image_url:
                        send_operations_report_whatsapp(
                            phone_numbers=["8660043836", "7016898637"],
                            image_url=image_url,
                            period=period_label,
                            template_name="operation_report",
                        )

                    # ── OpenWA: send image to internal ops WhatsApp group(s) ──
                    if image_url:
                        caption = (
                            f"Hey @971501247643 and @918660043836. Here's Operations & Procurement KPI Report for {period_label}.\n\n"
                            "Thank you,\n"
                            "The Hair Drama Company"
                        )
                        # Add any number of group IDs or personal numbers here
                        openwa_group_targets = [
                            "120363427026141578@g.us",
                        ]
                        openwa_mentions = [
                            "+971501247643",
                            "+918660043836",
                        ]
                        openwa_send_image_to_group(
                            image_url=image_url,
                            caption=caption,
                            targets=openwa_group_targets,
                            mentions=openwa_mentions,
                        )
                except Exception as img_err:
                    logging.error(f"Error sending report WhatsApp: {img_err}")

        threading.Thread(target=_save_screenshot_bg, daemon=False).start()

        bt_ahm = bulk_tickets["ahmedabad"]
        bt_del = bulk_tickets["delhi"]

        return APIResponse.respond(
            {
                "message": "Operations report sent successfully.",
                "period": period_label,
                "start_date": start_date.isoformat(),
                "end_date": end_date.isoformat(),
                "recipients": recipients,
                # ── PR → PO ─────────────────────────────────────────────
                # table: mr | period filter: created_at / po_released_at
                "pr_to_po": {
                    "raised": pr["raised"],  # mr.created_at IN period
                    "released": pr["closed"],  # mr.po_released_at IN period
                    "pending": len(pending["pending_prs"]),  # mr.po_released_at IS NULL
                    "crossed_48h": pr["crossed_count"],  # stage elapsed > 48h
                    "avg_end_to_end": pr["overall_avg"],
                },
                # ── PO Analytics ─────────────────────────────────────────
                # table: mr | period filter: vendor_informed_date IN period
                # scope: mr.type IN (1,2,3,4) = FG/RM/PM/JW
                "po_analytics": {
                    "_filter": "mr.vendor_informed_date BETWEEN start AND end, mr.type IN (1,2,3,4)",
                    "released_pos": po_data["released_po"],  # COUNT(DISTINCT po_number)
                    "po_amount": po_data["total_amount_formatted"],  # SUM(total_amount)
                    "po_values_gte_1l": po_data[
                        "high_value_pos_count"
                    ],  # COUNT WHERE total_amount >= 100000
                    "po_values_gte_1l_amount": po_data[
                        "high_value_pos_amount_formatted"
                    ],
                    "total_skus_ordered": po_data[
                        "total_skus"
                    ],  # COUNT(DISTINCT skuid) in sku_pr_bifurcation
                    "single_vendor_skus": po_data[
                        "single_vendor_skus_ratio"
                    ],  # X/Y from rfq.vendor_code not like '%,%'
                    "price_up_vs_prev": {
                        "sku_count": po_data["cost_increased_skus"]["vs_previous"][
                            "count"
                        ],
                        "extra_amount": po_data["cost_increased_skus"]["vs_previous"][
                            "total_amount_formatted"
                        ],
                        # SUM((current_rate - prev_rate) * qty) for SKUs where rate increased vs immediately previous MR
                    },
                    "price_up_vs_lowest": {
                        "sku_count": po_data["cost_increased_skus"]["vs_lowest"][
                            "count"
                        ],
                        "extra_amount": po_data["cost_increased_skus"]["vs_lowest"][
                            "total_amount_formatted"
                        ],
                        # SUM((current_rate - min_ever_rate) * qty) for SKUs where rate > all-time min
                    },
                },
                # ── Overdue PO ────────────────────────────────────────────
                # table: OpenPurchaseOrder | NO date filter — all-time
                # scope: joined to mr.type IN (1,2,3,4), is_open=TRUE, due_on < today
                "overdue_po": {
                    "_filter": "OpenPurchaseOrder: is_open=TRUE, due_on < today, joined mr.type IN (1,2,3,4)",
                    "total": overdue_po_summary["count"],
                    "highest_overdue": overdue_po_summary["highest_overdue"],
                    "advance_paid": {
                        "_filter": "payments: payment_type='Advance', po_number IN overdue_po_numbers",
                        "count": overdue_po_summary["advance_paid"]["count"],
                        "total_amount": overdue_po_summary["advance_paid"][
                            "total_amount_formatted"
                        ],
                        "highest_overdue": overdue_po_summary["advance_paid"][
                            "highest_overdue"
                        ],
                    },
                },
                # ── Parcel Received (Gate Entry) ─────────────────────────
                # table: gate_entries | period filter: created_at IN period
                "parcel_received": {
                    "_filter": "gate_entries: is_inward=TRUE, created_at IN period",
                    "inward": ge["inward"],  # COUNT(*) in period
                    "closed": ge["closed"],  # status='closed' AND updated_at IN period
                    "pending": len(
                        pending["pending_ges"]
                    ),  # status != 'closed', all-time
                    "purchase_booking_pending": ge[
                        "pb_pending"
                    ],  # inward in period, GRN/QC done, PB pending
                    "crossed_48h": ge[
                        "crossed_count"
                    ],  # pending AND NOW()-created_at > 48h
                    "avg_end_to_end": ge["overall_avg"],
                },
                # ── QC Failed ────────────────────────────────────────────
                # table: gate_entries JOIN qc_batches JOIN qc_batch_items
                # period filter: gate_entries.created_at IN period
                "qc_failed": {
                    "_filter": "gate_entries.created_at IN period → qc_batch_items",
                    "parcel_received": qc_kpis[
                        "parcel_received"
                    ],  # GEs with at least 1 qc_batch
                    "qc_failed": qc_kpis["qc_failed"],  # GEs where any failed_qty > 0
                    "units_failed": qc_kpis[
                        "qc_failed_qty"
                    ],  # SUM(qc_batch_items.failed_qty)
                    "units_received": qc_kpis[
                        "qc_received_qty"
                    ],  # SUM(qc_batch_items.received_qty)
                },
                # ── Bulk Tickets ─────────────────────────────────────────
                # table: tickets | ticket_type='Bulk', combined Ahmedabad + Delhi
                "bulk_tickets": {
                    "_filter_period": "tickets: ticket_type='Bulk', created_at IN period (cohort closure: status!='Raised')",
                    "_filter_open": "tickets: status='Raised', parent_id IS NULL (main tickets only)",
                    "_filter_overdue": "deadline = COALESCE(revised_deadline, deadline_date) < today",
                    "raised": bt_ahm["new_raised"] + bt_del["new_raised"],  # period
                    "closed": bt_ahm["closed"] + bt_del["closed"],  # cohort closed
                    "currently_open": bt_ahm["main_total"]
                    + bt_del["main_total"],  # all-time, main only
                    "overdue_open": bt_ahm["overdue_open"]
                    + bt_del["overdue_open"],  # open + past deadline
                    "overdue_closed": bt_ahm["overdue_closed"]
                    + bt_del["overdue_closed"],  # cohort closed + missed deadline
                },
                # ── Content Tickets ───────────────────────────────────────
                # table: social_tickets
                "content_tickets": {
                    "_filter_period": "social_tickets: created_at IN period (cohort closure: status IN ('Completed','Closed'))",
                    "_filter_open": "social_tickets: status NOT IN ('Completed','Closed','Cancelled')",
                    "_filter_overdue": "deadline_date < today",
                    "raised": content_tickets["new_raised"],  # period
                    "closed": content_tickets["closed"],  # cohort closed
                    "open": content_tickets["main_total"]
                    + content_tickets["sub_total"],  # all-time (main + active sub)
                    "main_open": content_tickets["main_total"],
                    "sub_open": content_tickets["sub_total"],
                    "overdue_open": content_tickets[
                        "overdue_open"
                    ],  # open + past deadline
                    "overdue_closed": content_tickets[
                        "overdue_closed"
                    ],  # cohort closed + missed deadline
                    "highest_overdue_open_days": content_tickets[
                        "highest_overdue_open_days"
                    ],
                    "highest_overdue_closed_days": content_tickets[
                        "highest_overdue_closed_days"
                    ],
                },
                # ── Production Insights ───────────────────────────────────
                # table: mfg_plan_ticket_links | period filter: created_at IN period
                # scope: has_variance=True
                "production_insights": {
                    "_filter": "mfg_plan_ticket_links: has_variance=True, created_at IN period",
                    "sku_variance_count": production_insights[
                        "sku_variance_count"
                    ],  # COUNT(DISTINCT sku_id)
                    "highest_variance_pct": production_insights[
                        "highest_variance_pct"
                    ],  # MAX abs((issued-bom)/bom)*100
                    "highest_variance_is_over": production_insights[
                        "highest_variance_is_over"
                    ],
                    "unresolved_total": production_insights[
                        "unresolved_total"
                    ],  # all-time unresolved
                },
                # ── Order Pendency Summary ────────────────────────────────
                # table: order_skus JOIN products JOIN ticket_skus
                # scope: order_skus.app_status != 'Closed'
                "pendency_summary": {
                    "priority_qty": pendency_kpis["priority_qty"],
                    "days_gt_45": pendency_kpis["days_gt_45"],
                    "days_21_45": pendency_kpis["days_21_45"],
                    "days_11_20": pendency_kpis["days_11_20"],
                    "days_5_10": pendency_kpis["days_5_10"],
                    "days_lt_5": pendency_kpis["days_lt_5"],
                    "grand_total": pendency_kpis["grand_total"],
                    "available_qty": pendency_kpis["available_qty"],
                    "gap_qty": pendency_kpis["gap_qty"],
                    "total_pendency_ticket_qty": pendency_kpis[
                        "total_pendency_ticket_qty"
                    ],
                    "total_pendency_completed_qty": pendency_kpis[
                        "total_pendency_completed_qty"
                    ],
                    "total_inventory_ticket_qty": pendency_kpis[
                        "total_inventory_ticket_qty"
                    ],
                    "total_inventory_completed_qty": pendency_kpis[
                        "total_inventory_completed_qty"
                    ],
                },
            },
            200,
        )

    except Exception as e:
        import traceback

        traceback.print_exc()
        return HDCoError.server_error(rollback_db=False, error=e)
