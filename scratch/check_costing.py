import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

cur.execute("SELECT * FROM npd_ticket_costings WHERE npd_ticket_id = 11")
rows = cur.fetchall()
print("npd_ticket_costings for ticket 11:")
for r in rows:
    print(r)

cur.close()
conn.close()

