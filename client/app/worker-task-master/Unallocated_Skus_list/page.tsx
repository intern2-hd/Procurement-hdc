"use client";

import { useQuery } from "@tanstack/react-query";

import { TicketServices } from '@/middleware/services/project-house/ticketServices';

import UnallocatedSkumfg from "@/components/Production/UnallocatedSkusMfg";

import { Skeleton } from "@/components/ui/skeleton";


// 🦴 Skeleton Loader
const UnallocatedSkuSkeleton = () => (
  <div className="p-8 space-y-8 max-w-[1600px] mx-auto">

    <div className="flex justify-between items-center">
      <Skeleton className="h-12 w-72 rounded-xl" />
      <Skeleton className="h-10 w-32 rounded-full" />
    </div>

    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {[1, 2, 3].map((i) => (
        <Skeleton
          key={i}
          className="h-28 rounded-3xl"
        />
      ))}
    </div>

    <div className="space-y-4">
      {[1, 2, 3, 4].map((i) => (
        <Skeleton
          key={i}
          className="h-32 rounded-[2rem]"
        />
      ))}
    </div>
  </div>
);


import useStore from "@/stores/authStore";

export default function UnallocatedSkusPage() {
  const selectedLocation = useStore((state) => state.selectedLocation);

  // 📡 Fetch API
  const {
    data,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["unallocated-production-skus", selectedLocation],

    queryFn: () =>
      TicketServices.GetUnallocatedProductionSkus(undefined, selectedLocation || undefined),

    staleTime: 1000 * 60,
  });


  // 🦴 Loading State
  if (isLoading) {
    return <UnallocatedSkuSkeleton />;
  }


  // Handle response wrapper
  const skus = Array.isArray(data)
    ? data
    : data?.data || [];


  return (
    <div className="min-h-screen bg-slate-100">

      <UnallocatedSkumfg
        skus={skus}
        onRefresh={refetch}
        isRefetching={isRefetching}
      />

    </div>
  );
}