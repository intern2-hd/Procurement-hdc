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
import { withAuth } from "@/components/auth/withAuth";
import {
  convertDateFormat,
  convertVendorFormat,
} from "@/middleware/functions/dataUpdate";
import { RFQTable } from "@/components/rfq-table";
import { RFQService } from "@/middleware/services/procurement/RFQService";
import { useEffect, useMemo, useState } from "react";
import { User } from "@/middleware/models/User";
import { UsersService } from "@/middleware";
import { Button } from "@/components/ui/button";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";

function RFQsPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [allRFQs, setAllRFQs] = useState<Array<any>>([]);
  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allOwners, setAllOwners] = useState<Array<any>>([]);

  const { globalVendors, globalOwners, setDropdowns } =
    useProcurementDropdownStore();

  const loadAllData = async () => {
    let owners = globalOwners;
    let vendors = globalVendors;

    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }

    try {
      // Get all the required data
      const [rfqRes, vendorsRes, ownersRes] = await Promise.all([
        showAll ? RFQService.getAllRFQs() : RFQService.getNewRFQs(),
        fetchIfEmpty(vendors, UsersService.getAllVendors),
        fetchIfEmpty(owners, UsersService.getAllUser),
      ]);

      vendors = vendorsRes;
      owners = ownersRes;

      // update Zustand store
      setDropdowns({
        globalOwners: owners,
        globalVendors: vendors,
      });

      // Create lookup maps
      const ownerMap = Object.fromEntries(
        owners.map((u: { id: any; email: string }) => [
          u.id,
          u.email.split("@")[0].split(".")[0].toLowerCase(),
        ]),
      );
      const vendorMap = Object.fromEntries(vendors.map((v: any) => [v.id, v.name]));

      // Replace foreign keys in RFQs
      const updatedRFQs = rfqRes.map((rfq: any) => ({
        ...rfq,
        vendor_code: convertVendorFormat(rfq.vendor_code, vendorMap),
        owner: ownerMap[rfq.owner],
        due_date: convertDateFormat(rfq.due_date) ?? "N/A",
      }));

      // Update states
      setAllRFQs(updatedRFQs);
      setAllOwners(owners);
      setAllVendors(vendors);
    } catch (error) {
      setAllRFQs([]);
      console.error(`RFQ Data Fetching Error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [showAll]);

  // Filter MRs based on search term
  const filteredRFQs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return allRFQs;

    return allRFQs.filter((c) => {
      const ownermatch = c.owner.toLowerCase().includes(term);
      const vendormatch = c.vendor_code.toLowerCase().includes(term);
      const rfqIdMatch = c.id !== undefined && String(c.id).includes(term);
      432;

      return ownermatch || vendormatch || rfqIdMatch;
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

          <div className="flex items-center gap-4">
            <Button onClick={() => router.push("/procurement/add-rfq")}>
              Add New RFQ
            </Button>
          </div>
        </div>

        <TabsContent value={showAll ? "all" : "new"} className="mt-0">
          {/* RFQ Table */}
          <RFQTable data={filteredRFQs} is_vendor={false} />
        </TabsContent>
      </Tabs>
    </>
  );
}

export default withAuth(RFQsPage, [1, 2, 7]);
