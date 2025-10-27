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

// --- Props ---
export type SubTicketFormProps = {
    allUsers: User[];
    allSkus: Product[]; // Passed for SKU selection/display (if your form handles SKUs)
    initialParentId: number;
    parentTicket: TicketBifurcation;
};

const TICKET_TYPES=[
  { label: "Bulk", value: "Bulk" },
  { label: "Inventory", value: "Inventory" },
  { label: "NPD", value: "NPD" },
  { label: "PMN", value: "PMN" },
  { label: "Customization", value: "Customization" },
];


const subTicketItemSchema = z.object({
    owner_id: z.coerce.number().min(1, "Owner is required"),
    ticket_type: z.string().min(1, "Ticket Type is required"),
    project_name: z.string().optional(),
    
    // 🌟 CHANGE 1: Make deadline_date mandatory for comparison
    deadline_date: z.string().min(1, "Deadline is required for sub-tickets"), 
    
    remarks: z.string().optional(),
});

// 🌟 CHANGE 2: Define a separate type for the schema item for better clarity
type SubTicketItemType = z.infer<typeof subTicketItemSchema>;

// --- Schema (Add parent_id here for clarity, though it's dynamic) ---
// Note: You may need to add SKU/Qty fields to this schema if you manage them here.
const subTicketFormSchema = z.object({
    tickets: z
        .array(subTicketItemSchema)
        .min(1, "At least one ticket is required"),
});

type SubTicketFormType = z.infer<typeof subTicketFormSchema>;

const createSubTicketItemSchema = (parentDeadline?: string) => {
    // Convert the parent deadline string into a Date object for comparison
    const parentDeadlineDate = parentDeadline ? new Date(parentDeadline) : null;

    // Base schema for a sub-ticket
    const schema = z.object({
        owner_id: z.coerce.number().min(1, "Owner is required"),
        ticket_type: z.string().min(1, "Ticket Type is required"),
        project_name: z.string().optional(),
        
        // Make deadline required
        deadline_date: z.string().min(1, "Deadline is required"), 
        
        remarks: z.string().optional(),
    });

    // 🌟 APPLY REFINEMENT for the deadline comparison
    if (parentDeadlineDate) {
        return schema.refine(
            (data) => {
                const subTicketDeadline = new Date(data.deadline_date);
                
                // Compare sub-ticket deadline (must be STRICTLY LESS THAN) parent deadline
                // Convert to milliseconds and subtract a buffer (like 1ms) if necessary for same-day comparison,
                // but Date comparison usually works fine.
                // We ensure sub-ticket deadline is BEFORE the parent's.
                return subTicketDeadline < parentDeadlineDate;
            },
            {

                
                // Error message and path
                message: `Deadline must be BEFORE parent's deadline (${parentDeadline}).`,
                path: ["deadline_date"],
            }
        );
    }

    return schema;
};

export default function SubTicketForm({ allUsers, allSkus, initialParentId, parentTicket }: SubTicketFormProps) {
    const refinedSubTicketItemSchema = createSubTicketItemSchema(parentTicket.deadline_date);
    
    // 🌟 CHANGE 4: Create the final form schema using the refined item schema
    const subTicketFormSchema = z.object({
        tickets: z
            .array(refinedSubTicketItemSchema)
            .min(1, "At least one ticket is required"),
    });

    // Define the FormType based on the final schema
    type SubTicketFormType = z.infer<typeof subTicketFormSchema>;
    
    // ... (rest of the form setup) ...
    
    const form = useForm<SubTicketFormType>({
        // 🌟 CHANGE 5: Use the dynamically created schema
        resolver: zodResolver(subTicketFormSchema), 
        defaultValues: {
            // Ensure default value for deadline is included if it's required
            tickets: [{ owner_id: 0, ticket_type: "", project_name: "", deadline_date: "", remarks: "" }], 
        },
    });

    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "tickets",
    });

    const [isSubmitting, setIsSubmitting] = useState(false);

    const ownerOptions = useMemo(
  () =>
    allUsers
      .filter((u) => u.name || u.email)
      .map((u) => ({
        label: u.name || u.email,
        value: String(u.id),  // ✅ make sure it's a string
      })),
  [allUsers]
);


    const handleAdd = () => {
        append({ owner_id: 0, ticket_type: "", project_name: "", deadline_date: "", remarks: "" });
    };

    // --- SUBMISSION HANDLER ---
    const handleFormSubmit = async (data: SubTicketFormType) => {
        setIsSubmitting(true);
        try {
            // 🌟 KEY CHANGE: Add parent_id to EVERY sub-ticket being created
            const dataToSend = data.tickets.map(ticket => ({
                ...ticket,
                parent_id: initialParentId, // ⬅️ THIS IS THE CRITICAL FIELD
                // Ensure requester_id is set if required by API (e.g., to the current user)
            }));

            // Assuming your createTicket API can handle an array of tickets
            await TicketServices.createTicket(dataToSend); 

            toast.success(`Sub-ticket(s) created successfully under Parent #${initialParentId}!`);

            // Redirect to the new SUB-TICKET PREVIEW page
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
            <div className="border border-gray-700 p-6 rounded-lg bg-white-900 dark:bg-gray-800 shadow-xl">
                <h2 className="text-xl font-semibold mb-2 text-gray-900 dark:text-white">
                    Create Sub-Ticket(s) for Ticket ID: <span className="text-red-400">#{initialParentId}</span>
                </h2>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
    Parent Project Name: **{parentTicket?.project_name || "N/A"}**
</p>
                {/* Optional: Display Parent SKUs for reference */}
                {/* <div className="mb-4 p-3 bg-gray-800 rounded">
                    <h4 className="text-sm font-semibold text-gray-300">Parent SKUs (For Reference):</h4>
                    {parentTicket.skus?.map(sku => (
                        <p key={sku.sku_id} className="text-xs text-gray-500">{sku.sku_id}: {sku.qty}</p>
                    ))}
                </div> */}
                
                {/* Dynamic Fields (same as TicketForm, but submits with parent_id) */}
                {/* ... (Your field array mapping code goes here, same as original TicketForm.tsx) ... */}
                
                {fields.map((field, index) => (
                    <div key={field.id} className="border-b border-gray-700  bg-white-800 dark:bg-gray-800 pb-4 mb-4">
                        <div className="grid grid-cols-4 gap-4 items-start">
                             {/* Owner */}
                             <div>
                                <label className="block text-sm font-medium text-gray-900 dark:text-white">Owner *</label>
                                <Controller
  name={`tickets.${index}.owner_id`}
  control={form.control}
  render={({ field }) => (
    <Combobox
      options={ownerOptions}
      // value must be string (Combobox expects string)
      value={String(field.value || "")}
      // ✅ use onChange, not onSelect
      onChange={(selectedValue: string) => {
        field.onChange(Number(selectedValue)); // convert back to number
      }}
      placeholder="Select or Search Owner"
      className="w-full"
    />
  )}
/>

                            {form.formState.errors.tickets?.[index]?.owner_id && (<p className="text-red-500 text-xs mt-1">{form.formState.errors.tickets[index].owner_id?.message}</p>)}
                            </div>


                            <div>
                <label className="block text-sm font-medium text-gray-900 dark:text-white">Ticket type *</label>
                <Controller
                name= {`tickets.${index}.ticket_type`}
                control={form.control}
                render={({ field }) => (
                    <Combobox
                      options={TICKET_TYPES}
                      value={field.value || ""}
                      onChange={field.onChange} // value is already string, no conversion needed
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

                            

                            {/* project name */}
                            <div>
                                <label className="block text-sm font-medium text-gray-900 dark:text-white">Project Name *</label>
                                <Controller
                                name={`tickets.${index}.project_name`}
                                control={form.control}
                                render={({ field }) => (
                                    <input {...field} type="text" placeholder="Enter a Sub-project" className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"/>
                                )}
                                />
                            </div>

                            {/* Deadline */}
                            <div>
                                <label className="block text-sm font-medium text-gray-900 dark:text-white">Deadline</label>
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
    {/* 🌟 CORRECTED ERROR DISPLAY 🌟 */}
    {form.formState.errors.tickets?.[index]?.deadline_date && (
        <p className="text-red-500 text-xs mt-1">
            {form.formState.errors.tickets[index].deadline_date.message}
        </p>
    )}
                                
                            </div>

                            {/* Remarks */}
                            <div className="col-span-1 md:col-span-2">
                                <label className="block text-sm font-medium text-gray-900 dark:text-white">Remarks</label>
                                <Controller
                                    name={`tickets.${index}.remarks`}
                                    control={form.control}
                                    render={({ field }) => (
                                        <textarea {...field} rows={2} placeholder="Enter Remarks" className="w-full border border-gray-300 rounded px-3 py-2 bg-white text-gray-900 dark:bg-gray-900 dark:border-gray-700 dark:text-white focus:ring-blue-500 focus:border-blue-500"/>
                                    )}
                                />
                            </div>
                        </div>

                        {/* Add/Remove Buttons */}
                        <div className="flex justify-end mt-4">
                            {index === fields.length - 1 ? (
                                <button type="button" onClick={handleAdd} className="bg-green-600 text-white px-3 py-1 rounded-md text-sm hover:bg-green-700 transition-colors duration-200">
                                    Add Ticket +
                                </button>
                            ) : (
                                <button type="button" onClick={() => remove(index)} className="bg-red-600 text-white px-3 py-1 rounded-md text-sm hover:bg-red-700 transition-colors duration-200">
                                    Remove Ticket -
                                </button>
                            )}
                        </div>
                    </div>
                ))}


                {/* Submit Button */}
                <div className="mt-8 flex justify-center">
                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className={`font-semibold px-8 py-3 rounded-md transition-colors duration-200 flex items-center justify-center ${isSubmitting ? "bg-blue-800 cursor-not-allowed text-gray-400" : "bg-blue-600 text-white hover:bg-blue-700"}`}
                    >
                        {isSubmitting ? (<><Loader2 className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" /> Submitting...</>) : ("Submit Sub-Ticket(s)")}
                    </button>
                </div>
            </div>
        </form>
    );
}