"use client";

import { useRouter } from "next/navigation";
import { useState, useMemo } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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
// 🆕 Added Activity Icon
import { Activity } from "lucide-react";

type GateEntry = {
  id: number;
  gate_entry_no?: string;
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
  purchase_booking_number?: string | null;
  timing?: {
    identification: string;
    grn: string;
    qc: string;
    booking: string;
  };
  is_qc_required?: boolean;
  qc_completed?: boolean;
  total_grn_qty?: number;
  qc_stats?: {
    total_batches: number;
    total_passed: number;
    total_failed: number;
  };
};

export default function GateEntryList({
  entries = [],
  isLoading = false,
  page = 1,
  total_count = 0,
  totalPages = 1,
  activeTab = "pending",
  setActiveTab = () => {},
  setPage = () => {},
  reload = () => {},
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
    | "closed";
  setActiveTab?: (
    tab:
      | "pending"
      | "invoice-uploaded"
      | "QC Pending"
      | "challan-uploaded"
      | "grn-uploaded"
      | "closed",
  ) => void;
  total_count?: number;
  totalPages?: number;
  setPage?: (p: number) => void;
  reload?: () => void;
}) {
  const router = useRouter();

  const [viewMode, setViewMode] = useState<"list" | "sla">("list");

  // 🔎 SEARCH TEXT
  const [searchText, setSearchText] = useState("");

  // 🔃 SORTING (asc / desc)
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // 2. Add New States for Remarks Modal
  const [isRemarksModalOpen, setIsRemarksModalOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<GateEntry | null>(null);
  const [tempRemarks, setTempRemarks] = useState("");
  const [isSaving, setIsSaving] = useState(false);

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
  // 🔍 FILTER + SORT ENTRIES
  // ----------------------------------------------
  const filteredEntries = useMemo(() => {
    let list: GateEntry[] = Array.isArray(entries) ? [...entries] : [];

    // 🔍 SEARCH FILTER ONLY
    if (searchText.trim() !== "") {
      const t = searchText.toLowerCase();
      list = list.filter((e) => {
        return (
          String(e.vendor_name || "")
            .toLowerCase()
            .includes(t) ||
          String(e.parcel_name || "")
            .toLowerCase()
            .includes(t) ||
          String(e.bill_no || "")
            .toLowerCase()
            .includes(t) ||
          String(e.po_number || "")
            .toLowerCase()
            .includes(t) ||
          String(e.gate_entry_no || "")
            .toLowerCase()
            .includes(t) ||
          String(e.id || "")
            .toLowerCase()
            .includes(t)
        );
      });
    }

    // 🔽 SORT
    list.sort((a, b) => {
      const da = new Date(a.created_at || 0).getTime();
      const db = new Date(b.created_at || 0).getTime();

      return sortOrder === "asc" ? da - db : db - da;
    });

    return list;
  }, [entries, searchText, sortOrder]);

  // small helpers
  const poUploadedIndicator = (poNumber?: string | null) =>
    poNumber && String(poNumber).trim() !== "" ? "✔" : "✖";

  const grnUploadedIndicator = (grnNumber?: string | null) =>
    grnNumber && String(grnNumber).trim() !== "" ? "✔" : "✖";

  const pbUploadedIndicator = (pbNumber?: string | null) =>
    pbNumber && String(pbNumber).trim() !== "" ? "✔" : "✖";

  // number of table columns (keep in sync)
  const COLUMN_COUNT = 15;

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

          <Button variant="outline" className="w-full sm:w-auto" onClick={reload}>
            Reload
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
          Parcel Identification Pending (
          {activeTab === "pending" ? total_count : ""})
        </Button>

        <Button
          variant={activeTab === "invoice-uploaded" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("invoice-uploaded");
            setPage(1);
          }}
        >
          GRN Pending ({activeTab === "invoice-uploaded" ? total_count : ""})
        </Button>
        <Button
          variant={activeTab === "QC Pending" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("QC Pending");
            setPage(1);
          }}
        >
          QC Pending ({activeTab === "QC Pending" ? total_count : ""})
        </Button>
        <Button
          variant={activeTab === "challan-uploaded" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("challan-uploaded");
            setPage(1);
          }}
        >
          Invoice Pending ({activeTab === "challan-uploaded" ? total_count : ""})
        </Button>

        <Button
          variant={activeTab === "grn-uploaded" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("grn-uploaded");
            setPage(1);
          }}
        >
          Purchase Booking Pending (
          {activeTab === "grn-uploaded" ? total_count : ""})
        </Button>

        <Button
          variant={activeTab === "closed" ? "default" : "outline"}
          onClick={() => {
            setActiveTab("closed");
            setPage(1);
          }}
        >
          Closed ({activeTab === "closed" ? total_count : ""})
        </Button>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5 items-start sm:items-center">
        <Input
          placeholder="Search Vendor / Name on parcel / Bill / PO / Entry No / ID"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="w-full sm:w-1/2"
        />

        <div className="flex gap-2 w-full sm:w-auto">
          <Button
            variant="outline"
            className="w-full sm:w-40"
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            aria-label="Toggle sort order"
          >
            Sort: {sortOrder === "asc" ? "↑ ASC" : "↓ DESC"}
          </Button>
        </div>
      </div>

      {/* DESKTOP TABLE */}
      <div className="hidden sm:block border rounded-lg overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Gate-Entry No</TableHead>
              <TableHead>Received Date</TableHead>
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
          </TableHeader>

          <TableBody>
            {isLoading ? (
              [...Array(6)].map((_, i) => (
                <TableRow key={i}>
                  {[...Array(COLUMN_COUNT)].map((_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-5 w-full max-w-[120px]" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <>
                {filteredEntries.map((e) => (
                  <TableRow
                    key={e.id}
                    className="cursor-pointer hover:bg-gray-50 transition dark:hover:bg-gray-800"
                    onClick={() => router.push(`/procurement/process/${e.id}`)}
                  >
                    <TableCell className="font-medium">{e.gate_entry_no}</TableCell>
                    <TableCell>{formatDateGlobal(e.created_at)}</TableCell>
                    <TableCell>{e.process_type}</TableCell>
                    <TableCell>{e.vendor_name || "—"}</TableCell>
                    <TableCell>{e.parcel_name || "—"}</TableCell>
                    <TableCell>{e.no_of_packets ?? "—"}</TableCell>
                    <TableCell>{e.bill_no || "—"}</TableCell>
                    <TableCell
                      title={e.po_number ? "PO uploaded" : "PO not uploaded"}
                    >
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            e.po_number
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
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            e.grn_number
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
                      title={e.qc_completed ? "QC Completed" : "QC Pending"}
                    >
                      <div className="flex flex-col items-center gap-1">
                        {!e.is_qc_required ? (
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">
                            Skipped
                          </span>
                        ) : (
                          <>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                                e.qc_completed
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {e.qc_completed ? "✔" : "✖"}
                            </span>
                            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 rounded">
                              {e.timing?.qc}
                            </span>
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
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            e.purchase_booking_number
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
                    <div className="font-semibold text-lg">{e.gate_entry_no}</div>
                  </div>

                  <div className="text-xs text-gray-500">
                    {formatDateGlobal(e.created_at)}
                  </div>
                </div>
                <div className="mt-2">
                  <div className="text-sm text-muted-foreground">Inward-Type</div>
                  <div className="font-semibold text-base">{e.process_type}</div>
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
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            e.po_number
                              ? "bg-green-100 text-green-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {poUploadedIndicator(e.po_number)}
                        </span>
                      </div>
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            e.grn_number
                              ? "bg-green-100 text-green-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {grnUploadedIndicator(e.grn_number)}
                        </span>
                      </div>

                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            e.purchase_booking_number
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
      <div className="flex flex-col sm:flex-row justify-center items-center gap-4 mt-6">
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
