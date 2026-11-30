import os
import sys
from dotenv import load_dotenv

load_dotenv(os.path.abspath('server/.env'), override=True)
os.environ['PG_HOST'] = 'aws-1-ap-south-1.pooler.supabase.com'
os.environ['PG_USER'] = 'postgres.uyfrpqqmvqrszfwugbcs'
os.environ['PG_PASSWORD'] = '5hw9qPorfOW20axl'

sys.path.insert(0, os.path.abspath('server'))
from core.server import app

with app.app_context(), app.test_request_context():
    from core.apis.project.NPD_ticket import get_npd_skus_supply_chain_status
    fn = get_npd_skus_supply_chain_status.__wrapped__.__wrapped__
    resp = fn(1, 1, 11)
    json_res = resp[0].get_json() if isinstance(resp, tuple) else resp.get_json()
    data = json_res['data']
    print('Summary:', data['summary'])
    print('Main items count:', len(data['items']))
    for p in data['items']:
        print('  Parent:', p['sku'], '| bom_components:', [c['sku'] for c in p.get('bom_components', [])], '| packaging:', [pk['sku'] + ':' + pk['name'] for pk in p.get('packaging_materials', [])])
    print('Top-level packaging_items:')
    for pk in data.get('packaging_items', []):
        print(' ', pk['sku'], '|', pk['name'], '| PR:', pk.get('latest_pr_id'), '| Stock:', pk.get('available_stock'), '| Source:', pk.get('source'))
