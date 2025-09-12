import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { ArrowUpDown } from "lucide-react";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { MR } from "@/middleware/models/procurement/MR";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";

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

export type Payment = {
  mrid: string;
  owner: string;
  date: string;
  type: string;
  details: string;
  vendorcode: string;
  amount: number;
  mrReviewDate: string;
  poNumber: string;
  poCreatedDate: string;
  poReviewDate: string;
  poApprovedDate: string;
  remarks: string;
  purchaseBookRefNo: string;
  purchaseBookingDate: string;
  snoozeDate: string;
};

type MRTableProps = {
  data: MR[];
};

const getColumns = (router: ReturnType<typeof useRouter>): ColumnDef<MR>[] => [
  {
    id: "view",
    header: "View",
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => {
          const mrId = row.original.id;
          router.push(`/procurement/mrs/${mrId}`);
        }}
      >
        <Eye className="w-4 h-4" />
      </Button>
    ),
  },
  {
    accessorKey: "id",
    header: sortHeader("PO ID"),
  },
  {
    accessorKey: "owner",
    header: sortHeader("PO Owner"),
  },
  {
    accessorKey: "date",
    header: sortHeader("Date"),
  },
  {
    accessorKey: "type",
    header: sortHeader("PO Type"),
  },
  {
    accessorKey: "details",
    header: "PO Details",
  },
  {
    accessorKey: "vendor_code",
    header: sortHeader("Vendor Code"),
  },
  {
    accessorKey: "total_amount",
    header: "Amount",
    cell: ({ getValue }) => {
      return Number(getValue()).toLocaleString("en-IN");
    },
  },
  {
    accessorKey: "mr_review",
    header: "PO Request Review",
    cell: ({ row }) => {
      const date = row.original.mr_review_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "po_number",
    header: "PO Number",
  },
  {
    accessorKey: "po_created",
    header: "PO Created",
    cell: ({ row }) => {
      const date = row.original.po_created_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "po_review",
    header: "PO Review",
    cell: ({ row }) => {
      const date = row.original.po_review_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "po_approved",
    header: "PO Approved",
    cell: ({ row }) => {
      const date = row.original.po_approved_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "remarks",
    header: "Remarks",
  },
  {
    accessorKey: "po_drive_id",
    header: "PO Released",
    cell: ({ row }) => {
      const date = row.original.po_drive_id;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "purchase_booking_ref_number",
    header: "Purchase Book Ref No",
  },
  {
    accessorKey: "purchase_booking_ref",
    header: "Purchase Book Ref",
    cell: ({ row }) => {
      const date = row.original.purchase_booking_ref_date;
      return dateToTick(date);
    },
  },
  {
    accessorKey: "snooze_date",
    header: sortHeader("Snooze Date"),
  },
];

export function MRTable({ data }: MRTableProps) {
  const router = useRouter();
  const columns = getColumns(router);
  return (
    <div className="w-full pb-6">
      <DataTable columns={columns} data={data} />
    </div>
  );
}
