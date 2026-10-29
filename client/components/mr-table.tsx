import { ColumnDef, HeaderContext } from "@tanstack/react-table";
import { DataTable } from "./data-table";
import { Button } from "./ui/button";
import { MR as BaseMR } from "@/middleware/models/procurement/MR";
import { Eye, ArrowUpDown, MessageSquarePlus, CheckCircle2, Clock, XCircle, ExternalLink, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PoReceivedDialog } from "./PoReceivedDialog";
import { VendorCoordinatorReviewDialog } from "./VendorCoordinatorReviewDialog";
import { ApproveTermsOnBehalfDialog } from "./ApproveTermsOnBehalfDialog";
import useStore from "@/stores/authStore";
import { cn, getSLA } from "@/lib/utils";

export type MR = BaseMR & {
  vendor_informed: boolean; // The field received from the backend
  po_drive_id: string | null; // Necessary for checking if PO is released
  vendor_name?: string;
  vendor_phone?: string;
  terms_status?: string;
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

function StatusCell({
  done,
  date,
  prevDate,
  show,
}: {
  done: boolean;
  date?: string | null;
  prevDate?: string | null;
  show: boolean;
}) {
  if (!show) return <div className="flex items-center justify-center">—</div>;

  const sla = getSLA(prevDate, date);

  return (
    <div className="flex flex-col items-center justify-center gap-0.5">
      <div className="flex items-center gap-1">
        {done ? (
          <span className="text-green-600 text-sm">✅</span>
        ) : (
          <span className="text-red-600 text-sm">❌</span>
        )}
      </div>
      {prevDate && (
        <span
          className={cn(
            "text-[9px] font-medium whitespace-nowrap",
            done ? "text-gray-500" : "text-blue-600 font-bold",
          )}
        >
          {done ? sla : `pending ${sla}`}
        </span>
      )}
    </div>
  );
}

const renderVendorInformedCell = (
  row: { original: MR },
  setIsDialogOpen: (state: boolean) => void,
  setSelectedMR: (mr: MR) => void,
) => {
  const mr = row.original;
  const isReleased = !!mr.po_drive_id;
  const isVendorInformed = mr.vendor_informed;
  const prevDate = mr.po_released_date;
  const doneDate = mr.vendor_informed_date;

  const sla = getSLA(prevDate, doneDate);

  // Extract terms status if applicable
  const qTerms = Array.isArray(mr.quality_return_terms)
    ? mr.quality_return_terms[0]
    : mr.quality_return_terms;
  const hasTerms = !!mr.apply_quality_return_terms || !!qTerms;
  const rawStatus = qTerms?.status;
  const isAccepted = rawStatus === "Vendor Accepted" || rawStatus === "Accepted";
  const isRejected = rawStatus === "Vendor Rejected" || rawStatus === "Rejected";
  const isPending = hasTerms && !isAccepted && !isRejected;

  // 1. Success State: Vendor has already been confirmed informed
  if (isVendorInformed) {
    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <div className="flex items-center gap-1 text-green-600">
          <CheckCircle2 className="h-4 w-4" />
          <span className="text-[11px] font-semibold text-green-700 dark:text-green-400">
            {hasTerms ? (isAccepted ? "Accepted" : isRejected ? "Not Accepted" : "Informed") : "Informed"}
          </span>
        </div>
        {prevDate && (
          <span className="text-[9px] text-gray-500 font-medium">{sla}</span>
        )}
        {qTerms?.approval_token && (
          <a
            href={`/vendor-terms/${qTerms.approval_token}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5"
            title="View Terms"
          >
            Terms <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </div>
    );
  }

  // 2. Actionable State: PO is released, awaiting vendor action / confirmation
  if (isReleased && !isVendorInformed) {
    if (hasTerms) {
      if (isAccepted) {
        return (
          <div className="flex flex-col items-center justify-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 gap-1.5 rounded-full shadow-xs"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedMR(row.original);
                setIsDialogOpen(true);
              }}
              title="Terms Accepted - Click to Confirm Vendor Informed"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Accepted
            </Button>
            {prevDate && (
              <span className="text-[9px] text-emerald-600 font-medium">pending {sla}</span>
            )}
            {qTerms?.approval_token && (
              <a
                href={`/vendor-terms/${qTerms.approval_token}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5"
                title="View Terms"
              >
                View <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>
        );
      }

      if (isRejected) {
        return (
          <div className="flex flex-col items-center justify-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 hover:text-rose-800 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-300 dark:border-rose-800 gap-1.5 rounded-full shadow-xs"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedMR(row.original);
                setIsDialogOpen(true);
              }}
              title="Terms Not Accepted / Rejected - Click to view dialog"
            >
              <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
              Not Accepted
            </Button>
            {prevDate && (
              <span className="text-[9px] text-rose-600 font-medium">pending {sla}</span>
            )}
            {qTerms?.approval_token && (
              <a
                href={`/vendor-terms/${qTerms.approval_token}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5"
                title="View Terms"
              >
                View <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>
        );
      }

      // Pending state
      return (
        <div className="flex flex-col items-center justify-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 hover:text-amber-800 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-300 dark:border-amber-800 gap-1.5 rounded-full shadow-xs"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedMR(row.original);
              setIsDialogOpen(true);
            }}
            title="Pending Terms Acceptance - Click to check status"
          >
            <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Pending
          </Button>
          {prevDate && (
            <span className="text-[9px] text-amber-600 font-medium">pending {sla}</span>
          )}
          {qTerms?.approval_token && (
            <a
              href={`/vendor-terms/${qTerms.approval_token}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5"
              title="Open Vendor Approval Page"
            >
              View <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>
      );
    }

    // Standard PO without terms
    return (
      <div className="flex flex-col items-center justify-center gap-1">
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
        {prevDate && (
          <span className="text-[9px] text-blue-600 font-bold">pending {sla}</span>
        )}
      </div>
    );
  }

  // 3. Waiting State: PO not even released yet (Grayed out/Disabled look)
  return (
    <div className="flex justify-center text-gray-400 italic text-[10px]">
      Waiting for Release
    </div>
  );
};

const renderTermsStatusCell = (
  row: { original: MR },
  onOpenBehalfApproval?: (mr: MR) => void,
  currentUser?: any,
) => {
  const mr = row.original;
  const qTerms = Array.isArray(mr.quality_return_terms)
    ? mr.quality_return_terms[0]
    : mr.quality_return_terms;
  const hasTerms = !!mr.apply_quality_return_terms || !!qTerms;

  if (!hasTerms) {
    return (
      <div className="flex items-center justify-center">
        <span className="text-gray-400 text-xs">—</span>
      </div>
    );
  }

  const status = qTerms?.status || "Pending";
  const isAuthorized =
    currentUser?.id === 270 || currentUser?.id === 294 || currentUser?.id === 16 || currentUser?.role === 7;

  if (status === "Vendor Accepted") {
    const remarks = qTerms?.vendor_remarks || "";
    const isBhavin = remarks.toLowerCase().includes("bhavin");
    const isAbhishek = remarks.toLowerCase().includes("abhishek");
    const isVeerendra = remarks.toLowerCase().includes("veerendra");
    const isBehalf = isBhavin || isAbhishek || isVeerendra || remarks.toLowerCase().includes("behalf");

    return (
      <div className="flex flex-col items-center justify-center gap-0.5 min-w-[125px]">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
          <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
          {isBehalf ? "Accepted (On Behalf)" : "Accepted"}
        </span>
        {isBehalf && (
          <span
            className="text-[9px] font-medium text-emerald-900 dark:text-emerald-200 bg-emerald-50/90 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200/80 dark:border-emerald-900/40 max-w-[130px] text-center leading-tight mt-0.5"
            title={remarks}
          >
            Approved by <strong>{isBhavin ? "Bhavin Sir" : isAbhishek ? "Abhishek Chawda" : isVeerendra ? "Veerendra Kumar" : "Coordinator"}</strong>
            <span className="block text-[7.5px] text-muted-foreground font-normal">
              in behalf of vendor
            </span>
          </span>
        )}
        {qTerms?.approval_token && (
          <a
            href={`/vendor-terms/${qTerms.approval_token}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5 mt-0.5"
            title="View Terms"
          >
            View
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </div>
    );
  }

  if (status === "Vendor Rejected") {
    return (
      <div
        className="flex flex-col items-center justify-center gap-0.5"
        title={qTerms?.vendor_rejection_reason || "Rejected by vendor"}
      >
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 cursor-help">
          <XCircle className="h-3 w-3 text-rose-600 dark:text-rose-400" />
          Rejected
        </span>
        {qTerms?.vendor_rejection_reason && (
          <span className="text-[9px] text-rose-600 dark:text-rose-400 max-w-[90px] truncate text-center font-medium">
            {qTerms.vendor_rejection_reason}
          </span>
        )}
        {qTerms?.approval_token && (
          <a
            href={`/vendor-terms/${qTerms.approval_token}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5"
            title="View Terms"
          >
            View
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </div>
    );
  }

  // Pending State
  return (
    <div className="flex flex-col items-center justify-center gap-1 min-w-[125px]">
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
        <Clock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
        Pending
      </span>

      {isAuthorized && onOpenBehalfApproval && (
        <div className="flex flex-col items-center gap-0.5 mt-0.5">
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBehalfApproval(mr);
            }}
            className="h-6 px-2 text-[10px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800 shadow-xs flex items-center gap-1"
            title="If vendor is unable to approve, you can approve in the behalf of vendor"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Approve on Behalf
          </Button>
          <span className="text-[8px] text-muted-foreground whitespace-nowrap">
            (if vendor cannot approve)
          </span>
        </div>
      )}

      {qTerms?.approval_token ? (
        <a
          href={`/vendor-terms/${qTerms.approval_token}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-[9px] text-purple-600 dark:text-purple-400 hover:underline inline-flex items-center gap-0.5 mt-0.5"
          title="Open Vendor Approval Page"
        >
          View
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      ) : (
        <span className="text-[9px] text-gray-400 italic">Not issued</span>
      )}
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
  initialState?: any;
  showPagination?: boolean;
  serverPagination?: {
    page: number;
    limit: number;
    total: number;
    onPageChange: (page: number) => void;
    onLimitChange: (limit: number) => void;
  };
};

const renderVendorCoordinatorCell = (
  row: { original: MR },
  onOpenCoordinatorReview: (mr: MR) => void,
) => {
  const mr = row.original;
  const isReviewed = !!mr.vendor_coordinator_review_date;
  const prevDate = mr.mr_review_date;
  const doneDate = mr.vendor_coordinator_review_date;
  const sla = getSLA(prevDate, doneDate);

  const isPoCreatedOrBeyond =
    !!mr.po_created_date ||
    !!mr.po_number ||
    !!mr.po_review_date ||
    !!mr.po_approved_date ||
    !!mr.po_drive_id;

  const coordName =
    mr.vendor_coordinator_name ||
    (mr.vendor_coordinator ? `Coord #${mr.vendor_coordinator}` : "Unassigned");

  // If this PO was already created in the past (legacy PO before this feature) and coordinator review was not stamped:
  if (!isReviewed && isPoCreatedOrBeyond) {
    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenCoordinatorReview(mr)}
          className="h-6 px-2 text-[10px] text-gray-500 hover:text-gray-700 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded font-medium"
          title="Legacy PO created before coordinator review feature. Click to view/edit terms."
        >
          Legacy PO
        </Button>
        <span
          className="text-[9px] text-muted-foreground whitespace-nowrap max-w-[100px] truncate"
          title={coordName}
        >
          {coordName}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-1">
      <Button
        variant={isReviewed ? "outline" : "default"}
        size="sm"
        onClick={() => onOpenCoordinatorReview(mr)}
        className={cn(
          "h-6 px-2 text-[10px] font-semibold flex items-center gap-1",
          isReviewed
            ? "border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30"
            : "bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
        )}
      >
        {isReviewed ? "✅ Reviewed" : "Review Terms"}
      </Button>
      <span
        className="text-[9px] text-muted-foreground whitespace-nowrap max-w-[100px] truncate"
        title={coordName}
      >
        {coordName}
      </span>
      {prevDate && (
        <span
          className={cn(
            "text-[9px] font-medium whitespace-nowrap",
            isReviewed ? "text-gray-500" : "text-rose-600 font-bold"
          )}
        >
          {isReviewed ? sla : `pending ${sla}`}
        </span>
      )}
    </div>
  );
};

const getColumns = (
  router: ReturnType<typeof useRouter>,
  setIsDialogOpen: (state: boolean) => void,
  setSelectedMR: (mr: MR) => void,
  onOpenCoordinatorReview: (mr: MR) => void,
  onOpenBehalfApproval?: (mr: MR) => void,
  currentUser?: any,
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
      const mr = row.original;
      return (
        <StatusCell
          done={!!mr.mr_review_date}
          date={mr.mr_review_date}
          prevDate={mr.created_at}
          show={true}
        />
      );
    },
  },
  {
    accessorKey: "vendor_coordinator_review",
    header: "Vendor Coordinator Review",
    cell: ({ row }) => renderVendorCoordinatorCell(row, onOpenCoordinatorReview),
  },
  {
    accessorKey: "po_number",
    header: "PO Number",
  },
  {
    accessorKey: "po_created",
    header: "PO Created",
    cell: ({ row }) => {
      const mr = row.original;
      const isPoCreatedOrBeyond =
        !!mr.po_created_date ||
        !!mr.po_number ||
        !!mr.po_review_date ||
        !!mr.po_approved_date ||
        !!mr.po_drive_id;

      return (
        <StatusCell
          done={!!mr.po_created_date || isPoCreatedOrBeyond}
          date={mr.po_created_date}
          prevDate={mr.vendor_coordinator_review_date || mr.mr_review_date}
          show={
            !!mr.vendor_coordinator_review_date ||
            isPoCreatedOrBeyond ||
            !!mr.mr_review_date
          }
        />
      );
    },
  },
  {
    accessorKey: "po_review",
    header: "PO Review",
    cell: ({ row }) => {
      const mr = row.original;
      return (
        <StatusCell
          done={!!mr.po_review_date}
          date={mr.po_review_date}
          prevDate={mr.po_created_date}
          show={!!mr.po_created_date}
        />
      );
    },
  },
  {
    accessorKey: "po_approved",
    header: "PO Approved",
    cell: ({ row }) => {
      const mr = row.original;
      return (
        <StatusCell
          done={!!mr.po_approved_date}
          date={mr.po_approved_date}
          prevDate={mr.po_review_date}
          show={!!mr.po_review_date}
        />
      );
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
      const mr = row.original;
      return (
        <StatusCell
          done={!!mr.po_drive_id}
          date={mr.po_released_date}
          prevDate={mr.po_approved_date}
          show={!!mr.po_approved_date}
        />
      );
    },
  },
  {
    accessorKey: "terms_status",
    header: "Terms Status",
    cell: ({ row }) =>
      renderTermsStatusCell(row, onOpenBehalfApproval, currentUser),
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
      return (
        <div className="flex items-center justify-center">
          {date ? (
            <span className="text-green-600">✅</span>
          ) : (
            <span className="text-red-600">❌</span>
          )}
        </div>
      );
    },
  },
  {
    accessorKey: "snooze_date",
    header: sortHeader("Snooze Date"),
  },
];

export function MRTable({ data, onVendorInformed, initialState, showPagination, serverPagination }: MRTableProps) {
  const router = useRouter();
  const currentUser = useStore((state) => state.user);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedMR, setSelectedMR] = useState<MR | null>(null);

  // Vendor Coordinator Review Dialog State
  const [isCoordinatorReviewOpen, setIsCoordinatorReviewOpen] = useState(false);
  const [coordinatorReviewMR, setCoordinatorReviewMR] = useState<MR | null>(null);

  // Approve Terms on Behalf Dialog State
  const [isBehalfDialogOpen, setIsBehalfDialogOpen] = useState(false);
  const [behalfDialogMR, setBehalfDialogMR] = useState<MR | null>(null);

  const handleOpenCoordinatorReview = (mr: MR) => {
    setCoordinatorReviewMR(mr);
    setIsCoordinatorReviewOpen(true);
  };

  const handleOpenBehalfApproval = (mr: MR) => {
    setBehalfDialogMR(mr);
    setIsBehalfDialogOpen(true);
  };

  const columns = getColumns(
    router,
    setIsDialogOpen,
    setSelectedMR,
    handleOpenCoordinatorReview,
    handleOpenBehalfApproval,
    currentUser
  );

  return (
    <div className="w-full pb-6">
      <DataTable columns={columns} data={data} initialState={initialState} showPagination={showPagination} serverPagination={serverPagination} />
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
      {coordinatorReviewMR && (
        <VendorCoordinatorReviewDialog
          mr={coordinatorReviewMR}
          open={isCoordinatorReviewOpen}
          onOpenChange={setIsCoordinatorReviewOpen}
          onSuccess={() => {
            setIsCoordinatorReviewOpen(false);
            setCoordinatorReviewMR(null);
            onVendorInformed();
          }}
        />
      )}
      {behalfDialogMR && (
        <ApproveTermsOnBehalfDialog
          mr={behalfDialogMR}
          open={isBehalfDialogOpen}
          onOpenChange={setIsBehalfDialogOpen}
          onSuccess={() => {
            setIsBehalfDialogOpen(false);
            setBehalfDialogMR(null);
            onVendorInformed();
          }}
        />
      )}
    </div>
  );
}
