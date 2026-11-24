import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

cur.execute("SELECT id, project_name, status, collection FROM npd_tickets ORDER BY id")
tickets = cur.fetchall()
print(f"Total tickets: {len(tickets)}")
for t in tickets:
    # Try to find matching SKU in products
    cur.execute("SELECT id, sku, name, type FROM products WHERE sku ILIKE %s LIMIT 1", (f"%{t[1].strip()}%",))
    prod = cur.fetchone()
    print(f"Ticket #{t[0]}: Name='{t[1]}' -> Matched Product: {prod[1] if prod else 'None'} (ID: {prod[0] if prod else 'None'})")

cur.close()
conn.close()

