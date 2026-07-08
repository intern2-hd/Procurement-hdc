"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import TicketRowGroup from "@/components/project/ticketPreview";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
  const [activeTab, setActiveTab] = useState<"active" | "closed">("active");

  // 🧠 Fetch tickets (dependent on activeTab)
  const {
    data: ticketsRes,
    isLoading: isTicketsLoading,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["tickets", activeTab],
    queryFn: () => TicketServices.getTickets(activeTab),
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

  const users = usersRes?.data || usersRes || [];
  const tickets = ticketsRes?.data || ticketsRes || [];

  return (
    <div className="p-4 space-y-4">
      <Tabs defaultValue="active" onValueChange={(val) => setActiveTab(val as "active" | "closed")}>
        <div className="flex justify-between items-center mb-4">
          <TabsList>
            <TabsTrigger value="active">Active Tickets</TabsTrigger>
            <TabsTrigger value="closed">Closed Tickets</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="active">
          {isTicketsLoading || isUsersLoading ? (
            <TicketsSkeleton />
          ) : (
            <TicketRowGroup tickets={tickets} allUsers={users} onRefresh={handleRefresh} isClosedTab={activeTab === "closed"} />
          )}
        </TabsContent>

        <TabsContent value="closed">
          {isTicketsLoading || isUsersLoading ? (
            <TicketsSkeleton />
          ) : (
            <TicketRowGroup tickets={tickets} allUsers={users} onRefresh={handleRefresh} isClosedTab={activeTab === "closed"} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
