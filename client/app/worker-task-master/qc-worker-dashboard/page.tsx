"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { QCWorkerService } from "@/middleware/services/procurement/QCWorkerService";
import { toast } from "sonner";
import { 
  Package, 
  ChevronRight, 
  ArrowLeft, 
  Play, 
  Pause, 
  CheckCircle2,
  Minus,
  Plus,
  Clock
} from "lucide-react";
import { Button } from "@/components/ui/button";

// --- Types ---
type ViewState = "GATE_ENTRIES" | "SKU_LIST" | "ACTIVE_SESSION";

export default function QcWorkerDashboard() {
  const [view, setView] = useState<ViewState>("GATE_ENTRIES");
  const [selectedGateEntry, setSelectedGateEntry] = useState<any>(null);
  const [selectedSku, setSelectedSku] = useState<any>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);

  // --- Active Session State ---
  const [isPaused, setIsPaused] = useState(false);
  const [passedQty, setPassedQty] = useState(0);
  const [failedQty, setFailedQty] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(0);

  // 1. Fetch Gate Entries
  const { data: allGateEntries, isLoading: loadingEntries } = useQuery({
    queryKey: ["all-gate-entries"],
    queryFn: GateEntryPointService.getGateEntryByQCPending,
  });

  // 2. Fetch Gate Entry Details (SKUs) when one is selected
  const { data: gateEntryDetails, isLoading: loadingDetails } = useQuery({
    queryKey: ["gate-entry-details", selectedGateEntry?.id],
    queryFn: () => GateEntryPointService.getGateEntryById(selectedGateEntry?.id),
    enabled: !!selectedGateEntry?.id,
  });

  // Timer logic for active session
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

  // --- Handlers ---
  const handleSelectGateEntry = (entry: any) => {
    setSelectedGateEntry(entry);
    setView("SKU_LIST");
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
      } catch (e) {
        console.error("Auto-sync error on back:", e);
      }
    }
    setView("SKU_LIST");
  };

  const handleSelectSku = async (skuItem: any) => {
    // If there is currently an active session, auto-sync before switching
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

    try {
      // Create session or resume on backend
      const res = await QCWorkerService.startSession({
        gate_entry_id: selectedGateEntry.id,
        sku_id: skuItem.skuid || skuItem.id // Depends on API structure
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
    } catch (err) {
      console.error(err);
      toast.error("Failed to start session");
    }
  };

  const togglePause = async () => {
    if (!sessionId) return;
    try {
      if (isPaused) {
        await QCWorkerService.resumeSession(sessionId);
        setIsPaused(false);
        toast.success("Resumed");
      } else {
        // Auto-save quantities before pausing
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
    } catch (err) {
      toast.error("Failed to toggle pause state");
    }
  };

  const handleSyncQty = async () => {
    if (!sessionId) return;
    try {
      await QCWorkerService.updateQty(sessionId, {
        passed_qty: passedQty,
        failed_qty: failedQty
      });
      toast.success("Quantities synced!");
    } catch (err) {
      toast.error("Failed to sync quantities");
    }
  };

  const handleCompleteTask = async () => {
    if (!sessionId) return;
    try {
      // Final sync before complete
      await QCWorkerService.updateQty(sessionId, {
        passed_qty: passedQty,
        failed_qty: failedQty
      });

      await QCWorkerService.completeSession(sessionId);
      toast.success("Task Completed!");
      
      // Reset view
      setSessionId(null);
      setSelectedSku(null);
      setView("SKU_LIST");
    } catch (err) {
      toast.error("Failed to complete task");
    }
  };


  // --- Views ---

  const renderGateEntries = () => {
    const pendingQC = allGateEntries?.data?.filter(
      (ge: any) => ge.is_qc_required === true && ge.qc_completed === false
    ) || [];

    return (
      <div className="space-y-4 max-w-2xl mx-auto pb-24">
        <h2 className="text-2xl font-black text-gray-800 dark:text-gray-100 px-4">Pending QC Batches</h2>
        {loadingEntries ? (
          <p className="px-4 text-gray-500">Loading entries...</p>
        ) : pendingQC.length === 0 ? (
          <p className="px-4 text-gray-500">No Gate Entries pending QC.</p>
        ) : (
          pendingQC.map((entry: any) => (
            <div 
              key={entry.id}
              onClick={() => handleSelectGateEntry(entry)}
              className="bg-white dark:bg-gray-800 p-5 mx-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 active:scale-[0.98] transition-transform cursor-pointer flex justify-between items-center"
            >
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400 font-semibold mb-1">
                  {new Date(entry.created_at).toLocaleDateString()}
                </p>
                <p className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  {entry.gate_entry_no}
                </p>
                <p className="text-sm text-indigo-600 dark:text-indigo-400 font-bold mt-2">
                  Total GRN Qty: {entry.total_grn_qty}
                </p>
              </div>
              <ChevronRight className="text-gray-400" />
            </div>
          ))
        )}
      </div>
    );
  };

  const renderSkuList = () => {
    // The details API usually returns an object with identified_items or similar
    // We'll map through whatever holds the SKUs
    const items = gateEntryDetails?.data?.identified_items || [];

    return (
      <div className="space-y-4 max-w-2xl mx-auto pb-24">
        <div className="flex items-center gap-3 px-4 mb-6">
          <Button variant="ghost" size="icon" onClick={() => setView("GATE_ENTRIES")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <h2 className="text-xl font-black text-gray-800 dark:text-gray-100">Select SKU</h2>
        </div>

        {loadingDetails ? (
          <p className="px-4 text-gray-500">Loading SKUs...</p>
        ) : items.length === 0 ? (
          <p className="px-4 text-gray-500">No items found for this entry.</p>
        ) : (
          items.map((item: any, idx: number) => (
            <div 
              key={idx}
              onClick={() => handleSelectSku(item)}
              className="bg-white dark:bg-gray-800 p-4 mx-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 active:scale-[0.98] transition-transform cursor-pointer flex gap-4 items-center"
            >
              {item.image_url ? (
                <img src={item.image_url} alt="sku" className="w-16 h-16 rounded-xl object-cover" />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                  <Package className="text-gray-400" />
                </div>
              )}
              
              <div className="flex-1">
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100 line-clamp-2">
                  {item.product_name || "Unknown Product"}
                </p>
                <p className="text-xs text-gray-500 font-mono mt-1">{item.sku || "N/A"}</p>
                <p className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-2">
                  Expected Qty: {item.received_qty || item.expected_qty || 0}
                </p>
              </div>
              <ChevronRight className="text-gray-400" />
            </div>
          ))
        )}
      </div>
    );
  };

  const renderActiveSession = () => {
    return (
      <div className="max-w-md mx-auto flex flex-col min-h-screen bg-gray-50 dark:bg-gray-900">
        {/* Sticky Header */}
        <div className="bg-white dark:bg-gray-800 p-4 shadow-sm flex items-center gap-4 sticky top-0 z-10 border-b">
          <Button variant="ghost" size="icon" onClick={handleBackToSkuList} className="h-10 w-10 rounded-full shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          {selectedSku?.image_url ? (
             <img src={selectedSku.image_url} alt="sku" className="w-12 h-12 rounded-lg object-cover" />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center">
              <Package className="text-gray-400" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm truncate">{selectedSku?.product_name}</p>
            <p className="text-xs text-gray-500 font-mono">{selectedSku?.sku}</p>
          </div>
        </div>

        {/* Timer & Pause */}
        <div className="p-6 flex flex-col items-center justify-center space-y-4">
          <div className={`text-5xl font-black font-mono tabular-nums ${isPaused ? 'text-amber-500' : 'text-blue-600'}`}>
            {formatTime(timerSeconds)}
          </div>
          <Button 
            onClick={togglePause} 
            variant={isPaused ? "default" : "outline"} 
            className={`rounded-full px-8 h-12 ${isPaused ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'border-amber-500 text-amber-600 hover:bg-amber-50'}`}
          >
            {isPaused ? <><Play className="w-4 h-4 mr-2"/> Resume Task</> : <><Pause className="w-4 h-4 mr-2"/> Pause Task</>}
          </Button>
        </div>

        {/* Quantities */}
        <div className="flex-1 p-4 space-y-6">
          <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700">
            <p className="text-center font-bold text-green-600 mb-4 uppercase tracking-wider text-sm">Passed Qty</p>
            <div className="flex items-center justify-between">
              <Button onClick={() => setPassedQty(p => Math.max(0, p - 1))} disabled={isPaused} size="icon" variant="outline" className="w-14 h-14 rounded-full border-green-200 text-green-600 hover:bg-green-50">
                <Minus className="w-6 h-6" />
              </Button>
              <span className="text-4xl font-black text-gray-900 dark:text-gray-100">{passedQty}</span>
              <Button onClick={() => setPassedQty(p => p + 1)} disabled={isPaused} size="icon" variant="outline" className="w-14 h-14 rounded-full border-green-200 text-green-600 hover:bg-green-50">
                <Plus className="w-6 h-6" />
              </Button>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 p-6 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-700">
            <p className="text-center font-bold text-red-600 mb-4 uppercase tracking-wider text-sm">Failed Qty</p>
            <div className="flex items-center justify-between">
              <Button onClick={() => setFailedQty(p => Math.max(0, p - 1))} disabled={isPaused} size="icon" variant="outline" className="w-14 h-14 rounded-full border-red-200 text-red-600 hover:bg-red-50">
                <Minus className="w-6 h-6" />
              </Button>
              <span className="text-4xl font-black text-gray-900 dark:text-gray-100">{failedQty}</span>
              <Button onClick={() => setFailedQty(p => p + 1)} disabled={isPaused} size="icon" variant="outline" className="w-14 h-14 rounded-full border-red-200 text-red-600 hover:bg-red-50">
                <Plus className="w-6 h-6" />
              </Button>
            </div>
          </div>
        </div>

        {/* Action Bottom Bar */}
        <div className="sticky bottom-0 bg-white dark:bg-gray-900 border-t p-4 flex gap-3 pb-8">
          <Button onClick={handleSyncQty} disabled={isPaused} variant="outline" className="flex-1 h-14 rounded-xl font-bold">
            Sync Progress
          </Button>
          <Button onClick={handleCompleteTask} disabled={isPaused} className="flex-1 h-14 rounded-xl font-bold bg-gray-900 dark:bg-indigo-600 hover:bg-gray-800 text-white">
            <CheckCircle2 className="w-5 h-5 mr-2" />
            Complete
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 pt-8">
      {view === "GATE_ENTRIES" && renderGateEntries()}
      {view === "SKU_LIST" && renderSkuList()}
      {view === "ACTIVE_SESSION" && renderActiveSession()}
    </div>
  );
}
