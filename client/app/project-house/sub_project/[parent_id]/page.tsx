"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { User } from "@/middleware/models/User";
import { Product, ProductsService, UsersService } from "@/middleware";
import SubProjectDetails from "@/components/project/subProjectDetails";

const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function SubProjectDeatailsPage() {
  const params = useParams();
  const rawId = params.parent_id as string;

  const parentId = useMemo(() => {
    if (rawId && !isNaN(parseInt(rawId))) {
      return parseInt(rawId);
    }
    return NaN;
  }, [rawId]);

  useEffect(() => {
    const start = performance.now();

    return () => {
      const end = performance.now();
      console.log("⏱ subProjectDeatils mount -> unmount", (end - start).toFixed(2), "ms");
    }

  }, [])

  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [allSkus, setAllSkus] = useState<Product[]>([]);
  const [ticketSubTickets, setTicketSubTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // ✅ Move function outside the effect
  const loadData = async () => {
    if (isNaN(parentId) || parentId <= 0) return;

    setLoading(true);
    try {
      const [usersRes, allSkusRes, ticketDataRes] = await Promise.all([
        UsersService.getAllUser(),
        ProductsService.getAllProducts(),
        TicketServices.getTicketsSubTickets(parentId),
      ]);

      setAllSkus(allSkusRes);
      console.log("allSkusRes", allSkusRes);
      setAllUsers(usersRes);
      setTicketSubTickets(ticketDataRes);

      console.log("✅ Sub-Project Details fetched:", ticketDataRes);
    } catch (error) {
      console.error("❌ Error fetching Sub-Project Details:", error);
    } finally {
      setLoading(false);
    }
  };

  // ✅ Now use it here safely
  useEffect(() => {
    loadData();
  }, [parentId]);

  if (loading) return <TicketsSkeleton />;



  return (
    <SubProjectDetails
      allUsers={allUsers}
      subTickets={ticketSubTickets}

      allSkus={allSkus}
      onRefresh={loadData} // ✅ Works now
    />
  );
}
