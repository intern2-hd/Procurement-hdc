import os
import sys

# Force live DB for testing
os.environ["PG_HOST"] = "aws-1-ap-south-1.pooler.supabase.com"
os.environ["PG_USER"] = "postgres.uyfrpqqmvqrszfwugbcs"
os.environ["PG_PASSWORD"] = "5hw9qPorfOW20axl"

sys.path.insert(0, os.path.abspath('server'))

from core.server import app
with app.app_context(), app.test_request_context():
    from core.apis.project.NPD_ticket import get_npd_skus_supply_chain_status
    fn = get_npd_skus_supply_chain_status.__wrapped__.__wrapped__
    resp = fn(1, 1, 11)
    
    if isinstance(resp, tuple):
        json_data = resp[0].get_json()
    else:
        json_data = resp.get_json()
    
    payload = json_data.get('data', json_data)
    print("Payload keys:", payload.keys())
    items = payload.get('items', [])
    print(f"Items count: {len(items)}")
    for it in items:
        print(f"Parent: {it.get('sku')} - Name: {it.get('name')} - BOM count: {len(it.get('bom_components', []))}")
        for c in it.get('bom_components', []):
            sub_count = len(c.get('bom_components', []))
            print(f"  -> Comp: {c.get('sku')} ({c.get('name')}) [Sub-BOM: {sub_count}]")
            for sc in c.get('bom_components', []):
                print(f"       * Sub: {sc.get('sku')} ({sc.get('name')})")
