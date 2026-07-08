// app/project-house/add-sub-ticket/[parent_id]/page.tsx
"use client";

import { useEffect, useState, useMemo } from "react";
// 🌟 New: Import useParams for best practice
import { useParams } from 'next/navigation'; 
import SubTicketForm from "@/components/project/sub-ticket-form";
import { TicketServices } from '@/middleware/services/project-house/ticketServices';
import { User } from "@/middleware/models/User";
import { Product, ProductsService, UsersService } from "@/middleware";
import { Loader2 } from 'lucide-react';
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import Link from "next/link";

// Re-use your skeleton for loading
const TicketFormSkeleton = () => (
    <div className="p-4"><div className="border border-gray-700 p-6 rounded-lg bg-gray-900 shadow-xl animate-pulse"><div className="h-7 w-2/3 bg-gray-700 rounded mb-8"></div>{[1, 2].map(index => (<div key={index} className="border-b border-gray-700 pb-4 mb-4"><div className="grid grid-cols-4 gap-4 mb-2"><div className="h-3 w-1/2 bg-gray-700 rounded"></div><div className="h-3 w-1/2 bg-gray-700 rounded"></div><div className="h-3 w-1/4 bg-gray-700 rounded col-span-2"></div></div><div className="grid grid-cols-4 gap-4 items-start"><div><div className="h-10 bg-gray-700 rounded-md w-full"></div></div><div><div className="h-10 bg-gray-700 rounded-md w-full"></div></div><div className="col-span-2"><div className="h-20 bg-gray-700 rounded-md w-full"></div></div></div><div className="flex justify-end mt-4"><div className="h-9 w-24 bg-blue-700 rounded-md"></div></div></div>))}<div className="mt-8 flex justify-center"><div className="h-12 w-48 bg-blue-700 rounded-md"></div></div></div></div>
);


// ❌ Removed the interface for props as we are using the hook
// interface SubTicketPageParams { params: { parent_id: string }; }

// ❌ Removed props from function signature
export default function AddSubTicketPage() { 
    // 🌟 FIX 1: Use the useParams hook to get the URL parameters
    const params = useParams();
    const rawId = params.parent_id as string; 
    
    // Use useMemo to safely parse the ID
    const parentId = useMemo(() => {
        if (rawId && !isNaN(parseInt(rawId))) {
            return parseInt(rawId);
        }
        return NaN;
    }, [rawId]); // Depend on the raw ID string
    
    // 💡 The rest of the state remains the same
    const [allUsers, setAllUsers] = useState<User[]>([]);
    const [allSkus, setAllSkus] = useState<Product[]>([]);
    const [parentTicket, setParentTicket] = useState<TicketBifurcation | null>(null);
    const [loading, setLoading] = useState(true);
    const [overdueInfo, setOverdueInfo] = useState<{ is_bypassed: boolean, overdue_tickets: any[] } | null>(null);

    useEffect(() => {
        const loadData = async () => {
            // Check for NaN or an invalid number
            if (isNaN(parentId) || parentId <= 0) {
                setLoading(false);
                return;
            }
            
            try {
                const [users, allSkusRes, parentTicketRes, overdueResponse] = await Promise.all([
                    UsersService.getAllUser(),
                    ProductsService.getAllProducts(),
                    TicketServices.getTicketById(parentId), // Fetch parent details
                    TicketServices.getMyOverdueTickets()
                ]);
                
                console.log("API Response (raw):", parentTicketRes); 
                
                setAllUsers(users);
                setAllSkus(allSkusRes);
                setOverdueInfo(overdueResponse);
                
                // 🌟 FIX 2: Set the state directly to the response, not .data
                setParentTicket(parentTicketRes as TicketBifurcation); 

            } catch (error) {
                console.error("Error loading sub-ticket data:", error);
                setParentTicket(null); // Clear parent on error
            } finally {
                setLoading(false);
            }
        };
        loadData();
    }, [parentId]); // Dependency array is now clean

    if (loading) return <TicketFormSkeleton />;
    
    // Handle case where parent ticket couldn't be loaded or doesn't exist
    if (isNaN(parentId) || !parentTicket) {
        return (
            <div className="p-8 text-center text-red-500">
                <h1 className="text-3xl font-bold">Error</h1>
                {/* Displaying rawId for debugging */}
                <p>Could not load details for Parent Ticket ID: **{rawId || 'NaN'}**.</p>
                <p className="text-sm text-gray-400 mt-2">Please ensure the parent ID in the URL is a valid number and the ticket exists.</p>
            </div>
        );
    }

    if (overdueInfo && !overdueInfo.is_bypassed && overdueInfo.overdue_tickets && overdueInfo.overdue_tickets.length > 0) {
        return (
          <div className="p-8 max-w-4xl mx-auto mt-10">
            <div className="bg-red-50 border-l-4 border-red-500 p-6 rounded-r-lg shadow-md dark:bg-gray-800 dark:border-red-600">
              <div className="flex items-start">
                <div className="flex-shrink-0">
                  <svg className="h-6 w-6 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <div className="ml-3">
                  <h3 className="text-lg font-medium text-red-800 dark:text-red-400">
                    Action Required: Unresolved Overdue Tickets
                  </h3>
                  <div className="mt-2 text-sm text-red-700 dark:text-red-300">
                    <p>
                      You have pending tickets that have passed their deadline. You must resolve these tickets first 
                      (by revising the deadline or marking them as completed) before you can create new sub-tickets.
                    </p>
                    <ul className="mt-4 list-disc pl-5 space-y-1">
                      {overdueInfo.overdue_tickets.map((t, idx) => (
                        <li key={idx}>
                          <Link href={`/project-house/overview?ticket_type=${t.ticket_type}`} className="font-bold underline hover:text-red-900">
                            #{t.project_id} - {t.project_name}
                          </Link> 
                          {" "}(Deadline: {t.revised_deadline || t.deadline_date}) - Status: {t.status}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-6">
                    <Link href="/project-house/Tickets" className="bg-red-600 text-white px-4 py-2 rounded shadow hover:bg-red-700 transition">
                      Go to Tickets
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
    }

    return (
        <SubTicketForm
            allUsers={allUsers}
            allSkus={allSkus}
            initialParentId={parentId}
            parentTicket={parentTicket}
        />
    );
}