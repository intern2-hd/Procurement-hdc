"use client";

import { MRDepartmentService, ProductsService, UsersService } from "@/middleware";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { Product } from "@/middleware/models/product-master/Product";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import AddPRForm from "@/components/add-pr-form";
import { User } from "@/middleware/models/User";
import { withAuth } from "@/components/auth/withAuth";
import { set } from "date-fns";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { MRReasonService } from "@/middleware/services/procurement/MRReasonService";

function AddPRPage() {
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();
  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allSkus, setAllSkus] = useState<Array<Product>>([]);
  const [allInventory, setAllInventory] = useState<Array<Inventory>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [allTypes, setAllTypes] = useState<Array<any>>([]);
  const [allDepartments, setAllDepartments] = useState<Array<any>>([]);
  const [allReasons, setAllReasons] = useState<Array<any>>([]);

  const { globalSkus, setDropdowns, globalVendors } = useProcurementDropdownStore();

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  const loadAllData = async () => {
    let skus: Product[] = globalSkus;
    let allVendors: User[] = globalVendors;

    try {
      const [skusRes, inventoryRes, allVendorsRes, typesRes, deptsRes, reasonsRes] =
        await Promise.all([
          fetchIfEmpty(skus, ProductsService.getAllProducts),
          InventoryService.getAllInventory(),
          fetchIfEmpty(allVendors, UsersService.getAllVendors),
          MRTypeService.getAllMRTypes(),
          MRDepartmentService.getAllMRDepartments(),
          MRReasonService.getAllMRReasons(),
        ]);

      // Assign updated values
      skus = skusRes;
      allVendors = allVendorsRes;

      // Update zustand store
      setDropdowns({ globalSkus: skus });
      setAllVendors(allVendors);

      setAllSkus(skus);
      setAllInventory(inventoryRes);
      setAllTypes(typesRes);
      setAllDepartments(deptsRes);
      setAllReasons(reasonsRes);
    } catch (error) {
      console.error("Error loading data ", error);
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
      <AddPRForm
        allSkus={allSkus}
        allInventory={allInventory}
        allVendors={allVendors}
        allTypes={allTypes}
        allDepartments={allDepartments}
        allReasons={allReasons}
      />
    </>
  );
}

export default withAuth(AddPRPage, [1, 2, 3, 5, 4, 7, 9, 10]);
