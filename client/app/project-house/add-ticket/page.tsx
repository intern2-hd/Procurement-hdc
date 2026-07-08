"use client";

import { useEffect, useState } from "react";
import TicketForm from "@/components/project/add-ticket-form"

import { User } from "@/middleware/models/User";
import { Product, ProductsService, UsersService } from "@/middleware";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import Link from "next/link";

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
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [overdueInfo, setOverdueInfo] = useState<{ is_bypassed: boolean, overdue_tickets: any[] } | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        // Fetch products, users, and overdue tickets concurrently
        const [users, products, overdueResponse] = await Promise.all([
          UsersService.getAllUser(),
          ProductsService.getAllProducts(),
          TicketServices.getMyOverdueTickets()
        ]);

        setAllUsers(users);
        setAllProducts(products);
        setOverdueInfo(overdueResponse);

      } catch (error) {
        console.error("Error loading data", error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Use the custom skeleton loader during data fetch
  if (loading) return <TicketFormSkeleton />;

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
                  (by revising the deadline or marking them as completed) before you can create new tickets.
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

  // Render the actual form once data is ready
  return <TicketForm allUsers={allUsers} allProducts={allProducts} />;
}
