import unittest
from datetime import date, timedelta
from core.server import app
from core import db
from core.models.procurement.po_delivery_monitoring import (
    PurchaseOrder,
    POLine,
    DeliverySchedule,
    FollowUpLog,
    AuditLog,
    get_ist_today,
)
from scripts.seed_po_delivery_monitoring import seed_data


class TestPOSplitLogic(unittest.TestCase):
    def setUp(self):
        self.app = app
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.client = app.test_client()
        seed_data()
        self.today = get_ist_today()

    def tearDown(self):
        self.ctx.pop()

    def test_split_sum_mismatch(self):
        """Validation: sum of new parts must equal pending qty exactly. Block if mismatch."""
        # Find the delayed schedule with pending qty 400 (SEP002, BND-0108, received_qty=0)
        sched = DeliverySchedule.query.filter_by(planned_qty=400, received_qty=0, revised=False).first()
        self.assertIsNotNone(sched)
        self.assertEqual(sched.compute_status(self.today)["pending_qty"], 400)

        # Try to allocate 300 instead of 400
        future_date1 = (self.today + timedelta(days=5)).strftime("%d-%m-%Y")
        payload = {
            "schedule_id": sched.id,
            "delay_reason": "Vendor capacity",
            "confirmed_by_vendor": "Sunil Sharma",
            "parts": [
                {"planned_qty": 300, "planned_dispatch_date": future_date1, "remarks": "Part 1"}
            ]
        }
        res = self.client.post("/procurement/monitoring/split", json=payload)
        self.assertEqual(res.status_code, 400)
        json_data = res.get_json()["data"]
        self.assertIn("does not equal pending quantity", json_data.get("message", ""))
        self.assertEqual(json_data.get("remaining_to_allocate"), 100)

    def test_split_past_date_rejected(self):
        """Validation: no past dates allowed."""
        sched = DeliverySchedule.query.filter_by(planned_qty=400, received_qty=0, revised=False).first()
        self.assertIsNotNone(sched)

        past_date = (self.today - timedelta(days=2)).strftime("%d-%m-%Y")
        payload = {
            "schedule_id": sched.id,
            "delay_reason": "Raw material",
            "confirmed_by_vendor": "Sunil Sharma",
            "parts": [
                {"planned_qty": 400, "planned_dispatch_date": past_date, "remarks": "Invalid past date"}
            ]
        }
        res = self.client.post("/procurement/monitoring/split", json=payload)
        self.assertEqual(res.status_code, 400)
        json_data = res.get_json()["data"]
        self.assertIn("cannot be in the past", json_data.get("message", ""))

    def test_split_success_and_resplit(self):
        """Validation: successful split marks original revised=True, creates children, and allows re-splitting a child."""
        sched = DeliverySchedule.query.filter_by(planned_qty=400, received_qty=0, revised=False).first()
        self.assertIsNotNone(sched)
        original_sched_id = sched.id

        date1 = (self.today + timedelta(days=5)).strftime("%d-%m-%Y")
        date2 = (self.today + timedelta(days=12)).strftime("%d-%m-%Y")
        payload = {
            "schedule_id": original_sched_id,
            "delay_reason": "Production delay",
            "confirmed_by_vendor": "Rajesh Kumar",
            "parts": [
                {"planned_qty": 250, "planned_dispatch_date": date1, "remarks": "Lot 1"},
                {"planned_qty": 150, "planned_dispatch_date": date2, "remarks": "Lot 2"},
            ]
        }
        res = self.client.post("/procurement/monitoring/split", json=payload)
        self.assertEqual(res.status_code, 201)

        # Verify original schedule is now revised=True
        updated_orig = db.session.get(DeliverySchedule, original_sched_id)
        self.assertTrue(updated_orig.revised)

        # Verify child parts were created
        children = DeliverySchedule.query.filter_by(parent_id=original_sched_id).all()
        self.assertEqual(len(children), 2)
        self.assertEqual(sum(c.planned_qty for c in children), 400)

        # RE-SPLIT: Vendor misses again on Child 1 (250 pcs), re-split Child 1 into 100 + 150
        child_to_resplit = [c for c in children if c.planned_qty == 250][0]
        date3 = (self.today + timedelta(days=7)).strftime("%d-%m-%Y")
        date4 = (self.today + timedelta(days=15)).strftime("%d-%m-%Y")
        resplit_payload = {
            "schedule_id": child_to_resplit.id,
            "delay_reason": "Transport",
            "confirmed_by_vendor": "Rajesh Kumar",
            "parts": [
                {"planned_qty": 100, "planned_dispatch_date": date3, "remarks": "Resplit part A"},
                {"planned_qty": 150, "planned_dispatch_date": date4, "remarks": "Resplit part B"},
            ]
        }
        res2 = self.client.post("/procurement/monitoring/split", json=resplit_payload)
        self.assertEqual(res2.status_code, 201)

        # Verify child_to_resplit is revised
        updated_child = db.session.get(DeliverySchedule, child_to_resplit.id)
        self.assertTrue(updated_child.revised)

        # Grandchildren
        grandchildren = DeliverySchedule.query.filter_by(parent_id=child_to_resplit.id).all()
        self.assertEqual(len(grandchildren), 2)
        self.assertEqual(sum(g.planned_qty for g in grandchildren), 250)

    def test_partial_receipt_leaves_balance_pending(self):
        """Validation: Partial receipt keeps the balance pending automatically."""
        # PO SEP001, CLP-0222 (planned 300)
        sched = DeliverySchedule.query.filter_by(planned_qty=300, received_qty=0, revised=False).first()
        self.assertIsNotNone(sched)
        self.assertEqual(sched.received_qty, 0)
        self.assertEqual(sched.compute_status(self.today)["pending_qty"], 300)

        # Receive 120 pcs
        receipt_payload = {
            "schedule_id": sched.id,
            "received_qty": 120,
            "receiving_date": self.today.strftime("%d-%m-%Y"),
        }
        res = self.client.post("/procurement/monitoring/receive", json=receipt_payload)
        self.assertEqual(res.status_code, 200)

        updated_sched = db.session.get(DeliverySchedule, sched.id)
        self.assertEqual(updated_sched.received_qty, 120)
        status_info = updated_sched.compute_status(self.today)
        self.assertEqual(status_info["status"], "Partially Received")
        self.assertEqual(status_info["pending_qty"], 180)  # 300 - 120 = 180 pending balance!


if __name__ == "__main__":
    unittest.main()
