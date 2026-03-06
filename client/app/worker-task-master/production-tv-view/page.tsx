"use client";

import { useQuery } from "@tanstack/react-query";
import { ProductionTaskServices } from "@/middleware/services/worker-tasks/productionTaskServices";
import TVDisplayBoard from "@/components/Production/TvDisplayBoard";
import { Skeleton } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { log } from "console";

export default function ProductionTVPage() {
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const { data: tvRes, isLoading } = useQuery({
    queryKey: ["tv-production-summary"],
    queryFn: () => ProductionTaskServices.getTvProductionSummary(),
    refetchInterval: 60000, // Refresh every 1 minute
  });

  if (isLoading) return (
    <div className="h-screen bg-black p-10 grid grid-cols-3 gap-8">
      <Skeleton className="h-full bg-slate-900 rounded-3xl" />
      <Skeleton className="h-full bg-slate-900 rounded-3xl" />
      <Skeleton className="h-full bg-slate-900 rounded-3xl" />
    </div>
  );

  // --- DATA FORMATTING LOGIC ---
  const rawData = tvRes || {};
  console.log("Raw TV Data:", tvRes);
  
  const formattedData = {
  assigned: rawData.assigned || [],
  in_progress: rawData.in_progress || [],
  completed: rawData.completed || []
};
  console.log("Formatted TV Data:", formattedData);
  return (
    <div className="h-screen bg-black text-white flex flex-col overflow-hidden">
      <div className="px-10 py-6 flex justify-between items-center bg-slate-900/30 border-b border-slate-800">
        <div className="flex items-center gap-4">
          <div className="h-4 w-4 bg-green-500 rounded-full animate-pulse" />
          <h1 className="text-4xl font-black tracking-tighter uppercase italic">Live Production Floor</h1>
        </div>
        
        <div className="flex gap-12 items-center">
          <div className="text-right">
            <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Last Sync</p>
            <p className="text-2xl font-mono text-blue-400 leading-none">{tvRes?.server_time || "--:--"}</p>
          </div>
          <div className="text-right border-l border-slate-700 pl-12">
            <p className="text-slate-500 text-xs font-bold uppercase tracking-widest leading-none mb-1">Current Time</p>
            <p className="text-5xl font-mono font-black">
              {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 p-8 overflow-hidden">
        <TVDisplayBoard data={formattedData} />
      </div>
    </div>
  );
}