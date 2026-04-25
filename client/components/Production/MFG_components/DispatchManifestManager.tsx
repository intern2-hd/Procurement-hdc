"use client";

import { useState, useEffect, useMemo } from "react"; // Added useMemo
import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { 
  ChevronRight, 
  Package2, 
  Loader2, 
  CheckCircle2, 
  Box,
  LayoutList,
  Search, // Added Search icon
  X // Added X icon
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input"; // Ensure you have Input from UI components
import RawMaterialDetailPanel from "./RawMaterialDetailPanel";
import { Button } from "@/components/ui/button";

export default function DispatchManifestManager({ dispatchId, dispatchNo, onRefresh }) {
  const [activeManifestId, setActiveManifestId] = useState<number | null>(null);
  
  // 🚀 1. NEW SEARCH STATE
  const [skuSearchQuery, setSkuSearchQuery] = useState("");

  const { data: res, isLoading, refetch } = useQuery({
    queryKey: ["dispatch-details", dispatchId],
    queryFn: () => ManufacturingPlanService.getDispatchDetails(dispatchId),
    enabled: !!dispatchId,
  });

  const manifestItems = res?.data?.manifest_items || res?.manifest_items || [];

  // 🚀 2. FILTERED SKUs LOGIC
  const filteredManifestItems = useMemo(() => {
    if (!skuSearchQuery.trim()) return manifestItems;
    const query = skuSearchQuery.toLowerCase();
    return manifestItems.filter((item: any) => 
      item.product_sku?.toLowerCase().includes(query) || 
      item.product_name?.toLowerCase().includes(query)
    );
  }, [manifestItems, skuSearchQuery]);

  // AUTO-SELECT: Pick the first item from the *filtered* list if nothing is active
  useEffect(() => {
    if (filteredManifestItems.length > 0 && !activeManifestId) {
      setActiveManifestId(filteredManifestItems[0].manifest_id);
    }
  }, [filteredManifestItems, activeManifestId]);

  const activeSku = manifestItems.find((m: any) => m.manifest_id === activeManifestId);

  if (isLoading) return (
    <div className="flex h-[600px] items-center justify-center bg-white rounded-[3rem] border shadow-inner">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="animate-spin text-indigo-600 h-12 w-12" />
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em]">Syncing SKU Manifest...</p>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* 📂 LEFT: SKU SELECTION (Level 2) */}
      <div className="w-full lg:w-[450px] space-y-4">
        
        {/* HEADER & SEARCH BOX */}
        <div className="bg-white rounded-[2.5rem] border shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b bg-slate-50/50">
              <div className="flex items-center gap-2">
                  <LayoutList size={16} className="text-indigo-500" />
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-700">
                      Dispatch SKUs
                  </h3>
              </div>
              <Badge className="bg-white text-indigo-600 border border-indigo-100 font-bold text-[10px]">
                  {filteredManifestItems.length} found
              </Badge>
          </div>
          
          {/* 🚀 3. SEARCH INPUT INTERFACE */}
          <div className="p-3">
            <div className="relative group">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" size={16} />
              <Input 
                placeholder="Search SKU or Product name..."
                value={skuSearchQuery}
                onChange={(e) => setSkuSearchQuery(e.target.value)}
                className="pl-11 h-12 bg-slate-100 border-none rounded-2xl font-bold text-slate-700 focus-visible:ring-2 focus-visible:ring-indigo-500 shadow-inner"
              />
              {skuSearchQuery && (
                <button 
                  onClick={() => setSkuSearchQuery("")}
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-200 rounded-full text-slate-400"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
          {filteredManifestItems.length === 0 ? (
             <div className="p-20 text-center space-y-4">
                <Search size={40} className="mx-auto text-slate-200" />
                <p className="text-slate-400 font-bold uppercase text-[10px] tracking-widest">
                  No matching SKUs
                </p>
                <Button variant="ghost" size="sm" onClick={() => setSkuSearchQuery("")} className="text-indigo-600 font-black text-[10px]">CLEAR SEARCH</Button>
             </div>
          ) : (
            filteredManifestItems.map((item: any) => (
              <button
                key={item.manifest_id}
                onClick={() => setActiveManifestId(item.manifest_id)}
                className={`group flex items-center justify-between p-6 rounded-[2.5rem] border-2 transition-all duration-300
                  ${activeManifestId === item.manifest_id 
                    ? "bg-slate-900 border-indigo-600 shadow-2xl scale-[1.02] -translate-y-1" 
                    : "bg-white border-white hover:border-slate-200"
                  }`}
              >
                <div className="flex items-center gap-5 text-left">
                  <div className="relative shrink-0">
                    <img src={item.product_image || "/placeholder.png"} className="h-14 w-14 object-cover rounded-2xl border-2 border-slate-50 shadow-sm" />
                    {item.status === 'issued_completed' && (
                      <div className="absolute -top-2 -right-2 bg-emerald-500 rounded-full p-1 border-2 border-white">
                        <CheckCircle2 size={12} className="text-white" />
                      </div>
                    )}
                  </div>
                  
                  <div className="overflow-hidden">
                    <span className={`text-[12px] font-black font-mono tracking-tighter ${activeManifestId === item.manifest_id ? "text-indigo-400" : "text-indigo-600"}`}>
                      {item.product_sku}
                    </span>
                    <h4 className={`text-sm font-black uppercase tracking-tight truncate max-w-[180px] ${activeManifestId === item.manifest_id ? "text-white" : "text-slate-800"}`}>
                      {item.product_name}
                    </h4>
                    <div className="flex items-center gap-3 mt-1">
                        <Badge variant="outline" className={`text-[8px] font-black uppercase px-2 py-0 ${activeManifestId === item.manifest_id ? "border-slate-700 text-slate-400" : "border-slate-100 text-slate-400"}`}>
                            {item.status?.replace('_', ' ')}
                        </Badge>
                        <div className="flex items-center gap-1">
                          <Box size={10} className={activeManifestId === item.manifest_id ? "text-slate-500" : "text-slate-300"} />
                          <p className={`text-[10px] font-bold uppercase ${activeManifestId === item.manifest_id ? "text-slate-400" : "text-slate-500"}`}>
                            {item.planned_qty} U
                          </p>
                        </div>
                    </div>
                  </div>
                </div>
                
                <ChevronRight className={`h-5 w-5 shrink-0 transition-transform ${activeManifestId === item.manifest_id ? "text-white translate-x-1" : "text-slate-200"}`} />
              </button>
            ))
          )}
        </div>
      </div>

      {/* 🚀 RIGHT: RAW MATERIAL INPUTS (Level 3) */}
      <div className="flex-1 min-h-[750px] bg-white rounded-[3.5rem] border shadow-2xl overflow-hidden relative">
        {activeManifestId && activeSku ? (
          <RawMaterialDetailPanel 
            key={activeManifestId}
            manifestId={activeManifestId}
            skuData={activeSku}
            onRefresh={() => {
                refetch();
                onRefresh();
            }} 
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center p-20 space-y-6">
             <div className="bg-slate-50 p-12 rounded-[3rem] border border-dashed border-slate-200">
                <Package2 className="h-20 w-20 text-slate-200" />
             </div>
             <div className="space-y-2">
                <p className="text-slate-400 font-black uppercase tracking-[0.4em] text-xs">Workspace Empty</p>
                <p className="text-slate-300 text-sm font-medium">Select a SKU from the manifest to allocate raw materials.</p>
             </div>
          </div>
        )}
      </div>
    </div>
  );
}