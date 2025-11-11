// app/project-house/sub-tickets/page.tsx
"use client";

import { useEffect, useState } from "react";
// We can reuse PreviewSubTicket, but rename it locally for clarity in this context
import PreviewSubTicket from "@/components/project/previewSubTicket"; 
import { TicketServices } from '@/middleware/services/project-house/ticketServices';
import { User } from "@/middleware/models/User";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { UsersService } from "@/middleware";
import { Loader2 } from 'lucide-react';

// Re-use the skeleton for loading
const TicketsSkeleton = () => (
    <div className="container mx-auto py-8 px-4">
        <div className="animate-pulse space-y-4">
            <div className="h-10 bg-gray-700 rounded w-full"></div>
            <div className="h-40 bg-gray-700 rounded w-full"></div>
        </div>
    </div>
);

export default function AllSubTicketsPage() {
    
    // We fetch ALL sub-tickets, not just one parent's children
    const [allSubTickets, setAllSubTickets] = useState<TicketBifurcation[]>([]); 
    const [allUsers, setAllUsers] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(true);


    useEffect(()=>{
  const start = performance.now();

  return ()=>{
    const end = performance.now();
    console.log("⏱ subProjectpage mount -> unmount", (end - start).toFixed(2), "ms");
  }

},[])

    const loadData = async () => {
        setIsLoading(true);
        try {
            // Fetch ALL sub-tickets and the user list concurrently
            const [subTicketsRes, usersRes] = await Promise.all([
                TicketServices.getSubTickets(), // 🌟 NEW API CALL
                UsersService.getAllUser(),
            ]);


            console.log("✅ All Sub-Tickets fetched:", subTicketsRes);
            setAllSubTickets(subTicketsRes); 
            setAllUsers(usersRes.data || usersRes || []); 

        } catch (error) {
            console.error(`Error loading all sub-tickets:`, error);
            setAllSubTickets([]);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []); 

    if (isLoading) return <TicketsSkeleton />;

    // For this list view, we need a slight adjustment to the PreviewSubTicket component props.
    // Since there is no single parent, we pass a dummy/empty parentTicket object.
    const dummyParentTicket: TicketBifurcation = {
        project_id: 0, // Indicate this is a global view
        project_name: "All Sub-Tickets",
        // Fill other required fields with safe defaults or nulls
        owner_id: 0, requester_id: 0, skus: [],
        status: "Global View", state: "Global",
        parent_id: null,
    };

    return (
        <div className="p-4">
            <h1 className="text-3xl font-bold text-white mb-6">Global Sub-Ticket List</h1>
            <PreviewSubTicket 
                parentTicket={dummyParentTicket} // Passing a dummy object for the parent context
                subTickets={allSubTickets} 
                allUsers={allUsers}
                onRefresh={loadData} // Allow refreshing the global list
            />
        </div>
    );
}