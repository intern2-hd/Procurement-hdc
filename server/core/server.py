from core import app, db
from core.libs import helpers
from flask import jsonify, request

# ==============================================================================
# 1. CORE MODEL REGISTRY (Imported FIRST to prevent Registry Errors)
# ==============================================================================
from core.models.user.user import User
from core.models.product.product import Product
from core.models.Project.Ticket import Ticket, TicketAttachment
from core.models.Project.Ticket_sku import TicketSku
from core.models.Project.Ticket_carton import TicketCarton
from core.models.Project.Ticket_carton_item import TicketCartonItem
from core.models.Project.Transfer import Transfer, TransferTicket
from core.models.Project.SubProject import SubProject
from core.models.app_settings import AppSettings

# Production & Worker Management Models
from core.models.Worker.ManufacturingPlan import (
    ManufacturingPlan,
    ManufacturingPlanItem,
)
from core.models.Worker.JobWorkPlan import (
    JobWorkPlan,
    JobWorkPlanItem,
)
from core.models.Worker.JobWorkGateReceipt import JobWorkGateReceipt
from core.models.Worker.JobWorkMaterialIssue import JobWorkMaterialIssue
from core.models.Worker.ManufacturingTicketLink import ManufacturingTicketLink
from core.models.Worker.ProductionTask import ProductionTask
from core.models.Worker.TaskSession import TaskSession
from core.models.Worker.ProductionRemarks import ProductionRemark
from core.models.Worker.Mra_mfg_plan import ManufacturingPlanMRA
from core.models.Worker.DailyProductionBatch import (
    DailyProductionPlan,
    RawMaterialIssueNote,
)
from core.models.Worker.ProductionDailyPlan import (
    ProductionDispatch,
    DispatchManifest,
    MaterialIssueLine,
)

# Procurement & Warehouse Models
from core.models.procurement.po_invoice import PoInvoice
from core.models.procurement.gate_entry_point import GateEntry
from core.models.procurement.payment import POAdvance, Payment
from core.models.procurement.QC_Batch import (
    QCBatch,
    QCBatchItem,
    QCWorkerStatus,
    QCWorkerSession,
    QCReview,
    QCReviewImage,
)
from core.models.procurement.porter import Porter, PorterReceipt
from core.models.procurement.service_invoice import ServiceInvoice
from core.models.warehouse.packing import PackingOrder, PackingOrderItem
from core.models.warehouse.cycle_count import (
    ProductBinStock,
    CycleCountBatch,
    CycleCountBatchItem,
)


# Other Project & Integration Models
from core.models.Project.Notification_ticket import TicketNotification
from core.models.Project.States import State
from core.models.Project.Social_Ticket import SocialTicket, SocialTicketRemark
from core.models.Project.Export_Order import ExportOrderFile, ExportOrderFileItem
from core.models.Project.Blinkit_file import BlinkitFile, BlinkitFileItem
from core.models.Project.Blinkit_Vinculum import VinculumInvoice, VinculumInvoiceData
from core.models.Project.Amazon_file import AmazonFBAFile, AmazonFBAFileItem
from core.models.Project.Eway_bill import EWayBill, EWayBillData
from core.models.Project.Pmn_file import PmnFile, PmnFileItem
from core.models.Project.Hamleys_file import HamleysFile, HamleysFileItem
from core.models.Project.HamleysStores import HamleysStore
from core.models.Project.Hamleys_Vinculam import (
    HamleysVinculumInvoice,
    HamleysVinculumInvoiceData,
)
from core.models.Project.Hamleys_eway_bill import HamleysEWayBill, HamleysEWayBillData
from core.models.Project.Swiggy_file import SwiggyPOFile, SwiggyPOItem
from core.models.Project.MyntraSjit_file import (
    MyntraSjitFile,
    MyntraSjitFileItem,
    MyntraSjitCartonLabel,
)
from core.models.Project.SwiggyVinculumInvoice import SwiggyVinculumInvoice
from core.models.Project.Swiggy_eway_bill import SwiggyEWayBill, SwiggyEWayBillData
from core.models.Project.NPD_ticket import (
    NPDTicket,
    NPDTicketImage,
    NPDTask,
    NPDTaskRemark,
)
from core.models.Project.Creative_Brief import CreativeBrief
from core.models.Project.NPD_costing import NPDCosting
from core.models.Project.NPD_margin_calculator import NPDMarginCalculator
from core.models.Project.Master_calculator_template import MasterCalculatorTemplate
from core.models.Project.NPD_task_template import NPDTaskTemplate
from core.models.Project.NPD_project import NPDProject

# Planner Models
from core.models.planner.beauty_planner import (
    PlannerDrop,
    PlannerComponentReceipt,
    PlannerBundleDispatch,
)

# Product & BOM Models
from core.models.product.BOMMaterial import BOMMaterial
from core.models.product.bom_history import BOMHistory
from core.models.product.stock_adjustment_history import StockAdjustmentHistory


# new production Qc part added/
from core.models.Worker.ProductionQc import ProductionQc, ProductionQcLine

# Daily Worker Task Allocation Models
from core.models.Project.DailyWorkerTask import (
    WorkerWorkType,
    DailyTask,
    DailyTaskSku,
    TaskWorkerGroup,
    TaskGroupWorker,
    TaskGroupSku,
    DailyTaskActivityLog,
)


# ==============================================================================
# 2. API ROUTES & BLUEPRINTS (Imported SECOND so they find registered models)
# ==============================================================================
from core.apis import ALL_API_ROUTES
from core.apis.backup import backup_resources

# Register all routes
for blueprint, url_prefix in ALL_API_ROUTES:
    app.register_blueprint(blueprint, url_prefix=url_prefix)

# ==============================================================================
# 3. APP CONFIGURATION & ROUTES
# ==============================================================================

import time
import os
import psutil

process = psutil.Process(os.getpid())


@app.before_request
def before_request_logging():
    request.start_time = time.time()
    request.start_mem = process.memory_info().rss / 1024 / 1024
    # We no longer print 'Before' to avoid spamming the logs.


@app.after_request
def after_request_logging(response):
    if hasattr(request, "start_time"):
        duration = time.time() - request.start_time
    else:
        duration = 0

    end_mem = process.memory_info().rss / 1024 / 1024
    start_mem = getattr(request, "start_mem", end_mem)
    mem_delta = end_mem - start_mem

    # ONLY log if it took longer than 1.5 seconds OR consumed more than 5 MB of memory
    if duration >= 1.5 or mem_delta >= 5.0:
        print(
            f"[BOTTLENECK DETECTED] {request.method} {request.path} | Duration: {duration:.2f}s | Memory Added: +{mem_delta:.2f} MB (Total: {end_mem:.2f} MB)",
            flush=True,
        )

    return response


@app.route("/healthz", methods=["GET", "HEAD"])
def healthz():
    """Return a minimal liveness response for platform health probes."""
    return jsonify({"status": "healthy"}), 200


@app.route("/", methods=["GET"])
def ready():
    """Health check endpoint."""
    return jsonify(
        {
            "status": "ready",
            "time": helpers.get_ist_now(),
            "ip": f"{request.remote_addr}",
        }
    )


if __name__ == "__main__":
    # 🚨 CRUCIAL: Run the app using socketio.run() if you use WebSockets
    # For now, using standard app.run for debugging.
    print("Starting Flask server with SocketIO enabled...")
    app.run(
        host="0.0.0.0",
        port=8000,
        debug=app.config.get("DEBUG", True),
    )
