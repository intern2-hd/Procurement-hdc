"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { SocialTicketServices } from "@/middleware/services/project-house/SocialTicketServices";
import SocialTicketThread from "@/components/project/Social-Ticket-details";
import { Clock, User, AlertCircle, FileText, Calendar, Hash } from "lucide-react";

// --- 🦴 Skeleton Loader Component ---
const DetailSkeleton = () => (
  <div className="container mx-auto p-4 lg:p-8 animate-pulse">
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Left Skeleton Card */}
      <div className="lg:col-span-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 space-y-6">
        <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded-lg w-1/2 mb-8"></div>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 bg-gray-100 dark:bg-gray-800 rounded w-1/4"></div>
            <div className="h-5 bg-gray-200 dark:bg-gray-800 rounded w-3/4"></div>
          </div>
        ))}
        <div className="mt-8 h-24 bg-gray-50 dark:bg-gray-800/50 rounded-2xl border border-gray-100 dark:border-gray-800"></div>
      </div>

      {/* Right Skeleton Thread */}
      <div className="lg:col-span-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-[2.5rem] h-[650px] p-8 space-y-6">
        <div className="flex justify-between items-center pb-6 border-b border-gray-100 dark:border-gray-800">
          <div className="flex gap-3">
            <div className="w-10 h-10 bg-gray-200 dark:bg-gray-800 rounded-xl"></div>
            <div className="space-y-2">
              <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-24"></div>
              <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded w-16"></div>
            </div>
          </div>
          <div className="w-20 h-8 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
        </div>
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex gap-4">
            <div className="w-11 h-11 bg-gray-200 dark:bg-gray-800 rounded-2xl shrink-0"></div>
            <div className="flex-1 space-y-3">
              <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-1/4"></div>
              <div className="h-16 bg-gray-100 dark:bg-gray-800/40 rounded-2xl w-full"></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);

export default function SocialTicketDetailPage() {
  const params = useParams();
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
  
  if (!ticketData) return (
    <div className="h-[60vh] flex flex-col items-center justify-center gap-4">
      <AlertCircle size={48} className="text-red-500 opacity-50" />
      <p className="text-sm font-black uppercase tracking-widest text-gray-500">Ticket not found.</p>
      <button onClick={() => window.history.back()} className="text-blue-500 font-bold text-xs uppercase underline">Go Back</button>
    </div>
  );

  return (
    <div className="container mx-auto p-4 lg:p-8 transition-colors min-h-screen">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left: Ticket Info Card */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-8 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
               <Hash size={14} className="text-blue-500" />
               <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest">Social Support</span>
            </div>
            <h2 className="text-2xl font-black text-gray-800 dark:text-white mb-8 uppercase tracking-tight border-b pb-6 border-gray-100 dark:border-gray-800">
              Ticket #{ticketData.id}
            </h2>
            
            <div className="space-y-6">
              <DetailRow label="Subject" value={ticketData.subject} icon={<FileText size={16} />} />
              <DetailRow label="Current Status" value={ticketData.status} />
              <DetailRow label="Priority Level" value={ticketData.priority} />
              <DetailRow 
                label="Registered On" 
                value={new Date(ticketData.created_at).toLocaleString()} 
                icon={<Clock size={16} />} 
              />
              <DetailRow 
                label="Target Deadline" 
                value={ticketData.deadline_date ? new Date(ticketData.deadline_date).toLocaleDateString() : "No Deadline Set"} 
                icon={<Calendar size={16} />} 
              />
            </div>

            <div className="mt-10 p-5 bg-gray-50 dark:bg-gray-800/50 rounded-[2rem] border border-gray-100 dark:border-gray-800">
              <p className="text-[10px] font-black uppercase text-gray-400 mb-3 tracking-[0.2em]">Context Description</p>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed italic">
                "{ticketData.description || 'The requester did not provide a detailed description.'}"
              </p>
            </div>
          </div>
        </div>

        {/* Right: Discussion Thread (Remarks) */}
        <div className="lg:col-span-2">
          <SocialTicketThread 
            ticketId={ticketId} 
            initialRemarks={ticketData.remarks || []} 
            onRefresh={fetchDetails}
          />
        </div>

      </div>
    </div>
  );
}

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