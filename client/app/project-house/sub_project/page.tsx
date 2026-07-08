"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import PreviewSubTicket from "@/components/project/previewSubTicket";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { User } from "@/middleware/models/User";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

// Skeleton Loader
const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function AllSubTicketsPage() {
  const [activeTab, setActiveTab] = useState<"active" | "closed">("active");

  // 🧠 1️⃣ Fetch Sub-Tickets (dependent on activeTab)
  const {
    data: subTicketsRes,
    isLoading: isSubTicketsLoading,
    refetch: refetchSubTickets,
  } = useQuery({
    queryKey: ["subTickets", activeTab],
    queryFn: async () => {
      const start = performance.now();
      const res = await TicketServices.getSubTickets(activeTab);
      console.log(
        "⏱ /sub-tickets API time:",
        (performance.now() - start).toFixed(2),
        "ms",
      );
      return res;
    },
    staleTime: 1000 * 60 * 5, // 5 mins cache
  });

  // 👥 2️⃣ Fetch Users (cached globally)
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 10, // cache users longer
  });

  // 🔄 3️⃣ Manual Refresh Handler
  const handleRefresh = async () => {
    await Promise.all([refetchSubTickets(), refetchUsers()]);
  };

  // ✅ 5️⃣ Normalize Data
  const allSubTickets: TicketBifurcation[] =
    subTicketsRes?.data || subTicketsRes || [];
  const allUsers: User[] = usersRes?.data || usersRes || [];

  // 🧱 6️⃣ Dummy parentTicket (global context)
  const dummyParentTicket: TicketBifurcation = {
    project_id: 0,
    project_name: "All Sub-Tickets",
    owner_id: 0,
    requester_id: 0,
    skus: [],
    status: "Global View",
    state: "Global",
    parent_id: null,
  };

  return (
    <div className="p-4 space-y-4">
      <h1 className="text-3xl font-bold text-white mb-6">Global Sub-Ticket List</h1>
      
      <Tabs defaultValue="active" onValueChange={(val) => setActiveTab(val as "active" | "closed")}>
        <div className="flex justify-between items-center mb-4">
          <TabsList>
            <TabsTrigger value="active">Active Sub-Tickets</TabsTrigger>
            <TabsTrigger value="closed">Closed Sub-Tickets</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="active">
          {isSubTicketsLoading || isUsersLoading ? (
            <TicketsSkeleton />
          ) : (
            <PreviewSubTicket
              parentTicket={dummyParentTicket}
              subTickets={allSubTickets}
              allUsers={allUsers}
              onRefresh={handleRefresh}
              isClosedTab={activeTab === "closed"}
            />
          )}
        </TabsContent>

        <TabsContent value="closed">
          {isSubTicketsLoading || isUsersLoading ? (
            <TicketsSkeleton />
          ) : (
            <PreviewSubTicket
              parentTicket={dummyParentTicket}
              subTickets={allSubTickets}
              allUsers={allUsers}
              onRefresh={handleRefresh}
              isClosedTab={activeTab === "closed"}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
