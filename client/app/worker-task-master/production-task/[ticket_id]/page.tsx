"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";
import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
// Import your new component
import TaskAllocation from "@/components/Production/task-allocation"; 

export default function TicketDetailsPage() {
  const params = useParams();
  const ticketId = Number(params.ticket_id);

  // 1. Fetch Ticket & BOM Details
  const { 
    data: ticketRes, 
    isLoading: isTicketLoading, 
    isError 
  } = useQuery({
    queryKey: ["production-detail", ticketId],
    queryFn: () => TicketServices.ProductionTicketDetails(ticketId),
    enabled: !!ticketId,
  });

  // 2. Fetch Users for the allocation dropdowns
  const { 
    data: usersRes, 
    isLoading: isUsersLoading 
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 10,
  });

  if (isTicketLoading || isUsersLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <span className="ml-2 text-muted-foreground">Loading Allocation Data...</span>
      </div>
    );
  }

  if (isError) return <div className="p-10 text-red-500 text-center">Error loading ticket details.</div>;

  // Normalize data
  const ticketData = ticketRes?.data || ticketRes;
  console.log("Ticket Details:", ticketData);
  const users = usersRes?.data || usersRes || [];
  
  
  const skuList = ticketData?.skus || []; 
  console.log("SKU List:", skuList);

  return (
    <div className="container mx-auto py-6 px-4">
      <div className="mb-6">
        <Link 
          href="/worker-task-master/production-task" 
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-blue-600 transition-colors"
        >
          <ArrowLeft size={16} /> Back to Queue
        </Link>
      </div>

      <div className="flex flex-col gap-6">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Allocate Tasks</h1>
          <p className="text-muted-foreground">
            Ticket: <span className="font-mono font-bold text-foreground">#{ticketId}</span> | 
            Project: <span className="font-semibold text-foreground">{ticketData?.project_name}</span>
          </p>
        </header>

        {/* Pass the data to your task-allocation component.
          It will now have access to the full list of SKUs (BOM), 
          their images, and the available workers.
        */}
        <TaskAllocation 
          ticketId={ticketId}
          items={skuList} 
          availableUsers={users}
        />
      </div>
    </div>
  );
}