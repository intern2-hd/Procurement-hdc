"use client";

import { useQuery } from "@tanstack/react-query";

import PendingDispatchRowGroup from "@/components/project/PendingDispatchRowGroup";

import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";

const PendingDispatchSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function PendingDispatchPageClient() {

  // ✅ Fetch Pending Dispatch Tickets
  const {
    data: ticketsRes,
    isLoading: isTicketsLoading,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["pending-dispatch-tickets"],

    queryFn: () =>
      TicketServices.getPendingDispatchTickets(),

    staleTime: 1000 * 30, // 30 sec cache

    // ✅ Auto refresh every 30 sec
    refetchInterval: 1000 * 30,

    refetchOnWindowFocus: true,
  });

  // ✅ Fetch Users
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],

    queryFn: () => UsersService.getAllUser(),

    staleTime: 1000 * 60 * 5,
  });

  // ✅ Manual Refresh
  const handleRefresh = async () => {
    await Promise.all([
      refetchTickets(),
      refetchUsers(),
    ]);
  };

  if (isTicketsLoading || isUsersLoading) {
    return <PendingDispatchSkeleton />;
  }

  const tickets =
    ticketsRes?.data || ticketsRes || [];

  const users =
    usersRes?.data || usersRes || [];

  console.log(
    tickets,
    "Fetched Pending Dispatch Tickets"
  );

  return (
    <PendingDispatchRowGroup
      tickets={tickets}
      allUsers={users}
      onRefresh={handleRefresh}
    />
  );
}