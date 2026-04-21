"use client";

import { useState, useEffect, useMemo } from "react";
// Import necessary services and types
import {
  MRDepartmentService,
  DepartmentSpendingReport,
  MonthlyTotals,
} from "@/middleware/services/procurement/MRDepartmentService";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  PaymentStatusService,
  PaymentStatusSummary,
  PaymentStatusItem,
} from "@/middleware/services/procurement/PaymentStatusService"; // Adjust path as needed
import { toast } from "sonner";
import { format, formatDistanceToNow, subDays } from "date-fns";
import { Input } from "@/components/ui/input";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import { withAuth } from "@/components/auth/withAuth";
import { Eye } from "lucide-react";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";

// Import UI components
import { PendencyUploadDialog } from "@/components/ui/pendency-upload";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/sticky-table";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { useRouter } from "next/navigation";

// --- EXISTING HELPER FUNCTIONS AND DIALOG COMPONENTS (Keep these separate) ---

interface SpendingDetailsProps {
  department: string;
  month: keyof MonthlyTotals;
  year: string;
}

const getYearOptions = () => {
  const currentYear = new Date().getFullYear();
  const years = [];
  for (let i = 0; i < 5; i++) {
    years.push((currentYear - i).toString());
  }
  return years;
};

const formatCurrency = (value: number | null | undefined) => {
  if (value === null || value === undefined || value === 0) {
    return <span className="text-muted-foreground">-</span>;
  }
  return value.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
};

const monthColumns: (keyof MonthlyTotals)[] = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

// Re-use the existing dialog content component (omitted for brevity, assume it's imported or defined here)
const SpendingDetailsDialogContent = ({
  department,
  month,
  year,
}: SpendingDetailsProps) => {
  const [details, setDetails] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const fetchDetails = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const monthNumber = monthColumns.indexOf(month) + 1;
        const data = await MRDepartmentService.getDepartmentSpendingDetails(
          parseInt(year, 10),
          monthNumber,
          department,
        );
        setDetails(data);
      } catch (err: any) {
        if (err.status === 204) {
          setDetails([]);
        } else {
          console.error("Failed to fetch details:", err);
          setError("Failed to load details.");
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchDetails();
  }, [department, month, year]);

  const monthName = month.charAt(0).toUpperCase() + month.slice(1);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Spending Details: {department}</DialogTitle>
        <DialogDescription>
          Showing records for {monthName} {year}
        </DialogDescription>
      </DialogHeader>
      <div className="relative h-96 overflow-y-auto pr-4 mt-4">
        {isLoading && (
          <div className="flex justify-center items-center h-full">
            <p>Loading details...</p>
          </div>
        )}
        {error && (
          <div className="flex justify-center items-center h-full text-destructive">
            {error}
          </div>
        )}
        {!isLoading && !error && (
          <>
            {details.length === 0 ? (
              <p className="text-muted-foreground text-center">
                No detailed records found.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>View</TableHead>
                    <TableHead>PO ID</TableHead>
                    <TableHead>PO Number</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">PO Total</TableHead>
                    <TableHead className="text-right">Month Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {details.map((item) => (
                    <TableRow key={item.mr_id}>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            const mrId = item.mr_id;
                            window.open(`/procurement/mrs/${mrId}`, "_blank");
                          }}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                      </TableCell>
                      <TableCell>{item.mr_id}</TableCell>
                      <TableCell>{item.po_number || "-"}</TableCell>
                      <TableCell>{item.date || "-"}</TableCell>
                      <TableCell>{item.owner_name}</TableCell>
                      <TableCell>{item.vendor_name}</TableCell>
                      <TableCell>{item.type_name}</TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(item.total_amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(item.bifurcation_amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </>
        )}
      </div>
    </>
  );
};

// --- NEW/OVERDUE/CLOSED Tab Content Renderer (Promoted from PaymentStatusTabs) ---
const UTRInputCell = ({
  item,
  isAllowed,
  onStatusUpdate,
  isSaving,
}: {
  item: PaymentStatusItem;
  isAllowed: boolean;
  onStatusUpdate: (id: number, utr: string) => Promise<void>;
  isSaving: boolean;
}) => {
  const [utrValue, setUtrValue] = useState(item.utr || "");
  const [localSaving, setLocalSaving] = useState(false);

  // If already closed, just show the UTR
  if (item.status === "Paid") {
    return <span className="font-medium text-green-600">{item.utr || "N/A"}</span>;
  }
  const tooltipMessage = item.approval
    ? "Enter UTR after entry in Tally and click 'Save & Close'."
    : "Payment pending approval. UTR cannot be entered yet.";
  // Not allowed to input UTR
  if (!isAllowed) {
    return (
      // We need a wrapper element to provide the tooltip for the disabled input.
      <TooltipProvider>
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Input
              type="text"
              value={item.utr || ""} // Show existing UTR if available but unclosed
              placeholder="Not Permitted"
              className="h-8 w-[150px] p-2 text-xs text-muted-foreground cursor-not-allowed"
              disabled
            />
          </TooltipTrigger>
          <TooltipContent>
            <p className="text-sm">You do not have permission to record the UTR.</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  // UTR input and save logic for authorized users
  const handleSave = async () => {
    if (!utrValue.trim()) {
      toast.error("UTR cannot be empty.");
      return;
    }
    setLocalSaving(true);
    try {
      await onStatusUpdate(item.id, utrValue.trim());
    } catch (e) {
      // Error handling is done in the parent, just reset local state
    } finally {
      setLocalSaving(false);
    }
  };

  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <div className="flex items-center space-x-2">
            <Input
              type="text"
              value={utrValue}
              onChange={(e) => setUtrValue(e.target.value)}
              placeholder="Enter UTR"
              className={`h-8 w-[150px] p-2 text-xs ${
                item.approval ? "" : "bg-gray-50/50 cursor-not-allowed"
              }`}
              disabled={isSaving || localSaving || !item.approval} // Disabled if saving OR not approved
            />

            {/* The button is disabled unless approved AND UTR is entered */}
            {utrValue.trim() && (
              <Button
                variant="default"
                size="sm"
                className="h-8 text-xs px-2"
                onClick={handleSave}
                disabled={isSaving || localSaving || !item.approval}
              >
                {isSaving || localSaving ? "Saving..." : "Save & Close"}
              </Button>
            )}
          </div>
        </TooltipTrigger>
        <TooltipContent>
          <p
            className={`text-sm ${
              item.approval ? "text-green-500" : "text-orange-500"
            }`}
          >
            {tooltipMessage}
          </p>
          {!item.approval && (
            <p className="text-xs text-muted-foreground mt-1">
              Awaiting approval before UTR can be processed.
            </p>
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  Advance: "Advance",
  Imprest: "Imprest",
  PurchaseBooking: "Ref No",
};

const PAYMENT_TYPE_ORDER = ["Advance", "Imprest", "PurchaseBooking"];

// Dynamically calculate overdue days from due_date vs today
const calcOverdueDays = (dueDateStr: string | null): number | null => {
  if (!dueDateStr) return null;
  const due = new Date(dueDateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  const diff = Math.floor(
    (today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24),
  );
  return diff > 0 ? diff : null;
};

const PaymentTypeSection = ({
  label,
  items,
  currentTab,
  onUpdateItem,
  masterDuplicateIds,
}: {
  label: string;
  items: PaymentStatusItem[];
  currentTab: string;
  onUpdateItem: (
    updatedItem: PaymentStatusItem,
    originalTab: "new" | "approved" | "closed",
  ) => void;
  masterDuplicateIds: Set<number>;
}) => {
  const { user } = useStore();
  const currentUserId = user?.id;
  const currentUserRole = user?.role;
  const APPROVAL_USER_ID = 8;
  const UTR_USER_ID = 135;
  const ADMIN_ROLE_ID = 7;
  const isApprovalAllowed =
    currentUserRole === ADMIN_ROLE_ID || currentUserId === APPROVAL_USER_ID;
  const isUtrAllowed =
    currentUserRole === ADMIN_ROLE_ID || currentUserId === UTR_USER_ID;
  const [rowLoadingId, setRowLoadingId] = useState<number | null>(null);

  const handleApprovalToggle = async (
    item: PaymentStatusItem,
    newStatus: boolean,
  ) => {
    if (!isApprovalAllowed) return;
    setRowLoadingId(item.id);
    try {
      const updatedItem = await PaymentStatusService.toggleApproval(
        item.id,
        newStatus,
      );
      onUpdateItem(updatedItem, currentTab as "new" | "approved" | "closed");
      toast.success(
        `Payment ${newStatus ? "approved" : "unapproved"} successfully.`,
      );
    } catch (e) {
      toast.error("Failed to update approval status.");
    } finally {
      setRowLoadingId(null);
    }
  };

  const handleUtrAndClose = async (id: number, utr: string) => {
    if (!isUtrAllowed) return;
    setRowLoadingId(id);
    try {
      const updatedItem = await PaymentStatusService.recordUtrAndClose(id, utr);
      onUpdateItem(updatedItem, currentTab as "new" | "approved" | "closed");
      toast.success("Payment recorded and closed successfully!");
    } catch (e) {
      toast.error("Failed to record UTR and close payment. Approval required.");
    } finally {
      setRowLoadingId(null);
    }
  };

  const getPoOrRef = (item: PaymentStatusItem) =>
    item.po_number?.trim() || item.ref_no?.trim() || "-";

  return (
    <div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground italic px-1 py-4 text-center">
          No {label} payments.
        </p>
      ) : (
        <div className="border rounded-lg overflow-auto">
          <Table>
            <TableHeader className="sticky top-0 bg-background z-10">
              <TableRow>
                <TableHead className="w-[95px]">Date</TableHead>
                <TableHead className="w-[130px]">PO / Ref No.</TableHead>
                <TableHead className="min-w-[120px]">Party Name</TableHead>
                <TableHead className="min-w-[110px]">Expense</TableHead>
                <TableHead className="w-[95px]">Due Date</TableHead>
                <TableHead className="w-[80px] text-center">Overdue By</TableHead>
                <TableHead className="w-[110px] text-right">Amount</TableHead>
                <TableHead className="min-w-[160px]">Remarks</TableHead>
                <TableHead className="w-[110px] text-center">Status</TableHead>
                <TableHead className="w-[190px]">UTR</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const isRowLoading = rowLoadingId === item.id;
                const overdueDays = calcOverdueDays(item.due_date);
                const isDup = masterDuplicateIds.has(item.id);
                return (
                  <TableRow
                    key={item.id}
                    className={
                      isDup
                        ? "bg-yellow-100/70 hover:bg-yellow-200/70 dark:bg-yellow-900/40"
                        : ""
                    }
                  >
                    <TableCell>{formatDateGlobal(item.date)}</TableCell>
                    <TableCell className="font-medium">
                      {getPoOrRef(item)}
                    </TableCell>
                    <TableCell>{item.party_name}</TableCell>
                    <TableCell>{item.nature_of_expense}</TableCell>
                    <TableCell>{formatDateGlobal(item.due_date)}</TableCell>
                    <TableCell
                      className={`text-center font-semibold ${
                        overdueDays ? "text-red-600" : "text-muted-foreground"
                      }`}
                    >
                      {overdueDays ? `${overdueDays}d` : "-"}
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatCurrency(item.amount)}
                    </TableCell>
                    <TableCell
                      className="text-xs text-muted-foreground max-w-[200px] truncate"
                      title={item.remarks || ""}
                    >
                      {item.remarks || "-"}
                    </TableCell>
                    <TableCell className="text-center">
                      {item.approval ? (
                        <span className="font-semibold text-green-600">
                          Approved
                        </span>
                      ) : isApprovalAllowed ? (
                        <button
                          className="text-xs px-2 py-1 border border-blue-500 text-blue-600 rounded hover:bg-blue-50 disabled:opacity-50"
                          onClick={() => handleApprovalToggle(item, true)}
                          disabled={isRowLoading}
                        >
                          {isRowLoading ? "..." : "Approve"}
                        </button>
                      ) : (
                        <span className="font-semibold text-orange-500">
                          Pending
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <UTRInputCell
                        item={item}
                        isAllowed={isUtrAllowed}
                        onStatusUpdate={handleUtrAndClose}
                        isSaving={isRowLoading}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};

const PaymentTable = ({
  data,
  isLoading,
  currentTab,
  onUpdateItem,
  masterDuplicateIds,
}: {
  data: PaymentStatusItem[];
  isLoading: boolean;
  currentTab: string;
  onUpdateItem: (
    updatedItem: PaymentStatusItem,
    originalTab: "new" | "approved" | "closed",
  ) => void;
  masterDuplicateIds: Set<number>;
}) => {
  const [activeTypeTab, setActiveTypeTab] = useState("Advance");

  if (isLoading) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-10 w-full" />
        {[...Array(5)].map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <p className="p-4 text-muted-foreground text-center">
        No payments found in this category.
      </p>
    );
  }

  // Group by payment_type
  const grouped = PAYMENT_TYPE_ORDER.reduce(
    (acc, type) => {
      acc[type] = data.filter((i) => i.payment_type === type);
      return acc;
    },
    {} as Record<string, PaymentStatusItem[]>,
  );

  const getTypeTotal = (type: string) =>
    (grouped[type] || []).reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  const activeTotal = getTypeTotal(activeTypeTab);
  const activeCount = (grouped[activeTypeTab] || []).length;

  return (
    <Tabs value={activeTypeTab} onValueChange={setActiveTypeTab} className="w-full">
      <div className="flex items-center justify-between mb-3">
        <TabsList>
          {PAYMENT_TYPE_ORDER.map((type) => {
            const count = (grouped[type] || []).length;
            return (
              <TabsTrigger
                key={type}
                value={type}
                className="flex items-center gap-1.5"
              >
                <span>{PAYMENT_TYPE_LABELS[type]}</span>
                <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded font-mono">
                  {count}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        <div className="text-right">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">
            Total ({PAYMENT_TYPE_LABELS[activeTypeTab]})
          </p>
          <p className="text-sm font-bold font-mono">
            ₹{activeTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
            <span className="text-xs font-normal text-muted-foreground ml-1">
              ({activeCount} items)
            </span>
          </p>
        </div>
      </div>

      {PAYMENT_TYPE_ORDER.map((type) => (
        <TabsContent key={type} value={type} className="mt-0">
          <PaymentTypeSection
            label={PAYMENT_TYPE_LABELS[type]}
            items={grouped[type] || []}
            currentTab={currentTab}
            onUpdateItem={onUpdateItem}
            masterDuplicateIds={masterDuplicateIds}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
};
// --- MAIN PAGE COMPONENT ---

const DepartmentSpendingPage = () => {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const yearOptions = getYearOptions();
  // State for the main tabs
  const [activeTab, setActiveTab] = useState("new");
  const { user } = useStore();

  // 1. States for Payment Status Tabs (New, Overdue, Closed)
  const [paymentsSummary, setPaymentsSummary] = useState<PaymentStatusSummary>({
    new: [],
    approved: [],
    closed: [],
  });
  const [isStatusLoading, setIsStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // 2. States for Payment Schedule Tab (Original Report)
  const [selectedYear, setSelectedYear] = useState<string>(yearOptions[0]);
  const [reportData, setReportData] = useState<DepartmentSpendingReport[]>([]);
  const [isScheduleLoading, setIsScheduleLoading] = useState(false); // Only loads when schedule tab is active
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [lastPaymentUploadTime, setLastPaymentUploadTime] = useState<string | null>(
    null,
  );
  const [dialogParams, setDialogParams] = useState<{
    department: string;
    month: keyof MonthlyTotals;
    year: string;
  } | null>(null);

  const fetchLastPaymentUploadTime = async () => {
    try {
      const response = await PaymentStatusService.getLastUploadTime();
      setLastPaymentUploadTime(response.last_upload_time);
    } catch (error) {
      console.error("Error fetching last payment upload time:", error);
      setLastPaymentUploadTime(null);
    }
  };
  // Effect 1: Fetch Payment Status Data (New, Overdue, Closed) - Fetch once on load
  const fetchPaymentStatusData = async () => {
    setIsStatusLoading(true);
    setStatusError(null);
    try {
      const data = await PaymentStatusService.getPaymentsSummary();
      setPaymentsSummary(data);
    } catch (err: any) {
      console.error("Failed to fetch payment status data:", err);
      if (err.status !== 204) {
        setStatusError("Failed to load payment management data.");
      }
      setPaymentsSummary({ new: [], approved: [], closed: [] });
    } finally {
      setIsStatusLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentStatusData();
    fetchLastPaymentUploadTime();
  }, []);

  // Effect 2: Fetch Payment Schedule Data (Existing Report) - Fetch only when schedule tab is active OR year changes
  useEffect(() => {
    if (activeTab !== "payment-schedule") {
      // Optimization: Don't load if not on the schedule tab
      return;
    }

    const fetchData = async () => {
      setIsScheduleLoading(true);
      setScheduleError(null);
      try {
        const year = parseInt(selectedYear, 10);
        const data = await MRDepartmentService.getDepartmentSpendingReport(year);
        setReportData(data);
      } catch (err: any) {
        if (err.status === 204) {
          setReportData([]);
        } else {
          console.error("Failed to fetch spending report:", err);
          setScheduleError("Failed to load spending report data.");
          setReportData([]);
        }
      } finally {
        setIsScheduleLoading(false);
      }
    };

    fetchData();
  }, [selectedYear, activeTab]);

  const onUpdateItem = (
    updatedItem: PaymentStatusItem,
    originalTab: "new" | "approved" | "closed",
  ) => {
    setPaymentsSummary((prevSummary) => {
      const newSummary = { ...prevSummary };
      const itemId = updatedItem.id;

      // 1. Remove the item from its current list (originalTab)
      newSummary[originalTab] = newSummary[originalTab].filter(
        (item) => item.id !== itemId,
      );

      // 2. Determine where the item should go based on its new status/data
      if (updatedItem.status === "Paid") {
        newSummary.closed = [updatedItem, ...newSummary.closed];
      } else if (updatedItem.approval !== undefined) {
        // Move between new and approved based on approval status
        const isApproved = updatedItem.approval === true;
        const targetList = isApproved ? "approved" : "new";

        newSummary[targetList] = [updatedItem, ...newSummary[targetList]];
      }

      return newSummary;
    });
  };

  const handlePaymentUpload = async (file: File) => {
    setIsStatusLoading(true); // Re-use existing loading state
    toast.info("Payment file upload has started...");

    try {
      // NOTE: 'uploadPayments' service does not exist yet. We will create it next.
      const response = await (PaymentStatusService as any).uploadPayments(file);
      toast.success(response.message || "Payments uploaded successfully!", {
        description: `Deleted: ${response.deleted}, Inserted: ${response.inserted}, message: ${response.message}`,
      });
      await fetchPaymentStatusData(); // Refresh the tabs
      await fetchLastPaymentUploadTime();
    } catch (err: any) {
      console.error("Payment Upload Error:", err);
      toast.error("Upload Failed", {
        description: err.body?.message || err.message,
      });
    } finally {
      setIsStatusLoading(false);
      setIsUploadDialogOpen(false); // Close the dialog
    }
  };

  // Calculate grand totals for Payment Schedule Report
  const { monthlyGrandTotals, grandTotal } = useMemo(() => {
    const totals: { [key in keyof MonthlyTotals]: number } = {
      jan: 0,
      feb: 0,
      mar: 0,
      apr: 0,
      may: 0,
      jun: 0,
      jul: 0,
      aug: 0,
      sep: 0,
      oct: 0,
      nov: 0,
      dec: 0,
    };
    let total = 0;
    for (const row of reportData) {
      total += row.year_total;
      for (const month of monthColumns) {
        totals[month] += row.monthly_totals[month];
      }
    }
    return { monthlyGrandTotals: totals, grandTotal: total };
  }, [reportData]);

  const handleCellClick = (
    department: string,
    month: keyof MonthlyTotals,
    value: number,
  ) => {
    if (value > 0) {
      setDialogParams({
        department,
        month,
        year: selectedYear,
      });
    }
  };

  // Helper to get count for a specific tab
  // Helper to get count for a specific tab
  const getCount = (tab: "new" | "approved" | "closed") =>
    paymentsSummary[tab].length;
  // --- 1. NEW MEMO: Identify Master Duplicate IDs Across ALL Tabs (Restoring original logic) ---
  const masterDuplicateIds = useMemo(() => {
    const allItems: PaymentStatusItem[] = [
      ...paymentsSummary.new,
      ...paymentsSummary.approved,
      ...paymentsSummary.closed,
    ];
    const signatureMap = new Map<string, number[]>();
    const DUPLICATE_KEYS: (keyof PaymentStatusItem)[] = [
      "date",
      "po_number",
      "ref_no",
      "payment_type",
      "party_name",
      "nature_of_expense",
      "due_date",
      "amount",
      "total_amount",
    ];
    const duplicateIdSet = new Set<number>();

    allItems.forEach((item) => {
      // Create a consistent signature string from the relevant fields (excluding ID and status)
      const signature = DUPLICATE_KEYS.map((key) =>
        item[key] ? item[key].toString().trim().toLowerCase() : "null",
      ).join("|");
      if (signatureMap.has(signature)) {
        // If the signature exists, add the current item ID AND all existing item IDs
        signatureMap.get(signature)!.forEach((id) => duplicateIdSet.add(id));
        duplicateIdSet.add(item.id);
        signatureMap.get(signature)!.push(item.id);
      } else {
        signatureMap.set(signature, [item.id]);
      }
    });

    return duplicateIdSet;
  }, [paymentsSummary]); // Depend only on the master data
  // --- 2. NEW MEMO: Apply Search Filtering (using the master data) ---

  const filteredPayments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filterItems = (items: PaymentStatusItem[]) => {
      if (!term) return items; // Return all data if no search term

      return items.filter((item) => {
        return [
          item.po_number,
          item.ref_no,
          item.party_name,
          item.nature_of_expense,
          item.utr,
          item.amount?.toString(),
        ].some((field) => field && field.toLowerCase().includes(term));
      });
    };

    return {
      new: filterItems(paymentsSummary.new),
      approved: filterItems(paymentsSummary.approved),
      closed: filterItems(paymentsSummary.closed),
    };
  }, [paymentsSummary, searchTerm]);
  // --- Component for the original Spending Report (Payment Schedule) ---
  const PaymentScheduleContent = () => {
    const renderTable = () => {
      if (isScheduleLoading) {
        // Skeleton loader for schedule tab
        return (
          <>
            {[...Array(5)].map((_, i) => (
              <TableRow key={i}>
                <TableCell>
                  <Skeleton className="h-5 w-32" />
                </TableCell>
                {[...Array(12)].map((_, j) => (
                  <TableCell key={j} className="text-right">
                    <Skeleton className="h-5 w-20" />
                  </TableCell>
                ))}
                <TableCell className="text-right">
                  <Skeleton className="h-5 w-24" />
                </TableCell>
              </TableRow>
            ))}
          </>
        );
      }

      if (scheduleError) {
        return (
          <TableRow>
            <TableCell colSpan={14} className="text-center text-destructive">
              {scheduleError}
            </TableCell>
          </TableRow>
        );
      }

      if (reportData.length === 0) {
        return (
          <TableRow>
            <TableCell colSpan={14} className="text-center text-muted-foreground">
              No spending data found for the year {selectedYear}.
            </TableCell>
          </TableRow>
        );
      }

      // Main data rows
      return reportData.map((row) => (
        <TableRow key={row.department}>
          <TableCell className="font-medium sticky left-0 bg-background z-10">
            {row.department}
          </TableCell>
          {monthColumns.map((month) => {
            const cellValue = row.monthly_totals[month];
            return (
              <TableCell
                key={month}
                className={`text-right ${
                  cellValue > 0 ? "cursor-pointer hover:font-bold" : ""
                }`}
                onClick={() => handleCellClick(row.department, month, cellValue)}
              >
                {formatCurrency(cellValue)}
              </TableCell>
            );
          })}
          <TableCell className="text-right font-bold">
            {formatCurrency(row.year_total)}
          </TableCell>
        </TableRow>
      ));
    };

    return (
      <>
        <div className="flex justify-end items-center mb-4">
          <div className="flex items-center space-x-2">
            <Label htmlFor="year-select">Year</Label>
            <Select
              value={selectedYear}
              onValueChange={setSelectedYear}
              disabled={isScheduleLoading}
            >
              <SelectTrigger id="year-select" className="w-[120px]">
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((year) => (
                  <SelectItem key={year} value={year}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="relative w-full overflow-auto border rounded-lg">
          <Table className="min-w-max">
            <TableHeader className="sticky top-0 bg-muted">
              <TableRow>
                <TableHead className="sticky left-0 bg-muted z-10 w-[200px]">
                  Department
                </TableHead>
                {monthColumns.map((month) => (
                  <TableHead key={month} className="text-right capitalize">
                    {month}
                  </TableHead>
                ))}
                <TableHead className="text-right w-[150px]">Year Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>{renderTable()}</TableBody>

            {!isScheduleLoading && !scheduleError && reportData.length > 0 && (
              <TableFooter className="sticky bottom-0 bg-muted">
                <TableRow>
                  <TableHead className="sticky left-0 bg-muted z-10 font-bold">
                    Grand Total
                  </TableHead>
                  {monthColumns.map((month) => (
                    <TableCell
                      key={`total-${month}`}
                      className="text-right font-bold"
                    >
                      {formatCurrency(monthlyGrandTotals[month])}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-bold">
                    {formatCurrency(grandTotal)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>
      </>
    );
  };

  // --- Main Render Block ---
  return (
    <div className="container mx-auto p-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">Payment Management</h1>
        <div className="flex items-center gap-4">
          {lastPaymentUploadTime && (
            <span className="text-sm text-muted-foreground text-right">
              Last Upload: {/* Format the time relative to now */}
              {formatDistanceToNow(new Date(lastPaymentUploadTime), {
                addSuffix: true,
              })}
            </span>
          )}

          <Button onClick={() => setIsUploadDialogOpen(true)}>
            Upload Payments
          </Button>
        </div>
      </div>

      {statusError && activeTab !== "payment-schedule" && (
        <div className="p-3 mb-4 bg-red-100 border border-red-400 text-red-700 rounded text-sm">
          {statusError}
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="p-1 mb-6">
          {/* 1. New Payments Tab */}
          <TabsTrigger value="new">
            New ({isStatusLoading ? "..." : getCount("new")})
          </TabsTrigger>
          {/* 2. Overdue Payments Tab */}
          <TabsTrigger value="approved">
            Approved ({isStatusLoading ? "..." : getCount("approved")})
          </TabsTrigger>
          {/* 3. Closed Payments Tab */}
          <TabsTrigger value="closed">
            Closed ({isStatusLoading ? "..." : getCount("closed")})
          </TabsTrigger>
          {/* 4. Payment Schedule Tab (Existing Logic) */}
          <TabsTrigger value="payment-schedule">Payment Schedule</TabsTrigger>
        </TabsList>

        <div className="min-h-[400px]">
          {/* Content for New Payments */}
          <TabsContent value="new" className="mt-0">
            <PaymentTable
              data={filteredPayments.new}
              isLoading={isStatusLoading && activeTab === "new"}
              currentTab="new"
              onUpdateItem={onUpdateItem}
              masterDuplicateIds={masterDuplicateIds}
            />
          </TabsContent>

          {/* Content for Approved Payments */}
          <TabsContent value="approved" className="mt-0">
            <PaymentTable
              data={filteredPayments.approved}
              isLoading={isStatusLoading && activeTab === "approved"}
              currentTab="approved"
              onUpdateItem={onUpdateItem}
              masterDuplicateIds={masterDuplicateIds}
            />
          </TabsContent>

          {/* Content for Closed Payments */}
          <TabsContent value="closed" className="mt-0">
            <PaymentTable
              data={filteredPayments.closed}
              isLoading={isStatusLoading && activeTab === "closed"}
              currentTab="closed"
              onUpdateItem={onUpdateItem}
              masterDuplicateIds={masterDuplicateIds}
            />
          </TabsContent>

          {/* Content for Payment Schedule (Existing Report) */}
          <TabsContent value="payment-schedule" className="mt-0">
            <PaymentScheduleContent />
          </TabsContent>
        </div>
      </Tabs>

      {/* Dialog for Spending Details (Only used by Payment Schedule tab) */}
      <Dialog
        open={!!dialogParams}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDialogParams(null);
          }
        }}
      >
        <DialogContent className="max-w-5xl">
          {dialogParams && (
            <SpendingDetailsDialogContent
              department={dialogParams.department}
              month={dialogParams.month}
              year={dialogParams.year}
            />
          )}
        </DialogContent>
      </Dialog>
      <PendencyUploadDialog
        onUpload={(file) => handlePaymentUpload(file)}
        open={isUploadDialogOpen}
        setOpen={setIsUploadDialogOpen}
        hideDatePickers
      />
    </div>
  );
};

export default withAuth(DepartmentSpendingPage, [1, 2, 7, 10]);
