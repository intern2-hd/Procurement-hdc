"use client";

import { useEffect, useState } from "react";
import EntryForm from "@/components/EntryForm"; // you will create this
import { UsersService } from "@/middleware";
import { Skeleton } from "@/components/ui/skeleton";

// ⭐ REUSABLE SKELETON INPUT FIELD
const PlaceholderInput = ({ className }: { className?: string }) => (
  <Skeleton className={`h-10 rounded-md ${className || "w-full"}`} />
);

// ⭐ SKELETON FOR WHOLE PAGE
const GateEntryFormSkeleton = () => {
  return (
    <div className="p-4">
      <div className="border border-gray-200 dark:border-gray-800 p-6 rounded-lg bg-white dark:bg-gray-900 shadow animate-pulse">
        {/* Title */}
        <div className="h-7 w-1/3 bg-gray-300 dark:bg-gray-700 rounded mb-8"></div>

        {/* FORM FIELDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="sm:col-span-2">
            <div className="h-4 w-1/4 bg-gray-300 dark:bg-gray-700 mb-2 rounded"></div>
            <PlaceholderInput className="w-full sm:w-1/2" />
          </div>

          {/* Vendor Name */}
          <div>
            <div className="h-4 w-1/4 bg-gray-300 dark:bg-gray-700 mb-2 rounded"></div>
            <PlaceholderInput />
          </div>

          {/* Packet Count */}
          <div>
            <div className="h-4 w-1/4 bg-gray-300 dark:bg-gray-700 mb-2 rounded"></div>
            <PlaceholderInput />
          </div>

          {/* Bill No */}
          <div>
            <div className="h-4 w-1/4 bg-gray-300 dark:bg-gray-700 mb-2 rounded"></div>
            <PlaceholderInput />
          </div>

          {/* PO Number */}
          <div>
            <div className="h-4 w-1/4 bg-gray-300 dark:bg-gray-700 mb-2 rounded"></div>
            <PlaceholderInput />
          </div>

          {/* Remarks */}
          <div className="sm:col-span-2">
            <div className="h-4 w-1/6 bg-gray-300 dark:bg-gray-700 mb-2 rounded"></div>
            <Skeleton className="h-24 rounded-md w-full" />
          </div>
        </div>

        {/* Submit Button */}
        <div className="mt-8 flex justify-center">
          <Skeleton className="h-12 w-40 rounded-md" />
        </div>
      </div>
    </div>
  );
};

export default function AddGateEntryPage() {
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      try {
        // Load basic dropdown data (if needed later)
        const users = await UsersService.getAllUser();
        setAllUsers(users || []);
      } catch (error) {
        console.error("Error loading gate entry dropdowns", error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  if (loading) return <GateEntryFormSkeleton />;

  return <EntryForm allUsers={allUsers} />;
}
