"use client";

import { Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ProductsService, UsersService } from "@/middleware";
import ProjectReview from "@/components/project/project-review";

// ✅ Skeleton loader for fast initial feedback
const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function ProjectReviewPage() {
  const queryClient = useQueryClient();

  
  const {
    data: ticketsRes,
    isLoading: isLoadingTickets,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["All-tickets"],
    queryFn: () => TicketServices.getAllTicketsSubTickets(),
    staleTime: 1000 * 60 * 2, // 2 mins
  });

  const {
    data: usersRes,
    isLoading: isLoadingUsers,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 5, // 5 mins
  });

  
  // const {
  //   data: skusRes,
  //   isFetching: isLoadingSkus,
  //   refetch: refetchSkus,
  // } = useQuery({
  //   queryKey: ["skus"],
  //   queryFn: () => ProductsService.getAllProducts(),
  //   enabled: !!ticketsRes, // don’t load until tickets are available
  //   staleTime: 1000 * 60 * 10, // 10 mins cache
  // });

  /** ─────────────── REFRESH HANDLER ───────────────
   * Refresh tickets + users; skip SKUs unless needed.
   */
  const handleRefresh = async () => {
    await Promise.all([refetchTickets(), refetchUsers()]);
    // Uncomment if you want to refresh SKUs as well:
    // await refetchSkus();
  };

  /** ─────────────── LOADING STATE ─────────────── */
  if (isLoadingTickets || isLoadingUsers) {
    return <TicketsSkeleton />;
  }

  const tickets = ticketsRes?.data || ticketsRes || [];
  console.log("allsubsubTickets",tickets);
  const users = usersRes?.data || usersRes || [];
  console.log(users);
  // const allSkus = skusRes?.data || skusRes || [];

  /** ─────────────── MAIN RENDER ─────────────── */
  return (
    <Suspense fallback={<TicketsSkeleton />}>
      <ProjectReview
        tickets={tickets}
        allUsers={users}
        // allskus={allSkus}
        // isSkusLoading={isLoadingSkus}
        onRefresh={handleRefresh}
      />
    </Suspense>
  );
}
