"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useCallback } from "react";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { useRouter } from "next/navigation";
import { withAuth } from "@/components/auth/withAuth";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import GapTicketCreatorModal from "../GapTicketCreatorModal";
import { User } from "@/middleware/models/User";
import { UsersService } from "@/middleware";
import { Product, ProductsService } from "@/middleware";
import { AddPlaceholderOrderDialog } from "./AddPlaceholderOrderDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OrderSummary } from "../order-summary";

// 🔹 Import our NEW dialog (adjust the path if needed)
const PendencyUploadDialog = dynamic(() =>
  import("@/components/ui/pendency-upload").then((mod) => mod.PendencyUploadDialog),
);
import { toast } from "sonner";
import { format, formatDistanceToNow, subDays } from "date-fns";
import { ChevronDown, Edit3, Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
const RemarksDialog = dynamic(() =>
  import("@/components/ui/remarks-dialog").then((mod) => mod.RemarksDialog),
);

// 🔹 Import our new Service and Table
import {
  OrderSku,
  OrderSkuService,
  SkuTicketDetail,
} from "@/middleware/services/project-house/pendencyServices";
import { TicketDetailsTable } from "@/components/TicketDetailsTable";
import { PendencyTable } from "@/components/pendency-table";
const SkuSummary = dynamic(
  () => import("@/components/sku-summary").then((mod) => mod.SkuSummary),
  {
    // Optional: Add a loading skeleton while this component is fetched
    loading: () => <p>Loading summary...</p>,
  },
);
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import useTimestampStore from "@/stores/timestampStore";

type NestedOrderSku = OrderSku & {
  subRows?: OrderSku[];
};

type AppTab = "Pending" | "Actions" | "Old Pendency" | "Closed" | "Summary";

// interface PendencyClientPageProps {
//   initialAllSkus: OrderSku[];
//   initialActionableSkus: OrderSku[];
//   initialLastUploadTime: string | null;
//   initialLastStockUploadTime: string | null;
//   userRole: number | undefined; // Pass user role from server/auth
// }

function PendencyClientPage() {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<AppTab>("Pending");
  const [isLoading, setIsLoading] = useState(true);
  const [allSkus, setAllSkus] = useState<Array<OrderSku>>([]);
  const [actionableSkus, setActionableSkus] = useState<Array<OrderSku>>([]);
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);
  const [lastStockUploadTime, setLastStockUploadTime] = useState<string | null>(
    null,
  );
  const [ticketModalData, setTicketModalData] = useState<{
    isOpen: boolean;
    title: string;
    sku: string | null;
    activeTicketTab: "pendency" | "inventory";
    items: {
      pendency: SkuTicketDetail[];
      inventory: SkuTicketDetail[];
    } | null;
  }>({
    isOpen: false,
    title: "",
    sku: null,
    items: null,
  });
  const [isTicketModalLoading, setIsTicketModalLoading] = useState(false);
  const [gapModalSkus, setGapModalSkus] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isGapModalOpen, setIsGapModalOpen] = useState(false);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [stockDialogOpen, setStockDialogOpen] = useState(false);
  const [placeholderDialogOpen, setPlaceholderDialogOpen] = useState(false);
  const [isRemarksDialogOpen, setIsRemarksDialogOpen] = useState(false);
  const [isPriorityDialogOpen, setIsPriorityDialogOpen] = useState(false);
  const [actionableDate, setActionableDate] = useState<Date | undefined>(undefined);
  const [transporter, setTransporter] = useState<string>("");
  const userRole = useStore((state) => state.user?.role);
  const invalidateCache = useTimestampStore((state) => state.invalidateCache);

  // --- Loading states for double-click prevention ---
  const [isStatusUpdating, setIsStatusUpdating] = useState(false);
  const [isPriorityUpdating, setIsPriorityUpdating] = useState(false);
  const [isRemarksUpdating, setIsRemarksUpdating] = useState(false);

  // 🔹 Closed Tab Pagination State
  const [closedSkus, setClosedSkus] = useState<OrderSku[]>([]);
  const [closedPage, setClosedPage] = useState(1);
  const [closedTotalPages, setClosedTotalPages] = useState(1);
  const [closedTotalOrders, setClosedTotalOrders] = useState(0);
  const [isFetchingClosed, setIsFetchingClosed] = useState(false);

  // This state will hold the item(s) to be updated
  const [remarkUpdateData, setRemarkUpdateData] = useState<{
    items: { extern_order_no: string; sku: string }[];
    initialValue: string | null;
  } | null>(null);
  const [viewRemark, setViewRemark] = React.useState<string | null>(null);

  // Main data loading function (Pending + Actions)
  const loadAllData = async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }

    try {
      setIsLoading(true); // Load both sets of data in parallel
      const [skus, actionsData, allProds, users] = await Promise.all([
        OrderSkuService.getAllOrderSkus(),
        OrderSkuService.getActionableOrders(), // Our new service call
        ProductsService.getAllProducts(),
        UsersService.getAllUser(),
      ]);
      setAllSkus(skus);
      setActionableSkus(actionsData); // Set the new state
      setAllProducts(allProds);
      setAllUsers(users);
    } catch (error) {
      setAllSkus([]);
      setActionableSkus([]); // Also clear this on error
      setAllProducts([]);
      setAllUsers([]);
      console.error(`Pendency Data Fetching Error: ${error}`);
      toast.error("Failed to fetch pendency data.");
    } finally {
      setIsLoading(false);
    }
  };

  const loadClosedOrders = useCallback(
    async (page: number, search: string, isLoadMore: boolean = false) => {
      try {
        setIsFetchingClosed(true);
        const res = await OrderSkuService.getClosedOrders(page, 20, search);
        if (isLoadMore) {
          setClosedSkus((prev) => [...prev, ...res.items]);
        } else {
          setClosedSkus(res.items);
        }
        setClosedTotalPages(res.pages);
        setClosedTotalOrders(res.total_orders);
      } catch (err) {
        console.error("Failed to load closed orders", err);
        toast.error("Failed to load closed orders");
      } finally {
        setIsFetchingClosed(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (activeTab === "Closed") {
      const handler = setTimeout(() => {
        setClosedPage(1); // Reset page on new search
        loadClosedOrders(1, searchTerm, false);
      }, 400); // Debounce search
      return () => clearTimeout(handler);
    }
  }, [activeTab, searchTerm, loadClosedOrders]);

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

  const handleRaisePendencyTicket = (skuData: SkuQty[]) => {
    if (skuData.length === 0) {
      toast.info("Select SKUs with a positive Gap Quantity first.");
      return;
    }
    setGapModalSkus(skuData);
    setIsGapModalOpen(true);
  };

  const handleTicketSummaryClick = async (
    sku: string,
    totalQty: number,
    type: "pendency" | "inventory",
  ) => {
    if (totalQty === 0) return;

    setIsTicketModalLoading(true);
    setTicketModalData({
      isOpen: true,
      title: `Active Tickets for ${sku}`,
      sku,
      activeTicketTab: type,
      items: null,
    });

    try {
      const res = await OrderSkuService.getSkuTickets(sku);
      setTicketModalData((prev) => ({
        ...prev,
        items: res,
      }));
    } finally {
      setIsTicketModalLoading(false);
    }
  };

  // Create memoized version to pass to SkuSummary (Optional, but good practice)
  const memoHandleTicketSummaryClick = React.useCallback(
    handleTicketSummaryClick,
    [],
  );

  const handleTicketCreationSuccess = () => {
    // 1. Reload all primary data (Pendency Skus, Actions, and Products)
    // This will refresh the SkuSummary table, making the newly requested gap disappear.
    loadAllData();

    // 2. Clear the modal's input data and close it
    setGapModalSkus([]);
    setIsGapModalOpen(false);

    toast.success("Summary data refreshed.");
  };

  const handleEditRemark = (clickedRow: OrderSku) => {
    const selectedKeys = Object.keys(rowSelection);
    const hasSelection = selectedKeys.length > 0;
    // Pre-fill date picker with existing date or today
    const existingDate = clickedRow.actionable_date
      ? new Date(clickedRow.actionable_date)
      : undefined;
    setActionableDate(existingDate);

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
  const handleSaveRemarks = async (remarks: string, date: Date | undefined) => {
    if (!remarkUpdateData) return;
    if (!date) {
      toast.error("Please select an actionable date.");
      return;
    }
    const formattedDate = format(date, "yyyy-MM-dd");

    toast.info(`Updating remarks for ${remarkUpdateData.items.length} item(s)...`);

    // 1. Get the new remark text (or null)
    const newRemarkText = remarks.trim() === "" ? null : remarks.trim();

    setIsRemarksUpdating(true);
    try {
      const res = await OrderSkuService.updateRemarks({
        items: remarkUpdateData.items,
        remarks: newRemarkText,
        actionable_date: formattedDate, // Pass the date
      });
      toast.success(res.message || "Remarks updated successfully!");

      // 2. Get the new "updated at" time (from response or generate it)
      const newUpdatedAt = res.updated_at || new Date().toISOString();
      const newActionableDate = res.actionable_date || formattedDate;

      // 3. Create a quick lookup Set for the items we just updated
      const updatedKeys = new Set(
        remarkUpdateData.items.map((item) => `${item.extern_order_no}-${item.sku}`),
      );
      const updateSkuLogic = (sku: OrderSku) => {
        const skuKey = `${sku.extern_order_no}-${sku.sku}`;
        if (updatedKeys.has(skuKey)) {
          return {
            ...sku,
            remarks: newRemarkText,
            remarks_updated_at: newUpdatedAt,
            actionable_date: newActionableDate, // <-- Update date
            actionable_date_updated_at:
              res.actionable_date_updated_at || new Date().toISOString(),
          };
        }
        return sku;
      };

      // 4. Manually update BOTH allSkus and actionableSkus (no extra API call)
      setAllSkus((prevSkus) => prevSkus.map(updateSkuLogic));
      setActionableSkus((prev) => {
        let updated = prev.map(updateSkuLogic);
        if (!newRemarkText) {
          // If remark was cleared, remove from actionable if it has no priority
          updated = updated.filter((s) => {
            const wasUpdated = updatedKeys.has(`${s.extern_order_no}-${s.sku}`);
            return !wasUpdated || s.priority_flag;
          });
        } else {
          // If remark was set, add to actionable if not already there
          const existingKeys = new Set(
            updated.map((s) => `${s.extern_order_no}-${s.sku}`),
          );
          const newlyActionable = allSkus
            .filter((s) => updatedKeys.has(`${s.extern_order_no}-${s.sku}`))
            .filter((s) => !existingKeys.has(`${s.extern_order_no}-${s.sku}`))
            .map(updateSkuLogic);
          updated = [...newlyActionable, ...updated];
        }
        return updated;
      });

      // 5. Clear selection and close dialog
      setRowSelection({});
      setIsRemarksDialogOpen(false); // Close dialog on success
      setRemarkUpdateData(null); // Clear update data
    } catch (err: any) {
      console.error("Remarks Update Error: ", err);
      toast.error("Failed to update remarks", { description: err.message });
    } finally {
      setIsRemarksUpdating(false);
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
      invalidateCache();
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
      invalidateCache();
      toast.success(res.message || "Stock uploaded successfully!", {
        description: `Updated: ${res.updated}, Skipped: ${res.skipped}, Reset: ${res.reset}, Total_uploaded: ${res.total_uploaded}`,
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
  const handleUpdatePriority = async (priorityFlag: boolean, actionDate?: Date) => {
    const selectedKeys = Object.keys(rowSelection);
    if (selectedKeys.length === 0) {
      toast.info("Please select items from the table first.");
      return;
    }
    if (priorityFlag && !actionDate) {
      // User clicked "Mark as Priority", so we open the dialog
      setActionableDate(undefined); // Reset date to today
      setTransporter(""); // Reset transporter
      setIsPriorityDialogOpen(true);
      return; // Stop here, wait for dialog input
    }
    const formattedDate = actionDate ? format(actionDate, "yyyy-MM-dd") : undefined;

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

    setIsPriorityUpdating(true);
    try {
      const res = await OrderSkuService.updatePriority({
        items: itemsToUpdate,
        priority_flag: priorityFlag,
        actionable_date: formattedDate, // Pass the date (or undefined)
        transporter: transporter || undefined,
      });

      toast.success(
        res.message ||
          `Successfully ${priorityFlag ? "marked" : "removed"} priority.`,
      );
      const updatedKeys = new Set(
        itemsToUpdate.map((item) => `${item.extern_order_no}-${item.sku}`),
      );
      const newActionableDate = res.actionable_date || formattedDate;
      const updateSkuLogic = (sku: OrderSku) => {
        const skuKey = `${sku.extern_order_no}-${sku.sku}`;
        if (updatedKeys.has(skuKey)) {
          return {
            ...sku,
            priority_flag: priorityFlag, // Only set date if we are setting priority
            actionable_date: priorityFlag ? newActionableDate : sku.actionable_date,
            actionable_date_updated_at:
              res.actionable_date_updated_at || new Date().toISOString(),
            transporter: priorityFlag && transporter ? transporter : sku.transporter,
          };
        }
        return sku;
      };
      setAllSkus((prevSkus) => prevSkus.map(updateSkuLogic));
      // Optimistic update for actionableSkus (no extra API call)
      setActionableSkus((prev) => {
        let updated = prev.map(updateSkuLogic);
        if (!priorityFlag) {
          // Removing priority: items may no longer be actionable (only if no remarks)
          updated = updated.filter((s) => {
            const wasUpdated = updatedKeys.has(`${s.extern_order_no}-${s.sku}`);
            return !wasUpdated || s.remarks || s.priority_flag;
          });
        } else {
          // Setting priority: add to actionable if not already there
          const existingKeys = new Set(
            updated.map((s) => `${s.extern_order_no}-${s.sku}`),
          );
          const newlyActionable = allSkus
            .filter((s) => updatedKeys.has(`${s.extern_order_no}-${s.sku}`))
            .filter((s) => !existingKeys.has(`${s.extern_order_no}-${s.sku}`))
            .map(updateSkuLogic);
          updated = [...newlyActionable, ...updated];
        }
        return updated;
      });
      setRowSelection({});
      setIsPriorityDialogOpen(false);
    } catch (err: any) {
      console.error("Priority Update Error: ", err);
      toast.error("Failed to update priority", { description: err.message });
    } finally {
      setIsPriorityUpdating(false);
    }
  };

  const summaryStats = useMemo(() => {
    const openItems = allSkus.filter((s) => s.app_status !== "Closed");
    const uniqueOrders = new Set(openItems.map((s) => s.extern_order_no)).size;
    const totalLineItems = openItems.length;
    const uniqueSkus = new Set(openItems.map((s) => s.sku)).size;

    return {
      uniqueOrders,
      totalLineItems,
      uniqueSkus,
    };
  }, [allSkus]);

  const { groupedData, counts } = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const ninetyDaysAgo = subDays(new Date(), 90);

    const pending: OrderSku[] = [];
    const oldPendency: OrderSku[] = [];
    const actions: OrderSku[] = [];

    for (const sku of allSkus) {
      if (new Date(sku.order_date) < ninetyDaysAgo) oldPendency.push(sku);
      else pending.push(sku);
    }
    for (const sku of actionableSkus) {
      actions.push(sku);
    }

    const getUniqueOrders = (list: OrderSku[]) =>
      new Set(list.map((i) => i.extern_order_no)).size;

    const newCounts = {
      Pending: getUniqueOrders(pending),
      "Old Pendency": getUniqueOrders(oldPendency),
      Closed: closedTotalOrders, // API-provided total
      Actions: getUniqueOrders(actions),
    };

    const activeList =
      activeTab === "Old Pendency"
        ? oldPendency
        : activeTab === "Closed"
          ? closedSkus
          : activeTab === "Actions"
            ? actions
            : pending;

    // Apply local search filtering ONLY for non-Closed tabs (Closed is server-side filtered)
    const filtered =
      term && activeTab !== "Closed"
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
  }, [
    allSkus,
    actionableSkus,
    activeTab,
    searchTerm,
    closedSkus,
    closedTotalOrders,
  ]);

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

    setIsStatusUpdating(true);
    try {
      const res = await OrderSkuService.updateStatus({
        items: itemsToUpdate,
        new_status: newStatus,
      });
      toast.success(res.message || "Status updated successfully!");
      const updatedKeys = new Set(
        itemsToUpdate.map((item) => `${item.extern_order_no}-${item.sku}`),
      );
      const updateSkuLogic = (sku: OrderSku) => {
        const skuKey = `${sku.extern_order_no}-${sku.sku}`;
        if (updatedKeys.has(skuKey)) {
          return {
            ...sku,
            app_status: newStatus,
          };
        }
        return sku;
      };

      setAllSkus((prevSkus) => prevSkus.map(updateSkuLogic));
      // Optimistic update for actionableSkus (no extra API call)
      if (newStatus === "Closed") {
        // Closed items are no longer actionable
        setActionableSkus((prev) =>
          prev.filter((s) => !updatedKeys.has(`${s.extern_order_no}-${s.sku}`)),
        );
      } else {
        // Re-opened items: update their status
        setActionableSkus((prev) => prev.map(updateSkuLogic));
      }
      setRowSelection({});
    } catch (err: any) {
      console.error("Status Update Error: ", err);
      toast.error("Failed to update status", { description: err.message });
    } finally {
      setIsStatusUpdating(false);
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
              <TabsTrigger value="Actions">Actions ({counts.Actions})</TabsTrigger>
              <TabsTrigger value="Old Pendency">
                Old Pendency ({counts["Old Pendency"]})
              </TabsTrigger>
              <TabsTrigger value="Closed">Closed ({counts.Closed})</TabsTrigger>
              <TabsTrigger value="Summary">Summary</TabsTrigger>
            </TabsList>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end text-sm text-gray-500">
              {lastUploadTime && (
                <div>
                  Pendency:{" "}
                  {formatDistanceToNow(new Date(lastUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
              {lastStockUploadTime && (
                <div>
                  Stock:{" "}
                  {formatDistanceToNow(new Date(lastStockUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <Button onClick={() => setPlaceholderDialogOpen(true)}>
                Add Order
              </Button>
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

              <AddPlaceholderOrderDialog
                open={placeholderDialogOpen}
                onOpenChange={setPlaceholderDialogOpen}
                allSkus={allProducts}
                onSuccess={(createdItems: OrderSku[]) => {
                  // Optimistic insert — no full page refresh needed
                  if (createdItems && createdItems.length > 0) {
                    setAllSkus((prev) => [...prev, ...createdItems]);
                  }
                }}
              />
            </div>
          </div>
        </div>
      </Tabs>

      {activeTab === "Summary" ? (
        <div className="space-y-4">
          {/* Nested Tabs for Summary Type */}
          <Tabs defaultValue="sku" className="w-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold tracking-tight">
                Summary Views
              </h3>
              <TabsList className="grid w-auto grid-cols-2 gap-3 bg-muted/50 p-1">
                <TabsTrigger value="sku" className="px-6">
                  SKU Summary
                  {/* Badge for Unique SKUs */}
                  <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    {summaryStats.uniqueSkus}
                  </span>
                </TabsTrigger>

                <TabsTrigger value="order" className="px-6">
                  Order Summary
                  {/* Badge for Orders / Line Items */}
                  <span className="ml-2 rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-semibold text-blue-600">
                    {summaryStats.uniqueOrders}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="sku" className="mt-0">
              {/* Your existing SKU Summary Component */}
              <SkuSummary
                onTicketClick={memoHandleTicketSummaryClick}
                allSkus={allProducts}
                onRaisePendencyTicket={handleRaisePendencyTicket}
              />
            </TabsContent>

            <TabsContent value="order" className="mt-0">
              {/* The New Component - Passing existing allSkus data */}
              <OrderSummary data={allSkus} />
            </TabsContent>
          </Tabs>
        </div>
      ) : (
        // All other tabs ("Pending", "Actions", "Old", "Closed")
        // get this Action Bar and Table
        <>
          {/* --- ACTION BAR (SINGLE COPY) --- */}
          <div className="flex items-center gap-2 mb-5">
            <span className="text-sm text-muted-foreground">
              {Object.keys(rowSelection).length} selected
            </span>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  disabled={
                    Object.keys(rowSelection).length === 0 || isStatusUpdating
                  }
                >
                  {isStatusUpdating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      Update Status <ChevronDown className="h-4 w-4 ml-2" />
                    </>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  onClick={() => handleUpdateStatus("Pending")}
                  disabled={isStatusUpdating}
                >
                  Move to Pending
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleUpdateStatus("Closed")}
                  disabled={isStatusUpdating}
                >
                  Mark as Closed
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  disabled={
                    Object.keys(rowSelection).length === 0 || isPriorityUpdating
                  }
                >
                  {isPriorityUpdating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      Update Priority <ChevronDown className="h-4 w-4 ml-2" />
                    </>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  onClick={() => handleUpdatePriority(true)}
                  disabled={isPriorityUpdating}
                >
                  Mark as Priority
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleUpdatePriority(false)}
                  disabled={isPriorityUpdating}
                >
                  Remove Priority
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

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
          {activeTab === "Closed" && isFetchingClosed && closedSkus.length === 0 ? (
            <div className="space-y-4">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <PendencyTable
              data={groupedData}
              rowSelection={rowSelection}
              setRowSelection={setRowSelection}
              onEditRemark={memoHandleEditRemark}
              onViewRemark={memoHandleViewRemark}
              userRole={userRole}
            />
          )}
          {activeTab === "Closed" && closedPage < closedTotalPages && (
            <div className="flex justify-center mt-6 mb-8">
              <Button
                variant="outline"
                onClick={() => {
                  const nextPage = closedPage + 1;
                  setClosedPage(nextPage);
                  loadClosedOrders(nextPage, searchTerm, true);
                }}
                disabled={isFetchingClosed}
              >
                {isFetchingClosed ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading more
                    orders...
                  </>
                ) : (
                  `Load More Orders (${
                    closedTotalOrders - groupedData.length
                  } remaining)`
                )}
              </Button>
            </div>
          )}
        </>
      )}
      {remarkUpdateData && (
        <RemarksDialog
          open={isRemarksDialogOpen}
          setOpen={setIsRemarksDialogOpen}
          initialValue={remarkUpdateData.initialValue}
          initialDate={actionableDate}
          isSubmitting={isRemarksUpdating}
          onSubmit={(remarks: string, date: Date | undefined) =>
            handleSaveRemarks(remarks, date)
          }
        />
      )}
      <Dialog open={isPriorityDialogOpen} onOpenChange={setIsPriorityDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Set Actionable Date</DialogTitle>
            <DialogDescription>
              Please select an actionable date for the{" "}
              {Object.keys(rowSelection).length} selected item(s).
            </DialogDescription>
          </DialogHeader>

          {/* 1. Use a grid for better layout */}
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="actionable-date" className="text-right">
                Date
              </Label>
              <div className="col-span-3">
                <DatePicker
                  id="actionable-date"
                  value={actionableDate}
                  onChange={setActionableDate}
                  placeholder="Select a date"
                  className="w-full" // 3. Make it full-width
                />
              </div>
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="transporter" className="text-right">
                Transporter
              </Label>
              <div className="col-span-3">
                <Input
                  id="transporter"
                  value={transporter}
                  onChange={(e) => setTransporter(e.target.value)}
                  placeholder="e.g. Blue Dart"
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* 4. Force footer buttons into a row and align right */}
          <DialogFooter className="flex-row justify-end space-x-2">
            <Button
              variant="outline"
              onClick={() => setIsPriorityDialogOpen(false)}
              disabled={isPriorityUpdating}
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleUpdatePriority(true, actionableDate)}
              disabled={!actionableDate || isPriorityUpdating}
            >
              {isPriorityUpdating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Setting...
                </>
              ) : (
                "Set Priority"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

      <Dialog
        open={ticketModalData.isOpen}
        onOpenChange={(isOpen) =>
          setTicketModalData((prev) => ({
            ...prev,
            isOpen,
            items: isOpen ? prev.items : null,
          }))
        }
      >
        <DialogContent className="max-w-6xl max-h-[130vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{ticketModalData.title}</DialogTitle>
            <DialogDescription>
              Showing
              {(ticketModalData.items?.pendency?.length || 0) +
                (ticketModalData.items?.inventory?.length || 0)}{" "}
              active tickets for SKU {ticketModalData.sku} (Pendency/Inventory).
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-y-auto flex-grow">
            {/* Render the new table component inside the dialog */}
            <Tabs
              value={ticketModalData.activeTicketTab}
              onValueChange={(v) =>
                setTicketModalData((prev) => ({
                  ...prev,
                  activeTicketTab: v as any,
                }))
              }
            >
              <TabsList className="mb-4">
                <TabsTrigger value="pendency">Pendency</TabsTrigger>
                <TabsTrigger value="inventory">Inventory</TabsTrigger>
              </TabsList>

              <TabsContent value="pendency">
                <TicketDetailsTable
                  data={ticketModalData.items?.pendency || []}
                  isLoading={isTicketModalLoading}
                />
              </TabsContent>

              <TabsContent value="inventory">
                <TicketDetailsTable
                  data={ticketModalData.items?.inventory || []}
                  isLoading={isTicketModalLoading}
                />
              </TabsContent>
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>
      <GapTicketCreatorModal
        open={isGapModalOpen}
        onClose={() => setIsGapModalOpen(false)}
        onSuccess={handleTicketCreationSuccess}
        initialSkus={gapModalSkus}
        allUsers={allUsers} // Passed from the state where you fetch them
        allProducts={allProducts} // Passed from the state where you fetch them
        ticketType="Pendency"
      />
    </div>
  );
}

export default withAuth(PendencyClientPage, [1, 2, 3, 4, 5, 7, 9, 10]);
