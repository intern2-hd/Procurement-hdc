"use client";

import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductsService, UsersService } from "@/middleware";
import {
  JobWorkPlanService,
  MaterialIssueRecord,
} from "@/middleware/services/procurement/JobWorkPlanService";
import JobWorkPlanDetailView from "@/components/Production/JobWork/JobWorkPlanDetailView";
import useStore from "@/stores/authStore";

export default function JobWorkPlanDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const planId = Number(params?.id);

  const user = useStore((state) => state.user);
  const isDelhiUser = Boolean(
    user?.location && user.location.toLowerCase().includes("delhi")
  );

  // 1. Fetch Plan Details
  const {
    data: planResponse,
    isLoading: isLoadingPlan,
    isError: isPlanError,
    refetch: refetchPlan,
  } = useQuery({
    queryKey: ["job-work-plan-details", planId],
    queryFn: () => JobWorkPlanService.getPlanById(planId),
    enabled: !!planId && !isNaN(planId),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });

  // 2. Fetch Plan Materials Requirement (BOM aggregate) - Fast batch cached
  const {
    data: materialsResponse,
    isLoading: isLoadingMaterials,
    refetch: refetchMaterials,
  } = useQuery({
    queryKey: ["job-work-plan-materials", planId],
    queryFn: () => JobWorkPlanService.getPlanMaterials(planId),
    enabled: !!planId && !isNaN(planId),
    staleTime: 1000 * 60,
    refetchOnWindowFocus: false,
  });

  // 3. Fetch Material Issue Records (actual issued/returned qty)
  const {
    data: issuesResponse,
    isLoading: isLoadingIssues,
    refetch: refetchIssues,
  } = useQuery({
    queryKey: ["job-work-plan-material-issues", planId],
    queryFn: () => JobWorkPlanService.getMaterialIssues(planId),
    enabled: !!planId && !isNaN(planId),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });

  // 4. Fetch Inward Flow Records (matching gate entries for this plan's PR)
  const {
    data: inwardResponse,
    isLoading: isLoadingInward,
    refetch: refetchInward,
  } = useQuery({
    queryKey: ["job-work-plan-inward-flow", planId],
    queryFn: () => JobWorkPlanService.getInwardFlow(planId),
    enabled: !!planId && !isNaN(planId),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });

  // 5. Fetch Products (for edit mode - cached permanently)
  const { data: products = [], isLoading: isLoadingProducts } = useQuery({
    queryKey: ["all-products"],
    queryFn: () => ProductsService.getAllProducts(),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  // 6. Fetch Vendors (for edit mode - cached permanently)
  const { data: vendors = [], isLoading: isLoadingVendors } = useQuery({
    queryKey: ["all-vendors"],
    queryFn: () => UsersService.getAllVendors(),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const plan = planResponse?.data;
  const materials = materialsResponse?.data || [];
  const issueRecords: MaterialIssueRecord[] = issuesResponse?.data || [];
  const inwardGateEntries = inwardResponse?.data || [];

  const handleRefreshAll = () => {
    refetchPlan();
    refetchMaterials();
    refetchIssues();
    refetchInward();
  };

  const handleIssuesSaved = () => {
    refetchIssues();
    refetchPlan();
  };

  if (isLoadingPlan) {
    return (
      <div className="p-6 md:p-8 space-y-6 max-w-[1600px] mx-auto">
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-24 rounded-xl" />
          <Skeleton className="h-10 w-64 rounded-xl" />
        </div>
        <Skeleton className="h-44 w-full rounded-[2.5rem]" />
        <div className="grid grid-cols-4 gap-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (isPlanError || !plan) {
    return (
      <div className="p-12 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-800">Job Work Plan Not Found</h2>
        <p className="text-sm text-slate-500">
          The requested Job Work Plan could not be loaded or does not exist.
        </p>
        <Button onClick={() => router.push("/worker-task-master/job-work-plan")}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Job Work Plans
        </Button>
      </div>
    );
  }

  if (isDelhiUser && plan.location && !plan.location.toLowerCase().includes("delhi")) {
    return (
      <div className="p-12 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-800">Access Restricted</h2>
        <p className="text-sm text-slate-500">
          This Job Work Plan belongs to {plan.location}. Your profile is assigned to Delhi only.
        </p>
        <Button onClick={() => router.push("/worker-task-master/job-work-plan")}>
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Job Work Plans
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1600px] mx-auto min-h-screen bg-slate-50/50">
      {/* Navigation Top Bar */}
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push("/worker-task-master/job-work-plan")}
          className="rounded-xl font-bold text-xs hover:bg-slate-200/70"
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Job Work Plans
        </Button>
      </div>

      <JobWorkPlanDetailView
        plan={plan}
        materials={materials}
        issueRecords={issueRecords}
        inwardGateEntries={inwardGateEntries}
        products={products}
        vendors={vendors}
        isLoadingProducts={isLoadingProducts}
        isLoadingVendors={isLoadingVendors}
        isLoadingMaterials={isLoadingMaterials || isLoadingIssues}
        isLoadingInward={isLoadingInward}
        onRefresh={handleRefreshAll}
        onIssuesSaved={handleIssuesSaved}
      />
    </div>
  );
}
