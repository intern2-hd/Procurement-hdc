"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { ArrowLeft, Send } from "lucide-react";
import { withAuth } from "@/components/auth/withAuth";
import useStore from "@/stores/authStore";
import { UsersService } from "@/middleware";
import { NpdProjectServices } from "@/middleware/services/product-master/NpdProjectServices";

// Skeleton while users load
const FormSkeleton = () => (
  <div className="p-4">
    <div className="border border-gray-200 dark:border-gray-800 p-6 rounded-xl bg-white dark:bg-gray-900 shadow-xl animate-pulse">
      <div className="h-7 w-1/3 bg-gray-200 dark:bg-gray-800 rounded mb-8" />
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 w-1/2 bg-gray-200 dark:bg-gray-800 rounded" />
            <div className="h-10 bg-gray-200 dark:bg-gray-800 rounded" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <div className="h-3 w-1/4 bg-gray-200 dark:bg-gray-800 rounded" />
        <div className="h-20 bg-gray-200 dark:bg-gray-800 rounded" />
      </div>
      <div className="mt-8 flex justify-center">
        <div className="h-12 w-48 bg-blue-200 dark:bg-blue-900 rounded-lg" />
      </div>
    </div>
  </div>
);

function CreateNPDProjectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const validationToken = useStore((state) => state.validationToken);

  const paramStartDate = searchParams?.get("start_date") || "";

  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [projectName, setProjectName] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [startDate, setStartDate] = useState(paramStartDate);
  const [deadline, setDeadline] = useState("");
  const [remarks, setRemarks] = useState("");

  // Update startDate if query param changes
  useEffect(() => {
    if (paramStartDate) {
      setStartDate(paramStartDate);
    }
  }, [paramStartDate]);

  useEffect(() => {
    const loadUsers = async () => {
      const valid = await validationToken();
      if (!valid) {
        router.push("/auth/login");
        return;
      }
      try {
        const fetchedUsers = await UsersService.getAllUser();
        setUsers(fetchedUsers || []);
      } catch (err) {
        console.error("Failed to load users", err);
        toast.error("Failed to load users list");
      } finally {
        setLoading(false);
      }
    };
    loadUsers();
  }, []);

  const ownerOptions = useMemo(
    () =>
      users.map((u) => ({
        label: u.name ? `${u.name} (${u.email})` : u.email,
        value: String(u.id),
      })),
    [users]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!projectName.trim()) {
      toast.error("Project Name is required");
      return;
    }
    if (!ownerId) {
      toast.error("Please select an Owner");
      return;
    }

    setIsSubmitting(true);
    try {
      await NpdProjectServices.createNpdProject({
        project_name: projectName.trim(),
        owner_id: parseInt(ownerId, 10),
        start_date: startDate || undefined,
        deadline: deadline || undefined,
        remarks: remarks.trim() || undefined,
      });
      toast.success("NPD Project created successfully!");
      await queryClient.invalidateQueries({ queryKey: ["npd-projects"] });
      router.push("/product-master/npd-projects");
    } catch (err: any) {
      console.error("Failed to create NPD project", err);
      toast.error(err?.message || err?.detail || "Failed to create NPD project");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) return <FormSkeleton />;

  return (
    <div className="max-w-5xl mx-auto space-y-6 p-6">
      {/* Back link */}
      <div className="flex items-center gap-2">
        <Link
          href="/product-master/npd-projects"
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={16} /> Back to NPD Projects
        </Link>
      </div>

      {/* Form Card */}
      <form onSubmit={handleSubmit}>
        <div className="border border-gray-200 dark:border-gray-800 p-6 rounded-xl bg-white dark:bg-gray-900 shadow-xl">
          {/* Title */}
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">
              New NPD Project
            </h2>
            {startDate && (
              <span className="text-xs font-semibold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/50 px-2.5 py-1 rounded-md border border-purple-200 dark:border-purple-800">
                Starting: {startDate}
              </span>
            )}
          </div>

          {/* Fields Row */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-start mb-6">
            {/* Owner */}
            <div>
              <label className="block text-sm font-medium text-gray-900 dark:text-white mb-1.5">
                Owner <span className="text-red-500">*</span>
              </label>
              <Combobox
                options={ownerOptions}
                value={ownerId}
                onChange={(val) => setOwnerId(val)}
                placeholder="Select or Search Owner"
                searchPlaceholder="Search by name..."
                emptyMessage="No users found."
                className="w-full"
              />
            </div>

            {/* Project Name */}
            <div>
              <label className="block text-sm font-medium text-gray-900 dark:text-white mb-1.5">
                Project Name <span className="text-red-500">*</span>
              </label>
              <Input
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Enter Project Name"
              />
            </div>

            {/* Start Date */}
            <div>
              <label className="block text-sm font-medium text-gray-900 dark:text-white mb-1.5">
                Start Date
              </label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            {/* Deadline */}
            <div>
              <label className="block text-sm font-medium text-gray-900 dark:text-white mb-1.5">
                Deadline
              </label>
              <Input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>

          {/* Remarks */}
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-900 dark:text-white mb-1.5">
              Remarks
            </label>
            <Textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Enter Remarks"
              rows={3}
            />
          </div>

          {/* Divider + Submit */}
          <div className="border-t border-gray-200 dark:border-gray-800 pt-4 flex justify-center">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-12 py-2.5 text-base rounded-lg shadow-md flex items-center gap-2"
            >
              <Send className="h-4 w-4" />
              {isSubmitting ? "Submitting..." : "Submit Project"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function CreateNPDProjectPage() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <CreateNPDProjectContent />
    </Suspense>
  );
}

export default withAuth(CreateNPDProjectPage, [1, 2, 3, 4, 5, 7, 8, 10]);
