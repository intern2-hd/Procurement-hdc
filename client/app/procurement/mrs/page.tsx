"use client";

import { useEffect, useRef, useState } from "react";
import { MRTable } from "@/components/mr-table";
import useSearchStore from "@/stores/searchStore";
import { MRService } from "@/middleware/services/procurement/MRService";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { MRType } from "@/middleware/models/procurement/MRType";
import { MRTypeService } from "@/middleware/services/procurement/MRTypeService";
import { UsersService } from "@/middleware";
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
import { convertDateFormat } from "@/middleware/functions/dataUpdate";
import { Button } from "@/components/ui/button";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { User } from "@/middleware/models/User";
import { fetchIfEmpty } from "@/middleware/functions/fetchIfEmpty";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import useTimestampStore from "@/stores/timestampStore";

function MRsPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  // Debounced search: wait 500ms after user stops typing before firing API call
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 500);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [searchTerm]);

  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [allMRs, setAllMRs] = useState<Array<any>>([]);
  const [allVendors, setAllVendors] = useState<Array<User>>([]);
  const [allTypes, setAllTypes] = useState<Array<MRType>>([]);
  const [allOwners, setAllOwners] = useState<Array<any>>([]);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadLocked, setIsUploadLocked] = useState(false);
  const [uploadLockType, setUploadLockType] = useState<string | null>(null);

  // Pagination states
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [total, setTotal] = useState(0);

  const { globalVendors, globalMRType, globalOwners, setDropdowns } =
    useProcurementDropdownStore();
  const invalidateCache = useTimestampStore((state) => state.invalidateCache);

  // Reset page to 1 on debounced search term change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const loadAllData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }

    let vendors = globalVendors;
    let mrtypes = globalMRType;
    let owners = globalOwners;

    try {
      // Fire MR fetch and dropdown fetches in parallel
      const [mrRes, vendorsRes, mrtypesRes, ownersRes] = await Promise.all([
        showAll
          ? MRService.getAllMRs(page, limit, debouncedSearch)
          : MRService.getNewMRs(page, limit, debouncedSearch),
        fetchIfEmpty(vendors, UsersService.getAllVendors),
        fetchIfEmpty(mrtypes, MRTypeService.getAllMRTypes),
        fetchIfEmpty(owners, UsersService.getAllUser),
      ]);
      vendors = vendorsRes;
      mrtypes = mrtypesRes;
      owners = ownersRes;

      // Update Zustand store
      setDropdowns({
        globalVendors: vendors,
        globalMRType: mrtypes,
        globalOwners: owners,
      });

      let mrList = [];
      if (mrRes && mrRes.data) {
        mrList = mrRes.data;
        setTotal(mrRes.total || 0);
      } else {
        mrList = mrRes || [];
        setTotal(mrList.length);
      }

      // Create lookup maps
      const vendorMap = Object.fromEntries(
        vendors.map((v) => [
          v.id,
          {
            name: v.name,
            phone: v.phone_number || "",
          },
        ]),
      );
      const typeMap = Object.fromEntries(mrtypes.map((t) => [t.id, t.name]));
      const ownerMap = Object.fromEntries(
        owners.map((u: { id: any; email: string }) => [
          u.id,
          u.email.split("@")[0].split(".")[0].toLowerCase(),
        ]),
      );

      // Replace foreign keys in MRs and change date format
      const updatedMRs = mrList.map((mr: any) => ({
        ...mr,
        vendor_code: vendorMap[mr.vendor_code]?.name || "",
        vendor_name: vendorMap[mr.vendor_code]?.name || "",
        vendor_phone: vendorMap[mr.vendor_code]?.phone || "",
        owner: ownerMap[mr.owner] || "",
        type: typeMap[mr.type] || "",
        date: convertDateFormat(mr.date),
        snooze_date: convertDateFormat(mr.snooze_date),
      }));

      // Update States
      setAllMRs(updatedMRs);
      setAllVendors(vendors);
      setAllTypes(mrtypes);
      setAllOwners(owners);
    } catch (error) {
      setAllMRs([]);
      console.error(`MR Data Fetching Error: ${error}`);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchLastUploadTime = async () => {
    try {
      const res = await InventoryService.getLastUploadTime();
      setLastUploadTime(res.last_upload_time);
    } catch (error) {
      console.error("Error fetching last upload time:", error);
    }
  };

  useEffect(() => {
    loadAllData();
    fetchLastUploadTime();
  }, [showAll, page, limit, debouncedSearch]);

  // Smart polling: only poll if we know it's locked, so it auto-unlocks when done.
  // Otherwise, don't poll at all to save Redis requests.
  useEffect(() => {
    const checkLock = async () => {
      try {
        const status = await InventoryService.getUploadStatus();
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

  // Backend now handles all searching via the debouncedSearch param.
  // No client-side filter needed — allMRs already contains the server-filtered results.

  const inventoryUploadOptions = [
    { label: "Godown", value: "godown" },
    { label: "Aging Analysis", value: "aging_analysis" },
  ];

  // Function to implement on file upload Inventory
  const handleFileUpload = async (file: File, uploadType?: string) => {
    setIsUploading(true);
    try {
      if (uploadType === "godown") {
        const res = await InventoryService.postBulkGodownInventory(file);
        toast.success(res.message || "Godown inventory uploaded successfully!");
      } else {
        const res = await InventoryService.postBulkInventory(file, uploadType);
        invalidateCache();
        toast.success(res.message || "File uploaded successfully!");
      }
    } catch (err: any) {
      console.error("Inventory Uploading Error: ", err);
      if (err.status === 409) {
        toast.error("Another upload is already in progress. Please wait.");
      } else if (err.status == 422) {
        toast.error("Wrong File Structure");
      } else if (err.status == 400) {
        toast.error(err.body?.message || err.message || "Unsupported File Format");
      } else {
        toast.error(err.body?.message || err.message);
      }
    } finally {
      setIsUploading(false);
      // Re-sync immediately after our upload finishes
      try {
        const status = await InventoryService.getUploadStatus();
        setIsUploadLocked(status.locked);
        setUploadLockType(status.type);
      } catch { /* ignore */ }
      fetchLastUploadTime();
    }
  };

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
          setPage(1); // Reset page on tab switch
        }}
        className="w-full"
      >
        <div className="flex items-center gap-4 my-5 justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-3xl font-semibold">Po-Reqs</h2>
            <TabsList className="p-1">
              <TabsTrigger value="new">New PO-REQs</TabsTrigger>
              <TabsTrigger value="all">Completed PO-REQS</TabsTrigger>
            </TabsList>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end gap-1">
              <Button
                onClick={async () => {
                  if (isUploading) return;
                  const tid = toast.loading("Checking lock status...");
                  try {
                    const status = await InventoryService.getUploadStatus();
                    toast.dismiss(tid);
                    if (status.locked) {
                      setIsUploadLocked(true);
                      setUploadLockType(status.type);
                      toast.error(`Another upload (${status.type}) is already in progress. Please wait.`);
                    } else {
                      setUploadDialogOpen(true);
                    }
                  } catch {
                    toast.dismiss(tid);
                    setUploadDialogOpen(true);
                  }
                }}
                disabled={isUploading}
                title={isUploadLocked ? `${uploadLockType?.toUpperCase() ?? "An"} upload is in progress (Checking...)` : undefined}
              >
                {isUploading ? "Uploading..." : isUploadLocked ? `Locked (${uploadLockType})` : "Upload Inventory"}
              </Button>
              {isUploadLocked && (
                <span className="text-[10px] text-amber-500 font-medium">
                  {uploadLockType === "inventory" ? "Inventory" : "PO"} upload running — locked for all users
                </span>
              )}
              {lastUploadTime && !isUploadLocked && (
                <span className="text-[10px] text-muted-foreground">
                  Last Uploaded:{" "}
                  {formatDistanceToNow(new Date(lastUploadTime), {
                    addSuffix: true,
                  })}
                </span>
              )}
            </div>
            <UploadFileDialog
              title="Upload Inventory"
              onUpload={handleFileUpload}
              open={uploadDialogOpen}
              setOpen={setUploadDialogOpen}
              showUploadOptions={true}
              customOptions={inventoryUploadOptions}
              defaultOption="aging_analysis"
            />
            <Button onClick={() => router.push("/procurement/add-mr")}>
              Add New PO-REQs
            </Button>
          </div>
        </div>

        <TabsContent value={showAll ? "all" : "new"} className="mt-0">
          {/* MR Table */}
          <MRTable 
            data={allMRs} 
            onVendorInformed={loadAllData} 
            showPagination={true}
            serverPagination={{
              page,
              limit,
              total,
              onPageChange: setPage,
              onLimitChange: setLimit
            }}
            {...(showAll && { 
              initialState: { sorting: [{ id: "id", desc: true }] }
            })}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}

export default withAuth(MRsPage, [1, 2, 7], [270, 294, 16]);
