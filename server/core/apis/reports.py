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

from flask import Blueprint, request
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
)
from core.models.Project.Ticket import Ticket
from core.models.Project.Social_Ticket import SocialTicket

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
    ("PR Create to PR Review",          "created_at",          "pr_reviewed_at"),
    ("PR Review to PR Approve",         "pr_reviewed_at",      "pr_approved_at"),
    ("PR Approve to RFQ Raise",         "pr_approved_at",      "rfq_raised_at"),
    ("RFQ Raise to PO Raise",           "rfq_raised_at",       "po_raised_at"),
    ("PO Raise to PO Request Review",   "po_raised_at",        "po_req_reviewed_at"),
    ("PO Req Review to PO Create",      "po_req_reviewed_at",  "po_created_at"),
    ("PO Create to PO Review",          "po_created_at",       "po_reviewed_at"),
    ("PO Review to PO Approve",         "po_reviewed_at",      "po_approved_at"),
    ("PO Approve to PO Release",        "po_approved_at",      "po_released_at"),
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
        rows.append({
            "stage_name": label,
            "avg_time":   _fmt_sec(avg),
            "min_time":   _fmt_sec(min(times)),
            "max_time":   _fmt_sec(max(times)),
            "count":      len(times),
            "responsible": ACTIONABLE_PERSONS.get(label, "N/A"),
        })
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
                "stage_name":       label,
                "avg_time":         _fmt_sec(avg),
                "min_time":         _fmt_sec(min(times)),
                "max_time":         _fmt_sec(max(times)),
                "count":            len(times),
                "actionable_person": ACTIONABLE_PERSONS.get(label, "N/A"),
            }
    return best





# ---------------------------------------------------------------------------
# Data aggregation  — mirrors the logic in overview.py /decision-making
# ---------------------------------------------------------------------------

def _collect_report_data(start_dt: datetime.datetime, end_dt: datetime.datetime) -> dict:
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

    pr_overall_seconds  = []
    pr_within_seconds   = []
    pr_crossed_seconds  = []
    within_count        = 0
    crossed_count       = 0

    stage_times_overall  = defaultdict(list)
    stage_times_within   = defaultdict(list)
    stage_times_crossed  = defaultdict(list)

    max_time_pr_crossed = None
    max_crossed_sec     = -1

    if raised_ids:
        bifurcations = SkuPRBifurcation.query.filter(
            SkuPRBifurcation.prid.in_(raised_ids)
        ).all()
        bifs_by_pr = defaultdict(list)
        for b in bifurcations:
            bifs_by_pr[b.prid].append(b)

        rfq_ids = list(set(b.rfqid for b in bifurcations if b.rfqid))
        mr_ids  = list(set(b.mrid  for b in bifurcations if b.mrid))

        rfqs = (
            {r.id: r for r in RFQ.query.filter(RFQ.id.in_(rfq_ids)).all()}
            if rfq_ids else {}
        )
        mrs = (
            {m.id: m for m in MR.query.filter(MR.id.in_(mr_ids)).all()}
            if mr_ids else {}
        )

        for pid in raised_ids:
            pr = next((p for p in prs_raised if p.id == pid), None)
            if not pr:
                continue
            pr_bifs = bifs_by_pr[pid]

            # Closure check
            if pr_bifs:
                total_skus    = len(pr_bifs)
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
            first_mr  = pr_mrs[0]  if pr_mrs  else None

            lifecycle = {
                "created_at":       pr.created_at,
                "pr_reviewed_at":   pr.pr_reviewed_date,
                "pr_approved_at":   pr.pr_approved_date,
                "rfq_raised_at":    first_rfq.created_at      if first_rfq else None,
                "po_raised_at":     first_mr.created_at       if first_mr  else None,
                "po_req_reviewed_at": first_mr.mr_review_date if first_mr  else None,
                "po_created_at":    first_mr.po_created_date  if first_mr  else None,
                "po_reviewed_at":   first_mr.po_review_date   if first_mr  else None,
                "po_approved_at":   first_mr.po_approved_date if first_mr  else None,
                "po_released_at":   first_mr.po_released_date if first_mr  else None,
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
                            max_s_sec  = -1
                            for label, sd in pr_stage_diffs.items():
                                if sd > max_s_sec:
                                    max_s_sec  = sd
                                    max_s_name = label
                            max_time_pr_crossed = {
                                "pr_id":             pr.id,
                                "total_time":        _fmt_sec(diff),
                                "worst_stage":       max_s_name,
                                "worst_stage_time":  _fmt_sec(max_s_sec) if max_s_sec >= 0 else "N/A",
                                "actionable_person": ACTIONABLE_PERSONS.get(max_s_name, "N/A"),
                            }

    # PO Approve → PO Release stage spotlight (from overall stage_times)
    par_times = stage_times_overall.get("PO Approve to PO Release", [])
    po_approve_release = None
    if par_times:
        po_approve_release = {
            "avg_time":    _fmt_sec(sum(par_times) / len(par_times)),
            "min_time":    _fmt_sec(min(par_times)),
            "max_time":    _fmt_sec(max(par_times)),
            "count":       len(par_times),
            "responsible": ACTIONABLE_PERSONS.get("PO Approve to PO Release", "N/A"),
        }

    pr_data = {
        "raised":         raised_count,
        "closed":         closed_cohort_count,
        "pending":        total_still_open,
        "within_count":   within_count,
        "within_avg":     _fmt_sec(sum(pr_within_seconds) / len(pr_within_seconds)) if pr_within_seconds else "N/A",
        "within_min":     _fmt_sec(min(pr_within_seconds))  if pr_within_seconds else "N/A",
        "within_max":     _fmt_sec(max(pr_within_seconds))  if pr_within_seconds else "N/A",
        "crossed_count":  crossed_count,
        "crossed_avg":    _fmt_sec(sum(pr_crossed_seconds) / len(pr_crossed_seconds)) if pr_crossed_seconds else "N/A",
        "crossed_min":    _fmt_sec(min(pr_crossed_seconds)) if pr_crossed_seconds else "N/A",
        "crossed_max":    _fmt_sec(max(pr_crossed_seconds)) if pr_crossed_seconds else "N/A",
        "overall_avg":    _fmt_sec(sum(pr_overall_seconds)  / len(pr_overall_seconds)) if pr_overall_seconds else "N/A",
        "overall_min":    _fmt_sec(min(pr_overall_seconds)) if pr_overall_seconds else "N/A",
        "overall_max":    _fmt_sec(max(pr_overall_seconds)) if pr_overall_seconds else "N/A",
        # Stage breakdowns
        "crossed_stages":      _stage_summary(stage_times_crossed),
        "crossed_worst_avg":   _get_worst_avg(stage_times_crossed),
        "crossed_worst_case":  max_time_pr_crossed,
        # PO Approve → PO Release
        "po_approve_release":  po_approve_release,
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

    ge_in      = sum(1 for ge in gate_entries if ge.is_inward)
    ge_out     = sum(1 for ge in gate_entries if not ge.is_inward)
    ge_closed  = sum(
        1 for ge in gate_entries
        if ge.is_inward and (ge.status.lower() == "closed" or ge.closed_at)
    )
    ge_pending = ge_in - ge_closed

    ge_po_numbers = list(set(ge.po_number for ge in gate_entries if ge.po_number))
    ge_mrs = (
        MR.query.filter(MR.po_number.in_(ge_po_numbers)).all()
        if ge_po_numbers else []
    )
    ge_po_due_map = {m.po_number: m.po_due_date for m in ge_mrs if m.po_number and m.po_due_date}

    ge_ids     = [ge.id for ge in gate_entries]
    qc_batches = (
        QCBatch.query.filter(QCBatch.gate_entry_id.in_(ge_ids)).all()
        if ge_ids else []
    )
    ge_qc_map = defaultdict(list)
    for qcb in qc_batches:
        ge_qc_map[qcb.gate_entry_id].append(qcb)

    ge_seconds          = []
    ge_within_seconds   = []
    ge_crossed_seconds  = []
    ge_within_count     = 0
    ge_crossed_count    = 0
    inward_seconds      = []
    inward_within_count = 0
    inward_crossed_count = 0
    vendor_invoice_seconds = []

    ge_times_overall  = defaultdict(list)
    ge_times_within   = defaultdict(list)
    ge_times_crossed  = defaultdict(list)

    max_ge_crossed_sec  = -1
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
            ("Gate Entry to GRN/QC Done",       ge.in_time,       grn_qc_done_at),
            ("GRN/QC Done to Purchase Booking",  booking_start_at, ge.purchase_booking_done_at or ge.closed_at),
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
            worst_stage_sec  = -1
            for l, sd in ge_stage_diffs.items():
                if sd > worst_stage_sec:
                    worst_stage_sec  = sd
                    worst_stage_name = l

            ge_crossed_entries.append({
                "gate_entry_no":     ge.gate_entry_no,
                "vendor_name":       ge.vendor_name or ge.parcel_name or "—",
                "total_time":        _fmt_sec(adjusted_diff),
                "worst_stage":       worst_stage_name,
                "worst_stage_time":  _fmt_sec(worst_stage_sec) if worst_stage_sec >= 0 else "N/A",
                "actionable_person": ACTIONABLE_PERSONS.get(worst_stage_name, "N/A"),
            })

            if adjusted_diff > max_ge_crossed_sec:
                max_ge_crossed_sec = adjusted_diff
                max_time_ge_crossed = {
                    "gate_entry_no":     ge.gate_entry_no,
                    "vendor_name":       ge.vendor_name or ge.parcel_name,
                    "total_time":        _fmt_sec(adjusted_diff),
                    "worst_stage":       worst_stage_name,
                    "worst_stage_time":  _fmt_sec(worst_stage_sec) if worst_stage_sec >= 0 else "N/A",
                    "actionable_person": ACTIONABLE_PERSONS.get(worst_stage_name, "N/A"),
                }

    # Sort crossed entries by total time descending
    ge_crossed_entries.sort(
        key=lambda x: x["total_time"],
        reverse=True,
    )

    ge_data = {
        "inward":         ge_in,
        "outward":        ge_out,
        "closed":         ge_closed,
        "pending":        ge_pending,
        "within_count":   ge_within_count,
        "within_avg":     _fmt_sec(sum(ge_within_seconds) / len(ge_within_seconds)) if ge_within_seconds else "N/A",
        "within_min":     _fmt_sec(min(ge_within_seconds)) if ge_within_seconds else "N/A",
        "within_max":     _fmt_sec(max(ge_within_seconds)) if ge_within_seconds else "N/A",
        "crossed_count":  ge_crossed_count,
        "crossed_avg":    _fmt_sec(sum(ge_crossed_seconds) / len(ge_crossed_seconds)) if ge_crossed_seconds else "N/A",
        "crossed_min":    _fmt_sec(min(ge_crossed_seconds)) if ge_crossed_seconds else "N/A",
        "crossed_max":    _fmt_sec(max(ge_crossed_seconds)) if ge_crossed_seconds else "N/A",
        "overall_avg":    _fmt_sec(sum(ge_seconds) / len(ge_seconds)) if ge_seconds else "N/A",
        "overall_min":    _fmt_sec(min(ge_seconds)) if ge_seconds else "N/A",
        "overall_max":    _fmt_sec(max(ge_seconds)) if ge_seconds else "N/A",
        "inward_avg":     _fmt_sec(sum(inward_seconds) / len(inward_seconds)) if inward_seconds else "N/A",
        "inward_within_count":  inward_within_count,
        "inward_crossed_count": inward_crossed_count,
        # Stage breakdowns
        "all_stages":         _stage_summary(ge_times_overall),
        "crossed_stages":     _stage_summary(ge_times_crossed),
        "crossed_worst_avg":  _get_worst_avg(ge_times_crossed),
        "crossed_worst_case": max_time_ge_crossed,
        "crossed_entries":    ge_crossed_entries,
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
        mr_ids  = list(set(b.mrid  for b in bifs if b.mrid))

        rfqs_map = (
            {r.id: r for r in RFQ.query.filter(RFQ.id.in_(rfq_ids)).all()}
            if rfq_ids else {}
        )
        mrs_map = (
            {m.id: m for m in MR.query.filter(MR.id.in_(mr_ids)).all()}
            if mr_ids else {}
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
            first_rfq = pr_rfqs[0]    if pr_rfqs    else None
            first_mr  = pr_mrs_list[0] if pr_mrs_list else None

            lifecycle = {
                "created_at":         pr.created_at,
                "pr_reviewed_at":     pr.pr_reviewed_date,
                "pr_approved_at":     pr.pr_approved_date,
                "rfq_raised_at":      first_rfq.created_at         if first_rfq else None,
                "po_raised_at":       first_mr.created_at          if first_mr  else None,
                "po_req_reviewed_at": first_mr.mr_review_date      if first_mr  else None,
                "po_created_at":      first_mr.po_created_date     if first_mr  else None,
                "po_reviewed_at":     first_mr.po_review_date      if first_mr  else None,
                "po_approved_at":     first_mr.po_approved_date    if first_mr  else None,
                "po_released_at":     first_mr.po_released_date    if first_mr  else None,
            }

            # Walk stages — first one with a start but no end is the blocker
            current_stage     = PR_STAGE_CONFIGS[0][0]
            time_in_stage_sec = max(0, (now - pr.created_at).total_seconds())
            responsible       = ACTIONABLE_PERSONS.get(current_stage, "N/A")

            for label, ks, ke in PR_STAGE_CONFIGS:
                start_val = lifecycle.get(ks)
                end_val   = lifecycle.get(ke)
                if start_val and not end_val:
                    current_stage     = label
                    time_in_stage_sec = max(0, (now - start_val).total_seconds())
                    responsible       = ACTIONABLE_PERSONS.get(label, "N/A")
                    break

            total_time_sec = max(0, (now - pr.created_at).total_seconds())
            crossed_48h    = total_time_sec > (48 * 3600)

            pending_pr_details.append({
                "pr_id":            pr.id,
                "current_stage":    current_stage,
                "time_in_stage":    _fmt_sec(time_in_stage_sec),
                "time_in_stage_sec": time_in_stage_sec,
                "total_time":       _fmt_sec(total_time_sec),
                "total_time_sec":   total_time_sec,
                "responsible":      responsible,
                "crossed_48h":      crossed_48h,
                "created_date":     pr.created_at.strftime("%d %b") if pr.created_at else "—",
            })

        pending_pr_details.sort(
            key=lambda x: (-int(x["crossed_48h"]), -x["total_time_sec"])
        )

    # ── Pending GEs ──────────────────────────────────────────────────────────
    # Filter by start_dt (the report window start) so the list reflects
    # what arrived from the beginning of the chosen period and is still open.
    pending_ges_qs = GateEntry.query.filter(
        GateEntry.is_inward == True,
        GateEntry.status != "closed",
        GateEntry.status != "invoice_processing",
        GateEntry.closed_at == None,
        GateEntry.in_time >= start_dt,
        or_(
            GateEntry.process_type == None,
            GateEntry.process_type.notin_(["document", "free_sample"]),
        ),
    ).order_by(GateEntry.in_time.asc()).all()

    pending_ge_ids = [ge.id for ge in pending_ges_qs]
    pending_qc_batches = (
        QCBatch.query.filter(QCBatch.gate_entry_id.in_(pending_ge_ids)).all()
        if pending_ge_ids else []
    )
    pending_qc_map = defaultdict(list)
    for qcb in pending_qc_batches:
        pending_qc_map[qcb.gate_entry_id].append(qcb)

    pending_ge_details = []
    for ge in pending_ges_qs:
        if not ge.in_time:
            continue

        ge_qcs     = pending_qc_map.get(ge.id, [])
        qc_done_at = max((q.end_time for q in ge_qcs if q.end_time), default=None)
        if not qc_done_at and ge.qc_completed:
            qc_done_at = ge.updated_at

        is_qc = ge.is_qc_required if ge.is_qc_required is not None else True

        if not ge.grn_done_at:
            current_status = "Awaiting GRN / QC"
            responsible    = ACTIONABLE_PERSONS.get("Gate Entry to GRN/QC Done", "N/A")
            stage_start    = ge.in_time
        elif is_qc and not qc_done_at:
            current_status = "QC In Progress"
            responsible    = ACTIONABLE_PERSONS.get("Gate Entry to GRN/QC Done", "N/A")
            stage_start    = ge.grn_done_at or ge.in_time
        elif not ge.purchase_booking_done_at:
            current_status = "Awaiting Purchase Booking"
            responsible    = ACTIONABLE_PERSONS.get("GRN/QC Done to Purchase Booking", "N/A")
            if is_qc and ge.grn_done_at and qc_done_at:
                stage_start = max(ge.grn_done_at, qc_done_at)
            else:
                stage_start = ge.grn_done_at or ge.in_time
        else:
            current_status = "Booking Done / Pending Close"
            responsible    = "—"
            stage_start    = ge.purchase_booking_done_at

        time_in_stage_sec = max(0, (now - stage_start).total_seconds())
        total_time_sec    = max(0, (now - ge.in_time).total_seconds())
        crossed_48h       = total_time_sec > (48 * 3600)

        pending_ge_details.append({
            "gate_entry_no":     ge.gate_entry_no or f"GE#{ge.id}",
            "vendor_name":       (ge.vendor_name or ge.parcel_name or "—")[:35],
            "current_status":    current_status,
            "time_in_stage":     _fmt_sec(time_in_stage_sec),
            "time_in_stage_sec": time_in_stage_sec,
            "total_time":        _fmt_sec(total_time_sec),
            "total_time_sec":    total_time_sec,
            "responsible":       responsible,
            "crossed_48h":       crossed_48h,
            "in_since":          ge.in_time.strftime("%d %b, %I:%M %p"),
            "location":          ge.location or "—",
        })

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

def _collect_bulk_ticket_kpis(start_dt: datetime.datetime, end_dt: datetime.datetime) -> dict:
    """
    Returns location-wise (Ahmedabad & Delhi) breakdown metrics for Bulk Tickets:
      - ticket_type == 'Bulk'
      - Open main: status == 'Raised', parent_id IS NULL
      - Open main overdue: status == 'Raised', parent_id IS NULL, deadline_date < today
      - Open sub: status == 'Raised', parent_id IS NOT NULL
      - Open sub overdue: status == 'Raised', parent_id IS NOT NULL, deadline_date < today
      - newly raised in period (last 7 days)
      - closed in period (last 7 days)
    """
    from sqlalchemy import and_
    today_date = datetime.date.today()

    locations = ["Ahmedabad", "Delhi"]
    result = {}

    for loc in locations:
        loc_filter = (Ticket.location == loc)

        new_raised = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            loc_filter,
            Ticket.created_at >= start_dt,
            Ticket.created_at <= end_dt,
        ).count()

        closed_period = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            loc_filter,
            Ticket.status != "Raised",
            or_(
                and_(Ticket.created_at >= start_dt, Ticket.created_at <= end_dt),
                and_(Ticket.updated_at >= start_dt, Ticket.updated_at <= end_dt),
            ),
        ).count()

        open_mains = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            Ticket.status == "Raised",
            Ticket.parent_id.is_(None),
            loc_filter,
        ).all()
        main_total = len(open_mains)
        main_overdue = sum(
            1 for t in open_mains
            if (t.revised_deadline or t.deadline_date) and (t.revised_deadline or t.deadline_date) < today_date
        )

        open_subs = Ticket.query.filter(
            Ticket.ticket_type == "Bulk",
            Ticket.status == "Raised",
            Ticket.parent_id.isnot(None),
            loc_filter,
        ).all()
        sub_total = len(open_subs)
        sub_overdue = sum(
            1 for t in open_subs
            if (t.revised_deadline or t.deadline_date) and (t.revised_deadline or t.deadline_date) < today_date
        )

        result[loc.lower()] = {
            "new_raised":   new_raised,
            "closed":       closed_period,
            "main_total":   main_total,
            "main_overdue": main_overdue,
            "sub_total":    sub_total,
            "sub_overdue":  sub_overdue,
        }

    return result


def _collect_content_ticket_kpis(start_dt: datetime.datetime, end_dt: datetime.datetime) -> dict:
    """
    Returns breakdown metrics for Content Tickets (SocialTicket model).
    """
    from sqlalchemy import and_
    today_date = datetime.date.today()
    closed_statuses = ["Completed", "Closed", "Cancelled"]

    new_raised = SocialTicket.query.filter(
        SocialTicket.created_at >= start_dt,
        SocialTicket.created_at <= end_dt,
    ).count()

    closed_period = SocialTicket.query.filter(
        SocialTicket.status.in_(["Completed", "Closed"]),
        or_(
            and_(SocialTicket.created_at >= start_dt, SocialTicket.created_at <= end_dt),
            and_(SocialTicket.updated_at >= start_dt, SocialTicket.updated_at <= end_dt),
            and_(SocialTicket.completed_at >= start_dt, SocialTicket.completed_at <= end_dt),
        ),
    ).count()

    open_mains = SocialTicket.query.filter(
        SocialTicket.parent_id.is_(None),
        SocialTicket.status.notin_(closed_statuses),
    ).all()
    main_total = len(open_mains)
    main_overdue = sum(
        1 for t in open_mains
        if t.deadline_date and t.deadline_date < today_date
    )

    open_subs = SocialTicket.query.filter(
        SocialTicket.parent_id.isnot(None),
        SocialTicket.status.notin_(closed_statuses),
    ).all()
    sub_total = len(open_subs)
    sub_overdue = sum(
        1 for t in open_subs
        if t.deadline_date and t.deadline_date < today_date
    )

    return {
        "new_raised":   new_raised,
        "closed":       closed_period,
        "main_total":   main_total,
        "main_overdue": main_overdue,
        "sub_total":    sub_total,
        "sub_overdue":  sub_overdue,
    }



# PO Analytics & Risk Control — mirrors overview.py Section 3
# ---------------------------------------------------------------------------

def _collect_po_analytics(start_dt: datetime.datetime, end_dt: datetime.datetime) -> dict:
    """
    Returns PO pipeline dynamics, capital risk KPIs, and the overdue table
    including all POs where advance_at_risk > 0.
    """
    import datetime as _dt
    from core.models.procurement.open_purchase_order import OpenPurchaseOrder
    from core.models.procurement.payment import Payment
    from core.models.procurement.mr_type import MRType
    from core.models.user.user import User

    today_start = _dt.datetime.combine(_dt.date.today(), _dt.time.min)

    # All currently open POs
    open_pos_all = OpenPurchaseOrder.query.filter(
        OpenPurchaseOrder.is_open == True
    ).all()

    # POs released/created in the report period (for pipeline dynamics)
    pos_in_range = OpenPurchaseOrder.query.filter(
        OpenPurchaseOrder.date >= start_dt.date(),
        OpenPurchaseOrder.date <= end_dt.date(),
    ).all()
    new_released_in_range = len(set(p.order_number for p in pos_in_range))
    closed_in_range       = len(set(p.order_number for p in pos_in_range if not p.is_open))

    all_open_po_numbers = list(set(p.order_number for p in open_pos_all))

    if not all_open_po_numbers:
        return {
            "new_released":     new_released_in_range,
            "closed_in_range":  closed_in_range,
            "live_overdue":     0,
            "total_risk_focus": 0.0,
            "total_risk_overdue": 0.0,
            "oldest_due_date":  "N/A",
            "overdue_table":    [],
            "advance_risk_pos": [],
        }

    # MR owners & types for open POs
    mrs_for_open = (
        MR.query.filter(MR.po_number.in_(all_open_po_numbers)).all()
        if all_open_po_numbers else []
    )
    po_to_owner = {m.po_number: m.owner for m in mrs_for_open if m.po_number}
    mr_type_ids  = list(set(m.type for m in mrs_for_open if m.type))
    mr_types     = MRType.query.filter(MRType.id.in_(mr_type_ids)).all() if mr_type_ids else []
    type_id_to_name = {t.id: t.name for t in mr_types}
    po_to_type   = {
        m.po_number: type_id_to_name.get(m.type, "Unknown")
        for m in mrs_for_open if m.po_number
    }

    # Advance payments
    payments = Payment.query.filter(
        Payment.po_number.in_(all_open_po_numbers),
        Payment.payment_type == "Advance",
    ).all()
    po_to_advance = {}
    for p in payments:
        if p.po_number:
            po_to_advance[p.po_number] = po_to_advance.get(p.po_number, 0) + float(p.amount)

    # User map for owner names
    owner_ids   = list(set(v for v in po_to_owner.values() if v))
    users       = User.query.filter(User.id.in_(owner_ids)).all() if owner_ids else []
    user_map    = {u.id: (u.email.split("@")[0] if u.email else "?") for u in users}

    focus_types = ["finished goods", "raw material", "packaging material", "job work", "packaging"]

    po_groups = defaultdict(list)
    for po in open_pos_all:
        po_groups[po.order_number].append(po)

    overdue_table    = []
    advance_risk_pos = []   # All POs (overdue or not) with advance_at_risk > 0
    total_risk_focus   = 0.0
    total_risk_overdue = 0.0
    oldest_due_on      = None

    for order_number, pos_list in po_groups.items():
        party_name       = pos_list[0].party_name
        items_summary    = ", ".join(sorted(set(po.item_name for po in pos_list)))
        ordered_quantity = sum(po.ordered_quantity for po in pos_list)
        balance_quantity = sum(po.balance_quantity for po in pos_list)

        due_on_dt = (
            min(po.due_on for po in pos_list if po.due_on)
            if any(po.due_on for po in pos_list) else None
        )
        days_overdue = 0
        is_overdue   = False
        if due_on_dt:
            due_dt       = _dt.datetime.combine(due_on_dt, _dt.time.min)
            days_overdue = (today_start - due_dt).days
            if days_overdue > 0:
                is_overdue = True
            if not oldest_due_on or due_on_dt < oldest_due_on:
                oldest_due_on = due_on_dt

        advance_amount   = po_to_advance.get(order_number, 0.0)
        received_value   = sum(
            (p.ordered_quantity - p.balance_quantity) * (p.rate or 0)
            for p in pos_list
        )
        advance_at_risk  = max(0.0, float(advance_amount) - float(received_value))
        po_type_name     = po_to_type.get(order_number, "Unknown")
        is_focus         = po_type_name.lower() in focus_types
        owner_id         = po_to_owner.get(order_number)
        owner_name       = user_map.get(owner_id, "?") if owner_id else "?"

        if is_focus:
            total_risk_focus += advance_at_risk
        if is_overdue and is_focus:
            total_risk_overdue += advance_at_risk

        row = {
            "order_number":    order_number,
            "items_summary":   items_summary[:60],
            "party_name":      party_name[:40],
            "ordered_qty":     ordered_quantity,
            "balance_qty":     balance_quantity,
            "due_on":          due_on_dt.strftime("%d %b %Y") if due_on_dt else "—",
            "days_overdue":    days_overdue,
            "owner_name":      owner_name,
            "advance_at_risk": advance_at_risk,
            "po_type":         po_type_name,
            "is_overdue":      is_overdue,
        }

        if is_overdue:
            overdue_table.append(row)

        if advance_at_risk > 0:
            advance_risk_pos.append(row)

    overdue_table.sort(key=lambda x: x["days_overdue"], reverse=True)
    advance_risk_pos.sort(key=lambda x: x["advance_at_risk"], reverse=True)

    return {
        "new_released":      new_released_in_range,
        "closed_in_range":   closed_in_range,
        "live_overdue":      len(overdue_table),
        "total_risk_focus":  total_risk_focus,
        "total_risk_overdue": total_risk_overdue,
        "oldest_due_date":   oldest_due_on.strftime("%d %b %Y") if oldest_due_on else "N/A",
        "overdue_table":     overdue_table,
        "advance_risk_pos": advance_risk_pos,
    }


APP_BASE_URL = os.getenv("APP_BASE_URL", "https://internal.hairdramacompany.com")


@reports_bp.route("/procurement-dashboard", methods=["POST"], strict_slashes=False)
@api_key_required
def send_procurement_dashboard_report():
    """
    Trigger a procurement dashboard report email.

    Protected by X-API-KEY header — safe for cron jobs.

    Query params (optional):
        start_date  YYYY-MM-DD  (default: Friday of the previous calendar week)
        end_date    YYYY-MM-DD  (default: Thursday of the current calendar week)

    Default window: previous Friday → current Thursday (rolling weekly report).
    """
    try:
        end_date_str   = request.args.get("end_date")
        start_date_str = request.args.get("start_date")

        today_date = datetime.date.today()

        if start_date_str and end_date_str:
            start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d").date()
            end_date   = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
        elif start_date_str:
            start_date = datetime.datetime.strptime(start_date_str, "%Y-%m-%d").date()
            end_date   = today_date
        elif end_date_str:
            given_end  = datetime.datetime.strptime(end_date_str, "%Y-%m-%d").date()
            end_date   = given_end - datetime.timedelta(days=1)
            start_date = end_date - datetime.timedelta(days=6)
        else:
            end_date   = today_date - datetime.timedelta(days=1)
            start_date = end_date - datetime.timedelta(days=6)

        # Safety guard: ensure start never exceeds end
        if start_date > end_date:
            start_date, end_date = end_date, start_date

        start_dt = datetime.datetime.combine(start_date, datetime.time.min)
        end_dt   = datetime.datetime.combine(end_date, datetime.time.max)

        period_label = f"{start_dt.strftime('%d %b %Y')} – {end_dt.strftime('%d %b %Y')}"
        generated_at = datetime.datetime.now().strftime("%d %b %Y, %I:%M %p IST")

        # Collect data
        report          = _collect_report_data(start_dt, end_dt)
        pending         = _collect_pending_items(start_dt)
        po_data         = _collect_po_analytics(start_dt, end_dt)
        bulk_tickets    = _collect_bulk_ticket_kpis(start_dt, end_dt)
        content_tickets = _collect_content_ticket_kpis(start_dt, end_dt)
        pr      = report["pr"]
        ge      = report["ge"]

        # Classify recipients
        recipients = [
            # "vivek.pawar@hairdramacompany.com",
            # "priyanka@hairdramacompany.com",
            "dhruvinvirani07@gmail.com",
        ]
        # ceo_founder_emails = {"vivek.pawar@hairdramacompany.com", "priyanka@hairdramacompany.com"}
        ceo_founder_emails = {"dhruvinvirani07@gmail.com"}
        kpi_recipients = [r for r in recipients if r in ceo_founder_emails]
        detailed_recipients = [r for r in recipients if r not in ceo_founder_emails]

        # Render and send KPI version (for CEO/founders)
        if kpi_recipients:
            send_procurement_kpi_report_email(
                recipients        = kpi_recipients,
                period            = period_label,
                generated_at      = generated_at,
                app_base_url      = APP_BASE_URL,
                pr_raised         = pr["raised"],
                pr_closed         = pr["closed"],
                pr_overall_avg    = pr["overall_avg"],
                pr_crossed_count  = pr["crossed_count"],
                pr_bottleneck     = pr["crossed_worst_avg"],
                ge_bottleneck     = ge["crossed_worst_avg"],
                ge_inward         = ge["inward"],
                ge_closed         = ge["closed"],
                ge_overall_avg    = ge["overall_avg"],
                ge_crossed_count  = ge["crossed_count"],
                pending_prs       = pending["pending_prs"],
                pending_ges       = pending["pending_ges"],
                po_new_released   = po_data["new_released"],
                po_closed_range   = po_data["closed_in_range"],
                po_live_overdue   = po_data["live_overdue"],
                po_risk_focus     = po_data["total_risk_focus"],
                po_risk_overdue   = po_data["total_risk_overdue"],
                po_risk_focus_formatted   = format_inr(po_data["total_risk_focus"]),
                po_risk_overdue_formatted = format_inr(po_data["total_risk_overdue"]),
                po_oldest_due     = po_data["oldest_due_date"],
                po_overdue_table  = po_data["overdue_table"],
                po_advance_risk   = po_data["advance_risk_pos"],
                bulk_tickets      = bulk_tickets,
                content_tickets   = content_tickets,
            )

        # Render and send Detailed version (for other recipients)
        if detailed_recipients:
            send_procurement_detailed_report_email(
                recipients        = detailed_recipients,
                period            = period_label,
                generated_at      = generated_at,
                app_base_url      = APP_BASE_URL,
                pr_raised         = pr["raised"],
                pr_closed         = pr["closed"],
                pr_overall_avg    = pr["overall_avg"],
                pr_crossed_count  = pr["crossed_count"],
                pr_bottleneck     = pr["crossed_worst_avg"],
                ge_bottleneck     = ge["crossed_worst_avg"],
                ge_inward         = ge["inward"],
                ge_closed         = ge["closed"],
                ge_overall_avg    = ge["overall_avg"],
                ge_crossed_count  = ge["crossed_count"],
                pending_prs       = pending["pending_prs"],
                pending_ges       = pending["pending_ges"],
                po_new_released   = po_data["new_released"],
                po_closed_range   = po_data["closed_in_range"],
                po_live_overdue   = po_data["live_overdue"],
                po_risk_focus     = po_data["total_risk_focus"],
                po_risk_overdue   = po_data["total_risk_overdue"],
                po_risk_focus_formatted   = format_inr(po_data["total_risk_focus"]),
                po_risk_overdue_formatted = format_inr(po_data["total_risk_overdue"]),
                po_oldest_due     = po_data["oldest_due_date"],
                po_overdue_table  = po_data["overdue_table"],
                po_advance_risk   = po_data["advance_risk_pos"],
                bulk_tickets      = bulk_tickets,
                content_tickets   = content_tickets,
            )

        return APIResponse.respond(
            {
                "message":    "Procurement report sent successfully.",
                "period":     period_label,
                "pending_prs": len(pending["pending_prs"]),
                "pending_ges": len(pending["pending_ges"]),
                "recipients": recipients,
            },
            200,
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        return HDCoError.server_error(rollback_db=False, error=e)

