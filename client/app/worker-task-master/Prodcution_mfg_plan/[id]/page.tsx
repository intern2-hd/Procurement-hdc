"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, RefreshCcw } from "lucide-react";
import ManufacturingPlanDetailsView from "@/components/Production/MFG_components/ManufacturingPlanDetailsView";
import { useQuery } from "@tanstack/react-query";
import { UsersService } from "@/middleware";

export default function MfgPlanDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const planId = params.id as string;

  const [planData, setPlanData] = useState<any>(null);
  
  const [loading, setLoading] = useState(true);

  const loadPlanDetails = useCallback(async () => {
    if (!planId) return;
    setLoading(true);
    try {
      // We only need this one call now!
      const res = await ManufacturingPlanService.getPlanDetails(planId);
      console.log("Fetched Plan Details:", res);
      setPlanData(res);
      console.log("Plan Items:", res?.items);
    } catch (error) {
      console.error("Error:", error);
    } finally {
      setLoading(false);
    }
  }, [planId]);

  const { 
    data: usersRes, 
    isLoading: isUsersLoading, 
    refetch: refetchUsers 
  } = useQuery({
    queryKey: ["all-workers"],
    queryFn: () => UsersService.getAllWorkers(),
    staleTime: 1000 * 60 * 10,
  });

  useEffect(() => {
    loadPlanDetails();
  }, [loadPlanDetails]);


  const workers = usersRes?.data || usersRes || [];
  if (loading) return <div className="p-8"><Skeleton className="h-64 w-full" /></div>;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4 mr-2" /> Back
          </Button>
          <div>
            <h1 className="text-2xl font-bold">{planData?.plan_name}</h1>
            <p className="text-sm text-muted-foreground">Plan_Id: #{planData?.id} | Period: {planData?.month}/{planData?.year}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={loadPlanDetails}>
          <RefreshCcw className="h-4 w-4 mr-2" /> Refresh
        </Button>
      </div>

      <ManufacturingPlanDetailsView plan={planData} onRefresh={loadPlanDetails} allUsers={workers} />
    </div>
  );
}