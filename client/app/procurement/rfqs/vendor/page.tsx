"use client";

import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { RFQTable } from "@/components/rfq-table";
import { RFQService } from "@/middleware/services/procurement/RFQService";
import { useEffect, useMemo, useState } from "react";
import { UsersService } from "@/middleware";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";

// Custom hook to handle hydration
const useHasHydrated = () => {
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    // Check if we're on the client side and store is ready
    const checkHydration = () => {
      // Simple check - if we can access the store and it has been initialized
      try {
        const state = useStore.getState();
        setHasHydrated(true);
      } catch {
        // Store not ready yet
        setTimeout(checkHydration, 10);
      }
    };

    // Use requestAnimationFrame to ensure DOM is ready
    requestAnimationFrame(checkHydration);
  }, []);

  return hasHydrated;
};

export default function VendorRFQsPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const hasHydrated = useHasHydrated();
  const validationToken = useStore((state) => state.validationToken);
  const user = useStore((state) => state.user);
  const router = useRouter();

  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [allRFQs, setAllRFQs] = useState<Array<any>>([]);

  const { globalVendors, setDropdowns } = useProcurementDropdownStore();

  const loadAllData = async () => {
    let vendors = globalVendors;

    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }

    try {
      // Get all the required data
      const vendorRes = await fetchIfEmpty(vendors, UsersService.getAllVendors);
      vendors = vendorRes;
      const vendorMap = Object.fromEntries(vendors.map((v: any) => [v.name, v.id]));
      const vendorName = String(vendorMap[user?.email || ""]);
      console.log(user);

      const [rfqRes] = await Promise.all([
        showAll
          ? RFQService.getAllVendorRFQs(vendorName)
          : RFQService.getNewVendorRFQs(vendorName),
      ]);

      // update Zustand store
      setDropdowns({
        globalVendors: vendors,
      });

      // Replace foreign keys in RFQs
      const updatedRFQs = rfqRes.map((rfq: any) => ({
        ...rfq,
        due_date: convertDateFormat(rfq.due_date) ?? "N/A",
      }));

      // Update states
      setAllRFQs(updatedRFQs);
    } catch (error) {
      setAllRFQs([]);
      console.error(`RFQ Data Fetching Error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!hasHydrated) return; // wait for hydration

    const load = async () => {
      if (!user) {
        const valid = await validationToken();
        if (!valid) {
          router.push("/auth/login");
          return;
        }
      }
      await loadAllData();
    };

    load();
  }, [hasHydrated, showAll]);

  // Filter MRs based on search term
  const filteredRFQs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return allRFQs;

    return allRFQs.filter((c) => {
      const ownermatch = c.owner.toLowerCase().includes(term);
      const vendormatch = c.vendor_code.toLowerCase().includes(term);

      return ownermatch || vendormatch;
    });
  }, [allRFQs, searchTerm]);

  const rows = Array.from({ length: 9 });
  const cols = Array.from({ length: 8 });

  if (isLoading) {
    return (
      <div className="overflow-x-auto">
        {/* Skeleton on loading */}
        <div className="mt-20"></div>
        <Table>
          <TableHeader>
            <TableRow>
              {cols.map((_, colIndex) => (
                <TableHead key={colIndex}>
                  <Skeleton className="h-4 w-24 mx-auto" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((_, rowIndex) => (
              <TableRow key={rowIndex}>
                {cols.map((_, colIndex) => (
                  <TableCell key={colIndex}>
                    <Skeleton className="h-4 w-20 mx-auto" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <>
      <Tabs
        defaultValue={showAll ? "all" : "new"}
        onValueChange={(value) => {
          const isAll = value === "all";
          setIsLoading(true);
          setShowAll(isAll);
        }}
        className="w-full"
      >
        <div className="flex items-center gap-4 m-5 justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-3xl font-semibold">RFQs</h2>
            <TabsList className="p-1">
              <TabsTrigger value="new">New RFQs</TabsTrigger>
              <TabsTrigger value="all">All RFQs</TabsTrigger>
            </TabsList>
          </div>
        </div>

        <TabsContent value={showAll ? "all" : "new"} className="mt-0">
          {/* RFQ Table */}
          <RFQTable data={filteredRFQs} is_vendor={true} />
        </TabsContent>
      </Tabs>
    </>
  );
}
