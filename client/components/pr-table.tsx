import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { ArrowUpDown, Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataTable } from "./data-table"; // Assuming this is your TanStack Table wrapper
import { Button } from "./ui/button";
import { PR } from "@/middleware/models/procurement/PR";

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
        <ArrowUpDown className="h-4 w-4" />
      </Button>
    );
  };

// Function to convert date to tick and null to cross
function dateToTick(date: string) {
  return (
    <div className="flex items-center justify-center gap-1">
      {date ? (
        <span className="text-green-600">✅</span>
      ) : (
        <span className="text-red-600">❌</span>
      )}
    </div>
  );
}

type PRTableProps = {
  data: PR[];
};

const getColumns = (router: ReturnType<typeof useRouter>): ColumnDef<PR>[] => [
  {
    id: "view",
    header: "View",
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => {
          const prId = row.original.id;
          router.push(`/procurement/prs/${prId}`);
        }}
      >
        <Eye className="w-4 h-4" />
      </Button>
    ),
  },
  {
    accessorKey: "id",
    header: sortHeader("PR ID"),
    // The default sorting logic is applied in the PRTable component below
  },
  {
    accessorKey: "owner",
    header: sortHeader("PR Owner"),
  },
  {
    accessorKey: "date",
    header: sortHeader("Date"),
  },
  {
    // Note: The accessorKey should match the field name in your PR model/schema
    accessorKey: "pr_reviewed",
    header: "PR Reviewed",
    cell: ({ row }) => {
      // Use the new field: pr_reviewed_date
      const date = row.original.pr_reviewed_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "pr_approved",
    header: "PR Approved",
    cell: ({ row }) => {
      const date = row.original.pr_approved_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "rfq_raised",
    header: "RFQ Raised",
    cell: ({ row }) => {
      const val = row.original.rfq_raised;
      return (
        <div className="flex items-center justify-center">
          {val ? (
            <span className="text-green-600">✅</span>
          ) : (
            <span className="text-red-600">❌</span>
          )}
        </div>
      );
    },
  },
  {
    accessorKey: "mr_raised",
    header: "PO Raised",
    cell: ({ row }) => {
      const val = row.original.mr_raised;
      return (
        <div className="flex items-center justify-center">
          {val ? (
            <span className="text-green-600">✅</span>
          ) : (
            <span className="text-red-600">❌</span>
          )}
        </div>
      );
    },
  },
];

export function PRTable({ data }: PRTableProps) {
  const router = useRouter();
  const columns = getColumns(router);

  // 1. Define the initial sorting state
  const initialSorting = [
    {
      id: "id", // Use the accessorKey of the column you want to sort
      desc: false, // false means 'asc' (ascending)
    },
  ];

  return (
    <div className="w-full pb-6">
      {/* 2. Pass the initial sorting state to your DataTable component */}
      <DataTable
        columns={columns}
        data={data}
        initialState={{ sorting: initialSorting }} // Pass initialState
      />
    </div>
  );
}
