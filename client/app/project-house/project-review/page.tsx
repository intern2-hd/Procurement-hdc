"use client";
import { useEffect,useState } from "react";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ProductsService, UsersService } from "@/middleware";
import ProjectReview from "@/components/project/project-review" 

const TicketsSkeleton = () => (
  <div className="container mx-auto py-8 px-4">
    <div className="animate-pulse space-y-4">
      <div className="h-10 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
      <div className="h-40 bg-gray-700 rounded w-full"></div>
    </div>
  </div>
);

export default function ProjectReviewPage(){
   const [tickets, setTickets] = useState([]);
     const [users, setUsers] = useState([]);
     const [allSkus, setAllSkus] = useState([]);
     const [isLoading, setIsLoading] = useState(true);
   
     const fetchTickets = async () => {
       setIsLoading(true);
       try {
         const [ticketsRes, usersRes, allSkusRes] = await Promise.all([
           TicketServices.getAllTicketsSubTickets(),
           UsersService.getAllUser(),
           ProductsService.getAllProducts(),

         ]);
         console.log("✅ Tickets fetched:", ticketsRes);
         setTickets(ticketsRes.data || ticketsRes || []);
         setUsers(usersRes.data || usersRes || []);
         console.log("✅ skus  ,,,..fetched:", allSkusRes);
         setAllSkus(allSkusRes || allSkusRes.data || []);
       } catch (err) {
         console.error("Failed to fetch tickets/users", err);
         setTickets([]);
         setUsers([]);
       } finally {
         setIsLoading(false);
       }
     };
   
     useEffect(() => {
       fetchTickets();
     }, []);
   
     if (isLoading) return <TicketsSkeleton />;
   
     return <ProjectReview  tickets={tickets} allUsers={users} onRefresh={fetchTickets} allskus={allSkus} />;
   }
   

