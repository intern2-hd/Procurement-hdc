"use client";

import React, { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Factory, Loader2, ShieldAlert, ClipboardCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Input } from "@/components/ui/input";
import TallyEntryDialog from "./TallyMfgSkuEntryDialog";

interface SfgProcessTableProps {
  data: any[];
  refetch?: () => void;
}

const StatusCell = ({ value }: { value: any }) => {
  return value ? (
    <div className="flex justify-center">
      <div className="bg-emerald-600 rounded-md p-1 shadow-md">
        <CheckCircle2 className="h-4 w-4 text-white" strokeWidth={3} />
      </div>
    </div>
  ) : (
    <div className="flex justify-center">
      <div className="h-6 w-6 rounded-md border-2 border-slate-300 dark:border-slate-700" />
    </div>
  );
};

export default function SfgProcessTable({ data, refetch }: SfgProcessTableProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dailyPlanName, setDailyPlanName] = useState("");
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);
  const [customBatchQtys, setCustomBatchQtys] = useState<Record<string, number>>({});

  // Tally dialog state
  const [tallyManifestId, setTallyManifestId] = useState<number | null>(null);
  const [tallyLedgerId, setTallyLedgerId] = useState<number | null>(null);
  const [isTallyOpen, setIsTallyOpen] = useState(false);

  const openTallyDialog = (manifestId: number | null, ledgerId: number) => {
    setTallyManifestId(manifestId);
    setTallyLedgerId(ledgerId);
    setIsTallyOpen(true);
  };

  // Count rows needing tally (production done but tally not yet submitted)
  const tallyPendingCount = data.filter(
    (row) => row.is_production_complete && !row.tally_production_entry
  ).length;

  const handleCreateDailyBatch = async () => {
    if (selectedIds.length === 0) {
      toast.error("Select at least one SFG");
      return;
    }
    if (!dailyPlanName.trim()) {
      toast.error("Please enter a name for this Daily Plan");
      return;
    }

    try {
      setIsCreatingBatch(true);
      
      const selectedItems = data.filter(d => selectedIds.includes(d.id));
      const plansMap = new Map<number, any[]>();
      
      selectedItems.forEach(item => {
        if (!plansMap.has(item.plan_id)) {
          plansMap.set(item.plan_id, []);
        }
        plansMap.get(item.plan_id)!.push({
          sku_id: item.sku_id,
          batch_qty: customBatchQtys[item.id] !== undefined ? customBatchQtys[item.id] : item.qty
        });
      });

      for (const [planId, items] of Array.from(plansMap.entries())) {
        await ManufacturingPlanService.createDailyBatch({
          plan_id: planId,
          daily_plan_name: dailyPlanName,
          batch_type: "SFG",
          items: items
        });
      }

      toast.success("SFG Batch(es) Created!");
      setSelectedIds([]);
      setDailyPlanName("");
      setCustomBatchQtys({});
      if (refetch) refetch();
    } catch (error: any) {
      toast.error(error.message || "Failed to create SFG batch");
    } finally {
      setIsCreatingBatch(false);
    }
  };

  return (
    <div className="space-y-4">

      {/* ── Tally Pending Warning Banner ── */}
      {tallyPendingCount > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3.5">
          <div className="p-2 bg-amber-100 rounded-xl shrink-0">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 mb-0.5">
              Tally Entry Required
            </p>
            <p className="text-xs font-semibold text-amber-600 leading-relaxed">
              <span className="font-black text-amber-800">{tallyPendingCount} SFG batch{tallyPendingCount > 1 ? "es have" : " has"} completed production</span> but Tally Entry is still pending.
              Submit tally to unlock the parent FG batch.
            </p>
          </div>
          <Badge className="bg-amber-500 text-white hover:bg-amber-500 border-none font-black text-sm px-3 py-1 shrink-0">
            {tallyPendingCount}
          </Badge>
        </div>
      )}

      {/* ── Batch Creation Bar ── */}
      <div className="bg-slate-50 dark:bg-slate-900/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
            <Factory className="h-5 w-5 text-indigo-600" />
          </div>
          <div>
            <h3 className="font-black text-sm text-slate-900 dark:text-white uppercase tracking-wider">SFG Batch Creation</h3>
            <p className="text-xs text-slate-500 font-semibold">{selectedIds.length} Sub-Assemblies Selected</p>
          </div>
        </div>

        <div className="flex items-center gap-4 w-full md:w-auto">
          <Input 
            placeholder="Daily Plan Name (e.g. Day 1)" 
            value={dailyPlanName}
            onChange={(e) => setDailyPlanName(e.target.value)}
            className="w-full md:w-64 border-slate-300 font-bold"
          />
          <button
            onClick={handleCreateDailyBatch}
            disabled={selectedIds.length === 0 || isCreatingBatch}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-6 py-2 rounded-lg font-black text-xs uppercase tracking-widest whitespace-nowrap transition-all shadow-md active:scale-95 flex items-center gap-2"
          >
            {isCreatingBatch ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isCreatingBatch ? "Creating..." : "Assign to Batch"}
          </button>
        </div>
      </div>

      {/* ── Table ── */}
      <div className="rounded-[1.6rem] overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-900 dark:bg-black">
              <TableRow className="hover:bg-slate-900 border-none">
                <TableHead className="w-12 text-center text-white">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded cursor-pointer accent-indigo-600"
                    checked={data.length > 0 && selectedIds.length === data.length}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(data.map(d => d.id));
                      else setSelectedIds([]);
                    }}
                  />
                </TableHead>
                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest h-16">Plan</TableHead>
                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest">Parent FG</TableHead>
                <TableHead className="text-white font-black uppercase text-[10px] tracking-widest bg-indigo-950/30">SFG Component</TableHead>
                <TableHead className="text-center text-white font-black uppercase text-[10px] tracking-widest bg-indigo-950/30">Req Qty</TableHead>
                <TableHead className="text-center text-white font-black uppercase text-[10px] tracking-widest bg-indigo-950/30">Batch Qty</TableHead>
                <TableHead className="text-center text-white font-black uppercase text-[10px] tracking-widest">RM Issued</TableHead>
                <TableHead className="text-center text-white font-black uppercase text-[10px] tracking-widest">Extra RM</TableHead>
                <TableHead className="text-center text-white font-black uppercase text-[10px] tracking-widest">Prod Complete</TableHead>
                {/* NEW: Tally Entry column */}
                <TableHead className="text-center text-white font-black uppercase text-[10px] tracking-widest bg-amber-900/30">Tally Entry</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => {
                const isSelected = selectedIds.includes(row.id);
                const needsTally = row.is_production_complete && !row.tally_production_entry;
                return (
                  <TableRow 
                    key={row.id} 
                    className={cn(
                      "transition-colors", 
                      isSelected ? "bg-indigo-50/50 dark:bg-indigo-900/10" : "hover:bg-slate-50 dark:hover:bg-slate-900/50",
                      needsTally ? "bg-amber-50/30 dark:bg-amber-900/5" : ""
                    )}
                  >
                    <TableCell className="text-center">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded cursor-pointer accent-indigo-600"
                        checked={isSelected}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedIds(p => [...p, row.id]);
                          else setSelectedIds(p => p.filter(id => id !== row.id));
                        }}
                      />
                    </TableCell>
                    <TableCell className="font-bold text-xs">
                      {row.plan_name}
                      <div className="text-[10px] text-slate-400 font-medium tracking-wide">ID: {row.plan_id}</div>
                    </TableCell>
                    <TableCell>
                      <div className="font-black text-sm text-slate-700 dark:text-slate-200">
                        {row.parent_sku_code}
                      </div>
                    </TableCell>
                    <TableCell className="bg-indigo-50/30 dark:bg-indigo-950/20">
                      <div className="font-black text-sm text-indigo-700 dark:text-indigo-400">
                        {row.sku_code}
                      </div>
                      <div className="text-xs text-slate-500 max-w-[200px] truncate">{row.sku_name}</div>
                    </TableCell>
                    <TableCell className="text-center bg-indigo-50/30 dark:bg-indigo-950/20 font-black text-lg text-slate-700 dark:text-white">
                      {row.qty}
                    </TableCell>
                    <TableCell className="bg-indigo-50/30 dark:bg-indigo-950/20">
                      <Input
                        type="number"
                        min="1"
                        placeholder={row.qty.toString()}
                        value={customBatchQtys[row.id] || ""}
                        onChange={(e) => {
                          const val = e.target.value ? parseInt(e.target.value) : undefined;
                          if (val !== undefined) {
                            setCustomBatchQtys(prev => ({ ...prev, [row.id]: val }));
                          } else {
                            const newQtys = { ...customBatchQtys };
                            delete newQtys[row.id];
                            setCustomBatchQtys(newQtys);
                          }
                        }}
                        className="w-20 mx-auto text-center font-bold h-8 border-slate-300"
                      />
                    </TableCell>
                    <TableCell><StatusCell value={row.is_material_issued} /></TableCell>
                    <TableCell><StatusCell value={row.is_extra_material_submitted} /></TableCell>
                    <TableCell><StatusCell value={row.is_production_complete} /></TableCell>

                    {/* Tally Entry cell */}
                    <TableCell className="text-center bg-amber-50/20 dark:bg-amber-900/5">
                      {row.tally_production_entry ? (
                        // Tally done
                        <div className="flex flex-col items-center gap-1">
                          <div className="bg-emerald-600 rounded-md p-1 shadow-md">
                            <CheckCircle2 className="h-4 w-4 text-white" strokeWidth={3} />
                          </div>
                          <span className="text-[8px] font-black uppercase text-emerald-600 tracking-wider">Done</span>
                        </div>
                      ) : row.is_production_complete ? (
                        // Production done, tally pending → show pulsing button
                        <button
                          onClick={() => openTallyDialog(row.manifest_id, row.id)}
                          className="flex flex-col items-center gap-1 group"
                          title="Submit Tally Entry"
                        >
                          <div className="bg-amber-500 animate-pulse rounded-md p-1 shadow-md group-hover:bg-amber-600 transition-colors">
                            <ClipboardCheck className="h-4 w-4 text-white" strokeWidth={3} />
                          </div>
                          <span className="text-[8px] font-black uppercase text-amber-600 tracking-wider group-hover:text-amber-700">
                            Enter
                          </span>
                        </button>
                      ) : (
                        // Not yet produced
                        <div className="flex justify-center">
                          <div className="h-6 w-6 rounded-md border-2 border-slate-200 dark:border-slate-700" />
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-12 text-slate-500 font-semibold text-sm">
                    No Sub-Assemblies found for active plans.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* ── Tally Entry Dialog ── */}
      <TallyEntryDialog
        manifestId={tallyManifestId}
        ledgerId={tallyLedgerId}
        isOpen={isTallyOpen}
        onClose={() => {
          setIsTallyOpen(false);
          if (refetch) refetch();
        }}
      />
    </div>
  );
}
