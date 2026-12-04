from core.apis.procurement.amount_bifurcation import amount_bifurcation_resources
from core.apis.procurement.extra_charges_bifurcation import (
    extra_charges_bifurcation_resources,
)
from core.apis.procurement.invoice import invoice_resources
from core.apis.procurement.mr import mr_resources
from core.apis.procurement.mr_department import mr_department_resources
from core.apis.procurement.mr_location import mr_location_resources
from core.apis.procurement.mr_reason import mr_reason_resources
from core.apis.procurement.mr_type import mr_type_resources
from core.apis.procurement.sku_bifurcation import sku_bifurcation_resources
from core.apis.product.barcode import product_barcode_resources
from core.apis.product.category.category import product_category_resources
from core.apis.product.category.sub_category import product_sub_category_resources
from core.apis.product.classification import product_classification_resources
from core.apis.product.fabric import product_fabric_resources
from core.apis.product.hsn import hsn_resources
from core.apis.product.image import product_image_resources
from core.apis.product.product import product_resources
from core.apis.product.size import product_size_resources
from core.apis.product.tag import product_tag_resources
from core.apis.product.procurementType import procurement_type_resources
from core.apis.product.main_product_type import main_product_type_resources
from core.apis.user.role import user_role_resources
from core.apis.user.user import user_resources

from core.apis.product.barcode import product_barcode_resources
from core.apis.procurement.mr import mr_resources
from core.apis.procurement.mr_type import mr_type_resources
from core.apis.procurement.mr_reason import mr_reason_resources
from core.apis.procurement.mr_location import mr_location_resources
from core.apis.procurement.mr_department import mr_department_resources
from core.apis.procurement.sku_bifurcation import sku_bifurcation_resources
from core.apis.procurement.amount_bifurcation import amount_bifurcation_resources
from core.apis.procurement.mr_delivery_timeline import mr_delivery_timeline_resources
from core.apis.procurement.mr_payment_timeline import mr_payment_timeline_resources
from core.apis.procurement.extra_charges_bifurcation import (
    extra_charges_bifurcation_resources,
)
from core.apis.procurement.inventory import inventory_resources
from core.apis.procurement.rfq import rfq_resources
from core.apis.procurement.sku_rfq_bifurcation import sku_rfq_bifurcation_resources
from core.apis.procurement.sku_vendor_rfq_bifurcation import (
    sku_vendor_rfq_bifurcation_resources,
)
from core.apis.product.bombing import product_bombing_resource
from core.apis.procurement.pr import pr_resources
from core.apis.procurement.sku_pr_bifurcation import sku_pr_bifurcation_resources
from core.apis.procurement.open_purchase_order import open_purchase_order_resources
from core.apis.backup import backup_resources

from core.apis.procurement.job_work import jobWork_resources
from core.apis.procurement.porter import porter_resources
from core.apis.procurement.service_invoice import service_invoice_resources
from core.apis.dashboard.inventory import inventory_dashboard_bp

from core.apis.procurement.po_processing_invoice import po_processing_invoice_resources
from core.apis.procurement.po_delivery_monitoring import po_monitoring_bp
from core.apis.dashboard.profitability import profitability_dashboard_bp
from core.apis.dashboard.reliability import reliability_dashboard_bp
from core.apis.dashboard.combined import combined_dashboard_bp
from core.apis.procurement.overview import procurement_dashboard_bp


from core.apis.project.Ticket import ticket_resources
from core.apis.project.Ticket_assembling import ticket_assembling_resources
from core.apis.dashboard.sales import sales_resources

from core.apis.project.SubProject import subProject_resources
from core.apis.project.TicketNotification import ticketNotification_resources
from core.apis.project.pendency import pendency_resources
from core.apis.procurement.gate_entry_point import gate_entry_resource
from core.apis.procurement.payments import payment_status_resources
from core.apis.project.Blinkit_file_processing import Blinkit_file_processing_resources
from core.apis.project.MyntraSjit_file_processing import (
    MyntraSjit_file_processing_resources,
)
from core.apis.project.Amazon_file_processing import Amazon_file_processing_resources
from core.apis.project.Pmn_file import Pmn_file_processing_resources
from core.apis.project.Hamleys_file_processing import Hamleys_file_processing_resources
from core.apis.project.Social_Ticket import social_ticket_resources
from core.apis.project.Export_Order import Export_Order_File_Processing
from core.apis.Worker.ProductionTask import Production_Task_Routes
from core.apis.warehouse.packing_resources import packing_resources
from core.apis.warehouse.cycle_count import cycle_count_resources
from core.apis.Worker.production_sla_api import Production_SLA_Routes

from core.apis.purchase_list.purchase_list import purchase_list_resources
from core.apis.issue.issue_resources import issue_resources
from core.apis.warehouse.raw_material_cycle_count import (
    raw_material_cycle_count_resources,
)
from core.apis.Worker.Manufacturing_plan_api import Manufacturing_Plan_Routes
from core.apis.Worker.job_work_plan_api import job_work_plan_routes
from core.apis.planner.beauty_planner import planner_bp
from core.apis.planner.hero_planner import hero_planner_bp
from core.apis.project.Swiggy_file_processing import Swiggy_file_processing_resources
from core.apis.project.NPD_ticket import npd_ticket_resources
from core.apis.project.Master_template import master_template_resources
from core.apis.project.NPD_task_template import npd_task_template_resources
from core.apis.project.NPD_project import npd_project_resources
from core.apis.project.deadline_dashboard import deadline_dashboard_bp
from core.apis.project.transfer_module import project_transfer_bp
from core.apis.project.carton_packaging import carton_packaging_resources
from core.apis.project.Broadway_file_processing import (
    Broadway_file_processing_resources,
)
from core.apis.security.daily_wager_api import daily_wager_resources
from core.apis.project.AzaFashion_file_processing import (
    AzaFashion_file_processing_resources,
)
from core.apis.project.Task_management import task_management_api
from core.apis.reports import reports_bp

from core.apis.tally_sync import tally_sync_bp

ALL_API_ROUTES = [
    (task_management_api, "/task-management"),
    (user_resources, "/user"),
    (user_role_resources, "/user/role"),
    (hsn_resources, "/hsn"),
    (product_resources, "/product"),
    (product_size_resources, "/product/size"),
    (product_category_resources, "/product/category"),
    (product_sub_category_resources, "/product/category_sub"),
    (product_image_resources, "/product/image"),
    (product_fabric_resources, "/product/fabric"),
    (product_tag_resources, "/product/tag"),
    (product_classification_resources, "/product/classification"),
    (product_barcode_resources, "/product/barcode"),
    (procurement_type_resources, "/product/procurement-type"),
    (main_product_type_resources, "/product/main-type"),
    (mr_resources, "/procurement/mr"),
    (mr_type_resources, "/procurement/mr-type"),
    (mr_reason_resources, "/procurement/mr-reason"),
    (mr_location_resources, "/procurement/mr-location"),
    (mr_department_resources, "/procurement/mr-department"),
    (sku_bifurcation_resources, "/procurement/sku-bifurcation"),
    (amount_bifurcation_resources, "/procurement/amount-bifurcation"),
    (mr_delivery_timeline_resources, "/procurement/mr-delivery-timeline"),
    (mr_payment_timeline_resources, "/procurement/mr-payment-timeline"),
    (extra_charges_bifurcation_resources, "/procurement/extra-charges-bifurcation"),
    (invoice_resources, "/procurement/invoice"),
    (inventory_resources, "/procurement/inventory"),
    (rfq_resources, "/procurement/rfq"),
    (sku_rfq_bifurcation_resources, "/procurement/sku-rfq-bifurcation"),
    (sku_vendor_rfq_bifurcation_resources, "/procurement/sku-vendor-rfq-bifurcation"),
    (product_bombing_resource, "/product/bombing"),
    (pr_resources, "/procurement/pr"),
    (sku_pr_bifurcation_resources, "/procurement/sku-pr-bifurcation"),
    (open_purchase_order_resources, "/procurement/opr"),
    (backup_resources, "/api/backup"),
    (jobWork_resources, "/procurement/job-work"),
    (porter_resources, "/procurement/porter"),
    (service_invoice_resources, "/procurement/service-invoice"),
    (po_processing_invoice_resources, "/procurement/po_processing_invoice"),
    (inventory_dashboard_bp, "/api/dashboard"),
    (ticket_resources, "/project/ticket"),
    (ticket_assembling_resources, "/project/ticket"),
    (profitability_dashboard_bp, "/api/dashboard"),
    (reliability_dashboard_bp, "/api/dashboard"),
    (combined_dashboard_bp, "/api/dashboard"),
    (subProject_resources, "/project/subproject"),
    (sales_resources, "/sales"),
    (ticketNotification_resources, "/project/ticket-notification"),
    (pendency_resources, "/project/orders"),
    (gate_entry_resource, "/procurement/gate-entry"),
    (payment_status_resources, "/procurement/payments"),
    (Blinkit_file_processing_resources, "/project/blinkit"),
    (MyntraSjit_file_processing_resources, "/project/myntra-sjit"),
    (Amazon_file_processing_resources, "/project/amazon"),
    (Pmn_file_processing_resources, "/project/pmn"),
    (Hamleys_file_processing_resources, "/project/hamleys"),
    (social_ticket_resources, "/project/socialTicket"),
    (Export_Order_File_Processing, "/project/exportOrder"),
    (Production_Task_Routes, "/worker/productionTask"),
    (Production_SLA_Routes, "/worker/production-sla"),
    (packing_resources, "/warehouse/packing"),
    (cycle_count_resources, "/warehouse/cycle-count"),
    (raw_material_cycle_count_resources, "/warehouse/rm-cycle-count"),
    (purchase_list_resources, "/purchase-list"),
    (issue_resources, "/issues"),
    (procurement_dashboard_bp, "/procurement/dashboard"),
    (Manufacturing_Plan_Routes, "/worker/manufacturing-plan"),
    (job_work_plan_routes, "/worker/job-work-plan"),
    (planner_bp, "/planner"),
    (hero_planner_bp, "/hero"),
    (Swiggy_file_processing_resources, "/project/swiggy"),
    (npd_ticket_resources, "/project/npd-ticket"),
    (master_template_resources, "/project/master-template"),
    (npd_task_template_resources, "/project/npd-task-templates"),
    (npd_project_resources, "/project/npd-project"),
    (deadline_dashboard_bp, "/project/ticket"),
    (project_transfer_bp, "/project/transfer"),
    (carton_packaging_resources, "/project/carton"),
    (Broadway_file_processing_resources, "/project/broadway"),
    (AzaFashion_file_processing_resources, "/project/aza-fashion"),
    (daily_wager_resources, "/security/daily-wager"),
    (reports_bp, "/api/reports"),
    (tally_sync_bp, "/api/tally"),
    (po_monitoring_bp, "/procurement/monitoring"),
]
