"use client";

import { useEffect, useState } from "react";
import TicketPreview from "@/components/project/ticketPreview";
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
  // 1. New state for tracking loading status
  const [isLoading, setIsLoading] = useState(true); 

  useEffect(() => {
    // 2. Start the fetch process
    Promise.all([
      // Assuming these services return a response object with a data property
      TicketServices.getTickets(),
      UsersService.getAllUser()
    ])
      .then(([ticketsRes, usersRes]) => {
        // Assuming your service returns response objects that need to be checked
        // If your services return raw data arrays, use: setTickets(ticketsRes);
        setTickets(ticketsRes.data || ticketsRes || []); 
        setUsers(usersRes.data || usersRes || []);
      })
      .catch((err) => {
        console.error("Failed to fetch tickets/users", err);
        setTickets([]);
        setUsers([]);
      })
      .finally(() => {
        // 3. Set loading to false once the operation completes (success or failure)
        setIsLoading(false);
      });
  }, []);

  // 4. Render the skeleton loader while loading
  if (isLoading) {
    return <TicketsSkeleton />;
  }

  // 5. Render the actual component once data is available (or empty arrays are set)
  return <TicketPreview tickets={tickets} allUsers={users} />;
}