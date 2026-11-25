"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { Send, AlertCircle, ArrowLeft, Sparkles, Edit3 } from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

const NPD_COLLECTIONS = [
  "Winter collection 2026-27",
  "Wedding collection 2026-27",
  "Gifting collection 2026-27",
  "Avant Garde 2026-27",
  "Festive collection 2026-27",
] as const;

const npdTicketSchema = z.object({
  project_name: z.string().min(3, "Project name must be at least 3 characters"),
  deadline: z.string().min(1, "Deadline is required"),
  collection: z.string().min(1, "Collection is required"),
  custom_collection: z.string().optional(),
  remarks: z.string().optional(),
});

type NpdTicketFormType = z.infer<typeof npdTicketSchema>;

export default function AddNpdTicketPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCustomCollection, setIsCustomCollection] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<NpdTicketFormType>({
    resolver: zodResolver(npdTicketSchema),
    defaultValues: {
      project_name: "",
      deadline: "",
      collection: "Winter collection 2026-27",
      custom_collection: "",
      remarks: "",
    },
  });

  const selectedCollection = watch("collection");

  const handleCollectionSelect = (val: string) => {
    if (val === "custom") {
      setIsCustomCollection(true);
      setValue("collection", "custom");
    } else {
      setIsCustomCollection(false);
      setValue("collection", val);
    }
  };

  const onSubmit = async (data: NpdTicketFormType) => {
    setIsSubmitting(true);
    const finalCollection =
      isCustomCollection && data.custom_collection?.trim()
        ? data.custom_collection.trim()
        : data.collection === "custom"
        ? (data.custom_collection?.trim() || "Winter collection 2026-27")
        : data.collection;

    try {
      await NpdTicketServices.createNpdTicket({
        project_name: data.project_name,
        deadline: data.deadline,
        collection: finalCollection,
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

          {/* Collection Name */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1.5">
                <Sparkles size={13} className="text-indigo-500" /> Collection *
              </label>
              <button
                type="button"
                onClick={() => {
                  const nextCustom = !isCustomCollection;
                  setIsCustomCollection(nextCustom);
                  if (!nextCustom) {
                    setValue("collection", "Winter collection 2026-27");
                  } else {
                    setValue("collection", "custom");
                  }
                }}
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Edit3 size={12} />
                {isCustomCollection ? "Choose from standard list" : "+ Enter custom text"}
              </button>
            </div>

            {/* Quick-select pills */}
            {!isCustomCollection && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                {NPD_COLLECTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setValue("collection", c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                      selectedCollection === c
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {!isCustomCollection ? (
              <select
                {...register("collection")}
                onChange={(e) => handleCollectionSelect(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-colors text-sm font-medium"
              >
                {NPD_COLLECTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="custom">Other / Custom Collection (type free text)...</option>
              </select>
            ) : (
              <div className="space-y-1">
                <input
                  type="text"
                  {...register("custom_collection")}
                  className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-colors text-sm"
                  placeholder="Enter custom collection name (e.g. Resort Collection 2026-27)..."
                  autoFocus
                />
                <p className="text-[11px] text-gray-400">
                  Tip: Standard postfix is <span className="font-semibold text-gray-600 dark:text-gray-300">2026-27</span>.
                </p>
              </div>
            )}
            {errors.collection && (
              <p className="text-red-500 text-xs mt-1">{errors.collection.message}</p>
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
