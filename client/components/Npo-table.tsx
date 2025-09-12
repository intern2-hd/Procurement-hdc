// components/Npo-table.tsx
import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { ArrowUpDown, ChevronDown, ChevronRight, Eye } from "lucide-react";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useEffect, useState } from "react";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { RemarksCell } from "./RemarksCell";
import { GroupedOpr } from "../app/procurement/add-new-purchse-order/page";
import { number } from "zod";

type OprTableProps = {
  data: GroupedOpr[];
  onSelect?: (po: Opr) => void;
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

const getColumns = (onSelect?: (po: Opr) => void): ColumnDef<GroupedOpr>[] => [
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
      // Get the parent row using the correct function
      const parentRow = row.getParentRow();

      // If the parent row exists and its order number is the same, show nothing.
      if (
        parentRow &&
        row.original.order_number === parentRow.original.order_number
      ) {
        return "";
      }

      // For the order numbers that ARE displayed:
      // If it's a sub-group (like an order under a party), make it bold.
      if (row.depth === 1) {
        return <span className="font-semibold">{row.original.order_number}</span>;
      }

      // Otherwise (for top-level rows at depth 0), just display it normally.
      return row.original.order_number;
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
    accessorKey: "rate",
    header: "Rate",
    cell: ({ row }) => Number(row.original.rate ?? 0).toLocaleString("en-IN"),
  },
  {
    accessorKey: "value",
    header: "Value",
    cell: ({ row }) => Number(row.original.value ?? 0).toLocaleString("en-IN"),
  },
  { accessorKey: "due_on", header: sortHeader("Due On") },

  { accessorKey: "overdue", header: "Overdue" },

  {
    accessorKey: "is_open",
    header: "Is Open",
    cell: ({ row }) => (row.original.is_open ? "✅" : "❌"),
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

export function OprTable({ data, onSelect }: OprTableProps) {
  const columns = getColumns(onSelect);
  return (
    <div className="w-full pb-6">
      <DataTable columns={columns} data={data} />
    </div>
  );
}
