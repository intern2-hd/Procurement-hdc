"use client";

import { useEffect, useState } from "react";
import TicketForm from "@/components/project/add-ticket-form"

import { User } from "@/middleware/models/User";
import { Product, ProductsService, UsersService } from "@/middleware";

/**
 * Renders a skeleton UI that mimics the structure of the TicketForm 
 * during data loading.
 */
const TicketFormSkeleton = () => {
  const PlaceholderInput = (props: { className?: string }) => (
    <div className={`h-10 bg-gray-700  dark:bg-gray-800 rounded-md ${props.className || 'w-full'}`}></div>
  );

  return (
    <div className="p-4">
      <div className="border border-gray-700 dark:border-gray-800 p-6 rounded-lg bg-gray-900 dark:bg-gray-900 shadow-xl animate-pulse dark:text-white">
        
        {/* Title Skeleton */}
        <div className="h-7 w-2/3 bg-gray-700 dark:bg-gray-800 rounded mb-8"></div>
        
        {/* Mock Two Ticket Rows */}
        {[1, 2].map(index => (
          <div
            key={index}
            className="border-b border-gray-700 dark:border-gray-800 pb-4 mb-4"
          >
            {/* Field Labels Skeleton */}
            <div className="grid grid-cols-4 gap-4 mb-2">
              <div className="h-3 w-1/2 bg-gray-700 dark:bg-gray-800 rounded"></div>
              <div className="h-3 w-1/2 bg-gray-700 dark:bg-gray-800 rounded"></div>
              <div className="h-3 w-1/4 bg-gray-700 dark:bg-gray-800 rounded col-span-2"></div>
            </div>

            {/* Input/Select Placeholders */}
            <div className="grid grid-cols-4 gap-4 items-start">
              
              {/* Owner */}
              <div><PlaceholderInput /></div>

              {/* Deadline */}
              <div><PlaceholderInput /></div>

              {/* Remarks (spans 2 columns) */}
              <div className="col-span-2">
                <div className="h-20 bg-gray-700 dark:bg-gray-800 rounded-md w-full"></div>
              </div>
            </div> 

            {/* Action Button Placeholder */}
            <div className="flex justify-end mt-4">
              <div className="h-9 w-24 bg-blue-700 dark:bg-blue-800 rounded-md"></div>
            </div>
          </div>
        ))}

        {/* Submit Button Placeholder */}
        <div className="mt-8 flex justify-center">
          <div className="h-12 w-48 bg-blue-700 dark:bg-blue-800 rounded-md"></div>
        </div>
      </div>
    </div>
  );
};

export default function AddTicketPage() {
  
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [allSkus,setAllSkus] = useState<Product[]>([]);





  useEffect(() => {
    const loadData = async () => {
      try {
        // Fetch products and users concurrently
        const [allSkus, users] = await Promise.all([
          ProductsService.getAllProducts(),
          UsersService.getAllUser()
        ]);

        console.log(users,"kkkllllaaa"); // Retaining original log for context
        console.log(allSkus,"allSkus,mmmmmmkkklll"); // Retaining original log for context
        
        setAllUsers(users);
        setAllSkus(allSkus);
      } catch (error) {
        console.error("Error loading dropdowns", error);
        // Handle error state gracefully if needed
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Use the custom skeleton loader during data fetch
  if (loading) return <TicketFormSkeleton />;

  // Render the actual form once data is ready
  return <TicketForm allUsers={allUsers} allSkus={allSkus} />;
}
