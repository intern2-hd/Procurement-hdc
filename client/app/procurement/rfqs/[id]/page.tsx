"use client";

import EditRFQForm from "@/components/edit-rfq-form";
import { Skeleton } from "@/components/ui/skeleton";
import { Product, ProductsService, UsersService } from "@/middleware";
import {
  convertDateFormat,
  convertDBDateFormat,
} from "@/middleware/functions/dataUpdate";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { User } from "@/middleware/models/User";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { RFQService } from "@/middleware/services/procurement/RFQService";
import { SkuRFQBifurcationService } from "@/middleware/services/procurement/SkuRFQBifurcationService";
import { SkuVendorRFQBifurcationService } from "@/middleware/services/procurement/SkuVendorRFQBifurcationService";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { withAuth } from "@/components/auth/withAuth";

function RFQViewPage() {
  const validationToken = useStore((state) => state.validationToken);
  const role = useStore((state) => state.user?.role);
  const router = useRouter();
  const pathname = usePathname();

  const [rfqData, setRfqData] = useState<any>();
  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allSkus, setAllSkus] = useState<Array<Product>>([]);
  const [allInventory, setAllInventory] = useState<Array<Inventory>>([]);
  const [skuRfqBifurcation, setSkuRfqBifurcation] = useState<Array<any>>([]);
  const [skuVendorRfqBifurcation, setSkuVendorRfqBifurcation] = useState<
    Array<any>
  >([]);
  const [isLoading, setIsLoading] = useState(true);

  const { globalVendors, globalOwners, globalSkus, setDropdowns } =
    useProcurementDropdownStore();

  const rfqid = Number(pathname.split("/").pop());

  const checkValidation = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }
  };

  const loadAllData = async () => {
    let vendors = globalVendors;
    let owners = globalOwners;
    let skus: Product[] = globalSkus;

    try {
      const [vendorsRes, ownersRes, skusRes, rfqRes, skuRfqBifurcationRes] =
        await Promise.all([
          fetchIfEmpty(vendors, UsersService.getAllVendors),
          fetchIfEmpty(owners, UsersService.getAllUser),
          fetchIfEmpty(skus, ProductsService.getAllProducts),
          RFQService.getByRFQ(rfqid),
          SkuRFQBifurcationService.getByRFQ(rfqid),
        ]);

      vendors = vendorsRes;
      owners = ownersRes;
      skus = skusRes;

      try {
        const skuVendorRfqBifurcationRes =
          await SkuVendorRFQBifurcationService.getByRFQ(rfqid);
        if (skuVendorRfqBifurcationRes) {
          setSkuVendorRfqBifurcation(skuVendorRfqBifurcationRes);
        }
      } catch (error) {
        console.error("No SKU Vendor RFQ Bifurcation in the Database");
        setSkuVendorRfqBifurcation([]);
      }

      // Update zustand store
      setDropdowns({
        globalVendors: vendors,
        globalOwners: owners,
        globalSkus: skus,
      });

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

      const updatedRFQs = {
        ...rfqRes,
        owner_id: rfqRes.owner,
        owner: ownerMap[rfqRes.owner],
        created_at: convertDateFormat(convertDBDateFormat(rfqRes.created_at)),
      };

      const skuList: string[] = [];
      const updatedSkuRfqBifurcation = skuRfqBifurcationRes.map((skuItem) => {
        const skuCode = skuMap[skuItem.skuid].code;
        skuList.push(skuCode);
        return {
          ...skuItem,
          sku_suggested: skuCode,
          uom_suggested: skuMap[skuItem.skuid].uom,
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

      setRfqData(updatedRFQs);
      setAllVendors(vendors);
      setAllSkus(skus);
      setAllInventory(inventory);
      setSkuRfqBifurcation(updatedSkuRfqBifurcation);
    } catch (error) {
      console.log(`Error loading data: ${error}`);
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
      {rfqData && (
        <EditRFQForm
          rfqData={rfqData}
          allVendors={allVendors}
          allOwners={globalOwners}
          allSkus={allSkus}
          userRole={role}
          allInventory={allInventory}
          skuRfqBifurcation={skuRfqBifurcation}
          skuVendorRfqBifurcation={skuVendorRfqBifurcation}
        />
      )}
    </>
  );
}

export default withAuth(RFQViewPage, [1, 2, 7]);
