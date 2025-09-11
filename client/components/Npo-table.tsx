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
      // This is a group header row
      if (row.getCanExpand()) {
        return (
          <div
            onClick={row.getToggleExpandedHandler()}
            className="flex items-center justify-center h-full"
            title="Click to expand/collapse"
          >
            {row.getIsExpanded() ? (
              <Button
                variant="ghost"
                size="icon"
                className="ml-2 h-6 w-6"
                title="View Parent PO Details"
                onClick={(e) => {
                  e.stopPropagation(); // Prevent row from collapsing when clicking the eye
                  onSelect?.(row.original);
                }}
              >
                <Eye className="w-4 h-4" />
              </Button>
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </div>
        );
      }
      return (
        <div className="flex items-center justify-center">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => onSelect?.(row.original)}
            title="View Details"
          >
            <Eye className="w-4 w-4" />
          </Button>
        </div>
      );
    },
  },
  { accessorKey: "date", header: sortHeader("Date") },
  { accessorKey: "order_number", header: sortHeader("Order Number") },
  { accessorKey: "item_name", header: sortHeader("Item Name") },
  {
    accessorKey: "party_name",
    header: sortHeader("Party Name"),
    cell: ({ row }) => {
      // Only make the party name bold and clickable if it's an expandable group
      if (row.depth > 0) {
        return "";
      }
      if (row.getCanExpand()) {
        return (
          <span
            onClick={row.getToggleExpandedHandler()}
            className="font-bold text-md cursor-pointer"
          >
            {row.original.party_name}
          </span>
        );
      }
      // For child rows or single-item rows, just display the name normally
      return row.original.party_name;
    },
  },
  {
    accessorKey: "poCount",
    header: "PO Count",
    cell: ({ row }) =>
      row.original.isGroupHeader ? `(${row.original.poCount} POs)` : "",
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
  { accessorKey: "overdue", header: sortHeader("Overdue") },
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
