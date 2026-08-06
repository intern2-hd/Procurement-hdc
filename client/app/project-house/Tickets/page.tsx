"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import TicketRowGroup from "@/components/project/ticketPreview";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { UsersService } from "@/middleware";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";

const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export interface TicketPagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}

export default function TicketsPageClient() {
  const [activeTab, setActiveTab] = useState<"active" | "closed">("active");
  const userLocation = useStore((s) => s.user?.location ?? null);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  // ─── Shared location state ────────────────────────────────────────────────
  const [selectedLocation, setSelectedLocation] = useState<string>("All");
  const [isLocationLoaded, setIsLocationLoaded] = useState(false);

  useEffect(() => {
    const saved = sessionStorage.getItem("ticketPreviewLocation");
    if (saved) {
      setSelectedLocation(saved);
    } else if (userLocation) {
      setSelectedLocation(userLocation);
    }
    setIsLocationLoaded(true);
  }, [userLocation]);

  useEffect(() => {
    if (isLocationLoaded) {
      sessionStorage.setItem("ticketPreviewLocation", selectedLocation);
    }
  }, [selectedLocation, isLocationLoaded]);

  // ─── Closed tab pagination state ─────────────────────────────────────────
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(25); // 0 = All

  // Reset to page 1 when filters change
  useEffect(() => { setCurrentPage(1); }, [searchTerm, selectedLocation, perPage]);

  // ─── Active tab: plain query ──────────────────────────────────────────────
  const {
    data: activeTicketsRes,
    isLoading: isActiveTicketsLoading,
    refetch: refetchActiveTickets,
  } = useQuery({
    queryKey: ["tickets", "active", selectedLocation],
    queryFn: () => TicketServices.getTickets("active", selectedLocation),
    staleTime: 1000 * 60 * 2,
    enabled: activeTab === "active" && isLocationLoaded,
  });

  // ─── Closed tab: standard paginated query ─────────────────────────────────
  const {
    data: closedRes,
    isLoading: isClosedLoading,
    isFetching: isClosedFetching,
    refetch: refetchClosed,
  } = useQuery({
    queryKey: ["tickets", "closed", selectedLocation, searchTerm, currentPage, perPage],
    queryFn: () =>
      TicketServices.getTickets("closed", selectedLocation, searchTerm, currentPage, perPage),
    staleTime: 1000 * 60 * 2,
    enabled: activeTab === "closed" && isLocationLoaded,
    placeholderData: (prev) => prev, // keep old data while fetching new page
  });

  // ─── Users ────────────────────────────────────────────────────────────────
  const {
    data: usersRes,
    isLoading: isUsersLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ["users"],
    queryFn: () => UsersService.getAllUser(),
    staleTime: 1000 * 60 * 5,
  });

  // ─── Derived data ─────────────────────────────────────────────────────────
  const users = usersRes?.data || usersRes || [];
  const activeTickets = activeTicketsRes?.data || activeTicketsRes || [];

  const closedPage = closedRes?.data ?? closedRes;
  const closedTickets: any[] = closedPage?.tickets ?? [];
  const closedPagination: TicketPagination | null = closedPage?.pagination ?? null;

  // ─── Refresh handlers ─────────────────────────────────────────────────────
  const handleRefreshActive = async () => {
    await Promise.all([refetchActiveTickets(), refetchUsers()]);
  };
  const handleRefreshClosed = async () => {
    await Promise.all([refetchClosed(), refetchUsers()]);
  };

  return (
    <div className="p-4 space-y-4">
      <Tabs
        defaultValue="active"
        onValueChange={(val) => setActiveTab(val as "active" | "closed")}
      >
        <div className="flex justify-between items-center mb-4">
          <TabsList>
            <TabsTrigger value="active">Active Tickets</TabsTrigger>
            <TabsTrigger value="closed">Closed Tickets</TabsTrigger>
          </TabsList>
        </div>

        {/* ── Active Tab ── */}
        <TabsContent value="active">
          {isActiveTicketsLoading || isUsersLoading || !isLocationLoaded ? (
            <TicketsSkeleton />
          ) : (
            <TicketRowGroup
              tickets={activeTickets}
              allUsers={users}
              onRefresh={handleRefreshActive}
              isClosedTab={false}
              selectedLocation={selectedLocation}
              onLocationChange={setSelectedLocation}
            />
          )}
        </TabsContent>

        {/* ── Closed Tab ── */}
        <TabsContent value="closed">
          {(isClosedLoading && !closedPagination) || isUsersLoading || !isLocationLoaded ? (
            <TicketsSkeleton />
          ) : (
            <TicketRowGroup
              tickets={closedTickets}
              allUsers={users}
              onRefresh={handleRefreshClosed}
              isClosedTab={true}
              selectedLocation={selectedLocation}
              onLocationChange={setSelectedLocation}
              pagination={closedPagination}
              currentPage={currentPage}
              perPage={perPage}
              onPageChange={setCurrentPage}
              onPerPageChange={(v) => { setPerPage(v); setCurrentPage(1); }}
              isFetchingPage={isClosedFetching}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
