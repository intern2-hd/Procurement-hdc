"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  MRDepartmentService,
  DepartmentSpendingReport,
  MonthlyTotals,
} from "@/middleware/services/procurement/MRDepartmentService";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from "@/components/ui/tooltip";

function StatusCell({
  done,
  date,
  prevDate,
  show,
}: {
  done: boolean;
  date?: string | null;
  prevDate?: string | null;
  show: boolean;
}) {
  if (!show) return <div className="flex items-center justify-center">—</div>;

  const sla = getSLA(prevDate, date);

  return (
    <div className="flex flex-col items-center justify-center gap-0.5 min-w-[70px]">
      <div className="flex items-center gap-1">
        {done ? (
          <span className="text-green-600 text-[10px]">✅</span>
        ) : (
          <span className="text-red-600 text-[10px]">❌</span>
        )}
      </div>
      {prevDate && (
        <span
          className={cn(
            "text-[9px] font-medium whitespace-nowrap",
            done ? "text-gray-500" : "text-blue-600 font-bold",
          )}
        >
          {done ? sla : `pending ${sla}`}
        </span>
      )}
    </div>
  );
}
import {
  PaymentStatusService,
  PaymentStatusSummary,
  PaymentStatusItem,
  PaymentType,
} from "@/middleware/services/procurement/PaymentStatusService";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { Input } from "@/components/ui/input";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import { withAuth } from "@/components/auth/withAuth";
import {
  Eye,
  CheckSquare,
  Square,
  Download,
  RefreshCw,
  ChevronDown,
  AlertCircle,
  History,
  Pencil,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import { PendencyUploadDialog } from "@/components/ui/pendency-upload";
import {
  PaymentUploadConfirmDialog,
  PaymentUploadConfirmData,
} from "@/components/procurement/PaymentUploadConfirmDialog";
import { PaymentLogsDialog } from "@/components/procurement/PaymentLogsDialog";
import { cn, getSLA } from "@/lib/utils";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  DialogFooter,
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

// ---------------------------------------------------------------------------
// Constants & Helpers
// ---------------------------------------------------------------------------

const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  Advance: "Advance",
  Imprest: "Imprest",
  PurchaseBooking: "Ref No",
};

const PAYMENT_TYPE_ORDER: PaymentType[] = ["Advance", "Imprest", "PurchaseBooking"];

// Which types are visible in each main tab
const TAB_TYPE_VISIBILITY: Record<string, PaymentType[]> = {
  new: ["Advance", "PurchaseBooking"], // Imprest never Pending
  reviewed: ["Advance", "PurchaseBooking"],
  approved: ["Advance", "Imprest", "PurchaseBooking"],
  under_process: ["Advance", "PurchaseBooking"],
  closed: ["Advance", "Imprest", "PurchaseBooking"],
};

const getYearOptions = () => {
  const y = new Date().getFullYear();
  return Array.from({ length: 5 }, (_, i) => (y - i).toString());
};

const formatAmount = (v: number | null | undefined) => {
  if (!v) return <span className="text-muted-foreground">-</span>;
  return `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
};

const formatAmountNum = (v: number | null | undefined) => Number(v) || 0;

const calcOverdueDays = (dueDateStr: string | null): number | null => {
  if (!dueDateStr) return null;
  const due = new Date(dueDateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  const diff = Math.floor((today.getTime() - due.getTime()) / 86400000);
  return diff > 0 ? diff : null;
};

const getPoOrRef = (item: PaymentStatusItem) =>
  item.po_number?.trim() || item.ref_no?.trim() || "-";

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

// ---------------------------------------------------------------------------
// Spending details dialog (unchanged)
// ---------------------------------------------------------------------------
interface SpendingDetailsProps {
  department: string;
  month: keyof MonthlyTotals;
  year: string;
}

const SpendingDetailsDialogContent = ({
  department,
  month,
  year,
}: SpendingDetailsProps) => {
  const [details, setDetails] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    (async () => {
      setIsLoading(true);
      try {
        const monthNumber = monthColumns.indexOf(month) + 1;
        const data = await MRDepartmentService.getDepartmentSpendingDetails(
          parseInt(year),
          monthNumber,
          department,
        );
        setDetails(data);
      } catch (err: any) {
        if (err.status !== 204) console.error(err);
        setDetails([]);
      } finally {
        setIsLoading(false);
      }
    })();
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
          <p className="text-center mt-10 text-muted-foreground">Loading…</p>
        )}
        {!isLoading && details.length === 0 && (
          <p className="text-muted-foreground text-center mt-10">
            No records found.
          </p>
        )}
        {!isLoading && details.length > 0 && (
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
                <TableHead className="text-right">Month Amt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {details.map((item) => (
                <TableRow key={item.mr_id}>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        window.open(`/procurement/mrs/${item.mr_id}`, "_blank")
                      }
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
                    {formatAmount(item.total_amount)}
                  </TableCell>
                  <TableCell className="text-right">
                    {formatAmount(item.bifurcation_amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
// BulkActionBar — appears when rows are selected
// ---------------------------------------------------------------------------
interface BulkActionBarProps {
  selectedIds: number[];
  currentTab: string;
  activeType: PaymentType;
  onAction: (action: string, value?: string) => Promise<void>;
  isLoading: boolean;
  onClear: () => void;
  user: any;
  items: PaymentStatusItem[];
}

const BulkActionBar = ({
  selectedIds,
  currentTab,
  activeType,
  onAction,
  isLoading,
  onClear,
  user,
  items,
}: BulkActionBarProps) => {
  const [inputValue, setInputValue] = useState("");

  if (selectedIds.length === 0) return null;

  const count = selectedIds.length;

  // Are all selected items already processed with their respective numbers?
  const allAdvancesTallyUpdated =
    activeType === "Advance" &&
    selectedIds.every((id) => {
      const item = items.find((i) => i.id === id);
      return item && !!item.tally_no;
    });

  const allImprestsJbUpdated =
    activeType === "Imprest" &&
    selectedIds.every((id) => {
      const item = items.find((i) => i.id === id);
      return item && !!item.jb_number;
    });

  // Determine what actions are available for this tab + type combo
  const showMarkReviewed = currentTab === "new";
  const isApprover = user?.role === 7 || user?.id === 8;
  const showMarkApproved = currentTab === "reviewed" && isApprover;
  const showTallyInput =
    currentTab === "approved" &&
    activeType === "Advance" &&
    !allAdvancesTallyUpdated;
  const showJbInput =
    currentTab === "approved" && activeType === "Imprest" && !allImprestsJbUpdated;
  const showPaymentDoneInput = currentTab === "under_process";

  const handleConfirm = async (action: string) => {
    await onAction(action, inputValue.trim());
    setInputValue("");
  };

  return (
    <div className="flex items-center gap-3 px-4 py-2.5 mb-3 bg-primary/5 border border-primary/20 rounded-lg text-sm">
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-semibold text-primary">{count} selected</span>
        <button
          onClick={onClear}
          className="text-muted-foreground hover:text-foreground text-xs underline"
        >
          Clear
        </button>
      </div>
      <div className="h-4 w-px bg-border" />
      <div className="flex items-center gap-2 flex-wrap">
        {showMarkReviewed && (
          <Button
            size="sm"
            variant="outline"
            disabled={isLoading}
            onClick={() => onAction("Reviewed")}
          >
            {isLoading ? "…" : "Mark Reviewed"}
          </Button>
        )}
        {showMarkApproved && (
          <Button
            size="sm"
            variant="outline"
            disabled={isLoading}
            onClick={() => onAction("Approved")}
          >
            {isLoading ? "…" : "Mark Approved"}
          </Button>
        )}
        {(showTallyInput || showJbInput || showPaymentDoneInput) && (
          <div className="flex items-center gap-2">
            <Input
              type={showPaymentDoneInput ? "date" : "text"}
              max={
                showPaymentDoneInput
                  ? new Date().toISOString().split("T")[0]
                  : undefined
              }
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                showTallyInput
                  ? "Tally No."
                  : showJbInput
                    ? "JB Number"
                    : "Payment Date"
              }
              className="h-8 w-44 text-xs"
            />
            <Button
              size="sm"
              disabled={isLoading || !inputValue.trim()}
              onClick={() =>
                handleConfirm(
                  showTallyInput ? "tally" : showJbInput ? "jb" : "payment_done",
                )
              }
            >
              {isLoading
                ? "…"
                : showTallyInput
                  ? "Set Tally"
                  : showJbInput
                    ? "Close with JB"
                    : "Close Payment"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Row is locked (already processed, can't re-select for bulk action)
const isRowLocked = (item: PaymentStatusItem, tab: string): boolean => {
  if (tab === "under_process" && !!item.payment_done_date) return true;
  return false;
};

// ---------------------------------------------------------------------------
// PaymentTypeTable — one table for a given payment type within a tab
// ---------------------------------------------------------------------------
interface PaymentTypeTableProps {
  items: PaymentStatusItem[];
  currentTab: string;
  selectedIds: number[];
  masterDuplicateIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onToggleAll: (ids: number[]) => void;
  onViewLogs: (refNo: string, logs: string | null) => void;
  onEditRemarks: (item: PaymentStatusItem) => void;
}

const PaymentTypeTable = ({
  items,
  currentTab,
  selectedIds,
  masterDuplicateIds,
  onToggleSelect,
  onToggleAll,
  onViewLogs,
  onEditRemarks,
}: PaymentTypeTableProps) => {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground italic">
        No payments in this category.
      </p>
    );
  }

  const allSelected = items
    .filter((i) => !isRowLocked(i, currentTab))
    .every((i) => selectedIds.includes(i.id));
  const someSelected = items.some((i) => selectedIds.includes(i.id));

  // Which extra columns to show based on tab
  const showOverdueBy = ["new", "reviewed", "approved"].includes(currentTab);
  const showRemarks = true;
  const showTallyNo = ["approved", "under_process", "closed"].includes(currentTab);
  const showJbNumber = currentTab === "closed";
  const showUtr = ["under_process", "closed"].includes(currentTab);

  return (
    <div className="border rounded-lg overflow-auto max-h-[60vh]">
      <Table>
        <TableHeader className="sticky top-0 bg-background z-10">
          <TableRow>
            <TableHead className="w-10">
              <button
                onClick={() => {
                  const selectableIds = items
                    .filter((i) => !isRowLocked(i, currentTab))
                    .map((i) => i.id);
                  onToggleAll(selectableIds);
                }}
                className="flex items-center justify-center opacity-70 hover:opacity-100"
                title={allSelected ? "Deselect all" : "Select all"}
              >
                {allSelected ? (
                  <CheckSquare className="w-4 h-4 text-primary" />
                ) : someSelected ? (
                  <Square className="w-4 h-4 text-primary/60" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
              </button>
            </TableHead>
            <TableHead className="w-[90px]">Date</TableHead>
            <TableHead className="w-[120px]">PO / Ref No.</TableHead>
            <TableHead className="min-w-[130px]">Party Name</TableHead>
            <TableHead className="min-w-[110px]">Expense</TableHead>
            <TableHead className="w-[90px]">Due Date</TableHead>
            {showOverdueBy && (
              <TableHead className="w-[80px] text-center">Overdue By</TableHead>
            )}
            <TableHead className="w-[110px] text-right">Amount</TableHead>
            {showRemarks && (
              <TableHead className="min-w-[160px]">Remarks</TableHead>
            )}
            {showTallyNo && <TableHead className="w-[110px]">Tally No</TableHead>}
            {showJbNumber && <TableHead className="w-[110px]">JB No</TableHead>}
            {showUtr && <TableHead className="w-[130px]">Paid Date</TableHead>}

            {/* Dynamic SLA Headers based on tab */}
            {currentTab === "new" && (
              <TableHead className="w-[100px] text-center">Review</TableHead>
            )}
            {currentTab === "reviewed" && (
              <>
                <TableHead className="w-[100px] text-center">Reviewed</TableHead>
                <TableHead className="w-[100px] text-center">Approve</TableHead>
              </>
            )}
            {currentTab === "approved" && (
              <>
                <TableHead className="w-[100px] text-center">Reviewed</TableHead>
                <TableHead className="w-[100px] text-center">Approved</TableHead>
                <TableHead className="w-[100px] text-center">Download</TableHead>
              </>
            )}
            {currentTab === "under_process" && (
              <>
                <TableHead className="w-[100px] text-center">Reviewed</TableHead>
                <TableHead className="w-[100px] text-center">Approved</TableHead>
                <TableHead className="w-[100px] text-center">Downloaded</TableHead>
                <TableHead className="w-[100px] text-center">
                  Paid Date Pending
                </TableHead>
              </>
            )}
            {currentTab === "closed" && (
              <>
                <TableHead className="w-[100px] text-center">Downloaded</TableHead>
                <TableHead className="w-[100px] text-center">Closed</TableHead>
              </>
            )}

            <TableHead className="w-[60px] text-center">Logs</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            const locked = isRowLocked(item, currentTab);
            const overdueDays = calcOverdueDays(item.due_date);
            const isDuplicate = masterDuplicateIds.has(item.id);

            return (
              <TableRow
                key={item.id}
                className={`
                  ${isSelected ? "bg-primary/5" : ""}
                  ${locked ? "opacity-60" : "cursor-pointer"}
                  ${isDuplicate ? "bg-red-50 dark:bg-red-950/30" : ""}
                `}
                onClick={() => !locked && onToggleSelect(item.id)}
              >
                <TableCell
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!locked) onToggleSelect(item.id);
                  }}
                >
                  {locked ? (
                    <span className="text-muted-foreground/40">
                      <Square className="w-4 h-4" />
                    </span>
                  ) : isSelected ? (
                    <CheckSquare className="w-4 h-4 text-primary" />
                  ) : isDuplicate ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <AlertCircle className="w-4 h-4 text-destructive" />
                        </TooltipTrigger>
                        <TooltipContent>Possible Duplicate Entry</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    <Square className="w-4 h-4 text-muted-foreground" />
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                  {formatDateGlobal(item.date)}
                </TableCell>
                <TableCell className="font-medium text-xs">
                  {getPoOrRef(item)}
                </TableCell>
                <TableCell className="text-sm">{item.party_name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {item.nature_of_expense}
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap">
                  {formatDateGlobal(item.due_date)}
                </TableCell>
                {showOverdueBy && (
                  <TableCell className="text-center">
                    {overdueDays ? (
                      <span className="text-xs font-semibold text-destructive">
                        {overdueDays}d
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}
                <TableCell className="text-right font-semibold text-sm">
                  {formatAmount(item.amount)}
                </TableCell>
                {showRemarks && (
                  <TableCell
                    className="text-xs text-muted-foreground max-w-[200px]"
                    title={item.remarks || ""}
                  >
                    <div className="flex items-center gap-1">
                      <span className="truncate">{item.remarks || "-"}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditRemarks(item);
                        }}
                        className="shrink-0 p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-primary transition-colors"
                        title="Edit remarks"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  </TableCell>
                )}
                {showTallyNo && (
                  <TableCell className="text-xs font-mono">
                    {item.tally_no ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {item.tally_no}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}
                {showJbNumber && (
                  <TableCell className="text-xs font-mono">
                    {item.jb_number ? (
                      <span className="text-violet-600 dark:text-violet-400">
                        {item.jb_number}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}
                {showUtr && (
                  <TableCell className="text-xs font-mono">
                    {item.payment_done_date ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {formatDateGlobal(item.payment_done_date)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}

                {/* Dynamic SLA Cells based on tab */}
                {currentTab === "new" && (
                  <TableCell className="text-center">
                    <StatusCell
                      done={false}
                      prevDate={item.created_at || item.date}
                      show={true}
                    />
                  </TableCell>
                )}
                {currentTab === "reviewed" && (
                  <>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.reviewed_at}
                        prevDate={item.created_at || item.date}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={false}
                        prevDate={item.reviewed_at}
                        show={true}
                      />
                    </TableCell>
                  </>
                )}
                {currentTab === "approved" && (
                  <>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.reviewed_at}
                        prevDate={item.created_at || item.date}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.approved_at}
                        prevDate={item.reviewed_at}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={false}
                        prevDate={item.approved_at}
                        show={true}
                      />
                    </TableCell>
                  </>
                )}
                {currentTab === "under_process" && (
                  <>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.reviewed_at}
                        prevDate={item.created_at || item.date}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.approved_at}
                        prevDate={item.reviewed_at}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.under_process_at}
                        prevDate={item.approved_at}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={false}
                        prevDate={item.under_process_at}
                        show={true}
                      />
                    </TableCell>
                  </>
                )}
                {currentTab === "closed" && (
                  <>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.under_process_at}
                        prevDate={item.approved_at}
                        show={true}
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <StatusCell
                        done={true}
                        date={item.closed_at}
                        prevDate={item.under_process_at}
                        show={true}
                      />
                    </TableCell>
                  </>
                )}

                <TableCell className="text-center">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewLogs(getPoOrRef(item), item.activity_log);
                    }}
                  >
                    <History className="w-3.5 h-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

// ---------------------------------------------------------------------------
// PaymentTabContent — inner tabs (Advance / Imprest / Ref No) + bulk bar
// ---------------------------------------------------------------------------
interface PaymentTabContentProps {
  data: PaymentStatusItem[];
  isLoading: boolean;
  currentTab: string;
  visibleTypes: PaymentType[];
  masterDuplicateIds: Set<number>;
  user: any;
  onRefresh: () => void;
  onDownload?: (selectedIds: number[]) => void;
  onClosePayment?: (
    selectedIds: number[],
    date: string,
    resolutionMap?: Record<number, number>,
  ) => void;
  onViewLogs: (refNo: string, logs: string | null) => void;
  onEditRemarks: (item: PaymentStatusItem) => void;
}

const PaymentTabContent = ({
  data,
  isLoading,
  currentTab,
  visibleTypes,
  masterDuplicateIds,
  user,
  onRefresh,
  onDownload,
  onClosePayment,
  onViewLogs,
  onEditRemarks,
}: PaymentTabContentProps) => {
  const [activeType, setActiveType] = useState<PaymentType>(visibleTypes[0]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isBulkLoading, setIsBulkLoading] = useState(false);

  // Reset selection and active type when outer tab changes
  useEffect(() => {
    setSelectedIds([]);
    setActiveType(visibleTypes[0]);
  }, [currentTab]);

  // Reset selection when type tab changes
  useEffect(() => {
    setSelectedIds([]);
  }, [activeType]);

  if (isLoading) {
    return (
      <div className="p-4 space-y-3">
        <Skeleton className="h-10 w-full" />
        {[...Array(4)].map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
        <AlertCircle className="w-8 h-8 opacity-30" />
        <p className="text-sm">No payments in this stage.</p>
      </div>
    );
  }

  // Group by type
  const grouped: Record<PaymentType, PaymentStatusItem[]> = {
    Advance: data.filter((i) => i.payment_type === "Advance"),
    Imprest: data.filter((i) => i.payment_type === "Imprest"),
    PurchaseBooking: data.filter((i) => i.payment_type === "PurchaseBooking"),
  };

  const getTotal = (type: PaymentType) =>
    grouped[type].reduce((s, i) => s + formatAmountNum(i.amount), 0);

  const activeTotal = getTotal(activeType);
  const activeItems = grouped[activeType] || [];
  const activeCount = activeItems.length;

  const toggleSelect = (id: number) =>
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const toggleAll = (ids: number[]) => {
    const allIn = ids.every((id) => selectedIds.includes(id));
    setSelectedIds((prev) =>
      allIn
        ? prev.filter((id) => !ids.includes(id))
        : [...new Set([...prev, ...ids])],
    );
  };

  const handleBulkAction = async (action: string, value?: string) => {
    setIsBulkLoading(true);
    try {
      if (
        action === "Reviewed" ||
        action === "Approved" ||
        action === "Under Process"
      ) {
        await PaymentStatusService.bulkUpdateStatus(selectedIds, action);
        toast.success(`${selectedIds.length} payment(s) marked as ${action}.`);
      } else if (action === "tally") {
        await PaymentStatusService.bulkSetTallyNumber(selectedIds, value!);
        toast.success(`Tally No. set for ${selectedIds.length} payment(s).`);
      } else if (action === "jb") {
        await PaymentStatusService.bulkSetJbNumber(selectedIds, value!);
        toast.success(`JB Number set. ${selectedIds.length} payment(s) closed.`);
      } else if (action === "payment_done") {
        if (onClosePayment) {
          await onClosePayment(selectedIds, value!);
        } else {
          await PaymentStatusService.bulkSetPaymentDoneDate(selectedIds, value!);
          toast.success(
            `Payment date set. ${selectedIds.length} payment(s) closed.`,
          );
        }
      }
      setSelectedIds([]);
      onRefresh();
    } catch (err: any) {
      toast.error(err.body?.message || "Action failed. Please try again.");
    } finally {
      setIsBulkLoading(false);
    }
  };

  return (
    <div>
      {/* Type sub-tabs row with total on right */}
      <div className="flex items-center justify-between mb-3">
        <Tabs
          value={activeType}
          onValueChange={(v) => setActiveType(v as PaymentType)}
        >
          <TabsList className="h-8">
            {visibleTypes.map((type) => {
              const count = grouped[type].length;
              return (
                <TabsTrigger
                  key={type}
                  value={type}
                  className="h-7 text-xs flex items-center gap-1.5 px-3"
                >
                  {PAYMENT_TYPE_LABELS[type]}
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono
                    ${
                      activeType === type
                        ? "bg-muted-foreground/20 text-foreground"
                        : "bg-muted/50 text-muted-foreground"
                    }`}
                  >
                    {count}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-3">
          {/* Download button for approved tab */}
          {onDownload && currentTab === "approved" && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs gap-1.5 border-emerald-500 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950"
              onClick={() => onDownload(selectedIds)}
            >
              <Download className="w-3.5 h-3.5" />
              Download &amp; Process
            </Button>
          )}
          {/* Active type total */}
          <div className="text-right">
            <p className="text-[10px] text-muted-foreground tracking-wide">
              {PAYMENT_TYPE_LABELS[activeType]} Total
            </p>
            <p className="text-sm font-bold font-mono text-foreground">
              ₹{activeTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
              <span className="text-xs font-normal text-muted-foreground ml-1.5">
                ({activeCount})
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Bulk action bar */}
      <BulkActionBar
        selectedIds={selectedIds}
        currentTab={currentTab}
        activeType={activeType}
        onAction={handleBulkAction}
        isLoading={isBulkLoading}
        onClear={() => setSelectedIds([])}
        user={user}
        items={activeItems}
      />

      {/* Table */}
      <PaymentTypeTable
        items={activeItems}
        currentTab={currentTab}
        selectedIds={selectedIds}
        masterDuplicateIds={masterDuplicateIds}
        onToggleSelect={toggleSelect}
        onToggleAll={toggleAll}
        onViewLogs={onViewLogs}
        onEditRemarks={onEditRemarks}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------
const DepartmentSpendingPage = () => {
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const yearOptions = getYearOptions();
  const [activeTab, setActiveTab] = useState("new");
  const { user } = useStore();

  const [paymentsSummary, setPaymentsSummary] = useState<PaymentStatusSummary>({
    new: [],
    reviewed: [],
    approved: [],
    under_process: [],
    closed: [],
  });

  const [isStatusLoading, setIsStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [lastPaymentUploadTime, setLastPaymentUploadTime] = useState<string | null>(
    null,
  );
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [confirmData, setConfirmData] = useState<PaymentUploadConfirmData | null>(
    null,
  );
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);

  const [logsDialogData, setLogsDialogData] = useState<{
    open: boolean;
    logs: string | null;
    refNo: string;
  }>({
    open: false,
    logs: null,
    refNo: "",
  });

  // Remarks editing state
  const [remarksDialog, setRemarksDialog] = useState<{
    open: boolean;
    item: PaymentStatusItem | null;
    value: string;
    saving: boolean;
  }>({
    open: false,
    item: null,
    value: "",
    saving: false,
  });

  const [resolutionIssues, setResolutionIssues] = useState<any[]>([]);
  const [isResolutionDialogOpen, setIsResolutionDialogOpen] = useState(false);
  const [resolutionMap, setResolutionMap] = useState<Record<number, number>>({});
  const [lastDownloadIds, setLastDownloadIds] = useState<number[]>([]);
  const [resolutionSource, setResolutionSource] = useState<
    "download" | "payment_done"
  >("download");
  const [lastPaymentDoneDate, setLastPaymentDoneDate] = useState<string>("");

  // Payment schedule states
  const [selectedYear, setSelectedYear] = useState<string>(yearOptions[0]);
  const [reportData, setReportData] = useState<DepartmentSpendingReport[]>([]);
  const [isScheduleLoading, setIsScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [dialogParams, setDialogParams] = useState<{
    department: string;
    month: keyof MonthlyTotals;
    year: string;
  } | null>(null);

  const fetchPaymentStatusData = useCallback(async () => {
    setIsStatusLoading(true);
    setStatusError(null);
    try {
      const data = await PaymentStatusService.getPaymentsSummary();
      setPaymentsSummary(
        data || {
          new: [],
          reviewed: [],
          approved: [],
          under_process: [],
          closed: [],
        },
      );
    } catch (err: any) {
      if (err.status !== 204) setStatusError("Failed to load payment data.");
      setPaymentsSummary({
        new: [],
        reviewed: [],
        approved: [],
        under_process: [],
        closed: [],
      });
    } finally {
      setIsStatusLoading(false);
    }
  }, []);

  const fetchLastUploadTime = useCallback(async () => {
    try {
      const res = await PaymentStatusService.getLastUploadTime();
      setLastPaymentUploadTime(res.last_upload_time);
    } catch {
      setLastPaymentUploadTime(null);
    }
  }, []);

  useEffect(() => {
    fetchPaymentStatusData();
    fetchLastUploadTime();
  }, []);

  useEffect(() => {
    if (activeTab !== "payment-schedule") return;
    (async () => {
      setIsScheduleLoading(true);
      setScheduleError(null);
      try {
        const data = await MRDepartmentService.getDepartmentSpendingReport(
          parseInt(selectedYear),
        );
        setReportData(data);
      } catch (err: any) {
        if (err.status === 204) setReportData([]);
        else {
          setScheduleError("Failed to load spending report.");
          setReportData([]);
        }
      } finally {
        setIsScheduleLoading(false);
      }
    })();
  }, [selectedYear, activeTab]);

  const handleSaveRemarks = async () => {
    if (!remarksDialog.item) return;
    setRemarksDialog((prev) => ({ ...prev, saving: true }));
    try {
      const res = await PaymentStatusService.updateRemarks(
        remarksDialog.item.id,
        remarksDialog.value.trim(),
      );
      toast.success(res.message || "Remarks updated.");
      setRemarksDialog({ open: false, item: null, value: "", saving: false });
      fetchPaymentStatusData();
    } catch (err: any) {
      toast.error(err.body?.message || "Failed to update remarks.");
      setRemarksDialog((prev) => ({ ...prev, saving: false }));
    }
  };

  const handleDownload = async (
    ids: number[],
    currentResolutionMap: Record<number, number> = {},
  ) => {
    setResolutionSource("download");
    try {
      const url = `${process.env.NEXT_PUBLIC_API_BASE_URL}/procurement/payments/download`;
      // Get token from Zustand store (persisted in localStorage)
      const token = useStore.getState().token;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
        },
        body: JSON.stringify({ ids, resolution_map: currentResolutionMap }),
      });
      if (res.status === 204) {
        toast.info("No eligible payments to download.");
        return;
      }
      if (res.status === 403) {
        toast.error("Not authorized to download.");
        return;
      }
      if (res.status === 428) {
        // Needs resolution
        const responseData = await res.json();
        setResolutionIssues(responseData.data?.issues || []);
        setLastDownloadIds(ids);
        setIsResolutionDialogOpen(true);
        return;
      }
      if (!res.ok) {
        toast.error("Download failed.");
        return;
      }
      const blob = await res.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      const cd = res.headers.get("content-disposition") || "";
      const match = cd.match(/filename="?([^"]+)"?/);
      const now = new Date();
      const ddmmyy = `${String(now.getDate()).padStart(2, "0")}${String(
        now.getMonth() + 1,
      ).padStart(2, "0")}${String(now.getFullYear()).slice(-2)}`;
      link.download = match ? match[1] : `bulkicpayment ${ddmmyy}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);
      toast.success("Downloaded! Payments moved to Under Process.");
      fetchPaymentStatusData();
    } catch (err) {
      toast.error("Download error. Please try again.");
    }
  };

  const handlePaymentDone = async (
    ids: number[],
    date: string,
    currentResolutionMap: Record<number, number> = {},
  ) => {
    setResolutionSource("payment_done");
    setLastPaymentDoneDate(date);
    setLastDownloadIds(ids); // Re-use this state for selected IDs
    setIsStatusLoading(true);
    try {
      const res = await PaymentStatusService.bulkSetPaymentDoneDate(
        ids,
        date,
        currentResolutionMap,
      );

      toast.success(
        res.message || `Payment date set. ${ids.length} payment(s) closed.`,
      );
      fetchPaymentStatusData();
    } catch (err: any) {
      // Handle resolution required (428)
      if (err.status === 428) {
        setResolutionIssues(err.body?.data?.issues || []);
        setIsResolutionDialogOpen(true);
        return;
      }
      toast.error(err.body?.message || "Action failed. Please try again.");
    } finally {
      setIsStatusLoading(false);
    }
  };

  const handlePaymentUpload = async (file: File) => {
    setIsStatusLoading(true);
    toast.info("Analyzing payment file…");
    try {
      const res = await PaymentStatusService.uploadPayments(file);
      if (res.status === "needs_confirmation") {
        setConfirmData(res);
        setIsConfirmDialogOpen(true);
      } else {
        toast.success(res.message || "Uploaded successfully!");
        await fetchPaymentStatusData();
        await fetchLastUploadTime();
      }
    } catch (err: any) {
      toast.error("Upload failed.", {
        description: err.body?.message || err.message,
      });
    } finally {
      setIsStatusLoading(false);
      setIsUploadDialogOpen(false);
    }
  };

  const handleUploadConfirm = async (payload: {
    new_entries: any[];
    updates: any[];
  }) => {
    setIsStatusLoading(true);
    try {
      const res = await PaymentStatusService.uploadConfirmPayments(payload);
      toast.success(res.message || "Payments processed successfully!", {
        description: `Inserted: ${res.inserted}, Updated: ${res.updated}`,
      });
      setIsConfirmDialogOpen(false);
      setConfirmData(null);
      await fetchPaymentStatusData();
      await fetchLastUploadTime();
    } catch (err: any) {
      toast.error("Confirmation failed.", {
        description: err.body?.message || err.message,
      });
    } finally {
      setIsStatusLoading(false);
    }
  };

  // ----- Global search filtering -----
  const filteredPayments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filterItems = (items: PaymentStatusItem[] | undefined) => {
      if (!items) return [];
      if (!term) return items;
      return items.filter((item) =>
        [
          item.po_number,
          item.ref_no,
          item.party_name,
          item.nature_of_expense,
          item.payment_done_date,
          item.jb_number,
          item.tally_no,
          item.amount?.toString(),
        ].some((f) => f && f.toLowerCase().includes(term)),
      );
    };
    return {
      new: filterItems(paymentsSummary?.new),
      reviewed: filterItems(paymentsSummary?.reviewed),
      approved: filterItems(paymentsSummary?.approved),
      under_process: filterItems(paymentsSummary?.under_process),
      closed: filterItems(paymentsSummary?.closed),
    };
  }, [paymentsSummary, searchTerm]);

  // ----- Identify Master Duplicate IDs Across ALL Tabs -----
  const masterDuplicateIds = useMemo(() => {
    const allItems: PaymentStatusItem[] = [
      ...(paymentsSummary?.new || []),
      ...(paymentsSummary?.reviewed || []),
      ...(paymentsSummary?.approved || []),
      ...(paymentsSummary?.under_process || []),
      ...(paymentsSummary?.closed || []),
    ];

    const signatureMap = new Map<string, number[]>();
    const refPartyMap = new Map<string, number[]>();
    const duplicateIdSet = new Set<number>();

    allItems.forEach((item) => {
      // Signature checks same amount, same party, same type, same date
      // Note: we don't include status here because it can move between tabs
      const sig = [
        item.date,
        item.party_name?.trim().toLowerCase(),
        item.payment_type,
        item.amount?.toString(),
        item.nature_of_expense?.trim().toLowerCase(),
      ].join("|");

      if (signatureMap.has(sig)) {
        signatureMap.get(sig)!.forEach((id) => duplicateIdSet.add(id));
        duplicateIdSet.add(item.id);
        signatureMap.get(sig)!.push(item.id);
      } else {
        signatureMap.set(sig, [item.id]);
      }

      // 2. Ref No + Party Name checks for PurchaseBooking
      if (item.payment_type === "PurchaseBooking" && item.ref_no) {
        const refSig = `REF|${item.ref_no.trim().toLowerCase()}|${item.party_name
          ?.trim()
          .toLowerCase()}`;
        if (refPartyMap.has(refSig)) {
          refPartyMap.get(refSig)!.forEach((id) => duplicateIdSet.add(id));
          duplicateIdSet.add(item.id);
          refPartyMap.get(refSig)!.push(item.id);
        } else {
          refPartyMap.set(refSig, [item.id]);
        }
      }
    });

    return duplicateIdSet;
  }, [paymentsSummary]);

  // ----- Tab count helpers -----
  const getCount = (tab: keyof typeof filteredPayments) =>
    filteredPayments[tab].length;

  // ----- Payment Schedule -----
  const { monthlyGrandTotals, grandTotal } = useMemo(() => {
    const totals = Object.fromEntries(monthColumns.map((m) => [m, 0])) as Record<
      keyof MonthlyTotals,
      number
    >;
    let total = 0;
    for (const row of reportData) {
      total += row.year_total;
      for (const m of monthColumns) totals[m] += row.monthly_totals[m];
    }
    return { monthlyGrandTotals: totals, grandTotal: total };
  }, [reportData]);

  const formatCurrencyCell = (value: number | null | undefined) => {
    if (!value) return <span className="text-muted-foreground">-</span>;
    return value.toLocaleString("en-IN", { maximumFractionDigits: 0 });
  };

  const MAIN_TABS = [
    { value: "new", label: "New", count: getCount("new") },
    { value: "reviewed", label: "Reviewed", count: getCount("reviewed") },
    { value: "approved", label: "Approved", count: getCount("approved") },
    {
      value: "under_process",
      label: "Under Process",
      count: getCount("under_process"),
    },
    { value: "closed", label: "Closed", count: getCount("closed") },
  ];

  return (
    <div className="container mx-auto p-4 pb-12">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payment Management</h1>
          {lastPaymentUploadTime && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Last upload:{" "}
              {formatDistanceToNow(new Date(lastPaymentUploadTime), {
                addSuffix: true,
              })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => setIsUploadDialogOpen(true)} size="sm">
            Upload Sheet
          </Button>
        </div>
      </div>

      {statusError && (
        <div className="flex items-center gap-2 p-3 mb-4 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {statusError}
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Main tab list */}
        <TabsList className="mb-5 flex-wrap h-auto gap-1">
          {MAIN_TABS.map(({ value, label, count }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="flex items-center gap-1.5 h-9 px-4"
            >
              {label}
              {isStatusLoading ? (
                <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded font-mono">
                  …
                </span>
              ) : (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-mono
                  ${
                    count > 0
                      ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {count}
                </span>
              )}
            </TabsTrigger>
          ))}
          <TabsTrigger value="payment-schedule" className="h-9 px-4">
            Payment Schedule
          </TabsTrigger>
        </TabsList>

        {/* Payment status tabs */}
        {MAIN_TABS.map(({ value }) => (
          <TabsContent key={value} value={value} className="mt-0">
            <PaymentTabContent
              data={filteredPayments[value as keyof typeof filteredPayments]}
              isLoading={isStatusLoading && activeTab === value}
              currentTab={value}
              visibleTypes={TAB_TYPE_VISIBILITY[value]}
              masterDuplicateIds={masterDuplicateIds}
              user={user}
              onRefresh={fetchPaymentStatusData}
              onDownload={value === "approved" ? handleDownload : undefined}
              onClosePayment={
                value === "under_process" ? handlePaymentDone : undefined
              }
              onViewLogs={(refNo, logs) =>
                setLogsDialogData({ open: true, refNo, logs })
              }
              onEditRemarks={(item) =>
                setRemarksDialog({
                  open: true,
                  item,
                  value: item.remarks || "",
                  saving: false,
                })
              }
            />
          </TabsContent>
        ))}

        {/* Payment Schedule */}
        <TabsContent value="payment-schedule" className="mt-0">
          <div className="flex justify-end mb-4">
            <div className="flex items-center gap-2">
              <Label htmlFor="year-select" className="text-sm">
                Year
              </Label>
              <Select
                value={selectedYear}
                onValueChange={setSelectedYear}
                disabled={isScheduleLoading}
              >
                <SelectTrigger id="year-select" className="w-[120px] h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={y}>
                      {y}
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
                  {monthColumns.map((m) => (
                    <TableHead key={m} className="text-right capitalize">
                      {m}
                    </TableHead>
                  ))}
                  <TableHead className="text-right w-[150px]">Year Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isScheduleLoading &&
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <Skeleton className="h-5 w-32" />
                      </TableCell>
                      {[...Array(13)].map((_, j) => (
                        <TableCell key={j} className="text-right">
                          <Skeleton className="h-5 w-20" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                {!isScheduleLoading && scheduleError && (
                  <TableRow>
                    <TableCell
                      colSpan={14}
                      className="text-center text-destructive"
                    >
                      {scheduleError}
                    </TableCell>
                  </TableRow>
                )}
                {!isScheduleLoading &&
                  !scheduleError &&
                  reportData.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={14}
                        className="text-center text-muted-foreground"
                      >
                        No spending data for {selectedYear}.
                      </TableCell>
                    </TableRow>
                  )}
                {!isScheduleLoading &&
                  reportData.map((row) => (
                    <TableRow key={row.department}>
                      <TableCell className="font-medium sticky left-0 bg-background z-10">
                        {row.department}
                      </TableCell>
                      {monthColumns.map((m) => {
                        const v = row.monthly_totals[m];
                        return (
                          <TableCell
                            key={m}
                            className={`text-right ${
                              v > 0 ? "cursor-pointer hover:font-bold" : ""
                            }`}
                            onClick={() =>
                              v > 0 &&
                              setDialogParams({
                                department: row.department,
                                month: m,
                                year: selectedYear,
                              })
                            }
                          >
                            {formatCurrencyCell(v)}
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-right font-bold">
                        {formatCurrencyCell(row.year_total)}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
              {!isScheduleLoading && !scheduleError && reportData.length > 0 && (
                <TableFooter className="sticky bottom-0 bg-muted">
                  <TableRow>
                    <TableHead className="sticky left-0 bg-muted z-10 font-bold">
                      Grand Total
                    </TableHead>
                    {monthColumns.map((m) => (
                      <TableCell key={`t-${m}`} className="text-right font-bold">
                        {formatCurrencyCell(monthlyGrandTotals[m])}
                      </TableCell>
                    ))}
                    <TableCell className="text-right font-bold">
                      {formatCurrencyCell(grandTotal)}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Spending details dialog */}
      <Dialog
        open={!!dialogParams}
        onOpenChange={(open) => !open && setDialogParams(null)}
      >
        <DialogContent className="max-w-5xl">
          {dialogParams && <SpendingDetailsDialogContent {...dialogParams} />}
        </DialogContent>
      </Dialog>

      {/* Upload dialog */}
      <PendencyUploadDialog
        onUpload={handlePaymentUpload}
        open={isUploadDialogOpen}
        setOpen={setIsUploadDialogOpen}
        hideDatePickers
      />

      {/* Confirmation Dialog */}
      <PaymentUploadConfirmDialog
        open={isConfirmDialogOpen}
        setOpen={setIsConfirmDialogOpen}
        data={confirmData}
        onConfirm={handleUploadConfirm}
        isLoading={isStatusLoading}
      />

      {/* Logs Dialog */}
      <PaymentLogsDialog
        open={logsDialogData.open}
        setOpen={(open) => setLogsDialogData((prev) => ({ ...prev, open }))}
        logs={logsDialogData.logs}
        paymentRefNo={logsDialogData.refNo}
      />

      {/* Edit Remarks Dialog */}
      <Dialog
        open={remarksDialog.open}
        onOpenChange={(open) => {
          if (!open)
            setRemarksDialog({ open: false, item: null, value: "", saving: false });
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Remarks</DialogTitle>
            <DialogDescription>
              {remarksDialog.item
                ? `${getPoOrRef(remarksDialog.item)} — ${
                    remarksDialog.item.party_name
                  }`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Textarea
              value={remarksDialog.value}
              onChange={(e) => {
                if (e.target.value.length <= 1000) {
                  setRemarksDialog((prev) => ({ ...prev, value: e.target.value }));
                }
              }}
              placeholder="Enter remarks..."
              rows={5}
              className="resize-none text-sm"
              maxLength={1500}
            />
            <p className="text-[10px] text-muted-foreground text-right">
              {remarksDialog.value.length}/1500
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setRemarksDialog({
                  open: false,
                  item: null,
                  value: "",
                  saving: false,
                })
              }
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveRemarks}
              disabled={remarksDialog.saving}
            >
              {remarksDialog.saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Vendor Resolution Dialog */}
      <Dialog
        open={isResolutionDialogOpen}
        onOpenChange={setIsResolutionDialogOpen}
      >
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Action Required: Vendor Details</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <p className="text-sm text-muted-foreground">
              We couldn't{" "}
              {resolutionSource === "download"
                ? "generate the download sheet"
                : "close these payments"}{" "}
              because some payments have missing or ambiguous vendor details. Please
              resolve the issues below or fix them in the Users section.
            </p>
            {resolutionIssues.map((issue, idx) => (
              <div key={idx} className="border p-3 rounded-md space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="font-semibold">{issue.party_name}</span>
                    <Badge variant="outline" className="ml-2 text-[10px]">
                      Payment #{issue.payment_id}
                    </Badge>
                  </div>
                  {issue.issue_type === "duplicate_vendor" ? (
                    <Badge
                      variant="secondary"
                      className="text-yellow-600 bg-yellow-50"
                    >
                      Duplicate Match
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="text-red-600 bg-red-50">
                      Action Needed
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{issue.message}</p>

                {issue.issue_type === "duplicate_vendor" && (
                  <div className="mt-2">
                    <Select
                      value={resolutionMap[issue.payment_id]?.toString()}
                      onValueChange={(val) =>
                        setResolutionMap((prev) => ({
                          ...prev,
                          [issue.payment_id]: Number(val),
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select correct vendor profile" />
                      </SelectTrigger>
                      <SelectContent>
                        {issue.candidates.map((cand: any) => (
                          <SelectItem key={cand.id} value={cand.id.toString()}>
                            {cand.name} (A/C: {cand.account || "None"}, IFSC:{" "}
                            {cand.ifsc || "None"})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <Button
              variant="outline"
              onClick={() => setIsResolutionDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={
                isStatusLoading ||
                resolutionIssues.some(
                  (i) =>
                    i.issue_type === "duplicate_vendor" &&
                    !resolutionMap[i.payment_id],
                ) ||
                resolutionIssues.some((i) => i.issue_type !== "duplicate_vendor")
              }
              onClick={() => {
                setIsResolutionDialogOpen(false);
                if (resolutionSource === "download") {
                  handleDownload(lastDownloadIds, resolutionMap);
                } else {
                  handlePaymentDone(
                    lastDownloadIds,
                    lastPaymentDoneDate,
                    resolutionMap,
                  );
                }
              }}
            >
              {resolutionSource === "download" ? "Retry Download" : "Retry Closing"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default withAuth(DepartmentSpendingPage, [1, 2, 7, 10]);
