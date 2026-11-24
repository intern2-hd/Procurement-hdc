import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

ticket_id = 11

# 1. Fetch linked products
cur.execute("SELECT id, sku, name, type FROM products WHERE npd_ticket_id = %s", (ticket_id,))
linked_prods = cur.fetchall()
print(f"Linked products for ticket {ticket_id}: {[p[1] for p in linked_prods]}")

linked_ids = [p[0] for p in linked_prods]

# 2. Find which products are components of other linked products
cur.execute("""
    SELECT DISTINCT component_id 
    FROM bom_materials 
    WHERE parent_id = ANY(%s)
""", (linked_ids,))
child_component_ids_bm = {r[0] for r in cur.fetchall()}

cur.execute("""
    SELECT DISTINCT component_id 
    FROM product_bom 
    WHERE parent_id = ANY(%s)
""", (linked_ids,))
child_component_ids_pb = {r[0] for r in cur.fetchall()}

all_child_ids = child_component_ids_bm | child_component_ids_pb
print("Products that are children of other linked products:", all_child_ids)

# 3. Identify Root Parents
# A product is a Root Parent if it is NOT a child of another linked product
root_parents = [p for p in linked_prods if p[0] not in all_child_ids]
print("\nIdentified Root Parents:")
for rp in root_parents:
    print(f"  SKU: {rp[1]}, Name: {rp[2]}, Type: {rp[3]}")

# 4. Check BOM components of SET-0399
set_0399 = [p for p in root_parents if p[1] == 'SET-0399'][0]
cur.execute("""
    SELECT p_comp.sku, p_comp.name, p_comp.type, bm.qty_per_unit, bm.uom
    FROM bom_materials bm
    JOIN products p_comp ON bm.component_id = p_comp.id
    WHERE bm.parent_id = %s
""", (set_0399[0],))
print(f"\nDirect components of {set_0399[1]}:")
for c in cur.fetchall():
    print(f"  {c[0]} ({c[1]}) - {c[2]} - {c[3]} {c[4]}")

cur.close()
conn.close()

