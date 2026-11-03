import os
import sys

# Ensure server root is in python path
current_dir = os.path.dirname(os.path.abspath(__file__))
parent_dir = os.path.dirname(current_dir)
if parent_dir not in sys.path:
    sys.path.insert(0, parent_dir)

from core.server import app
from core.apis.procurement.po_delivery_monitoring import sync_open_pos_to_deliveries_core

if __name__ == "__main__":
    print("================================================================================")
    print("  PO TRACKER SYNC SCRIPT: Sync Open & Overdue POs to Active Deliveries")
    print("  Filtered to MR Types: Raw Material, Finished Goods, Job Work, Packaging Material")
    print("================================================================================")
    
    with app.app_context():
        result = sync_open_pos_to_deliveries_core(actor="CLI Script (Dev)")
        print("\n--- Sync Execution Summary ---")
        print(f"Message: {result.get('message')}")
        print(f"Synced POs Count: {result.get('synced_pos_count')}")
        print(f"Created SKU Timeline Milestones: {result.get('created_timelines_count')}")
        print(f"Skipped POs (Already had timelines): {result.get('skipped_pos_count')}")
        if result.get("synced_pos"):
            print(f"First 10 Synced POs: {result.get('synced_pos')[:10]}")
        print("================================================================================")
        print("Done!")
