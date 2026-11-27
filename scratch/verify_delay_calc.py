import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()
cur.execute("""
    SELECT t.id, t.project_name, COALESCE(t.revised_deadline, t.deadline) as target,
           tk.id, tk.stage_order, tk.task_details, tk.task_type, tk.deadline, tk.revised_deadline, tk.status
    FROM npd_tickets t
    JOIN npd_tasks tk ON tk.npd_ticket_id = t.id
    WHERE t.status NOT IN ('Completed', 'Rejected') AND tk.status != 'Completed'
""")
rows = cur.fetchall()
by_ticket = {}
for r in rows:
    by_ticket.setdefault(r[0], {'name': r[1], 'target': r[2], 'tasks': []})['tasks'].append(r[3:])
for tid, info in sorted(by_ticket.items()):
    target = info['target']
    rev_ext = [(tk[5], tk) for tk in info['tasks'] if tk[5] and tk[5] > target]
    dl_ext = [(tk[4], tk) for tk in info['tasks'] if not (tk[5] and tk[5] > target) and tk[4] and tk[4] > target and 'market' not in (tk[3] or '').lower()]
    ext = rev_ext if rev_ext else dl_ext
    if ext:
        max_d, drv = max(ext, key=lambda x: x[0])
        tname = info['name']
        print(f"Ticket #{tid} ({tname}) Target={target} -> Max={max_d} | Delayed by {(max_d - target).days}d | Driving Task #{drv[1]}: {drv[2]} ({drv[6]})")
cur.close()
conn.close()

