"use client";

import { useState, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Save, Info, Package2, Loader2, CheckCircle2, AlertTriangle, TrendingDown } from "lucide-react";
import { toast } from "sonner";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";

export default function RawMaterialDetailPanel({ manifestId, skuData, onRefresh }) {
  // 📝 Local state for Issued and Returned quantities
  const [localChanges, setLocalChanges] = useState({});

  // 🛠️ Materials recipe from props
  const materials = useMemo(() => skuData?.materials || [], [skuData]);

  // 2. Mutation to Save quantities
  const mutation = useMutation({
    mutationFn: (payload) => ManufacturingPlanService.updateMaterialAllocation(payload),
    onSuccess: () => {
      toast.success("Inventory records updated successfully");
      setLocalChanges({});
      onRefresh(); 
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update records");
    }
  });

  const handleInputChange = (lineId: number, field: string, value: string) => {
    setLocalChanges((prev) => ({
      ...prev,
      [lineId]: {
        ...prev[lineId],
        line_id: lineId,
        [field]: parseFloat(value) || 0,
      },
    }));
  };

  const onSave = () => {
    const allocationsArray = Object.values(localChanges);
    if (allocationsArray.length === 0) return toast.info("No changes to save");

    mutation.mutate({
      manifest_id: manifestId,
      allocations: allocationsArray,
    });
  };

  // 🧮 Status logic helper
  const getStatusInfo = (required: number, actual: number) => {
    if (actual === 0) return { label: "Pending", color: "bg-slate-100 text-slate-500", icon: <Package2 size={10} /> };
    const variance = actual - required;
    if (variance > 0) return { label: "Excess", color: "bg-amber-100 text-amber-600 border-amber-200", icon: <AlertTriangle size={10} /> };
    if (variance < 0) return { label: "Optimized", color: "bg-blue-100 text-blue-600 border-blue-200", icon: <TrendingDown size={10} /> };
    return { label: "Matched", color: "bg-emerald-100 text-emerald-600 border-emerald-200", icon: <CheckCircle2 size={10} /> };
  };

  return (
    <div className="flex flex-col h-full bg-white animate-in fade-in duration-500">
      {/* 🟦 SKU HEADER */}
      <div className="p-8 border-b bg-slate-50/50 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <div className="h-20 w-20 rounded-[2rem] border-4 border-white shadow-xl overflow-hidden bg-white">
            <img
              src={skuData?.product_image || "/placeholder.png"}
              className="h-full w-full object-cover"
              alt={skuData?.product_name}
            />
          </div>
          <div className="space-y-1 text-left">
            <div className="flex items-center gap-2">
              <Badge className="bg-indigo-600 text-[9px] font-black uppercase tracking-tighter">Manifest #{manifestId}</Badge>
              <span className="text-[10px] font-mono font-bold text-indigo-500 uppercase">{skuData?.product_sku}</span>
            </div>
            <h2 className="text-xl font-black text-slate-800 uppercase italic tracking-tight leading-none">
              {skuData?.product_name}
            </h2>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              Planned Qty: <span className="text-slate-900">{skuData?.planned_qty} Units</span>
            </p>
          </div>
        </div>
      </div>

      {/* 📋 MATERIAL TABLE */}
      <div className="flex-1 overflow-auto p-4">
        <Table>
          <TableHeader>
            <TableRow className="border-none hover:bg-transparent">
              <TableHead className="text-[10px] font-black uppercase text-slate-400">Component</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">Req. Qty</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-indigo-500">Issued</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-rose-500">Returned</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-900 bg-slate-50/80">Actual Cons.</TableHead>
              <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {materials.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-64 text-center">
                  <div className="flex flex-col items-center gap-2 text-slate-300">
                    <Package2 size={40} strokeWidth={1} />
                    <p className="text-[10px] font-black uppercase tracking-widest">No materials found</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              materials.map((mat: any) => {
                // Calculate "Live" math based on user typing
                const liveIssued = localChanges[mat.line_id]?.issued_qty ?? mat.issued;
                const liveReturned = localChanges[mat.line_id]?.returned_qty ?? mat.returned;
                const actual = liveIssued - liveReturned;
                const variance = actual - mat.required;
                const status = getStatusInfo(mat.required, actual);

                return (
                  <TableRow key={mat.line_id} className="border-slate-50 hover:bg-slate-50/50 transition-colors group">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl border bg-white overflow-hidden shrink-0 group-hover:scale-105 transition-transform">
                          <img src={mat.component_image || "/placeholder.png"} className="h-full w-full object-cover" />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-bold text-slate-700 line-clamp-1">{mat.component_name}</span>
                          <span className="text-[9px] font-mono text-slate-400 font-bold uppercase">{mat.component_sku}</span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="text-center">
                      <div className="flex flex-col">
                        <span className="text-xs font-black text-slate-400">{mat.required}</span>
                        <span className="text-[8px] font-bold text-slate-300 uppercase">{mat.uom}</span>
                      </div>
                    </TableCell>

                    <TableCell>
                      <Input
                        type="number"
                        placeholder={mat.issued?.toString() || "0"}
                        className="h-9 w-20 mx-auto text-center font-black bg-indigo-50/30 border-indigo-100 focus:ring-indigo-500 rounded-lg text-xs"
                        onChange={(e) => handleInputChange(mat.line_id, 'issued_qty', e.target.value)}
                      />
                    </TableCell>

                    <TableCell>
                      <Input
                        type="number"
                        placeholder={mat.returned?.toString() || "0"}
                        className="h-9 w-20 mx-auto text-center font-black bg-rose-50/30 border-rose-100 focus:ring-rose-500 rounded-lg text-xs"
                        onChange={(e) => handleInputChange(mat.line_id, 'returned_qty', e.target.value)}
                      />
                    </TableCell>

                    <TableCell className="text-center bg-slate-50/50">
                      <div className="flex flex-col items-center">
                        <span className={`text-sm font-black ${variance > 0 ? "text-amber-600" : "text-slate-900"}`}>
                          {actual.toFixed(2)}
                        </span>
                        <div className="flex items-center gap-1">
                            <span className={`text-[10px] font-bold uppercase ${variance > 0 ? "text-amber-900" : "text-slate-500"}`}>
                                {variance === 0 ? "Perfect" : variance > 0 ? `+${variance.toFixed(2)} Var` : `${variance.toFixed(2)} Var`}
                            </span>
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="text-center">
                      <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border ${status.color}`}>
                        {status.icon}
                        <span className="text-[9px] font-black uppercase tracking-tighter">{status.label}</span>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* 💾 FOOTER ACTIONS */}
      <div className="p-6 border-t flex justify-between items-center bg-white sticky bottom-0">
        <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
          <div className="h-8 w-8 rounded-full bg-amber-100 flex items-center justify-center text-amber-600">
             <Info size={16} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase text-slate-700 leading-none">Wastage Analysis</p>
            <p className="text-[9px] font-medium text-slate-400 uppercase tracking-tight">Variance is auto-calculated based on Issued vs Returned.</p>
          </div>
        </div>

        <Button
          onClick={onSave}
          disabled={mutation.isPending}
          className="bg-slate-900 hover:bg-indigo-600 text-white font-black uppercase text-[10px] tracking-[0.2em] px-12 h-14 rounded-[1.5rem] shadow-2xl transition-all active:scale-95 disabled:opacity-50"
        >
          {mutation.isPending ? <Loader2 className="animate-spin mr-2" /> : <Save className="mr-2 h-4 w-4" />}
          Update Manifest Records
        </Button>
      </div>
    </div>
  );
}