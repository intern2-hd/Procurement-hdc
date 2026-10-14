"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import { UsersService } from "@/middleware";
import { User } from "@/middleware/models/User";
import { Combobox } from "./ui/combobox";

// ---------------------
// Zod Schema (Updated)
// ---------------------
const gateEntrySchema = z.object({
  is_inward: z.preprocess((val) => val === "true" || val === true, z.boolean()),
  location: z.enum(["Ahmedabad", "Delhi"]),
  parcel_name: z.string().min(1, "Vendor Name is required"),
  packet_count: z.coerce.number().min(1, "Minimum 1 packet").max(9999),
  bill_no: z.string().min(1, "Bill number is required"),
  owner: z.string().optional(),
});

type GateEntryFormType = z.infer<typeof gateEntrySchema>;

export default function EntryForm() {
  const [loading, setLoading] = useState(false);
  const [users, setUsers] = useState<User[]>([]);

  const fetchUsers = async () => {
    try {
      const res = await UsersService.getAllUser();
      if (res) {
        setUsers(res);
      }
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  // 👉 Modal state
  const [successEntry, setSuccessEntry] = useState<string | null>(null);

  const form = useForm<GateEntryFormType>({
    resolver: zodResolver(gateEntrySchema),
    defaultValues: {
      is_inward: true,
      location: "Ahmedabad",
      parcel_name: "",
      packet_count: 1,
      bill_no: "",
    },
  });

  // Default to stored location from localStorage (only if valid specific location, never 'All')
  useEffect(() => {
    if (typeof window !== "undefined") {
      const storedLoc = localStorage.getItem("procurement_process_location");
      if (storedLoc && (storedLoc === "Ahmedabad" || storedLoc === "Delhi")) {
        form.setValue("location", storedLoc);
      } else {
        form.setValue("location", "Ahmedabad");
      }
    }
  }, [form]);

  const handleSubmit = async (data: GateEntryFormType) => {
    setLoading(true);

    try {
      const response: any = await GateEntryPointService.createGateEntry({
        ...data,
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
    <Form {...form}>
      {/* FORM */}
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="max-w-xl mx-auto p-4"
      >
        <div className="border border-gray-200 dark:border-gray-800 p-6 rounded-xl bg-white dark:bg-gray-900 shadow-lg space-y-6">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            Add Gate Entry
          </h1>
          <FormField
            control={form.control}
            name="location"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">Location *</FormLabel>
                <Select onValueChange={field.onChange} value={field.value || "Ahmedabad"}>
                  <FormControl>
                    <SelectTrigger className="w-full bg-white dark:bg-slate-950 border-slate-300">
                      <SelectValue placeholder="Select Location" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="Ahmedabad">Ahmedabad</SelectItem>
                    <SelectItem value="Delhi">Delhi</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage className="text-xs text-red-500" />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="is_inward"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Gate Pass Type *
                </FormLabel>
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value ? "true" : "false"}
                >
                  <FormControl>
                    <SelectTrigger className="w-full bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800 focus:ring-2 focus:ring-blue-500">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="true" className="cursor-pointer py-2">
                      <span className="flex items-center gap-2">
                        Gate IN (Inward)
                      </span>
                    </SelectItem>
                    <SelectItem value="false" className="cursor-pointer py-2">
                      <span className="flex items-center gap-2">
                        Gate OUT (Outward)
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage className="text-xs text-red-500" />
              </FormItem>
            )}
          />

          {/* Vendor Name */}
          <FormField
            control={form.control}
            name="parcel_name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">Party Name *</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="Enter party name" />
                </FormControl>
                <FormMessage className="text-xs text-red-500" />
              </FormItem>
            )}
          />

          {/* Packet Count */}
          <FormField
            control={form.control}
            name="packet_count"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  No. Of Cartons *
                </FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    {...field}
                    placeholder="Enter packet count"
                  />
                </FormControl>
                <FormMessage className="text-xs text-red-500" />
              </FormItem>
            )}
          />

          {/* Bill No */}
          <FormField
            control={form.control}
            name="bill_no"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Bill Number/Challan/Doc No *
                </FormLabel>
                <FormControl>
                  <Input {...field} placeholder="Enter bill number" />
                </FormControl>
                <FormMessage className="text-xs text-red-500" />
              </FormItem>
            )}
          />

          {/* Owner */}
          <FormField
            control={form.control}
            name="owner"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-sm font-medium">
                  Owner (Optional)
                </FormLabel>
                <Combobox
                  options={users.map((user) => ({
                    label: `${user.email.split("@")[0]}`,
                    value: String(user.id),
                  }))}
                  value={field.value || ""}
                  onChange={field.onChange}
                  placeholder="Select Owner"
                />
                <FormMessage className="text-xs text-red-500" />
              </FormItem>
            )}
          />

          {/* Submit Button */}
          <div className="pt-4">
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 text-lg flex items-center justify-center"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Submit"}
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
    </Form>
  );
}
