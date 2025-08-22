// components/Npo-table.tsx
import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { ArrowUpDown, Eye } from "lucide-react";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useEffect, useState } from "react";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { RemarksCell } from "./RemarksCell";

type OprTableProps = {
  data: Opr[];
  onSelect?: (po: Opr) => void;   // 👈 new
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

const getColumns = (onSelect?: (po: Opr) => void): ColumnDef<Opr>[] => [
  {
    id: "view",
    header: "View",
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onSelect?.(row.original)}   // 👈 use callback instead
      >
        <Eye className="w-4 h-4" />
      </Button>
    ),
  },
  { accessorKey: "date", header: sortHeader("Date") },
  { accessorKey: "order_number", header: sortHeader("Order Number") },
  { accessorKey: "item_name", header: sortHeader("Item Name") },
  { accessorKey: "party_name", header: sortHeader("Party Name") },
  { accessorKey: "ordered_quantity", header: "Order Quantity" },
  { accessorKey: "balance_quantity", header: sortHeader("Balance Quantity") },
  {
    accessorKey: "rate",
    header: "Rate",
    cell: ({ getValue }) => Number(getValue() ?? 0).toLocaleString("en-IN"),
  },
  {
    accessorKey: "value",
    header: "Value",
    cell: ({ getValue }) => Number(getValue() ?? 0).toLocaleString("en-IN"),
  },
  { accessorKey: "due_on", header: "Due On" },
  { accessorKey: "overdue", header: "Overdue" },
  {
    accessorKey: "is_open",
    header: "Is Open",
    cell: ({ getValue }) => (getValue() ? "✅" : "❌"),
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
