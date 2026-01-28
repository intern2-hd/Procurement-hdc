import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { MR as BaseMR } from "@/middleware/models/procurement/MR";
import { Eye, ArrowUpDown, MessageSquarePlus, CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PoReceivedDialog } from "./PoReceivedDialog";

export type MR = BaseMR & {
  vendor_informed: boolean; // The field received from the backend
  po_drive_id: string | null; // Necessary for checking if PO is released
  vendor_name?: string;
  vendor_phone?: string;
};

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

const renderVendorInformedCell = (
  row: { original: MR },
  setIsDialogOpen: (state: boolean) => void,
  setSelectedMR: (mr: MR) => void,
) => {
  const isReleased = !!row.original.po_drive_id;
  const isVendorInformed = row.original.vendor_informed;

  // 1. Success State: Vendor has been informed
  if (isVendorInformed) {
    return (
      <div className="flex justify-center text-green-600">
        <CheckCircle2 className="h-5 w-5" />
      </div>
    );
  }

  // 2. Actionable State: PO is released, but vendor not informed yet
  if (isReleased && !isVendorInformed) {
    return (
      <div className="flex justify-center">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50 gap-2 font-medium border border-dashed border-blue-200"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedMR(row.original);
            setIsDialogOpen(true);
          }}
        >
          <MessageSquarePlus className="h-4 w-4" />
          Inform
        </Button>
      </div>
    );
  }

  // 3. Waiting State: PO not even released yet (Grayed out/Disabled look)
  return (
    <div className="flex justify-center text-gray-400 italic text-xs">
      Waiting for PO
    </div>
  );
};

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
  onVendorInformed: () => void;
};

const getColumns = (
  router: ReturnType<typeof useRouter>,
  setIsDialogOpen: (state: boolean) => void,
  setSelectedMR: (mr: MR) => void,
): ColumnDef<MR>[] => [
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
    cell: ({ row }) => {
      const id = row.original.id;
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
    accessorKey: "vendor_informed",
    header: "Vendor Informed",
    cell: ({ row }) =>
      renderVendorInformedCell(row, setIsDialogOpen, setSelectedMR),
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

export function MRTable({ data, onVendorInformed }: MRTableProps) {
  const router = useRouter();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedMR, setSelectedMR] = useState<MR | null>(null);
  const columns = getColumns(router, setIsDialogOpen, setSelectedMR);
  return (
    <div className="w-full pb-6">
      <DataTable columns={columns} data={data} />
      {selectedMR && (
        <PoReceivedDialog
          mr={selectedMR}
          isOpen={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          onSuccess={() => {
            setIsDialogOpen(false);
            setSelectedMR(null);
            onVendorInformed();
          }}
        />
      )}
    </div>
  );
}
