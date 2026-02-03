"use client";

import { useQuery } from "@tanstack/react-query";
import { UsersService } from "@/middleware";
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";
// Ensure this path points to your newly created Table component
import SocialTicketTable from "@/components/project/socialTicketPreview"; 

const SocialTicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="flex justify-between items-center mb-8">
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-48 animate-pulse"></div>
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-32 animate-pulse"></div>
    </div>
    <div className="animate-pulse space-y-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-24 bg-gray-100 dark:bg-gray-800/50 rounded-2xl w-full"></div>
      ))}
    </div>
  </div>
);

export default function SocialTicketsPageClient() {
  // 📱 Fetch Social Tickets - Cached for 2 minutes
  const {
    data: socialTicketsRes,
    isLoading: isTicketsLoading,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["social-tickets"],
    queryFn: () => SocialTicketServices.getSocialTickets(),
    staleTime: 1000 * 60 * 2, 
  });

  // 👥 Fetch users - Cached for 5 minutes (shared across the app)
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 5,
  });

  const handleRefresh = async () => {
    // Parallel refresh
    await Promise.all([refetchTickets(), refetchUsers()]);
  };

  if (isTicketsLoading || isUsersLoading) return <SocialTicketsSkeleton />;

  const tickets = socialTicketsRes?.data || socialTicketsRes || [];
  console.log("Social Tickets Data:", tickets);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black transition-colors duration-300">
      <div className="max-w-[1600px] mx-auto p-4 md:p-8 lg:p-10">
        
        {/* We pass the tickets directly to our new modern table component */}
        <SocialTicketTable 
          tickets={tickets}
          allUsers={usersRes || []}
          onRefresh={handleRefresh} 
        />

      </div>
    </div>
  );
}