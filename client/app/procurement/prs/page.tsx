"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { PRService } from "@/middleware/services/procurement/PRService";
import { UsersService } from "@/middleware";
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { withAuth } from "@/components/auth/withAuth";
import { PRTable } from "@/components/pr-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

function PRsPage() {
  const searchTerm = useSearchStore((s) => s.searchTerm || "");
  const validateToken = useStore((s) => s.validationToken);

  const router = useRouter();

  // --- UI State ---
  const [isLoading, setIsLoading] = useState(true);
  const [prs, setPrs] = useState([]);
  const [owners, setOwners] = useState([]);
  const [showAll, setShowAll] = useState(false);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const itemsPerPage = showAll ? 20 : 30;
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // --- Debounced Search ---
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 250);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // Reset pagination when search/tab changes
  useEffect(() => {
    setPage(1);
    setPageInput("1");
  }, [debouncedSearch, showAll]);

  // --- LOAD OWNERS ONCE ---
  useEffect(() => {
    (async () => {
      try {
        const users = await UsersService.getAllUser();
        setOwners(users || []);
      } catch (err) {
        console.error("owner load failed", err);
      }
    })();
  }, []);

  // --- MEMOIZED OWNER LOOKUP ---
  const ownerLookup = useMemo(() => {
    return Object.fromEntries(
      owners.map((u) => [
        u.id,
        (u.email || "").split("@")[0].split(".")[0].toLowerCase(),
      ])
    );
  }, [owners]);

  // --- MAIN PR LOADER ---
  const loadPRs = useCallback(async () => {
    const valid = await validateToken();
    if (!valid) return router.push("/auth/login");

    try {
      setIsLoading(true);

      const res = await (showAll
        ? PRService.getAllPRs(page, itemsPerPage, debouncedSearch)
        : PRService.getNewPRs(page, itemsPerPage, debouncedSearch)
      );

      const { prs: fetched = [], total = 0, total_pages = 1 } = res || {};

      const processed = fetched.map((pr) => ({
        ...pr,
        owner: ownerLookup[pr.owner] || String(pr.owner || ""),
        date: convertDateFormat(pr.date),
      }));

      console.log("🔥 Processed PR:", processed);


      console.log("🔥 Backend response:", res);
console.log("🔥 Fetched PRs:", fetched);
console.log("🔥 Owner lookup:", ownerLookup);


      setPrs(processed);
      setTotalItems(total);
      setTotalPages(total_pages);
      setPageInput(String(page));
    } catch (err) {
      console.error("PR load error:", err);
      setPrs([]);
      setTotalItems(0);
      setTotalPages(1);
    } finally {
      setIsLoading(false);
    }
  }, [page, itemsPerPage, showAll, debouncedSearch, ownerLookup, validateToken, router]);

  useEffect(() => {
  if (owners.length === 0) return; // <--- WAIT UNTIL OWNERS READY
  loadPRs();
}, [loadPRs, owners]);

  // --- GO TO PAGE ---
  const goToPage = () => {
    const n = Number(pageInput);
    if (!n) return;

    const valid = Math.max(1, Math.min(totalPages, n));
    setPage(valid);
    setPageInput(String(valid));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // --- SKELETON ---
  if (isLoading) {
    return (
      <div className="overflow-x-auto mt-20">
        <Table>
          <TableHeader>
            <TableRow>
              {[...Array(8)].map((_, i) => (
                <TableHead key={i}>
                  <Skeleton className="h-4 w-24 mx-auto" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...Array(9)].map((_, r) => (
              <TableRow key={r}>
                {[...Array(8)].map((_, c) => (
                  <TableCell key={c}>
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
      <Tabs defaultValue={showAll ? "all" : "new"} onValueChange={(v) => setShowAll(v === "all")}>
        <div className="flex items-center justify-between my-5">
          <div className="flex items-center gap-4">
            <h2 className="text-3xl font-semibold">PRs</h2>
            <TabsList>
              <TabsTrigger value="new">New PRs</TabsTrigger>
              <TabsTrigger value="all">All PRs</TabsTrigger>
            </TabsList>
          </div>

          <Button onClick={() => router.push("/procurement/add-pr")}>Add New PR</Button>
        </div>

        <TabsContent value={showAll ? "all" : "new"}>
          <PRTable data={prs} />

          {/* Pagination */}
          <div className="flex flex-col md:flex-row items-center justify-center gap-4 mt-6">
            <div className="flex items-center gap-4">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>

              <span className="text-sm">
                Page {page} / {totalPages} ({totalItems} items)
              </span>

              <Button
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                value={pageInput}
                min={1}
                max={totalPages}
                onChange={(e) => setPageInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && goToPage()}
                className="border rounded-md px-3 py-1 w-20 text-center"
              />
              <Button variant="outline" onClick={goToPage}>
                Go
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}

export default withAuth(PRsPage, [1, 2, 3, 4, 5, 7, 9, 10]);
