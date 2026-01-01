"use client";
import { useEffect, useState } from "react";
import { Upload, FileSpreadsheet, ExternalLink, Loader2, CheckCircle2, FileDown, MessageSquareText } from "lucide-react";
import { PmnFileServices } from "@/middleware/services/project-house/PmnService";

export default function PmnSection({
    ticketId,
}: {
    ticketId: number;
    allSkus: any[];
}) {
    const [uploading, setUploading] = useState(false);
    const [generating, setGenerating] = useState(false);
    const [loading, setLoading] = useState(true);
    // Added 'remarks' to the fileData state
    const [fileData, setFileData] = useState<{ 
        id: string; 
        url: string; 
        filename: string; 
        generatedUrl?: string;
        remarks?: string; 
    } | null>(null);

    useEffect(() => {
        const fetchExistingFile = async () => {
            try {
                const response = await PmnFileServices.getPmnFile(ticketId.toString());
                if (response && response.file_info) {
                    setFileData({
                        id: response.file_info.id,
                        url: response.file_info.url,
                        filename: response.file_info.filename,
                        generatedUrl: response.file_info.generated_excel_url,
                        remarks: response.file_info.remarks // Capture remarks here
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
        try {
            const response = await PmnFileServices.uploadPmnFile(ticketId.toString(), file);
            alert("PMN Excel uploaded successfully!");
            
            setFileData({
                id: response.file_id,
                url: response.view_url,
                filename: file.name,
                remarks: response.remarks // Update remarks after upload
            });
        } catch (error: any) {
            alert(error.message || "Upload failed.");
        } finally {
            setUploading(false);
        }
    };

    const handleGenerateExcel = async () => {
        if (!fileData?.id) return;
        setGenerating(true);
        try {
            const response = await PmnFileServices.generatePmnExcel(fileData.id);
            alert("Final Excel generated successfully!");
            setFileData(prev => prev ? { ...prev, generatedUrl: response.excel_url } : null);
            window.open(response.excel_url, "_blank");
        } catch (error: any) {
            alert(error.message || "Failed to generate Excel.");
        } finally {
            setGenerating(false);
        }
    };

    if (loading) {
        return (
            <div className="p-6 flex justify-center items-center border rounded-xl">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            </div>
        );
    }

    return (
        <div className="p-6 bg-white border rounded-xl shadow-sm">
            <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                    <FileSpreadsheet className="w-5 h-5 text-green-600" />
                    PMN Data Management
                </h3>
                {fileData && (
                    <span className="flex items-center gap-1 text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded-full">
                        <CheckCircle2 className="w-3 h-3" />
                        File Active
                    </span>
                )}
            </div>

            {/* Remarks Section - Only shows if fileData exists and has remarks */}
            {fileData?.remarks && (
                <div className="mb-4 p-3 bg-amber-50 border border-amber-100 rounded-lg flex gap-3 items-start">
                    <MessageSquareText className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                    <div className="flex flex-col">
                        <span className="text-xs font-bold text-amber-700 uppercase tracking-wider">File Remarks</span>
                        <p className="text-sm text-amber-900 italic">"{fileData.remarks}"</p>
                    </div>
                </div>
            )}

            <p className="text-sm text-gray-500 mb-6">
                {fileData 
                    ? `Current file: ${fileData.filename}.`
                    : `No PMN file uploaded for Ticket #${ticketId}. Please upload an Excel file.`}
            </p>

            <div className="flex flex-wrap gap-4">
                <label className={`
                    relative cursor-pointer flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all
                    ${uploading ? "bg-gray-100 text-gray-400" : "bg-blue-600 text-white hover:bg-blue-700 shadow-md"}
                `}>
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    {uploading ? "Uploading..." : fileData ? "Re-upload Excel" : "Upload PMN Excel"}
                    <input type="file" accept=".xlsx, .xls, .csv" className="hidden" onChange={handleFileUpload} disabled={uploading || generating} />
                </label>

                {fileData && (
                    <button
                        onClick={handleGenerateExcel}
                        disabled={generating || uploading}
                        className={`
                            flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all
                            ${generating ? "bg-gray-100 text-gray-400" : "bg-green-600 text-white hover:bg-green-700 shadow-md"}
                        `}
                    >
                        {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                        {generating ? "Generating..." : fileData.generatedUrl ? "Regenerate Final Excel" : "Generate Final Excel"}
                    </button>
                )}

                {fileData?.url && (
                    <a href={fileData.url} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-all shadow-sm">
                        <ExternalLink className="w-4 h-4" />
                        View Source
                    </a>
                )}

                {fileData?.generatedUrl && (
                    <a href={fileData.generatedUrl} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-2 px-4 py-2 bg-gray-800 text-white rounded-lg hover:bg-black transition-all shadow-md">
                        <FileDown className="w-4 h-4" />
                        Download Final Report
                    </a>
                )}
            </div>
        </div>
    );
}