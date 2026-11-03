"use client";
import { useEffect, useMemo, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import {
  OpenPurchaseOrderService,
  PoVendorDetails,
} from "@/middleware/services/procurement/OpenPurchaseOrderService";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { UsersService } from "@/middleware";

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
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { Button } from "@/components/ui/button";
import { Zap, Loader2 } from "lucide-react";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { toast } from "sonner";
import { User } from "@/middleware/models/User";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import { OprTable } from "@/components/Npo-table";
import { withAuth } from "@/components/auth/withAuth";
import useTimestampStore from "@/stores/timestampStore";

import { PODetail } from "@/components/poDeatils";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";
import { InvoiceStatus } from "@/middleware/models/procurement/InvoiceStatus";
import { formatDistanceToNow } from "date-fns";
import { stat } from "fs";

export type GroupedOpr = Opr & {
  isGroupHeader?: boolean;
  poCount?: number;
  subRows?: Opr[];
  _raw_date?: string;
  _raw_due_on?: string;
  groupLevel?: 0 | 1 | 2;

  actionable_date?: Date;

  Invoice_status?: string;
  Grn_status?: string;
  Purchase_booking_status?: string;
  invoice_id?: number;
  delivery_timeline_status?: {
    has_timeline: boolean;
    milestones_count?: number;
    earliest_date?: string;
    latest_date?: string;
    is_dispatched?: boolean;
  };
};

function OpenPurchaseOrderPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [activeTab, setActiveTab] = useState("new");
  const [isLoading, setIsLoading] = useState(true);
  const [allPos, setAllPos] = useState<Array<GroupedOpr>>([]);
  const [selectedPO, setSelectedPO] = useState<Opr | null>(null);
  const user = useStore((state) => state.user);
  const [poDetailsCache, setPoDetailsCache] = useState<
    Record<string, PoVendorDetails>
  >({});
  const [loadingPo, setLoadingPo] = useState<string | null>(null);
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<{
    column: string;
    value: string;
  } | null>(null);

  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadLocked, setIsUploadLocked] = useState(false);
  const [uploadLockType, setUploadLockType] = useState<string | null>(null);

  const { globalPoLocation, globalPoRemarks, setDropdowns } =
    useProcurementDropdownStore();
  const [isExporting, setIsExporting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const isDev = Number(user?.role) === 7;
  const invalidateCache = useTimestampStore((state) => state.invalidateCache);

  const handleSyncActiveDeliveries = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    const tid = toast.loading("Syncing open/overdue POs to Active Deliveries...");
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
      const token = useStore.getState().token || localStorage.getItem("jwt_token") || localStorage.getItem("token") || "";
      const res = await fetch(`${apiBase}/procurement/monitoring/sync-open-pos-to-deliveries`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const json = await res.json();
      toast.dismiss(tid);
      if (res.ok) {
        toast.success(
          json.data?.message || "Successfully synced POs to Active Deliveries!",
          { duration: 6000 }
        );
        loadAllData();
      } else {
        toast.error(json.message || "Failed to sync POs to Active Deliveries");
      }
    } catch (error: any) {
      toast.dismiss(tid);
      toast.error(error.message || "Failed to sync POs to Active Deliveries");
    } finally {
      setIsSyncing(false);
    }
  };

  const toggleStatusFilter = (column: string, value: string) => {
    // If the user clicks "Reset" or clicks the exact same filter again, clear it
    if (
      value === "reset" ||
      (statusFilter?.column === column && statusFilter?.value === value)
    ) {
      setStatusFilter(null);
      toast.info("Filter cleared");
    } else {
      // Setting a new filter automatically replaces the previous one
      setStatusFilter({ column, value });
      toast.success(`Filtering by ${value === "✅" ? "Received" : "Pending"}`);
    }
  };

  const handleExportOverdue = async () => {
    setIsExporting(true);
    try {
      const responseData = await OpenPurchaseOrderService.exportOverduePOs({
        search_term: searchTerm,
        filter_column: statusFilter?.column,
        filter_value: statusFilter?.value,
      });

      const blob = new Blob([responseData], { type: "text/csv" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `overdue-pos-${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Overdue POs exported successfully");
    } catch (error) {
      console.error("Export failed:", error);
      toast.error("Failed to export overdue POs");
    } finally {
      setIsExporting(false);
    }
  };

  const loadAllData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }

    let Pos = globalPoLocation;

    try {
      // Get all required data
      const mrRes = await OpenPurchaseOrderService.getAllOpenPurchaseOrders();

      const [PosRes] = await Promise.all([
        fetchIfEmpty(Pos, OpenPurchaseOrderService.getAllOpenPurchaseOrders),
      ]);
      Pos = PosRes;

      setDropdowns({
        globalPoLocation: Pos,
      });

      // Create lookup maps
      const PosMap = Object.fromEntries(
        Pos.map((v) => [v.order_number, v.item_name]),
      );

      const allStatuses =
        await ProcurementPoProcessingInvoiceService.apporvedPoInvoice();

      let timelineMap: Record<string, any> = {};
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
        const tRes = await fetch(`${apiBase}/procurement/monitoring/po-timeline-status-map`);
        const tJson = await tRes.json();
        if (tJson.data) {
          timelineMap = tJson.data;
        }
      } catch (tErr) {
        console.error("Failed to load timeline status map:", tErr);
      }

      const updatedPos = await Promise.all(
        mrRes.map(async (Po) => {
          const res = allStatuses[Po.order_number] || [];
          try {
            console.log(
              "API response for apporved pr yyyyyyy uuuuu iiimm kk",
              Po.order_number,
              res,
            );
          } catch (err) {
            console.error(`Error fetching status for PO ${Po.order_number}`, err);
          }
          const hasInvoice = res.length > 0;
          const allGrnsApproved =
            hasInvoice && res.every((r: any) => r.grn_approved);
          const allPurchaseBookingsApproved =
            hasInvoice && res.every((r: any) => r.purchase_booking_approved);

          return {
            ...Po,
            id: `${Po.order_number}-${Po.item_name}`,
            _raw_date: Po.date,
            _raw_due_on: Po.due_on,
            date: Po.date ? convertDateFormat(Po.date) : "",
            due_on: Po.due_on ? convertDateFormat(Po.due_on) : "",
            Invoice_status: hasInvoice ? "✅" : "❌",
            Grn_status: allGrnsApproved ? "✅" : "❌",
            Purchase_booking_status: allPurchaseBookingsApproved ? "✅" : "❌",
            delivery_timeline_status: timelineMap[Po.order_number],
          };
        }),
      );

      // Update States
      setAllPos(updatedPos as unknown as GroupedOpr[]);
    } catch (error) {
      setAllPos([]);
      console.error(`OprData Fetching Error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [activeTab]);
  const fetchLastUploadTime = async () => {
    try {
      const response = await OpenPurchaseOrderService.getLastUploadTime();
      setLastUploadTime(response.last_upload_time);
    } catch (error) {
      console.error("Error fetching last upload time:", error);
      setLastUploadTime(null);
    }
  };

  useEffect(() => {
    fetchLastUploadTime();
  }, []);

  // Smart polling: only poll if we know it's locked, so it auto-unlocks when done.
  // Otherwise, don't poll at all to save Redis requests.
  useEffect(() => {
    const checkLock = async () => {
      try {
        const status = await OpenPurchaseOrderService.getUploadStatus();
        setIsUploadLocked(status.locked);
        setUploadLockType(status.type);
      } catch {
        // silently ignore
      }
    };

    // Check once on mount
    checkLock();

    // If currently locked, poll every 5s until unlocked
    let interval: ReturnType<typeof setInterval>;
    if (isUploadLocked) {
      interval = setInterval(checkLock, 5000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isUploadLocked]);

  const handleFetchPoDetails = async (orderNumber: string) => {
    if (poDetailsCache[orderNumber]) {
      return; // Already in cache, do nothing
    }
    setLoadingPo(orderNumber);
    try {
      const details =
        await OpenPurchaseOrderService.getPurchaseOrderDetails(orderNumber);
      setPoDetailsCache((prevCache) => ({
        ...prevCache,
        [orderNumber]: details,
      }));
    } catch (error) {
      console.error(`Failed to fetch details for PO ${orderNumber}:`, error);
      // Add an error state to the cache to prevent refetching
      setPoDetailsCache((prevCache) => ({
        ...prevCache,
        [orderNumber]: { mr_id: 0, vendor_name: "Error", vendor_number: "Could not load" },
      }));
    } finally {
      setLoadingPo(null);
    }
  };

  const { filteredPOs, counts } = useMemo(() => {
    // 1. First, create a helper function to apply Search and Status filters
    // This ensures the logic is consistent for both the main list and the tab counts
    const applyGlobalFilters = (data: GroupedOpr[]) => {
      let filtered = data;

      // Apply Status Filter (Invoice, GRN, PB dependencies)
      if (statusFilter) {
        filtered = filtered.filter((po) => {
          const isInvoiceDone = po.Invoice_status === "✅";
          const isGrnDone = po.Grn_status === "✅";

          if (statusFilter.column === "Invoice_status") {
            return po.Invoice_status === statusFilter.value;
          }
          if (statusFilter.column === "Grn_status") {
            if (statusFilter.value === "❌") {
              return isInvoiceDone && po.Grn_status === "❌";
            }
            return po.Grn_status === "✅";
          }
          if (statusFilter.column === "Purchase_booking_status") {
            if (statusFilter.value === "❌") {
              return (
                isInvoiceDone && isGrnDone && po.Purchase_booking_status === "❌"
              );
            }
            return po.Purchase_booking_status === "✅";
          }
          return true;
        });
      }

      // Apply Search Term Filter
      const term = searchTerm.trim().toLowerCase();
      if (term) {
        filtered = filtered.filter((po) =>
          [po.order_number, po.item_name, po.party_name].some(
            (val) => val?.toLowerCase().includes(term),
          ),
        );
      }
      return filtered;
    };

    // 2. Categorize all data into the three tab buckets
    const isPoOverdue = (po: Opr & { _raw_due_on?: string }) => {
      if (!po.is_open) return false;

      if (po._raw_due_on) {
        let isoDateStr = po._raw_due_on;
        const parts = po._raw_due_on.split("-");
        if (parts.length === 3 && parts[2].length === 4) {
          // DD-MM-YYYY format
          isoDateStr = `${parts[2]}-${parts[1]}-${parts[0]}`;
        }

        const dueDate = new Date(isoDateStr);
        if (!isNaN(dueDate.getTime())) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          return dueDate < today;
        }
      }

      // Fallback if due_on is missing but overdue string exists (e.g. from Tally)
      return po.overdue != null && po.overdue !== "";
    };

    const newRaw = allPos.filter((po) => po.is_open === true && !isPoOverdue(po));
    const overdueRaw = allPos.filter(
      (po) => po.is_open === true && isPoOverdue(po),
    );
    const closedRaw = allPos.filter((po) => po.is_open === false);

    // 3. Apply the Global Filters to each bucket to get dynamic counts
    const filteredNew = applyGlobalFilters(newRaw);
    const filteredOverdue = applyGlobalFilters(overdueRaw);
    const filteredClosed = applyGlobalFilters(closedRaw);

    // 4. Determine which filtered list to show based on activeTab
    let finalData: GroupedOpr[] = [];
    switch (activeTab) {
      case "new":
        finalData = filteredNew;
        break;
      case "overdue":
        finalData = filteredOverdue;
        break;
      case "closed":
        finalData = filteredClosed;
        break;
    }

    // Helper to get unique PO count
    const getUniquePOCount = (data: GroupedOpr[]) => {
      return new Set(data.map((po) => po.order_number)).size;
    };

    return {
      filteredPOs: finalData,
      counts: {
        new: getUniquePOCount(filteredNew),
        overdue: getUniquePOCount(filteredOverdue),
        closed: getUniquePOCount(filteredClosed),
      },
    };
  }, [allPos, activeTab, searchTerm, statusFilter]);

  // In OpenPurchaseOrderPage.tsx, replace the entire groupedAndSortedPOs hook with this:

  // In OpenPurchaseOrderPage.tsx, replace the groupedAndSortedPOs hook again with this new version:

  const groupedAndSortedPOs = useMemo((): GroupedOpr[] => {
    if (!filteredPOs) return [];

    // Level 0: Group all items by Party Name
    const groupedByParty = filteredPOs.reduce<Record<string, GroupedOpr[]>>(
      (acc, po) => {
        const key = po.party_name || "Unknown Party";
        if (!acc[key]) acc[key] = [];
        acc[key].push(po);
        return acc;
      },
      {},
    );

    // Process each Party group to create the final hierarchy
    const partyGroups = Object.values(groupedByParty).flatMap((posInParty) => {
      // Use flatMap to handle single-order parties
      // Level 1: Inside the party, group all items by Order Number
      const groupedByOrder = posInParty.reduce<Record<string, GroupedOpr[]>>(
        (acc, po) => {
          const key = po.order_number || "Unknown Order";
          if (!acc[key]) acc[key] = [];
          acc[key].push(po);
          return acc;
        },
        {},
      );

      // Transform each Order group based on your rules (Cases 2 & 3)
      const transformedOrderHeads = Object.values(groupedByOrder).map(
        (posInOrder) => {
          if (posInOrder.length === 1) {
            return { ...posInOrder[0], subRows: [] };
          }

          const sortedItems = [...posInOrder].sort((a, b) =>
            (a.item_name || "").localeCompare(b.item_name || ""),
          );
          const promotedItemAsParent = sortedItems[0];
          const remainingItems = sortedItems.slice(1);

          return {
            ...promotedItemAsParent,
            poCount: sortedItems.length,
            subRows: remainingItems,
          };
        },
      );

      // If the party only has one logical order group, return it directly.
      if (transformedOrderHeads.length === 1) {
        return transformedOrderHeads; // flatMap will handle the array
      }

      // ======================== NEW LOGIC STARTS HERE ========================
      // If the party has multiple orders, promote the first order to represent the party.
      const sortKey = activeTab === "closed" ? "_raw_date" : "_raw_due_on";

      const sortedOrderHeads = [...transformedOrderHeads].sort((a, b) => {
        const timeA = new Date(a[sortKey] || 0).getTime();
        const timeB = new Date(b[sortKey] || 0).getTime();
        return activeTab === "closed" ? timeB - timeA : timeA - timeB;
      });

      // The first order group becomes the representative for the entire party.
      const representativeOrderHead = sortedOrderHeads[0];

      // The rest of the order groups will become its siblings/children.
      const otherOrderHeads = sortedOrderHeads.slice(1);

      // Combine the representative's own children with the other order groups.
      const combinedSubRows = [
        ...(representativeOrderHead.subRows || []),
        ...otherOrderHeads,
      ];

      // Create the new top-level row for the party.
      return {
        ...representativeOrderHead,
        // Ensure the correct party name is on the top-level representative row.
        party_name: posInParty[0].party_name,
        // The total count is for all items in the party.
        poCount: posInParty.length,
        // Assign the newly combined children.
        subRows: combinedSubRows,
      };
      // ========================= NEW LOGIC ENDS HERE =========================
    });

    // Sort the final list of top-level rows
    const finalSortKey = activeTab === "closed" ? "_raw_date" : "_raw_due_on";

    partyGroups.sort((groupA, groupB) => {
      const timeA = new Date(groupA[finalSortKey] || 0).getTime();
      const timeB = new Date(groupB[finalSortKey] || 0).getTime();
      return activeTab === "closed" ? timeB - timeA : timeA - timeB;
    });

    return partyGroups;
  }, [filteredPOs, activeTab]);

  const handleFileUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const res = await OpenPurchaseOrderService.postBulkOpenPurchseOrders(file);
      invalidateCache();
      toast.success("File uploaded successfully!");
    } catch (err: any) {
      console.error("PO Upload Error: ", err);
      if (err.status === 409) {
        toast.error("Another upload is already in progress. Please wait.");
      } else if (err.status === 422) {
        toast.error(
          err.body?.message ||
            "Wrong file structure — please check your column headers.",
        );
      } else if (err.status === 400) {
        toast.error(
          "Unsupported file format — please upload a .csv or .xlsx file.",
        );
      } else {
        toast.error(
          err.body?.message || err.message || "Upload failed. Please try again.",
        );
      }
    } finally {
      setIsUploading(false);
      // Re-sync immediately after our upload finishes
      try {
        const status = await OpenPurchaseOrderService.getUploadStatus();
        setIsUploadLocked(status.locked);
        setUploadLockType(status.type);
      } catch {
        /* ignore */
      }
      fetchLastUploadTime(); // always refresh — shows new timestamp automatically
    }
  };

  const rows = Array.from({ length: 9 });
  const cols = Array.from({ length: 10 });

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
      {selectedPO ? (
        <div className="p-4">
          <Button variant="outline" onClick={() => setSelectedPO(null)}>
            ← Back to list
          </Button>
          <PODetail po={selectedPO} />
        </div>
      ) : (
        <Tabs
          value={activeTab}
          defaultValue="new"
          onValueChange={(value) => setActiveTab(value)}
          className="w-full"
        >
          <div className="flex items-center gap-4 my-5 justify-between">
            <div className="flex items-center gap-4">
              <h2 className="text-3xl font-semibold">POs</h2>
              <TabsList className="p-1">
                <TabsTrigger value="new">New POs ({counts.new}) </TabsTrigger>
                <TabsTrigger value="overdue">
                  Overdue POs ({counts.overdue}){" "}
                </TabsTrigger>
                <TabsTrigger value="closed">
                  Closed POs ({counts.closed}){" "}
                </TabsTrigger>
              </TabsList>
            </div>
            <div className="flex items-center gap-4">
              {lastUploadTime && (
                <div className="text-sm italic text-gray-500">
                  Updated{" "}
                  {formatDistanceToNow(new Date(lastUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
              <div className="flex flex-col items-end gap-1">
                <Button
                  onClick={async () => {
                    if (isUploading) return;
                    const tid = toast.loading("Checking lock status...");
                    try {
                      const status =
                        await OpenPurchaseOrderService.getUploadStatus();
                      toast.dismiss(tid);
                      if (status.locked) {
                        setIsUploadLocked(true);
                        setUploadLockType(status.type);
                        toast.error(
                          `Another upload (${status.type}) is already in progress. Please wait.`,
                        );
                      } else {
                        setUploadDialogOpen(true);
                      }
                    } catch {
                      toast.dismiss(tid);
                      setUploadDialogOpen(true);
                    }
                  }}
                  disabled={isUploading}
                  title={
                    isUploadLocked
                      ? `${
                          uploadLockType?.toUpperCase() ?? "An"
                        } upload is in progress (Checking...)`
                      : undefined
                  }
                >
                  {isUploading
                    ? "Uploading..."
                    : isUploadLocked
                      ? `Locked (${uploadLockType})`
                      : "Upload PO's"}
                </Button>
                {isUploadLocked && (
                  <span className="text-[10px] text-amber-500 font-medium">
                    {uploadLockType === "inventory" ? "Inventory" : "PO"} upload
                    running — locked for all users
                  </span>
                )}
              </div>
              <Button onClick={handleExportOverdue} disabled={isExporting}>
                {isExporting ? "Exporting..." : "Export Overdue CSV"}
              </Button>
              {isDev && (
                <Button
                  onClick={handleSyncActiveDeliveries}
                  disabled={isSyncing}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-sm transition-all flex items-center gap-1.5"
                  title="Dev only: Sync Open & Overdue POs of types Raw Material, Finished Goods, Job Work, Packaging Material into Active Deliveries"
                >
                  {isSyncing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Syncing...
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4 fill-amber-300 text-amber-300" />
                      Sync Active Deliveries
                    </>
                  )}
                </Button>
              )}
              <UploadFileDialog
                onUpload={handleFileUpload}
                open={uploadDialogOpen}
                setOpen={setUploadDialogOpen}
              />
            </div>
          </div>

          <OprTable
            data={groupedAndSortedPOs}
            onSelect={setSelectedPO}
            detailsCache={poDetailsCache}
            loadingPo={loadingPo}
            onFetchDetails={handleFetchPoDetails}
            statusFilter={statusFilter}
            onToggleStatusFilter={toggleStatusFilter}
          />
        </Tabs>
      )}
    </>
  );
}

export default withAuth(OpenPurchaseOrderPage, [1, 2, 4, 7, 10]);
