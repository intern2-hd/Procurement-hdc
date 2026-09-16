"use client";

import { useEffect, useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";
import SocialTicketThread from "@/components/project/Social-Ticket-details";
import {
  Clock, AlertCircle, FileText, Calendar, Hash,
  ExternalLink, Layers, Plus, ArrowLeft, Search, X, UserPlus, User as UserIcon
} from "lucide-react";
import { toast } from "sonner";
import { formatDateGlobal } from '@/components/ui/GlobalDateFormat'
import { UsersService } from "@/middleware"; // Assuming this exists to fetch agents
import { User } from "@/middleware/models/User";

export default function SocialTicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = parseInt(params.id as string);

  const [ticketData, setTicketData] = useState<any>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  // States for Inline Updates (shared between main and sub-tickets)
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [editType, setEditType] = useState<"status" | "deadline" | "owner" | "ticket_type" | null>(null);
  const [userSearch, setUserSearch] = useState("");

  const tabs = ["Raised", "Accepted", "Completed", "Closed", "Cancelled"];

  const fetchDetails = async () => {
    try {
      setLoading(true);
      const res = await SocialTicketServices.getSocialTicketDetails(ticketId);
      const users = await UsersService.getAllUser();
      setTicketData(res.data || res);
      setAllUsers(users);
    } catch (error) {
      console.error("Error fetching details", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ticketId) fetchDetails();
  }, [ticketId]);

  const handleUpdate = async (id: number, payload: any) => {
    try {
      await SocialTicketServices.updateSocialTicket(id, payload);
      toast.success("Updated successfully");
      setUpdatingId(null);
      setEditType(null);
      fetchDetails(); // Refresh data to show changes in table
    } catch (err: any) {
      toast.error("Failed to update ticket");
    }
  };

  const filteredUsers = useMemo(() => {
    return allUsers.filter(u =>
      u.name?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase())
    );
  }, [allUsers, userSearch]);

  // Comparison Logic Helper
  const getDeadlineStyle = (deadlineStr: string | undefined, status: string) => {
    if (!deadlineStr || ["Completed", "Cancelled"].includes(status)) return "text-black-400 dark:text-orange-400";

    const now = new Date();
    const todayNum = parseInt(`${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}`);

    const [year, month, day] = deadlineStr.split('-').map(Number);
    const deadlineNum = parseInt(`${year}${month.toString().padStart(2, '0')}${day.toString().padStart(2, '0')}`);

    return todayNum > deadlineNum ? "text-red-600 dark:text-red-400 animate-pulse font-black" : "text-black-600 dark:text-orange-400";
  };

  const getTicketTypeBadge = (type?: string) => {
    switch (type) {
      case "Creatives":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
            Creatives
          </span>
        );
      case "Content + Creative":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-gradient-to-r from-purple-100 to-indigo-100 dark:from-purple-900/40 dark:to-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-sm">
            Content + Creative
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold tracking-wide uppercase bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            Content
          </span>
        );
    }
  };

  if (loading) return <DetailSkeleton />;
  if (!ticketData) return <NotFoundView />;

  return (
    <div className="container mx-auto p-4 lg:p-8 space-y-8 min-h-screen">

      {/* --- Top Navigation --- */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => router.push("/project-house/Social-Ticket")} className="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 transition-colors">
            <ArrowLeft size={20} className="text-gray-600 dark:text-gray-300" />
          </button>
          <h1 className="text-xl font-bold dark:text-white">Ticket Management</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {ticketData.parent_id && (
            <button
              onClick={() => router.push(`/project-house/Social-Ticket/${ticketData.parent_id}`)}
              className="text-xs font-black text-blue-600 bg-blue-50 dark:bg-blue-900/30 px-4 py-2 rounded-xl border border-blue-100 dark:border-blue-800 uppercase tracking-widest hover:bg-blue-100 transition-all"
            >
              View Parent Case
            </button>
          )}
          {ticketData.reference_ticket && (
            <button
              onClick={() => router.push(`/project-house/Social-Ticket/${ticketData.reference_ticket.id}`)}
              className="text-xs font-black text-purple-600 bg-purple-50 dark:bg-purple-900/30 px-4 py-2 rounded-xl border border-purple-100 dark:border-purple-800 uppercase tracking-widest hover:bg-purple-100 transition-all"
            >
              Ref Case: {ticketData.reference_ticket.ticket_number || `#${ticketData.reference_ticket.id}`}
            </button>
          )}
          {ticketData.spawned_creative_ticket && (
            <button
              onClick={() => router.push(`/project-house/Social-Ticket/${ticketData.spawned_creative_ticket.id}`)}
              className="text-xs font-black text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 px-4 py-2 rounded-xl border border-emerald-100 dark:border-emerald-800 uppercase tracking-widest hover:bg-emerald-100 transition-all"
            >
              Spawned Creative: {ticketData.spawned_creative_ticket.ticket_number || `#${ticketData.spawned_creative_ticket.id}`}
            </button>
          )}
        </div>
      </div>

      {/* --- Ready for Creative Handoff Banner --- */}
      {ticketData.ticket_type === "Content + Creative" && ticketData.status === "Completed" && (
        <div className="bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-indigo-500/10 border border-amber-400/50 dark:border-amber-500/30 rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center font-black text-2xl shadow-inner shrink-0">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
                  Ready for Handoff
                </span>
                <span className="text-xs font-bold text-gray-500">Creative Follow-up</span>
              </div>
              <h3 className="text-base font-black text-gray-900 dark:text-white mt-1">
                Content Stage Complete — Ready to Generate Creative Task
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
                Closing this ticket will automatically create a follow-up <strong>Creatives</strong> ticket assigned to <strong>Sanket</strong> (sanket@hairdramacompany.com) linked to this ticket.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleUpdate(ticketData.id, { status: "Closed" })}
            className="px-6 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold text-xs rounded-2xl uppercase tracking-widest shadow-lg shadow-purple-500/30 hover:scale-[1.03] active:scale-95 transition-all whitespace-nowrap self-stretch sm:self-auto"
          >
            Close & Hand Off to Sanket
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* --- Left Column: Primary Case Info --- */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-8 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <Hash size={14} className="text-blue-500" />
                <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest">Primary Case</span>
              </div>
              <div
                onClick={() => { setUpdatingId(ticketData.id); setEditType("status"); }}
                className="cursor-pointer px-3 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-100 text-blue-700 border border-blue-200 hover:bg-blue-200 transition-all"
              >
                {ticketData.status}
              </div>
            </div>

            <h2 className="text-2xl font-black text-gray-800 dark:text-white mb-8 border-b pb-6 border-gray-100 dark:border-gray-800">
              {ticketData.ticket_number || `#${ticketData.id}`}
            </h2>

            <div className="space-y-6">
              <DetailRow label="Subject" value={ticketData.subject} icon={<FileText size={16} />} />
              <div className="space-y-1.5">
                <span className="text-[10px] font-black uppercase text-gray-400 tracking-[0.15em]">Ticket Type</span>
                <div
                  onClick={() => { setUpdatingId(ticketData.id); setEditType("ticket_type"); }}
                  className="cursor-pointer hover:opacity-80 hover:scale-105 transition-all w-fit"
                  title="Click to change ticket type"
                >
                  {getTicketTypeBadge(ticketData.ticket_type)}
                </div>
              </div>
              {ticketData.reference_ticket && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase text-gray-400 tracking-[0.15em]">Referenced Case</span>
                  <div>
                    <button
                      onClick={() => router.push(`/project-house/Social-Ticket/${ticketData.reference_ticket.id}`)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-600 hover:text-purple-700 bg-purple-50 dark:bg-purple-950/40 px-3 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800 hover:bg-purple-100 transition-all"
                    >
                      <span>{ticketData.reference_ticket.ticket_number || `#${ticketData.reference_ticket.id}`}</span>
                      <ExternalLink size={12} />
                    </button>
                  </div>
                </div>
              )}
              {ticketData.spawned_creative_ticket && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase text-gray-400 tracking-[0.15em]">Spawned Creative Case</span>
                  <div>
                    <button
                      onClick={() => router.push(`/project-house/Social-Ticket/${ticketData.spawned_creative_ticket.id}`)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-all"
                    >
                      <span>{ticketData.spawned_creative_ticket.ticket_number || `#${ticketData.spawned_creative_ticket.id}`}</span>
                      <ExternalLink size={12} />
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <span className="text-[10px] font-black uppercase text-gray-400 tracking-[0.15em]">Timeline</span>
                <div className="text-[13px] font-bold text-gray-700 dark:text-gray-200 flex flex-col gap-2">
                  <span className="flex items-center gap-2 text-gray-400"><Clock size={14} /> Created: {formatDateGlobal(ticketData.created_at)}</span>
                  <span
                    onClick={() => { setUpdatingId(ticketData.id); setEditType("deadline"); }}
                    className={`flex items-center gap-2 cursor-pointer hover:underline ${getDeadlineStyle(ticketData.deadline_date, ticketData.status)}`}
                  >
                    <Calendar size={14} /> Due: {ticketData.deadline_date ? formatDateGlobal(ticketData.deadline_date) : "Set Deadline"}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-10 p-5 bg-gray-50 dark:bg-gray-800/50 rounded-2xl border border-gray-100 dark:border-gray-800">
              <p className="text-[10px] font-black uppercase text-gray-400 mb-3 tracking-widest">Case Description</p>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed italic">"{ticketData.description || 'N/A'}"</p>
            </div>
          </div>
        </div>

        {/* --- Right Column: Collaboration Thread --- */}
        <div className="lg:col-span-2">
          <SocialTicketThread
            ticketId={ticketId}
            initialRemarks={ticketData.remarks || []}
            onRefresh={fetchDetails}
          />
        </div>
      </div>

      {/* --- Full Width Bottom Section: Sub-Ticket Hierarchy --- */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-8 shadow-sm">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
              <Layers size={20} className="text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold dark:text-white">Sub-Ticket Hierarchy</h3>
              <p className="text-sm text-gray-500 uppercase tracking-tighter font-bold">Manage child tasks for this ticket</p>
            </div>
          </div>
          <button
            onClick={() => router.push(`/project-house/add-social-ticket?parent_id=${ticketId}`)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-blue-500/20 active:scale-95"
          >
            <Plus size={18} /> Add Sub-Ticket
          </button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-gray-100 dark:border-gray-800">
          <table className="w-full text-left border-collapse min-w-[1000px]">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 text-gray-400 text-[11px] uppercase font-black tracking-widest border-b border-gray-200 dark:border-gray-700">
                <th className="px-6 py-4">ID / No.</th>
                <th className="px-6 py-4">Type</th>
                <th className="px-6 py-4">Task Subject</th>
                <th className="px-6 py-4">Requester</th>
                <th className="px-6 py-4">Owner</th>
                <th className="px-6 py-4">Created</th>
                <th className="px-6 py-4">Deadline</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {ticketData.sub_tickets && ticketData.sub_tickets.length > 0 ? (
                ticketData.sub_tickets.map((sub: any) => (
                  <tr key={sub.id} className="group hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors">
                    <td className="px-6 py-4 font-bold text-gray-400 text-xs">
                      <div className="flex flex-col">
                        <span>#{sub.id}</span>
                        <span className="text-[10px] opacity-60 font-medium">{sub.ticket_number}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div
                        onClick={() => { setUpdatingId(sub.id); setEditType("ticket_type"); }}
                        className="cursor-pointer hover:opacity-80 hover:scale-105 transition-all w-fit"
                        title="Click to change ticket type"
                      >
                        {getTicketTypeBadge(sub.ticket_type)}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-bold text-sm dark:text-gray-200">
                      {sub.subject}
                    </td>
                    <td className="px-6 py-4 font-bold text-sm dark:text-gray-200">
                      {sub.created_by?.name || sub.created_by?.email.split("@")[0] || "System"}
                    </td>
                    <td className="px-6 py-4">
                      <div
                        onClick={() => { setUpdatingId(sub.id); setEditType("owner"); }}
                        className="flex items-center gap-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 p-1 rounded-lg transition-all w-fit"
                      >
                        <div className="w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-900/50 flex items-center justify-center text-blue-600 border border-blue-100 dark:border-blue-800">
                          <UserIcon size={12} />
                        </div>
                        <span className="text-xs font-bold text-gray-600 dark:text-gray-400 underline decoration-dotted">
                          {sub.assigned_agent?.name || "Unassigned"}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 text-[12px] text-gray-500">
                        <Clock size={10} />
                        <span>{formatDateGlobal(sub.created_at)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">


                      <span
                        onClick={() => { setUpdatingId(sub.id); setEditType("deadline"); }}
                        className={`text-xs font-bold cursor-pointer hover:underline ${getDeadlineStyle(sub.deadline_date, sub.status)}`}
                      >
                        {sub.deadline_date ? formatDateGlobal(sub.deadline_date) : "Set Date"}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => { setUpdatingId(sub.id); setEditType("status"); }}
                        className="px-3 py-1 rounded-lg text-[10px] font-black uppercase border bg-white dark:bg-gray-800 hover:bg-gray-50 transition-all shadow-sm"
                      >
                        {sub.status}
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button onClick={() => router.push(`/project-house/Social-Ticket/${sub.id}`)} className="p-2 text-gray-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition-all">
                        <ExternalLink size={18} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-gray-400 italic font-medium">
                    No sub-tasks are currently linked to this primary ticket.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* --- SHARED UPDATE MODALS --- */}
      {updatingId && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => { setUpdatingId(null); setEditType(null); }}>
          <div className="bg-white dark:bg-gray-900 w-full max-w-sm rounded-3xl p-6 shadow-2xl border dark:border-gray-800 transition-all animate-in zoom-in-95" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-black dark:text-white capitalize tracking-tight">Update {editType}</h3>
              <button onClick={() => { setUpdatingId(null); setEditType(null); setUserSearch(""); }} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full">
                <X size={18} className="text-gray-400" />
              </button>
            </div>

            {editType === "status" && (
              <div className="grid grid-cols-1 gap-2">
                {tabs.map(s => (
                  <button key={s} onClick={() => handleUpdate(updatingId, { status: s })} className="w-full text-left px-5 py-3 rounded-2xl hover:bg-blue-50 dark:hover:bg-blue-900/20 text-sm font-bold dark:text-gray-200 border border-transparent hover:border-blue-100 dark:hover:border-blue-800 transition-all">
                    {s}
                  </button>
                ))}
              </div>
            )}

            {editType === "ticket_type" && (
              <div className="grid grid-cols-1 gap-2.5">
                {[
                  { value: "Content", label: "Content", desc: "General content requests & copywriting" },
                  { value: "Creatives", label: "Creatives", desc: "Design, graphics & visual assets" },
                  { value: "Content + Creative", label: "Content + Creative", desc: "Content followed by Creative task upon closing" },
                ].map(item => (
                  <button
                    key={item.value}
                    onClick={() => handleUpdate(updatingId, { ticket_type: item.value })}
                    className="w-full text-left p-3.5 rounded-2xl hover:bg-purple-50 dark:hover:bg-purple-900/20 border border-gray-100 dark:border-gray-800 hover:border-purple-200 dark:hover:border-purple-800 transition-all flex flex-col gap-1"
                  >
                    <span className="text-sm font-bold text-gray-800 dark:text-gray-200">{item.label}</span>
                    <span className="text-[11px] text-gray-400">{item.desc}</span>
                  </button>
                ))}
              </div>
            )}

            {editType === "deadline" && (
              <input type="date" className="w-full p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all font-medium"
                onChange={(e) => handleUpdate(updatingId, { deadline_date: e.target.value })}
              />
            )}

            {editType === "owner" && (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input type="text" placeholder="Search agents..." className="w-full pl-10 pr-4 py-3 bg-gray-50 dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 dark:text-white outline-none text-sm" value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
                </div>
                <div className="max-h-60 overflow-y-auto space-y-1 custom-scrollbar pr-1">
                  {filteredUsers.map(user => (
                    <button key={user.id} onClick={() => handleUpdate(updatingId, { assigned_agent_id: user.id })} className="w-full text-left px-4 py-3 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group border border-transparent hover:border-blue-100">
                      <p className="text-[13px] font-bold text-gray-700 dark:text-gray-200">{user.name}</p>
                      <p className="text-[10px] text-gray-500">{user.email}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button onClick={() => { setUpdatingId(null); setEditType(null); }} className="mt-6 w-full py-3 bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-bold rounded-2xl hover:bg-gray-100 transition-colors text-xs uppercase">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Sub-components (DetailRow, NotFound, Skeleton) same as before...

// --- Helper Components ---
function DetailRow({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 group">
      <span className="text-[10px] font-black uppercase text-gray-400 tracking-[0.15em] group-hover:text-blue-500 transition-colors">{label}</span>
      <div className="flex items-center gap-2.5 text-[15px] font-bold text-gray-700 dark:text-gray-200">
        {icon && <span className="text-gray-300 dark:text-gray-600 shrink-0">{icon}</span>}
        <span className="truncate">{value}</span>
      </div>
    </div>
  );
}

const NotFoundView = () => (
  <div className="h-[60vh] flex flex-col items-center justify-center gap-4">
    <AlertCircle size={48} className="text-red-500 opacity-50" />
    <p className="text-sm font-black uppercase tracking-widest text-gray-500">Ticket not found.</p>
    <button onClick={() => window.history.back()} className="text-blue-500 font-bold text-xs uppercase underline">Go Back</button>
  </div>
);

const DetailSkeleton = () => (
  <div className="container mx-auto p-8 animate-pulse space-y-8">
    <div className="h-10 w-48 bg-gray-200 dark:bg-gray-800 rounded-xl" />
    <div className="grid grid-cols-3 gap-8">
      <div className="col-span-1 h-[500px] bg-gray-100 dark:bg-gray-800 rounded-3xl" />
      <div className="col-span-2 h-[500px] bg-gray-100 dark:bg-gray-800 rounded-3xl" />
    </div>
    <div className="h-[300px] bg-gray-100 dark:bg-gray-800 rounded-3xl" />
  </div>
);