"use client";
import { useEffect, useState } from "react";
import { 
    Upload, FileSpreadsheet, ExternalLink, Loader2, 
    CheckCircle2, FileDown, MessageSquareText, AlertCircle, 
    XCircle, X, Info
} from "lucide-react";
import { PmnFileServices } from "@/middleware/services/project-house/PmnService";

// --- Toast Component ---
const Toast = ({ message, type, onClose }: { message: string, type: 'success' | 'error', onClose: () => void }) => (
    <div className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-lg shadow-2xl border animate-in slide-in-from-right duration-300 ${
        type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'
    }`}>
        {type === 'success' ? <CheckCircle2 className="w-5 h-5 text-green-600" /> : <XCircle className="w-5 h-5 text-red-600" />}
        <span className="text-sm font-medium">{message}</span>
        <button onClick={onClose} className="ml-2 hover:bg-black/5 p-1 rounded">
            <X className="w-4 h-4" />
        </button>
    </div>
);

export default function PmnSection({ ticketId }: { ticketId: number; allSkus: any[] }) {
    const [uploading, setUploading] = useState(false);
    const [generating, setGenerating] = useState(false);
    const [loading, setLoading] = useState(true);
    const [updatingCogs, setUpdatingCogs] = useState(false);

    // Toast State
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

    // Validation/Response States
    const [cogsResponse, setCogsResponse] = useState<{ updated_records: number; skipped_skus: string[]; total_processed: number; } | null>(null);
    const [validationErrors, setValidationErrors] = useState<{ sku: string; reasons: string[] }[]>([]);

    const [fileData, setFileData] = useState<{ id: string; url: string; filename: string; generatedUrl?: string; remarks?: string; } | null>(null);

    const showToast = (message: string, type: 'success' | 'error') => {
        setToast({ message, type });
        setTimeout(() => setToast(null), 5000);
    };

    useEffect(() => {
        const fetchExistingFile = async () => {
            try {
                const response = await PmnFileServices.getPmnFile(ticketId.toString());
                if (response?.file_info) {
                    setFileData({
                        id: response.file_info.id,
                        url: response.file_info.url,
                        filename: response.file_info.filename,
                        generatedUrl: response.file_info.generated_excel_url,
                        remarks: response.file_info.remarks
                    });
                }
            } catch (error) {
                console.log("No existing PMN file found.");
            } finally {
                setLoading(false);
            }
        };
        fetchExistingFile();
    }, [ticketId]);

    const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setUploading(true);
        setValidationErrors([]); 
        
        try {
            const response = await PmnFileServices.uploadPmnFile(ticketId.toString(), file);
            
            showToast("PMN Excel uploaded & Ticket SKUs Merged!", "success");
            setFileData({
                id: response.file_id,
                url: response.view_url,
                filename: file.name,
                remarks: response.remarks
            });
            setValidationErrors([]);
        } catch (error: any) {
            // Check body for generated clients, then data for standard axios/fetch
            const serverResponse = error.body || error.data || error;
            console.log("Server Error Data Caught:", serverResponse);

            if (serverResponse?.data?.invalid_skus) {
                setValidationErrors(serverResponse.data.invalid_skus);
                showToast("Validation failed for some SKUs", "error");
                
                // Auto-scroll to the error section after a tiny delay to allow DOM to update
                setTimeout(() => {
                    const errorElement = document.getElementById('validation-error-box');
                    if (errorElement) {
                        errorElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 100);
            } else {
                showToast(error.message || "Upload failed", "error");
            }
        } finally {
            setUploading(false);
            event.target.value = ''; 
        }
    };

    const handleCogsUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setUpdatingCogs(true);
        setCogsResponse(null);
        try {
            const response = await PmnFileServices.bulkUpdateCogs(file);
            setCogsResponse(response);
            showToast(`Successfully updated ${response.updated_records} products!`, "success");
        } catch (error: any) {
            showToast(error.message || "Bulk COGS update failed.", "error");
        } finally {
            setUpdatingCogs(false);
            event.target.value = '';
        }
    };

    const handleGenerateExcel = async () => {
        if (!fileData?.id) return;
        setGenerating(true);
        try {
            const response = await PmnFileServices.generatePmnExcel(fileData.id);
            showToast("Final Excel generated!", "success");
            setFileData(prev => prev ? { ...prev, generatedUrl: response.excel_url } : null);
            window.open(response.excel_url, "_blank");
        } catch (error: any) {
            showToast(error.message || "Failed to generate Excel.", "error");
        } finally {
            setGenerating(false);
        }
    };

    if (loading) return (
        <div className="p-6 flex justify-center items-center border rounded-xl"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
    );

    return (
        <div className="space-y-6 relative">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            {/* PMN Section */}
            <div className="p-6 bg-white border rounded-xl shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                    <div>
                        <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                            <FileSpreadsheet className="w-5 h-5 text-green-600" /> PMN Data Management
                        </h3>
                        {fileData && (
                            <p className="text-[10px] text-gray-400 mt-1">
                                Uploaded by <span className="font-medium">{fileData.uploaded_by || 'Unknown'}</span>
                            </p>
                        )}
                    </div>
                    {fileData && <span className="flex items-center gap-1 text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded-full"><CheckCircle2 className="w-3 h-3" /> File Active</span>}
                </div>

                {fileData?.remarks && (
                    <div className="p-3 bg-amber-50 border border-amber-100 rounded-lg flex gap-3 items-start">
                        <MessageSquareText className="w-4 h-4 text-amber-600 mt-0.5" />
                        <div className="text-sm italic text-amber-900">"{fileData.remarks}"</div>
                    </div>
                )}

                {/* Validation Errors for PMN Upload */}
                {validationErrors.length > 0 && (
                    <div 
                        id="validation-error-box" 
                        className="p-4 bg-red-50 border border-red-200 rounded-lg space-y-2 animate-in fade-in zoom-in duration-300"
                    >
                        <div className="flex items-center justify-between text-red-800 font-bold text-sm">
                            <div className="flex items-center gap-2">
                                <AlertCircle className="w-4 h-4" /> 
                                Validation Errors ({validationErrors.length})
                            </div>
                            <button 
                                onClick={() => setValidationErrors([])} 
                                className="text-xs text-red-500 hover:text-red-700 hover:underline flex items-center gap-1"
                            >
                                <X className="w-3 h-3" /> Dismiss
                            </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
                            {validationErrors.map((err, i) => (
                                <div key={i} className="text-[11px] bg-white border border-red-100 p-2 rounded shadow-sm flex flex-col hover:border-red-300 transition-colors">
                                    <div className="flex justify-between items-center border-b border-red-50 pb-1 mb-1">
                                        <span className="font-bold text-red-700 uppercase tracking-tight">{err.sku}</span>
                                        <span className="text-[9px] bg-red-100 text-red-600 px-1 rounded">Fix Required</span>
                                    </div>
                                    {err.reasons.map((r, ri) => (
                                        <div key={ri} className="flex items-start gap-1 text-gray-700 leading-tight">
                                            <span className="w-1.5 h-1.5 bg-red-400 rounded-full mt-1 flex-shrink-0" /> 
                                            {r}
                                        </div>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div className="flex flex-wrap gap-4 pt-2">
                    {/* ACTION: Upload Button */}
                    <label className={`cursor-pointer flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${uploading ? "bg-gray-100 text-gray-400" : "bg-blue-600 text-white hover:bg-blue-700 shadow-md"}`}>
                        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploading ? "Processing..." : fileData ? "Re-upload Excel" : "Upload PMN Excel"}
                        <input type="file" accept=".xlsx, .xls, .csv" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                    </label>

                    {/* ACTION: Generate Final Report */}
                    {fileData && (
                        <button 
                            onClick={handleGenerateExcel} 
                            disabled={generating} 
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${generating ? "bg-gray-100 text-gray-400" : "bg-green-600 text-white hover:bg-green-700 shadow-md"}`}
                        >
                            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                            {fileData.generatedUrl ? "Regenerate Report" : "Generate Final Report"}
                        </button>
                    )}

                    {/* LINK: View Source (Original File) */}
                    {fileData?.url && (
                        <a 
                            href={fileData.url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-all shadow-sm"
                        >
                            <ExternalLink className="w-4 h-4" />
                            View Source
                        </a>
                    )}

                    {/* LINK: Download Final Generated Report */}
                    {fileData?.generatedUrl && (
                        <a 
                            href={fileData.generatedUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-black transition-all shadow-md"
                        >
                            <FileDown className="w-4 h-4" />
                            Download Final Excel
                        </a>
                    )}
                </div>
            </div>

            {/* Admin COGS Section */}
            {/* <div className="p-6 bg-indigo-50/30 border border-indigo-100 rounded-xl space-y-4">
                <h3 className="text-lg font-semibold text-indigo-900 flex items-center gap-2"><Info className="w-5 h-5" /> Master COGS Update</h3>
                <label className={`cursor-pointer flex items-center gap-2 w-fit px-4 py-2 rounded-lg font-medium transition-all ${updatingCogs ? "bg-gray-200" : "bg-indigo-600 text-white hover:bg-indigo-700"}`}>
                    {updatingCogs ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Upload Master COGS
                    <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleCogsUpload} disabled={updatingCogs} />
                </label>

                {cogsResponse && (
                    <div className="p-4 bg-white border border-indigo-100 rounded-lg text-sm">
                        <p className="text-green-700 font-bold mb-2">Success: {cogsResponse.updated_records} updated.</p>
                        {cogsResponse.skipped_skus.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                                {cogsResponse.skipped_skus.map((s, i) => <span key={i} className="px-2 py-0.5 bg-gray-100 rounded font-mono text-[10px]">{s}</span>)}
                            </div>
                        )}
                    </div>
                )}
            </div> */}
        </div>
    );
}