import os
import psycopg2

uri = "postgresql://postgres.uyfrpqqmvqrszfwugbcs:5hw9qPorfOW20axl@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require"
conn = psycopg2.connect(uri)
cur = conn.cursor()

ticket_id = 11

# Fetch ticket
cur.execute("SELECT id, project_name, main_product_id FROM npd_tickets WHERE id = %s", (ticket_id,))
ticket = cur.fetchone()
print("Ticket:", ticket)

main_id = ticket[2]
cur.execute("SELECT id, sku, name, type FROM products WHERE id = %s", (main_id,))
main_prod = cur.fetchone()
print("Main Product:", main_prod)

# Fetch direct components of main product from bom_materials
cur.execute("""
    SELECT p_comp.id, p_comp.sku, p_comp.name, p_comp.type, p_comp.available_stock, p_comp.unit_of_measure, bm.qty_per_unit, bm.uom
    FROM bom_materials bm
    JOIN products p_comp ON bm.component_id = p_comp.id
    WHERE bm.parent_id = %s
    ORDER BY p_comp.type, p_comp.sku
""", (main_id,))
components = cur.fetchall()
print(f"\nBOM Components of {main_prod[1]} ({len(components)} items):")
for c in components:
    print(f"  {c[1]} - {c[2]} [{c[3]}] - Ratio: {c[6]} {c[7]} - Stock: {c[4]}")
    # Check if this component has sub-components
    cur.execute("""
        SELECT p_sub.sku, p_sub.name, p_sub.type, bm_sub.qty_per_unit, bm_sub.uom
        FROM bom_materials bm_sub
        JOIN products p_sub ON bm_sub.component_id = p_sub.id
        WHERE bm_sub.parent_id = %s
    """, (c[0],))
    sub_comps = cur.fetchall()
    if sub_comps:
        print(f"    Sub-components of {c[1]} ({len(sub_comps)} items):")
        for sc in sub_comps:
            print(f"      -> {sc[0]} - {sc[1]} [{sc[2]}] - {sc[3]} {sc[4]}")

cur.close()
conn.close()

