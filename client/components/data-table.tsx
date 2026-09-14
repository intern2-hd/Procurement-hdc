"use client";

import { useState, Fragment } from "react";
import {
  ColumnDef,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  getExpandedRowModel,
  getPaginationRowModel,
} from "@tanstack/react-table";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "./ui/button";

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

function generatePagination(currentPage: number, totalPages: number) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  
  if (currentPage <= 3) {
    return [1, 2, 3, 4, '...', totalPages];
  }
  
  if (currentPage >= totalPages - 2) {
    return [1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  
  return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
}

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  initialState?: {
    sorting?: SortingState;
  };
  showPagination?: boolean;
  serverPagination?: {
    page: number;
    limit: number;
    total: number;
    onPageChange: (page: number) => void;
    onLimitChange: (limit: number) => void;
  };
}

export function DataTable<TData, TValue>({
  columns,
  data,
  initialState,
  showPagination,
  serverPagination,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>(
    initialState?.sorting || []
  );

  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({
    purchase_booking_ref_number: false,
    purchase_booking_ref: false,
    remarks: false,
    snooze_date: false,
    po_number: false,
  });
  const [expanded, setExpanded] = useState({});

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    ...(!serverPagination && showPagination && { getPaginationRowModel: getPaginationRowModel() }),
    state: {
      sorting,
      columnVisibility,
      expanded,
    },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onExpandedChange: setExpanded,
    getSubRows: (row: any) => row.subRows,
  });

  const currentPage = serverPagination ? serverPagination.page : table.getState().pagination.pageIndex + 1;
  const totalPages = serverPagination ? Math.max(1, Math.ceil(serverPagination.total / serverPagination.limit)) : table.getPageCount();
  const paginationItems = generatePagination(currentPage, totalPages);

  return (
    <div>
      <div className="flex items-center justify-end pb-4 space-x-4">
        {showPagination && (
          <div className="flex items-center space-x-2 border rounded-md px-2 py-1 bg-background">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
              Per Page:
            </span>
            <select
              className="h-7 w-auto bg-transparent text-sm focus:outline-none cursor-pointer"
              value={serverPagination ? serverPagination.limit : table.getState().pagination.pageSize}
              onChange={(e) => {
                const newSize = Number(e.target.value);
                if (serverPagination) {
                  serverPagination.onLimitChange(newSize);
                  serverPagination.onPageChange(1); // Reset to page 1
                } else {
                  table.setPageSize(newSize);
                }
              }}
            >
              {[25, 50, 100, 10000].map((pageSize) => (
                <option key={pageSize} value={pageSize}>
                  {pageSize === 10000 ? "All" : pageSize}
                </option>
              ))}
            </select>
          </div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="ml-auto">
              Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {table
              .getAllColumns()
              .filter((column) => column.getCanHide())
              .map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  className="capitalize"
                  checked={column.getIsVisible()}
                  onCheckedChange={(value) => column.toggleVisibility(!!value)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {typeof column.columnDef.header === "string"
                    ? column.columnDef.header
                    : column.id.replace(/_/g, " ")}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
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
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  className={`${row.getCanExpand() ? "cursor-pointer" : ""}`}
                  onClick={
                    row.getCanExpand() ? row.getToggleExpandedHandler() : undefined
                  }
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
      {showPagination && (
        <div className="flex items-center justify-end py-4">
          <Pagination className="justify-end w-auto mx-0">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious 
                  className={currentPage <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                  onClick={() => {
                    if (currentPage > 1) {
                      if (serverPagination) serverPagination.onPageChange(currentPage - 1);
                      else table.previousPage();
                    }
                  }} 
                />
              </PaginationItem>
              
              {paginationItems.map((item, index) => (
                <PaginationItem key={index}>
                  {item === "..." ? (
                    <PaginationEllipsis />
                  ) : (
                    <PaginationLink
                      isActive={currentPage === item}
                      className="cursor-pointer"
                      onClick={() => {
                        if (serverPagination) serverPagination.onPageChange(item as number);
                        else table.setPageIndex((item as number) - 1);
                      }}
                    >
                      {item}
                    </PaginationLink>
                  )}
                </PaginationItem>
              ))}

              <PaginationItem>
                <PaginationNext 
                  className={currentPage >= totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                  onClick={() => {
                    if (currentPage < totalPages) {
                      if (serverPagination) serverPagination.onPageChange(currentPage + 1);
                      else table.nextPage();
                    }
                  }} 
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}
    </div>
  );
}
