"use client";

import EditPRForm from "@/components/edit-pr-form";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductsService, UsersService } from "@/middleware";
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { Product } from "@/middleware/models/product-master/Product";
import { User } from "@/middleware/models/User";
import { ExtraChargesBifurcationService } from "@/middleware/services/procurement/ExtraChargesBifurcationService";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { PRService } from "@/middleware/services/procurement/PRService";
import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService";
import { JobWorkService } from "@/middleware/services/procurement/JobWorkServices";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { MRReasonService } from "@/middleware/services/procurement/MRReasonService";
import { MRDepartmentService } from "@/middleware/services/procurement/MRDepartmentService";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { JobWork } from "@/middleware/models/procurement/job_work";
import { withAuth } from "@/components/auth/withAuth";

function PRViewPage() {
  const validationToken = useStore((state) => state.validationToken);
  const role = useStore((state) => state.user?.role);
  const router = useRouter();
  const pathname = usePathname();
  const prid = Number(pathname.split("/").pop());

  const [allVendors, setAllVendors] = useState<User[]>([]);
  const [allOwners, setAllOwners] = useState<User[]>([]);
  const [allSkus, setAllSkus] = useState<Product[]>([]);
  const [prData, setPrData] = useState<any>();
  const [skuBifurcation, setSkuBifurcation] = useState<any[]>([]);
  const [allInventory, setAllInventory] = useState<Inventory[]>([]);
  const [otherChargesBifurcation, setOtherChargesBifurcation] = useState<
    ExtraChargesBifurcation[]
  >([]);
  const [jobWork, setJobWork] = useState<JobWork[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [allTypes, setAllTypes] = useState<any[]>([]);
  const [allDepartments, setAllDepartments] = useState<any[]>([]);
  const [allReasons, setAllReasons] = useState<any[]>([]);

  const { globalSkus, globalOwners, setDropdowns, globalVendors } =
    useProcurementDropdownStore();

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) router.push("/auth/login");
  };

  const loadAllData = async () => {
    let skus: Product[] = globalSkus;
    let owners = globalOwners;
    let vendors: User[] = globalVendors;

    try {
      const [
        skusRes,
        ownersRes,
        prRes,
        skuBifurcationRes,
        extraChargeRes,
        vendorRes,
        jobResRaw,
        typesRes,
        deptsRes,
        reasonsRes,
      ] = await Promise.all([
        fetchIfEmpty(skus, ProductsService.getAllProducts),
        fetchIfEmpty(owners, UsersService.getAllUser),
        PRService.getPR(prid),
        SkuPRBifurcationService.getByPR(prid),
        ExtraChargesBifurcationService.getByPr(prid),
        fetchIfEmpty(vendors, UsersService.getAllVendors),
        JobWorkService.getJobWorkByPrid(prid).catch((err) => {
          // If 404, return empty array
          if (err?.status === 404) return [];
          throw err;
        }),
        MRTypeService.getAllMRTypes(),
        MRDepartmentService.getAllMRDepartments(),
        MRReasonService.getAllMRReasons(),
      ]);

      // Normalize Job Work
      const normalizedJobWork = Array.isArray(jobResRaw)
        ? jobResRaw
        : jobResRaw?.data
          ? jobResRaw.data
          : [];

      // Assign updated values
      skus = skusRes;
      owners = ownersRes;
      vendors = vendorRes;

      setDropdowns({ globalSkus: skus, globalOwners: owners });

      const ownerMap = Object.fromEntries(
        owners.map((u: any) => [
          u.id,
          u.email.split("@")[0].split(".")[0].toLowerCase(),
        ]),
      );
      const skuMap = Object.fromEntries(
        skus.map((s) => [s.id, { code: s.sku, uom: s.unit_of_measure }]),
      );

      // Update PR
      const updatedPR = {
        ...prRes,
        owner: ownerMap[prRes.owner] || "",
        owner_id: prRes.owner,
        date: prRes.pr_raised_date_formatted || convertDateFormat(prRes.date),
        pr_reviewed_date:
          prRes.pr_reviewed_date_formatted ||
          convertDateFormat(prRes.pr_reviewed_date),
        pr_approved_date:
          prRes.pr_approved_date_formatted ||
          convertDateFormat(prRes.pr_approved_date),
      };

      // Update SKU Bifurcation
      const skuList: string[] = [];
      const updatedSkuBifurcation = (skuBifurcationRes || []).map((skuItem) => {
        const skuCode = skuMap[skuItem.skuid]?.code || "";
        skuList.push(skuCode);
        return {
          ...skuItem,
          sku: skuCode,
          uom: skuMap[skuItem.skuid]?.uom || "",
        };
      });

      // Inventory
      let inventory: Inventory[] = [];
      try {
        if (skuList.length)
          inventory = await InventoryService.getInventoryBySkus(skuList);
      } catch (err) {
        inventory = [];
      }

      // Set states
      setAllVendors(vendors);
      setAllOwners(owners);
      setAllSkus(skus);
      setPrData(updatedPR);
      setSkuBifurcation(updatedSkuBifurcation);
      setAllInventory(inventory);
      setOtherChargesBifurcation(extraChargeRes || []);
      setJobWork(normalizedJobWork);
      setAllTypes(typesRes || []);
      setAllDepartments(deptsRes || []);
      setAllReasons(reasonsRes || []);
      console.log("Job Work: ", normalizedJobWork);
      console.log("extraCharges", extraChargeRes);
      console.log("Inventory: ", inventory);
      console.log("✅ PR Data loaded successfully.", updatedPR);
    } catch (err) {
      console.error("Error loading PR Data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const initialize = async () => {
      await checkValidation();
      await loadAllData();
    };
    initialize();
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-6">
        {[...Array(5)].map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 m-4"
          >
            {[...Array(4)].map((_, j) => (
              <div key={j} className="w-full">
                <Skeleton className="h-10 w-full mb-2" />
                <Skeleton className="h-10 w-12" />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (!prData) {
    return (
      <div className="flex items-center justify-center h-[50vh] text-red-500 font-medium">
        Failed to load PR Data or PR not found.
      </div>
    );
  }

  return (
    <EditPRForm
      allVendors={allVendors}
      allSkus={allSkus}
      allOwners={allOwners}
      prData={prData}
      skuBifurcation={skuBifurcation}
      userRole={role}
      allInventory={allInventory}
      extraChargesBifurcation={otherChargesBifurcation}
      jobWork={jobWork}
      allTypes={allTypes}
      allDepartments={allDepartments}
      allReasons={allReasons}
    />
  );
}

export default withAuth(PRViewPage, [1, 2, 3, 5, 4, 7, 9, 10]);
