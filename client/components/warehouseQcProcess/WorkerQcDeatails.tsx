"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { QCWorkerService } from "@/middleware/services/procurement/QCWorkerService";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { 
  Package, 
  ChevronRight, 
  ArrowLeft, 
  Play, 
  Pause, 
  CheckCircle2,
  Minus,
  Plus,
  Loader2,
  Clock,
  Boxes,
  ExternalLink,
  AlertTriangle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";

type ViewState = "SKU_LIST" | "ACTIVE_SESSION";

export default function WorkerQcDeatails({ gateEntryId }: { gateEntryId: number }) {
  const router = useRouter();

  const [view, setView] = useState<ViewState>("SKU_LIST");
  const [selectedSku, setSelectedSku] = useState<any>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);

  const [isPaused, setIsPaused] = useState(false);
  const [passedQty, setPassedQty] = useState(0);
  const [failedQty, setFailedQty] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(0);

  // Loading states for actions
  const [isStartingSessionId, setIsStartingSessionId] = useState<number | null>(null);
  const [isTogglingPause, setIsTogglingPause] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);

  // Image Preview Modal State
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Fetch details (SKUs) for this specific Gate Entry
  const { data: gateEntryDetailsRes, isLoading: loadingDetails, error } = useQuery({
    queryKey: ["gate-entry-details", gateEntryId],
    queryFn: () => GateEntryPointService.getGateEntryById(gateEntryId),
    enabled: !!gateEntryId,
  });

  // Fetch Active/Paused Session for the logged-in worker
  const { data: currentSessionRes, refetch: refetchCurrentSession } = useQuery({
    queryKey: ["current-qc-session"],
    queryFn: () => QCWorkerService.getCurrentSession(),
  });

  const detailsData: any = (gateEntryDetailsRes as any)?.data || gateEntryDetailsRes || {};
  const entryObject = detailsData?.gate_entry || detailsData;
  let rawItems = entryObject?.identified_items || entryObject?.items || entryObject?.skus || [];

  if (typeof rawItems === "string") {
    try {
      rawItems = JSON.parse(rawItems);
    } catch (e) {
      rawItems = [];
    }
  }

  const items = (Array.isArray(rawItems) ? rawItems : []).filter((item: any) => !item.__snapshot__);

  const currentSessionData = currentSessionRes?.data || currentSessionRes || {};
  const currentSession = currentSessionData?.session || null;

  // Auto-restore session state if matching this gate entry and we haven't selected one yet
  useEffect(() => {
    if (
      currentSession &&
      currentSession.gate_entry_id === gateEntryId &&
      !sessionId &&
      view === "SKU_LIST" &&
      items.length > 0
    ) {
      // Find matching item in raw items list
      const matchedSkuItem = items.find(
        (it: any) => (it.skuid || it.id || it.sku_id) === currentSession.sku_id
      );
      
      const selectedItem = matchedSkuItem || {
        skuid: currentSession.sku_id,
        sku: currentSession.sku_code,
        product_name: currentSession.product_name,
        image_url: currentSession.image_url,
        expected_qty: 0,
      };

      setSessionId(currentSession.id);
      setSelectedSku(selectedItem);
      setView("ACTIVE_SESSION");
      setIsPaused(currentSession.status === "paused");
      setPassedQty(currentSession.session_passed_qty);
      setFailedQty(currentSession.session_failed_qty);
      setTimerSeconds(currentSession.duration_seconds);
    }
  }, [currentSession, gateEntryId, items, sessionId, view]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (view === "ACTIVE_SESSION" && !isPaused) {
      interval = setInterval(() => {
        setTimerSeconds(s => s + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [view, isPaused]);

  const formatTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Auto-sync debounced quantities to backend so typed numbers are never lost
  useEffect(() => {
    if (!sessionId || view !== "ACTIVE_SESSION") return;
    const timer = setTimeout(() => {
      QCWorkerService.updateQty(sessionId, {
        passed_qty: passedQty,
        failed_qty: failedQty,
      }).catch((err) => console.error("Debounced sync error:", err));
    }, 1200);
    return () => clearTimeout(timer);
  }, [passedQty, failedQty, sessionId, view]);

  const handleBackToSkuList = async () => {
    if (sessionId) {
      try {
        await QCWorkerService.updateQty(sessionId, {
          passed_qty: passedQty,
          failed_qty: failedQty,
        });
        await QCWorkerService.pauseSession(sessionId, {
          passed_qty: passedQty,
          failed_qty: failedQty,
        });
        setIsPaused(true);
        refetchCurrentSession();
      } catch (e) {
        console.error("Auto-sync error on back:", e);
      }
    }
    setView("SKU_LIST");
  };

  const handleSelectSku = async (skuItem: any) => {
    const skuId = skuItem.skuid || skuItem.id || skuItem.sku_id;

    // If there is currently an active session, auto-sync its quantities before switching
    if (sessionId) {
      try {
        await QCWorkerService.updateQty(sessionId, {
          passed_qty: passedQty,
          failed_qty: failedQty,
        });
      } catch (err) {
        console.error("Auto-sync error before switching SKU:", err);
      }
    }

    // If this SKU is already the active/paused session for this gate entry, load it directly
    if (currentSession && currentSession.sku_id === skuId && currentSession.gate_entry_id === gateEntryId) {
      setSessionId(currentSession.id);
      setSelectedSku(skuItem);
      setView("ACTIVE_SESSION");
      setIsPaused(currentSession.status === "paused");
      setPassedQty(currentSession.session_passed_qty || 0);
      setFailedQty(currentSession.session_failed_qty || 0);
      setTimerSeconds(currentSession.duration_seconds || 0);
      return;
    }

    try {
      setIsStartingSessionId(skuId);
      const res = await QCWorkerService.startSession({
        gate_entry_id: gateEntryId,
        sku_id: skuId
      });

      const resData = res.data || res;
      const sid = resData?.session_id;
      if (!sid) throw new Error("Could not start session");

      setSessionId(sid);
      setSelectedSku(skuItem);
      setView("ACTIVE_SESSION");
      setIsPaused(resData?.status === "paused");
      setPassedQty(resData?.passed_qty ?? 0);
      setFailedQty(resData?.failed_qty ?? 0);
      setTimerSeconds(resData?.duration_seconds ?? 0);
      toast.success("QC Session Started");
      refetchCurrentSession();
    } catch (err) {
      console.error(err);
      toast.error("Failed to start session");
    } finally {
      setIsStartingSessionId(null);
    }
  };

  const togglePause = async () => {
    if (!sessionId) return;
    try {
      setIsTogglingPause(true);
      if (isPaused) {
        await QCWorkerService.resumeSession(sessionId);
        setIsPaused(false);
        toast.success("Resumed");
      } else {
        // Auto-save quantities before pausing so worker never loses entered numbers
        await QCWorkerService.updateQty(sessionId, {
          passed_qty: passedQty,
          failed_qty: failedQty,
        });
        await QCWorkerService.pauseSession(sessionId, {
          passed_qty: passedQty,
          failed_qty: failedQty,
        });
        setIsPaused(true);
        toast.success("Paused & Progress Saved");
      }
      refetchCurrentSession();
    } catch (err) {
      toast.error("Failed to toggle pause state");
    } finally {
      setIsTogglingPause(false);
    }
  };

  const handleSyncQty = async () => {
    if (!sessionId) return;
    try {
      setIsSyncing(true);
      await QCWorkerService.updateQty(sessionId, {
        passed_qty: passedQty,
        failed_qty: failedQty
      });
      toast.success("Quantities synced!");
      refetchCurrentSession();
    } catch (err) {
      toast.error("Failed to sync quantities");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCompleteTask = async () => {
    if (!sessionId) return;
    try {
      setIsCompleting(true);
      await QCWorkerService.updateQty(sessionId, {
        passed_qty: passedQty,
        failed_qty: failedQty
      });
      await QCWorkerService.completeSession(sessionId);
      toast.success("Task Completed!");
      
      setSessionId(null);
      setSelectedSku(null);
      setView("SKU_LIST");
      refetchCurrentSession();
    } catch (err) {
      toast.error("Failed to complete task");
    } finally {
      setIsCompleting(false);
    }
  };

  const renderSkuList = () => {
    const isQcCompleted =
      Boolean(entryObject?.qc_completed) ||
      ["qc_receipient_pending", "pending_pb", "closed"].includes(
        entryObject?.status
      );
    const isWaitingOwner = entryObject?.status === "qc_receipient_pending";

    return (
      <div className="space-y-4 max-w-2xl mx-auto pb-24 px-2 sm:px-4">
        <div className="flex items-center gap-3 px-2 mb-6 pt-4">
          <Button variant="ghost" size="icon" className="w-10 h-10 rounded-full shrink-0" onClick={() => router.push("/WarehouseQcPart")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="min-w-0">
            <h2 className="text-xl font-black text-gray-800 dark:text-gray-100 uppercase tracking-tight truncate">
              {entryObject?.gate_entry_no || `Gate Entry #${gateEntryId}`}
            </h2>
            <p className="text-xs text-gray-500 font-medium">
              {isQcCompleted ? "Inspection status and items overview" : "Select SKU to inspect"}
            </p>
          </div>
        </div>

        {/* Job Work Plan Linked Banner */}
        {entryObject?.has_job_work_plan && (
          <div className="p-4 mx-2 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-950 dark:text-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Boxes className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    Job Work Plan #{entryObject.job_work_plan_id}
                  </span>
                  {entryObject.job_work_plan_name && (
                    <span className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate">
                      • {entryObject.job_work_plan_name}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  Part of Job Work production. Inspection results automatically link to this Job Work Plan.
                </p>
              </div>
            </div>
            {entryObject.job_work_plan_id && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(`/worker-task-master/job-work-plan/${entryObject.job_work_plan_id}`)}
                className="shrink-0 h-8 text-xs font-bold border-indigo-300 text-indigo-700 hover:bg-indigo-100 rounded-xl flex items-center gap-1.5"
              >
                <span>View Job Work Plan</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        )}

        {/* Legacy Job Work (No Plan Assigned) Banner */}
        {(entryObject?.is_legacy_job_work || (entryObject?.process_type === "job_work" && !entryObject?.has_job_work_plan)) && (
          <div className="p-4 mx-2 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 flex items-start gap-3 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                Legacy Job Work (No Plan Assigned)
              </span>
              <p className="text-xs text-amber-700 dark:text-amber-300 font-medium mt-1 leading-relaxed">
                This gate entry is not part of any Job Work Plan. It is unlinked legacy data and proceeds via standalone QC inspection.
              </p>
            </div>
          </div>
        )}

        {/* Completion / Waiting Owner Status Banner */}
        {isQcCompleted && (
          <div
            className={`p-4 mx-2 rounded-2xl border flex items-start gap-3 shadow-sm ${
              isWaitingOwner
                ? "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
                : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
            }`}
          >
            <CheckCircle2
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                isWaitingOwner
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            />
            <div>
              <p className="font-black text-sm">
                {isWaitingOwner
                  ? "QC Finished — Awaiting Warehouse Owner Approval"
                  : "QC Finalized & Completed"}
              </p>
              <p className="text-xs mt-1 leading-relaxed opacity-90">
                {isWaitingOwner
                  ? "All inspection batches are submitted. The gate entry is waiting for the owner to confirm receipt via email before moving forward."
                  : `This gate entry is already finalized (status: ${entryObject?.status || "completed"}). No further inspection is required.`}
              </p>
            </div>
          </div>
        )}

        {/* Global/Local Active Task Banner */}
        {currentSession && (
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-700 dark:to-indigo-900 text-white p-5 mx-2 rounded-2xl shadow-md flex items-center justify-between transition-all duration-300 hover:shadow-lg gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-white animate-pulse" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-blue-100 font-bold uppercase tracking-wider">
                  {currentSession.status === "in_progress" ? "Active Inspection" : "Paused Task"}
                </p>
                <h4 className="text-sm font-extrabold truncate">
                  {currentSession.product_name}
                </h4>
                <p className="text-[10px] text-blue-200 mt-0.5 truncate">
                  Gate: <span className="font-mono font-bold">{currentSession.gate_entry_no}</span> • SKU: {currentSession.sku_code}
                </p>
              </div>
            </div>
            {currentSession.gate_entry_id === gateEntryId ? (
              <Button
                size="sm"
                onClick={() => {
                  const matchedSkuItem = items.find(
                    (it: any) => (it.skuid || it.id || it.sku_id) === currentSession.sku_id
                  );
                  handleSelectSku(matchedSkuItem || {
                    skuid: currentSession.sku_id,
                    sku: currentSession.sku_code,
                    product_name: currentSession.product_name,
                    image_url: currentSession.image_url,
                    expected_qty: 0,
                  });
                }}
                className="bg-white text-indigo-600 hover:bg-blue-50 font-bold px-3 py-1.5 h-9 rounded-xl shadow-sm text-xs shrink-0"
              >
                Resume
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => router.push(`/WarehouseQcPart/${currentSession.gate_entry_id}`)}
                className="bg-white text-indigo-600 hover:bg-blue-50 font-bold px-3 py-1.5 h-9 rounded-xl shadow-sm text-xs shrink-0"
              >
                Go
              </Button>
            )}
          </div>
        )}

        {loadingDetails ? (
          <div className="px-2 space-y-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex gap-4 items-center">
                <Skeleton className="w-16 h-16 rounded-xl shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-full rounded-md" />
                  <Skeleton className="h-4 w-24 rounded-md" />
                  <Skeleton className="h-4 w-32 rounded-md" />
                </div>
                <Skeleton className="h-8 w-8 rounded-full shrink-0" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-4 text-center mt-10">
            <p className="text-red-500 font-medium">Error fetching Gate Entry Details</p>
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 text-center mt-10 overflow-auto text-left">
            <p className="text-gray-500 font-medium text-center">No items found for this entry.</p>
            <p className="text-sm text-gray-400 mt-2 text-center">API Response dump:</p>
            <pre className="text-xs text-gray-600 bg-gray-100 p-4 rounded-xl mt-4">
              {JSON.stringify(detailsData, null, 2)}
            </pre>
          </div>
        ) : (
          items.map((item: any, idx: number) => {
            const itemId = item.skuid || item.id || item.sku_id;
            const isActive = currentSession && currentSession.sku_id === itemId && currentSession.gate_entry_id === gateEntryId;
            const isSessionPaused = isActive && currentSession.status === "paused";
            const isLoading = isStartingSessionId === itemId;

            return (
              <div 
                key={idx}
                onClick={() => {
                  if (isQcCompleted) {
                    toast.info(
                      isWaitingOwner
                        ? "QC inspection is already completed; waiting for owner receipt approval."
                        : "QC is already finalized for this Gate Entry."
                    );
                    return;
                  }
                  if (!isLoading) handleSelectSku(item);
                }}
                className={`bg-white dark:bg-gray-800 p-4 mx-2 rounded-2xl shadow-sm border transition-all flex gap-4 items-center ${
                  isQcCompleted
                    ? "border-gray-100 dark:border-gray-700 cursor-default opacity-85"
                    : isActive 
                      ? isSessionPaused
                        ? "border-amber-400 dark:border-amber-500 shadow-md ring-2 ring-amber-100 dark:ring-amber-950 cursor-pointer active:scale-[0.98]" 
                        : "border-blue-500 dark:border-blue-400 shadow-md ring-2 ring-blue-100 dark:ring-blue-950 cursor-pointer active:scale-[0.98]"
                      : "border-gray-100 dark:border-gray-700 hover:border-gray-200 cursor-pointer active:scale-[0.98]"
                }`}
              >
                {item.image_url ? (
                  <img 
                    src={item.image_url} 
                    alt="sku" 
                    className="w-16 h-16 rounded-xl object-cover shrink-0 cursor-pointer hover:scale-105 transition-transform" 
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedSku(item);
                      setIsPreviewOpen(true);
                    }}
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center shrink-0">
                    <Package className="text-gray-400" />
                  </div>
                )}
                
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-gray-900 dark:text-gray-100 line-clamp-2">
                      {item.product_name || item.name || "Unknown Product"}
                    </p>
                    {isActive && (
                      <span className={`px-2.5 py-0.5 text-[9px] font-black rounded-full uppercase tracking-wider ${
                        isSessionPaused 
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                          : "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300 animate-pulse"
                      }`}>
                        {isSessionPaused ? "Paused" : "Running"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 font-mono mt-1">{item.sku || item.sku_code || "N/A"}</p>
                  <p className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-2">
                    Expected Qty: {item.received_qty || item.expected_qty || item.qty || 0}
                  </p>
                </div>
                
                <div className="shrink-0">
                  {isLoading ? (
                    <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
                  ) : isQcCompleted ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                  ) : (
                    <ChevronRight className="text-gray-400" />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  };

  const renderActiveSession = () => {
    return (
      <div className="max-w-md mx-auto flex flex-col min-h-screen bg-gray-50 dark:bg-gray-900">
        {/* Sticky Header with Back Option */}
        <div className="bg-white dark:bg-gray-800 p-4 shadow-sm flex items-center gap-4 sticky top-0 z-10 border-b">
          <Button variant="ghost" size="icon" onClick={handleBackToSkuList} className="h-10 w-10 rounded-full shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          {selectedSku?.image_url ? (
             <img 
               src={selectedSku.image_url} 
               alt="sku" 
               className="w-12 h-12 rounded-lg object-cover shrink-0 cursor-pointer hover:scale-105 transition-transform" 
               onClick={(e) => {
                 e.stopPropagation();
                 setIsPreviewOpen(true);
               }}
             />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center shrink-0">
              <Package className="text-gray-400" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm truncate">{selectedSku?.product_name || selectedSku?.name}</p>
            <p className="text-xs text-gray-500 font-mono">{selectedSku?.sku || selectedSku?.sku_code}</p>
          </div>
        </div>

        {/* Timer & Pause */}
        <div className="p-6 flex flex-col items-center justify-center space-y-4">
          <div className={`text-5xl font-black font-mono tabular-nums ${isPaused ? 'text-amber-500' : 'text-blue-600'}`}>
            {formatTime(timerSeconds)}
          </div>
          <Button 
            onClick={togglePause} 
            disabled={isTogglingPause} 
            variant={isPaused ? "default" : "outline"} 
            className={`rounded-full px-8 h-12 transition-all duration-300 ${isPaused ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'border-amber-500 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20'}`}
          >
            {isTogglingPause ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : isPaused ? (
              <Play className="w-4 h-4 mr-2"/>
            ) : (
              <Pause className="w-4 h-4 mr-2"/>
            )}
            {isTogglingPause ? "Processing..." : isPaused ? "Resume Task" : "Pause Task"}
          </Button>
        </div>

        {/* Quantities */}
        <div className="flex-1 p-4 space-y-6">
          <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700">
            <p className="text-center font-bold text-green-600 mb-4 uppercase tracking-wider text-sm">Passed Qty</p>
            <div className="flex items-center justify-center gap-6">
              <Button 
                onClick={() => setPassedQty(p => Math.max(0, p - 1))} 
                disabled={isPaused || isTogglingPause} 
                size="icon" 
                variant="outline" 
                className="w-14 h-14 rounded-full border-green-200 text-green-600 hover:bg-green-50 dark:hover:bg-green-950/20 shrink-0"
              >
                <Minus className="w-6 h-6" />
              </Button>
              <Input
                type="number"
                value={passedQty || ""}
                disabled={isPaused || isTogglingPause}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setPassedQty(isNaN(val) ? 0 : Math.max(0, val));
                }}
                className="w-28 text-center font-black text-3xl h-14 bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800 rounded-xl focus:ring-2 focus:ring-green-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none"
              />
              <Button 
                onClick={() => setPassedQty(p => p + 1)} 
                disabled={isPaused || isTogglingPause} 
                size="icon" 
                variant="outline" 
                className="w-14 h-14 rounded-full border-green-200 text-green-600 hover:bg-green-50 dark:hover:bg-green-950/20 shrink-0"
              >
                <Plus className="w-6 h-6" />
              </Button>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700">
            <p className="text-center font-bold text-red-600 mb-4 uppercase tracking-wider text-sm">Failed Qty</p>
            <div className="flex items-center justify-center gap-6">
              <Button 
                onClick={() => setFailedQty(p => Math.max(0, p - 1))} 
                disabled={isPaused || isTogglingPause} 
                size="icon" 
                variant="outline" 
                className="w-14 h-14 rounded-full border-red-200 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 shrink-0"
              >
                <Minus className="w-6 h-6" />
              </Button>
              <Input
                type="number"
                value={failedQty || ""}
                disabled={isPaused || isTogglingPause}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setFailedQty(isNaN(val) ? 0 : Math.max(0, val));
                }}
                className="w-28 text-center font-black text-3xl h-14 bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-800 rounded-xl focus:ring-2 focus:ring-red-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none"
              />
              <Button 
                onClick={() => setFailedQty(p => p + 1)} 
                disabled={isPaused || isTogglingPause} 
                size="icon" 
                variant="outline" 
                className="w-14 h-14 rounded-full border-red-200 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 shrink-0"
              >
                <Plus className="w-6 h-6" />
              </Button>
            </div>
          </div>
        </div>

        {/* Action Bottom Bar */}
        <div className="sticky bottom-0 bg-white dark:bg-gray-900 border-t p-4 flex gap-3 pb-8">
          <Button onClick={handleSyncQty} disabled={isSyncing || isPaused || isTogglingPause} variant="outline" className="flex-1 h-14 rounded-xl font-bold flex items-center justify-center">
            {isSyncing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Sync Progress
          </Button>
          <Button onClick={handleCompleteTask} disabled={isCompleting || isPaused || isTogglingPause} className="flex-1 h-14 rounded-xl font-bold bg-gray-900 dark:bg-indigo-600 hover:bg-gray-800 text-white flex items-center justify-center">
            {isCompleting ? (
              <Loader2 className="w-5 h-5 mr-2 animate-spin" />
            ) : (
              <CheckCircle2 className="w-5 h-5 mr-2" />
            )}
            {isCompleting ? "Completing..." : "Complete"}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 relative">
      {view === "SKU_LIST" && renderSkuList()}
      {view === "ACTIVE_SESSION" && renderActiveSession()}

      {/* Image Preview Overlay Modal */}
      {isPreviewOpen && selectedSku?.image_url && (
        <div 
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4" 
          onClick={() => setIsPreviewOpen(false)}
        >
          <div 
            className="relative max-w-full max-h-[80vh] flex items-center justify-center rounded-2xl overflow-hidden bg-slate-900/50 p-2" 
            onClick={(e) => e.stopPropagation()}
          >
            <img 
              src={selectedSku.image_url} 
              alt="preview" 
              className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-2xl" 
            />
          </div>
          <p className="mt-4 text-sm font-bold text-white text-center px-4 uppercase tracking-tight">
            {selectedSku?.product_name || selectedSku?.name}
          </p>
          <p className="text-xs text-gray-400 font-mono mt-1">
            {selectedSku?.sku || selectedSku?.sku_code}
          </p>
          <Button 
            variant="outline" 
            className="mt-6 border-white/20 text-white hover:bg-white/10 rounded-full px-6 h-11 text-xs uppercase font-bold tracking-wider" 
            onClick={() => setIsPreviewOpen(false)}
          >
            Close Preview
          </Button>
        </div>
      )}
    </div>
  );
}
