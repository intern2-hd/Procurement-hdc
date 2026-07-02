"use client";

import { useEffect, useState } from "react";
import { 
    ExternalLink, Loader2, 
    CheckCircle2, AlertCircle, 
    X, Info, Image as ImageIcon, Mic,
    Play, Download, FileDown, RefreshCcw,
    ShieldCheck, Lock, Hash
} from "lucide-react";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { PmnFileServices } from "@/middleware/services/project-house/PmnService";
import useStore from "@/stores/authStore";

// --- Toast Component ---
const Toast = ({ message, type, onClose }: { message: string, type: 'success' | 'error', onClose: () => void }) => (
    <div className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-2xl border animate-in slide-in-from-right duration-300 ${
        type === 'success' 
        ? 'bg-green-50 border-green-200 text-green-800 dark:bg-green-900/30 dark:border-green-800 dark:text-green-300' 
        : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/30 dark:border-red-800 dark:text-red-300'
    }`}>
        {type === 'success' ? <CheckCircle2 className="w-5 h-5 text-green-600" /> : <AlertCircle className="w-5 h-5 text-red-600" />}
        <span className="text-sm font-semibold">{message}</span>
        <button onClick={onClose} className="ml-2 hover:bg-black/5 dark:hover:bg-white/10 p-1 rounded-full">
            <X className="w-4 h-4" />
        </button>
    </div>
);

interface Attachment {
    id: number;
    file_url: string;
    file_name: string;
    attachment_type: 'image' | 'voice_message';
    uploaded_at: string;
}

interface CustomizationSectionProps {
    ticketId: number;
    allSkus?: any[];
    ticketDeadline?: string;
}

export default function CustomizationSection({ ticketId, allSkus = [], ticketDeadline }: CustomizationSectionProps) {
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [isApproving, setIsApproving] = useState(false);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const [attachments, setAttachments] = useState<Attachment[]>([]);
    
    // State for approval & file data
    const [fileData, setFileData] = useState<any>(null);

    // Get current user from auth store
    const user = useStore((state) => state.user);

    const showToast = (message: string, type: 'success' | 'error') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 5000);
    };

    useEffect(() => {
    const fetchData = async () => {
        try {
            const response = await PmnFileServices.getCustomizationDetails(ticketId.toString());
            
            if (response?.attachments) {
                setAttachments(response.attachments);
            }

            if (response?.file_info) {
                setFileData({
                    id: response.file_info.id,
                    generatedUrl: response.file_info.generated_excel_url,
                    external_no: response.file_info.external_no,
                    is_approved: response.file_info.is_approved || false,
                    approved_at: response.file_info.approved_at,
                    approved_by: response.file_info.approved_by,
                });
            }
        } catch (error) {
            console.error("Failed to load customization data:", error);
            showToast("Could not load customization attachments.", "error");
        } finally {
            setLoading(false);
        }
    };
    fetchData();
}, [ticketId]);

    const handleApprove = async () => {
        if (user?.id === 225) {
            return showToast("You are not authorized to approve tickets.", "error");
        }
        setIsApproving(true);
        try {
            const response = await PmnFileServices.approvePmnByTicket(ticketId.toString());
            
            showToast("Approved! Excel generation unlocked.", "success");
            
            // Update fileData with approved state
            setFileData((prev: any) => ({
                ...prev,
                ...response.file_info,
                is_approved: true,
            }));
        } catch (error: any) {
            const errorMsg = error?.body?.data?.message || error?.message || "Approval failed.";
            showToast(errorMsg, "error");
        } finally {
            setIsApproving(false);
        }
    };

    const handleGenerateExcel = async () => {
        if (allSkus.length === 0) {
            showToast("Cannot generate: No SKUs added to this ticket.", "error");
            return;
        }

        setGenerating(true);
        try {
            const response = await PmnFileServices.generateCustomizationExcel(ticketId.toString());
            
            showToast("Order Excel generated successfully!", "success");
            
            setFileData((prev: any) => ({
                ...prev,
                generatedUrl: response.excel_url,
                external_no: response.external_no,
                is_approved: true,
            }));

            window.open(response.excel_url, "_blank");
        } catch (error: any) {
            showToast(error.message || "Failed to generate Excel.", "error");
        } finally {
            setGenerating(false);
        }
    };

    if (loading) return (
        <div className="p-10 flex justify-center items-center border-2 border-dashed rounded-2xl">
            <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
        </div>
    );

    const images = attachments.filter(a => a.attachment_type === 'image');
    const voiceNotes = attachments.filter(a => a.attachment_type === 'voice_message');
    const isApproved = fileData?.is_approved === true;

    const getDirectAttachmentUrl = (url: string) => {
    if (!url) return "";
    
    let directUrl = url;
    const separator = directUrl.includes("?") ? "&" : "?";
    
    if (!directUrl.includes("download=1")) {
        directUrl = `${directUrl}${separator}download=1`;
    }
    
    return directUrl;
};

    return (
        <div className="space-y-4 relative">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            <div className="p-6 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm transition-all">
                
                {/* Header Section */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div className="flex items-start gap-3">
                        <div className={`p-3 rounded-xl ${isApproved ? 'bg-green-100 dark:bg-green-900/30' : 'bg-amber-100 dark:bg-amber-900/30'}`}>
                            <ImageIcon className={`w-6 h-6 ${isApproved ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'}`} />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                                Customization Details
                                {isApproved && <ShieldCheck className="w-4 h-4 text-green-500" />}
                            </h3>
                            <p className="text-sm text-zinc-500">
                                {isApproved ? "Approved & Unlocked — Ready for Excel generation" : "Locked: Requires Admin / Ticket Creator Approval"}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                         {fileData?.external_no && fileData.external_no !== "Not Generated" && (
                            <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                                <Hash className="w-4 h-4 text-zinc-400" />
                                <span className="text-sm font-mono font-bold">{fileData.external_no}</span>
                            </div>
                        )}
                        {ticketDeadline && (
                             <span className="text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
                                Deadline: {new Date(ticketDeadline).toLocaleDateString()}
                             </span>
                        )}
                    </div>
                </div>

                {/* Media Content Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Images */}
                    <div className="space-y-3">
                        <h4 className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Reference Photos ({images.length})</h4>
                        {images.length > 0 ? (
                            <div className="grid grid-cols-2 gap-3">
                               {images.map((img) => (
    <a key={img.id} href={img.file_url} target="_blank" className="group relative aspect-video rounded-xl overflow-hidden border bg-zinc-100 dark:bg-zinc-900">
        <img 
            src={getDirectAttachmentUrl(img.file_url)} 
            alt={img.file_name} 
            className="w-full h-full object-cover group-hover:scale-105 transition-transform" 
            onError={(e) => {
                e.currentTarget.style.display = 'none'; 
                const parent = e.currentTarget.parentElement;
                if (parent) parent.innerHTML += '<div class="flex items-center justify-center h-full text-zinc-400 text-xs">Preview Unavailable</div>';
            }}
        />
        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
            <ExternalLink className="w-5 h-5 text-white" />
        </div>
    </a>
))}
                            </div>
                        ) : (
                            <div className="p-8 border-2 border-dashed rounded-xl text-center text-zinc-400 text-xs italic">No images provided</div>
                        )}
                    </div>

                    {/* Voice */}
                    <div className="space-y-3">
                        <h4 className="text-sm font-bold text-zinc-700 dark:text-zinc-300">Voice Instructions ({voiceNotes.length})</h4>
                        {voiceNotes.length > 0 ? (
                            <div className="space-y-2">
                                {voiceNotes.map((voice) => (
                                    <div key={voice.id} className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
                                        <div className="flex items-center gap-3">
                                            <Mic className="w-4 h-4 text-red-500" />
                                            <span className="text-xs font-medium truncate max-w-[120px]">{voice.file_name}</span>
                                        </div>
                                        <div className="flex gap-1">
                                            <a href={voice.file_url} target="_blank" className="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-md">
                                                <Play className="w-4 h-4 text-zinc-600" />
                                            </a>
                                            <a href={voice.file_url + "&download=1"} className="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-md">
                                                <Download className="w-4 h-4 text-zinc-600" />
                                            </a>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 border-2 border-dashed rounded-xl text-center text-zinc-400 text-xs italic">No voice notes attached</div>
                        )}
                    </div>
                </div>

                <hr className="my-8 border-zinc-100 dark:border-zinc-800" />

                {/* --- APPROVAL & GENERATION ACTION SECTION --- */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    

                    <div className="flex items-center gap-3 w-full sm:w-auto">
                        {!isApproved ? (
                            /* Show Approve Button when not yet approved */
                            <button 
                                onClick={handleApprove} 
                                disabled={isApproving} 
                                className={`flex items-center justify-center gap-2 px-8 py-3 rounded-xl font-bold transition-all active:scale-95 shadow-lg w-full sm:w-auto ${
                                    isApproving 
                                    ? "bg-zinc-100 text-zinc-400 cursor-not-allowed" 
                                    : "bg-blue-600 text-white hover:bg-blue-700 shadow-blue-500/20"
                                }`}
                            >
                                {isApproving ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                    <Lock className="w-5 h-5" />
                                )}
                                {isApproving ? "Processing..." : "Unlock & Approve"}
                            </button>
                        ) : (
                            /* Show Generate Excel after approval */
                            <>
                                <button 
                                    onClick={handleGenerateExcel} 
                                    disabled={generating} 
                                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold transition-all active:scale-95 ${
                                        generating 
                                        ? "bg-zinc-100 text-zinc-400 cursor-not-allowed" 
                                        : "bg-green-600 text-white hover:bg-green-700 shadow-lg shadow-green-500/20"
                                    }`}
                                >
                                    {generating ? (
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                    ) : fileData?.generatedUrl ? (
                                        <RefreshCcw className="w-5 h-5" />
                                    ) : (
                                        <FileDown className="w-5 h-5" />
                                    )}
                                    {generating ? "Processing..." : fileData?.generatedUrl ? "Regenerate Sheet" : "Generate Processing Sheet"}
                                </button>

                                {/* View Download Link */}
                                {fileData?.generatedUrl && (
                                    <a 
                                        href={fileData.generatedUrl} 
                                        target="_blank" 
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-center gap-2 px-6 py-2.5 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-700 dark:text-zinc-400 font-bold hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all"
                                    >
                                        <Download className="w-5 h-5" />
                                        Download Last Generated
                                    </a>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}