import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from datetime import date, datetime
from core import app, db
from core.models.procurement.po_delivery_monitoring import (
    PurchaseOrder,
    POLine,
    DeliverySchedule,
    FollowUpLog,
    PaymentTimeline,
    AuditLog,
    DataIssueLog,
)


def seed_data():
    with app.app_context():
        # Clear existing demo monitoring data
        DeliverySchedule.query.delete()
        FollowUpLog.query.delete()
        PaymentTimeline.query.delete()
        POLine.query.delete()
        PurchaseOrder.query.delete()
        AuditLog.query.delete()
        DataIssueLog.query.delete()
        db.session.commit()

        # 1. PO: SEP001 (vendor shiva)
        po1 = PurchaseOrder(
            po_number="SEP001",
            mr_id="MR 1234",
            vendor="shiva",
            po_date=date(2026, 9, 15),
            total_promised_qty=1500,
            payment_terms="30% Advance, 70% Against Receipt (Net 15)",
        )
        db.session.add(po1)
        db.session.flush()

        # Line 1: CLP-0203 | promised 500 | 30-09-2026 | received 400 on 02-10-2026 | later 100 received on 04-10-2026
        line1 = POLine(
            po_number="SEP001",
            sku="CLP-0203",
            promised_qty=500,
            original_promised_dispatch_date=date(2026, 9, 30),
        )
        db.session.add(line1)
        db.session.flush()

        # Line 1 was fulfilled in two partial deliveries
        sched1_part1 = DeliverySchedule(
            po_line_id=line1.id,
            part_no=1,
            planned_qty=400,
            planned_dispatch_date=date(2026, 9, 30),
            dispatch_qty=400,
            actual_dispatch_date=date(2026, 10, 1),
            awb="DEL-SHV-9011",
            receiving_date=date(2026, 10, 2),
            received_qty=400,
            status="Completed",
            remarks="First lot received intact at Ahmedabad WH",
            created_by="system_seed",
        )
        sched1_part2 = DeliverySchedule(
            po_line_id=line1.id,
            part_no=2,
            planned_qty=100,
            planned_dispatch_date=date(2026, 10, 3),
            dispatch_qty=100,
            actual_dispatch_date=date(2026, 10, 3),
            awb="DEL-SHV-9045",
            receiving_date=date(2026, 10, 4),
            received_qty=100,
            status="Completed",
            remarks="Balance 100 received on 04-10-2026",
            created_by="system_seed",
        )
        db.session.add_all([sched1_part1, sched1_part2])

        # Line 2: CLP-0203 | promised 700 | 15-10-2026 | dispatched 500, 200 pending
        line2 = POLine(
            po_number="SEP001",
            sku="CLP-0203",
            promised_qty=700,
            original_promised_dispatch_date=date(2026, 10, 15),
        )
        db.session.add(line2)
        db.session.flush()

        sched2_part1 = DeliverySchedule(
            po_line_id=line2.id,
            part_no=1,
            planned_qty=500,
            planned_dispatch_date=date(2026, 10, 15),
            dispatch_qty=500,
            actual_dispatch_date=date(2026, 10, 12),
            awb="BLUEDART-889021",
            received_qty=0,
            status="In Transit",
            remarks="Dispatched 500 units ahead of schedule; in transit",
            created_by="executive_priya",
        )
        sched2_part2 = DeliverySchedule(
            po_line_id=line2.id,
            part_no=2,
            planned_qty=200,
            planned_dispatch_date=date(2026, 10, 22),
            dispatch_qty=0,
            received_qty=0,
            status="Pending",
            remarks="200 pending lot, agreed dispatch date 22-10-2026",
            created_by="executive_priya",
        )
        db.session.add_all([sched2_part1, sched2_part2])

        # Follow up log for Line 2
        flog2 = FollowUpLog(
            po_line_id=line2.id,
            followed_up_by="Priya Patel",
            follow_up_date=datetime(2026, 10, 11, 11, 30),
            vendor_contact="Rajesh (+91 98250 12345)",
            vendor_response="500 pcs dispatched via BlueDart. Remaining 200 pcs will be shipped on 22-10 due to carton finishing.",
            next_follow_up_date=date(2026, 10, 20),
        )
        db.session.add(flog2)

        # Line 3: CLP-0222 | promised 300 | 30-10-2026 | nothing dispatched yet
        line3 = POLine(
            po_number="SEP001",
            sku="CLP-0222",
            promised_qty=300,
            original_promised_dispatch_date=date(2026, 10, 30),
        )
        db.session.add(line3)
        db.session.flush()

        sched3 = DeliverySchedule(
            po_line_id=line3.id,
            part_no=1,
            planned_qty=300,
            planned_dispatch_date=date(2026, 10, 30),
            dispatch_qty=0,
            received_qty=0,
            status="Pending",
            remarks="Production under progress at vendor site",
            created_by="system_seed",
        )
        db.session.add(sched3)

        # Payments for PO SEP001
        pay1 = PaymentTimeline(
            po_number="SEP001",
            milestone="Advance (30%)",
            amount=45000.0,
            due_date=date(2026, 9, 16),
            paid_date=date(2026, 9, 16),
            status="Paid",
        )
        pay2 = PaymentTimeline(
            po_number="SEP001",
            milestone="On Dispatch (Part 1)",
            amount=35000.0,
            due_date=date(2026, 10, 14),
            paid_date=None,
            status="Pending",
        )
        pay3 = PaymentTimeline(
            po_number="SEP001",
            milestone="Final Receipt (Balance)",
            amount=70000.0,
            due_date=date(2026, 10, 31),
            paid_date=None,
            status="Pending",
        )
        db.session.add_all([pay1, pay2, pay3])

        # 2. Add an additional delayed line (PO SEP002) to demonstrate delay calculation & splitting
        po2 = PurchaseOrder(
            po_number="SEP002",
            mr_id="MR 1238",
            vendor="shiva",
            po_date=date(2026, 9, 20),
            total_promised_qty=400,
            payment_terms="Net 30 days",
        )
        db.session.add(po2)
        db.session.flush()

        line4 = POLine(
            po_number="SEP002",
            sku="BND-0108",
            promised_qty=400,
            original_promised_dispatch_date=date(2026, 10, 5),  # Past date!
        )
        db.session.add(line4)
        db.session.flush()

        sched4 = DeliverySchedule(
            po_line_id=line4.id,
            part_no=1,
            planned_qty=400,
            planned_dispatch_date=date(2026, 10, 5),
            dispatch_qty=0,
            received_qty=0,
            status="Delayed",
            remarks="Vendor had fabric dyeing delay",
            created_by="system_seed",
        )
        db.session.add(sched4)

        pay4 = PaymentTimeline(
            po_number="SEP002",
            milestone="Credit Days (Net 30)",
            amount=60000.0,
            due_date=date(2026, 10, 10),
            paid_date=None,
            status="Overdue",
        )
        db.session.add(pay4)

        # 3. Add initial Data Issues to showcase the Data Issues Panel
        issue1 = DataIssueLog(
            source="Legacy Sheet Import",
            row_number=14,
            raw_data={"MR": "1235", "PO": "SEP004", "Date": "31-09-2026", "SKU": "SCR-101"},
            issue_type="INVALID_DATE",
            description="31-09-2026 does not exist (September has 30 days). Row not ingested into active schedule.",
        )
        issue2 = DataIssueLog(
            source="Legacy Sheet Import",
            row_number=22,
            raw_data={"MR": "", "PO": "SEP005", "Date": "10/4/2026", "SKU": "CLP-044"},
            issue_type="AMBIGUOUS_DATE",
            description="Ambiguous date format '10/4/2026'. Strict dd-mm-yyyy required.",
        )
        issue3 = DataIssueLog(
            source="Manual Entry",
            row_number=None,
            raw_data={"PO": "SEP001", "DispatchQty": 600, "PendingQty": 200},
            issue_type="DISPATCH_EXCEEDS_PENDING",
            description="Dispatch qty 600 exceeded pending qty 200 on SKU CLP-0203.",
            resolved=True,
        )
        db.session.add_all([issue1, issue2, issue3])

        # Initial Audit log
        audit1 = AuditLog(
            entity_name="purchase_orders",
            entity_id="SEP001",
            action="CREATE",
            new_value={"po_number": "SEP001", "vendor": "shiva", "total_qty": 1500},
            user_id="admin@hairdrama.com",
        )
        db.session.add(audit1)

        db.session.commit()
        print("Seed data successfully inserted!")


if __name__ == "__main__":
    seed_data()
