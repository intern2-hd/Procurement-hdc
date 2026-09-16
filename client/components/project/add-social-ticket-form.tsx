"use client";
import { useMemo, useState } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { User } from "@/middleware/models/User";
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";
import { toast } from "sonner";
import { Combobox } from "@/components/ui/combobox";
import { Trash2, Plus, Send, MessageSquare, AlertCircle } from "lucide-react";

const PRIORITY_TYPES = [
  { label: "Low", value: "Low" },
  { label: "Medium", value: "Medium" },
  { label: "High", value: "High" },
  { label: "Urgent", value: "Urgent" },
];

const TICKET_TYPES = [
  { label: "Content", value: "Content" },
  { label: "Creatives", value: "Creatives" },
  { label: "Content + Creative", value: "Content + Creative" },
];

const socialTicketSchema = z.object({
  tickets: z.array(
    z.object({
      subject: z.string().min(5, "Subject must be at least 5 chars"),
      description: z.string().optional(),
      ticket_type: z.string().default("Content"),
      priority: z.string().default("Medium"),
      assigned_agent_id: z.coerce.number().optional(),
      deadline_date: z.string().optional().nullable(),

    })
  ).min(1),
});

type SocialTicketFormType = z.infer<typeof socialTicketSchema>;

export default function SocialTicketForm({ allUsers, parentId }: { allUsers: User[], parentId?: number }) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<SocialTicketFormType>({
    resolver: zodResolver(socialTicketSchema),
    defaultValues: {
      tickets: [{
        subject: "",
        description: "",
        ticket_type: "Content",
        priority: "Medium",
        assigned_agent_id: 0,
        deadline_date: "",
      }],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "tickets",
  });

  const agentOptions = useMemo(() => {
    const options = allUsers.map(u => ({ label: u.name || u.email, value: String(u.id) }));
    return [{ label: "Leave Unassigned", value: "0" }, ...options];
  }, [allUsers]);

  const onSubmit = async (data: SocialTicketFormType) => {
    setIsSubmitting(true);

    const formData = new FormData();

    const cleanedTickets = data.tickets.map(t => ({
      ...t,
      parent_id: parentId || null, // Inject the parent_id into every row being created
      assigned_agent_id: t.assigned_agent_id === 0 ? null : t.assigned_agent_id,
      deadline_date: t.deadline_date === "" ? null : t.deadline_date
    }));

    formData.append("tickets_data", JSON.stringify(cleanedTickets));

    try {
      await SocialTicketServices.createSocialTicket(formData);
      toast.success(parentId ? "Sub-tickets created!" : "Social tickets created!");

      // If it's a sub-ticket, go back to the parent detail page
      if (parentId) {
        window.location.href = `/project-house/Social-Ticket/${parentId}`;
      } else {
        window.location.href = "/project-house/Social-Ticket";
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to create tickets");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-5xl mx-auto space-y-6 p-4">
      {/* Header Block */}
      <div className="flex justify-between items-center bg-white dark:bg-gray-900 p-6 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm transition-colors">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Content Tickets</h2>
          <p className="text-gray-500 dark:text-gray-400 text-sm">Create and assign new support queries</p>
        </div>
        <button
          type="button"
          onClick={() => append({ subject: "", description: "", ticket_type: "Content", priority: "Medium", assigned_agent_id: 0, deadline_date: "" })}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-all"
        >
          <Plus size={18} /> Add Row
        </button>
      </div>

      {fields.map((field, index) => (
        <div key={field.id} className="relative bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-xl shadow-sm transition-colors animate-in fade-in slide-in-from-bottom-2">
          {fields.length > 1 && (
            <button
              type="button"
              onClick={() => remove(index)}
              className="absolute top-4 right-4 text-gray-400 hover:text-red-500 transition-colors"
            >
              <Trash2 size={20} />
            </button>
          )}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">

            {/* Subject - Wide */}
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Subject *</label>
              <input
                {...form.register(`tickets.${index}.subject`)}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-colors"
                placeholder="Brief ticket title"
              />
              {form.formState.errors.tickets?.[index]?.subject && (
                <p className="text-red-500 text-[10px]">{form.formState.errors.tickets[index]?.subject?.message}</p>
              )}
            </div>

            {/* Agent Selection */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Assign Owner (Optional)</label>
              <Controller
                name={`tickets.${index}.assigned_agent_id`}
                control={form.control}
                render={({ field }) => (
                  <Combobox
                    options={agentOptions}
                    value={String(field.value)}
                    onChange={(val) => field.onChange(Number(val))}
                    placeholder="Search..."
                    className="w-full"
                  />
                )}
              />
            </div>

            {/* Priority */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Priority</label>
              <Controller
                name={`tickets.${index}.priority`}
                control={form.control}
                render={({ field }) => (
                  <Combobox options={PRIORITY_TYPES} value={field.value} onChange={field.onChange} placeholder="Set Priority" />
                )}
              />
            </div>

            {/* Ticket Type */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Ticket Type</label>
              <Controller
                name={`tickets.${index}.ticket_type`}
                control={form.control}
                render={({ field }) => (
                  <Combobox options={TICKET_TYPES} value={field.value || "Content"} onChange={field.onChange} placeholder="Select Type" />
                )}
              />
            </div>

            {/* Customer Phone & Deadline Row */}


            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Deadline (optional)</label>
              <input
                type="date"
                {...form.register(`tickets.${index}.deadline_date`)}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white outline-none"
              />
            </div>

            {/* Description - Full Width */}
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Description / Details</label>
              <textarea
                {...form.register(`tickets.${index}.description`)}
                rows={2}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-gray-900 dark:text-white outline-none resize-none transition-colors"
                placeholder="Explain the request..."
              />
            </div>

          </div>
        </div>
      ))}

      {/* Submit Section */}
      <div className="flex flex-col items-center gap-4 pb-12">
        <button
          type="submit"
          disabled={isSubmitting}
          className={`flex items-center gap-3 px-12 py-4 rounded-xl font-bold transition-all shadow-md ${isSubmitting
              ? "bg-blue-400 dark:bg-blue-900 text-white cursor-not-allowed"
              : "bg-blue-600 hover:bg-blue-700 text-white hover:scale-[1.02]"
            }`}
        >
          {isSubmitting ? (
            "Creating Tickets..."
          ) : (
            <>
              <Send size={20} /> Submit All Tickets
            </>
          )}
        </button>

        {Object.keys(form.formState.errors).length > 0 && (
          <div className="flex items-center gap-2 text-red-500 text-sm bg-red-50 dark:bg-red-950/30 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900">
            <AlertCircle size={16} />
            <span>Please fix errors in the form before submitting.</span>
          </div>
        )}
      </div>
    </form>
  );
}