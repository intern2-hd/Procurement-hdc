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
import { SkuBifurcationService } from "@/middleware/services/procurement/SkuBifurcationService";
import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { JobWorkService } from "@/middleware/services/procurement/JobWorkServices";
import { JobWork } from "@/middleware/models/procurement/job_work";

export default function PRViewPage() {
  const validationToken = useStore((state) => state.validationToken);
  const role = useStore((state) => state.user?.role);
  const router = useRouter();
  const pathname = usePathname();
  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [prData, setPrData] = useState<any>();
  const [allSkus, setAllSkus] = useState<Array<Product>>([]);
  const [allOwners, setAllOwners] = useState<Array<User>>([]);
  const [skuBifurcation, setSkuBifurcation] = useState<Array<any>>([]);
  const [allInventory, setAllInventory] = useState<Array<Inventory>>([]);

  const [otherChargesBifurcation, setOtherChargesBifurcation] = useState<Array<ExtraChargesBifurcation>>([]);

  const [jobWork,setJobWork] = useState<Array<JobWork>>([]);

  const [isLoading, setIsLoading] = useState(true);

  const { globalSkus, globalOwners, setDropdowns,globalVendors } = useProcurementDropdownStore();

  const prid = Number(pathname.split("/").pop());

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  const loadAllData = async () => {
    let skus: Product[] = globalSkus;
    let owners = globalOwners;
    let vendors: User[] = globalVendors;


    try {
      const [skusRes, ownersRes, prRes, skuBifurcationRes,extraChargeRes,vendorRes] = await Promise.all([
        fetchIfEmpty(skus, ProductsService.getAllProducts),
        fetchIfEmpty(owners, UsersService.getAllUser),
        PRService.getPR(prid),
        SkuPRBifurcationService.getByPR(prid),

        ExtraChargesBifurcationService.getByPr(prid),
        fetchIfEmpty(vendors, UsersService.getAllVendors),

      ]);

      // Assign updated values
      skus = skusRes;
      owners = ownersRes;
      vendors = vendorRes;

      // Update Zustand store
      setDropdowns({ globalSkus: skus, globalOwners: owners });

      // Create lookup maps
      const ownerMap = Object.fromEntries(
        owners.map((u: { id: any; email: string }) => [
          u.id,
          u.email.split("@")[0].split(".")[0].toLowerCase(),
        ]),
      );
      const skuMap = Object.fromEntries(
        skus.map((s) => [s.id, { code: s.sku, uom: s.unit_of_measure }]),
      );

      // Replace Foreign Keys in PRs
      const updatedPRs = {
        ...prRes,
        owner: ownerMap[prRes.owner] || "",
        owner_id: prRes.owner,
        date: convertDateFormat(prRes.date),
        pr_approved_date: convertDateFormat(prRes.pr_approved_date),
      };

      // Replace Foreign Keys in Sku Bifurcation
      const skuList: string[] = [];
      const updatedSkuBifurcation = skuBifurcationRes.map((skuItem) => {
        const skuCode = skuMap[skuItem.skuid].code;
        skuList.push(skuCode);
        return {
          ...skuItem,
          sku: skuCode,
          uom: skuMap[skuItem.skuid].uom,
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
      setAllVendors(vendors);
      setPrData(updatedPRs);
      setAllSkus(skus);
      setAllOwners(owners);
      setSkuBifurcation(updatedSkuBifurcation);
      setAllInventory(inventory);

      setOtherChargesBifurcation(extraChargeRes);

    } catch (error) {
      console.error("Error loading PR Data: ", error);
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

    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    <EditPRForm
      allVendors={allVendors}
      allSkus={allSkus}
      allOwners={allOwners}
      prData={prData}
      skuBifurcation={skuBifurcation}
      userRole={role}
      allInventory={allInventory}

      extraChargesBifurcation={otherChargesBifurcation}

    ></EditPRForm>
  );
}
