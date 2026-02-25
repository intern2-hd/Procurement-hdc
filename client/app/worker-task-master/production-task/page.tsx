"use client";

import { useQuery } from "@tanstack/react-query";
import ProductionTaskGroup from "@/components/Production/ProductionTaskGroup";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";

const ProductionSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function ProductionTaskPage() {
  // 🧠 Fetch production tickets
  const {
    data: ticketsRes,
    isLoading: isTicketsLoading,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["production-tickets"],
    queryFn: () => TicketServices.ProductionTicket(),
    staleTime: 1000 * 60 * 2,
  });

  // 👥 Fetch users (workers / managers)
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllWorkers(),
    staleTime: 1000 * 60 * 5,
  });

  // 🔄 Refresh
  const handleRefresh = async () => {
    await Promise.all([refetchTickets(), refetchUsers()]);
  };

  if (isTicketsLoading || isUsersLoading) return <ProductionSkeleton />;

  const tickets = ticketsRes?.data || ticketsRes || [];
  const users = usersRes?.data || usersRes || [];
  console.log("Users:", users);

  console.log("Production Tickets:", tickets);

  return (
    <ProductionTaskGroup
      tickets={tickets}
      allUsers={users}
      onRefresh={handleRefresh}
    />
  );
}
