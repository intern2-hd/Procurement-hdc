"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { Send, AlertCircle, ArrowLeft } from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

const npdTicketSchema = z.object({
  project_name: z.string().min(3, "Project name must be at least 3 characters"),
  deadline: z.string().min(1, "Deadline is required"),
  remarks: z.string().optional(),
});

type NpdTicketFormType = z.infer<typeof npdTicketSchema>;

export default function AddNpdTicketPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<NpdTicketFormType>({
    resolver: zodResolver(npdTicketSchema),
    defaultValues: {
      project_name: "",
      deadline: "",
      remarks: "",
    },
  });

  const onSubmit = async (data: NpdTicketFormType) => {
    setIsSubmitting(true);
    try {
      await NpdTicketServices.createNpdTicket({
        project_name: data.project_name,
        deadline: data.deadline,
        remarks: data.remarks || undefined,
      });
      toast.success("NPD Ticket created successfully!");
      queryClient.invalidateQueries({ queryKey: ["npd-tickets"] });
      router.push("/project-house/npd-tickets");
    } catch (err: any) {
      toast.error(err.message || "Failed to create NPD ticket");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 p-6">
      {/* Back to list link */}
      <div className="flex items-center gap-2">
        <Link
          href="/project-house/npd-tickets"
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft size={16} /> Back to NPD Tickets
        </Link>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Header Block */}
        <div className="flex justify-between items-center bg-white dark:bg-gray-900 p-6 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Create New NPD Ticket</h2>
            <p className="text-gray-500 dark:text-gray-400 text-sm">
              Raise a new ticket for New Product Development
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-xl shadow-sm transition-colors space-y-6">
          {/* Product Name */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
              Product Name *
            </label>
            <input
              type="text"
              {...register("project_name")}
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-colors"
              placeholder="Enter product name..."
            />
            {errors.project_name && (
              <p className="text-red-500 text-xs mt-1">{errors.project_name.message}</p>
            )}
          </div>

          {/* Deadline */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
              Deadline *
            </label>
            <input
              type="date"
              {...register("deadline")}
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-colors"
            />
            {errors.deadline && (
              <p className="text-red-500 text-xs mt-1">{errors.deadline.message}</p>
            )}
          </div>

          {/* Remarks */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
              Remarks (Optional)
            </label>
            <textarea
              {...register("remarks")}
              rows={4}
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-colors resize-none"
              placeholder="Add details, notes, or requirements..."
            />
          </div>
        </div>

        {/* Submit Section */}
        <div className="flex flex-col items-center gap-4">
          <button
            type="submit"
            disabled={isSubmitting}
            className={`flex items-center gap-3 px-12 py-4 rounded-xl font-bold transition-all shadow-md ${
              isSubmitting
                ? "bg-blue-400 dark:bg-blue-900 text-white cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-700 text-white hover:scale-[1.02]"
            }`}
          >
            {isSubmitting ? (
              "Creating NPD Ticket..."
            ) : (
              <>
                <Send size={20} /> Create Ticket
              </>
            )}
          </button>

          {Object.keys(errors).length > 0 && (
            <div className="flex items-center gap-2 text-red-500 text-sm bg-red-50 dark:bg-red-950/30 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900 animate-bounce">
              <AlertCircle size={16} />
              <span>Please fill in all required fields correctly.</span>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
