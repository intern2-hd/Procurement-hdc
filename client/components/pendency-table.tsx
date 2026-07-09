import * as React from "react";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getExpandedRowModel,
  SortingState,
  ExpandedState,
  useReactTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { OrderSku } from "@/middleware/services/project-house/pendencyServices";
import { format } from "date-fns";
import { ArrowUpDown, ChevronRight, Edit3 } from "lucide-react"; // We don't need ChevronDown
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";

// Props for our new table
interface PendencyTableProps {
  data: OrderSku[];
  rowSelection: Record<string, boolean>;
  setRowSelection: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onEditRemark: (row: OrderSku) => void;
  onViewRemark: (remark: string) => void;
  userRole?: number;
}

const getGroupPriority = (row: any): number => {
  // 1. Check the master row
  const parentIsPriority = !!row.original.priority_flag;

  // 2. Check all subRows
  const subRows = (row.original as any).subRows ?? [];
  const hasPrioritySubRow = subRows.some((sku: any) => !!sku.priority_flag);

  // If parent OR any child is priority, return 1 (true)
  return parentIsPriority || hasPrioritySubRow ? 1 : 0;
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
      // 👇 USE THE HELPER
      const priorityA = getGroupPriority(rowA);
      const priorityB = getGroupPriority(rowB);

      // If priority is different, sort by it
      if (priorityA !== priorityB) {
        return priorityB - priorityA;
      }

      // Otherwise, secondary sort by date
      const dateA = rowA.original.order_date
        ? new Date(rowA.original.order_date).getTime()
        : 0;
      const dateB = rowB.original.order_date
        ? new Date(rowB.original.order_date).getTime()
        : 0;

      if (dateA === 0 && dateB !== 0) return 1;
      if (dateA !== 0 && dateB === 0) return -1;
      return dateA - dateB;
    },
  },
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
      // 👇 USE THE NEW HELPER
      const priorityA = getGroupPriority(rowA);
      const priorityB = getGroupPriority(rowB);

      // If priority is different, sort by it
      if (priorityA !== priorityB) {
        return priorityB - priorityA; // 1 (priority) comes before 0
      }

      // If priority is the same, sort by order number
      const orderNoA = rowA.original.extern_order_no ?? "";
      const orderNoB = rowB.original.extern_order_no ?? "";
      return orderNoA.localeCompare(orderNoB);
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
      const imageUrl = row.original.image_url;
      const productName = row.original.product_name;

      return (
        <div className="text-center">
          <HoverCard>
            <HoverCardTrigger asChild>
              <span className="cursor-pointer font-medium inline-flex items-center">
                {sku}
                {isPriority && <span className="text-yellow-500 ml-1">★</span>}
              </span>
            </HoverCardTrigger>
            <HoverCardContent className="w-68 text-center">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={sku}
                  className="h-60 w-60 object-cover rounded-md mx-auto"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src =
                      "https://placehold.co/160x160/27272a/71717a?text=No+Image";
                  }}
                />
              ) : (
                <div className="flex items-center justify-center h-40 w-40 bg-muted rounded-md mx-auto">
                  <p className="text-sm text-muted-foreground">No Image</p>
                </div>
              )}
              <p className="mt-2 text-sm text-foreground">{productName || "—"}</p>
            </HoverCardContent>
          </HoverCard>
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
    accessorKey: "remarks",
    header: "Remarks",
    cell: ({ row, table }) => {
      // 1. Get everything from meta, including the userRole
      const { onEditRemark, onViewRemark, userRole } =
        (table.options.meta as PendencyTableProps & { userRole?: number }) || {};

      const remarkText = row.original.remarks || null;

      // 2. Define who can edit (Your roles: 3 and 7)
      const canEditRoles = [5, 7, 1];
      const canEdit = userRole && canEditRoles.includes(userRole);

      // 3. Create ONE click handler
      const handleCellClick = (e: React.MouseEvent) => {
        e.stopPropagation(); // Don't un/select row

        if (canEdit) {
          // Roles 3 or 7: Open the EDIT dialog
          if (onEditRemark) {
            onEditRemark(row.original);
          }
        } else {
          // All other roles: Open the VIEW dialog
          if (onViewRemark && remarkText) {
            onViewRemark(remarkText);
          } else if (remarkText) {
            // No handler available — skip
          }
        }
      };

      // 4. Display logic for "....."
      let displayText: React.ReactNode = (
        <span className="text-muted-foreground italic">No remark</span>
      );
      if (remarkText) {
        displayText =
          remarkText.length > 4 ? remarkText.slice(0, 4) + "....." : remarkText;
      }

      // 5. Simplified JSX. The whole cell is one button.
      return (
        <div
          className="flex items-center justify-center text-center min-w-[150px] cursor-pointer"
          onClick={handleCellClick} // 👈 Apply the single click handler
          title={
            canEdit
              ? "Click to edit remark"
              : remarkText
                ? "Click to view remark"
                : "No remark"
          }
        >
          <span>{displayText}</span>

          {/* Only show the Edit icon for roles that can edit */}
          {canEdit && (
            <Edit3 className="h-4 w-4 text-muted-foreground ml-2 shrink-0" />
          )}
        </div>
      );
    },
  },
  {
    accessorKey: "remarks_updated_at",
    header: "Remark Date",
    cell: ({ row }) => {
      // Show for ALL rows
      const dateStr = row.getValue("remarks_updated_at") as string;
      const formattedDate = dateStr
        ? format(new Date(dateStr), "MMM d, h:mm a")
        : ""; // Empty if no remark
      return <div className="text-center min-w-[140px]">{formattedDate}</div>;
    },
  },
  {
    accessorKey: "actionable_date",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
      >
        Action Date
        <ArrowUpDown className="ml-2 h-4 w-4" />
      </Button>
    ),
    cell: ({ row }) => {
      const dateStr = row.getValue("actionable_date") as string;
      // API sends 'YYYY-MM-DD'
      const formattedDate = dateStr
        ? format(new Date(dateStr), "dd MMM, yyyy") // Format: 25 Oct, 2025
        : "";
      return <div className="text-center min-w-[120px]">{formattedDate}</div>;
    },
  },
  {
    accessorKey: "actionable_date_updated_at",
    header: "Action Updated At",
    cell: ({ row }) => {
      const dateStr = row.getValue("actionable_date_updated_at") as string;
      // Format: Jan 21, 10:45 AM
      const formattedDate = dateStr
        ? format(new Date(dateStr), "MMM d, h:mm a")
        : "";
      return (
        <div className="text-center text-xs text-muted-foreground min-w-[120px]">
          {formattedDate}
        </div>
      );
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
  {
    accessorKey: "order_type",
    header: "Order Type",
    cell: ({ row }) => {
      // ONLY show for parent rows
      return row.depth === 0 ? (
        <div className="text-center">{row.getValue("order_type")}</div>
      ) : null;
    },
  },
  {
    accessorKey: "order_amount",
    header: "Order Amount",
    cell: ({ row }) => {
      // ONLY show for parent rows
      if (row.depth > 0) return null;

      const amount = parseFloat(row.getValue("order_amount") || "0");
      // Format to 2 decimal places
      const formatted = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR", // Or your local currency
        minimumFractionDigits: 2,
      }).format(amount);

      return <div className="text-center">{formatted}</div>;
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
    accessorKey: "ship_city",
    header: "Ship City",
    cell: ({ row }) => {
      // ONLY show for parent rows
      return row.depth === 0 ? (
        <div className="text-center">{row.getValue("ship_city")}</div>
      ) : null;
    },
  },
];

// The main table component
export function PendencyTable({
  data,
  rowSelection,
  setRowSelection,
  onEditRemark,
  onViewRemark,
  userRole,
}: PendencyTableProps) {
  const [sorting, setSorting] = React.useState<SortingState>([
    { id: "extern_order_no", desc: false },
  ]);
  const [expanded, setExpanded] = React.useState<ExpandedState>({});

  const canSeeSensitive = userRole && [5, 4, 7, 1].includes(userRole);

  // Hide sensitive columns for others — use the boolean, not the number
  const filteredColumns = React.useMemo(() => {
    if (canSeeSensitive) return columns;
    return columns.filter(
      (col) =>
        ![
          "customer_name",
          "phone_number",
          "order_type",
          "order_amount",
          "ship_city",
        ].includes((col as any).accessorKey as string),
    );
  }, [canSeeSensitive]);

  const table = useReactTable({
    data,
    columns: filteredColumns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getSubRows: (row) => (row as any).subRows,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
    getRowId: (row) => `${row.extern_order_no}-${row.sku}`,
    enableSubRowSelection: true,
    autoResetExpanded: false,
    meta: {
      onEditRemark,
      onViewRemark,
      userRole,
    },
    state: {
      sorting,
      rowSelection,
      expanded,
    },
    initialState: {
      sorting: [{ id: "extern_order_no", desc: false }],
    },
  });

  // --- Virtualization ---
  const { rows } = table.getRowModel();
  const parentRef = React.useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44, // Estimated row height in px
    overscan: 15, // Render extra rows above/below viewport for smooth scrolling
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalSize = rowVirtualizer.getTotalSize();

  return (
    <div className="w-full">
      <div
        ref={parentRef}
        className="rounded-md border relative max-h-[70vh] overflow-auto"
      >
        <Table className="min-w-full">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="shadow-sm">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className="text-center sticky top-0 bg-background z-10"
                  >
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
            {rows.length ? (
              <>
                {/* Top spacer for virtualization */}
                {virtualRows.length > 0 && virtualRows[0].start > 0 && (
                  <tr>
                    <td
                      colSpan={filteredColumns.length}
                      style={{ height: `${virtualRows[0].start}px` }}
                    />
                  </tr>
                )}
                {virtualRows.map((virtualRow) => {
                  const row = rows[virtualRow.index];
                  return (
                    <TableRow
                      key={row.id}
                      ref={rowVirtualizer.measureElement}
                      data-index={virtualRow.index}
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
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
                {/* Bottom spacer for virtualization */}
                {virtualRows.length > 0 &&
                  virtualRows[virtualRows.length - 1].end < totalSize && (
                    <tr>
                      <td
                        colSpan={filteredColumns.length}
                        style={{
                          height: `${
                            totalSize - virtualRows[virtualRows.length - 1].end
                          }px`,
                        }}
                      />
                    </tr>
                  )}
              </>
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
