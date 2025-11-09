import * as React from "react";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  getExpandedRowModel,
  SortingState,
  ExpandedState,
  useReactTable,
} from "@tanstack/react-table";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { OrderSku } from "@/middleware/services/project-house/pendencyServices";
import { format } from "date-fns";
import { ArrowUpDown, ChevronRight } from "lucide-react"; // We don't need ChevronDown

// Props for our new table
interface PendencyTableProps {
  data: OrderSku[];
  rowSelection: Record<string, boolean>;
  setRowSelection: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}

const customSortingFns = {
  priorityFirst: (rowA: any, rowB: any, columnId: string) => {
    const a = rowA.original.priority_flag ? 1 : 0;
    const b = rowB.original.priority_flag ? 1 : 0;
    if (a === b) return 0;
    return b - a; // 1 means priority comes first
  },
};

// 🔹 Define the columns for the table (MODIFIED)
export const columns: ColumnDef<OrderSku>[] = [
  // 1. --- SELECT/EXPANDER COLUMN ---
  // This is the ONLY column that handles indentation. It is correct.
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected()
            ? true
            : table.getIsSomePageRowsSelected()
              ? "indeterminate"
              : false
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => {
      return (
        <div
          style={{ paddingLeft: `${row.depth * 1.5}rem` }}
          className="flex items-center"
        >
          {row.getCanExpand() ? (
            row.getIsExpanded() ? (
              <div
                className="flex items-center justify-center h-6 w-6"
                onClick={(e) => e.stopPropagation()}
              >
                <Checkbox
                  checked={
                    row.getIsSelected()
                      ? true
                      : row.getIsSomeSelected()
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={(value) => row.toggleSelected(!!value)}
                  aria-label="Select group"
                />
              </div>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={(e) => {
                  e.stopPropagation();
                  row.getToggleExpandedHandler()();
                }}
                title="Expand group"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            )
          ) : (
            <div
              className="flex items-center justify-center h-6 w-6"
              onClick={(e) => e.stopPropagation()}
            >
              <Checkbox
                checked={row.getIsSelected()}
                onCheckedChange={(value) => row.toggleSelected(!!value)}
                aria-label="Select row"
              />
            </div>
          )}
        </div>
      );
    },
    enableSorting: false,
    enableHiding: false,
  },

  // 2. --- PARENT-LEVEL COLUMNS ---
  // These columns ONLY show data for the parent row (depth 0).
  {
    accessorKey: "extern_order_no",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      >
        Order No
        <ArrowUpDown className="ml-2 h-4 w-4" />
      </Button>
    ),
    cell: ({ row }) => {
      if (row.depth === 0) {
        const orderNo = row.getValue("extern_order_no") as string;

        // Children under this order
        const children = (row.original as any).subRows ?? [];

        // Parent row might also be a SKU – include its priority in the count
        const parentIsPriority = !!(row.original as any).priority_flag;

        // Total SKUs = parent + children
        const totalSkus = 1 + children.length;

        // Count priorities across parent + children
        const childPriorityCount = children.filter(
          (s: any) => !!s.priority_flag,
        ).length;
        const priorityCount = (parentIsPriority ? 1 : 0) + childPriorityCount;

        let star = "";
        if (priorityCount === 0) {
          star = ""; // none
        } else if (priorityCount === totalSkus) {
          star = "★"; // all SKUs are priority
        } else {
          star = "☆"; // partial priority
        }

        return (
          <div className="font-medium text-center">
            {orderNo}{" "}
            {star && (
              <span
                className={`ml-1 ${
                  star === "★" ? "text-yellow-500" : "text-yellow-400"
                }`}
                title={star === "★" ? "All SKUs priority" : "Some SKUs priority"}
              >
                {star}
              </span>
            )}
          </div>
        );
      }
      return null;
    },
    sortingFn: (rowA: any, rowB: any, columnId: string) => {
      const a = rowA.original.priority_flag ? 1 : 0;
      const b = rowB.original.priority_flag ? 1 : 0;
      if (a !== b) return b - a; // Priority true first

      // Secondary sort: order number
      return rowA.original.extern_order_no.localeCompare(
        rowB.original.extern_order_no,
      );
    },
  },
  {
    accessorKey: "order_date",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      >
        Order Date
        <ArrowUpDown className="ml-2 h-4 w-4" />
      </Button>
    ),
    cell: ({ row }) => {
      // ONLY show for parent rows
      if (row.depth > 0) return null;

      const dateStr = row.getValue("order_date") as string;
      const formattedDate = dateStr
        ? format(new Date(dateStr), "MMM do, yyyy")
        : "N/A";
      return <div className="text-center">{formattedDate}</div>;
    },
    sortingFn: (rowA: any, rowB: any, columnId: string) => {
      const a = rowA.original.priority_flag ? 1 : 0;
      const b = rowB.original.priority_flag ? 1 : 0;
      if (a !== b) return b - a; // Priority true first

      // Secondary sort: date
      const dateA = new Date(rowA.original.order_date).getTime();
      const dateB = new Date(rowB.original.order_date).getTime();
      return dateA - dateB;
    },
  },
  {
    accessorKey: "order_status",
    header: "Order Status",
    cell: ({ row }) => {
      // ONLY show for parent rows
      return row.depth === 0 ? (
        <div className="text-center">{row.getValue("order_status")}</div>
      ) : null;
    },
  },
  {
    accessorKey: "sku",
    header: "SKU",
    cell: ({ row }) => {
      const sku = row.getValue("sku") as string;
      const isPriority = row.original.priority_flag;
      return (
        <div className="text-center">
          {sku}
          {isPriority && <span className="text-yellow-500 ml-1">★</span>}
        </div>
      );
    },
  },

  {
    accessorKey: "line_status",
    header: "Line Status(es)",
    cell: ({ row }) => {
      // ONLY show for child rows
      return <div className="text-center">{row.getValue("line_status")}</div>;
    },
  },
  {
    accessorKey: "total_qty",
    header: "Order Qty",
    cell: ({ row }) => {
      // ONLY show for child rows
      return <div className="text-center">{row.getValue("total_qty")}</div>;
    },
  },
  {
    accessorKey: "open_qty",
    header: "Open Qty",
    cell: ({ row }) => {
      // ONLY show for child rows
      return <div className="text-center">{row.getValue("open_qty")}</div>;
    },
  },
  {
    accessorKey: "customer_name",
    header: "Customer Name",
    cell: ({ row }) => {
      // ONLY show for parent rows
      return row.depth === 0 ? (
        <div className="text-center">{row.getValue("customer_name")}</div>
      ) : null;
    },
  },
  {
    accessorKey: "phone_number",
    header: "Phone Number",
    cell: ({ row }) => {
      // ONLY show for parent rows
      if (row.depth === 0) {
        const fullNumber = row.getValue("phone_number") as string;

        // Check if the number is a string and starts with "91"
        if (typeof fullNumber === "string" && fullNumber.startsWith("91")) {
          // Return the number starting from the 3rd character
          return <div>{fullNumber.slice(2)}</div>;
        }

        // Otherwise, return the original number
        return <div>{fullNumber}</div>;
      }
      return null;
    },
  },

  {
    accessorKey: "ship_by_date",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      >
        Ship By Date
        <ArrowUpDown className="ml-2 h-4 w-4" />
      </Button>
    ),
    cell: ({ row }) => {
      // ONLY show for parent rows
      if (row.depth > 0) return null;

      const dateStr = row.getValue("ship_by_date") as string;
      const formattedDate = dateStr
        ? format(new Date(dateStr), "MMM do, yyyy")
        : "N/A";
      return <div className="text-center">{formattedDate}</div>;
    },
  },
];

// The main table component
// The main table component
export function PendencyTable({
  data,
  rowSelection,
  setRowSelection,
}: PendencyTableProps) {
  const [sorting, setSorting] = React.useState<SortingState>([
    { id: "extern_order_no", desc: false },
  ]);
  const [expanded, setExpanded] = React.useState<ExpandedState>({});

  // ✅ Custom sort function registered correctly
  const sortingFns = {
    priorityFirst: (rowA: any, rowB: any, columnId: string) => {
      const a = rowA.original.priority_flag ? 1 : 0;
      const b = rowB.original.priority_flag ? 1 : 0;
      if (a !== b) return b - a; // Priority true first
      // fallback: order number compare
      return rowA.original.extern_order_no.localeCompare(
        rowB.original.extern_order_no,
      );
    },
  };

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getSubRows: (row) => (row as any).subRows,
    sortingFns, // ✅ properly passed in
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
    getRowId: (row) => `${row.extern_order_no}-${row.sku}`,
    enableSubRowSelection: true,
    autoResetExpanded: false,
    state: {
      sorting,
      rowSelection,
      expanded,
    },
    initialState: {
      sortBy: [{ id: "extern_order_no", desc: false }], // Define initial sort
    },
  });

  //   // ✅ Default sort logic applied manually
  //   const sortedRows = React.useMemo(() => {
  //   // 1️⃣ Group by order number
  //   const groups: Record<string, any[]> = {};
  //   table.getRowModel().rows.forEach((row) => {
  //     const orderNo = row.original.extern_order_no;
  //     if (!groups[orderNo]) groups[orderNo] = [];
  //     groups[orderNo].push(row);
  //   });

  //   // 2️⃣ Detect whether the order has any priority SKU
  //   const groupedEntries = Object.entries(groups).map(([orderNo, rows]) => {
  //     const hasPriority = rows.some((r) => !!r.original.priority_flag);
  //     return { orderNo, rows, hasPriority };
  //   });

  //   // 3️⃣ Check sort direction (default asc)
  //   const orderCol = sorting.find((s) => s.id === "extern_order_no");
  //   const desc = orderCol ? orderCol.desc : false;

  //   // 4️⃣ Sort:
  //   //   - Priority groups always come first.
  //   //   - Within each priority level, order numbers ascend/descend.
  //   groupedEntries.sort((a, b) => {
  //     if (a.hasPriority !== b.hasPriority) return a.hasPriority ? -1 : 1;
  //     return desc
  //       ? b.orderNo.localeCompare(a.orderNo)
  //       : a.orderNo.localeCompare(b.orderNo);
  //   });

  //   // 5️⃣ Flatten back
  //   return groupedEntries.flatMap((g) => g.rows);
  // }, [table.getRowModel().rows, sorting]);

  return (
    <div className="w-full">
      <div className="rounded-md border max-h-[70vh] overflow-y-auto">
        <Table className="min-w-full">
          <TableHeader className="sticky top-0 bg-background z-10 shadow-sm">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="text-center">
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {table.getRowModel().rows.length ? ( // ✅ Use table.getRowModel().rows directly
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  onClick={() => {
                    if (row.getCanExpand()) {
                      row.getToggleExpandedHandler()();
                    }
                  }}
                  className={row.getCanExpand() ? "cursor-pointer" : ""}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="text-center">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
