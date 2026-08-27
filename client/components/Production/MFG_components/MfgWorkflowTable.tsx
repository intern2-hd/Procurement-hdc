"use client";

import React from "react";
import Link from "next/link";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import {
  CheckCircle2,
  Package,
  Ticket as TicketIcon,
  Clock,
  ExternalLink,
  Filter,
  XCircle,
  Search,
  AlertCircle,
} from "lucide-react";

import TallyEntryDialog from "./TallyMfgSkuEntryDialog";
import PendingMfgTicketList from "./PendingMfgTicketList";
import SfgProcessTable from "./SfgProcessTable";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

interface MfgWorkflowTableProps {
  data: any[];
  activeTab: "pending" | "completed" | "pending_tickets" | "batch_plan" | "task_pending" | "sfg_process";
  setActiveTab: (tab: "pending" | "completed" | "pending_tickets" | "batch_plan" | "task_pending" | "sfg_process") => void;
  refetch?: () => void;
  lastAutoTransferTime?: string | null;
}

const StatusCell = ({ value, isWarning }: { value: any; isWarning?: boolean }) => {
  return value ? (
    <div className="flex justify-center">
      <div className={cn(isWarning ? "bg-orange-500" : "bg-emerald-600", "rounded-md p-1 shadow-md")}>
        <CheckCircle2
          className="h-4 w-4 text-white"
          strokeWidth={3}
        />
      </div>
    </div>
  ) : (
    <div className="flex justify-center">
      <div className={cn(
        "h-6 w-6 rounded-md border-2",
        isWarning
          ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20"
          : "border-slate-300 dark:border-slate-700"
      )} />
    </div>
  );
};

export default function MfgWorkflowTable({
  data,
  activeTab,
  setActiveTab,
  refetch,
  lastAutoTransferTime,
}: MfgWorkflowTableProps) {

  const [selectedTallyManifest, setSelectedTallyManifest] =
    React.useState<number | null>(null);

  const [selectedLedgerId, setSelectedLedgerId] =
    React.useState<number | null>(null);

  const [isTallyOpen, setIsTallyOpen] =
    React.useState(false);

  const [selectedRowIds, setSelectedRowIds] = React.useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [optimisticAutoTransfers, setOptimisticAutoTransfers] = React.useState<Record<number, boolean>>({});

  // Clear selections when tab changes
  React.useEffect(() => {
    setSelectedRowIds([]);
  }, [activeTab]);

  const handleForceCompleteSelected = async () => {
    if (selectedRowIds.length === 0) return;
    
    setIsSubmitting(true);
    const promiseToast = toast.loading(`Force completing ${selectedRowIds.length} item(s)...`);
    
    try {
      await Promise.all(
        selectedRowIds.map((id) =>
          ManufacturingPlanService.forceComplete({ id, level: "link" })
        )
      );
      toast.success("Force complete triggered for selected items.", { id: promiseToast });
      setSelectedRowIds([]);
      if (refetch) refetch();
    } catch (error) {
      toast.error("Error updating selected items.", { id: promiseToast });
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkAutoTransfer = async () => {
    const eligibleRows = filteredData.filter(r => r.is_production_complete && !r.auto_transfer && !r.is_locked);
    if (eligibleRows.length === 0) {
      toast.error("No eligible (completed & unlocked) items found for auto transfer.");
      return;
    }
    const linkIds = eligibleRows.map(r => r.id);
    setIsSubmitting(true);
    const promiseToast = toast.loading(`Creating auto transfer for ${linkIds.length} item(s)...`);
    
    try {
      const res = await ManufacturingPlanService.bulkAutoTransfer(linkIds);
      toast.success(res?.message || "Auto transfer created successfully!", { id: promiseToast });
      if (refetch) refetch();
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || "Failed to create auto transfer.", { id: promiseToast });
    } finally {
      setIsSubmitting(false);
    }
  };

  // =========================================================
  // FILTER STATE
  // =========================================================

  const [selectedStages, setSelectedStages] = React.useState<string[]>([]);
  const [selectedSkus, setSelectedSkus] = React.useState<string[]>([]);
  const [skuSearchQuery, setSkuSearchQuery] = React.useState("");
  const [isLoaded, setIsLoaded] = React.useState(false);

  // Load state from sessionStorage on mount
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const storedStages = sessionStorage.getItem("mfg_selectedStages");
      const storedSkus = sessionStorage.getItem("mfg_selectedSkus");
      const storedQuery = sessionStorage.getItem("mfg_skuSearchQuery");

      if (storedStages) {
        try {
          setSelectedStages(JSON.parse(storedStages));
        } catch (e) {
          console.error("Failed to parse stored stages:", e);
        }
      }
      if (storedSkus) {
        try {
          setSelectedSkus(JSON.parse(storedSkus));
        } catch (e) {
          console.error("Failed to parse stored SKUs:", e);
        }
      }
      if (storedQuery !== null) {
        setSkuSearchQuery(storedQuery);
      }
    }
    setIsLoaded(true);
  }, []);

  // Save state to sessionStorage on change
  React.useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      sessionStorage.setItem("mfg_selectedStages", JSON.stringify(selectedStages));
    }
  }, [selectedStages, isLoaded]);

  React.useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      sessionStorage.setItem("mfg_selectedSkus", JSON.stringify(selectedSkus));
    }
  }, [selectedSkus, isLoaded]);

  React.useEffect(() => {
    if (isLoaded && typeof window !== "undefined") {
      sessionStorage.setItem("mfg_skuSearchQuery", skuSearchQuery);
    }
  }, [skuSearchQuery, isLoaded]);

  // Extract unique SKUs for the Goods filter dropdown
  const uniqueSkus = React.useMemo(() => {
    const skusMap = new Map<string, string>(); // sku_code -> sku_name
    data.forEach((row) => {
      if (row.sku_code) {
        skusMap.set(row.sku_code, row.sku_name || row.sku_code);
      }
    });
    return Array.from(skusMap.entries()).map(([code, name]) => ({ code, name }));
  }, [data]);

  // =========================================================
  // STAGE FILTER LOGIC
  // =========================================================

  const filteredData = React.useMemo(() => {
    let result = data;

    // 1. Separate SFG vs Main SKUs
    if (activeTab.startsWith("sfg_")) {
      result = result.filter((row) => row.batch_type?.toUpperCase() === "SFG");
    } else {
      result = result.filter((row) => row.batch_type?.toUpperCase() !== "SFG");

      // Filter out rows that have daily plan assigned if on Batch-plan tab
      if (activeTab === "batch_plan") {
        result = result.filter((row) => !row.daily_plan_id);
      } else if (activeTab === "task_pending") {
        result = result.filter((row) => row.daily_plan_id && !row.has_tasks);
      } else if (activeTab === "pending") {
        result = result.filter((row) => row.daily_plan_id);
      }
    }

    // 1. Search Query Filter
    if (skuSearchQuery.trim().length > 0) {
      const q = skuSearchQuery.toLowerCase();
      result = result.filter(
        (row) =>
          row.sku_code?.toLowerCase().includes(q) ||
          row.sku_name?.toLowerCase().includes(q) ||
          row.plan_name?.toLowerCase().includes(q)
      );
    }

    // 2. SKUs Multi-select Filter
    if (selectedSkus.length > 0) {
      result = result.filter((row) => selectedSkus.includes(row.sku_code));
    }

    // 3. Stages Multi-select Filter (AND logic for query building)
    if (selectedStages.length > 0) {
      result = result.filter((row) => {
        return selectedStages.every((stage) => {
          if (stage === "closed") {
            return (
              row.is_material_issued &&
              row.is_production_complete &&
              row.is_qc_complete &&
              row.is_vinculum_updated
            );
          }
          if (stage === "pending") {
            return !row.is_material_issued && !row.is_production_complete;
          }
          switch (stage) {
            case "material_issued":
              return row.is_material_issued;
            case "production_complete":
              return row.is_production_complete;
            case "extra_material":
              return row.is_extra_material_submitted;
            case "bom_procure":
              return row.is_Bom_Apporved_Procure;
            case "bom_procure_not":
              return !row.is_Bom_Apporved_Procure;
            case "bom_tally":
              return row.is_Bom_Apporved_tally;
            case "bom_tally_not":
              return !row.is_Bom_Apporved_tally;
            case "tally_entry":
              return row.tally_production_entry;
            case "tally_entry_not":
              return !row.tally_production_entry;
            case "qc_complete":
              return row.is_qc_complete;
            case "qc_complete_not":
              return !row.is_qc_complete;
            case "vinculum":
              return row.is_vinculum_updated;
            case "vinculum_not":
              return !row.is_vinculum_updated;
            case "has_variance":
              return row.has_variance && !row.is_variance_resolved;
            case "variance_resolved":
              return row.has_variance && row.is_variance_resolved;
            default:
              return true;
          }
        });
      });
    }

    return result;
  }, [data, skuSearchQuery, selectedStages, selectedSkus]);



  // =========================================================
  // OPEN TALLY
  // =========================================================

  const openTally = (
    manifestId: number | null,
    ledgerId: number,
    sku: string
  ) => {

    console.log(
      `OPENING TALLY: SKU ${sku} | Manifest: ${manifestId}`
    );

    setSelectedTallyManifest(manifestId);
    setSelectedLedgerId(ledgerId);
    setIsTallyOpen(true);
  };

  // =========================================================
  // UI
  // =========================================================

  return (
    <div className="space-y-5">

      {/* ================================================= */}
      {/* TABS FOR PENDING / COMPLETED FLOW */}
      {/* ================================================= */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">

        <button
          onClick={() => {
            setActiveTab("pending_tickets");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "pending_tickets"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          Mfg Plan
        </button>

        <button
          onClick={() => {
            setActiveTab("batch_plan");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "batch_plan"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          Daily-Batch
        </button>

        <button
          onClick={() => {
            setActiveTab("task_pending");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "task_pending"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          Task assignment
        </button>

        <button
          onClick={() => {
            setActiveTab("pending");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "pending"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          IN-Process
        </button>
        <button
          onClick={() => {
            setActiveTab("completed");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "completed"
              ? "bg-slate-900 text-white shadow-md"
              : "text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-900"
          )}
        >
          Completed Tasks
        </button>
        
        <button
          onClick={() => {
            setActiveTab("sfg_process");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "sfg_process"
              ? "bg-amber-500 text-white shadow-md"
              : "text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900"
          )}
        >
          SFG Process
        </button>

        <button
          onClick={() => {
            setActiveTab("sfg_completed");
            setSelectedSkus([]);
            setSelectedStages([]);
            setSkuSearchQuery("");
          }}
          className={cn(
            "px-6 py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-all",
            activeTab === "sfg_completed"
              ? "bg-emerald-500 text-white shadow-md"
              : "text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900"
          )}
        >
          SFG Completed
        </button>
        
      </div>

      {activeTab === "pending_tickets" ? (
        <PendingMfgTicketList />
      ) : (
        <>
          {/* ================================================= */}
          {/* TOP FILTER BAR */}
          {/* ================================================= */}
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-[1.6rem] p-6 shadow-xl space-y-6">
        
        {/* Search & Clear Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
            <input 
              type="text"
              placeholder="Search SKU Code, Name, or Plan Name..."
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-850 rounded-xl pl-11 pr-4 py-3 text-sm text-slate-900 dark:text-white focus:border-indigo-500 outline-none transition-all"
              value={skuSearchQuery}
              onChange={(e) => setSkuSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-4">
            {selectedRowIds.length > 0 && (
              <button
                type="button"
                onClick={handleForceCompleteSelected}
                disabled={isSubmitting}
                className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs uppercase tracking-wide transition-all shadow-md active:scale-95 disabled:opacity-50 disabled:pointer-events-none flex items-center gap-2"
              >
                {isSubmitting ? "Completing..." : `Force Complete Selected (${selectedRowIds.length})`}
              </button>
            )}

            <div className="flex items-center gap-2">
              {lastAutoTransferTime && (
                <span className="text-xs text-slate-500 font-medium whitespace-nowrap">
                  Last Auto Transfer: {new Date(lastAutoTransferTime).toLocaleString()}
                </span>
              )}
              <button
                type="button"
                onClick={handleBulkAutoTransfer}
                disabled={isSubmitting || filteredData.filter(r => r.is_production_complete && !r.auto_transfer && !r.is_locked).length === 0}
                className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs uppercase tracking-wide transition-all shadow-md active:scale-95 disabled:opacity-50 disabled:pointer-events-none flex items-center gap-2 whitespace-nowrap"
              >
                Auto Transfer All Eligible
              </button>
            </div>

            <Badge className="h-10 px-4 rounded-xl bg-indigo-600 text-white font-black tracking-wide uppercase">
              {filteredData.length} SKUs
            </Badge>

            {(skuSearchQuery || selectedStages.length > 0 || selectedSkus.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setSkuSearchQuery("");
                  setSelectedStages([]);
                  setSelectedSkus([]);
                }}
                className="text-xs font-black text-red-500 hover:text-red-400 transition-colors uppercase tracking-widest flex items-center gap-1.5"
              >
                <XCircle size={14} /> Clear Filters
              </button>
            )}
          </div>
        </div>

        {/* Stage Filters (Static Badges) */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Filter size={14} className="text-indigo-500" />
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Stages (Multi-select)
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: "pending", label: "Pending" },
              { id: "material_issued", label: "Material Issued" },
              { id: "production_complete", label: "Production Complete" },
              { id: "extra_material", label: "Extra Material" },
              { id: "bom_procure", label: "BOM Procure Approved", type: "success" },
              { id: "bom_procure_not", label: "BOM Procure Pending", type: "warning" },
              { id: "bom_tally", label: "BOM Tally Approved", type: "success" },
              { id: "bom_tally_not", label: "BOM Tally Pending", type: "warning" },
              { id: "tally_entry", label: "Tally Entry Completed", type: "success" },
              { id: "tally_entry_not", label: "Tally Entry Pending", type: "warning" },
              { id: "qc_complete", label: "QC Completed", type: "success" },
              { id: "qc_complete_not", label: "QC Pending", type: "warning" },
              { id: "vinculum", label: "Vinculum Updated", type: "success" },
              { id: "vinculum_not", label: "Vinculum Pending", type: "warning" },
              { id: "has_variance", label: "Variance Detected", type: "warning" },
              { id: "variance_resolved", label: "Variance Resolved", type: "success" },
              { id: "closed", label: "Closed" },
            ].map((stage) => {
              const isSelected = selectedStages.includes(stage.id);
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => {
                    setSelectedStages(prev =>
                      prev.includes(stage.id)
                        ? prev.filter(s => s !== stage.id)
                        : [...prev, stage.id]
                    );
                  }}
                  className={cn(
                    "text-[10px] font-black uppercase tracking-wider px-3.5 py-1.5 rounded-xl border transition-all active:scale-95",
                    isSelected
                      ? stage.type === "success"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                        : stage.type === "warning"
                        ? "bg-rose-500 text-white border-rose-500 shadow-sm"
                        : "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : stage.type === "success"
                      ? "bg-emerald-50/50 dark:bg-emerald-950/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                      : stage.type === "warning"
                      ? "bg-rose-50/50 dark:bg-rose-950/10 text-rose-500 dark:text-rose-400 border-rose-100 dark:border-rose-900/30 hover:bg-rose-50 dark:hover:bg-rose-950/20"
                      : "bg-slate-50 dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-800 hover:border-slate-300 hover:text-slate-700 dark:hover:text-slate-300"
                  )}
                >
                  {stage.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Goods / SKU Filters (Scrollable Badges) */}
        {uniqueSkus.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Package size={14} className="text-indigo-500" />
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Goods / SKUs (Multi-select)
              </span>
            </div>
            <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-3 bg-slate-50 dark:bg-slate-900/40 rounded-xl border border-slate-200/50 dark:border-slate-800 custom-scrollbar">
              {uniqueSkus.map((sku) => {
                const isSelected = selectedSkus.includes(sku.code);
                return (
                  <button
                    key={sku.code}
                    type="button"
                    onClick={() => {
                      setSelectedSkus(prev =>
                        prev.includes(sku.code)
                          ? prev.filter(c => c !== sku.code)
                          : [...prev, sku.code]
                      );
                    }}
                    className={cn(
                      "text-[9px] font-bold uppercase tracking-wider px-3 py-1 rounded-lg border transition-all active:scale-95",
                      isSelected
                        ? "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white shadow-sm"
                        : "bg-white dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-850 hover:border-slate-300 hover:text-slate-700 dark:hover:text-slate-300"
                    )}
                  >
                    {sku.code} - {sku.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ================================================= */}
      {/* TABLE */}
      {/* ================================================= */}

      <div className="rounded-[1.6rem] overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl">

        <div className="overflow-x-auto">

          <Table>

            {/* ================================================= */}
            {/* HEADER */}
            {/* ================================================= */}

            <TableHeader className="bg-slate-900 dark:bg-black">

              <TableRow className="hover:bg-slate-900 border-none">

                {activeTab !== "completed" && (
                  <TableHead className="w-12 text-center text-white font-black uppercase text-[10px] tracking-widest">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-indigo-600 cursor-pointer"
                      checked={
                        filteredData.length > 0 &&
                        filteredData.every((row) => selectedRowIds.includes(row.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedRowIds(filteredData.map((row) => row.id));
                        } else {
                          setSelectedRowIds([]);
                        }
                      }}
                    />
                  </TableHead>
                )}

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest h-16">
                  Ticket
                </TableHead>

                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest">
                  Plan
                </TableHead>

                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest">
                  Daily Batch
                </TableHead>

                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest min-w-[240px]">
                  SKU
                </TableHead>

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest">
                 Batch Qty
                </TableHead>

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest">
                  Ticket Qty
                </TableHead>

                <TableHead className="text-white text-center font-black uppercase text-[10px] tracking-widest">
                  Completion Qty
                </TableHead>

                {[
                  "Auto Transfer",
                  "Material Issued",
                  "Production Com",
                  "Return Material",
                ].map((head, i) => (
                  <TableHead
                    key={i}
                    className="text-white text-center font-black uppercase text-[9px]"
                  >
                    {head}
                  </TableHead>
                ))}

                {[
                  "BOM Procure",
                  "BOM Tally",
                  "Tally Entry",
                ].map((head, i) => (
                  <TableHead
                    key={`opt-bom-${i}`}
                    className="text-white text-center font-black uppercase text-[9px]"
                  >
                    {head}
                  </TableHead>
                ))}

                {!activeTab.startsWith("sfg_") && [
                  "QC",
                  "Vinculum",
                ].map((head, i) => (
                  <TableHead
                    key={`opt-qc-${i}`}
                    className="text-white text-center font-black uppercase text-[9px]"
                  >
                    {head}
                  </TableHead>
                ))}

              </TableRow>

            </TableHeader>

            {/* ================================================= */}
            {/* BODY */}
            {/* ================================================= */}

            <TableBody>

              {filteredData.length === 0 ? (

                <TableRow>

                  <TableCell
                    colSpan={
                      activeTab.startsWith("sfg_")
                        ? 14
                        : activeTab === "completed"
                        ? 16
                        : 17
                    }
                    className="h-52 text-center"
                  >

                    <div className="flex flex-col items-center gap-4">

                      <XCircle
                        size={42}
                        className="text-slate-300"
                      />

                      <p className="text-sm font-black uppercase tracking-widest text-slate-400">
                        No Records Found
                      </p>

                    </div>

                  </TableCell>

                </TableRow>

              ) : (

                filteredData.map((row, index) => (

                  <TableRow
                    key={row.id || index}
                    className={cn(
                      "group border-b border-slate-100 dark:border-slate-900 hover:bg-indigo-50/30 transition-all",
                      index % 2 === 0
                        ? "bg-white dark:bg-slate-950"
                        : "bg-slate-50/30 dark:bg-slate-900/20"
                    )}
                  >

                    {activeTab !== "completed" && (
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-indigo-600 cursor-pointer"
                          checked={selectedRowIds.includes(row.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRowIds((prev) => [...prev, row.id]);
                            } else {
                              setSelectedRowIds((prev) => prev.filter((id) => id !== row.id));
                            }
                          }}
                        />
                      </TableCell>
                    )}

                    {/* ================================================= */}
                    {/* TICKET */}
                    {/* ================================================= */}

                    <TableCell className="text-center">

                      <Link
                        href={`/project-house/ticket/${row.ticket_id}`}
                        className="hover:underline flex flex-col group"
                      >
                        <span className="font-bold flex items-center justify-center gap-1">
                          TK-{row.ticket_id} <ExternalLink size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                        </span>
                        {row.is_locked && (
                          <span className="text-red-500 text-[10px] mt-1 bg-red-100 dark:bg-red-900/30 px-1 rounded uppercase flex items-center justify-center gap-1 mx-auto max-w-fit">
                            🔒 Locked
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 font-medium">Ticket</span>
                      </Link>

                    </TableCell>

                    {/* ================================================= */}
                    {/* PLAN */}
                    {/* ================================================= */}

                    <TableCell>

                      <Link
                        href={`/worker-task-master/Prodcution_mfg_plan/${row.plan_id}`}
                      >

                        <div className="flex flex-col">

                          <span className="text-[13px] font-black uppercase text-slate-900 dark:text-white flex items-center gap-1">

                            {row.plan_name}

                            <ExternalLink size={10} />

                          </span>

                          <span className="text-[10px] font-bold text-slate-400 uppercase">
                            Plan #{row.plan_id}
                          </span>

                        </div>

                      </Link>

                    </TableCell>

                    {/* ================================================= */}
                    {/* DAILY PLAN */}
                    {/* ================================================= */}

                    <TableCell>

                      {row.daily_plan_name ? (

                        <div className="flex flex-col">

                          <span className="text-[12px] font-black uppercase text-indigo-600">
                            {row.daily_plan_name}
                          </span>

                          <span className="text-[10px] text-slate-400 font-bold uppercase">
                            Batch #{row.daily_plan_id}
                          </span>

                        </div>

                      ) : (

                        <div className="flex items-center gap-2 text-slate-400">

                          <Clock size={14} />

                          <span className="text-[11px] font-black uppercase">
                            Waiting
                          </span>

                        </div>

                      )}

                    </TableCell>

                    {/* ================================================= */}
                    {/* SKU */}
                    {/* ================================================= */}

                    <TableCell>

                      <div className="flex items-center gap-4">

                        <div className="h-14 w-14 rounded-2xl overflow-hidden border bg-white shadow-md">

                          {row.product_image ? (

                            <img
                              src={row.product_image}
                              alt=""
                              className="h-full w-full object-cover"
                            />

                          ) : (

                            <div className="h-full w-full flex items-center justify-center">
                              <Package size={20} />
                            </div>

                          )}

                        </div>

                        <div className="flex flex-col">

                          <span className="text-[14px] font-black uppercase text-slate-900 dark:text-white">
                            {row.sku_code}
                          </span>

                          <span className="text-[11px] font-bold text-slate-500">
                            {row.sku_name}
                          </span>

                        </div>

                      </div>

                    </TableCell>

                    {/* ================================================= */}
                    {/* QTY */}
                    {/* ================================================= */}

                    <TableCell className="text-center font-black text-indigo-600 text-lg">
                      {row.qty}
                    </TableCell>

                    <TableCell className="text-center font-black text-indigo-600 text-lg">
                      {row.adjusted_batch_qty ?? "NA"}
                    </TableCell>

                    <TableCell className="text-center font-bold text-slate-700 dark:text-slate-300">
                      {row.completion_qty !== undefined && row.completion_qty !== null ? (
                        <>
                          <span className="text-base font-black text-indigo-600">{row.completion_qty}/{row.ticket_qty || 0}</span>
                          {row.completion_qty > 0 && row.completion_qty < (row.ticket_qty || 0) && (
                            <span className="text-[10px] text-amber-500 font-extrabold block uppercase tracking-wider">Partial</span>
                          )}
                          {row.completion_qty >= (row.ticket_qty || 0) && (row.ticket_qty || 0) > 0 && (
                            <span className="text-[10px] text-emerald-500 font-extrabold block uppercase tracking-wider">Completed</span>
                          )}
                        </>
                      ) : (
                        "NA"
                      )}
                    </TableCell>

                    {/* ================================================= */}
                    {/* STATUS CELLS */}
                    {/* ================================================= */}

                    <TableCell>
                      {row.auto_transfer ? (
                        <div className="flex justify-center">
                           <Badge className="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400 hover:bg-indigo-100 border-none font-black text-[10px] px-2 uppercase shadow-sm">Transferred</Badge>
                        </div>
                      ) : row.is_production_complete ? (
                        <div className="text-center text-xs text-slate-500 font-medium">Pending Transfer</div>
                      ) : (
                        <div className="text-center text-xs text-slate-400 font-medium">Pending Prod</div>
                      )}
                    </TableCell>

                    <TableCell>
                      <StatusCell value={row.is_material_issued} />
                    </TableCell>

                    <TableCell>
                      <StatusCell value={row.is_production_complete} />
                    </TableCell>

                    <TableCell>
                      <StatusCell value={row.is_extra_material_submitted} />
                    </TableCell>

                        {/* BOM PROCURE */}
                        <TableCell className="bg-indigo-50/30 dark:bg-indigo-900/10">
                          <Link href={`/worker-task-master/BomMaterialPannel/${row.id}`}>
                            <StatusCell value={row.is_Bom_Apporved_Procure} />
                          </Link>
                        </TableCell>

                        {/* BOM TALLY */}
                        <TableCell className="bg-indigo-50/30 dark:bg-indigo-900/10">
                          <Link href={`/worker-task-master/BomMaterialPannel/${row.id}`}>
                            <StatusCell value={row.is_Bom_Apporved_tally} />
                          </Link>
                        </TableCell>

                        {/* TALLY */}
                        <TableCell className="p-1">
                          <div 
                            className="cursor-pointer h-full w-full flex items-center justify-center p-2 rounded-xl transition-all"
                            onClick={() => openTally(row.manifest_id, row.id, row.sku_code)}
                          >
                            {row.has_variance && !row.tally_production_entry ? (
                              <div className={cn(
                                "flex flex-col items-center justify-center gap-1.5 w-full h-full py-1.5 px-3 rounded-xl border shadow-sm transition-all",
                                row.is_variance_resolved 
                                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/40" 
                                  : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50 hover:bg-rose-100 dark:hover:bg-rose-900/40"
                              )}>
                                {row.is_variance_resolved ? (
                                  <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-500" />
                                ) : (
                                  <AlertCircle size={16} className="text-rose-600 dark:text-rose-500 animate-pulse" />
                                )}
                                <span className={cn(
                                  "text-[8px] font-black uppercase tracking-widest",
                                  row.is_variance_resolved ? "text-emerald-600 dark:text-emerald-500" : "text-rose-600 dark:text-rose-500"
                                )}>
                                  {row.is_variance_resolved ? "Resolved" : "Variance"}
                                </span>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-1.5 w-full h-full py-1.5 px-3 rounded-xl hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 transition-all">
                                <StatusCell value={row.tally_production_entry} />
                                <span className="text-[8px] font-black uppercase tracking-widest text-indigo-500">
                                  {row.tally_production_entry ? "View" : "Entry"}
                                </span>
                              </div>
                            )}
                          </div>
                        </TableCell>

                    {!activeTab.startsWith("sfg_") && (
                      <>
                        {/* QC */}
                        <TableCell>
                          <StatusCell
                            value={row.is_qc_complete}
                            isWarning={row.completion_qty !== undefined && row.completion_qty !== null && row.completion_qty > 0 && row.completion_qty < (row.ticket_qty || 0)}
                          />
                        </TableCell>

                        {/* VINCULUM */}
                        <TableCell>
                          <StatusCell
                            value={row.is_vinculum_updated}
                            isWarning={row.completion_qty !== undefined && row.completion_qty !== null && row.completion_qty > 0 && row.completion_qty < (row.ticket_qty || 0)}
                          />
                        </TableCell>
                      </>
                    )}

                  </TableRow>

                ))

              )}

            </TableBody>

          </Table>

        </div>

      </div>
      </>
      )}

      {/* ================================================= */}
      {/* TALLY DIALOG */}
      {/* ================================================= */}

      <TallyEntryDialog
        manifestId={selectedTallyManifest}
        ledgerId={selectedLedgerId}
        isOpen={isTallyOpen}
        onClose={() => setIsTallyOpen(false)}
      />

    </div>
  );
}