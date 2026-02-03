"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";
import SocialTicketThread from "@/components/project/Social-Ticket-details";
import { 
  Clock, AlertCircle, FileText, Calendar, Hash, 
  ExternalLink, Layers, Plus, ArrowLeft 
} from "lucide-react";

export default function SocialTicketDetailPage() {
  const params = useParams();
  const router = useRouter(); // Fixed hook
  const ticketId = parseInt(params.id as string);

  const [ticketData, setTicketData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchDetails = async () => {
    try {
      setLoading(true);
      const res = await SocialTicketServices.getSocialTicketDetails(ticketId);
      setTicketData(res.data || res);
    } catch (error) {
      console.error("Error fetching details", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ticketId) fetchDetails();
  }, [ticketId]);

  if (loading) return <DetailSkeleton />;
  if (!ticketData) return <NotFoundView />;

  return (
    <div className="container mx-auto p-4 lg:p-8 space-y-8 min-h-screen">
      
      {/* --- Top Navigation --- */}
      <div className="flex items-center gap-4">
        <button 
          onClick={() => router.push("/project-house/Social-Ticket")}
          className="p-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 transition-colors"
        >
          <ArrowLeft size={20} className="text-gray-600 dark:text-gray-300" />
        </button>
        <h1 className="text-xl font-bold dark:text-white">Ticket Details</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* --- Left Column: Core Info --- */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-8 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <Hash size={14} className="text-blue-500" />
                <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest">Social Support</span>
              </div>
              <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${
                ticketData.status === 'Resolved' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
              }`}>
                {ticketData.status}
              </span>
            </div>

            <h2 className="text-2xl font-black text-gray-800 dark:text-white mb-8 border-b pb-6 border-gray-100 dark:border-gray-800">
              #{ ticketData.id}
            </h2>
            
            <div className="space-y-6">
              <DetailRow label="Subject" value={ticketData.subject} icon={<FileText size={16} />} />
              <DetailRow label="Priority" value={ticketData.priority} />
              <DetailRow 
                label="Registered" 
                value={new Date(ticketData.created_at).toLocaleDateString()} 
                icon={<Clock size={16} />} 
              />
              <DetailRow 
                label="Deadline" 
                value={ticketData.deadline_date ? new Date(ticketData.deadline_date).toLocaleDateString() : "Not Set"} 
                icon={<Calendar size={16} />} 
              />
            </div>

            <div className="mt-10 p-5 bg-gray-50 dark:bg-gray-800/50 rounded-2xl border border-gray-100 dark:border-gray-800">
              <p className="text-[10px] font-black uppercase text-gray-400 mb-3 tracking-widest">Description</p>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed italic">
                "{ticketData.description || 'No additional details provided.'}"
              </p>
            </div>
          </div>
        </div>

        {/* --- Right Column: Discussion --- */}
        <div className="lg:col-span-2">
          <SocialTicketThread 
            ticketId={ticketId} 
            initialRemarks={ticketData.remarks || []} 
            onRefresh={fetchDetails}
          />
        </div>
      </div>

      {/* --- Full Width Bottom Section: Sub-Tickets --- */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-8 shadow-sm">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 dark:bg-blue-900/30 rounded-lg">
              <Layers size={20} className="text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold dark:text-white">Sub-Ticket Hierarchy</h3>
              <p className="text-sm text-gray-500 uppercase tracking-tighter font-bold">Manage linked child tasks</p>
            </div>
          </div>
          <button 
            onClick={() => router.push(`/project-house/add-social-ticket?parent_id=${ticketId}`)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-lg shadow-blue-500/20"
          >
            <Plus size={18} /> New Sub-Ticket
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 text-gray-400 text-[11px] uppercase font-black tracking-widest border-b border-gray-200 dark:border-gray-700">
                <th className="px-6 py-4">Ticket ID</th>
                <th className="px-6 py-4">Subject</th>
                <th className="px-6 py-4">Priority</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {ticketData.sub_tickets && ticketData.sub_tickets.length > 0 ? (
                ticketData.sub_tickets.map((sub: any) => (
                  <tr key={sub.id} className="group hover:bg-blue-50/30 dark:hover:bg-blue-900/10 transition-colors">
                    <td className="px-6 py-4 font-bold text-gray-400 text-xs">
                      {sub.ticket_number || `#${sub.id}`}
                    </td>
                    <td className="px-6 py-4 font-bold text-sm dark:text-gray-200">
                      {sub.subject}
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-[10px] font-black uppercase text-orange-500 bg-orange-50 dark:bg-orange-900/20 px-2 py-1 rounded-md border border-orange-100 dark:border-orange-800">
                        {sub.priority}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                        <span className="text-[11px] font-black uppercase text-gray-500">{sub.status}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => router.push(`/project-house/Social-Ticket/${sub.id}`)}
                        className="p-2 text-gray-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition-all"
                      >
                        <ExternalLink size={18} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic font-medium">
                    No sub-tasks are currently linked to this primary ticket.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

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
