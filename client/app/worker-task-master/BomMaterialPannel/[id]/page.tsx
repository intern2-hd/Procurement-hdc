'use client';

import React from 'react'; // Add this import
import { useQuery } from '@tanstack/react-query';
import { PackageSearch, AlertCircle } from 'lucide-react';
import BomBifurcation from '../../../../components/Production/MFG_components/BomBifurcation';
import { Skeleton } from "@/components/ui/skeleton";
import { ManufacturingPlanService } from '@/middleware/services/mfg_plan/mfg_plan_services';

// 1. Update the type to expect a Promise
export default function BomMaterialPage({ params }: { params: Promise<{ id: string }> }) {
  
  // 2. Use React.use() to unwrap the params safely
  const { id: ticketLinkId } = React.use(params);

  // Now you can use ticketLinkId just like before
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['bomClassification', ticketLinkId],
    queryFn: () => ManufacturingPlanService.getBOMClassificationData(Number(ticketLinkId)),
    enabled: !!ticketLinkId,
  });
  

  const scannedData = data?.scanned_pool || [];
  console.log("BOM Classification Data:", data); 
  // --- 1. SKELETON LOADING VIEW ---
  if (isLoading) {
    return (
      <div className="p-8 space-y-6 bg-slate-50 min-h-screen">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <Skeleton className="h-8 w-[350px]" />
            <Skeleton className="h-4 w-[200px]" />
          </div>
          <Skeleton className="h-10 w-[140px] rounded-lg" />
        </div>
        <div className="grid grid-cols-2 gap-8 h-[75vh]">
          <Skeleton className="h-full w-full rounded-3xl shadow-sm" />
          <Skeleton className="h-full w-full rounded-3xl shadow-sm" />
        </div>
      </div>
    );
  }

  // --- 2. ERROR HANDLING ---
  if (isError) {
    return (
      <div className="h-[80vh] flex flex-col items-center justify-center gap-4">
        <AlertCircle className="h-12 w-12 text-destructive" />
        <h2 className="text-xl font-bold">System Error</h2>
        <p className="text-slate-500">{(error as any)?.message || "Could not load production data."}</p>
      </div>
    );
  }

  // --- 3. EMPTY DATA HANDLING ---
  // If we have no main SKU or no physical scans exist yet for this batch
  const hasScans = data?.scanned_pool && data.scanned_pool.length > 0;
  
  if (!data?.main_sku || !hasScans) {
    return (
      <div className="h-[80vh] flex flex-col items-center justify-center p-6 text-center">
        <div className="bg-slate-100 p-6 rounded-full mb-4">
          <PackageSearch className="h-12 w-12 text-slate-400" />
        </div>
        <h2 className="text-2xl font-black text-slate-800 uppercase tracking-tight">No Scanned Items Found</h2>
        <p className="text-slate-500 max-w-md mt-2">
          Prahlad hasn&apos;t scanned any materials for this batch yet, or the dispatch hasn&apos;t been initiated. 
          Please check the Daily Batch status.
        </p>
      </div>
    );
  }

  // --- 4. SUCCESS VIEW ---
  return (
    <div className="h-full w-full min-h-screen bg-slate-50/50">
      <BomBifurcation 
        ticketLinkId={ticketLinkId}
        mainSku={data.main_sku} 
        bomTemplate={data.template || []} 
        scannedPool={data.scanned_pool} 
      />
    </div>
  );
}