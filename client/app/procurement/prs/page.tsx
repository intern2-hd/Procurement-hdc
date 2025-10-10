"use client";

import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { PRService } from "@/middleware/services/procurement/PRService";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { UsersService } from "@/middleware";
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { withAuth } from "@/components/auth/withAuth";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PRTable } from "@/components/pr-table";
import { Button } from "@/components/ui/button";
import { User } from "@/middleware/models/User";
import { set } from "date-fns";
import exp from "constants";

function PRsPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [allPRs, setAllPRs] = useState<Array<any>>([]);
  const [allOwners, setAllOwners] = useState<Array<any>>([]);
  const [allVendors, setAllVendors] = useState<Array<User>>([]);

  const { globalOwners, setDropdowns } = useProcurementDropdownStore();

  const loadAllData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }

    let owners = globalOwners;
    let allVendors = globalOwners;

    try {
      // Get all the required data
      const prRes = await (showAll ? PRService.getAllPRs() : PRService.getNewPRs());

      const [ownersRes, allVendorsRes] = await Promise.all([
        fetchIfEmpty(owners, UsersService.getAllUser),
        fetchIfEmpty(allVendors, UsersService.getAllVendors),
      ]);
      owners = ownersRes;
      allVendors = allVendorsRes;

      // Update zustand store
      setDropdowns({ globalOwners: owners });
      setAllVendors(allVendors);

      // Create lookup maps
      const ownerMap = Object.fromEntries(
        owners.map((u: { id: any; email: string }) => [
          u.id,
          u.email.split("@")[0].split(".")[0].toLowerCase(),
        ]),
      );

      // Replace foreign keys in MRs and change date format
      const updatedPRs = prRes.map((pr) => ({
        ...pr,
        owner: ownerMap[pr.owner] || "",
        date: convertDateFormat(pr.date),
      }));

      // Update States
      setAllVendors(allVendors);
      setAllPRs(updatedPRs);
      setAllOwners(owners);
    } catch (error) {
      setAllPRs([]);
      console.error("PR Fetching Error: ", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [showAll]);

  // Filter PRs based on search term
  const filteredPRs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return allPRs;

    return allPRs.filter((c) => {
      const ownermatch = c.owner.toLowerCase().includes(term);
      const idmatch = String(c.id).includes(term);

      return ownermatch || idmatch;
    });
  }, [allPRs, searchTerm]);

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
        <div className="flex items-center gap-4 my-5 justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-3xl font-semibold">PRs</h2>
            <TabsList className="p-1">
              <TabsTrigger value="new">New PRs</TabsTrigger>
              <TabsTrigger value="all">All PRs</TabsTrigger>
            </TabsList>
          </div>

          <div className="flex items-center gap-4">
            <Button onClick={() => router.push("/procurement/add-pr")}>
              Add New PR
            </Button>
          </div>
        </div>

        <TabsContent value={showAll ? "all" : "new"} className="mt-0">
          {/* MR Table */}
          <PRTable data={filteredPRs} />
        </TabsContent>
      </Tabs>
    </>
  );
}

export default withAuth(PRsPage, [1, 2, 3, 5, 4, 7, 9, 10]);
