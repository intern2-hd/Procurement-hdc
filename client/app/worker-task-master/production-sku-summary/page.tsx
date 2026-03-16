"use client";

import { useQuery } from "@tanstack/react-query";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";
import ProductionSkuDashboard from "@/components/Production/ProductionSkuDashboard";
import { Loader2 } from "lucide-react";

/**
 * 🦴 Skeleton Loader
 * Designed to look like the dashboard structure to prevent layout shift.
 */
const DashboardSkeleton = () => (
  <div className="container mx-auto py-8 px-4 space-y-8 bg-black min-h-screen">
    <div className="flex justify-between items-end mb-10">
      <div className="space-y-3">
        <div className="h-8 bg-gray-800 rounded-md w-64 animate-pulse"></div>
        <div className="h-4 bg-gray-900 rounded-md w-96 animate-pulse"></div>
      </div>
      <div className="h-10 bg-gray-800 rounded-md w-32 animate-pulse"></div>
    </div>
    
    {/* Grid Skeleton */}
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="h-48 bg-gray-900/50 border border-gray-800 rounded-2xl p-5 space-y-4">
          <div className="flex justify-between">
            <div className="h-6 bg-gray-800 rounded w-24"></div>
            <div className="h-6 bg-gray-800 rounded-full w-12"></div>
          </div>
          <div className="h-12 bg-gray-800/50 rounded-lg w-full"></div>
          <div className="flex gap-2">
            <div className="h-8 bg-gray-800 rounded w-full"></div>
            <div className="h-8 bg-gray-800 rounded w-full"></div>
          </div>
        </div>
      ))}
    </div>
  </div>
);

export default function ProductionSkuSummaryPage() {
  // 1. Fetch active production tickets/tasks
  const {
    data: ticketsRes,
    isLoading: isTicketsLoading,
    isRefetching: isRefetchingTickets,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["production-summary-tickets"],
    queryFn: () => TicketServices.ProductionTicket(),
    staleTime: 1000 * 60 * 3, // 3 minutes
  });

  // 2. Fetch Workers (Karigars) for assignment comparison
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["production-workers"],
    queryFn: () => UsersService.getAllWorkers(),
    staleTime: 1000 * 60 * 10,
  });

  // Global Refresh Function
  const handleRefresh = async () => {
    await Promise.all([refetchTickets(), refetchUsers()]);
  };

  // Loading State
  if (isTicketsLoading || isUsersLoading) {
    return <DashboardSkeleton />;
  }

  // Data Extraction
  const tickets = ticketsRes?.data || ticketsRes || [];
  const workers = usersRes?.data || usersRes || [];

  console.log("Production Tickets for Summary:", tickets);
  console.log("Workers for Efficiency Comparison:", workers);

  return (
    <main className="min-h-screen bg-black text-white selection:bg-yellow-500/30">
      <div className="container mx-auto py-8 px-4">
        
        {/* Header Section */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-end mb-10 gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-4xl font-extrabold tracking-tighter text-white">
                SKU Production <span className="text-yellow-500">Summary</span>
              </h1>
              {(isRefetchingTickets) && (
                <Loader2 className="w-5 h-5 animate-spin text-yellow-500" />
              )}
            </div>
            <p className="text-gray-400 text-lg font-medium">
              Real-time efficiency tracking and smart worker allocation.
            </p>
          </div>

          <button
            onClick={handleRefresh}
            disabled={isRefetchingTickets}
            className="group relative px-6 py-3 bg-white text-black font-bold rounded-xl hover:bg-yellow-500 transition-all duration-300 disabled:opacity-50"
          >
            {isRefetchingTickets ? "Syncing..." : "Refresh Stats"}
          </button>
        </header>

        {/* 🚀 SMART DASHBOARD COMPONENT 
            This component will now handle the logic for calling 
            ProductionTaskServices.getSkuEfficiencyComparison for each SKU.
        */}
        <ProductionSkuDashboard 
          initialTickets={tickets} 
          workers={workers} 
        />
        
      </div>
    </main>
  );
}