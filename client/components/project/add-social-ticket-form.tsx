"use client";
import { useMemo, useState, useEffect, useCallback } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { User } from "@/middleware/models/User";
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";
import { toast } from "sonner";
import { Combobox } from "@/components/ui/combobox";
import {
  Trash2,
  Plus,
  Send,
  MessageSquare,
  AlertCircle,
  Lock,
  ExternalLink,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from "lucide-react";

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

interface CompletedTicketItem {
  id: number;
  ticket_number: string;
  subject: string;
  status: string;
  ticket_type: string;
  priority: string;
  assigned_agent_name?: string;
  created_at?: string;
  completed_at?: string;
}

export default function SocialTicketForm({ allUsers, parentId }: { allUsers: User[], parentId?: number }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);
  const [lockStatus, setLockStatus] = useState<{
    is_locked: boolean;
    completed_tickets: CompletedTicketItem[];
  }>({ is_locked: false, completed_tickets: [] });

  const fetchLockStatus = useCallback(async () => {
    try {
      const res = await SocialTicketServices.checkCreationLock();
      const data = res?.data || res;
      setLockStatus({
        is_locked: !!data?.is_locked,
        completed_tickets: data?.completed_tickets || [],
      });
    } catch (err) {
      console.error("Failed to check creation lock status", err);
    }
  }, []);

  useEffect(() => {
    fetchLockStatus();
  }, [fetchLockStatus]);

  const handleUpdateStatus = async (ticketId: number, status: "Closed" | "Cancelled") => {
    try {
      setActionLoadingId(ticketId);
      await SocialTicketServices.updateSocialTicket(ticketId, { status });
      toast.success(`Ticket marked as ${status}`);
      setLockStatus((prev) => {
        const remaining = prev.completed_tickets.filter((t) => t.id !== ticketId);
        return {
          is_locked: remaining.length > 0,
          completed_tickets: remaining,
        };
      });
    } catch (err: any) {
      const msg = err?.body?.data?.message || err?.message || "Failed to update ticket status";
      toast.error(msg);
    } finally {
      setActionLoadingId(null);
    }
  };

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
      const errData = err?.body?.data;
      if (errData?.is_locked && errData?.completed_tickets) {
        setLockStatus({
          is_locked: true,
          completed_tickets: errData.completed_tickets,
        });
      }
      toast.error(errData?.message || err?.message || "Failed to create tickets");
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
          disabled={lockStatus.is_locked}
          onClick={() => append({ subject: "", description: "", ticket_type: "Content", priority: "Medium", assigned_agent_id: 0, deadline_date: "" })}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus size={18} /> Add Row
        </button>
      </div>

      {/* 🔒 LOCK BANNER: Shows when requester has completed tickets that need closure */}
      {lockStatus.is_locked && lockStatus.completed_tickets.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-300 dark:border-amber-700/60 p-5 rounded-2xl shadow-sm space-y-4 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-amber-500/20 text-amber-600 dark:text-amber-400 rounded-xl shrink-0 mt-0.5">
              <Lock className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-amber-900 dark:text-amber-200">
                  Ticket Creation Locked
                </h3>
                <button
                  type="button"
                  onClick={fetchLockStatus}
                  className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300 hover:underline"
                >
                  <RefreshCw className="w-3 h-3" /> Refresh
                </button>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-1 leading-relaxed">
                You have <strong>{lockStatus.completed_tickets.length}</strong> main ticket(s) currently marked as <strong>Completed</strong>.
                As the requester, you must review and update them to <strong>Closed</strong> (or <strong>Cancelled</strong>) before creating any new tickets.
              </p>
            </div>
          </div>

          <div className="divide-y divide-gray-200 dark:divide-gray-800 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden shadow-inner">
            {lockStatus.completed_tickets.map((t) => (
              <div
                key={t.id}
                className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                      {t.ticket_number || `SOC-${t.id}`}
                    </span>
                    <span className="px-2 py-0.5 text-[11px] rounded-full font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      {t.status}
                    </span>
                    <span className="px-2 py-0.5 text-[11px] rounded-full font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                      {t.ticket_type}
                    </span>
                    {t.assigned_agent_name && (
                      <span className="text-[11px] text-gray-500 dark:text-gray-400">
                        Agent: {t.assigned_agent_name}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white line-clamp-1">
                    {t.subject}
                  </p>
                  {t.completed_at && (
                    <p className="text-[11px] text-gray-400">
                      Completed: {t.completed_at}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`/project-house/Social-Ticket/${t.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-colors"
                  >
                    <ExternalLink size={13} /> View
                  </a>
                  <button
                    type="button"
                    disabled={actionLoadingId === t.id}
                    onClick={() => handleUpdateStatus(t.id, "Closed")}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-all disabled:opacity-50 shadow-sm"
                  >
                    <CheckCircle2 size={13} /> Mark Closed
                  </button>
                  <button
                    type="button"
                    disabled={actionLoadingId === t.id}
                    onClick={() => handleUpdateStatus(t.id, "Cancelled")}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 transition-all disabled:opacity-50"
                  >
                    <XCircle size={13} /> Cancel
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
          disabled={isSubmitting || lockStatus.is_locked}
          className={`flex items-center gap-3 px-12 py-4 rounded-xl font-bold transition-all shadow-md ${
            isSubmitting || lockStatus.is_locked
              ? "bg-gray-400 dark:bg-gray-700 text-gray-200 dark:text-gray-400 cursor-not-allowed"
              : "bg-blue-600 hover:bg-blue-700 text-white hover:scale-[1.02]"
          }`}
        >
          {lockStatus.is_locked ? (
            <>
              <Lock size={18} /> Creation Locked (Close Completed Tickets)
            </>
          ) : isSubmitting ? (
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