"use client";
import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { withAuth } from "@/components/auth/withAuth";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
// 🔹 Import our NEW dialog (adjust the path if needed)
import { PendencyUploadDialog } from "@/components/ui/pendency-upload";
import { toast } from "sonner";
import { formatDistanceToNow, subDays } from "date-fns";
import { ChevronDown, Edit3 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RemarksDialog } from "@/components/ui/remarks-dialog";

// 🔹 Import our new Service and Table
import {
  OrderSku,
  OrderSkuService,
} from "@/middleware/services/project-house/pendencyServices";
import { PendencyTable } from "@/components/pendency-table";
import { SkuSummary } from "@/components/sku-summary";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
type NestedOrderSku = OrderSku & {
  subRows?: OrderSku[];
};

type AppTab = "Pending" | "Old Pendency" | "Closed" | "Summary";

function PendencyOrdersPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<AppTab>("Pending");
  const [isLoading, setIsLoading] = useState(true);
  const [allSkus, setAllSkus] = useState<Array<OrderSku>>([]);
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [lastStockUploadTime, setLastStockUploadTime] = useState<string | null>(
    null,
  );
  const [stockDialogOpen, setStockDialogOpen] = useState(false);
  const [isRemarksDialogOpen, setIsRemarksDialogOpen] = useState(false);
  const userRole = useStore((state) => state.user?.role);
  // This state will hold the item(s) to be updated
  const [remarkUpdateData, setRemarkUpdateData] = useState<{
    items: { extern_order_no: string; sku: string }[];
    initialValue: string | null;
  } | null>(null);
  const [viewRemark, setViewRemark] = React.useState<string | null>(null);

  // Main data loading function
  const loadAllData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }

    try {
      setIsLoading(true);
      const skus = await OrderSkuService.getAllOrderSkus();
      setAllSkus(skus);
    } catch (error) {
      setAllSkus([]);
      console.error(`Pendency Data Fetching Error: ${error}`);
      toast.error("Failed to fetch pendency data.");
    } finally {
      setIsLoading(false);
    }
  };

  // Function to load the last upload time
  const fetchLastUploadTime = async () => {
    try {
      const response = await OrderSkuService.getLastUploadTime();
      setLastUploadTime(response.last_upload_time);
    } catch (error) {
      console.error("Error fetching last upload time:", error);
      setLastUploadTime(null);
    }
  };
  const fetchLastStockUploadTime = async () => {
    try {
      const response = await OrderSkuService.getLastStockUploadTime();
      setLastStockUploadTime(response.last_stock_upload_time);
    } catch (error) {
      console.error("Error fetching last stock upload time:", error);
      setLastStockUploadTime(null);
    }
  };

  // Load data on page load
  useEffect(() => {
    loadAllData();
    fetchLastUploadTime();
    fetchLastStockUploadTime();
  }, []);

  const handleEditRemark = (clickedRow: OrderSku) => {
    const selectedKeys = Object.keys(rowSelection);
    const hasSelection = selectedKeys.length > 0;

    if (hasSelection) {
      // CASE A: User has a selection. Update ALL selected rows.
      const itemsToUpdate = selectedKeys.map((key) => {
        const [extern_order_no, ...skuParts] = key.split("-");
        const sku = skuParts.join("-");
        return { extern_order_no, sku };
      });

      setRemarkUpdateData({
        items: itemsToUpdate,
        initialValue: "", // Start blank for bulk update
      });
    } else {
      // CASE B: User has NO selection. Update ONLY the row they clicked.
      setRemarkUpdateData({
        items: [
          { extern_order_no: clickedRow.extern_order_no, sku: clickedRow.sku },
        ],
        initialValue: clickedRow.remarks || null, // Use existing remark
      });
    }

    setIsRemarksDialogOpen(true); // Open the dialog
  };
  // const openBulkRemarkDialog = () => {
  //   const selectedKeys = Object.keys(rowSelection);
  //   if (selectedKeys.length === 0) {
  //     toast.info("Please select at least one item.");
  //     return;
  //   }

  //   const itemsToUpdate = selectedKeys.map((key) => {
  //     const [extern_order_no, ...skuParts] = key.split("-");
  //     const sku = skuParts.join("-");
  //     return { extern_order_no, sku };
  //   });

  //   setRemarkUpdateData({
  //     items: itemsToUpdate,
  //     initialValue: "", // For bulk, always start with a blank slate
  //   });
  //   setIsRemarksDialogOpen(true);
  // };

  // // This is passed to the Table (for SINGLE row)
  // const openSingleRemarkDialog = (row: OrderSku) => {
  //   setRemarkUpdateData({
  //     items: [{ extern_order_no: row.extern_order_no, sku: row.sku }],
  //     initialValue: row.remarks || null, // Pass existing remark
  //   });
  //   setIsRemarksDialogOpen(true);
  // };

  // This is called when the dialog "Save" button is clicked
  // In handleSaveRemarks...
  const handleSaveRemarks = async (remarks: string) => {
    if (!remarkUpdateData) return;

    toast.info(`Updating remarks for ${remarkUpdateData.items.length} item(s)...`);

    // 1. Get the new remark text (or null)
    const newRemarkText = remarks.trim() === "" ? null : remarks.trim();

    try {
      const res = await OrderSkuService.updateRemarks({
        items: remarkUpdateData.items,
        remarks: newRemarkText,
      });

      toast.success(res.message || "Remarks updated successfully!");

      // 2. Get the new "updated at" time (from response or generate it)
      const newUpdatedAt = res.updated_at || new Date().toISOString();

      // 3. Create a quick lookup Set for the items we just updated
      const updatedKeys = new Set(
        remarkUpdateData.items.map((item) => `${item.extern_order_no}-${item.sku}`),
      );

      // 4. Manually update the 'allSkus' state
      setAllSkus((prevSkus) =>
        prevSkus.map((sku) => {
          // Create the unique key for this SKU
          const skuKey = `${sku.extern_order_no}-${sku.sku}`;

          // Check if this is one of the SKUs we just updated
          if (updatedKeys.has(skuKey)) {
            // It is! Return a *new* object with the updated remarks
            return {
              ...sku,
              remarks: newRemarkText,
              remarks_updated_at: newUpdatedAt,
            };
          }

          // It's not. Return the *exact same* object
          return sku;
        }),
      );

      // 5. Clear selection and close dialog
      setRowSelection({});
      setIsRemarksDialogOpen(false); // Close dialog on success
      setRemarkUpdateData(null); // Clear update data
    } catch (err: any) {
      console.error("Remarks Update Error: ", err);
      toast.error("Failed to update remarks", { description: err.message });
    }
  };

  // 🔹 This function now gets the dates from the dialog
  const handleFileUpload = async (
    file: File,
    fromDateStr: string,
    toDateStr: string,
  ) => {
    setIsLoading(true);
    toast.info("File upload started. This may take a moment...");

    try {
      // 🔹 Call our new bulk upload service with dates
      const res = await OrderSkuService.postBulkOrderSkus(
        file,
        fromDateStr,
        toDateStr,
      );
      toast.success(res.message || "File uploaded successfully!", {
        description: `Inserted: ${res.inserted}, Updated: ${res.updated}, Closed: ${res.closed}`,
      });
      // Refresh all data on the page
      await loadAllData();
      await fetchLastUploadTime();
    } catch (err: any) {
      console.error("Pendency Uploading Error: ", err);
      if (err.status === 422) {
        toast.error("Upload Failed: Wrong File Structure", {
          description: err.body?.message,
        });
      } else if (err.status === 400) {
        toast.error("Upload Failed: Bad Request", {
          description: err.body?.message,
        });
      } else {
        toast.error("Upload Failed", { description: err.message });
      }
    } finally {
      setIsLoading(false);
      setUploadDialogOpen(false); // This will be set by the dialog itself
    }
  };

  const handleStockUpload = async (file: File) => {
    setIsLoading(true);
    toast.info("Stock upload started. Please wait...");

    try {
      const res = await OrderSkuService.postStockUpload(file);
      toast.success(res.message || "Stock uploaded successfully!", {
        description: `Updated: ${res.updated}, Skipped: ${res.skipped}`,
      });
      await fetchLastStockUploadTime();
    } catch (err: any) {
      console.error("Stock Upload Error: ", err);
      if (err.status === 422) {
        toast.error("Stock Upload Failed: Missing columns", {
          description: err.body?.message,
        });
      } else if (err.status === 400) {
        toast.error("Stock Upload Failed: Bad Request", {
          description: err.body?.message,
        });
      } else {
        toast.error("Stock Upload Failed", { description: err.message });
      }
    } finally {
      setIsLoading(false);
      setStockDialogOpen(false);
    }
  };

  // 🔹 Bulk priority toggle
  const handleUpdatePriority = async (priorityFlag: boolean) => {
    const selectedKeys = Object.keys(rowSelection);
    if (selectedKeys.length === 0) {
      toast.info("Please select items from the table first.");
      return;
    }

    const itemsToUpdate = selectedKeys.map((key) => {
      const [extern_order_no, ...skuParts] = key.split("-");
      const sku = skuParts.join("-");
      return { extern_order_no, sku };
    });

    toast.info(
      `Updating ${itemsToUpdate.length} items to ${
        priorityFlag ? "Priority" : "Normal"
      }...`,
    );

    try {
      const res = await OrderSkuService.updatePriority({
        items: itemsToUpdate,
        priority_flag: priorityFlag,
      });

      toast.success(
        res.message ||
          `Successfully ${priorityFlag ? "marked" : "removed"} priority.`,
      );
      const updatedKeys = new Set(
        itemsToUpdate.map((item) => `${item.extern_order_no}-${item.sku}`),
      );
      setAllSkus((prevSkus) =>
        prevSkus.map((sku) => {
          const skuKey = `${sku.extern_order_no}-${sku.sku}`;

          // If this is an item we just updated...
          if (updatedKeys.has(skuKey)) {
            // ...return a NEW object with the changed priority
            return {
              ...sku,
              priority_flag: priorityFlag,
            };
          }

          // ...otherwise, return the original object
          return sku;
        }),
      );
      setRowSelection({});
    } catch (err: any) {
      console.error("Priority Update Error: ", err);
      toast.error("Failed to update priority", { description: err.message });
    }
  };

  // 🔹 This filters the data based on the selected tab and search term
  // In PendencyOrdersPage.tsx

  const { groupedData, counts } = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const ninetyDaysAgo = subDays(new Date(), 90);

    const pending: OrderSku[] = [];
    const oldPendency: OrderSku[] = [];
    const closed: OrderSku[] = [];

    for (const sku of allSkus) {
      if (sku.app_status === "Closed") closed.push(sku);
      else if (new Date(sku.order_date) < ninetyDaysAgo) oldPendency.push(sku);
      else pending.push(sku);
    }

    const getUniqueOrders = (list: OrderSku[]) =>
      new Set(list.map((i) => i.extern_order_no)).size;
    const newCounts = {
      Pending: getUniqueOrders(pending),
      "Old Pendency": getUniqueOrders(oldPendency),
      Closed: getUniqueOrders(closed),
    };

    const activeList =
      activeTab === "Old Pendency"
        ? oldPendency
        : activeTab === "Closed"
          ? closed
          : pending;

    const filtered = term
      ? activeList.filter((sku) =>
          [
            sku.extern_order_no,
            sku.sku,
            sku.customer_name,
            sku.order_status,
            sku.line_status,
          ].some((v) => v?.toLowerCase().includes(term)),
        )
      : activeList;

    // Group by order no once
    const grouped = Object.values(
      filtered.reduce(
        (acc, item) => {
          (acc[item.extern_order_no] ||= []).push(item);
          return acc;
        },
        {} as Record<string, OrderSku[]>,
      ),
    ).map((items) => ({
      ...items[0],
      subRows: items.slice(1),
    }));

    return { groupedData: grouped, counts: newCounts };
  }, [allSkus, activeTab, searchTerm]);

  // 🔹 This function updates the app_status for the selected rows
  const handleUpdateStatus = async (newStatus: "Pending" | "Closed") => {
    const selectedKeys = Object.keys(rowSelection);
    if (selectedKeys.length === 0) {
      toast.info("Please select items from the table first.");
      return;
    }

    const itemsToUpdate = selectedKeys.map((key) => {
      const [extern_order_no, ...skuParts] = key.split("-");
      const sku = skuParts.join("-");
      return { extern_order_no, sku };
    });

    toast.info(`Updating ${itemsToUpdate.length} items to "${newStatus}"...`);

    try {
      const res = await OrderSkuService.updateStatus({
        items: itemsToUpdate,
        new_status: newStatus,
      });
      toast.success(res.message || "Status updated successfully!");
      const updatedKeys = new Set(
        itemsToUpdate.map((item) => `${item.extern_order_no}-${item.sku}`),
      );

      setAllSkus((prevSkus) =>
        prevSkus.map((sku) => {
          const skuKey = `${sku.extern_order_no}-${sku.sku}`;

          // If this is an item we just updated...
          if (updatedKeys.has(skuKey)) {
            // ...return a NEW object with the changed status
            return {
              ...sku,
              app_status: newStatus,
            };
          }

          // ...otherwise, return the original object
          return sku;
        }),
      );
      setRowSelection({});
    } catch (err: any) {
      console.error("Status Update Error: ", err);
      toast.error("Failed to update status", { description: err.message });
    }
  };
  const memoHandleEditRemark = React.useCallback(handleEditRemark, [rowSelection]);
  const memoHandleViewRemark = React.useCallback(setViewRemark, []);

  if (isLoading) {
    return (
      <div className="p-4">
        <div className="flex items-center justify-between gap-4 my-5">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-10 w-96" />
          <Skeleton className="h-10 w-64" />
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  // Main Page Content
  return (
    <div className="p-4">
      <Tabs
        value={activeTab}
        defaultValue="Pending"
        onValueChange={(value) => setActiveTab(value as AppTab)}
        className="w-full mb-5"
      >
        <div className="flex items-center gap-4 my-5 justify-between">
          <div className="flex items-center gap-4 mt-5">
            <h2 className="text-3xl font-semibold">Pendency</h2>
            <TabsList className="p-1">
              <TabsTrigger value="Pending">Pending ({counts.Pending})</TabsTrigger>
              <TabsTrigger value="Old Pendency">
                Old Pendency ({counts["Old Pendency"]})
              </TabsTrigger>
              <TabsTrigger value="Closed">Closed ({counts.Closed})</TabsTrigger>
              <TabsTrigger value="Summary">SKU Summary</TabsTrigger>
            </TabsList>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end text-sm text-gray-500">
              {lastUploadTime && (
                <div>
                  Pendency Updated{" "}
                  {formatDistanceToNow(new Date(lastUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
              {lastStockUploadTime && (
                <div>
                  Stock Updated{" "}
                  {formatDistanceToNow(new Date(lastStockUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <Button onClick={() => setUploadDialogOpen(true)}>
                Upload Pendency
              </Button>
              <Button onClick={() => setStockDialogOpen(true)}>Upload Stock</Button>

              {/* Existing pendency upload dialog */}
              <PendencyUploadDialog
                onUpload={handleFileUpload}
                open={uploadDialogOpen}
                setOpen={setUploadDialogOpen}
              />

              {/* New simple stock upload dialog */}
              <PendencyUploadDialog
                onUpload={(file) => handleStockUpload(file)}
                open={stockDialogOpen}
                setOpen={setStockDialogOpen}
                hideDatePickers
              />
            </div>
          </div>
        </div>
      </Tabs>

      {activeTab === "Summary" ? (
        <SkuSummary />
      ) : (
        <>
          {/* 🔹 This is the action bar for updating status */}
          <div className="flex items-center gap-2 mb-5">
            <span className="text-sm text-muted-foreground">
              {Object.keys(rowSelection).length} selected
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  disabled={Object.keys(rowSelection).length === 0}
                >
                  Update Status <ChevronDown className="h-4 w-4 ml-2" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={() => handleUpdateStatus("Pending")}>
                  Move to Pending
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleUpdateStatus("Closed")}>
                  Mark as Closed
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  disabled={Object.keys(rowSelection).length === 0}
                >
                  Update Priority <ChevronDown className="h-4 w-4 ml-2" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={() => handleUpdatePriority(true)}>
                  Mark as Priority
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleUpdatePriority(false)}>
                  Remove Priority
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {/* <Button
              variant="outline"
              disabled={Object.keys(rowSelection).length === 0}
              onClick={openBulkRemarkDialog}
            >
              Update Remarks <Edit3 className="h-4 w-4 ml-2" />
            </Button> */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRowSelection({})}
              disabled={Object.keys(rowSelection).length === 0}
            >
              Clear Selection
            </Button>
          </div>

          {/* 🔹 Our new data table */}
          <PendencyTable
            data={groupedData}
            rowSelection={rowSelection}
            setRowSelection={setRowSelection}
            onEditRemark={memoHandleEditRemark}
            onViewRemark={memoHandleViewRemark}
            userRole={userRole}
          />
          {remarkUpdateData && (
            <RemarksDialog
              open={isRemarksDialogOpen}
              setOpen={setIsRemarksDialogOpen}
              initialValue={remarkUpdateData.initialValue}
              onSubmit={handleSaveRemarks}
            />
          )}

          <Dialog open={!!viewRemark} onOpenChange={() => setViewRemark(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Full Remark</DialogTitle>
              </DialogHeader>
              <div className="py-4 text-sm whitespace-pre-wrap max-h-[60vh] overflow-y-auto">
                {viewRemark}
              </div>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}

export default withAuth(PendencyOrdersPage, [1, 2, 3, 4, 5, 7, 9, 10]);
