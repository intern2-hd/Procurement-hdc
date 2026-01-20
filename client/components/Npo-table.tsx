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
  statusFilter,
  onToggleStatusFilter,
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
  { accessorKey: "due_on", header: sortHeader("Due On") },

  { accessorKey: "overdue", header: "Overdue" },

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
