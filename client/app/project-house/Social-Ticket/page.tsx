"use client";

import { useQuery } from "@tanstack/react-query";
import { UsersService } from "@/middleware";
import SocialTicketTable from "@/components/project/socialTicketPreview";

const SocialTicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="flex justify-between items-center mb-8">
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-48 animate-pulse" />
      <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded w-32 animate-pulse" />
    </div>
    <div className="animate-pulse space-y-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-24 bg-gray-100 dark:bg-gray-800/50 rounded-2xl w-full" />
      ))}
    </div>
  </div>
);

export default function SocialTicketsPageClient() {
  // 👥 Fetch users — cached for 5 minutes (shared across the app)
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 5,
  });

  if (isUsersLoading) return <SocialTicketsSkeleton />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black transition-colors duration-300">
      <div className="max-w-[1600px] mx-auto p-4 md:p-8 lg:p-10">
        {/*
          SocialTicketTable now owns per-tab data fetching.
          It calls its own useQuery per (status, page, perPage).
        */}
        <SocialTicketTable
          allUsers={usersRes || []}
          onUsersRefresh={refetchUsers}
        />
      </div>
    </div>
  );
}