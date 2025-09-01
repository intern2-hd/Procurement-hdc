import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { ArrowUpDown } from "lucide-react";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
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
    accessorKey: "pr_approved",
    header: "PR Approved",
    cell: ({ row }) => {
      const date = row.original.pr_approved_date;
      return dateToTick(date);
    },
  },
];

export function PRTable({ data }: PRTableProps) {
  const router = useRouter();
  const columns = getColumns(router);
  
  return (
    <div className="w-full pb-6">
      <DataTable columns={columns} data={data} />
    </div>
  );
}
