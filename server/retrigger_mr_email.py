import sys
import os

# Ensure script can import from core
sys.path.append(os.getcwd())

from core import app, db
from core.models.procurement.mr import MR
from core.models.procurement.sku_bifurcation import SkuBifurcation
from core.models.procurement.extra_charges_bifurcation import ExtraChargesBifurcation
from core.models.user.user import User
from core.models.product.product import Product
from core.models.procurement.mr_type import MRType
from core.models.procurement.mr_department import MRDepartment
from core.models.procurement.mr_reason import MRReason
from core.models.procurement.mr_location import MRLocation
from core.models.procurement.job_work import JobWork
from core.models.procurement.pr import PR
from core.libs.helpers import format_number, get_view_date
from core.libs.mr_email import mrsendMail

def retrigger_emails(start_id, end_id):
    with app.app_context():
        for mrid in range(start_id, end_id + 1):
            mr = MR.query.get(mrid)
            if not mr:
                print(f"MR {mrid} not found. Skipping.")
                continue

            creator = User.query.get(mr.created_by)
            vendor = User.query.get(mr.vendor_code)
            mr_type = MRType.query.get(mr.type)
            dept = MRDepartment.query.get(mr.department)
            reason = MRReason.query.get(mr.reason)
            loc = MRLocation.query.get(mr.location)

            mrowner = creator.email.split("@")[0].split(".")[0] if creator else "Unknown"
            mremail = creator.email if creator else "Unknown"
            
            skus = SkuBifurcation.query.filter_by(mrid=mrid).all()
            
            skuData, uomData, rateData, qtyData = [], [], [], []
            amountBeforeTaxData, sgstData, cgstData, igstData, amountData = [], [], [], [], []
            prRemarks = []

            for sku_bif in skus:
                prod = Product.query.get(sku_bif.skuid)
                skuData.append(prod.sku if prod else str(sku_bif.skuid))
                uomData.append(prod.unit_of_measure if prod and prod.unit_of_measure else "-")
                rateData.append(sku_bif.rate)
                qtyData.append(sku_bif.qty)
                
                amt_before = round(sku_bif.rate * sku_bif.qty, 2)
                amountBeforeTaxData.append(amt_before)
                
                tax = sku_bif.tax
                if mr.purchase_state and mr.purchase_state.lower() == "different":
                    igstData.append(tax)
                    cgstData.append("")
                    sgstData.append("")
                else:
                    igstData.append("")
                    cgstData.append(format_number(tax / 2))
                    sgstData.append(format_number(tax / 2))
                
                amt_after = round(amt_before * (1 + tax / 100), 2)
                amountData.append(amt_after)
                
                # Fetch PR remarks - using comparative_statement as fallback
                pr_remark = getattr(sku_bif, 'comparative_statement', "-")
                prRemarks.append({"prid": "-", "remarks": pr_remark or "-"})
            
            extra_charges = ExtraChargesBifurcation.query.filter_by(mrid=mrid).all()
            
            extraCharges, extraChargesRemarks, extraChargesAmount = [], [], []
            sgstExtraCharges, cgstExtraCharges, igstExtraCharges = [], [], []
            
            for ec in extra_charges:
                amt = ec.amount
                if amt > 0:
                    extraCharges.append(amt)
                    extraChargesRemarks.append(ec.remarks or "")
                    
                    tax = ec.tax
                    if mr.purchase_state and mr.purchase_state.lower() == "different":
                        igstExtraCharges.append(tax)
                        cgstExtraCharges.append("")
                        sgstExtraCharges.append("")
                    else:
                        igstExtraCharges.append("")
                        cgstExtraCharges.append(format_number(tax / 2))
                        sgstExtraCharges.append(format_number(tax / 2))
                        
                    amt_after = round(amt * (1 + tax / 100), 2)
                    extraChargesAmount.append(amt_after)
            
            email_args = {
                "mrid": mrid,
                "mrowner": mrowner,
                "mremail": mremail,
                "mrdate": get_view_date(mr.date),
                "mrdetails": mr.details or "",
                "grn": getattr(mr, 'grn', True),
                "vendorcode": vendor.name if vendor else "-",
                "poduedate": get_view_date(mr.po_due_date) if getattr(mr, 'po_due_date', None) else "-",
                "skuData": skuData,
                "uomData": uomData,
                "rateData": rateData,
                "qtyData": qtyData,
                "amountBeforeTaxData": amountBeforeTaxData,
                "sgstData": sgstData,
                "cgstData": cgstData,
                "igstData": igstData,
                "amountData": amountData,
                "extraCharges": extraCharges,
                "extraChargesRemarks": extraChargesRemarks,
                "sgstExtraCharges": sgstExtraCharges,
                "cgstExtraCharges": cgstExtraCharges,
                "igstExtraCharges": igstExtraCharges,
                "extraChargesAmount": extraChargesAmount,
                "grossTotal": mr.total_amount or 0,
                "mrtype": mr_type.name if mr_type else "-",
                "departmentName": dept.name if dept else "-",
                "reason": reason.name if reason else "-",
                "location": loc.name if loc else "-",
                "paymentTerms": mr.payment_terms or "",
                "prRemarks": prRemarks,
            }
            
            print(f"Sending MR email for mrid: {mrid}...")
            try:
                mrsendMail(**email_args)
                print(f"Successfully sent MR email for mrid: {mrid}")
            except Exception as e:
                import traceback
                traceback.print_exc()
                print(f"Failed for mrid {mrid}: {e}")

if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("Usage: python retrigger_mr_email.py <start_id> <end_id>")
        sys.exit(1)
    
    start_id = int(sys.argv[1])
    end_id = int(sys.argv[2])
    retrigger_emails(start_id, end_id)
