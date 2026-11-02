"use client";

import { useQuery } from "@tanstack/react-query";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { QCWorkerService } from "@/middleware/services/procurement/QCWorkerService";
import { ChevronRight, Clock } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";

export default function WorkerQcTab() {
  const router = useRouter();

  // 1. Fetch Gate Entries
  const { data: allGateEntriesRes, isLoading: loadingEntries } = useQuery({
    queryKey: ["all-gate-entries-qc"],
    queryFn: () => GateEntryPointService.getGateEntryByQCPending(1, 100),
  });

  // 2. Fetch Active/Paused Session for the logged-in worker
  const { data: currentSessionRes } = useQuery({
    queryKey: ["current-qc-session"],
    queryFn: () => QCWorkerService.getCurrentSession(),
  });

  // Extract the actual array data from OpenAPI response and filter out already completed / owner-pending entries
  const rawData: any = (allGateEntriesRes as any)?.data || allGateEntriesRes || {};
  const rawList = Array.isArray(rawData) ? rawData : (rawData.entries || []);
  const pendingQC = rawList.filter(
    (entry: any) =>
      !entry.qc_completed &&
      entry.status !== "qc_receipient_pending" &&
      entry.status !== "pending_pb" &&
      entry.status !== "closed"
  );

  const currentSessionData = currentSessionRes?.data || currentSessionRes || {};
  const currentSession = currentSessionData?.session || null;

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "No Date";
    const date = new Date(dateStr);
    const day = date.getDate().toString().padStart(2, '0');
    const month = date.toLocaleString('en-GB', { month: 'long' });
    const year = date.getFullYear();
    return `${day}-${month}-${year}`; // e.g. 10-Jun-2026
  };

  const handleSelectGateEntry = (entry: any) => {
    router.push(`/WarehouseQcPart/${entry.id}`);
  };

  const handleResumePrevious = (session: any) => {
    router.push(`/WarehouseQcPart/${session.gate_entry_id}`);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <div className="space-y-4 max-w-2xl mx-auto pb-24">
        <h2 className="text-2xl font-black text-gray-800 dark:text-gray-100 px-4 pt-6 pb-2">Pending QC Batches</h2>

        {/* Global Active Task Banner */}
        {currentSession && (
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-700 dark:to-indigo-900 text-white p-5 mx-4 rounded-2xl shadow-md flex items-center justify-between transition-all duration-300 hover:shadow-lg">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Clock className="w-6 h-6 text-white animate-pulse" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-blue-100 font-bold uppercase tracking-wider">
                  {currentSession.status === "in_progress" ? "Active Inspection" : "Paused Task"}
                </p>
                <h4 className="text-base font-extrabold truncate max-w-[200px] md:max-w-md">
                  {currentSession.product_name}
                </h4>
                <p className="text-xs text-blue-200 mt-0.5">
                  Gate Entry: <span className="font-mono font-semibold">{currentSession.gate_entry_no}</span> • SKU: {currentSession.sku_code}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => handleResumePrevious(currentSession)}
              className="bg-white text-indigo-600 hover:bg-blue-50 font-bold px-4 py-2 rounded-xl shadow-sm hover:scale-[1.03] transition-transform"
            >
              Resume
            </Button>
          </div>
        )}

        {loadingEntries ? (
          <div className="px-4 space-y-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white dark:bg-gray-800 p-5 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex justify-between items-center">
                <div className="space-y-3 w-3/4">
                  <Skeleton className="h-4 w-24 rounded-md" />
                  <Skeleton className="h-6 w-40 rounded-md" />
                  <Skeleton className="h-4 w-32 rounded-md" />
                </div>
                <Skeleton className="h-8 w-8 rounded-full" />
              </div>
            ))}
          </div>
        ) : pendingQC.length === 0 ? (
          <p className="px-4 text-gray-500 font-medium">No Gate Entries pending QC right now.</p>
        ) : (
          pendingQC.map((entry: any) => (
            <div 
              key={entry.id}
              onClick={() => handleSelectGateEntry(entry)}
              className="bg-white dark:bg-gray-800 p-5 mx-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 active:scale-[0.98] transition-transform cursor-pointer flex justify-between items-center"
            >
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400 font-bold mb-1 tracking-wide">
                  {formatDate(entry.created_at)}
                </p>
                <p className="text-xl font-black text-gray-900 dark:text-gray-100">
                  {entry.gate_entry_no}
                </p>
                {/* Job Work Plan Identification */}
                {entry.has_job_work_plan ? (
                  <div className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
                    <span>Job Work Plan #{entry.job_work_plan_id}{entry.job_work_plan_name ? `: ${entry.job_work_plan_name}` : ""}</span>
                  </div>
                ) : (entry.is_legacy_job_work || (entry.process_type === "job_work" && !entry.has_job_work_plan)) ? (
                  <div className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    <span>Job Work: Legacy Data (No Plan Assigned)</span>
                  </div>
                ) : null}
                {/* User requested vendor_name display */}
                {entry.vendor_name && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 font-medium mt-1">
                    Vendor: {entry.vendor_name}
                  </p>
                )}
                {/* Fallback to parcel_name if vendor_name isn't populated or they want both */}
                {entry.parcel_name && !entry.vendor_name && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 font-medium mt-1">
                    Parcel: {entry.parcel_name}
                  </p>
                )}
                <p className="text-sm text-orange-600 dark:text-orange-400 font-bold mt-2">
                  Total GRN Qty: {entry.total_grn_qty}
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-gray-50 dark:bg-gray-700 flex items-center justify-center">
                <ChevronRight className="text-gray-400" />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
