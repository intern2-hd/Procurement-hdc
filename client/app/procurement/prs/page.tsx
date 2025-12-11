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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

function PRsPage() {
  const searchTerm = useSearchStore((s) => s.searchTerm || "");
  const validateToken = useStore((s) => s.validationToken);

  const router = useRouter();

  // --- UI State ---
  const [isLoading, setIsLoading] = useState(true);
  const [allOpenPrs, setAllOpenPrs] = useState([]);
  const [closedPrs, setClosedPrs] = useState([]);
  const [owners, setOwners] = useState([]);
  const [activeTab, setActiveTab] = useState("new");
  const [showAll, setShowAll] = useState(false);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const itemsPerPage = 30;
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
  }, [debouncedSearch, activeTab]);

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
      ]),
    );
  }, [owners]);

  // --- MAIN PR LOADER ---
  //   const loadData = useCallback(async () => {
  //     const valid = await validateToken();
  //     if (!valid) return router.push("/auth/login");

  //     try {
  //       setIsLoading(true);

  //       const openRes = await PRService.getNewPRs(1, 1000, ""); // Fetch a large batch (limit 1000) or adjust API to get all

  //       // 2. Fetch CLOSED PRs (Paginated, filtered by search)
  //       // Note: We MUST use pagination/search for closed PRs as there could be too many.
  //       const closedRes = await PRService.getClosedPRs(page, itemsPerPage, debouncedSearch);

  //       // 3. Process all fetched data using the owner lookup
  //       const processPrs = (prsArray) => prsArray.map(pr => ({
  //         ...pr,
  //         owner: ownerLookup[pr.owner] || String(pr.owner || ""),
  //         date: convertDateFormat(pr.date),
  //       }));
  //
  //       // Store all open PRs
  //       setAllOpenPrs(processPrs(openRes.prs || []));

  //       // Store closed PRs and set pagination details for the closed tab
  //       if (activeTab === "closed") {
  //           setClosedPrs(processPrs(closedRes.prs || []));
  //           setTotalItems(closedRes.total || 0);
  //           setTotalPages(closedRes.total_pages || 1);
  //           setPageInput(String(page));
  //       } else {
  //           // If the user is on 'new' or 'approved', we reset closedPrs to avoid mixing data
  //           setClosedPrs([]);
  //       }
  //     } catch (err) {
  //       console.error("PR load error:", err);
  //       setAllOpenPrs([]);
  //       setClosedPrs([]);
  //       setTotalItems(0);
  //       setTotalPages(1);
  //     } finally {
  //       setIsLoading(false);
  //     }
  //   }, [page, itemsPerPage, activeTab, debouncedSearch, ownerLookup, validateToken, router]);
  const loadOpenPrs = useCallback(async () => {
    const valid = await validateToken();
    if (!valid) return router.push("/auth/login");

    try {
      setIsLoading(true); // 1. Fetch ALL OPEN PRs (New & Approved) - Fetch a large batch

      const openRes = await PRService.getNewPRs(1, 1000, ""); // 2. Process fetched data using the owner lookup
      const processPrs = (prsArray) =>
        prsArray.map((pr) => ({
          ...pr,
          owner: ownerLookup[pr.owner] || String(pr.owner || ""),
          date: convertDateFormat(pr.date),
        }));

      setAllOpenPrs(processPrs(openRes.prs || []));
    } catch (err) {
      console.error("Open PR load error:", err);
      setAllOpenPrs([]);
    } finally {
      setIsLoading(false);
    }
  }, [ownerLookup, validateToken, router]);
  const loadClosedPrs = useCallback(async () => {
    const valid = await validateToken();
    if (!valid) return router.push("/auth/login");

    if (activeTab !== "closed") return; // Only run if on the closed tab

    try {
      setIsLoading(true);

      const closedRes = await PRService.getClosedPRs(
        page,
        itemsPerPage,
        debouncedSearch,
      );

      const processPrs = (prsArray) =>
        prsArray.map((pr) => ({
          ...pr,
          owner: ownerLookup[pr.owner] || String(pr.owner || ""),
          date: convertDateFormat(pr.date),
        }));

      setClosedPrs(processPrs(closedRes.prs || []));
      setTotalItems(closedRes.total || 0);
      setTotalPages(closedRes.total_pages || 1);
      setPageInput(String(page));
    } catch (err) {
      console.error("Closed PR load error:", err);
      setClosedPrs([]);
      setTotalItems(0);
      setTotalPages(1);
    } finally {
      setIsLoading(false);
    }
  }, [
    page,
    itemsPerPage,
    activeTab,
    debouncedSearch,
    ownerLookup,
    validateToken,
    router,
  ]);

  useEffect(() => {
    if (owners.length > 0 && allOpenPrs.length === 0) {
      loadOpenPrs();
    }
  }, [loadOpenPrs, owners]);

  // --- CLOSED TAB FETCH (Only runs when closed tab is active, or page/search changes) ---
  useEffect(() => {
    if (owners.length > 0 && activeTab === "closed") {
      loadClosedPrs();
    }
  }, [loadClosedPrs, owners, activeTab, page, debouncedSearch]);

  // --- GO TO PAGE ---
  const goToPage = () => {
    const n = Number(pageInput);
    if (!n) return;

    const valid = Math.max(1, Math.min(totalPages, n));
    setPage(valid);
    setPageInput(String(valid));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const { filteredPrs, counts, openPrsPage, openPrsTotalPages, openPrsTotalItems } =
    useMemo(() => {
      // Start with ALL open PRs
      const openData = allOpenPrs; // 1. Filter by status (New vs Approved)

      const newPrs = openData.filter((pr) => pr.is_new && !pr.pr_approved_date);
      const approvedPrs = openData.filter((pr) => pr.is_new && pr.pr_approved_date); // 2. Calculate counts

      const newCounts = {
        new: newPrs.length,
        approved: approvedPrs.length,
        closed: closedPrs.length, // Use the state from the API call
      }; // 3. Select the correct dataset based on the active tab

      let currentData = [];
      if (activeTab === "new") {
        currentData = newPrs;
      } else if (activeTab === "approved") {
        currentData = approvedPrs;
      } else {
        // If 'closed', we use the data from the API call, bypassing the client-side filter here
        return {
          filteredPrs: closedPrs,
          counts: newCounts,
          openPrsPage: 1,
          openPrsTotalPages: 1,
          openPrsTotalItems: 0,
        };
      } // 4. Apply search filter (for New/Approved tabs)

      const term = debouncedSearch.toLowerCase();
      const searchedData = term
        ? currentData.filter((po) =>
            [po.id, po.owner, po.date].some(
              (val) => String(val)?.toLowerCase().includes(term),
            ),
          )
        : currentData; // 5. Apply Client-side Pagination (for New/Approved tabs)

      const totalItems = searchedData.length;
      const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
      const start = (page - 1) * itemsPerPage;
      const end = start + itemsPerPage;
      const paginatedData = searchedData.slice(start, end);
      return {
        filteredPrs: paginatedData,
        counts: newCounts,
        openPrsPage: page,
        openPrsTotalPages: totalPages,
        openPrsTotalItems: totalItems,
      };
    }, [allOpenPrs, activeTab, debouncedSearch, page, closedPrs, itemsPerPage]);

  // Use the correct pagination data based on the active tab
  const displayPrs = activeTab === "closed" ? closedPrs : filteredPrs;
  const displayPage =
    activeTab === "closed" ? page : filteredPrs.length > 0 ? page : 1;
  const displayTotalPages = activeTab === "closed" ? totalPages : openPrsTotalPages;
  const displayTotalItems = activeTab === "closed" ? totalItems : openPrsTotalItems;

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
      <Tabs
        value={activeTab}
        defaultValue="new"
        onValueChange={(v) => {
          setActiveTab(v);
          setPage(1); // Reset page on tab switch
          setPageInput("1");
        }}
        className="w-full" // Add w-full for full-width control
      >
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-3xl font-semibold mb-3">PRs</h2>

            <TabsList className="p-1">
              <TabsTrigger
                value="new"
                // className="data-[state=active]:bg-white data-[state=active]:shadow-sm px-5 py-2 rounded-md"
              >
                New PRs ({counts.new})
              </TabsTrigger>

              <TabsTrigger
                value="approved"
                // className="data-[state=active]:bg- data-[state=active]:shadow-sm px-5 py-2 rounded-md"
              >
                Approved PRs ({counts.approved})
              </TabsTrigger>

              <TabsTrigger
                value="closed"
                // className="data-[state=active]:bg-white data-[state=active]:shadow-sm px-5 py-2 rounded-md"
              >
                Closed PRs
              </TabsTrigger>
            </TabsList>
          </div>

          <Button onClick={() => router.push("/procurement/add-pr")}>
            Add New PR
          </Button>
        </div>
        <TabsContent value={activeTab}>
                    <PRTable data={displayPrs} />         {" "}
          {/* Pagination (uses display variables) */}         {" "}
          <div className="flex flex-wrap items-center justify-between mt-6 gap-4 px-2 py-3 border rounded-lg p-1 shadow-sm">
            {/* Left: Prev/Next */}
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                disabled={displayPage <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>

              <Button
                variant="outline"
                disabled={displayPage >= displayTotalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>

            {/* Center: Info */}
            <div className="text-sm font-medium text-muted-foreground">
              Page <span className="font-semibold">{displayPage}</span> /{" "}
              {displayTotalPages}
              {"  "}({displayTotalItems} items)
            </div>

            {/* Right: Go To Page */}
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={pageInput}
                min={1}
                max={displayTotalPages}
                onChange={(e) => setPageInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && goToPage()}
                className="border border-input rounded-md px-3 py-1 w-20 text-center"
              />
              <Button variant="outline" onClick={goToPage}>
                Go
              </Button>
            </div>
          </div>
                 {" "}
        </TabsContent>
             {" "}
      </Tabs>
         {" "}
    </>
  );
}
export default withAuth(PRsPage, [1, 2, 3, 4, 5, 7, 9, 10]);
