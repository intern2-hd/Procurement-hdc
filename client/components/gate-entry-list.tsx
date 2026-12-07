"use client";

import { useRouter } from "next/navigation";
import { useState, useMemo, useEffect } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";

import { Skeleton } from "@/components/ui/skeleton";
import { formatDateGlobal } from "./ui/GlobalDateFormat";
import { Dialog, DialogContent, DialogTitle } from "@radix-ui/react-dialog";
import { DialogFooter, DialogHeader } from "./ui/dialog";
import { Textarea } from "./ui/textarea";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import {
  Activity,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  Loader2,
  Mail,
} from "lucide-react";

type GateEntry = {
  id: number;
  gate_entry_no?: string;
  location?: string;
  created_at?: string;
  vendor_name?: string;
  parcel_name?: string;
  no_of_packets?: number;
  bill_no?: string;
  po_number?: string | null;
  grn_number?: string | null;
  remarks?: string;
  document_remarks?: string;
  process_type?: string;
  has_job_work_plan?: boolean;
  job_work_plan_id?: number | null;
  job_work_plan_name?: string | null;
  is_legacy_job_work?: boolean;
  purchase_booking_number?: string | null;
  timing?: {
    identification: string;
    grn: string;
    qc: string;
    booking: string;
    owner_receipt?: string;
  };
  is_qc_required?: boolean;
  qc_completed?: boolean;
  total_grn_qty?: number;
  qc_stats?: {
    total_batches: number;
    total_passed: number;
    total_failed: number;
  };
  failure_rate?: number;
  failed_qty?: number;
  submitted_by_name?: string;
  submitted_at?: string;
  status?: string;
  review_note?: string;
  gate_entry_id?: number;
  grn_qty?: number;
  owner?: string | number;
  material_type?: string;
  pending_approval?: {
    is_waiting: boolean;
    approver_name: string;
    approver_email: string;
    approver_role: string;
    stage: string;
    message: string;
    is_approved: boolean;
    approved_at?: string | null;
  };
};

const getWaitingOwnerLabel = (e: GateEntry) => {
  if (e.pending_approval?.approver_name) {
    return e.pending_approval.approver_name.split(" ")[0].toUpperCase();
  }
  return e.location === "Delhi" ? "VEERENDRA" : "DRASHTY";
};

const getWaitingOwnerTooltip = (e: GateEntry) => {
  const name =
    e.pending_approval?.approver_name ||
    (e.location === "Delhi" ? "Veerendra Kumar (Delhi)" : "Drashty (Warehouse)");
  const email =
    e.pending_approval?.approver_email ||
    (e.location === "Delhi"
      ? "veerendra.kumar@hairdramacompany.com"
      : "sabina.shaikh@hairdramacompany.com");
  const action =
    e.status === "qc_receipient_pending"
      ? "QC Batch Approval"
      : "GRN Warehouse Receipt Confirmation";
  return `Pending Action: ${action}\nOwner to approve: ${name} (${email})\nAwaiting click on approval link sent via email.`;
};

export default function GateEntryList({
  entries = [],
  isLoading = false,
  page = 1,
  total_count = 0,
  totalPages = 1,
  activeTab = "pending",
  setActiveTab = () => { },
  setPage = () => { },
  reload = () => { },
  searchText = "",
  setSearchText = () => { },
  location = "Ahmedabad",
  setLocation = () => { },
}: {
  entries?: GateEntry[];
  isLoading?: boolean;
  page?: number;
  activeTab?:
  | "pending"
  | "invoice-uploaded"
  | "QC Pending"
  | "challan-uploaded"
  | "grn-uploaded"
  | "closed"
  | "qc-review";
  setActiveTab?: (
    tab:
      | "pending"
      | "invoice-uploaded"
      | "QC Pending"
      | "challan-uploaded"
      | "grn-uploaded"
      | "closed"
      | "qc-review",
  ) => void;
  total_count?: number;
  totalPages?: number;
  setPage?: (p: number) => void;
  reload?: () => void;
  searchText?: string;
  setSearchText?: (v: string) => void;
  location?: string;
  setLocation?: (v: string) => void;
}) {
  const router = useRouter();

  const [viewMode, setViewMode] = useState<"list" | "sla">("list");

  // 🔃 SORTING (asc / desc) — search is now handled by the parent via API
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // 2. Add New States for Remarks Modal
  const [isRemarksModalOpen, setIsRemarksModalOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<GateEntry | null>(null);
  const [tempRemarks, setTempRemarks] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // QC Review Modal States
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [reviewDetail, setReviewDetail] = useState<any>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [isActioning, setIsActioning] = useState(false);
  const [isBulkResending, setIsBulkResending] = useState(false);
  const [isBulkClearing, setIsBulkClearing] = useState(false);
  const currentUser = useStore((state) => state.user);
  const isDev = Number(currentUser?.role) === 7;

  const getVisiblePendingApprovalIds = () =>
    Array.from(
      new Set(
        filteredEntries
          .filter((e) =>
            [
              "qc_receipient_pending",
              "pending_receipt_approval",
              "qc_pending",
            ].includes(String(e.status || "")),
          )
          .map((e) => Number(e.id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );

  const handleBulkClearPendingApprovals = async () => {
    const targetIds = getVisiblePendingApprovalIds();

    if (targetIds.length === 0) {
      toast.info("No pending approval entries in the current view to clear.");
      return;
    }

    if (
      !confirm(
        `One-shot clear ${targetIds.length} pending QC/GRN entry(ies) in the current view${location && location !== "All" ? ` for ${location}` : ""} and move them directly to Purchase Booking / Invoice Pending?`,
      )
    ) {
      return;
    }
    try {
      setIsBulkClearing(true);
      const res = await GateEntryPointService.bulkClearPendingApprovals({
        gate_entry_ids: targetIds,
        location: location || "All",
      });
      toast.success(
        res?.message ||
          `Cleared ${res?.cleared_count ?? 0} pending entry(ies).`,
      );
      reload?.();
    } catch (err: any) {
      toast.error(
        err?.body?.message ||
          err?.message ||
          "Failed to clear pending approvals",
      );
    } finally {
      setIsBulkClearing(false);
    }
  };

  const handleBulkResendApprovals = async () => {
    const targetIds = getVisiblePendingApprovalIds().slice(0, 50);

    if (targetIds.length === 0) {
      toast.info("No pending approval entries in the current view to resend.");
      return;
    }

    if (
      !confirm(
        `Resend pending QC batch and GRN receipt approval emails for ${targetIds.length} entry(ies) in the current view${location && location !== "All" ? ` (${location})` : ""}?`,
      )
    ) {
      return;
    }
    try {
      setIsBulkResending(true);
      const res = await GateEntryPointService.bulkResendApprovalEmails({
        gate_entry_ids: targetIds,
        location: location || "All",
      });
      toast.success(
        res?.message ||
          `Queued approval email resend for ${res?.queued_entries ?? targetIds.length} entry(ies).`,
      );
    } catch (err: any) {
      toast.error(
        err?.body?.message ||
          err?.message ||
          "Failed to bulk resend approval emails",
      );
    } finally {
      setIsBulkResending(false);
    }
  };

  // Users mapping for owner display
  const [userMap, setUserMap] = useState<Record<string, string>>({});

  // Fetch users for mapping
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const { UsersService } = await import("@/middleware");
        const res = await UsersService.getAllUser();
        if (res) {
          const map: Record<string, string> = {};
          res.forEach((u: any) => {
            if (u.id && u.email) {
              map[String(u.id)] = `${u.email.split("@")[0]}`;
            }
          });
          setUserMap(map);
        }
      } catch (err) {
        console.error("Failed to load users for owner mapping:", err);
      }
    };
    fetchUsers();
  }, []);

  const handleOpenReview = async (entry: any) => {
    setReviewDetail(null);
    setReviewNote("");
    setIsReviewModalOpen(true);
    setReviewLoading(true);
    try {
      const res = await GateEntryPointService.getQcReviewDetail(
        entry.gate_entry_id || entry.id,
      );
      setReviewDetail(res?.data || res);
    } catch (err) {
      toast.error("Failed to load review details");
      setIsReviewModalOpen(false);
    } finally {
      setReviewLoading(false);
    }
  };

  const handleActionReview = async (action: "approve" | "reject") => {
    if (!reviewDetail) return;
    setIsActioning(true);
    try {
      if (action === "approve") {
        await GateEntryPointService.approveQcReview(reviewDetail.gate_entry_id, {
          review_note: reviewNote,
        });
        toast.success("QC Review approved successfully");
      } else {
        await GateEntryPointService.rejectQcReview(reviewDetail.gate_entry_id, {
          review_note: reviewNote,
        });
        toast.error("QC Review rejected");
      }
      setIsReviewModalOpen(false);
      reload();
    } catch (err: any) {
      const msg = err.response?.data?.message || "Operation failed";
      toast.error(msg);
    } finally {
      setIsActioning(false);
    }
  };

  // 3. Handler to open modal
  const handleOpenRemarks = (e: React.MouseEvent, entry: GateEntry) => {
    e.stopPropagation(); // Prevents triggering the row's router.push
    setSelectedEntry(entry);
    setTempRemarks(entry.remarks || entry.document_remarks || "");
    setIsRemarksModalOpen(true);
  };

  // 4. Handler to save (You'll need to connect this to your API)
  const handleSaveRemarks = async () => {
    if (!selectedEntry) return;
    setIsSaving(true);

    try {
      // Calling the service method you just created
      await GateEntryPointService.updateGateEntryRemarks(
        selectedEntry.id,
        tempRemarks,
      );

      // If successful:
      setIsRemarksModalOpen(false);
      reload(); // Refresh the list to show the new remarks
    } catch (error: any) {
      console.error("Failed to update remarks:", error);
      // You could add a toast notification here
    } finally {
      setIsSaving(false);
    }
  };

  // ----------------------------------------------
  // 🔽 SORT ENTRIES (search is done server-side)
  // ----------------------------------------------
  const filteredEntries = useMemo(() => {
    let list: GateEntry[] = Array.isArray(entries) ? [...entries] : [];

    // 🔽 SORT
    list.sort((a, b) => {
      const da = new Date(a.created_at || 0).getTime();
      const db = new Date(b.created_at || 0).getTime();

      return sortOrder === "asc" ? da - db : db - da;
    });

    return list;
  }, [entries, sortOrder]);

  // small helpers
  const poUploadedIndicator = (poNumber?: string | null) =>
    poNumber && String(poNumber).trim() !== "" ? "✔" : "✖";

  const grnUploadedIndicator = (grnNumber?: string | null) =>
    grnNumber && String(grnNumber).trim() !== "" ? "✔" : "✖";

  const pbUploadedIndicator = (pbNumber?: string | null) =>
    pbNumber && String(pbNumber).trim() !== "" ? "✔" : "✖";

  // number of table columns (keep in sync)
  const COLUMN_COUNT = 16; // Incremented by 1 for Owner column

  return (
    <div className="p-4 sm:p-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Inward processing</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Recent gate entries — click a row to process.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {/* 🚀 NEW: SLA OVERVIEW BUTTON */}
          <Button
            variant="secondary"
            className="w-full sm:w-auto bg-slate-100 text-slate-900 hover:bg-slate-200 font-semibold"
            onClick={() => router.push("/procurement/process/SlaOverview/")}
          >
            <Activity className="mr-2 h-4 w-4 text-blue-600" />
            SLA Overview
          </Button>

          <Button
            className="w-full sm:w-auto"
            onClick={() => router.push("/procurement/add-gate-entry")}
          >
            + Add Gate Entry
          </Button>
        </div>
      </div>

      {/* TABS */}
      <div className="flex gap-2 mb-4 flex-wrap">
        <Button
          variant={activeTab === "pending" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("pending");
            setPage(1);
          }}
        >
          Parcel Identification Pending
          {activeTab === "pending" && !isLoading && ` (${total_count})`}
        </Button>

        <Button
          variant={activeTab === "invoice-uploaded" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("invoice-uploaded");
            setPage(1);
          }}
        >
          GRN Pending
          {activeTab === "invoice-uploaded" && !isLoading && ` (${total_count})`}
        </Button>
        <Button
          variant={activeTab === "QC Pending" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("QC Pending");
            setPage(1);
          }}
        >
          QC Pending
          {activeTab === "QC Pending" && !isLoading && ` (${total_count})`}
        </Button>
        <Button
          variant={activeTab === "challan-uploaded" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("challan-uploaded");
            setPage(1);
          }}
        >
          Invoice Pending
          {activeTab === "challan-uploaded" && !isLoading && ` (${total_count})`}
        </Button>

        <Button
          variant={activeTab === "grn-uploaded" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("grn-uploaded");
            setPage(1);
          }}
        >
          Purchase Booking Pending
          {activeTab === "grn-uploaded" && !isLoading && ` (${total_count})`}
        </Button>

        <Button
          variant={activeTab === "closed" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("closed");
            setPage(1);
          }}
        >
          Closed {activeTab === "closed" && !isLoading && ` (${total_count})`}
        </Button>

        <Button
          variant={activeTab === "qc-review" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("qc-review");
            setPage(1);
          }}
        >
          QC Review {activeTab === "qc-review" && !isLoading && ` (${total_count})`}
        </Button>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5 items-start sm:items-center">
        <Input
          placeholder="Search Vendor / Name on parcel /Bill / PO / Entry No / ID"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="w-full sm:w-1/2"
        />

        <div className="flex gap-2 w-full sm:w-auto">
          <Select value={location} onValueChange={setLocation}>
            <SelectTrigger className="w-full sm:w-40 bg-white dark:bg-slate-950 border-slate-300">
              <SelectValue placeholder="Select Location" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Locations</SelectItem>
              <SelectItem value="Ahmedabad">Ahmedabad</SelectItem>
              <SelectItem value="Delhi">Delhi</SelectItem>
            </SelectContent>
          </Select>

          <Button
            variant="outline"
            className="w-full sm:w-40"
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            aria-label="Toggle sort order"
          >
            Sort: {sortOrder === "asc" ? "↑ ASC" : "↓ DESC"}
          </Button>

          {(activeTab === "QC Pending" ||
            activeTab === "invoice-uploaded" ||
            activeTab === "grn-uploaded") && (
            <>
              <Button
                variant="outline"
                disabled={isBulkResending}
                onClick={handleBulkResendApprovals}
                className="w-full sm:w-auto border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/40 flex items-center gap-2"
                title="Resend approval emails for all pending QC batches and GRN receipt approvals"
              >
                {isBulkResending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mail className="w-4 h-4" />
                )}
                Bulk Resend Pending Mails
              </Button>
              {isDev && (
                <Button
                  variant="outline"
                  disabled={isBulkClearing}
                  onClick={handleBulkClearPendingApprovals}
                  className="w-full sm:w-auto border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/40 flex items-center gap-2"
                  title="One-shot Dev clear: approve all pending QC/GRN entries and move to Purchase Booking or Invoice Pending"
                >
                  {isBulkClearing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  One-Shot Clear Pending (Dev)
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* DESKTOP TABLE */}
      <div className="hidden sm:block border rounded-lg overflow-x-auto">
        <Table>
          <TableHeader>
            {activeTab === "qc-review" ? (
              <TableRow>
                <TableHead>Gate-Entry No</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>GRN Qty</TableHead>
                <TableHead>Failed Qty</TableHead>
                <TableHead>Failure %</TableHead>
                <TableHead>Submitted By</TableHead>
                <TableHead>Submitted Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            ) : (
              <TableRow>
                <TableHead>Gate-Entry No</TableHead>
                <TableHead>Received Date</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Inward-Type</TableHead>
                <TableHead>Vendor Name</TableHead>
                <TableHead>Name on Parcel</TableHead>
                <TableHead>No. Of Cartons</TableHead>
                <TableHead>Bill No</TableHead>
                <TableHead>Invoice Status</TableHead>
                <TableHead>GRN Status</TableHead>
                <TableHead>QC Status</TableHead>
                <TableHead>PB Status</TableHead>
                <TableHead>Remarks</TableHead>
                <TableHead>GRN Qty</TableHead>
                <TableHead>QC Batches</TableHead>
                <TableHead>QC Result (P/F)</TableHead>
              </TableRow>
            )}
          </TableHeader>

          <TableBody>
            {isLoading ? (
              [...Array(6)].map((_, i) => (
                <TableRow key={i}>
                  {[...Array(activeTab === "qc-review" ? 9 : COLUMN_COUNT)].map(
                    (_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-5 w-full max-w-[120px]" />
                      </TableCell>
                    ),
                  )}
                </TableRow>
              ))
            ) : activeTab === "qc-review" ? (
              <>
                {filteredEntries.map((e) => (
                  <TableRow
                    key={e.id}
                    className="cursor-pointer hover:bg-gray-50 transition dark:hover:bg-gray-800"
                    onClick={() => handleOpenReview(e)}
                  >
                    <TableCell className="font-semibold">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{e.gate_entry_no}</span>
                        {e.location && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${e.location === "Delhi"
                              ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700"
                              : "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700"
                              }`}
                          >
                            {e.location}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{e.vendor_name || "—"}</TableCell>
                    <TableCell className="font-semibold text-blue-600">
                      {e.grn_qty || e.total_grn_qty || 0}
                    </TableCell>
                    <TableCell className="font-semibold text-red-600">
                      {e.failed_qty ?? "—"}
                    </TableCell>
                    <TableCell>
                      <span className="font-bold text-red-700 bg-red-50 dark:bg-red-950/20 px-2.5 py-1 rounded text-center inline-block text-xs">
                        {e.failure_rate != null ? `${e.failure_rate}%` : "—"}
                      </span>
                    </TableCell>
                    <TableCell>{e.submitted_by_name || "—"}</TableCell>
                    <TableCell>{formatDateGlobal(e.submitted_at)}</TableCell>
                    <TableCell>
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-xs font-black uppercase tracking-wider ${e.status === "reviewed"
                          ? "bg-emerald-100 text-emerald-800"
                          : e.status === "rejected"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                          }`}
                      >
                        {e.status === "reviewed"
                          ? "Approved"
                          : e.status === "rejected"
                            ? "Rejected"
                            : "Pending Review"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        className="bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider px-4"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleOpenReview(e);
                        }}
                      >
                        Review
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredEntries.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-6 text-gray-500"
                    >
                      No QC reviews found
                    </TableCell>
                  </TableRow>
                )}
              </>
            ) : (
              <>
                {filteredEntries.map((e) => (
                  <TableRow
                    key={e.id}
                    className={`cursor-pointer hover:bg-gray-50 transition dark:hover:bg-gray-800 ${e.status === "qc_receipient_pending" ||
                      e.status === "pending_receipt_approval"
                      ? "bg-orange-50 dark:bg-orange-900/20 border-l-4 border-orange-500"
                      : ""
                      }`}
                    onClick={() => router.push(`/procurement/process/${e.id}`)}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{e.gate_entry_no}</span>
                        {e.location && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${e.location === "Delhi"
                              ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700"
                              : "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700"
                              }`}
                          >
                            {e.location}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {formatDateGlobal(e.created_at)}
                    </TableCell>
                    <TableCell className="font-semibold text-blue-700">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{e.owner ? userMap[String(e.owner)] || e.owner : "—"}</span>
                        {(e.status === "qc_receipient_pending" ||
                          e.status === "pending_receipt_approval") && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300 cursor-help"
                              title={getWaitingOwnerTooltip(e)}
                            >
                              ⏳ {getWaitingOwnerLabel(e)}
                            </span>
                          )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <span className="capitalize">{e.process_type?.replace(/_/g, " ")}</span>
                        {e.has_job_work_plan && (
                          <span
                            onClick={(ev) => {
                              ev.stopPropagation();
                              if (e.job_work_plan_id) router.push(`/worker-task-master/job-work-plan/${e.job_work_plan_id}`);
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 border border-indigo-200 hover:bg-indigo-100 cursor-pointer transition-colors"
                            title={`Job Work Plan #${e.job_work_plan_id}${e.job_work_plan_name ? `: ${e.job_work_plan_name}` : ""}`}
                          >
                            <span>Plan #{e.job_work_plan_id}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </span>
                        )}
                        {(e.is_legacy_job_work || (e.process_type === "job_work" && !e.has_job_work_plan)) && (
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200"
                            title="Not assigned to any Job Work Plan (Legacy Data)"
                          >
                            Legacy (No Plan)
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{e.vendor_name || "—"}</TableCell>
                    <TableCell>{e.parcel_name || "—"}</TableCell>
                    <TableCell>{e.no_of_packets ?? "—"}</TableCell>
                    <TableCell>{e.bill_no || "—"}</TableCell>
                    <TableCell
                      title={e.po_number ? "PO uploaded" : "PO not uploaded"}
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.po_number
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                            }`}
                        >
                          {poUploadedIndicator(e.po_number)}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 rounded">
                          {e.timing?.identification}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell
                      title={e.grn_number ? "GRN uploaded" : "GRN not uploaded"}
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.grn_number
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                            }`}
                        >
                          {grnUploadedIndicator(e.grn_number)}
                        </span>
                        <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 rounded">
                          {e.timing?.grn}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell
                      title={
                        e.status === "qc_receipient_pending" ||
                          e.status === "pending_receipt_approval"
                          ? getWaitingOwnerTooltip(e)
                          : e.qc_completed
                            ? "QC Completed"
                            : "QC Pending"
                      }
                    >
                      <div className="flex flex-col items-center gap-1">
                        {e.status === "qc_receipient_pending" ||
                          e.status === "pending_receipt_approval" ? (
                          <>
                            <span
                              className="bg-orange-100 text-orange-900 border border-orange-300 text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap animate-pulse cursor-help hover:bg-orange-200 transition-colors"
                              title={getWaitingOwnerTooltip(e)}
                            >
                              WAITING {getWaitingOwnerLabel(e)}
                            </span>
                            {e.timing?.owner_receipt &&
                              e.timing.owner_receipt !== "N/A" && (
                                <span
                                  className="text-[10px] font-bold text-orange-600 bg-orange-50 px-1.5 rounded mt-0.5"
                                  title="Time taken for owner receipt"
                                >
                                  {e.timing.owner_receipt}
                                </span>
                              )}
                          </>
                        ) : !e.is_qc_required ? (
                          <>
                            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">
                              Skipped
                            </span>
                            {e.timing?.owner_receipt &&
                              e.timing.owner_receipt !== "N/A" &&
                              e.timing.owner_receipt !== "Waiting" && (
                                <span
                                  className="text-[10px] font-bold text-orange-600 bg-orange-50 px-1.5 rounded mt-0.5"
                                  title="Owner Receipt SLA"
                                >
                                  {e.timing.owner_receipt}
                                </span>
                              )}
                          </>
                        ) : (
                          <>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.qc_completed
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                                }`}
                            >
                              {e.qc_completed ? "✔" : "✖"}
                            </span>
                            <span
                              className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 rounded"
                              title="QC SLA"
                            >
                              {e.timing?.qc}
                            </span>
                            {e.timing?.owner_receipt &&
                              e.timing.owner_receipt !== "N/A" &&
                              e.timing.owner_receipt !== "Waiting" && (
                                <span
                                  className="text-[10px] font-bold text-orange-600 bg-orange-50 px-1.5 rounded mt-0.5"
                                  title="Owner Receipt SLA"
                                >
                                  {e.timing.owner_receipt}
                                </span>
                              )}
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      title={
                        e.purchase_booking_number
                          ? "PB uploaded"
                          : "PB not uploaded"
                      }
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.purchase_booking_number
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                            }`}
                        >
                          {pbUploadedIndicator(e.purchase_booking_number)}
                        </span>
                        <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 rounded">
                          {e.timing?.booking}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell
                      className="max-w-[240px] truncate text-blue-600 hover:underline cursor-pointer"
                      onClick={(event) => handleOpenRemarks(event, e)}
                    >
                      {e.remarks || e.document_remarks || "Add Remarks +"}
                    </TableCell>
                    <TableCell className="font-bold text-blue-600">
                      {e.total_grn_qty || 0}
                    </TableCell>
                    <TableCell>
                      {!e.is_qc_required ? (
                        <span className="text-gray-400 text-xs italic">N/A</span>
                      ) : (
                        <span className="bg-slate-100 px-2 py-1 rounded text-xs font-semibold">
                          {e.qc_stats?.total_batches || 0} Batches
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {!e.is_qc_required ? (
                        <span className="text-gray-400 text-xs italic">N/A</span>
                      ) : (
                        <div className="flex flex-col text-[10px] font-bold">
                          <span className="text-emerald-600">
                            P: {e.qc_stats?.total_passed}
                          </span>
                          <span className="text-red-600">
                            F: {e.qc_stats?.total_failed}
                          </span>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}

                {filteredEntries.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={COLUMN_COUNT}
                      className="text-center py-6 text-gray-500"
                    >
                      No entries found
                    </TableCell>
                  </TableRow>
                )}
              </>
            )}
          </TableBody>
        </Table>

        <Dialog open={isRemarksModalOpen} onOpenChange={setIsRemarksModalOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Update Remarks</DialogTitle>
              <p className="text-sm text-muted-foreground">
                Entry: {selectedEntry?.gate_entry_no}
              </p>
            </DialogHeader>
            <div className="py-4">
              <Textarea
                placeholder="Enter remarks here..."
                value={tempRemarks}
                onChange={(e) => setTempRemarks(e.target.value)}
                className="min-h-[120px]"
              />
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setIsRemarksModalOpen(false)}
              >
                Cancel
              </Button>
              <Button onClick={handleSaveRemarks} disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* QC Review Dialog */}
        <Dialog open={isReviewModalOpen} onOpenChange={setIsReviewModalOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white p-6 rounded-[2.5rem] shadow-2xl">
            <DialogHeader className="mb-4">
              <DialogTitle className="text-2xl font-black text-slate-900 uppercase tracking-tighter">
                QC Review Details
              </DialogTitle>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Gate Entry: {reviewDetail?.gate_entry_no || "—"}
              </p>
            </DialogHeader>

            {reviewLoading ? (
              <div className="flex flex-col items-center justify-center py-12">
                <Loader2 className="animate-spin text-blue-600 mb-2" size={32} />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Syncing Review Details...
                </p>
              </div>
            ) : reviewDetail ? (
              <div className="space-y-6">
                {/* Summary Metrics */}
                <div className="grid grid-cols-4 gap-4 bg-slate-50 dark:bg-slate-800 p-4 rounded-3xl border border-slate-100">
                  <div className="text-center font-semibold">
                    <p className="text-[8px] font-black text-slate-400 uppercase mb-1">
                      GRN Qty
                    </p>
                    <p className="text-lg font-black text-slate-800">
                      {reviewDetail.total_grn_qty}
                    </p>
                  </div>
                  <div className="text-center border-l border-slate-200">
                    <p className="text-[8px] font-black text-slate-400 uppercase mb-1">
                      Passed
                    </p>
                    <p className="text-lg font-black text-emerald-600">
                      {reviewDetail.passed_qty}
                    </p>
                  </div>
                  <div className="text-center border-l border-slate-200">
                    <p className="text-[8px] font-black text-slate-400 uppercase mb-1">
                      Failed
                    </p>
                    <p className="text-lg font-black text-red-500">
                      {reviewDetail.failed_qty}
                    </p>
                  </div>
                  <div className="text-center border-l border-slate-200">
                    <p className="text-[8px] font-black text-slate-400 uppercase mb-1">
                      Failure %
                    </p>
                    <p className="text-lg font-black text-red-600">
                      {reviewDetail.failure_rate}%
                    </p>
                  </div>
                </div>

                {/* Submitter Info */}
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[9px]">
                      Vendor
                    </span>
                    <span className="font-black text-slate-800">
                      {reviewDetail.vendor_name}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[9px]">
                      PO Number
                    </span>
                    <span className="font-black text-slate-800">
                      {reviewDetail.po_number}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[9px]">
                      Submitted By
                    </span>
                    <span className="font-bold text-slate-700">
                      {reviewDetail.submitted_by_name}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[9px]">
                      Submitted At
                    </span>
                    <span className="font-bold text-slate-700">
                      {formatDateGlobal(reviewDetail.submitted_at)}
                    </span>
                  </div>
                </div>

                {/* Job Work Plan Identification in QC Review */}
                {reviewDetail.has_job_work_plan && (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse" />
                      <span className="text-xs font-black text-indigo-950 uppercase">
                        Job Work Plan #{reviewDetail.job_work_plan_id}{reviewDetail.job_work_plan_name ? `: ${reviewDetail.job_work_plan_name}` : ""}
                      </span>
                    </div>
                    {reviewDetail.job_work_plan_id && (
                      <span
                        onClick={() => router.push(`/worker-task-master/job-work-plan/${reviewDetail.job_work_plan_id}`)}
                        className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 underline cursor-pointer flex items-center gap-1"
                      >
                        View Plan
                        <ExternalLink className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                )}
                {(reviewDetail.is_legacy_job_work || (reviewDetail.process_type === "job_work" && !reviewDetail.has_job_work_plan)) && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    <span className="text-xs font-bold text-amber-900">
                      Legacy Job Work Gate Entry &bull; Not linked to any Job Work Plan
                    </span>
                  </div>
                )}

                {/* Reasons and Remarks */}
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <div>
                    <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider">
                      Failure Reason
                    </span>
                    <p className="bg-red-50 text-red-900 p-3 rounded-2xl font-semibold text-xs border border-red-100">
                      {reviewDetail.reason}
                    </p>
                  </div>
                  {reviewDetail.remarks && (
                    <div>
                      <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider">
                        Remarks
                      </span>
                      <p className="bg-slate-50 text-slate-800 p-3 rounded-2xl text-xs font-semibold">
                        {reviewDetail.remarks}
                      </p>
                    </div>
                  )}
                </div>

                {/* Uploaded Images */}
                {reviewDetail.images && reviewDetail.images.length > 0 && (
                  <div className="border-t border-slate-100 pt-4">
                    <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider block mb-2">
                      Evidence Images
                    </span>
                    <div className="grid grid-cols-4 gap-2">
                      {reviewDetail.images.map((img: string, idx: number) => (
                        <a
                          key={idx}
                          href={img}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative group block aspect-square rounded-2xl overflow-hidden bg-slate-50 border border-slate-200"
                        >
                          <img
                            src={img}
                            alt={`QC Evid ${idx + 1}`}
                            className="object-cover w-full h-full group-hover:scale-110 transition duration-300"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                            <ExternalLink size={16} className="text-white" />
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Action Form or Logs */}
                <div className="border-t border-slate-100 pt-4 space-y-4">
                  {reviewDetail.status === "pending_review" ? (
                    <>
                      <div className="space-y-1">
                        <span className="font-black text-[10px] text-slate-400 uppercase tracking-wider">
                          Review Note / Remarks
                        </span>
                        <Textarea
                          placeholder="Provide audit decision reason..."
                          value={reviewNote}
                          onChange={(e) => setReviewNote(e.target.value)}
                          className="min-h-[80px] rounded-2xl border-slate-200 text-xs font-medium"
                        />
                      </div>
                      <div className="flex gap-2 justify-end">
                        <Button
                          disabled={isActioning}
                          variant="outline"
                          onClick={() => handleActionReview("reject")}
                          className="rounded-2xl font-black uppercase text-[10px] h-10 px-6 border-red-200 text-red-600 hover:bg-red-50 flex items-center gap-1"
                        >
                          Reject Lot
                        </Button>
                        <Button
                          disabled={isActioning}
                          onClick={() => handleActionReview("approve")}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black uppercase text-[10px] h-10 px-6 flex items-center gap-1 shadow-lg shadow-emerald-100"
                        >
                          Approve Review
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="bg-slate-50 p-4 rounded-3xl space-y-2 border border-slate-100 text-xs font-semibold font-semibold">
                      <div className="flex justify-between items-center">
                        <span className="font-black text-[10px] text-slate-400 uppercase">
                          Audit Result
                        </span>
                        <span
                          className={`font-black uppercase tracking-wider text-[10px] ${reviewDetail.status === "reviewed"
                            ? "text-emerald-600"
                            : "text-red-600"
                            }`}
                        >
                          {reviewDetail.status === "reviewed"
                            ? "Approved"
                            : "Rejected"}
                        </span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-400 block text-[9px] uppercase">
                          Reviewed By
                        </span>
                        <span className="font-black text-slate-700">
                          {reviewDetail.reviewed_by_name || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="font-bold text-slate-400 block text-[9px] uppercase">
                          Reviewed At
                        </span>
                        <span className="font-bold text-slate-600">
                          {formatDateGlobal(reviewDetail.reviewed_at)}
                        </span>
                      </div>
                      {reviewDetail.review_note && (
                        <div>
                          <span className="font-bold text-slate-400 block text-[9px] uppercase">
                            Review Note
                          </span>
                          <span className="font-medium text-slate-800">
                            {reviewDetail.review_note}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>
      </div>

      {/* MOBILE CARD VIEW */}
      <div className="sm:hidden space-y-4">
        {isLoading
          ? [...Array(4)].map((_, i) => (
            <div key={i} className="border rounded-lg p-4 space-y-3 bg-card">
              <div className="flex justify-between items-center">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-4 w-20" />
              </div>
              <Skeleton className="h-4 w-full" />
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          ))
          : activeTab === "qc-review"
            ? filteredEntries.map((e) => (
              <div
                key={e.id}
                className="border rounded-lg p-4 bg-white shadow-sm cursor-pointer active:scale-[0.98] transition"
                onClick={() => handleOpenReview(e)}
                role="button"
                tabIndex={0}
              >
                <div className="flex justify-between">
                  <div>
                    <div className="text-xs text-slate-400 font-bold uppercase tracking-wider">Gate Entry</div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-base">{e.gate_entry_no}</span>
                      {e.location && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${e.location === "Delhi"
                            ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700"
                            : "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700"
                            }`}
                        >
                          {e.location}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${e.status === "reviewed"
                        ? "bg-emerald-100 text-emerald-800"
                        : e.status === "rejected"
                          ? "bg-red-100 text-red-800"
                          : "bg-amber-100 text-amber-800"
                        }`}
                    >
                      {e.status === "reviewed"
                        ? "Approved"
                        : e.status === "rejected"
                          ? "Rejected"
                          : "Pending"}
                    </span>
                  </div>
                </div>
                <div className="mt-2 text-xs space-y-1 font-semibold text-slate-700">
                  <div>
                    <span className="text-slate-400 font-black uppercase text-[9px]">
                      Vendor:
                    </span>{" "}
                    {e.vendor_name || "—"}
                  </div>
                  <div>
                    <span className="text-slate-400 font-black uppercase text-[9px]">
                      Failure Rate:
                    </span>{" "}
                    <span className="font-bold text-red-600">
                      {e.failure_rate}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-black uppercase text-[9px]">
                      Failed Qty:
                    </span>{" "}
                    {e.failed_qty}
                  </div>
                  <div>
                    <span className="text-slate-400 font-black uppercase text-[9px]">
                      Submitted:
                    </span>{" "}
                    {formatDateGlobal(e.submitted_at)}
                  </div>
                </div>
              </div>
            ))
            : filteredEntries.map((e) => (
              <div
                key={e.id}
                className="border rounded-lg p-4 bg-white shadow-sm cursor-pointer active:scale-[0.98] transition"
                onClick={() => router.push(`/procurement/process/${e.id}`)}
                role="button"
                tabIndex={0}
              >
                <div className="flex justify-between">
                  <div>
                    <div className="text-sm text-muted-foreground">Entry</div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-lg">{e.gate_entry_no}</span>
                      {e.location && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${e.location === "Delhi"
                            ? "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700"
                            : "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700"
                            }`}
                        >
                          {e.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-gray-500">
                    {formatDateGlobal(e.created_at)}
                  </div>
                </div>
                <div className="mt-2">
                  <div className="text-sm text-muted-foreground">Inward-Type</div>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span className="font-semibold text-base capitalize">{e.process_type?.replace(/_/g, " ")}</span>
                    {e.has_job_work_plan && (
                      <span
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (e.job_work_plan_id) router.push(`/worker-task-master/job-work-plan/${e.job_work_plan_id}`);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 cursor-pointer"
                        title={`Job Work Plan #${e.job_work_plan_id}${e.job_work_plan_name ? `: ${e.job_work_plan_name}` : ""}`}
                      >
                        Plan #{e.job_work_plan_id}
                        <ExternalLink className="w-2.5 h-2.5" />
                      </span>
                    )}
                    {(e.is_legacy_job_work || (e.process_type === "job_work" && !e.has_job_work_plan)) && (
                      <span
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                        title="Not assigned to any Job Work Plan (Legacy Data)"
                      >
                        Legacy (No Plan)
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 text-sm text-gray-700 dark:text-gray-300 space-y-1">
                  <div>
                    <span className="font-semibold">Vendor:</span>{" "}
                    {e.vendor_name || "—"}
                  </div>
                  <div>
                    <span className="font-semibold">Name on parcel:</span>{" "}
                    {e.parcel_name || "—"}
                  </div>

                  <div className="flex items-center justify-between mt-2">
                    <div>
                      <div>
                        <span className="font-semibold">PO No:</span>{" "}
                        {e.po_number || "—"}
                      </div>
                      <div>
                        <span className="font-semibold">Grn No:</span>{" "}
                        {e.grn_number || "—"}
                      </div>
                      <div>
                        <span className="font-semibold">Pb No:</span>{" "}
                        {e.purchase_booking_number || "—"}
                      </div>
                    </div>

                    <div className="flex flex-col items-end space-y-1">
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.po_number
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                            }`}
                        >
                          {poUploadedIndicator(e.po_number)}
                        </span>
                      </div>
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.grn_number
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                            }`}
                        >
                          {grnUploadedIndicator(e.grn_number)}
                        </span>
                      </div>

                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${e.purchase_booking_number
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                            }`}
                        >
                          {pbUploadedIndicator(e.purchase_booking_number)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2">
                    <span className="font-semibold">Remarks:</span>{" "}
                    {e.remarks || e.document_remarks || "—"}
                  </div>
                </div>
              </div>
            ))}

        {!isLoading && filteredEntries.length === 0 && (
          <p className="text-center text-gray-500">No entries found</p>
        )}
      </div>

      {/* PAGINATION */}
      < div className="flex flex-col sm:flex-row justify-center items-center gap-4 mt-6" >
        <Button
          variant="outline"
          disabled={page <= 1}
          onClick={() => setPage(Math.max(1, page - 1))}
          className="w-full sm:w-auto"
        >
          Previous
        </Button>

        <span className="text-sm text-center">
          Page {page} / {totalPages}
        </span>

        <Button
          variant="outline"
          disabled={page >= totalPages}
          onClick={() => setPage(Math.min(totalPages, page + 1))}
          className="w-full sm:w-auto"
        >
          Next
        </Button>
      </div>
    </div>
  );
}
