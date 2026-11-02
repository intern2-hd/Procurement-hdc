// components/Npo-table.tsx
import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import {
  ArrowUpDown,
  MoreHorizontal,
  Loader2,
  ChevronRight,
  Eye,
  Filter,
  X,
  Check,
  XCircle,
  RotateCcw,
  Pencil,
  History,
} from "lucide-react";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import Link from "next/link";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { RemarksCell } from "./RemarksCell";
import { GroupedOpr } from "../app/procurement/add-new-purchse-order/page";
import { number } from "zod";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PoVendorDetails } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { DatePicker } from "./ui/date-picker";
import { toast } from "sonner";
import { format } from "date-fns";

type OprTableProps = {
  data: GroupedOpr[];
  onSelect?: (po: Opr) => void;
  detailsCache: Record<string, PoVendorDetails>;
  loadingPo: string | null;
  onFetchDetails: (orderNumber: string) => void;
  statusFilter: { column: string; value: string } | null;
  onToggleStatusFilter: (column: string, value: string) => void;
};

// Function to sort columns
const sortHeader =
  <TData, TValue>(label: string) =>
  (header: HeaderContext<TData, TValue>) => {
    const { column } = header;
    return (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      >
        {label}
        <ArrowUpDown className="h-4 w-4" />
      </Button>
    );
  };

const getColumns = (
  onSelect?: (po: Opr) => void,
  detailsCache?: Record<string, PoVendorDetails>,
  loadingPo?: string | null,
  onFetchDetails?: (orderNumber: string) => void,
  statusFilter?: { column: string; value: string } | null,
  onToggleStatusFilter: (column: string, value: string) => void = () => {},
): ColumnDef<GroupedOpr>[] => [
  {
    id: "expander",
    header: "View",
    cell: ({ row }) => {
      // We still apply indentation based on the group level
      return (
        <div
          style={{ paddingLeft: `${row.depth * 1.5}rem` }}
          className="flex items-center"
        >
          {row.getCanExpand() ? (
            // This is a group row (Party or Order)
            row.getIsExpanded() ? (
              // If it IS EXPANDED, show the VIEW icon
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={(e) => {
                  e.stopPropagation(); // Prevents the row from collapsing when you click the icon
                  onSelect?.(row.original);
                }}
                title="View Representative Item Details"
              >
                <Eye className="w-4 h-4" />
              </Button>
            ) : (
              // If it IS COLLAPSED, show the EXPAND icon
              <div className="flex items-center justify-center w-6 h-6">
                <ChevronRight className="h-4 w-4" />
              </div>
            )
          ) : (
            // This is a final item row, which can't be expanded. Show the VIEW icon.
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={(e) => {
                e.stopPropagation();
                onSelect?.(row.original);
              }}
              title="View Details"
            >
              <Eye className="w-4 h-4" />
            </Button>
          )}
        </div>
      );
    },
  },
  { accessorKey: "date", header: sortHeader("Date") },
  {
    accessorKey: "party_name",
    header: sortHeader("Party Name"),
    cell: ({ row }) => {
      // Only show for Level 0, and make it bold
      if (row.getCanExpand() && row.depth === 0) {
        return <span className="font-bold text-md">{row.original.party_name}</span>;
      }
      // If it's a top-level row but can't be expanded (a single PO party), show it normally.
      if (row.depth === 0) {
        return row.original.party_name;
      }
      // Otherwise, it's a child row, so it's empty.
      return "";
    },
  },
  {
    accessorKey: "order_number",
    header: sortHeader("Order Number"),
    cell: ({ row }) => {
      const parentRow = row.getParentRow();

      if (
        parentRow &&
        row.original.order_number === parentRow.original.order_number
      ) {
        return "";
      }

      const displayOrderNumber =
        row.depth === 1 ? (
          <span className="font-semibold">{row.original.order_number}</span>
        ) : (
          row.original.order_number
        );

      const orderNumber = row.original.order_number.replace(/,/g, "/");

      // Make it a Link that goes to the detail page
      return (
        <Button
          variant="link"
          onClick={() => {
            window.open(`/procurement/po-processing/${orderNumber}`, "_blank");
          }}
          className="text-primary hover:underline"
        >
          {displayOrderNumber}
        </Button>
      );
    },
  },

  { accessorKey: "item_name", header: sortHeader("Item Name") },

  {
    accessorKey: "poCount",
    header: "Count",
    cell: ({ row }) => {
      if (row.depth < 2 && row.original.poCount && row.original.poCount > 1) {
        return `(${row.original.poCount})`;
      }
      return "";
    },
  },

  { accessorKey: "ordered_quantity", header: "Order Quantity" },
  { accessorKey: "balance_quantity", header: sortHeader("Balance Quantity") },
  {
    id: "details",
    header: "Details",
    cell: ({ row }) => {
      const po = row.original;
      if (po.isGroupHeader || !po.order_number) {
        return null;
      }

      const details = detailsCache?.[po.order_number];
      const isLoading = loadingPo === po.order_number;
      const [isPopoverOpen, setIsPopoverOpen] = useState(false);

      useEffect(() => {
        if (details) {
          setIsPopoverOpen(true);
        }
      }, [details]);

      return (
        <Popover
          open={isPopoverOpen}
          onOpenChange={(isOpen: boolean) => {
            if (isOpen) {
              if (details) {
                setIsPopoverOpen(true);
              } else if (!isLoading) {
                onFetchDetails?.(po.order_number);
              }
            } else {
              setIsPopoverOpen(false);
            }
          }}
        >
          <PopoverTrigger asChild>
            <Button variant="ghost" className="h-8 w-8 p-0" disabled={isLoading}>
              <span className="sr-only">Open details</span>
              {/* Show loader on the button itself if it's loading */}
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MoreHorizontal className="h-4 w-4" />
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80" align="end">
            <div className="grid gap-4">
              <div className="space-y-2">
                <h4 className="font-medium leading-none">Vendor & PO Details</h4>
                <p className="text-sm text-muted-foreground">
                  For PO: {po.order_number}
                </p>
              </div>
              {/* The loader is no longer needed here, we show details once they exist */}
              {details ? (
                <div className="grid gap-2">
                  <div className="grid grid-cols-3 items-center gap-4">
                    <span className="font-semibold text-sm">Vendor</span>
                    <span className="col-span-2 text-sm">
                      {details.vendor_name || "N/A"}{" "}
                      {details.vendor_name === row.original.party_name
                        ? "✅"
                        : "❌"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 items-center gap-4">
                    <span className="font-semibold text-sm">Contact</span>
                    <span className="col-span-2 text-sm">
                      {details.vendor_number || "N/A"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 items-center gap-4">
                    <span className="font-semibold text-sm">PO Owner</span>
                    <span className="col-span-2 text-sm">
                      {details.owner_name || "N/A"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 items-center gap-4">
                    <span className="font-semibold text-sm">PO Link</span>
                    <Link
                      href={`/procurement/mrs/${details.mr_id}`}
                      className="col-span-2 text-sm text-primary hover:underline"
                      target="_blank"
                    >
                      View PO #{details.mr_id}
                    </Link>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Click to load details.
                </p>
              )}
            </div>
          </PopoverContent>
        </Popover>
      );
    },
  },
  {
    accessorKey: "due_on",
    header: sortHeader("Due On"),
    cell: ({ row }) => {
      const po = row.original;
      const [open, setOpen] = React.useState(false);
      const [date, setDate] = React.useState<Date | undefined>(undefined);
      const [confirmed, setConfirmed] = React.useState(false);
      const [loading, setLoading] = React.useState(false);
      const [revisedDate, setRevisedDate] = React.useState<string | undefined>(
        po.revised_due_on
      );
      const [showHistory, setShowHistory] = React.useState(false);
      const [historyList, setHistoryList] = React.useState<any[]>([]);
      const [loadingHistory, setLoadingHistory] = React.useState(false);

      const effectiveDueOn = revisedDate || po.revised_due_on || po.due_on;

      const fetchHistory = async () => {
        if (showHistory) {
          setShowHistory(false);
          return;
        }
        setShowHistory(true);
        setLoadingHistory(true);
        try {
          const history = await OpenPurchaseOrderService.getDueDateHistory(
            po.order_number
          );
          setHistoryList(history || []);
        } catch (e) {
          console.error(e);
          toast.error("Failed to load revision history");
        } finally {
          setLoadingHistory(false);
        }
      };

      const handleRevise = async () => {
        if (!date) {
          toast.error("Please select a revised due date");
          return;
        }
        if (!confirmed) {
          toast.error("Please confirm that you will update this in Tally also");
          return;
        }
        setLoading(true);
        try {
          const dateStr = format(date, "yyyy-MM-dd");
          await OpenPurchaseOrderService.reviseDueDate({
            order_number: po.order_number,
            revised_due_date: dateStr,
            tally_confirmation: true,
          });
          toast.success(
            `Due date for PO ${po.order_number} revised to ${dateStr}`
          );
          setRevisedDate(dateStr);
          setOpen(false);
          setConfirmed(false);
          setShowHistory(false);
        } catch (err: any) {
          console.error(err);
          toast.error(
            err?.body?.data?.message ||
              err?.body?.message ||
              "Failed to revise due date"
          );
        } finally {
          setLoading(false);
        }
      };

      return (
        <div className="flex items-center gap-1.5 group">
          <div className="flex flex-col">
            <span className="text-xs whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
              {effectiveDueOn || "—"}
            </span>
            {(revisedDate || po.revised_due_on) && (
              <span
                className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold"
                title={`Original: ${po.due_on || "—"}`}
              >
                (Rev: Orig {po.due_on || "—"})
              </span>
            )}
          </div>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 w-6 p-0 opacity-70 group-hover:opacity-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                title="Revise Due Date"
              >
                <Pencil className="h-3 w-3" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-88 p-4 space-y-3" align="start">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-sm">Revise PO Due Date</h4>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[11px] px-2 text-primary hover:underline flex items-center gap-1"
                    onClick={fetchHistory}
                  >
                    <History className="h-3 w-3" />
                    {showHistory ? "Hide History" : "History"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  PO:{" "}
                  <span className="font-mono font-semibold text-primary">
                    {po.order_number}
                  </span>
                </p>
                <div className="text-[11px] bg-slate-50 dark:bg-slate-800/60 p-2 rounded border border-slate-100 dark:border-slate-800 space-y-0.5">
                  <div>
                    <span className="text-muted-foreground">Original Due:</span>{" "}
                    <span className="font-medium">{po.due_on || "—"}</span>
                  </div>
                  {(revisedDate || po.revised_due_on) && (
                    <div>
                      <span className="text-amber-600 font-medium">
                        Current Revised:
                      </span>{" "}
                      <span className="font-bold text-amber-600">
                        {revisedDate || po.revised_due_on}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {showHistory && (
                <div className="max-h-40 overflow-y-auto border rounded p-2 text-xs space-y-2 bg-slate-50 dark:bg-slate-900 dark:border-slate-800">
                  <div className="font-semibold text-[11px] text-muted-foreground uppercase">
                    Revision History
                  </div>
                  {loadingHistory ? (
                    <div className="flex items-center justify-center py-2 text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />{" "}
                      Loading...
                    </div>
                  ) : historyList.length === 0 ? (
                    <div className="text-muted-foreground text-center py-1">
                      No prior revisions found.
                    </div>
                  ) : (
                    historyList.map((h: any) => (
                      <div
                        key={h.id}
                        className="border-b last:border-b-0 pb-1.5 space-y-0.5"
                      >
                        <div className="flex justify-between font-medium">
                          <span>
                            {h.previous_due_date || "—"} →{" "}
                            <span className="text-primary font-semibold">
                              {h.revised_due_date}
                            </span>
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {h.created_at ? h.created_at.slice(0, 10) : ""}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          By:{" "}
                          {h.changed_by_name ||
                            h.changed_by_email ||
                            `User #${h.changed_by}`}
                        </div>
                        {h.remarks && (
                          <div className="text-[11px] italic text-slate-600 dark:text-slate-400">
                            "{h.remarks}"
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  New Revised Due Date
                </label>
                <DatePicker
                  value={date}
                  onChange={setDate}
                  placeholder="Select new due date"
                  className="w-full"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-primary focus:ring-primary h-3.5 w-3.5"
                />
                <span>I confirm that I will change this in Tally also</span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOpen(false)}
                  disabled={loading}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleRevise}
                  disabled={loading || !date || !confirmed}
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                  ) : null}
                  Update
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
      );
    },
  },

  { accessorKey: "overdue", header: "Overdue" },

  {
    id: "delivery_timeline",
    header: "Delivery Timeline",
    cell: ({ row }) => {
      const po = row.original;
      if (po.isGroupHeader) return null;

      const tInfo = po.delivery_timeline_status;
      const orderNumber = po.order_number ? encodeURIComponent(po.order_number) : "";

      if (tInfo?.has_timeline) {
        return (
          <Link
            href={`/procurement/po-timeline-monitor?search=${orderNumber}`}
            target="_blank"
            className="inline-block"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300">
              <Check className="w-3 h-3 text-emerald-600" />
              {tInfo.is_dispatched ? "Dispatched" : `${tInfo.milestones_count} Deliveries Set`}
            </span>
          </Link>
        );
      }

      if (po.is_open === false) {
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-100 text-zinc-500 border border-zinc-200">
            Tally Short-Closed
          </span>
        );
      }

      return (
        <Link
          href={`/procurement/po-timeline-monitor?tab=unscheduled-pos&search=${orderNumber}`}
          target="_blank"
          className="inline-block"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-[10px] px-2 border-pink-300 text-pink-700 hover:bg-pink-50 font-bold gap-1"
          >
            + Set Timeline
          </Button>
        </Link>
      );
    },
  },

  {
    accessorKey: "actionable_date",

    header: "Next Follow Up Date",

    cell: ({ row }) => {
      const po = row.original;

      // Use actionable_date if exists, otherwise fallback to due_on
      const initialDate = po.actionable_date
        ? new Date(po.actionable_date)
        : po.due_on
          ? new Date(po.due_on)
          : undefined;

      const [date, setDate] = React.useState<Date | undefined>(initialDate);
      const [loading, setLoading] = React.useState(false);

      const handleDateChange = async (selectedDate: Date | undefined) => {
        setDate(selectedDate);
        if (!selectedDate) return;

        setLoading(true);

        try {
          const payload = {
            actionable_date: selectedDate.toLocaleDateString("en-CA"), // "YYYY-MM-DD"

            item_name: po.item_name, // required for composite PK
          };

          if (po.actionable_date) {
            // Already has actionable_date → update
            await OpenPurchaseOrderService.update_actionable_date(
              po.order_number,
              payload,
            );
            toast.success("Actionable Date updated successfully!");
          } else {
            // No actionable_date yet → create
            await OpenPurchaseOrderService.post_actionable_date(
              po.order_number,
              payload,
            );
            toast.success("Actionable Date created successfully!");
          }
        } catch (err) {
          console.error(err);
          toast.error("Error saving actionable date");
        } finally {
          setLoading(false);
        }
      };

      return (
        <div className="w-40">
          <DatePicker
            value={date}
            onChange={handleDateChange}
            placeholder="Select date"
            disabled={loading}
          />
        </div>
      );
    },
  },

  {
    accessorKey: "Invoice_status",
    header: () => {
      const isActive = statusFilter?.column === "Invoice_status";

      return (
        <div className="flex items-center justify-center gap-2">
          <span>Invoice</span>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn("h-7 w-7", isActive && "text-primary bg-primary/10")}
              >
                <Filter className="h-3.5 w-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-40 p-1" align="start">
              <div className="flex flex-col gap-1">
                <p className="text-[10px] uppercase font-bold text-muted-foreground px-2 py-1">
                  Filter By
                </p>

                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2 h-8 text-xs"
                  onClick={() => onToggleStatusFilter("Invoice_status", "✅")}
                >
                  <Check className="h-3 w-3 text-green-600" /> Received (✅)
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2 h-8 text-xs"
                  onClick={() => onToggleStatusFilter("Invoice_status", "❌")}
                >
                  <XCircle className="h-3 w-3 text-red-600" /> Pending (❌)
                </Button>

                {isActive && (
                  <>
                    <div className="h-px bg-border my-1" />
                    <Button
                      variant="ghost"
                      size="sm"
                      className="justify-start gap-2 h-8 text-xs text-muted-foreground"
                      onClick={() =>
                        onToggleStatusFilter("Invoice_status", "reset")
                      }
                    >
                      <RotateCcw className="h-3 w-3" /> Reset Filter
                    </Button>
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      );
    },
    cell: ({ row }) => row.original.Invoice_status,
  },
  {
    accessorKey: "Grn_status",
    header: () => {
      const isActive = statusFilter?.column === "Grn_status";
      return (
        <div className="flex items-center justify-center gap-2">
          <span>GRN</span>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn("h-7 w-7", isActive && "text-primary bg-primary/10")}
              >
                <Filter className="h-3.5 w-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-40 p-1" align="start">
              <div className="flex flex-col gap-1">
                <p className="text-[10px] uppercase font-bold text-muted-foreground px-2 py-1">
                  Filter GRN
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2 h-8 text-xs"
                  onClick={() => onToggleStatusFilter("Grn_status", "✅")}
                >
                  <Check className="h-3 w-3 text-green-600" /> Approved (✅)
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2 h-8 text-xs"
                  onClick={() => onToggleStatusFilter("Grn_status", "❌")}
                >
                  <XCircle className="h-3 w-3 text-red-600" /> Pending (❌)
                </Button>
                {isActive && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-start gap-2 h-8 text-xs text-muted-foreground mt-1 border-t rounded-none"
                    onClick={() => onToggleStatusFilter("Grn_status", "reset")}
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </Button>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      );
    },
    cell: ({ row }) => row.original.Grn_status,
  },
  {
    accessorKey: "Purchase_booking_status",
    header: () => {
      const isActive = statusFilter?.column === "Purchase_booking_status";
      return (
        <div className="flex items-center justify-center gap-2">
          <span>PB Status</span>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn("h-7 w-7", isActive && "text-primary bg-primary/10")}
              >
                <Filter className="h-3.5 w-3.5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-40 p-1" align="start">
              <div className="flex flex-col gap-1">
                <p className="text-[10px] uppercase font-bold text-muted-foreground px-2 py-1">
                  Filter Booking
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2 h-8 text-xs"
                  onClick={() =>
                    onToggleStatusFilter("Purchase_booking_status", "✅")
                  }
                >
                  <Check className="h-3 w-3 text-green-600" /> Booked (✅)
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="justify-start gap-2 h-8 text-xs"
                  onClick={() =>
                    onToggleStatusFilter("Purchase_booking_status", "❌")
                  }
                >
                  <XCircle className="h-3 w-3 text-red-600" /> Pending (❌)
                </Button>
                {isActive && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-start gap-2 h-8 text-xs text-muted-foreground mt-1 border-t rounded-none"
                    onClick={() =>
                      onToggleStatusFilter("Purchase_booking_status", "reset")
                    }
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </Button>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      );
    },
    cell: ({ row }) => row.original.Purchase_booking_status,
  },

  {
    accessorKey: "remarks",
    header: "Remarks",
    cell: ({ row }) => (
      <RemarksCell
        order_number={row.original.order_number}
        item_name={row.original.item_name}
      />
    ),
  },
];

export function OprTable({
  data,
  onSelect,
  detailsCache,
  loadingPo,
  onFetchDetails,
  statusFilter,
  onToggleStatusFilter,
}: OprTableProps) {
  const columns = getColumns(
    onSelect,
    detailsCache,
    loadingPo,
    onFetchDetails,
    statusFilter,
    onToggleStatusFilter,
  );
  return (
    <div className="w-full pb-6">
      <DataTable columns={columns} data={data} />
    </div>
  );
}
