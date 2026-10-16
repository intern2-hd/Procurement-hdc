"use client";

import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AddMRForm from "@/components/add-mr-form";
import { Skeleton } from "@/components/ui/skeleton";
import { MRType } from "@/middleware/models/procurement/MRType";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { PRService } from "@/middleware/services/procurement/PRService";
import { MRDepartment } from "@/middleware/models/procurement/MRDepartment";
import { MRDepartmentService } from "@/middleware/services/procurement/MRDepartmentService";
import { MRReason } from "@/middleware/models/procurement/MRReason";
import { MRReasonService } from "@/middleware/services/procurement/MRReasonService";
import { MRLocation } from "@/middleware/models/procurement/MRLocation";
import { MRLocationService } from "@/middleware/services/procurement/MRLocationService";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { User } from "@/middleware/models/User";
import { Product, ProductsService, UsersService } from "@/middleware";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { withAuth } from "@/components/auth/withAuth";
import { toast } from "sonner";

function AddMRPage() {
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allSkus, setAllSkus] = useState<Array<Product>>([]);
  const [allTypes, setAllTypes] = useState<Array<MRType>>([]);
  const [allDepartments, setAllDepartments] = useState<Array<MRDepartment>>([]);
  const [allReasons, setAllReasons] = useState<Array<MRReason>>([]);
  const [allLocations, setAllLocations] = useState<Array<MRLocation>>([]);
  const [allInventory, setAllInventory] = useState<Array<Inventory>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [allUsers, setAllUsers] = useState<Array<User>>([]);
  const [pendingMRs, setPendingMRs] = useState<any[]>([]);

  const {
    globalVendors,
    globalSkus,
    globalMRType,
    globalMRDepartment,
    globalMRReason,
    globalMRLocation,
    setDropdowns,
  } = useProcurementDropdownStore();

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  const loadAllData = async () => {
    let vendors: User[] = globalVendors;
    let skus: Product[] = globalSkus;
    let mrtypes: MRType[] = globalMRType;
    let mrdepartments: MRDepartment[] = globalMRDepartment;
    let mrreasons: MRReason[] = globalMRReason;
    let mrlocations: MRLocation[] = globalMRLocation;
    let inventory: Inventory[] = [];

    try {
      const [
        vendorsRes,
        skusRes,
        mrtypesRes,
        mrdepartmentsRes,
        mrreasonsRes,
        mrlocationsRes,
        inventoryRes,
        mrPendingRes,
        usersRes,
      ] = await Promise.all([
        fetchIfEmpty(vendors, UsersService.getAllVendors),
        fetchIfEmpty(skus, ProductsService.getAllProducts),
        fetchIfEmpty(mrtypes, MRTypeService.getAllMRTypes),
        fetchIfEmpty(mrdepartments, MRDepartmentService.getAllMRDepartments),
        fetchIfEmpty(mrreasons, MRReasonService.getAllMRReasons),
        fetchIfEmpty(mrlocations, MRLocationService.getAllMRLocations),
        InventoryService.getAllInventory(),
        PRService.getApprovedRfqCompletedPendingMrs(),
        UsersService.getAllUser().catch(() => []),
      ]);

      // Assign updated values
      vendors = vendorsRes;
      skus = skusRes;
      mrtypes = mrtypesRes;
      mrdepartments = mrdepartmentsRes;
      mrreasons = mrreasonsRes;
      mrlocations = mrlocationsRes;
      inventory = inventoryRes;

      // Update Zustand store
      setDropdowns({
        globalVendors: vendors,
        globalSkus: skus,
        globalMRType: mrtypes,
        globalMRDepartment: mrdepartments,
        globalMRReason: mrreasons,
        globalMRLocation: mrlocations,
      });

      setAllVendors(vendors);
      setAllSkus(skus);
      setAllTypes(mrtypes);
      setAllDepartments(mrdepartments);
      setAllReasons(mrreasons);
      setAllLocations(mrlocations);
      setAllInventory(inventory);
      setAllUsers(Array.isArray(usersRes) ? usersRes : usersRes?.users || []);
      setPendingMRs(mrPendingRes);
    } catch (error) {
      if (
        error?.message?.includes("No pending MRs") ||
        error?.response?.data?.message?.includes("No pending MRs")
      ) {
        toast.error("No pending MRs or RFQ-completed PRs available right now.");
      } else {
        toast.error("An error occurred while loading data.");
      }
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
      <AddMRForm
        allVendors={allVendors}
        allSkus={allSkus}
        allTypes={allTypes}
        allDepartments={allDepartments}
        allReasons={allReasons}
        allLocations={allLocations}
        allInventory={allInventory}
        allUsers={allUsers}
        pendingMRs={pendingMRs}
      />
    </>
  );
}

export default withAuth(AddMRPage, [1, 2, 7]);
