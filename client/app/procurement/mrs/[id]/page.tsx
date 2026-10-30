"use client";

import useStore from "@/stores/authStore";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { MRType } from "@/middleware/models/procurement/MRType";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { MRDepartment } from "@/middleware/models/procurement/MRDepartment";
import { MRDepartmentService } from "@/middleware/services/procurement/MRDepartmentService";
import { MRReason } from "@/middleware/models/procurement/MRReason";
import { MRReasonService } from "@/middleware/services/procurement/MRReasonService";
import { MRLocation } from "@/middleware/models/procurement/MRLocation";
import { MRLocationService } from "@/middleware/services/procurement/MRLocationService";
import { MRService } from "@/middleware/services/procurement/MRService";
import EditMRForm from "@/components/edit-mr-form";
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { Product, ProductsService, UsersService } from "@/middleware";
import { SkuBifurcationService } from "@/middleware/services/procurement/SkuBifurcationService";
import { AmountBifurcationService } from "@/middleware/services/procurement/AmountBifurcationService";
import { AmountBifurcation } from "@/middleware/models/procurement/AmountBifurcation";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { ExtraChargesBifurcationService } from "@/middleware/services/procurement/ExtraChargesBifurcationService";
import { MRDeliveryTimelineService } from "@/middleware/services/procurement/MRDeliveryTimelineService";
import { MRDeliveryTimeline } from "@/middleware/models/procurement/MRDeliveryTimeline";
import { MRPaymentTimelineService } from "@/middleware/services/procurement/MRPaymentTimelineService";
import { MRPaymentTimeline } from "@/middleware/models/procurement/MRPaymentTimeline";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { User } from "@/middleware/models/User";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { withAuth } from "@/components/auth/withAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VendorCoordinatorReviewDialog } from "@/components/VendorCoordinatorReviewDialog";
import { JobWorkMaterialEmailDialog } from "@/components/JobWorkMaterialEmailDialog";
import { Mail } from "lucide-react";

function MRViewPage() {
  const validationToken = useStore((state) => state.validationToken);
  const role = useStore((state) => state.user?.role);
  const userId = useStore((state) => state.user?.id);
  const router = useRouter();
  const pathname = usePathname();

  const [mrData, setMrData] = useState<any>();
  const [isCoordinatorReviewOpen, setIsCoordinatorReviewOpen] = useState(false);
  const [isJobWorkEmailOpen, setIsJobWorkEmailOpen] = useState(false);
  const [allUsers, setAllUsers] = useState<Array<User>>([]);
  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allSkus, setAllSkus] = useState<Array<Product>>([]);
  const [allTypes, setAllTypes] = useState<Array<MRType>>([]);
  const [allDepartments, setAllDepartments] = useState<Array<MRDepartment>>([]);
  const [allReasons, setAllReasons] = useState<Array<MRReason>>([]);
  const [allLocations, setAllLocations] = useState<Array<MRLocation>>([]);
  const [skuBifurcation, setSkuBifurcation] = useState<Array<any>>([]);
  const [amountBifurcaiton, setAmountBifurcation] = useState<
    Array<AmountBifurcation>
  >([]);
  const [extraChargesBifucation, setExtraChargesBifurcation] = useState<
    Array<ExtraChargesBifurcation>
  >([]);
  const [deliveryTimeline, setDeliveryTimeline] = useState<
    Array<MRDeliveryTimeline>
  >([]);
  const [paymentTimeline, setPaymentTimeline] = useState<
    Array<MRPaymentTimeline>
  >([]);
  const [allInventory, setAllInventory] = useState<Array<Inventory>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isEditable, setIsEditable] = useState(false);

  const {
    globalVendors,
    globalSkus,
    globalMRType,
    globalMRDepartment,
    globalMRReason,
    globalMRLocation,
    globalOwners,
    setDropdowns,
  } = useProcurementDropdownStore();

  const mrid = Number(pathname.split("/").pop());

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  const loadAllData = async () => {
    let vendors = globalVendors;
    let skus: Product[] = globalSkus;
    let mrtypes = globalMRType;
    let mrdepartments = globalMRDepartment;
    let mrreasons = globalMRReason;
    let mrlocations = globalMRLocation;
    let owners = globalOwners;

    try {
      const [
        vendorsRes,
        skusRes,
        mrtypesRes,
        mrdepartmentsRes,
        mrreasonsRes,
        mrlocationsRes,
        ownersRes,
        mrRes,
        skuBifurcationRes,
        amountBifurcationRes,
        extraChargesBifurcationRes,
        deliveryTimelineRes,
        paymentTimelineRes,
      ] = await Promise.all([
        fetchIfEmpty(vendors, UsersService.getAllVendors),
        fetchIfEmpty(skus, ProductsService.getAllProducts),
        fetchIfEmpty(mrtypes, MRTypeService.getAllMRTypes),
        fetchIfEmpty(mrdepartments, MRDepartmentService.getAllMRDepartments),
        fetchIfEmpty(mrreasons, MRReasonService.getAllMRReasons),
        fetchIfEmpty(mrlocations, MRLocationService.getAllMRLocations),
        fetchIfEmpty(owners, UsersService.getAllUser),
        MRService.getMR(mrid),
        SkuBifurcationService.getByMR(mrid),
        AmountBifurcationService.getByMR(mrid),
        ExtraChargesBifurcationService.getByMR(mrid),
        MRDeliveryTimelineService.getByMR(mrid).catch(() => []),
        MRPaymentTimelineService.getByMR(mrid).catch(() => []),
      ]);

      // Assign updated values
      vendors = vendorsRes;
      skus = skusRes;
      mrtypes = mrtypesRes;
      mrdepartments = mrdepartmentsRes;
      mrreasons = mrreasonsRes;
      mrlocations = mrlocationsRes;
      owners = ownersRes;

      // Update Zustand store
      setDropdowns({
        globalVendors: vendors,
        globalSkus: skus,
        globalMRType: mrtypes,
        globalMRDepartment: mrdepartments,
        globalMRReason: mrreasons,
        globalMRLocation: mrlocations,
        globalOwners: owners,
      });

      // Create lookup maps
      const vendorMap = Object.fromEntries(vendors.map((v) => [v.id, v.name]));
      const typeMap = Object.fromEntries(mrtypes.map((t) => [t.id, t.name]));
      const ownerMap = Object.fromEntries(
        owners.map((u: { id: any; email: string }) => [
          u.id,
          u.email.split("@")[0].split(".")[0].toLowerCase(),
        ]),
      );
      const departmentMap = Object.fromEntries(
        mrdepartments.map((d) => [d.id, d.name]),
      );
      const reasonMap = Object.fromEntries(mrreasons.map((r) => [r.id, r.name]));
      const locationMap = Object.fromEntries(
        mrlocations.map((l) => [l.id, l.name]),
      );
      const skuMap = Object.fromEntries(
        skus.map((s) => [s.id, { code: s.sku, uom: s.unit_of_measure }]),
      );

      // Replace foreign keys in MRs and change date format
      const updatedMRs = {
        ...mrRes,
        vendor_code: vendorMap[mrRes.vendor_code] || "",
        owner: ownerMap[mrRes.owner] || "",
        owner_id: mrRes.owner,
        type: typeMap[mrRes.type] || "",
        department: departmentMap[mrRes.department] || "",
        reason: reasonMap[mrRes.reason] || "",
        location: locationMap[mrRes.location] || "",
        date: convertDateFormat(mrRes.date),
        mr_review_date:
          mrRes.mr_review_date_formatted || convertDateFormat(mrRes.mr_review_date),
        po_created_date:
          mrRes.po_created_date_formatted ||
          convertDateFormat(mrRes.po_created_date),
        po_review_date:
          mrRes.po_review_date_formatted || convertDateFormat(mrRes.po_review_date),
        po_approved_date:
          mrRes.po_approved_date_formatted ||
          convertDateFormat(mrRes.po_approved_date),
        snooze_date: convertDateFormat(mrRes.snooze_date),
      };

      // Replace foreign keys in Sku Bifurcation
      const skuList: string[] = [];
      const updatedSkuBifurcation = skuBifurcationRes.map((skuItem) => {
        const calculatedAmountBeforeTax = Number(
          (skuItem.rate * skuItem.qty).toFixed(2),
        );
        const calculatedAmountAfterTax = Number(
          ((1 + skuItem.tax / 100) * calculatedAmountBeforeTax).toFixed(2),
        );
        const skuCode = skuMap[skuItem.skuid].code;
        skuList.push(skuCode);
        return {
          prid: skuItem.prid ?? "",
          rfqid: skuItem.rfqid ?? "",
          sku: skuCode,
          uom: skuMap[skuItem.skuid].uom,
          rate: skuItem.rate,
          qty: skuItem.qty,
          amount_before_tax: calculatedAmountBeforeTax,
          tax: skuItem.tax,
          amount_after_tax: calculatedAmountAfterTax,
          comparative_statement: skuItem.comparative_statement,
          remarks: skuItem.remarks ?? "",
        };
      });

      let inventory: Inventory[] = [];
      try {
        if (skuList.length > 0) {
          inventory = await InventoryService.getInventoryBySkus(skuList);
        }
      } catch (invError) {
        console.warn("Inventory fetch failed or returned empty:", invError);
        inventory = []; // fallback to empty
      }

      setMrData(updatedMRs);
      setAllVendors(vendors);
      setAllSkus(skus);
      setAllTypes(mrtypes);
      setAllDepartments(mrdepartments);
      setAllReasons(mrreasons);
      setAllLocations(mrlocations);
      setSkuBifurcation(updatedSkuBifurcation);
      setAmountBifurcation(amountBifurcationRes);
      setExtraChargesBifurcation(extraChargesBifurcationRes);
      setDeliveryTimeline(
        mrRes?.delivery_timeline && mrRes.delivery_timeline.length > 0
          ? mrRes.delivery_timeline
          : deliveryTimelineRes || [],
      );
      setPaymentTimeline(
        mrRes?.payment_timeline && mrRes.payment_timeline.length > 0
          ? mrRes.payment_timeline
          : paymentTimelineRes || [],
      );
      setAllInventory(inventory);
      setAllUsers(owners);
    } catch (error) {
      console.error("Error loading MR Data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const initializePage = async () => {
      await checkValidation();
      await loadAllData();
    };

    initializePage();
  }, []);

  if (isLoading) {
    return (
      // Add a single parent div to wrap all the generated rows
      <div className="space-y-6">
        {" "}
        {[...Array(5)].map((_, index1) => (
          // Each of these divs represents one row
          <div
            key={`row-${index1}`}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 m-4"
          >
            {/* Loop to create 4 individual field skeletons within this single row */}
            {[...Array(4)].map((_, index) => (
              <div key={`field-${index1}-${index}`} className="w-full">
                {" "}
                <Skeleton className="h-10 w-full mb-2" />
                <Skeleton className="h-10 w-12" />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      {/* Basic Action Buttons */}

      {/* {isEditable && (role == 1 || role == mrData.owner_id || role == 7) ? (
        <div className="flex justify-end gap-4 m-6 mb-8">
          <Button
            type="button"
            className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
            variant="outline"
            onClick={() => setIsEditable(false)}
          >
            <X className="w-4 h-4" />
            Cancel
          </Button>

          <Button
            type="button"
            className="w-40 text-base gap-2 bg-green-600 hover:bg-green-700 text-white dark:bg-green-500 dark:hover:bg-green-600"
            onClick={() => setIsEditable(false)}
          >
            <Check className="w-4 h-4" />
            Save
          </Button>
        </div>
      ) : (
        <div className="flex justify-end gap-4 m-6 mb-8">
          <Button
            type="button"
            className="w-40 text-base gap-2"
            variant="outline"
            onClick={() => setIsEditable(true)}
          >
            <Pencil className="w-4 h-4" />
            Edit
          </Button>

          <Button
            type="button"
            className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
            variant="outline"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </Button>
        </div>
      )} */}

      {mrData && (
        <div className="mx-6 mt-4 p-4 rounded-lg bg-gradient-to-r from-rose-50 to-pink-50 dark:from-slate-900 dark:to-slate-800 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div>
            <h3 className="text-sm font-bold text-rose-950 dark:text-rose-100 flex items-center gap-2">
              <span>🛡️</span> Vendor Coordinator Review
              {mrData.vendor_coordinator_review_date ? (
                <Badge className="bg-emerald-600 text-white text-[10px]">Completed</Badge>
              ) : (
                <Badge variant="outline" className="border-amber-400 text-amber-800 bg-amber-50 text-[10px]">
                  Review Pending
                </Badge>
              )}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Assigned Coordinator:{" "}
              <strong>
                {mrData.vendor_coordinator_name ||
                  (mrData.vendor_coordinator ? `User #${mrData.vendor_coordinator}` : "Unassigned")}
              </strong>
              {mrData.vendor_coordinator_review_date && (
                <span> • Completed on {mrData.vendor_coordinator_review_date}</span>
              )}
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setIsCoordinatorReviewOpen(true)}
            className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs h-9 gap-1.5"
          >
            {mrData.vendor_coordinator_review_date ? "Edit Terms & Timelines" : "Complete Coordinator Review"}
          </Button>
        </div>
      )}

      {mrData && (
        <VendorCoordinatorReviewDialog
          mr={{
            ...mrData,
            delivery_timeline: deliveryTimeline,
            payment_timeline: paymentTimeline,
          }}
          open={isCoordinatorReviewOpen}
          onOpenChange={setIsCoordinatorReviewOpen}
          onSuccess={() => loadAllData()}
          allUsers={allUsers}
        />
      )}

      {mrData && (mrData.type === "Job Work" || mrData.type === 3 || mrData.type === "3") && (
        <div className="mx-6 mt-3 p-4 rounded-lg bg-gradient-to-r from-amber-50 to-orange-50 dark:from-slate-900 dark:to-slate-800 border border-amber-200 dark:border-amber-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div>
            <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100 flex items-center gap-2">
              <span>🧵</span> Job Work Material Issue Status
              {mrData.po_released_date || mrData.po_drive_id ? (
                <Badge className="bg-emerald-600 text-white text-[10px]">PO Released ✓</Badge>
              ) : mrData.is_jobwork_material_final_issued === true ? (
                <Badge className="bg-emerald-600 text-white text-[10px]">
                  All Materials Final Issued ✓
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-500 text-amber-900 bg-amber-100/70 font-semibold text-[10px]">
                  Material Issue Required for PO Release
                </Badge>
              )}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {mrData.jobwork_plans && mrData.jobwork_plans.length > 0 ? (
                <span>
                  Linked Plan:{" "}
                  <strong>
                    {mrData.jobwork_plans.map((p: any) => p.plan_name).join(", ")}
                  </strong>
                  {" • "}
                  {mrData.is_jobwork_material_final_issued === true
                    ? "All materials have been issued. PO can be released."
                    : "Prahlad (Inventory) & Bhuvi (Production) must mark all materials as 'Final Issued' before PO can be uploaded/released."}
                </span>
              ) : (
                <span>
                  Job Work Requisition • PO Release is restricted until all raw materials in the Job Work Plan are marked as &apos;Final Issued&apos;.
                </span>
              )}
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setIsJobWorkEmailOpen(true)}
            className="bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs h-9 gap-1.5 whitespace-nowrap"
          >
            <Mail className="w-3.5 h-3.5" />
            Send Material Issue Request
          </Button>
        </div>
      )}

      {mrData && (
        <JobWorkMaterialEmailDialog
          mrid={mrid}
          poNumber={mrData.po_number}
          vendorName={mrData.vendor_code}
          open={isJobWorkEmailOpen}
          onOpenChange={setIsJobWorkEmailOpen}
          onSuccess={() => loadAllData()}
        />
      )}

      {mrData && (
        <EditMRForm
          allVendors={allVendors}
          allSkus={allSkus}
          allTypes={allTypes}
          allDepartments={allDepartments}
          allReasons={allReasons}
          allLocations={allLocations}
          isEditable={isEditable}
          mrData={mrData}
          skuBifurcation={skuBifurcation}
          amountBifurcation={amountBifurcaiton}
          extraChargesBifurcation={extraChargesBifucation}
          deliveryTimeline={deliveryTimeline}
          paymentTimeline={paymentTimeline}
          userRole={role}
          userId={userId}
          allInventory={allInventory}
          allUsers={allUsers}
        />
      )}
    </>
  );
}

export default withAuth(MRViewPage, [1, 2, 7], [270, 294, 16]);
