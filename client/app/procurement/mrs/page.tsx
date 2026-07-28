"use client";

import { useEffect, useMemo, useState } from "react";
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

  const { globalVendors, globalMRType, globalOwners, setDropdowns } =
    useProcurementDropdownStore();
  const invalidateCache = useTimestampStore((state) => state.invalidateCache);

  const loadAllData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
    }

    let vendors = globalVendors;
    let mrtypes = globalMRType;
    let owners = globalOwners;

    try {
      // Get all required data
      const mrRes = await (showAll ? MRService.getAllMRs() : MRService.getNewMRs());

      const [vendorsRes, mrtypesRes, ownersRes] = await Promise.all([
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
      const updatedMRs = mrRes.map((mr) => ({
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
  }, [showAll]);

  // Continuous polling every 5s to sync lock state across all users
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
    checkLock();
    const interval = setInterval(checkLock, 5000);
    return () => clearInterval(interval);
  }, []);

  // Filter MRs based on search term
  const filteredMRs = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return allMRs;

    return allMRs.filter((c) => {
      const ownermatch = c.owner.toLowerCase().includes(term);
      const typematch = c.type.toLowerCase().includes(term);
      const vendormatch = c.vendor_code.toLowerCase().includes(term);
      const detailsmatch = c.details.toLowerCase().includes(term);
      const idmatch = String(c.id).includes(term);

      return ownermatch || typematch || vendormatch || detailsmatch || idmatch;
    });
  }, [allMRs, searchTerm]);

  // Function to implement on file upload Inventory
  const handleFileUpload = async (file: File) => {
    setIsUploading(true);
    try {
      const res = await InventoryService.postBulkInventory(file);
      invalidateCache();
      toast.success("File uploaded successfully!");
    } catch (err: any) {
      console.error("Inventory Uploading Error: ", err);
      if (err.status === 409) {
        toast.error("Another upload is already in progress. Please wait.");
      } else if (err.status == 422) {
        toast.error("Wrong File Structure");
      } else if (err.status == 400) {
        toast.error("Unsupported File Format");
      } else {
        toast.error(err.message);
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
                  if (isUploading || isUploadLocked) return;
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
                disabled={isUploading || isUploadLocked}
                title={isUploadLocked ? `${uploadLockType?.toUpperCase() ?? "An"} upload is in progress` : undefined}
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
              onUpload={handleFileUpload}
              open={uploadDialogOpen}
              setOpen={setUploadDialogOpen}
            />
            <Button onClick={() => router.push("/procurement/add-mr")}>
              Add New PO-REQs
            </Button>
          </div>
        </div>

        <TabsContent value={showAll ? "all" : "new"} className="mt-0">
          {/* MR Table */}
          <MRTable data={filteredMRs} onVendorInformed={loadAllData} />
        </TabsContent>
      </Tabs>
    </>
  );
}

export default withAuth(MRsPage, [1, 2, 7]);
