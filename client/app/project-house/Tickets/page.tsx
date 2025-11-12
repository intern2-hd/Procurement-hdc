"use client";

import { useEffect, useState } from "react";
import TicketRowGroup from "@/components/project/ticketPreview";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";
// NOTE: Removed unused 'promise' import from zod

// Create a simple Skeleton Loader Component for demonstration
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
  const [tickets, setTickets] = useState([]);
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(()=>{
  const start = performance.now();

  return ()=>{
    const end = performance.now();
    console.log("⏱ TicketPage mount -> unmount", (end - start).toFixed(2), "ms");
  }

},[])

  const fetchTickets = async () => {
    setIsLoading(true);
    try {
      const [ticketsRes, usersRes] = await Promise.all([
        TicketServices.getTickets(),
        UsersService.getAllUser()
      ]);
      console.log("✅ Tickets fetched:", ticketsRes);
      setTickets(ticketsRes.data || ticketsRes || []);
      setUsers(usersRes.data || usersRes || []);
    } catch (err) {
      console.error("Failed to fetch tickets/users", err);
      setTickets([]);
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  if (isLoading) return <TicketsSkeleton />;

  return <TicketRowGroup  tickets={tickets} allUsers={users} onRefresh={fetchTickets} />;
}
