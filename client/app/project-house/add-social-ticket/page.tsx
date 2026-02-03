"use client";

import { Suspense, useEffect, useState } from "react";
import SocialTicketForm from "@/components/project/add-social-ticket-form"; // We will create this next
import { User } from "@/middleware/models/User";
import { UsersService } from "@/middleware";
import { useSearchParams } from "next/navigation";
/**
 * Skeleton UI for the Social Ticket Form
 */
const SocialTicketSkeleton = () => {
  return (
    <div className="p-4 max-w-4xl mx-auto">
      <div className="border border-gray-700 p-6 rounded-lg bg-gray-900 animate-pulse">
        <div className="h-8 w-1/3 bg-gray-800 rounded mb-6"></div>
        <div className="grid grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="h-10 bg-gray-800 rounded"></div>
            <div className="h-10 bg-gray-800 rounded"></div>
          </div>
          <div className="space-y-4">
            <div className="h-10 bg-gray-800 rounded"></div>
            <div className="h-32 bg-gray-800 rounded"></div>
          </div>
        </div>
        <div className="mt-8 flex justify-center">
          <div className="h-12 w-48 bg-blue-800 rounded-md"></div>
        </div>
      </div>
    </div>
  );
};

export default function AddSocialTicketPage() {
  // useSearchParams must be inside a Suspense boundary in Next.js Client Components
  return (
    <Suspense fallback={<SocialTicketSkeleton />}>
      <AddSocialTicketContent />
    </Suspense>
  );
}

function AddSocialTicketContent() {
  const searchParams = useSearchParams();
  const parentId = searchParams.get("parent_id"); // Get the parent_id from URL
  
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      try {
        const users = await UsersService.getAllUser();
        setAllUsers(users);
      } catch (error) {
        console.error("Error loading users", error);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  if (loading) return <SocialTicketSkeleton />;

  return (
    <div className="p-4">
      {/* Pass the parentId down to the form */}
      <SocialTicketForm allUsers={allUsers} parentId={parentId ? parseInt(parentId) : undefined} />
    </div>
  );
}