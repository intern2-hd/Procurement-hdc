"use client";

import { useQuery } from "@tanstack/react-query";
import TicketRowGroup from "@/components/project/ticketPreview";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";

const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function TicketsPageClient() {
  // 🧠 Fetch tickets
  const {
    data: ticketsRes,
    isLoading: isTicketsLoading,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["tickets"],
    queryFn: () => TicketServices.getTickets(),
    staleTime: 1000 * 60 * 2, // 2 min cache
  });

  // 👥 Fetch users separately in parallel (cached)
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 5, // 5 min cache
  });

  // 🔄 Refresh handler
  const handleRefresh = async () => {
    await Promise.all([refetchTickets(), refetchUsers()]);
  };

  if (isTicketsLoading || isUsersLoading) return <TicketsSkeleton />;

  const tickets = ticketsRes?.data || ticketsRes || [];
  console.log(tickets,"fetched main tickets ");
  const users = usersRes?.data || usersRes || [];

  return (
    <TicketRowGroup
      tickets={tickets}
      allUsers={users}
      onRefresh={handleRefresh}
    />
  );
}
