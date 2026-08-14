import os
from core.server import app
from core import db
from core.models.Worker.ProductionDailyPlan import ProductionDispatch, DispatchManifest, MaterialIssueLine
from sqlalchemy import or_

def test():
    dispatches = (
        db.session.query(ProductionDispatch)
        .join(DispatchManifest, DispatchManifest.dispatch_id == ProductionDispatch.id)
        .join(MaterialIssueLine, MaterialIssueLine.manifest_id == DispatchManifest.id)
        .filter(
            or_(
                MaterialIssueLine.issued_qty > 0,
                MaterialIssueLine.extra_issued_qty > 0,
            )
        )
        .distinct()
        .order_by(ProductionDispatch.id.desc())
        .limit(5)
        .all()
    )
    result = []
    for dispatch in dispatches:
        component_map = {}
        for manifest in dispatch.manifest_items:
            for line in manifest.material_lines:
                total_issued = (line.issued_qty or 0) + (line.extra_issued_qty or 0)
                if total_issued <= 0:
                    continue

                comp = line.component
                cid = line.component_id
                if cid not in component_map:
                    component_map[cid] = {
                        "line_ids": [line.id],
                        "component_id": cid,
                        "component_sku": comp.sku if comp else "N/A",
                        "component_name": comp.name if comp else f"ID:{cid}",
                        "uom": comp.unit_of_measure if comp else "Nos",
                        "total_issued": 0.0,
                        "tally_issue_voucher_no": getattr(line, 'tally_issue_voucher_no', None),
                    }
                else:
                    component_map[cid]["line_ids"].append(line.id)

                component_map[cid]["total_issued"] += total_issued
                if getattr(line, 'tally_issue_voucher_no', None):
                    component_map[cid]["tally_issue_voucher_no"] = line.tally_issue_voucher_no

        if not component_map:
            continue

        result.append({
            "dispatch_id": dispatch.id,
            "components": list(component_map.values()),
        })
    print(f"Result count: {len(result)}")
    print(result[0] if result else 'No results')

with app.app_context():
    test()
