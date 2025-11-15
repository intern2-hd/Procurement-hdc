import * as React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Suspense } from "react";

import PendencyClientPage from "@/components/project/PendencyClientPage";

function PendencyPageSkeleton() {
  return (
    <div className="p-4">
      <div className="flex items-center justify-between gap-4 my-5">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-10 w-96" />
        <Skeleton className="h-10 w-64" />
      </div>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export default function PendencyPage() {
  return (
    <Suspense fallback={<PendencyPageSkeleton />}>
      <PendencyClientPage />
    </Suspense>
  );
}
