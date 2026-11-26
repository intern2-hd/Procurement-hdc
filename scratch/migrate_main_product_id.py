import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
conn.autocommit = True
cur = conn.cursor()

print("1. Adding main_product_id column to npd_tickets on live DB...")
cur.execute("""
    ALTER TABLE npd_tickets 
    ADD COLUMN IF NOT EXISTS main_product_id INTEGER REFERENCES products(id);
""")
print("Column added successfully.")

print("\n2. Backfilling main_product_id for existing tickets...")
cur.execute("SELECT id, project_name FROM npd_tickets ORDER BY id")
tickets = cur.fetchall()

for t in tickets:
    t_id = t[0]
    t_name = (t[1] or "").strip()
    # Find matching product
    cur.execute("""
        SELECT id, sku, name 
        FROM products 
        WHERE sku ILIKE %s OR sku ILIKE %s
        ORDER BY CASE WHEN sku ILIKE %s THEN 0 ELSE 1 END, id DESC
        LIMIT 1
    """, (t_name, f"%{t_name}%", t_name))
    p = cur.fetchone()
    if p:
        p_id, p_sku, p_name = p
        cur.execute("UPDATE npd_tickets SET main_product_id = %s WHERE id = %s", (p_id, t_id))
        print(f"  Ticket #{t_id} ('{t_name}') -> Set main_product_id = {p_id} ({p_sku})")
    else:
        print(f"  Ticket #{t_id} ('{t_name}') -> No SKU match")

# Verify Ticket 11
cur.execute("""
    SELECT t.id, t.project_name, t.main_product_id, p.sku, p.name 
    FROM npd_tickets t 
    LEFT JOIN products p ON t.main_product_id = p.id 
    WHERE t.id = 11
""")
print("\nTicket 11 verification:", cur.fetchone())

cur.close()
conn.close()
print("Migration completed successfully.")

