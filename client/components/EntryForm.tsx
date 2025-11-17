"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";

// ---------------------
// Zod Schema (Updated)
// ---------------------
const gateEntrySchema = z.object({
  vendor_name: z.string().min(1, "Vendor Name is required"),
  packet_count: z.coerce.number().min(1, "Minimum 1 packet").max(9999),
  bill_no: z.string().min(1, "Bill number is required"),
});

type GateEntryFormType = z.infer<typeof gateEntrySchema>;

export default function EntryForm() {
  const [loading, setLoading] = useState(false);

  // 👉 Modal state
  const [successEntry, setSuccessEntry] = useState<string | null>(null);

  const form = useForm<GateEntryFormType>({
    resolver: zodResolver(gateEntrySchema),
    defaultValues: {
      vendor_name: "",
      packet_count: 1,
      bill_no: "",
    },
  });

  const handleSubmit = async (data: GateEntryFormType) => {
    setLoading(true);

    try {
      const response: any = await GateEntryPointService.createGateEntry({
        ...data,
        // entry_no automatically added by backend increment
      });

      if (!response || response.error) {
        throw new Error(response?.error || "Failed to create gate entry");
      }

      const generatedNo = response?.gate_entry?.gate_entry_no || "N/A";

      // Show Popup with Entry Number
      setSuccessEntry(generatedNo);

      // Auto-close after 25 seconds → redirect
      setTimeout(() => {
        window.location.href = "/procurement/process";
      }, 25000);

    } catch (err) {
      console.error(err);
      toast.error("Something went wrong!");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* FORM */}
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="max-w-xl mx-auto p-4"
      >
        <div className="border border-gray-200 dark:border-gray-800 p-6 rounded-xl bg-white dark:bg-gray-900 shadow-lg space-y-6">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            Add Gate Entry
          </h1>

          {/* Vendor Name */}
          <div>
            <label className="text-sm font-medium block mb-1">
              parcel Name *
            </label>
            <Input
              {...form.register("vendor_name")}
              placeholder="Enter vendor name"
            />
            {form.formState.errors.vendor_name && (
              <p className="text-red-500 text-xs mt-1">
                {form.formState.errors.vendor_name.message}
              </p>
            )}
          </div>

          {/* Packet Count */}
          <div>
            <label className="text-sm font-medium block mb-1">
              No. Of Cartons *
            </label>
            <Input
              type="number"
              {...form.register("packet_count")}
              placeholder="Enter packet count"
            />
            {form.formState.errors.packet_count && (
              <p className="text-red-500 text-xs mt-1">
                {form.formState.errors.packet_count.message}
              </p>
            )}
          </div>

          {/* Bill No */}
          <div>
            <label className="text-sm font-medium block mb-1">
              Bill Number *
            </label>
            <Input
              {...form.register("bill_no")}
              placeholder="Enter bill number"
            />
            {form.formState.errors.bill_no && (
              <p className="text-red-500 text-xs mt-1">
                {form.formState.errors.bill_no.message}
              </p>
            )}
          </div>

          {/* Submit Button */}
          <div className="pt-4">
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 text-lg flex items-center justify-center"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                "Submit"
              )}
            </Button>
          </div>
        </div>
      </form>

      
      {successEntry && (
        <div className="fixed inset-0 bg-black bg-opacity-40 flex justify-center items-center z-50 p-4">
          <div className="bg-white dark:bg-gray-900 w-full max-w-md rounded-xl shadow-xl p-6 text-center">
            <h2 className="text-2xl font-bold text-green-600">
              Gate Entry Created!
            </h2>

            <p className="mt-3 text-lg font-medium">
              Entry Number:
              <span className="text-blue-600 font-semibold ml-2">
                {successEntry}
              </span>
            </p>

            <p className="mt-2 text-gray-500 text-sm">
              Redirecting in 25 seconds...
            </p>

            <Button
              className="mt-5 w-full"
              onClick={() => (window.location.href = "/procurement/process")}
            >
              Close & Go to Process Page
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
