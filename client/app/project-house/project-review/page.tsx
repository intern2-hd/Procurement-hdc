"use client";
import { useEffect, useState } from "react";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ProductsService, UsersService } from "@/middleware";
import ProjectReview from "@/components/project/project-review";

const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function ProjectReviewPage() {
  const [tickets, setTickets] = useState([]);
  const [users, setUsers] = useState([]);
  const [allSkus, setAllSkus] = useState([]);
  const [isLoadingTickets, setLoadingTickets] = useState(true);
  const [isLoadingSkus, setLoadingSkus] = useState(true);
  

  /** 1) fetch tickets + users first (fast) */useEffect(()=>{
  const start = performance.now();

  return ()=>{
    const end = performance.now();
    console.log("⏱ ProjectReviewPage mount -> unmount", (end - start).toFixed(2), "ms");
  }

},[])
  const fetchPrimary = async () => {
    setLoadingTickets(true);
    try {
      const [ticketsRes, usersRes] = await Promise.all([
        TicketServices.getAllTicketsSubTickets(),
        UsersService.getAllUser(),
      ]);

      setTickets(ticketsRes.data || ticketsRes || []);
      setUsers(usersRes.data || usersRes || []);
    } catch (e) {
      console.error("failed primary load", e);
      setTickets([]);
      setUsers([]);
    } finally {
      setLoadingTickets(false);
    }
  };

  /** 2) SKUs lazy fetch AFTER primary UI visible */
  const fetchSkus = async () => {
    setLoadingSkus(true);
    try {
      const skusRes = await ProductsService.getAllProducts();
      setAllSkus(skusRes.data || skusRes || []);
    } catch (e) {
      console.error("failed sku fetch", e);
      setAllSkus([]);
    } finally {
      setLoadingSkus(false);
    }
  };

  useEffect(() => {
    fetchPrimary();
  }, []);

  useEffect(() => {
    // small delay - page show first then sku comes
    const t = setTimeout(() => {
      fetchSkus();
    }, 150);
    return () => clearTimeout(t);
  }, []);

  const handleRefresh = async () => {
    await fetchPrimary();
    // refresh sku optional or skip (better performance)
    // fetchSkus();  <-- optional
  };

  if (isLoadingTickets) return <TicketsSkeleton />;

  return (
    <ProjectReview
      tickets={tickets}
      allUsers={users}
      onRefresh={handleRefresh}
      allskus={allSkus}         // will come lazy later
      isSkusLoading={isLoadingSkus} // you can use this inside projectReview to show small badge loading skus
    />
  );
}
