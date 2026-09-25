// components/project/sub-ticket-form.tsx

"use client";

import { useMemo, useState } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { User } from "@/middleware/models/User";
import { Product } from "@/middleware";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { toast } from "sonner";
import { TicketBifurcation } from "@/middleware/models/project-house/ticketBifurcation";
import { Loader2 } from "lucide-react";
import { Combobox } from "../ui/combobox";
import { Button } from "../ui/button"; // Assuming you have a standard Button component

// --- Type Definitions ---
export type SubTicketFormProps = {
  allUsers: User[];
  allSkus: Product[];
  initialParentId: number;
  parentTicket: TicketBifurcation;
};

// --- Static Options ---
const TICKET_TYPES = [
  { label: "Bulk", value: "Bulk" },
  { label: "Bulk-packing", value: "Bulk-packing" },
  { label: "Inventory", value: "Inventory" },
  { label: "Pendency", value: "Pendency" },
  { label: "Packaging", value: "Packaging" },
  { label: "Assembling", value: "Assembling" },
  { label: "Bulk-Ond", value: "Bulk-Ond" },
  { label: "NPD", value: "NPD" },
  { label: "PMN", value: "PMN" },
  { label: "Customization", value: "Customization" },
  { label: "Gate-Pass(GP Returnable)", value: "Gate-Pass(GP Returnable)" },
  { label: "Order", value: "Order" },
  { label: "PMN-Customer-Query", value: "PMN-Customer-Query" },
  { label: "Customization-Customer-Query", value: "Customization-Customer-Query" },
  { label: "Gate-Pass-Customer-Query", value: "Gate-Pass-Customer-Query" },
  { label: "Order-Customer-Query", value: "Order-Customer-Query" },
  { label: "NPD-Customer-Query", value: "NPD-Customer-Query" },
  { label: "Repair-Maintenance", value: "Repair-Maintenance" },
];

const DEPARTMENTS_TYPES = [
  { label: "Sales", value: "Sales" },
  { label: "Collection", value: "collection" },
  { label: "WH-Inventory", value: "WH-Inventory" },
  { label: "WH-Packaging", value: "WH-Packaging" },
  { label: "Production", value: "Production" },
  { label: "Procurement", value: "procurement" },
];

// --- ZOD Schema Definition Function ---
const createSubTicketItemSchema = (parentDeadline?: string) => {
  const parentDeadlineDate = parentDeadline ? new Date(parentDeadline) : null;

  // Base schema for a sub-ticket
  const schema = z.object({
    owner_id: z.coerce.number().min(1, "Owner is required"),
    ticket_type: z.string().min(1, "Ticket Type is required"),
    project_name: z.string().min(1, "Project Name is required"), // Making project_name mandatory
    deadline_date: z.string().min(1, "Deadline is required"),
    remarks: z.string().optional(),
    // ✨ ADDED: Assigned_department field
    Assigned_department: z.string().optional(),
    location: z.string().optional(),
  });

  // Apply refinement for the deadline comparison
  if (parentDeadlineDate) {
    return schema.refine(
      (data) => {
        const subTicketDeadline = new Date(data.deadline_date);
        // Ensure sub-ticket deadline is strictly before the parent's.
        return subTicketDeadline <= parentDeadlineDate;
      },
      {
        message: `Deadline must be BEFORE or equal to parent's deadline (${parentDeadline}).`,
        path: ["deadline_date"],
      },
    );
  }

  return schema;
};

// --- Component Definition ---
export default function SubTicketForm({
  allUsers,
  allSkus,
  initialParentId,
  parentTicket,
}: SubTicketFormProps) {
  // --- Dynamic Schema Setup ---
  const refinedSubTicketItemSchema = createSubTicketItemSchema(
    parentTicket.deadline_date,
  );

  const subTicketFormSchema = z.object({
    tickets: z
      .array(refinedSubTicketItemSchema)
      .min(1, "At least one ticket is required"),
  });

  type SubTicketFormType = z.infer<typeof subTicketFormSchema>;

  // --- Form Hooks ---
  const form = useForm<SubTicketFormType>({
    resolver: zodResolver(subTicketFormSchema),
    defaultValues: {
      tickets: [
        {
          owner_id: 0,
          ticket_type: "",
          project_name: "",
          deadline_date: "",
          remarks: "",
          // ✨ ADDED: Default value for new field
          Assigned_department: "",
          location: "Ahmedabad",
        },
      ],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "tickets",
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  // --- Options Memoization ---
  const ownerOptions = useMemo(
    () =>
      allUsers
        .filter((u) => u.name || u.email)
        .map((u) => ({
          label: u.name || u.email,
          value: String(u.id),
        })),
    [allUsers],
  );

  // --- Handlers ---
  const handleAdd = () => {
    append({
      owner_id: 0,
      ticket_type: "",
      project_name: "",
      deadline_date: "",
      remarks: "",
      // ✨ ADDED: Default value for new field on append
      Assigned_department: "",
      location: "Ahmedabad",
    });
  };

  const handleFormSubmit = async (data: SubTicketFormType) => {
    setIsSubmitting(true);
    try {
      // 1. Prepare the tickets array with the parent_id
      const ticketsArray = data.tickets.map((ticket) => ({
        ...ticket,
        parent_id: initialParentId,
      }));

      // 2. Create FormData to match the backend request.form expectation
      const formData = new FormData();

      // 3. Wrap the array in the 'tickets_data' key as a string
      formData.append("tickets_data", JSON.stringify(ticketsArray));

      // 4. Send the FormData
      await TicketServices.createTicket(formData);

      toast.success(
        `Sub-ticket(s) created successfully under Parent #${initialParentId}!`,
      );

      // Redirect back to the parent project
      window.location.href = `/project-house/sub_project/${initialParentId}`;
    } catch (error) {
      console.error("Sub-ticket creation failed:", error);
      toast.error("Failed to create sub-ticket. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Render ---
  return (
    <form onSubmit={form.handleSubmit(handleFormSubmit)} className="p-4">
      <div className="border border-gray-300 dark:border-gray-700 p-6 rounded-lg bg-white dark:bg-gray-800 shadow-xl">
        <h2 className="text-xl font-semibold mb-2 text-gray-900 dark:text-white">
          Create Sub-Ticket(s) for Parent ID:{" "}
          <span className="text-indigo-500">#{initialParentId}</span>
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
          Parent Project: **{parentTicket?.project_name || "N/A"}** | Deadline: **
          {parentTicket.deadline_date || "N/A"}**
        </p>

        {/* Dynamic Fields */}
        {fields.map((field, index) => {
          const currentTicketType = form.watch(`tickets.${index}.ticket_type`);
          const isAssembling = currentTicketType === "Assembling";

          return (
            <div
              key={field.id}
              className="border-b border-gray-200 dark:border-gray-700 pb-6 mb-6 last:border-b-0 last:pb-0"
            >
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  Ticket #{index + 1}
                </h3>
                {index > 0 && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => remove(index)}
                    className="text-xs"
                  >
                    Remove
                  </Button>
                )}
              </div>

              {/* Grid for main fields: Owner, Type, Department, Location, Name */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-4">
                {/* 1. Owner */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Owner *
                  </label>
                  <Controller
                    name={`tickets.${index}.owner_id`}
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={ownerOptions}
                        value={String(field.value || "")}
                        onChange={(selectedValue: string) => {
                          field.onChange(Number(selectedValue));
                        }}
                        placeholder="Select Owner"
                        className="w-full"
                      />
                    )}
                  />
                  {form.formState.errors.tickets?.[index]?.owner_id && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.tickets[index].owner_id?.message}
                    </p>
                  )}
                </div>

                {/* 2. Ticket Type */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Ticket Type *
                  </label>
                  <Controller
                    name={`tickets.${index}.ticket_type`}
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={TICKET_TYPES}
                        value={field.value || ""}
                        onChange={(val) => {
                          field.onChange(val);

                          if (val === "Assembling" || val === "Bulk-Ond") {
                            // force WH-Packaging
                            form.setValue(
                              `tickets.${index}.Assigned_department`,
                              "WH-Packaging",
                              { shouldDirty: true },
                            );
                          } else {
                            // clear only if it was auto-set
                            const dept = form.getValues(
                              `tickets.${index}.Assigned_department`,
                            );
                            if (dept === "WH-Packaging") {
                              form.setValue(
                                `tickets.${index}.Assigned_department`,
                                "",
                                { shouldDirty: true },
                              );
                            }
                          }
                        }}
                        placeholder="Select Type"
                        className="w-full"
                      />
                    )}
                  />
                  {form.formState.errors.tickets?.[index]?.ticket_type && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.tickets[index].ticket_type?.message}
                    </p>
                  )}
                </div>

                {/* 3. Assigned Department ✨ NEW FIELD ✨ */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Assigned Department
                  </label>
                  <Controller
                    name={`tickets.${index}.Assigned_department`}
                    control={form.control}
                    render={({ field }) => (
                      <Combobox
                        options={DEPARTMENTS_TYPES}
                        value={field.value || ""}
                        onChange={field.onChange}
                        placeholder="Select Department"
                        className="w-full"
                        disabled={isAssembling}
                      />
                    )}
                  />
                  {/* No Zod error check needed here if it's optional */}
                </div>

                {/* Location */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Location
                  </label>
                  <Controller
                    name={`tickets.${index}.location`}
                    control={form.control}
                    render={({ field }) => (
                      <select
                        {...field}
                        className="w-full border border-gray-300 rounded px-3 py-2 h-10 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                      >
                        <option value="Ahmedabad">Ahmedabad</option>
                        <option value="Delhi">Delhi</option>
                      </select>
                    )}
                  />
                </div>

                {/* 4. Project Name */}
                <div>
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Project Name *
                  </label>
                  <Controller
                    name={`tickets.${index}.project_name`}
                    control={form.control}
                    render={({ field }) => (
                      <input
                        {...field}
                        type="text"
                        placeholder="Enter a Sub-project Name"
                        className="w-full border border-gray-300 rounded px-3 py-2 h-10 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                      />
                    )}
                  />
                  {form.formState.errors.tickets?.[index]?.project_name && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.tickets[index].project_name?.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Grid for secondary fields: Deadline, Remarks */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-start">
                {/* 5. Deadline */}
                <div className="col-span-1">
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Deadline *
                  </label>
                  <Controller
                    name={`tickets.${index}.deadline_date`}
                    control={form.control}
                    render={({ field }) => (
                      <input
                        {...field}
                        type="date"
                        className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                      />
                    )}
                  />
                  {form.formState.errors.tickets?.[index]?.deadline_date && (
                    <p className="text-red-500 text-xs mt-1">
                      {form.formState.errors.tickets[index].deadline_date.message}
                    </p>
                  )}
                </div>

                {/* 6. Remarks */}
                <div className="col-span-3">
                  <label className="block text-sm font-medium text-gray-900 dark:text-white">
                    Remarks
                  </label>
                  <Controller
                    name={`tickets.${index}.remarks`}
                    control={form.control}
                    render={({ field }) => (
                      <textarea
                        {...field}
                        rows={1}
                        placeholder="Enter Remarks or instructions"
                        className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"
                      />
                    )}
                  />
                </div>
              </div>
            </div>
          );
        })}

        {/* Action Buttons */}
        <div className="mt-8 flex justify-between items-center pt-4 border-t border-gray-200 dark:border-gray-700">
          <Button
            type="button"
            variant="outline"
            onClick={handleAdd}
            className="text-green-600 border-green-600 hover:bg-green-50 dark:hover:bg-green-900/20"
          >
            + Add Another Sub-Ticket
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting}
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-6 py-3 transition-colors duration-200"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="animate-spin -ml-1 mr-3 h-5 w-5" />{" "}
                Submitting...
              </>
            ) : (
              `Submit ${fields.length} Sub-Ticket(s)`
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}
