"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  FolderKanban, 
  ChevronRight, 
  Layers, 
  ArrowLeft, 
  Clock, 
  RefreshCcw,
  Search,
  LayoutGrid
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import DispatchManifestManager from "../MFG_components/DispatchManifestManager"; 

import useStore from "@/stores/authStore";

export default function RmAllocatorPage() {
  const [selectedDispatch, setSelectedDispatch] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("active");
  const selectedLocation = useStore((state) => state.selectedLocation);

  // 🛰️ Fetching Manifests
  const { data: dispatchRes, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["production-dispatches", selectedLocation],
    queryFn: () => ManufacturingPlanService.DailyBatchList(selectedLocation || undefined),
  });

  const dispatches = Array.isArray(dispatchRes) ? dispatchRes : dispatchRes?.data || [];
  
  console.log("RawIssueAllocatorList - selectedLocation:", selectedLocation);
  console.log("RawIssueAllocatorList - dispatchRes:", dispatchRes);
  console.log("RawIssueAllocatorList - dispatches:", dispatches);

  // 🔍 GLOBAL FILTER LOGIC (Tabs + SKU/Name/ID)
  const filteredDispatches = useMemo(() => {
    return dispatches.filter((d: any) => {
      // 1. Tab Filtering (Active vs Completed vs Rework vs Repair)
      const bType = d.batch_type?.toLowerCase() || "normal";
      const isCompleted = d.status?.toLowerCase() === "closed" || d.status?.toLowerCase() === "completed";
      
      let matchesTab = false;
      if (activeTab === "active") {
        matchesTab = !isCompleted && bType === "normal";
      } else if (activeTab === "completed") {
        matchesTab = isCompleted && bType === "normal";
      } else if (activeTab === "rework") {
        matchesTab = bType === "rework";
      } else if (activeTab === "sfg") {
        matchesTab = bType === "sfg" || bType === "SFG";
      } else if (activeTab === "repair") {
        matchesTab = bType === "repair & maintance";
      }

      if (!matchesTab) return false;

      // 2. Global Search Logic
      const query = searchQuery.toLowerCase();
      if (!query) return true;

      // Search in Manifest Header
      const matchesHeader = 
        d.dispatch_no?.toLowerCase().includes(query) || 
        d.plan_name?.toLowerCase().includes(query) ||
        d.id?.toString().includes(query);

      // ✅ Search in the SKU list we just added to the Backend
      const matchesSku = d.manifest_skus?.some((sku: string) => 
        sku.toLowerCase().includes(query)
      );
      
      const matchesSkuName = d.manifest_sku_names?.some((name: string) => 
        name?.toLowerCase().includes(query)
      );

      return matchesHeader || matchesSku || matchesSkuName;
    });
  }, [dispatches, searchQuery, activeTab]);

  if (isLoading) return (
    <div className="h-screen flex flex-col items-center justify-center space-y-4 bg-slate-50">
      <div className="h-12 w-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      <p className="font-black text-slate-400 uppercase tracking-widest animate-pulse">Initializing Repository...</p>
    </div>
  );

  if (selectedDispatch) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-10 space-y-10 animate-in fade-in zoom-in-95 duration-300">
        <header className="flex items-center justify-between bg-white p-5 rounded-[2.5rem] border shadow-sm">
            <Button 
              variant="ghost" 
              onClick={() => setSelectedDispatch(null)} 
              className="gap-2 text-slate-500 hover:bg-slate-100 rounded-2xl px-6 font-bold"
            >
                <ArrowLeft size={18} /> Exit Folder
            </Button>
            <div className="flex items-center gap-4">
              <h2 className="font-black text-slate-800 uppercase italic tracking-tight text-lg">Daily plan No:</h2>
              <Badge className="bg-indigo-600 uppercase font-mono tracking-tighter px-4 py-1.5 rounded-full text-[10px]">
                {selectedDispatch.id}
              </Badge>
              <h2 className="font-black text-slate-800 uppercase italic tracking-tight text-lg">
                {selectedDispatch.plan_name}
              </h2>
            </div>
            <div className="w-[120px]" />
        </header>
        
        <DispatchManifestManager 
            dispatchId={selectedDispatch.id} 
            dispatchNo={selectedDispatch.dispatch_no}
            onRefresh={refetch} 
        />
      </div>
    );
  }

  return (
    <div className="p-8 max-w-[1600px] mx-auto space-y-10 min-h-screen bg-slate-50/30">
      {/* 🏙️ HEADER SECTION */}
      <div className="flex flex-col 2xl:flex-row 2xl:items-end justify-between gap-8 border-b pb-10">
        <div className="space-y-3 shrink-0">
          <div className="flex items-center gap-2 text-indigo-600 font-bold text-xs uppercase tracking-[0.3em]">
            <Clock size={14} />
            <span>Inventory Command Center</span>
          </div>
          <h1 className="text-6xl font-black tracking-tighter text-slate-900 uppercase italic leading-none">
            Material Room
          </h1>
        </div>
        
        <div className="flex flex-col xl:flex-row items-start xl:items-center gap-6 w-full 2xl:w-auto overflow-hidden">
          {/* 📑 TAB SEPARATION */}
          <Tabs defaultValue="active" onValueChange={setActiveTab} className="bg-slate-200/50 p-1.5 rounded-2xl max-w-full overflow-x-auto custom-scrollbar">
            <TabsList className="bg-transparent gap-1 w-max">
              <TabsTrigger value="active" className="rounded-xl font-black uppercase text-[10px] px-6 data-[state=active]:bg-white data-[state=active]:text-indigo-600 shadow-none h-10">
                Active
              </TabsTrigger>
              <TabsTrigger value="completed" className="rounded-xl font-black uppercase text-[10px] px-6 data-[state=active]:bg-white data-[state=active]:text-indigo-600 shadow-none h-10">
                Completed
              </TabsTrigger>
              <TabsTrigger value="rework" className="rounded-xl font-black uppercase text-[10px] px-6 data-[state=active]:bg-white data-[state=active]:text-indigo-600 shadow-none h-10">
                QC Rework
              </TabsTrigger>
              <TabsTrigger value="sfg" className="rounded-xl font-black uppercase text-[10px] px-6 data-[state=active]:bg-white data-[state=active]:text-indigo-600 shadow-none h-10">
                SFG Process
              </TabsTrigger>
              <TabsTrigger value="repair" className="rounded-xl font-black uppercase text-[10px] px-6 data-[state=active]:bg-white data-[state=active]:text-indigo-600 shadow-none h-10">
                Repair & Maint.
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-col sm:flex-row items-center gap-4 w-full xl:w-auto shrink-0">
            <div className="relative w-full sm:w-96">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <Input 
                    placeholder="Search SKU or Plan Name..." 
                    className="pl-12 h-14 rounded-2xl border-none shadow-sm bg-white font-bold w-full"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                />
            </div>
            <Button 
                onClick={() => refetch()} 
                disabled={isRefetching}
                className="rounded-2xl h-14 px-8 bg-slate-900 hover:bg-indigo-600 text-white font-black transition-all shadow-lg active:scale-95 w-full sm:w-auto shrink-0"
            >
                <RefreshCcw className={`mr-2 h-4 w-4 ${isRefetching ? 'animate-spin' : ''}`} />
                {isRefetching ? "Syncing..." : "Sync DB"}
            </Button>
          </div>
        </div>
      </div>

      {/* 🗄️ GRID VIEW */}
      {filteredDispatches.length === 0 ? (
        <div className="p-40 border-4 border-dashed rounded-[4rem] text-center space-y-6 bg-white/40">
            <LayoutGrid className="mx-auto h-20 w-20 text-slate-200" />
            <p className="text-slate-400 font-black uppercase tracking-widest text-lg">No Manifests Found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-8">
          {filteredDispatches.map((dispatch: any) => (
            <Card 
              key={dispatch.id}
              onClick={() => setSelectedDispatch(dispatch)}
              className="group relative cursor-pointer overflow-hidden border-2 border-slate-100 rounded-[3.5rem] bg-white transition-all duration-500 hover:border-indigo-500 hover:shadow-2xl hover:-translate-y-3"
            >
              <CardContent className="p-8">
                <div className="flex justify-between items-start mb-14">
                  <div className={`h-16 w-16 rounded-[1.8rem] flex items-center justify-center transition-all duration-500 
                    ${dispatch.status === 'draft' ? 'bg-amber-50 text-amber-600' : 'bg-indigo-50 text-indigo-600'} 
                    group-hover:bg-indigo-600 group-hover:text-white group-hover:rotate-12 shadow-sm`}>
                    <FolderKanban size={32} />
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <Badge className={`uppercase text-[9px] font-black px-4 py-1.5 rounded-full border-none shadow-sm
                      ${dispatch.status === 'draft' ? 'bg-amber-500 text-white' : 'bg-blue-600 text-white'}`}>
                      {dispatch.status}
                    </Badge>
                    {dispatch.batch_type && dispatch.batch_type !== 'normal' && (
                      <Badge className="bg-rose-500 text-white uppercase text-[8px] font-black px-3 py-1 rounded-full border-none shadow-xs">
                        {dispatch.batch_type === 'rework' ? 'QC Rework' : 'Repair & Maint.'}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <span className="text-[15px] font-black text-indigo-500 uppercase tracking-[0.25em] font-mono">
                    {dispatch.id}
                  </span>
                  <h3 className="text-2xl font-black text-slate-800 uppercase tracking-tighter leading-tight group-hover:text-indigo-600 transition-colors">
                    {dispatch.plan_name}
                  </h3>
                  <div className="flex items-center gap-2 text-slate-400 font-bold text-[10px] uppercase tracking-widest mt-4">
                    <Layers size={14} className="text-indigo-400" />
                    <span>{dispatch.sku_count || 0} SKUs Manifested</span>
                  </div>
                </div>

                <div className="mt-10 pt-8 border-t border-slate-50 flex items-center justify-between">
                    <div className="flex -space-x-3">
                      {dispatch.preview_images?.map((img: string, idx: number) => (
                          <div key={idx} className="h-11 w-11 rounded-full border-4 border-white bg-slate-100 overflow-hidden shadow-md transition-transform group-hover:scale-110" style={{ zIndex: 10 - idx }}>
                              <img src={img} alt="" className="object-cover h-full w-full" />
                          </div>
                      ))}
                    </div>
                    <div className="h-14 w-14 rounded-[1.8rem] bg-slate-50 flex items-center justify-center group-hover:bg-slate-900 group-hover:text-white transition-all shadow-sm">
                      <ChevronRight size={24} />
                    </div>
                </div>
              </CardContent>
              <div className="absolute bottom-6 left-8 text-[8px] font-black text-slate-300 uppercase tracking-widest">
                Added: {dispatch.created_at}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}