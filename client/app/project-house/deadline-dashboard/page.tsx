"use client";

import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import DeadlineDashboardClient from "@/components/project/DeadlineDashboardClient";

function DashboardSkeleton() {
  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center gap-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-96" />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function DeadlineDashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DeadlineDashboardClient />
    </Suspense>
  );
}
