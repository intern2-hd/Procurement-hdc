"use client";

import React, { useEffect, useState } from "react";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import GateEntrySLAMonitor from "@/components/GateEntrySLAMonitor"; // Adjust path if needed
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RefreshCw, ArrowLeft, LayoutDashboard } from "lucide-react";
import { useRouter } from "next/navigation";

export default function SlaOverviewPage() {
  const [slaData, setSlaData] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const fetchSlaData = async () => {
    setIsLoading(true);
    try {
      const response = await GateEntryPointService.getGateEntrySlaReport();
      console.log("SLA Data Response:", response);
      setSlaData(response || []);
    } catch (error) {
      console.error("Error fetching SLA data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSlaData();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50/50">
      {/* 🛠️ TOP NAVIGATION BAR */}
      <div className="bg-white border-b border-slate-100 px-8 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-4">
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={() => router.back()}
            className="rounded-xl text-slate-500 hover:bg-slate-50"
          >
            <ArrowLeft size={18} className="mr-2" /> Back
          </Button>
          <div className="h-6 w-px bg-slate-200" />
          <h2 className="font-black text-slate-900 flex items-center gap-2">
            <LayoutDashboard size={18} className="text-blue-600" />
            SLA Performance Analytics
          </h2>
        </div>

        <Button 
          variant="outline" 
          size="sm" 
          onClick={fetchSlaData} 
          disabled={isLoading}
          className="rounded-xl font-bold border-slate-200 bg-white"
        >
          <RefreshCw size={16} className={`mr-2 ${isLoading ? 'animate-spin' : ''}`} />
          Sync Data
        </Button>
      </div>

      <div className="p-8 max-w-[1600px] mx-auto">
        {isLoading ? (
          <SLALoader />
        ) : (
          <GateEntrySLAMonitor data={slaData} />
        )}
      </div>
    </div>
  );
}

/** 🚀 MODERN SKELETON LOADER FOR SLA DASHBOARD **/
function SLALoader() {
  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Header Skeleton */}
      <div className="flex justify-between items-end">
        <div className="space-y-3">
          <Skeleton className="h-10 w-64 rounded-xl" />
          <Skeleton className="h-4 w-48 rounded-lg" />
        </div>
        <div className="flex gap-4">
          <Skeleton className="h-12 w-32 rounded-2xl" />
          <Skeleton className="h-12 w-32 rounded-2xl" />
        </div>
      </div>

      {/* Cards Skeleton */}
      <div className="grid grid-cols-1 gap-6">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-6">
              <Skeleton className="h-16 w-16 rounded-2xl" />
              <div className="space-y-2">
                <Skeleton className="h-6 w-40 rounded-lg" />
                <Skeleton className="h-4 w-24 rounded-lg" />
              </div>
            </div>
            <div className="flex gap-12">
               <Skeleton className="h-12 w-24 rounded-xl" />
               <Skeleton className="h-12 w-24 rounded-xl" />
               <Skeleton className="h-12 w-24 rounded-xl" />
            </div>
            <Skeleton className="h-16 w-32 rounded-[1.5rem]" />
          </div>
        ))}
      </div>
    </div>
  );
}