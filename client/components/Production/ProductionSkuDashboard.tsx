"use client";

import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { 
  Users, Zap, TrendingUp, ChevronRight, AlertCircle, 
  CheckCircle2, Package, Search, Clock, History, LayoutDashboard 
} from "lucide-react";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";

// Helper for local time calculation
const formatSeconds = (seconds: number) => {
  if (!seconds || seconds <= 0) return "00:00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map(v => v < 10 ? "0" + v : v).join(":");
};

interface DashboardProps {
  initialTickets: any[];
  workers: any[];
}

const ProductionSkuDashboard = ({ initialTickets, workers }: DashboardProps) => {
  const [activeTab, setActiveTab] = useState<"allocation" | "analytics">("allocation");
  const [selectedSku, setSelectedSku] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [analysisSearch, setAnalysisSearch] = useState(""); // 🔍 New state for Analysis search
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>([]);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);

  // 1. Fetch the Department-wise Analytics Data
  const { data: analyticsRes, isLoading: isAnalysisLoading } = useQuery({
    queryKey: ["sku-completion-analysis"],
    queryFn: () => ProductionTaskServices.getAllSkuAnalaytics(),
    enabled: activeTab === "analytics",
  });

  // 🛠️ Mapping logic for Allocation Tab
  const flattenedSkus = useMemo(() => {
    const list: any[] = [];
    if (!initialTickets || !Array.isArray(initialTickets)) return [];

    initialTickets.forEach((ticket) => {
      if (ticket.skus && Array.isArray(ticket.skus)) {
        ticket.skus.forEach((skuItem: any) => {
          list.push({
            sku_id: skuItem.sku_id,
            sku_code: skuItem.sku_code,
            sku_name: skuItem.product_name,
            quantity: skuItem.qty,
            image_url: skuItem.image_url,
            parent_ticket_id: ticket.ticket_id,
            project_name: ticket.project_name,
            priority: ticket.priority || "NORMAL"
          });
        });
      }
    });
    return list;
  }, [initialTickets]);

  // Unique projects and priorities for interactive filters
  const uniqueProjects = useMemo(() => {
    const names = flattenedSkus.map(item => item.project_name).filter(Boolean);
    return Array.from(new Set(names));
  }, [flattenedSkus]);

  const uniquePriorities = useMemo(() => {
    const priorities = flattenedSkus.map(item => item.priority?.toUpperCase()).filter(Boolean);
    return Array.from(new Set(priorities));
  }, [flattenedSkus]);

  // Filter for Allocation Tab
  const filteredSkus = useMemo(() => {
    return flattenedSkus.filter(item => {
      const matchesSearch = !searchTerm || 
        item.sku_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.project_name?.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesPriority = selectedPriorities.length === 0 || 
        selectedPriorities.includes(item.priority?.toUpperCase());

      const matchesProject = selectedProjects.length === 0 || 
        selectedProjects.includes(item.project_name);

      return matchesSearch && matchesPriority && matchesProject;
    });
  }, [flattenedSkus, searchTerm, selectedPriorities, selectedProjects]);

  // 🔍 Filter for Analytics Tab
  const filteredAnalysis = useMemo(() => {
    if (!analyticsRes) return [];
    return analyticsRes.filter((item: any) => 
      item.sku?.toLowerCase().includes(analysisSearch.toLowerCase())
    );
  }, [analyticsRes, analysisSearch]);

  return (
    <div className="space-y-6">
      {/* 📊 GLOBAL STATS */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title="Active SKUs" value={flattenedSkus.length} icon={<Package className="text-blue-400" />} />
        <StatCard title="Karigars" value={workers.length} icon={<Users className="text-purple-400" />} />
        <StatCard title="Tickets" value={initialTickets.length} icon={<Zap className="text-yellow-400" />} />
        <StatCard title="Efficiency" value="88%" icon={<TrendingUp className="text-green-400" />} />
      </div>

      {/* 🏷️ TAB SWITCHER */}
      <div className="flex gap-1 p-1 bg-gray-900 w-fit rounded-xl border border-gray-800">
        <button 
          onClick={() => setActiveTab("allocation")}
          className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-bold transition-all ${
            activeTab === "allocation" ? "bg-yellow-500 text-black shadow-lg" : "text-gray-400 hover:text-white"
          }`}
        >
          <LayoutDashboard className="w-4 h-4" /> Allocation Dashboard
        </button>
        <button 
          onClick={() => setActiveTab("analytics")}
          className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-bold transition-all ${
            activeTab === "analytics" ? "bg-yellow-500 text-black shadow-lg" : "text-gray-400 hover:text-white"
          }`}
        >
          <History className="w-4 h-4" /> Completion Analysis
        </button>
      </div>

      {/* 🚀 TAB 1: ALLOCATION DASHBOARD */}
      {activeTab === "allocation" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold flex items-center gap-2 text-white">
                <Zap className="text-yellow-500 w-5 h-5" /> Pending Allocation
              </h2>
            </div>

            {/* 🔍 FILTER SECTION */}
            <div className="bg-gray-900/40 p-5 rounded-2xl border border-gray-800 space-y-4 mb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-500" />
                  <input 
                    type="text"
                    placeholder="Search SKU Code or Project..."
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg pl-10 pr-4 py-2 text-sm text-white focus:border-yellow-500 outline-none transition-all"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                
                {(searchTerm || selectedPriorities.length > 0 || selectedProjects.length > 0) && (
                  <button
                    onClick={() => {
                      setSearchTerm("");
                      setSelectedPriorities([]);
                      setSelectedProjects([]);
                    }}
                    className="text-xs font-bold text-red-400 hover:text-red-300 transition-colors uppercase tracking-widest flex items-center gap-1.5 self-end sm:self-auto"
                  >
                    Clear Filters
                  </button>
                )}
              </div>

              {/* Priority Multi-select Badges */}
              {uniquePriorities.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black text-gray-500 uppercase tracking-wider mr-2">Priority:</span>
                  {uniquePriorities.map((priority) => {
                    const isSelected = selectedPriorities.includes(priority);
                    return (
                      <button
                        key={priority}
                        type="button"
                        onClick={() => {
                          setSelectedPriorities(prev => 
                            prev.includes(priority) 
                              ? prev.filter(p => p !== priority) 
                              : [...prev, priority]
                          );
                        }}
                        className={`text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border transition-all ${
                          isSelected
                            ? "bg-yellow-500 text-black border-yellow-500 shadow-sm"
                            : "bg-gray-950 text-gray-400 border-gray-800 hover:border-gray-700 hover:text-white"
                        }`}
                      >
                        {priority}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Project Multi-select Badges */}
              {uniqueProjects.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black text-gray-500 uppercase tracking-wider mr-2">Project:</span>
                  {uniqueProjects.map((project) => {
                    const isSelected = selectedProjects.includes(project);
                    return (
                      <button
                        key={project}
                        type="button"
                        onClick={() => {
                          setSelectedProjects(prev => 
                            prev.includes(project) 
                              ? prev.filter(p => p !== project) 
                              : [...prev, project]
                          );
                        }}
                        className={`text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full border transition-all ${
                          isSelected
                            ? "bg-yellow-500 text-black border-yellow-500 shadow-sm"
                            : "bg-gray-950 text-gray-400 border-gray-800 hover:border-gray-700 hover:text-white"
                        }`}
                      >
                        {project}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {/* ... SKU List Rendering ... */}
            <div className="grid grid-cols-1 gap-3 overflow-y-auto max-h-[60vh] pr-2 custom-scrollbar">
              {filteredSkus.length > 0 ? (
                filteredSkus.map((item, idx) => (
                  <div 
                    key={`${item.parent_ticket_id}-${item.sku_id}-${idx}`}
                    onClick={() => setSelectedSku(item)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer ${
                      selectedSku?.sku_id === item.sku_id && selectedSku?.parent_ticket_id === item.parent_ticket_id
                      ? "bg-yellow-500/10 border-yellow-500" 
                      : "bg-gray-900/40 border-gray-800 hover:border-gray-700"
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <div className="flex gap-4 items-center">
                        <div className="w-14 h-14 bg-gray-800 rounded-lg overflow-hidden border border-gray-700 flex-shrink-0">
                          {item.image_url ? (
                            <img src={item.image_url} alt={item.sku_code} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Package className="text-gray-600 w-5 h-5" />
                            </div>
                          )}
                        </div>
                        <div>
                          <h3 className="font-bold text-white text-md">{item.sku_code}</h3>
                          <p className="text-xs text-gray-500 uppercase tracking-tight">{item.project_name}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-yellow-500 font-black text-lg">{item.quantity}</p>
                        <p className="text-[10px] text-gray-500 uppercase">Qty</p>
                      </div>
                    </div>
                  </div>
                ))
              ) : <p className="text-gray-500 text-center py-10">No SKUs found.</p>}
            </div>
          </div>

          <div className="lg:col-span-1">
             {/* ... Benchmark Card Rendering ... */}
             <div className="sticky top-6 space-y-4">
              <h2 className="text-xl font-bold flex items-center gap-2 text-white">
                <TrendingUp className="text-green-500 w-5 h-5" /> Efficiency Benchmark
              </h2>
              {selectedSku ? (
                <EfficiencyBenchmarkCard skuId={selectedSku.sku_id} targetQty={selectedSku.quantity} />
              ) : (
                <div className="p-12 border border-dashed border-gray-800 rounded-3xl text-center text-gray-500 text-sm">
                  Select an SKU from the list to see performance benchmarks.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 🚀 TAB 2: COMPLETION ANALYSIS */}
      {activeTab === "analytics" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center mb-2">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <History className="text-blue-500 w-5 h-5" /> Completed Production Flow
            </h2>
            {/* 🔍 SEARCH BAR FOR ANALYTICS */}
            <div className="relative w-80">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-500" />
              <input 
                type="text"
                placeholder="Search completed SKU..."
                className="w-full bg-gray-900 border border-gray-800 rounded-lg pl-10 pr-4 py-2 text-sm text-white focus:border-blue-500 outline-none transition-all shadow-inner"
                value={analysisSearch}
                onChange={(e) => setAnalysisSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="overflow-x-auto max-h-[65vh] custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-800/50 text-[10px] uppercase font-black tracking-widest text-gray-400 sticky top-0 z-10">
                  <tr>
                    <th className="p-4 border-b border-gray-800 bg-gray-900">SKU Details</th>
                    <th className="p-4 border-b border-gray-800 bg-blue-500/5">Embroidery</th>
                    <th className="p-4 border-b border-gray-800 bg-purple-500/5">Stitching</th>
                    <th className="p-4 border-b border-gray-800 bg-green-500/5">Handladies</th>
                    <th className="p-4 border-b border-gray-800 text-right bg-gray-900">Total Flow Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {isAnalysisLoading ? (
                    <tr><td colSpan={5} className="p-10 text-center animate-pulse text-gray-500 font-bold">Analyzing production flows...</td></tr>
                  ) : filteredAnalysis.length > 0 ? (
                    filteredAnalysis.map((item: any) => (
                      <tr key={item.sku} className="hover:bg-white/[0.02] transition-colors">
                        <td className="p-4">
                          <p className="font-bold text-white text-lg tracking-tight">{item.sku}</p>
                          <p className="text-[10px] text-gray-500 uppercase tracking-tighter italic">Completed History</p>
                        </td>
                        
                        <td className="p-4 bg-blue-500/[0.01]">
                          {item.departments?.Embroidery?.length > 0 ? item.departments.Embroidery.map((w: any, i: number) => (
                            <div key={i} className="mb-2 last:mb-0">
                              <p className="text-xs font-bold text-blue-400">{w.worker}</p>
                              <p className="text-[10px] text-gray-500">{w.time} | {w.qty} pcs</p>
                            </div>
                          )) : <span className="text-gray-700 text-[10px]">No Entry</span>}
                        </td>

                        <td className="p-4 bg-purple-500/[0.01]">
                          {item.departments?.Stitching?.length > 0 ? item.departments.Stitching.map((w: any, i: number) => (
                            <div key={i} className="mb-2 last:mb-0">
                              <p className="text-xs font-bold text-purple-400">{w.worker}</p>
                              <p className="text-[10px] text-gray-500">{w.time} | {w.qty} pcs</p>
                            </div>
                          )) : <span className="text-gray-700 text-[10px]">No Entry</span>}
                        </td>

                        <td className="p-4 bg-green-500/[0.01]">
                          {item.departments?.Handladies?.length > 0 ? item.departments.Handladies.map((w: any, i: number) => (
                            <div key={i} className="mb-2 last:mb-0">
                              <p className="text-xs font-bold text-green-400">{w.worker}</p>
                              <p className="text-[10px] text-gray-500">{w.time} | {w.qty} pcs</p>
                            </div>
                          )) : <span className="text-gray-700 text-[10px]">No Entry</span>}
                        </td>

                        <td className="p-4 text-right">
                          <p className="text-sm font-black text-yellow-500 font-mono">{formatSeconds(item.total_time)}</p>
                          <p className="text-[9px] text-gray-600 uppercase font-bold">Accumulated</p>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr><td colSpan={5} className="p-10 text-center text-gray-600 italic">No completed records match "{analysisSearch}"</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ... StatCard and EfficiencyBenchmarkCard components remain the same ...

const StatCard = ({ title, value, icon }: { title: string; value: any; icon: React.ReactNode }) => (
  <div className="bg-gray-900/40 border border-gray-800 p-5 rounded-2xl">
    <div className="flex items-center gap-3 mb-3">
      {icon}
      <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">{title}</span>
    </div>
    <div className="text-3xl font-black text-white">{value}</div>
  </div>
);

const EfficiencyBenchmarkCard = ({ skuId, targetQty }: { skuId: number, targetQty: number }) => {
  const { data, isLoading } = useQuery({
    queryKey: ["sku-benchmark", skuId],
    queryFn: () => ProductionTaskServices.getSkuEfficiencyBenchmark(skuId),
    enabled: !!skuId,
  });

  if (isLoading) return <div className="p-10 text-center animate-pulse text-gray-600 font-medium italic">Fetching karigar benchmarks...</div>;

  return (
    <div className="space-y-4">
      {data?.rankings?.map((worker: any, idx: number) => {
        const totalSeconds = worker.seconds_per_unit * targetQty;
        return (
          <div key={idx} className={`p-5 rounded-3xl border transition-all ${idx === 0 ? 'bg-green-500/5 border-green-500/30' : 'bg-gray-900/50 border-gray-800'}`}>
            <div className="flex justify-between items-start mb-4">
              <div>
                <p className="font-black text-white text-xl tracking-tight">{worker.worker}</p>
                <p className="text-[10px] text-gray-500 uppercase font-black tracking-widest mt-1">{worker.units_per_hour} units/hr</p>
              </div>
              {idx === 0 && <span className="px-2 py-1 bg-green-500 text-black text-[10px] font-black rounded-lg">FASTEST</span>}
            </div>
            <div className="pt-4 border-t border-white/5 flex justify-between items-end">
              <div>
                <p className="text-[10px] text-gray-400 font-bold uppercase mb-1">Est. Time for {targetQty} units</p>
                <p className="text-2xl font-black text-yellow-500 font-mono tracking-tighter">{formatSeconds(totalSeconds)}</p>
              </div>
              <Clock className="text-gray-800 w-6 h-6 mb-1" />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ProductionSkuDashboard;