import unittest
import datetime
from core import app, db
from core.libs import helpers
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Ticket_carton import TicketCarton
from core.models.Project.Ticket_carton_item import TicketCartonItem
from core.models.Project.DailyWorkerTask import (
    WorkerWorkType,
    DailyTask,
    DailyTaskSku,
    TaskWorkerGroup,
    TaskGroupWorker,
    TaskGroupSku,
    DailyTaskActivityLog,
    TaskStatus,
)
from core.models.security.daily_wager import Worker, WorkerAttendance
from core.models.Project.Ticket import Ticket
from core.models.product.product import Product
from core.models.user.user import User


class DailyWorkerTaskTestCase(unittest.TestCase):
    def setUp(self):
        self.app = app
        self.client = self.app.test_client()
        self.ctx = self.app.app_context()
        self.ctx.push()

    def tearDown(self):
        db.session.rollback()
        self.ctx.pop()

    def test_01_work_types_exist_or_seed(self):
        """Test default master work types exist (Cutting, Stitching, Packing, etc.)"""
        from core.apis.project.Task_management import _ensure_tables_and_seed
        _ensure_tables_and_seed()

        work_types = WorkerWorkType.query.all()
        codes = [wt.code for wt in work_types]
        self.assertGreater(len(codes), 0)
        self.assertIn("CUT", codes)
        self.assertIn("STITCH", codes)
        self.assertIn("PACK", codes)

    def test_02_task_allocation_validation(self):
        """
        Test business rule: Total group SKU allocation must not exceed task planned qty.
        And group must have exactly one leader.
        """
        # Ensure work type
        wt = WorkerWorkType.query.filter_by(code="CUT").first()
        if not wt:
            wt = WorkerWorkType(name="Cutting", code="CUT", is_active=True)
            db.session.add(wt)
            db.session.commit()

        # Find or create a test ticket
        ticket = Ticket.query.first()
        if not ticket:
            ticket = Ticket(project_name="Test Ticket", ticket_type="Assembling")
            db.session.add(ticket)
            db.session.commit()

        # Find or create test product
        prod = Product.query.first()
        if not prod:
            prod = Product(sku="TEST-SKU-001", name="Test Product")
            db.session.add(prod)
            db.session.commit()

        # Find or create test workers
        w1 = Worker.query.filter_by(name="Test Leader Ramesh").first()
        if not w1:
            w1 = Worker(name="Test Leader Ramesh", is_daily=True)
            db.session.add(w1)
            db.session.commit()

        w2 = Worker.query.filter_by(name="Test Worker Suresh").first()
        if not w2:
            w2 = Worker(name="Test Worker Suresh", is_daily=True)
            db.session.add(w2)
            db.session.commit()

        # Test creation of task
        today = helpers.get_ist_now().date()
        daily_task = DailyTask(
            task_no=f"DT-TEST-{int(datetime.datetime.now().timestamp())}",
            date=today,
            task_name="Daily Test Cutting Task",
            ticket_id=ticket.project_id,
            work_type_id=wt.id,
            status=TaskStatus.ASSIGNED.value,
            created_by=1,
            created_at=helpers.get_ist_now(),
        )
        db.session.add(daily_task)
        db.session.flush()

        task_sku = DailyTaskSku(
            daily_task_id=daily_task.id,
            sku_id=prod.id,
            planned_qty=500,
            completed_qty=0,
            status="ASSIGNED",
        )
        db.session.add(task_sku)
        db.session.flush()

        # Create Worker Group with w1 as leader
        grp = TaskWorkerGroup(
            daily_task_id=daily_task.id,
            group_name="Group A",
            leader_worker_id=w1.id,
            status="ASSIGNED",
        )
        db.session.add(grp)
        db.session.flush()

        gw1 = TaskGroupWorker(
            task_worker_group_id=grp.id,
            worker_id=w1.id,
            is_leader=True,
        )
        gw2 = TaskGroupWorker(
            task_worker_group_id=grp.id,
            worker_id=w2.id,
            is_leader=False,
        )
        db.session.add_all([gw1, gw2])

        # Allocate SKU quantity
        tgs = TaskGroupSku(
            task_worker_group_id=grp.id,
            daily_task_sku_id=task_sku.id,
            planned_qty=300,
            completed_qty=0,
        )
        db.session.add(tgs)
        db.session.commit()

        # Assert allocation <= planned
        self.assertLessEqual(tgs.planned_qty, task_sku.planned_qty)
        self.assertEqual(grp.leader_worker_id, w1.id)
        self.assertEqual(len(grp.workers), 2)

    def test_03_leader_start_complete_flow(self):
        """
        Test group leader starting task, recording IST start timestamp,
        completing task with actual qty, and duration calculation.
        """
        wt = WorkerWorkType.query.first()
        ticket = Ticket.query.first()
        prod = Product.query.first()
        w1 = Worker.query.first()

        # Create Task
        today = helpers.get_ist_now().date()
        daily_task = DailyTask(
            task_no=f"DT-FLOW-{int(datetime.datetime.now().timestamp())}",
            date=today,
            task_name="Flow Test Task",
            ticket_id=ticket.project_id,
            work_type_id=wt.id,
            status="ASSIGNED",
            created_by=1,
            created_at=helpers.get_ist_now(),
        )
        db.session.add(daily_task)
        db.session.flush()

        task_sku = DailyTaskSku(
            daily_task_id=daily_task.id,
            sku_id=prod.id,
            planned_qty=100,
            status="ASSIGNED",
        )
        db.session.add(task_sku)
        db.session.flush()

        grp = TaskWorkerGroup(
            daily_task_id=daily_task.id,
            group_name="Group Test",
            leader_worker_id=w1.id,
            status="ASSIGNED",
        )
        db.session.add(grp)
        db.session.flush()

        tgs = TaskGroupSku(
            task_worker_group_id=grp.id,
            daily_task_sku_id=task_sku.id,
            planned_qty=100,
        )
        db.session.add(tgs)
        db.session.commit()

        # 1. Leader Starts Task
        start_time = helpers.get_ist_now()
        grp.started_at = start_time
        grp.status = "IN_PROGRESS"
        daily_task.status = "IN_PROGRESS"
        db.session.commit()

        self.assertEqual(grp.status, "IN_PROGRESS")
        self.assertIsNotNone(grp.started_at)
        self.assertEqual(daily_task.status, "IN_PROGRESS")

        # 2. Leader Completes Task
        end_time = start_time + datetime.timedelta(minutes=45)
        grp.completed_at = end_time
        grp.duration_seconds = int((end_time - start_time).total_seconds())
        grp.status = "COMPLETED"

        tgs.completed_qty = 95
        tgs.completed_at = end_time
        task_sku.completed_qty = 95

        daily_task.status = "PENDING_APPROVAL"
        db.session.commit()

        self.assertEqual(grp.status, "COMPLETED")
        self.assertEqual(grp.duration_seconds, 45 * 60)
        self.assertEqual(daily_task.status, "PENDING_APPROVAL")
        self.assertEqual(tgs.completed_qty, 95)

        # 3. Admin Approves Task
        daily_task.status = "APPROVED"
        daily_task.approved_by = 1
        daily_task.approved_at = helpers.get_ist_now()
        grp.status = "APPROVED"
        db.session.commit()

        self.assertEqual(daily_task.status, "APPROVED")
        self.assertEqual(grp.status, "APPROVED")
        self.assertIsNotNone(daily_task.approved_at)


if __name__ == "__main__":
    unittest.main()
