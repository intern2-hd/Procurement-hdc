from flask import Blueprint, request
from core import db
from sqlalchemy import text
from core.libs.response import APIResponse
from core.libs.jwt import check_jwt
from core.libs.user_helper import role_required
from datetime import datetime
from pytz import timezone
import math
Production_SLA_Routes = Blueprint("ProductionSLARoutes", __name__)

@Production_SLA_Routes.route("/report", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 5, 7])
def get_sla_report(user_id, user_role):
    try:
        from_date_str = request.args.get("from_date")
        to_date_str = request.args.get("to_date")

        if not from_date_str or not to_date_str:
            return APIResponse.respond({"error": "from_date and to_date are required"}, 400)

        # Parse dates assuming YYYY-MM-DD
        ist = timezone('Asia/Kolkata')
        
        # We append time to the dates
        # from_date: 00:00:00+05:30
        # to_date: 23:59:59+05:30
        try:
            from_dt = datetime.strptime(from_date_str, "%Y-%m-%d")
            to_dt = datetime.strptime(to_date_str, "%Y-%m-%d")
        except ValueError:
            return APIResponse.respond({"error": "Invalid date format. Use YYYY-MM-DD"}, 400)

        # Assuming the database stores timezone-aware datetimes or processes strings with offsets
        from_dt_str = f"{from_date_str} 00:00:00+05:30"
        to_dt_str = f"{to_date_str} 23:59:59+05:30"

        params = {
            "from_date": from_dt_str,
            "to_date": to_dt_str
        }

        # Query 1: Summary (Total SKUs, Total Qty)
        q1_sql = """
        WITH target_skus AS (
            SELECT DISTINCT 
                ticket_id,
                sku_id,
                qty
            FROM 
                ticket_skus
            WHERE 
                (
                    sent_qty_added_at >= :from_date
                    AND sent_qty_added_at <= :to_date
                ) OR (
                    completion_qty_added_at >= :from_date
                    AND completion_qty_added_at <= :to_date
                )
        )
        SELECT 
            COUNT(DISTINCT sku_id) AS total_skus,
            SUM(qty) AS total_qty
        FROM 
            target_skus;
        """
        q1_res = db.session.execute(text(q1_sql), params).fetchone()
        
        total_skus = q1_res.total_skus if q1_res and q1_res.total_skus else 0
        total_qty = q1_res.total_qty if q1_res and q1_res.total_qty else 0

        # Query 2: Avg Pipeline Hours (RM Issue to Vinculum)
        q2_sql = """
        WITH target_skus AS (
            SELECT DISTINCT 
                ticket_id,
                sku_id
            FROM 
                ticket_skus
            WHERE 
                (
                    sent_qty_added_at >= :from_date
                    AND sent_qty_added_at <= :to_date
                ) OR (
                    completion_qty_added_at >= :from_date
                    AND completion_qty_added_at <= :to_date
                )
        ),
        sku_level_avg AS (
            SELECT 
                l.sku_id,
                AVG(
                    CASE 
                        WHEN l.is_vinculum_updated = true AND l.updated_at > pd.issued_at 
                            THEN EXTRACT(EPOCH FROM (l.updated_at - pd.issued_at))
                        ELSE NULL 
                    END
                ) AS avg_seconds
            FROM 
                mfg_plan_ticket_links l
            JOIN 
                target_skus ts ON l.ticket_id = ts.ticket_id AND l.sku_id = ts.sku_id
            LEFT JOIN 
                production_dispatch pd ON l.daily_plan_id = pd.id
            GROUP BY 
                l.sku_id
        )
        SELECT 
            ROUND((AVG(avg_seconds) / 3600.0)::numeric, 1) AS avg_hours
        FROM 
            sku_level_avg
        WHERE 
            avg_seconds IS NOT NULL;
        """
        q2_res = db.session.execute(text(q2_sql), params).fetchone()
        avg_pipeline_hours = float(q2_res.avg_hours) if q2_res and q2_res.avg_hours is not None else 0.0

        # Query 3: Department-wise time
        q3_sql = """
        WITH target_skus AS (
            SELECT DISTINCT 
                ticket_id,
                sku_id
            FROM 
                ticket_skus
            WHERE 
                (
                    sent_qty_added_at >= :from_date
                    AND sent_qty_added_at <= :to_date
                ) OR (
                    completion_qty_added_at >= :from_date
                    AND completion_qty_added_at <= :to_date
                )
        ),
        all_target_sku_ids AS (
            SELECT DISTINCT sku_id FROM target_skus
        ),
        departments AS (
            SELECT unnest(ARRAY['Embroidery', 'Stitching', 'HandLadies']) AS department
        ),
        task_time AS (
            SELECT 
                task_id, 
                SUM(COALESCE(total_seconds, 0)) AS total_seconds
            FROM 
                task_sessions
            GROUP BY 
                task_id
        ),
        per_sku_dept AS (
            SELECT 
                pt.sku_id,
                u.department,
                SUM(COALESCE(tt.total_seconds, 0))::numeric AS total_seconds,
                SUM(pt.assigned_qty)::numeric AS total_qty
            FROM 
                production_tasks pt
            JOIN 
                task_time tt ON tt.task_id = pt.id
            JOIN 
                users u ON pt.worker_id = u.id
            JOIN 
                mfg_plan_ticket_links l ON pt.mfg_link_id = l.id
            JOIN 
                target_skus ts ON l.ticket_id = ts.ticket_id AND l.sku_id = ts.sku_id
            WHERE 
                pt.assigned_qty > 0
            GROUP BY 
                pt.sku_id, u.department
        ),
        dept_summary AS (
            SELECT 
                d.department,
                COUNT(psd.sku_id) AS sku_count,
                COALESCE(SUM(psd.total_seconds)::numeric, 0) AS dept_total_seconds,
                COALESCE(SUM(psd.total_qty)::numeric, 0) AS dept_total_units,
                CASE 
                    WHEN SUM(psd.total_qty) > 0 THEN 
                        ROUND((SUM(psd.total_seconds) / SUM(psd.total_qty))::numeric, 1)
                    ELSE 0 
                END AS avg_secs
            FROM 
                departments d
            LEFT JOIN 
                per_sku_dept psd ON d.department = psd.department
            GROUP BY 
                d.department
        )
        SELECT 
            department AS "Department",
            sku_count AS "SKUs Count",
            avg_secs AS "Avg Seconds Per Unit",
            CONCAT(
                FLOOR(avg_secs / 60)::int, 'm ',
                ROUND(avg_secs % 60, 0), 's'
            ) AS "Avg Time Per Unit",
            ROUND((dept_total_seconds / 3600.0)::numeric, 1) AS "Total Dept Time Hours",
            ROUND((dept_total_seconds / NULLIF(sku_count, 0) / 3600.0)::numeric, 1) AS "Avg Dept Time Per SKU Hours",
            dept_total_units AS "Total Units"
        FROM dept_summary

        UNION ALL

        SELECT 
            'OVERALL',
            (SELECT COUNT(*) FROM all_target_sku_ids)::bigint,
            ROUND(SUM(avg_secs)::numeric, 1),
            CONCAT(
                FLOOR(SUM(avg_secs)::numeric / 60)::int, 'm ',
                ROUND(SUM(avg_secs)::numeric % 60, 0), 's'
            ),
            ROUND((SUM(dept_total_seconds) / 3600.0)::numeric, 1),
            ROUND((SUM(dept_total_seconds) / NULLIF((SELECT COUNT(*) FROM all_target_sku_ids), 0) / 3600.0)::numeric, 1),
            SUM(dept_total_units)
        FROM dept_summary
        """
        q3_res = db.session.execute(text(q3_sql), params).fetchall()
        
        department_time = []
        for row in q3_res:
            department_time.append({
                "department": row[0],
                "skus_count": int(row[1]) if row[1] is not None else 0,
                "avg_seconds_per_unit": float(row[2]) if row[2] is not None else 0.0,
                "avg_time_per_unit": row[3],
                "total_dept_hours": float(row[4]) if row[4] is not None else 0.0,
                "avg_dept_hours_per_sku": float(row[5]) if row[5] is not None else 0.0,
                "total_units": float(row[6]) if row[6] is not None else 0.0,
            })

        # Re-sort to match expected ordering (Embroidery, Stitching, HandLadies, OVERALL)
        def sort_dept(d):
            mapping = {'Embroidery': 1, 'Stitching': 2, 'HandLadies': 3, 'OVERALL': 4}
            return mapping.get(d['department'], 5)
            
        department_time.sort(key=sort_dept)

        # Query 4: BOM Variance
        q4_sql = """
        WITH target_skus AS (
            SELECT DISTINCT 
                ticket_id,
                sku_id
            FROM 
                ticket_skus
            WHERE 
                (
                    sent_qty_added_at >= :from_date
                    AND sent_qty_added_at <= :to_date
                ) OR (
                    completion_qty_added_at >= :from_date
                    AND completion_qty_added_at <= :to_date
                )
        ),
        all_target_sku_ids AS (
            SELECT DISTINCT sku_id FROM target_skus
        ),
        component_variance AS (
            SELECT 
                p_parent.sku AS parent_sku,
                l.sku_id,
                ROUND(
                    (
                        (COALESCE(mil.actual_consumption, 0) - (dm.planned_qty * bm.qty_per_unit)) 
                        / NULLIF(dm.planned_qty * bm.qty_per_unit, 0)
                        * 100
                    )::numeric, 
                    2
                ) AS variance_pct
            FROM 
                mfg_plan_ticket_links l
            JOIN 
                target_skus ts ON l.ticket_id = ts.ticket_id AND l.sku_id = ts.sku_id
            JOIN 
                products p_parent ON l.sku_id = p_parent.id
            LEFT JOIN 
                dispatch_manifest dm ON dm.dispatch_id = l.daily_plan_id AND dm.product_id = l.sku_id
            LEFT JOIN 
                bom_materials bm ON bm.parent_id = l.sku_id
            LEFT JOIN 
                material_issue_line mil ON mil.manifest_id = dm.id AND mil.component_id = bm.component_id
            WHERE 
                dm.planned_qty IS NOT NULL 
                AND bm.qty_per_unit IS NOT NULL
                AND (dm.planned_qty * bm.qty_per_unit) > 0
        ),
        sku_avg_variance AS (
            SELECT 
                parent_sku,
                sku_id,
                ROUND(AVG(variance_pct)::numeric, 2) AS avg_variance_pct
            FROM 
                component_variance
            GROUP BY 
                parent_sku, sku_id
        )
        SELECT 
            (SELECT COUNT(*) FROM all_target_sku_ids) AS total_skus,
            (SELECT COUNT(*) FROM sku_avg_variance) AS skus_with_bom,
            (SELECT COUNT(*) FROM all_target_sku_ids WHERE sku_id NOT IN (SELECT sku_id FROM sku_avg_variance)) AS skus_without_bom,
            COUNT(CASE WHEN avg_variance_pct > 0 THEN 1 END) AS count_excess,
            ROUND(AVG(CASE WHEN avg_variance_pct > 0 THEN avg_variance_pct END)::numeric, 2) AS avg_excess_pct,
            COUNT(CASE WHEN avg_variance_pct < 0 THEN 1 END) AS count_savings,
            ROUND(AVG(CASE WHEN avg_variance_pct < 0 THEN avg_variance_pct END)::numeric, 2) AS avg_savings_pct,
            COUNT(CASE WHEN avg_variance_pct = 0 THEN 1 END) AS count_perfect
        FROM 
            sku_avg_variance;
        """
        q4_res = db.session.execute(text(q4_sql), params).fetchone()
        
        bom_variance = {
            "total_skus": int(q4_res[0]) if q4_res and q4_res[0] is not None else 0,
            "skus_with_bom": int(q4_res[1]) if q4_res and q4_res[1] is not None else 0,
            "skus_without_bom": int(q4_res[2]) if q4_res and q4_res[2] is not None else 0,
            "positive_variance": {
                "count": int(q4_res[3]) if q4_res and q4_res[3] is not None else 0,
                "avg_pct": float(q4_res[4]) if q4_res and q4_res[4] is not None else 0.0
            },
            "negative_variance": {
                "count": int(q4_res[5]) if q4_res and q4_res[5] is not None else 0,
                "avg_pct": float(q4_res[6]) if q4_res and q4_res[6] is not None else 0.0
            },
            "perfect_match": int(q4_res[7]) if q4_res and q4_res[7] is not None else 0,
        }

        data = {
            "summary": {
                "total_skus": total_skus,
                "total_qty": total_qty,
                "date_range": { "from": from_date_str, "to": to_date_str }
            },
            "sla_pipeline": {
                "avg_rm_to_vinculum_hours": avg_pipeline_hours
            },
            "department_time": department_time,
            "bom_variance": bom_variance
        }

        return APIResponse.respond(data, 200)

    except Exception as e:
        import traceback
        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)


@Production_SLA_Routes.route("/sku-details", methods=["GET"], strict_slashes=False)
@check_jwt
@role_required([1, 2, 3, 5, 7])
def get_sla_sku_details(user_id, user_role):
    try:
        from_date_str = request.args.get("from_date")
        to_date_str = request.args.get("to_date")
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 50))

        if not from_date_str or not to_date_str:
            return APIResponse.respond({"error": "from_date and to_date are required"}, 400)

        offset = (page - 1) * limit

        from_dt_str = f"{from_date_str} 00:00:00+05:30"
        to_dt_str = f"{to_date_str} 23:59:59+05:30"

        params = {
            "from_date": from_dt_str,
            "to_date": to_dt_str,
            "limit": limit,
            "offset": offset
        }

        q5_sql = """
        WITH target_skus AS (
            SELECT DISTINCT 
                ts.ticket_id,
                ts.sku_id,
                ts.qty,
                ts.completion_qty_added_at,
                t.project_name
            FROM 
                ticket_skus ts
            JOIN 
                tickets t ON ts.ticket_id = t.project_id
            WHERE 
                (
                    ts.sent_qty_added_at >= :from_date
                    AND ts.sent_qty_added_at <= :to_date
                ) OR (
                    ts.completion_qty_added_at >= :from_date
                    AND ts.completion_qty_added_at <= :to_date
                )
        ),
        sku_times AS (
            SELECT 
                pt.sku_id,
                SUM(COALESCE(ses.total_seconds, 0))::numeric / NULLIF(SUM(pt.assigned_qty), 0) AS seconds_per_unit
            FROM 
                production_tasks pt
            JOIN 
                task_sessions ses ON ses.task_id = pt.id
            JOIN 
                mfg_plan_ticket_links l ON pt.mfg_link_id = l.id
            JOIN 
                target_skus ts ON l.ticket_id = ts.ticket_id AND l.sku_id = ts.sku_id
            WHERE 
                pt.assigned_qty > 0
            GROUP BY 
                pt.sku_id
        ),
        component_variance AS (
            SELECT 
                l.sku_id,
                ROUND(
                    (
                        (COALESCE(mil.actual_consumption, 0) - (dm.planned_qty * bm.qty_per_unit)) 
                        / NULLIF(dm.planned_qty * bm.qty_per_unit, 0)
                        * 100
                    )::numeric, 
                    2
                ) AS variance_pct
            FROM 
                mfg_plan_ticket_links l
            JOIN 
                target_skus ts ON l.ticket_id = ts.ticket_id AND l.sku_id = ts.sku_id
            LEFT JOIN 
                dispatch_manifest dm ON dm.dispatch_id = l.daily_plan_id AND dm.product_id = l.sku_id
            LEFT JOIN 
                bom_materials bm ON bm.parent_id = l.sku_id
            LEFT JOIN 
                material_issue_line mil ON mil.manifest_id = dm.id AND mil.component_id = bm.component_id
            WHERE 
                dm.planned_qty IS NOT NULL 
                AND bm.qty_per_unit IS NOT NULL
                AND (dm.planned_qty * bm.qty_per_unit) > 0
        ),
        sku_variance AS (
            SELECT 
                sku_id,
                ROUND(AVG(variance_pct)::numeric, 2) AS avg_variance_pct
            FROM 
                component_variance
            GROUP BY 
                sku_id
        )
        SELECT 
            p.sku,
            p.name,
            ts.ticket_id,
            ts.project_name,
            ts.qty,
            ts.completion_qty_added_at,
            st.seconds_per_unit,
            sv.avg_variance_pct,
            COUNT(*) OVER() AS full_count
        FROM 
            target_skus ts
        JOIN 
            products p ON ts.sku_id = p.id
        LEFT JOIN 
            sku_times st ON ts.sku_id = st.sku_id
        LEFT JOIN 
            sku_variance sv ON ts.sku_id = sv.sku_id
        ORDER BY 
            ts.completion_qty_added_at DESC NULLS LAST
        LIMIT :limit OFFSET :offset;
        """
        q5_res = db.session.execute(text(q5_sql), params).fetchall()
        
        sku_details = []
        full_count = 0
        
        for row in q5_res:
            sku_details.append({
                "sku": row[0],
                "product_name": row[1],
                "ticket_id": row[2],
                "ticket_name": row[3],
                "qty": row[4],
                "completion_date": row[5].isoformat() if row[5] else None,
                "avg_seconds_per_unit": float(row[6]) if row[6] is not None else 0.0,
                "bom_variance_pct": float(row[7]) if row[7] is not None else 0.0,
            })
            if full_count == 0 and len(row) > 8 and row[8] is not None:
                full_count = int(row[8])

        data = {
            "data": sku_details,
            "meta": {
                "total": full_count,
                "page": page,
                "limit": limit,
                "total_pages": math.ceil(full_count / limit) if limit else 1
            }
        }

        return APIResponse.respond(data, 200)

    except Exception as e:
        import traceback
        traceback.print_exc()
        return APIResponse.respond({"error": str(e)}, 500)
