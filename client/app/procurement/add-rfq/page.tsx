"use client";

import AddRFQForm from "@/components/add-rfq-form";
import { Skeleton } from "@/components/ui/skeleton";
import { Product, ProductsService, UsersService } from "@/middleware";
import { PRService } from "@/middleware/services/procurement/PRService";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { User } from "@/middleware/models/User";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { withAuth } from "@/components/auth/withAuth";

function AddRFQPage() {
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allSkus, setAllSkus] = useState<Array<Product>>([]);
  const [allInventory, setAllInventory] = useState<Array<Inventory>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingPRs, setPendingPRs] = useState<any[]>([]);

  const { globalVendors, globalSkus, setDropdowns } = useProcurementDropdownStore();

  // Function to validate the user
  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  // Function to load all the required data
  const loadAllData = async () => {
    let vendors: User[] = globalVendors;
    let skus: Product[] = globalSkus;
    let inventory: Inventory[] = [];
    let approvedPendingPRs: any[] = [];

    try {
      const [vendorsRes, skusRes, inventoryRes, prRes] = await Promise.all([
        fetchIfEmpty(vendors, UsersService.getAllVendors),
        fetchIfEmpty(skus, ProductsService.getAllProducts),
        InventoryService.getAllInventory(),
        PRService.getApprovedPendingSkus(),
      ]);

      vendors = vendorsRes;
      skus = skusRes;
      inventory = inventoryRes;
      approvedPendingPRs = prRes;

      // Update zustand store
      setDropdowns({
        globalVendors: vendors,
        globalSkus: skus,
      });

      setAllVendors(vendors);
      setAllSkus(skus);
      setAllInventory(inventory);
      setPendingPRs(approvedPendingPRs);
    } catch (error) {
      console.error(`Error loading data: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Check everything once when page is loaded
  useEffect(() => {
    const initializePage = async () => {
      await checkValidation();
      await loadAllData();
    };

    initializePage();
  }, []);

  // Skeleton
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
      <AddRFQForm
        allVendors={allVendors}
        allSkus={allSkus}
        allInventory={allInventory}
        pendingPRs={pendingPRs}
      />
    </>
  );
}

export default withAuth(AddRFQPage, [1, 2, 7]);
