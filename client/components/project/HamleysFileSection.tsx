"use client";

import { useEffect, useState } from "react";
import { HamleysServices } from "@/middleware/services/project-house/HamleysServices";
import HamleysChecklist from "./HamleysCheckList";
import HamleysPrintLabelDialog from "./HamleysPrintLabel";

export default function HamleysSection({
  ticketId,
  allSkus,
  ticketDeadline
}: {
  ticketId: number;
  allSkus: any[];
  ticketDeadline: string | Date
}) {
  // We store the specific file record (including items and excel url)
  const [fileData, setFileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [generatingExcel, setGeneratingExcel] = useState(false);

  const [showPrintDialog, setShowPrintDialog] = useState(false);

  // ---------------- LOAD DATA ----------------
  const loadHamleysFile = async () => {
    try {
      setLoading(true);
      const res = await HamleysServices.getHamleysFile(ticketId.toString());

      console.log("Hamleys File Data:", res);
      
      // Since backend returns an array of files, we take the most recent one (index 0)
      if (res && res.length > 0) {
        setFileData(res[0]);
      } else {
        setFileData(null);
      }
    } catch (err) {
      console.error("Failed to load Hamleys data", err);
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHamleysFile();
  }, [ticketId]);

  

  // ---------------- UPLOAD FILE ----------------
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      await HamleysServices.uploadHamleysFile(ticketId.toString(), file);
      await loadHamleysFile(); // Reload to get extracted items
    } catch (err) {
      console.error("Upload failed:", err);
      alert("Failed to upload/process Hamleys file");
    } finally {
      setUploading(false);
    }
  };

  // ---------------- GENERATE EXCEL ----------------
  const handleGenerateExcel = async () => {
    if (!fileData?.file_id) return;

    setGeneratingExcel(true);
    try {
      const res = await HamleysServices.generateHamleysExcel(fileData.file_id.toString());
      await loadHamleysFile(); // Reload to update generated_excel_url in UI
      if (res.excel_url) {
        window.open(res.excel_url, "_blank");
      }
    } catch (err) {
      console.error("Excel generation failed:", err);
    } finally {
      setGeneratingExcel(false);
    }
  };

  if (loading) return <div className="p-6 text-center animate-pulse text-rose-500">Loading Hamleys Data...</div>;

  return (
    <div className="p-6 rounded-2xl border shadow bg-rose-50 dark:bg-gray-900 dark:border-rose-900/30 transition-colors">
      <div className="flex items-center gap-2 mb-4">
        <h2 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
          Hamleys Section
        </h2>
        <span className="px-2 py-0.5 bg-rose-200 text-rose-800 text-xs font-bold rounded uppercase">Retail</span>
      </div>

      {/* --- UPLOAD SECTION (If no file exists) --- */}
      {!fileData && (
        <div className="border-2 border-dashed border-rose-200 rounded-xl p-8 text-center bg-white dark:bg-gray-800">
          <label className="cursor-pointer">
            <span className="text-sm text-gray-600 dark:text-gray-400 block mb-2 font-medium">
              Upload Hamleys PO (Excel or PDF) to start extraction
            </span>
            <input
              type="file"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
              id="hamleys-upload"
            />
            <div className="inline-block px-6 py-2 bg-rose-600 text-white rounded-lg shadow hover:bg-rose-700 transition-all">
              {uploading ? "Processing & Extracting..." : "Choose File"}
            </div>
          </label>
        </div>
      )}

      {/* --- DATA VIEW (If file exists) --- */}
      {fileData && (
        <div className="mt-4 space-y-4">
          {/* File Info Header */}
          <div className="flex justify-between items-center p-4 rounded-lg bg-white dark:bg-gray-800 border border-rose-100">
            <div>
              <p className="font-bold text-gray-900 dark:text-gray-100">{fileData.original_filename}</p>
              <p className="text-xs text-gray-500">Uploaded on {new Date(fileData.uploaded_at).toLocaleDateString()}</p>
            </div>
            <a
              href={fileData.file_path}
              target="_blank"
              className="px-3 py-1 bg-gray-100 text-gray-700 rounded text-xs font-bold hover:bg-gray-200"
            >
              View Source PO
            </a>
          </div>

          {/* Action Row */}
          <div className="flex gap-3">
             {/* Excel Generation / Download Toggle */}
             {fileData.generated_excel_url ? (
               <a
                 href={fileData.generated_excel_url}
                 target="_blank"
                 className="flex-1 text-center px-4 py-2 bg-green-600 text-white rounded-lg shadow hover:bg-green-700 font-bold transition-all"
               >
                 Download Final Dispatch Excel
               </a>
             ) : (
               <button
                 onClick={handleGenerateExcel}
                 disabled={generatingExcel}
                 className="flex-1 px-4 py-2 bg-rose-600 text-white rounded-lg shadow hover:bg-rose-700 font-bold disabled:opacity-50"
               >
                 {generatingExcel ? "Generating Excel..." : "Generate Dispatch Excel"}
               </button>
             )}
            
            <button
              onClick={() => setShowPrintDialog(true)}
              className="px-4 py-2 border border-rose-600 text-rose-600 rounded-lg font-bold hover:bg-rose-50"
            >
              Print Labels
            </button>
          </div>

          {/* Extracted Items Table */}
          <div className="overflow-auto rounded-lg border border-gray-200 max-h-80 bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 bg-rose-100 text-gray-900">
                <tr>
                  <th className="px-3 py-2">Article No</th>
                  <th className="px-3 py-2">EAN / Barcode</th>
                  <th className="px-3 py-2">Customer-Code</th>
                  <th className="px-3 py-2 text-center">Qty</th>
                  <th className="px-3 py-2">Unit Rate</th>
                  <th className="px-3 py-2">Final Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {fileData.items?.map((item: any) => (
                  <tr key={item.id} className="hover:bg-rose-50/50">
                    <td className="px-3 py-2 font-mono text-xs">{item.article_no}</td>
                    <td className="px-3 py-2">{item.ean_code}</td>
                    <td className="px-3 py-2 font-semibold text-rose-700">{item.store_code}</td>
                    <td className="px-3 py-2 text-center font-bold">{item.qty}</td>
                    <td className="px-3 py-2">₹{item.unit_rate}</td>
                    <td className="px-3 py-2 font-medium text-green-700">₹{item.final_unit_price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 text-xs text-blue-800">
             <strong>Shipping To:</strong> {fileData.items?.[0]?.store_name} — {fileData.items?.[0]?.ship_address}
          </div>
        </div>
      )}

      {fileData && (
        <HamleysChecklist 
          fileId={fileData.file_id} 
          ticketId={ticketId}
          items={fileData.items}

          approval = {fileData.is_dispatched_approved}
          approvalAt = {fileData.approval_at}
          approvalRemarks = {fileData.approval_remarks}
          ticketDeadline={ticketDeadline}
          courierCharges={fileData.courier_charges}
          securityOtp={fileData.security_otp}
          warehouseName={fileData.warehouse?.name}
          remainingQtyRemark={fileData.remaining_qty_remark}
        />
      )}

      {fileData && (
        <HamleysPrintLabelDialog
          open={showPrintDialog}
          onClose={setShowPrintDialog}
          items={fileData.items || []}
          allSkus={allSkus}
        />
      )}
    </div>
  );
}