"use client";

import { useEffect, useState } from "react";
import { 
    FileSpreadsheet, ExternalLink, Loader2, 
    CheckCircle2, FileDown, AlertCircle, 
    X, Info, Hash, RefreshCcw, Image as ImageIcon, Mic, Download, ShieldCheck, Lock, User, MapPin, Phone
} from "lucide-react";
import { PmnFileServices } from "@/middleware/services/project-house/PmnService";
import useAuthStore from "@/stores/authStore";

// --- Toast Component ---
const Toast = ({ message, type, onClose }: { message: string, type: 'success' | 'error', onClose: () => void }) => (
    <div className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-2xl border animate-in slide-in-from-right duration-300 ${
        type === 'success' 
        ? 'bg-green-50 border-green-200 text-green-800 dark:bg-green-900/30 dark:border-green-800 dark:text-green-300' 
        : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/30 dark:border-red-800 dark:text-red-300'
    }`}>
        {type === 'success' ? <CheckCircle2 className="w-5 h-5 text-green-600" /> : <AlertCircle className="w-5 h-5 text-red-600" />}
        <span className="text-sm font-semibold">{message}</span>
        <button onClick={onClose} className="ml-2 hover:bg-black/5 dark:hover:bg-white/10 p-1 rounded-full"><X className="w-4 h-4" /></button>
    </div>
);

interface Attachment {
    id: number;
    file_url: string;
    file_name: string;
    attachment_type: 'image' | 'voice_message';
}

export default function PmnSection({ ticketId, allSkus = [] }: { ticketId: number; allSkus: any[] }) {
    const [generating, setGenerating] = useState(false);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const [attachments, setAttachments] = useState<Attachment[]>([]);
    const [customerInfo, setCustomerInfo] = useState<any>(null);
    const [isApproving, setIsApproving] = useState(false);
    const [fileData, setFileData] = useState<any>(null);

    const user = useAuthStore((state: any) => state.user);

    const showToast = (message: string, type: 'success' | 'error') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 5000);
    };

    const getDirectAttachmentUrl = (url: string) => {
        if (!url) return "";
        const separator = url.includes("?") ? "&" : "?";
        return url.includes("download=1") ? url : `${url}${separator}download=1`;
    };

    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const response = await PmnFileServices.getPmnFile(ticketId.toString());
                if (response?.file_info) {
                    setFileData({
                        ...response.file_info,
                        generatedUrl: response.file_info.generated_excel_url || null
                    });
                }
                if (response?.attachments) setAttachments(response.attachments);
                if (response?.customer_info) setCustomerInfo(response.customer_info);
            } catch (error) { console.log("Init fetch failed"); } 
            finally { setLoading(false); }
        };
        fetchInitialData();
    }, [ticketId]);

    const handleApprove = async () => {
        if (user?.id === 225) {
            return showToast("You are not authorized to approve tickets.", "error");
        }
        setIsApproving(true);
        try {
            // WE NOW PASS TICKET ID because PmnFile record might not exist yet
            const response = await PmnFileServices.approvePmnByTicket(ticketId.toString());
            
            showToast("Approved! Excel generation unlocked.", "success");
            
            // Backend should return the new PmnFile info
            setFileData(response.file_info || { is_approved: true });
        } catch (error: any) {
            const errorMsg = error.response?.data?.message || "Approval failed.";
            showToast(errorMsg, "error");
        } finally { setIsApproving(false); }
    };

    const handleGenerateExcel = async () => {
        if (!allSkus?.length) return showToast("No SKUs added.", "error");
        setGenerating(true);
        try {
            const response = await PmnFileServices.generatePmnExcel(ticketId.toString());
            setFileData((prev: any) => ({ 
                ...prev, 
                generatedUrl: response.excel_url, 
                external_no: response.external_no, 
                is_approved: true 
            }));
            window.open(response.excel_url, "_blank");
            showToast("Excel generated successfully!", "success");
        } catch (error: any) { showToast("Failed to generate Excel.", "error"); } 
        finally { setGenerating(false); }
    };

    if (loading) return <div className="p-10 flex justify-center"><Loader2 className="animate-spin text-blue-600" /></div>;

    const images = attachments.filter(a => a.attachment_type === 'image');
    const voiceMessages = attachments.filter(a => a.attachment_type === 'voice_message');
    const isApproved = fileData?.is_approved === true;

    return (
        <div className="space-y-4 relative">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            <div className="p-6 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm transition-all">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div className="flex items-start gap-3">
                        <div className={`p-3 rounded-xl ${isApproved ? 'bg-green-100 dark:bg-green-900/30' : 'bg-amber-100 dark:bg-amber-900/30'}`}>
                            <FileSpreadsheet className={`w-6 h-6 ${isApproved ? 'text-green-600' : 'text-amber-600'}`} />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold flex items-center gap-2">PMN Report Automation {isApproved && <ShieldCheck className="w-4 h-4 text-green-500" />}</h3>
                            <p className="text-sm text-zinc-500">{isApproved ? "Approved & Unlocked" : "Locked: Requires Owner Approval"}</p>
                        </div>
                    </div>
                    {fileData?.external_no && (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                            <Hash className="w-4 h-4 text-zinc-400" /><span className="text-sm font-mono font-bold">{fileData.external_no}</span>
                        </div>
                    )}
                </div>

                {/* Customer Details Section */}
                <div className={`grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl border mb-6 transition-all ${!isApproved ? 'opacity-40 grayscale bg-zinc-50' : 'bg-blue-50/30 border-blue-100'}`}>
                    <div className="flex items-center gap-3"><User className="w-4 h-4 text-zinc-400" /><div><p className="text-[10px] uppercase text-zinc-400 font-bold">Customer</p><p className="text-sm font-semibold">{customerInfo?.name || "N/A"}</p></div></div>
                    <div className="flex items-center gap-3"><Phone className="w-4 h-4 text-zinc-400" /><div><p className="text-[10px] uppercase text-zinc-400 font-bold">Contact</p><p className="text-sm font-semibold">{customerInfo?.phone || "N/A"}</p></div></div>
                    <div className="flex items-center gap-3"><MapPin className="w-4 h-4 text-zinc-400" /><div><p className="text-[10px] uppercase text-zinc-400 font-bold">City</p><p className="text-sm font-semibold">{customerInfo?.city || "N/A"}</p></div></div>
                </div>

                <hr className="my-6 border-zinc-100 dark:border-zinc-800" />

                {/* Media Section */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                    <div className="space-y-3">
                        <h4 className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-2"><ImageIcon className="w-4 h-4" /> PHOTOS ({images.length})</h4>
                        <div className="grid grid-cols-2 gap-3">
                            {images.map((img) => (
                                <a key={img.id} href={img.file_url} target="_blank" rel="noopener noreferrer" className="group relative aspect-video rounded-xl overflow-hidden border bg-zinc-100 dark:bg-zinc-900">
                                    <img src={getDirectAttachmentUrl(img.file_url)} alt={img.file_name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                    <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"><ExternalLink className="w-5 h-5 text-white" /></div>
                                </a>
                            ))}
                        </div>
                    </div>
                    <div className="space-y-3">
                        <h4 className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-2"><Mic className="w-4 h-4" /> VOICE INSTRUCTIONS ({voiceMessages.length})</h4>
                        <div className="space-y-2">
                            {voiceMessages.map((voice) => (
                                <div key={voice.id} className="flex flex-col gap-2 p-3 bg-zinc-50 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
                                    <div className="flex items-center justify-between"><span className="text-[10px] font-medium truncate max-w-[150px]">{voice.file_name}</span><a href={getDirectAttachmentUrl(voice.file_url)} download className="p-1 hover:bg-zinc-200 rounded"><Download className="w-3 h-3 text-zinc-500" /></a></div>
                                    <audio src={getDirectAttachmentUrl(voice.file_url)} controls className="h-8 w-full" />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row items-center gap-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    {!isApproved ? (
                        <button onClick={handleApprove} disabled={isApproving} className={`flex items-center justify-center gap-2 px-8 py-3 rounded-xl font-bold transition-all active:scale-95 shadow-lg w-full sm:w-auto ${isApproving ? "bg-zinc-100 text-zinc-400" : "bg-blue-600 text-white hover:bg-blue-700 shadow-blue-500/20"}`}>
                            {isApproving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lock className="w-5 h-5" />}
                            {isApproving ? "Processing..." : "Unlock & Approve Report"}
                        </button>
                    ) : (
                        <>
                            <button onClick={handleGenerateExcel} disabled={generating} className="flex items-center gap-2 px-8 py-3 bg-green-600 text-white rounded-xl font-bold hover:bg-green-700 shadow-lg shadow-green-500/20 transition-all active:scale-95 w-full sm:w-auto">
                                {generating ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileDown className="w-5 h-5" />}
                                {fileData?.generatedUrl ? "Regenerate Excel" : "Generate Final Excel"}
                            </button>
                            {fileData?.generatedUrl && (
                                <a href={fileData.generatedUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 px-8 py-3 border border-zinc-200 rounded-xl text-zinc-700 font-bold hover:bg-zinc-50 transition-all w-full sm:w-auto">
                                    <Download className="w-5 h-5" />Download Last Generated
                                </a>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
