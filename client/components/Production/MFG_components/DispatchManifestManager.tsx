"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { 
  ChevronRight, 
  Package2, 
  Loader2, 
  CheckCircle2, 
  Box,
  LayoutList
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import RawMaterialDetailPanel from "./RawMaterialDetailPanel";

export default function DispatchManifestManager({ dispatchId, dispatchNo, onRefresh }) {
  // activeManifestId tracks which SKU (Headband) is currently selected
  const [activeManifestId, setActiveManifestId] = useState<number | null>(null);

  // 🛰️ Fetch Level 2 (Manifest) and nested Level 3 (Materials)
  const { data: res, isLoading, refetch } = useQuery({
    queryKey: ["dispatch-details", dispatchId],
    queryFn: () => ManufacturingPlanService.getDispatchDetails(dispatchId),
    enabled: !!dispatchId,
  });

  // 🛠️ Updated Data Extraction to ensure manifestItems is populated
  const manifestItems = res?.data?.manifest_items || res?.manifest_items || [];

  // 🚀 AUTO-SELECT: When data loads, automatically pick the first SKU so the screen isn't empty
  useEffect(() => {
    if (manifestItems.length > 0 && !activeManifestId) {
      setActiveManifestId(manifestItems[0].manifest_id);
    }
  }, [manifestItems, activeManifestId]);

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
        <div className="flex items-center justify-between px-6 py-4 bg-white rounded-[2.5rem] border shadow-sm">
            <div className="flex items-center gap-2">
                <LayoutList size={16} className="text-indigo-500" />
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-700">
                    SKUs in Dispatch
                </h3>
            </div>
            <Badge className="bg-slate-100 text-slate-500 border-none font-bold text-[10px]">
                {manifestItems.length} Items
            </Badge>
        </div>

        <div className="grid gap-3 max-h-[700px] overflow-y-auto pr-2 custom-scrollbar">
          {manifestItems.length === 0 ? (
             <div className="p-10 text-center text-slate-400 font-bold uppercase text-[10px]">
                No SKUs found in this manifest.
             </div>
          ) : (
            manifestItems.map((item: any) => (
              <button
                key={item.manifest_id}
                onClick={() => setActiveManifestId(item.manifest_id)}
                className={`group flex items-center justify-between p-6 rounded-[2.5rem] border-2 transition-all duration-300
                  ${activeManifestId === item.manifest_id 
                    ? "bg-slate-900 border-indigo-600 shadow-2xl scale-[1.02] -translate-y-1" 
                    : "bg-white border-white hover:border-slate-200"
                  }`}
              >
                <div className="flex items-center gap-5">
                  <div className="relative">
                    <img src={item.product_image || "/placeholder.png"} className="h-14 w-14 object-cover rounded-2xl border-2 border-slate-50 shadow-sm" />
                    {item.status === 'completed' && (
                      <div className="absolute -top-2 -right-2 bg-emerald-500 rounded-full p-1 border-2 border-white">
                        <CheckCircle2 size={12} className="text-white" />
                      </div>
                    )}
                  </div>
                  
                  <div className="text-left overflow-hidden">
                    <span className={`text-[10px] font-black font-mono tracking-tighter ${activeManifestId === item.manifest_id ? "text-indigo-400" : "text-indigo-600"}`}>
                      {item.product_sku}
                    </span>
                    <h4 className={`text-base font-black uppercase tracking-tight truncate max-w-[180px] ${activeManifestId === item.manifest_id ? "text-white" : "text-slate-800"}`}>
                      {item.product_name}
                    </h4>
                    <div className="flex items-center gap-2 mt-1">
                      <Box size={10} className={activeManifestId === item.manifest_id ? "text-slate-500" : "text-slate-300"} />
                      <p className={`text-[10px] font-bold uppercase ${activeManifestId === item.manifest_id ? "text-slate-400" : "text-slate-500"}`}>
                          Planned: <span className={activeManifestId === item.manifest_id ? "text-white" : "text-slate-900"}>{item.planned_qty} Units</span>
                      </p>
                    </div>
                  </div>
                </div>
                
                <ChevronRight className={`h-6 w-6 transition-transform ${activeManifestId === item.manifest_id ? "text-white translate-x-2" : "text-slate-200"}`} />
              </button>
            ))
          )}
        </div>
      </div>

      {/* 🚀 RIGHT: RAW MATERIAL INPUTS (Level 3) */}
      <div className="flex-1 min-h-[750px] bg-white rounded-[3.5rem] border shadow-2xl overflow-hidden relative">
        {activeManifestId && activeSku ? (
          <RawMaterialDetailPanel 
            key={activeManifestId} // Important: Forces fresh table state when switching SKUs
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
                <p className="text-slate-400 font-black uppercase tracking-[0.4em] text-xs">
                    Workspace Empty
                </p>
                <p className="text-slate-300 text-sm font-medium">
                    Select a SKU from the manifest to allocate raw materials.
                </p>
             </div>
          </div>
        )}
      </div>
    </div>
  );
}