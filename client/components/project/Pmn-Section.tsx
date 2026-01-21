"use client";

import { useEffect, useState } from "react";
import { 
    FileSpreadsheet, ExternalLink, Loader2, 
    CheckCircle2, FileDown, AlertCircle, 
    X, Info, Hash, RefreshCcw
} from "lucide-react";
import { PmnFileServices } from "@/middleware/services/project-house/PmnService";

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

interface PmnSectionProps {
    ticketId: number;
    allSkus: any[];
}

export default function PmnSection({ ticketId, allSkus = [] }: PmnSectionProps) {
    const [generating, setGenerating] = useState(false);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const [fileData, setFileData] = useState<{ 
        id?: number; 
        generatedUrl?: string; 
        external_no?: string;
        filename?: string;
    } | null>(null);

    const showToast = (message: string, type: 'success' | 'error') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 5000);
    };

    // Load existing data on mount
    useEffect(() => {
        const fetchExistingFile = async () => {
            try {
                const response = await PmnFileServices.getPmnFile(ticketId.toString());
                if (response?.file_info) {
                    setFileData({
                        id: response.file_info.id,
                        generatedUrl: response.file_info.generated_excel_url,
                        external_no: response.file_info.external_no,
                        filename: response.file_info.generated_excel_filename
                    });
                }
            } catch (error) {
                console.log("No existing PMN generation found.");
            } finally {
                setLoading(false);
            }
        };
        fetchExistingFile();
    }, [ticketId]);

    const handleGenerateExcel = async () => {
        // ✅ Check if SKUs exist before allowing generation
        if (!allSkus || allSkus.length === 0) {
            showToast("Cannot generate: No SKUs added to this ticket.", "error");
            return;
        }

        setGenerating(true);
        try {
            // ✅ Calls the new backend route that generates on-the-fly
            const response = await PmnFileServices.generatePmnExcel(ticketId.toString());
            
            showToast("PMN Excel generated successfully!", "success");
            
            setFileData({
                id: response.file_id,
                generatedUrl: response.excel_url,
                external_no: response.external_no,
                filename: response.filename
            });

            // Auto-open the file
            window.open(response.excel_url, "_blank");
        } catch (error: any) {
            showToast(error.message || "Failed to generate Excel.", "error");
        } finally {
            setGenerating(false);
        }
    };

    if (loading) return (
        <div className="p-10 flex justify-center items-center border-2 border-dashed rounded-2xl">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        </div>
    );

    return (
        <div className="space-y-4 relative">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            <div className="p-6 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-sm transition-all">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                        <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-xl">
                            <FileSpreadsheet className="w-6 h-6 text-green-600 dark:text-green-400" />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                                PMN Report Automation
                            </h3>
                            <p className="text-sm text-zinc-500 dark:text-zinc-400">
                                Generate the standard PMN order file using ticket items and customer data.
                            </p>
                        </div>
                    </div>

                    {fileData?.external_no && (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-100 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
                            <Hash className="w-4 h-4 text-zinc-400" />
                            <span className="text-sm font-mono font-bold text-zinc-700 dark:text-zinc-300">
                                {fileData.external_no}
                            </span>
                        </div>
                    )}
                </div>

                <hr className="my-6 border-zinc-100 dark:border-zinc-800" />

                <div className="flex flex-col sm:flex-row items-center gap-4">
                    {/* PRIMARY ACTION: GENERATE */}
                    <button 
                        onClick={handleGenerateExcel} 
                        disabled={generating} 
                        className={`group relative flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition-all active:scale-95 ${
                            generating 
                            ? "bg-zinc-100 text-zinc-400 cursor-not-allowed" 
                            : "bg-green-600 text-white hover:bg-green-700 shadow-lg shadow-green-500/20"
                        }`}
                    >
                        {generating ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                        ) : fileData?.generatedUrl ? (
                            <RefreshCcw className="w-5 h-5 group-hover:rotate-180 transition-transform duration-500" />
                        ) : (
                            <FileDown className="w-5 h-5" />
                        )}
                        {generating ? "Processing..." : fileData?.generatedUrl ? "Regenerate Report" : "Generate Final Excel"}
                    </button>

                    {/* SECONDARY ACTION: VIEW/DOWNLOAD */}
                    {fileData?.generatedUrl && (
                        <a 
                            href={fileData.generatedUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-6 py-3 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-700 dark:text-zinc-300 font-bold hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all active:scale-95"
                        >
                            <ExternalLink className="w-5 h-5" />
                            View Last Generated
                        </a>
                    )}
                </div>

                
            </div>
        </div>
    );
}