import { useRouter } from "next/navigation";
import { DataTable } from "./data-table";
import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { Button } from "./ui/button";
import { Eye, ArrowUpDown } from "lucide-react";
import { RFQ } from "@/middleware/models/procurement/RFQ";

// Function to sort columns by clicking on headers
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
        <ArrowUpDown className="ml-2 h-4 w-4" />
      </Button>
    );
  };

type RFQTableProps = {
  is_vendor: Boolean;
  data: RFQ[];
};

const getVendorColumns = (
  router: ReturnType<typeof useRouter>,
): ColumnDef<RFQ>[] => [
  {
    id: "view",
    header: "View",
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => {
          const rfqId = row.original.id;
          router.push(`/procurement/rfqs/vendor/${rfqId}`);
        }}
      >
        <Eye className="w-4 h-4" />
      </Button>
    ),
  },
  {
    accessorKey: "id",
    header: sortHeader("RFQ ID"),
  },
  {
    accessorKey: "due_date",
    header: sortHeader("Due Date"),
  },
];

const getColumns = (router: ReturnType<typeof useRouter>): ColumnDef<RFQ>[] => [
  {
    id: "view",
    header: "View",
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => {
          const rfqId = row.original.id;
          router.push(`/procurement/rfqs/${rfqId}`);
        }}
      >
        <Eye className="w-4 h-4" />
      </Button>
    ),
  },
  {
    accessorKey: "id",
    // Use a centered header to match the centered content
    header: sortHeader("RFQ ID"),
    cell: ({ row }) => {
      const id = row.original.id;
      // This is the new field coming from your updated Python API
      const isPriority = row.original.is_priority;

      return (
        <div className="grid grid-cols-[1fr_50px] items-center gap-2 mx-auto w-fit min-w-[100px]">
          <span className="text-right">{id}</span>
          <div className="flex items-center">
            {isPriority && (
              <span className="bg-red-100 text-red-700 text-[9px] px-1.5 py-0.5 rounded-full border border-red-200 animate-pulse font-black uppercase whitespace-nowrap">
                Urgent
              </span>
            )}
          </div>
        </div>
      );
    },
  },
  {
    accessorKey: "owner",
    header: "Owner",
  },
  {
    accessorKey: "vendor_code",
    header: "Vendors",
  },
  {
    accessorKey: "due_date",
    header: sortHeader("Due Date"),
  },
];

export function RFQTable({ data, is_vendor }: RFQTableProps) {
  const router = useRouter();
  if (is_vendor === true) {
    return (
      <div className="w-[98%] mx-auto pb-6">
        <DataTable columns={getVendorColumns(router)} data={data} />
      </div>
    );
  } else {
    return (
      <div className="w-[98%] mx-auto pb-6">
        <DataTable columns={getColumns(router)} data={data} />
      </div>
    );
  }
}
