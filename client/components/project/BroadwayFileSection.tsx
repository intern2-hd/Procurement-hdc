"use client";

import { useEffect, useRef, useState } from "react";
import { BroadwayServices } from "@/middleware/services/project-house/BroadwayServices";
import BroadwayPrintLabelDialog from "./BroadwayPrintLabel";
import { ShieldCheck, CheckCircle, Loader2 } from "lucide-react";

const TICKET_REMARKS = [
  "Vendor delayed procurement",
  "Vendor couldn't fulfill the required quantity",
  "In-house production delay",
  "Sucessful delivery",
  "In-House dispatch delay",
];

export default function BroadwaySection({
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
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [uploadingVinculum, setUploadingVinculum] = useState(false);
  const [vinculumComparison, setVinculumComparison] = useState<Record<string, any> | null>(null);
  const vinculumInputRef = useRef<HTMLInputElement>(null);

  const [uploadingEwayBill, setUploadingEwayBill] = useState(false);
  const [ewayComparison, setEwayComparison] = useState<Record<string, any> | null>(null);
  const ewayInputRef = useRef<HTMLInputElement>(null);

  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [approving, setApproving] = useState(false);
  const [delayRemark, setDelayRemark] = useState("");

  const isPastDeadline = ticketDeadline && new Date() > new Date(ticketDeadline);

  // ---------------- LOAD DATA ----------------
  const loadBroadwayFile = async () => {
    try {
      setLoading(true);
      const res = await BroadwayServices.getBroadwayFile(ticketId.toString());

      console.log("Broadway File Data:", res);

      // Since backend returns an array of files, we take the most recent one (index 0)
      if (res && res.length > 0) {
        setFileData(res[0]);
      } else {
        setFileData(null);
      }
    } catch (err) {
      console.error("Failed to load Broadway data", err);
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBroadwayFile();
  }, [ticketId]);

  // ---------------- UPLOAD FILE ----------------
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      await BroadwayServices.uploadBroadwayFile(ticketId.toString(), file);
      await loadBroadwayFile(); // Reload to get extracted items
    } catch (err) {
      console.error("Upload failed:", err);
      alert("Failed to upload/process Broadway file");
    } finally {
      setUploading(false);
    }
  };

  // ---------------- GENERATE EXCEL ----------------
  const handleGenerateExcel = async () => {
    if (!fileData?.file_id) return;

    setGeneratingExcel(true);
    try {
      const res = await BroadwayServices.generateBroadwayExcel(fileData.file_id.toString());
      await loadBroadwayFile(); // Reload to update generated_excel_url in UI
      if (res) {
        // Auto-trigger download immediately after generation via backend stream
        handleDownloadExcel(fileData.file_id);
      }
    } catch (err) {
      console.error("Excel generation failed:", err);
    } finally {
      setGeneratingExcel(false);
    }
  };

  // ---------------- DOWNLOAD EXCEL (backend stream, no CORS) ----------------
  const handleDownloadExcel = async (file_id: number) => {
    if (!file_id || downloadingExcel) return;
    setDownloadingExcel(true);
    try {
      const blob = await BroadwayServices.downloadBroadwayExcel(file_id);
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileData?.generated_excel_filename || `broadway-final-${file_id}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      console.error("Excel download failed:", err);
      alert("Failed to download excel. Please try again.");
    } finally {
      setDownloadingExcel(false);
    }
  };

  // ---------------- VINCULUM UPLOAD ----------------
  const handleVinculumUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !fileData?.file_id) return;
    setUploadingVinculum(true);
    try {
      const res = await BroadwayServices.uploadBroadwayVinculum(fileData.file_id, file);
      setVinculumComparison(res.comparison);
      await loadBroadwayFile();
    } catch (err) {
      console.error("Vinculum upload failed:", err);
      alert("Failed to upload Vinculum invoice. Please try again.");
    } finally {
      setUploadingVinculum(false);
      // Reset input so same file can be re-uploaded
      if (vinculumInputRef.current) vinculumInputRef.current.value = "";
    }
  };

  // ---------------- EWAY BILL UPLOAD ----------------
  const handleEwayUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !fileData?.file_id) return;
    setUploadingEwayBill(true);
    try {
      const res = await BroadwayServices.uploadBroadwayEwayBill(fileData.file_id, file);
      setEwayComparison(res.comparison);
      await loadBroadwayFile();
    } catch (err) {
      console.error("Eway bill upload failed:", err);
      alert("Failed to upload E-Way Bill. Please try again.");
    } finally {
      setUploadingEwayBill(false);
      if (ewayInputRef.current) ewayInputRef.current.value = "";
    }
  };

  // ---------------- DISPATCH APPROVAL ----------------
  const handleApproveDispatch = async () => {
    if (!fileData?.id) return;
    setApproving(true);
    try {
      await BroadwayServices.approveBroadwayDispatch(fileData.id, delayRemark);
      await loadBroadwayFile(); // Reload to get updated approval status and OTP
    } catch (err: any) {
      alert("Failed to approve dispatch: " + (err.body?.message || err.message));
    } finally {
      setApproving(false);
    }
  };

  if (loading) return <div className="p-6 text-center animate-pulse text-indigo-500">Loading Broadway Data...</div>;

  return (
    <div className="p-6 rounded-2xl border shadow bg-indigo-50 dark:bg-gray-900 dark:border-indigo-900/30 transition-colors">
      <div className="flex items-center gap-2 mb-4">
        <h2 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">
          Broadway Section
        </h2>
        <span className="px-2 py-0.5 bg-indigo-200 text-indigo-800 text-xs font-bold rounded uppercase">Retail</span>
      </div>

      {/* --- UPLOAD SECTION (If no file exists) --- */}
      {!fileData && (
        <div className="border-2 border-dashed border-indigo-200 rounded-xl p-8 text-center bg-white dark:bg-gray-800">
          <label className="cursor-pointer">
            <span className="text-sm text-gray-600 dark:text-gray-400 block mb-2 font-medium">
              Upload Broadway PO (Excel or PDF) to start extraction
            </span>
            <input
              type="file"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
              id="broadway-upload"
            />
            <div className="inline-block px-6 py-2 bg-indigo-600 text-white rounded-lg shadow hover:bg-indigo-700 transition-all">
              {uploading ? "Processing & Extracting..." : "Choose File"}
            </div>
          </label>
        </div>
      )}

      {/* --- DATA VIEW (If file exists) --- */}
      {fileData && (
        <div className="mt-4 space-y-4">
          {/* File Info Header */}
          <div className="flex justify-between items-center p-4 rounded-lg bg-white dark:bg-gray-800 border border-indigo-100">
            <div>
              <p className="font-bold text-gray-900 dark:text-gray-100">{fileData.original_filename}</p>
              <p className="text-xs text-gray-500">Uploaded on {new Date(fileData.uploaded_at).toLocaleDateString()}</p>
            </div>
            <a
              href={fileData.uploaded_po_url}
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
              <button
                onClick={() => handleDownloadExcel(fileData.file_id)}
                disabled={downloadingExcel}
                className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg shadow hover:bg-green-700 font-bold disabled:opacity-50 transition-all"
              >
                {downloadingExcel ? "Downloading..." : "Download Final Dispatch Excel"}
              </button>
            ) : (
              <button
                onClick={handleGenerateExcel}
                disabled={generatingExcel}
                className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg shadow hover:bg-indigo-700 font-bold disabled:opacity-50"
              >
                {generatingExcel ? "Generating Excel..." : "Generate Dispatch Excel"}
              </button>
            )}

            <button
              onClick={() => setShowPrintDialog(true)}
              className="px-4 py-2 border border-indigo-600 text-indigo-600 rounded-lg font-bold hover:bg-indigo-50"
            >
              Print Labels
            </button>
          </div>

          {/* Extracted Items Table */}
          <div className="overflow-auto rounded-lg border border-gray-200 max-h-80 bg-white">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 bg-indigo-100 text-gray-900">
                <tr>
                  <th className="px-3 py-2">EAN / Barcode</th>
                  <th className="px-3 py-2">Customer Code</th>
                  <th className="px-3 py-2 text-center">Qty</th>
                  <th className="px-3 py-2">Unit Rate</th>
                  <th className="px-3 py-2">Final Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {fileData.items?.map((item: any) => (
                  <tr key={item.id} className="hover:bg-indigo-50/50">
                    <td className="px-3 py-2 font-mono text-xs">{item.ean_code}</td>
                    <td className="px-3 py-2 font-semibold text-indigo-700">{item.customer_code || fileData.broadway_customer_code || "—"}</td>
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

          {/* ---- VINCULUM RECONCILIATION SECTION ---- */}
          <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50/40 dark:bg-gray-900/60 dark:border-rose-900/30 p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
                  <span className="text-rose-500">⊙</span> Reconciliation Workspace
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Verify Invoice and E-Way Bill details</p>
              </div>
              {fileData.uploaded_vinculum_url && (
                <a
                  href={fileData.uploaded_vinculum_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs px-3 py-1 rounded-full bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 font-medium shadow-sm"
                >
                  View Invoice
                </a>
              )}
            </div>

            {/* Upload / Replace card */}
            {!fileData.uploaded_vinculum_url ? (
              <div className="border-2 border-dashed border-rose-200 rounded-xl bg-white dark:bg-gray-800 p-8 flex flex-col items-center gap-3 text-center">
                <div className="w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center text-rose-400 text-2xl">↑</div>
                <p className="font-semibold text-gray-700 dark:text-gray-200">Ready for Verification</p>
                <p className="text-xs text-gray-400">Upload the Vinculum generated PDF to cross-check RO, GST, and Totals.</p>
                <input ref={vinculumInputRef} type="file" accept=".pdf" className="hidden" id="vinculum-upload" onChange={handleVinculumUpload} />
                <label
                  htmlFor="vinculum-upload"
                  className={`px-5 py-2 rounded-full bg-gray-900 text-white text-sm font-semibold cursor-pointer hover:bg-gray-700 transition-all ${uploadingVinculum ? "opacity-50 pointer-events-none" : ""}`}
                >
                  {uploadingVinculum ? "Processing..." : "Select Vinculum PDF"}
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Uploaded status + replace */}
                <div className="flex items-center justify-between bg-white dark:bg-gray-800 rounded-lg px-4 py-2 border border-gray-100 shadow-sm">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-green-500 font-bold">✓</span>
                    <span className="text-gray-700 dark:text-gray-300 font-medium truncate max-w-xs">{fileData.uploaded_vinculum_filename}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input ref={vinculumInputRef} type="file" accept=".pdf" className="hidden" id="vinculum-replace" onChange={handleVinculumUpload} />
                    <label
                      htmlFor="vinculum-replace"
                      className={`text-xs px-3 py-1 rounded-full border border-gray-300 text-gray-600 cursor-pointer hover:bg-gray-50 font-medium ${uploadingVinculum ? "opacity-50 pointer-events-none" : ""}`}
                    >
                      {uploadingVinculum ? "Replacing..." : "Replace"}
                    </label>
                  </div>
                </div>

                {/* Comparison Grid */}
                {(vinculumComparison || fileData.vinculum_order_no) && (() => {
                  const comp = vinculumComparison || {
                    gst_no: { po: fileData.gst_no, vinculum: fileData.vinculum_gst_no, match: fileData.gst_no === fileData.vinculum_gst_no },
                    order_number: { po: fileData.order_number, vinculum: fileData.vinculum_order_no, match: fileData.order_number === fileData.vinculum_order_no },
                    net_amount: { po: fileData.net_amount, vinculum: fileData.vinculum_net_amount, match: Math.abs((fileData.net_amount || 0) - (fileData.vinculum_net_amount || 0)) < 1 },
                    ship_address: { po: fileData.ship_address, vinculum: fileData.vinculum_ship_address, match: false },
                  };

                  const MatchBadge = ({ match }: { match: boolean }) => (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${match ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {match ? 'MATCH' : 'MISMATCH'}
                    </span>
                  );

                  return (
                    <div className="space-y-4">
                      {/* Top Row: GST, NET AMOUNT, RO NUMBER */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {/* GST NO */}
                        <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex justify-between items-center mb-4">
                            <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">GST NO</h4>
                            <MatchBadge match={comp.gst_no?.match} />
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Broadway:</span>
                              <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{comp.gst_no?.po || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Vinculum:</span>
                              <span className="font-mono font-bold text-gray-900 dark:text-gray-100">{comp.gst_no?.vinculum || '—'}</span>
                            </div>
                          </div>
                        </div>

                        {/* NET AMOUNT */}
                        <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex justify-between items-center mb-4">
                            <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">NET AMOUNT</h4>
                            <MatchBadge match={comp.net_amount?.match} />
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Broadway:</span>
                              <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{comp.net_amount?.po || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Vinculum:</span>
                              <span className="font-mono font-bold text-gray-900 dark:text-gray-100">{comp.net_amount?.vinculum || '—'}</span>
                            </div>
                          </div>
                        </div>

                        {/* RO NUMBER */}
                        <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex justify-between items-center mb-4">
                            <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">RO NUMBER</h4>
                            <MatchBadge match={comp.order_number?.match} />
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Broadway:</span>
                              <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{comp.order_number?.po || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Vinculum:</span>
                              <span className="font-mono font-bold text-gray-900 dark:text-gray-100">{comp.order_number?.vinculum || '—'}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Row: SHIP ADDRESS */}
                      <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex justify-between items-center mb-4">
                          <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">SHIP ADDRESS</h4>
                          <MatchBadge match={comp.ship_address?.match} />
                        </div>
                        <div className="space-y-4 text-sm">
                          <div>
                            <span className="text-gray-500 dark:text-gray-400">Broadway: </span>
                            <span className="font-mono text-gray-800 dark:text-gray-200 break-words">{comp.ship_address?.po || '—'}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 dark:text-gray-400">Vinculum: </span>
                            <span className="font-mono font-bold text-gray-900 dark:text-gray-100 break-words">{comp.ship_address?.vinculum || '—'}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* ---- E-WAY BILL SECTION (Only if net_amount > 49999) ---- */}
          {(fileData.net_amount || 0) > 49999 && (
            <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/40 dark:bg-gray-900/60 dark:border-blue-900/30 p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
                    <span className="text-blue-500">⊙</span> E-Way Bill Verification
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">Upload generated E-Way Bill for compliance</p>
                </div>
                {fileData.uploaded_eway_url && (
                  <a
                    href={fileData.uploaded_eway_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs px-3 py-1 rounded-full bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 font-medium shadow-sm"
                  >
                    View E-Way Bill
                  </a>
                )}
              </div>

              {/* Upload / Replace card */}
              {!fileData.uploaded_eway_url ? (
                <div className="border-2 border-dashed border-blue-200 rounded-xl bg-white dark:bg-gray-800 p-8 flex flex-col items-center gap-3 text-center">
                  <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-400 text-2xl">↑</div>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">E-Way Bill Required</p>
                  <p className="text-xs text-gray-400">Upload the E-Way bill PDF to verify GSTIN, Value and Pincode.</p>
                  <input ref={ewayInputRef} type="file" accept=".pdf" className="hidden" id="eway-upload" onChange={handleEwayUpload} />
                  <label
                    htmlFor="eway-upload"
                    className={`px-5 py-2 rounded-full bg-gray-900 text-white text-sm font-semibold cursor-pointer hover:bg-gray-700 transition-all ${uploadingEwayBill ? "opacity-50 pointer-events-none" : ""}`}
                  >
                    {uploadingEwayBill ? "Processing..." : "Select E-Way Bill PDF"}
                  </label>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Uploaded status + replace */}
                  <div className="flex items-center justify-between bg-white dark:bg-gray-800 rounded-lg px-4 py-2 border border-gray-100 shadow-sm">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-green-500 font-bold">✓</span>
                      <span className="text-gray-700 dark:text-gray-300 font-medium truncate max-w-xs">{fileData.uploaded_eway_filename}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input ref={ewayInputRef} type="file" accept=".pdf" className="hidden" id="eway-replace" onChange={handleEwayUpload} />
                      <label
                        htmlFor="eway-replace"
                        className={`text-xs px-3 py-1 rounded-full border border-gray-300 text-gray-600 cursor-pointer hover:bg-gray-50 font-medium ${uploadingEwayBill ? "opacity-50 pointer-events-none" : ""}`}
                      >
                        {uploadingEwayBill ? "Replacing..." : "Replace"}
                      </label>
                    </div>
                  </div>

                  {/* Comparison Grid */}
                  {(ewayComparison || fileData.eway_gst_no) && (() => {
                    const comp = ewayComparison || {
                      gst_no: { po: fileData.gst_no, eway: fileData.eway_gst_no, match: fileData.gst_no === fileData.eway_gst_no },
                      net_amount: { po: fileData.net_amount, eway: fileData.eway_net_amount, match: Math.abs((fileData.net_amount || 0) - (fileData.eway_net_amount || 0)) < 1 },
                      ship_pincode: { po: fileData.ship_pincode, eway: fileData.eway_pincode, match: false },
                    };

                    const MatchBadge = ({ match }: { match: boolean }) => (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${match ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {match ? 'MATCH' : 'MISMATCH'}
                      </span>
                    );

                    return (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {/* GST NO */}
                          <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex justify-between items-center mb-4">
                              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">RECIPIENT GSTIN</h4>
                              <MatchBadge match={comp.gst_no?.match} />
                            </div>
                            <div className="space-y-2 text-sm">
                              <div className="flex justify-between">
                                <span className="text-gray-500 dark:text-gray-400">Broadway:</span>
                                <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{comp.gst_no?.po || '—'}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-500 dark:text-gray-400">E-Way Bill:</span>
                                <span className="font-mono font-bold text-gray-900 dark:text-gray-100">{comp.gst_no?.eway || '—'}</span>
                              </div>
                            </div>
                          </div>

                          {/* NET AMOUNT */}
                          <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex justify-between items-center mb-4">
                              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">VALUE OF GOODS</h4>
                              <MatchBadge match={comp.net_amount?.match} />
                            </div>
                            <div className="space-y-2 text-sm">
                              <div className="flex justify-between">
                                <span className="text-gray-500 dark:text-gray-400">Broadway:</span>
                                <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{comp.net_amount?.po || '—'}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-500 dark:text-gray-400">E-Way Bill:</span>
                                <span className="font-mono font-bold text-gray-900 dark:text-gray-100">{comp.net_amount?.eway || '—'}</span>
                              </div>
                            </div>
                          </div>

                          {/* PINCODE */}
                          <div className="border border-green-50 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex justify-between items-center mb-4">
                              <h4 className="text-xs font-bold text-gray-500 dark:text-gray-400">SHIP PINCODE</h4>
                              <MatchBadge match={comp.ship_pincode?.match} />
                            </div>
                            <div className="space-y-2 text-sm">
                              <div className="flex justify-between">
                                <span className="text-gray-500 dark:text-gray-400">Broadway:</span>
                                <span className="font-mono font-medium text-gray-900 dark:text-gray-100">{comp.ship_pincode?.po || '—'}</span>
                              </div>
                              <div className="flex justify-between">
                                <span className="text-gray-500 dark:text-gray-400">E-Way Bill:</span>
                                <span className="font-mono font-bold text-gray-900 dark:text-gray-100">{comp.ship_pincode?.eway || '—'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ---- FINAL DISPATCH AUTHORIZATION ---- */}
          {(fileData.generated_excel_url && fileData.uploaded_vinculum_url) && (
            <div className="mt-6">
              <section className="bg-gray-50 dark:bg-gray-800/50 border border-dashed rounded-2xl p-6 space-y-6">
                <div className="flex items-center gap-2 mb-2">
                  <ShieldCheck className="text-emerald-600" />
                  <h3 className="font-bold text-lg">Final Dispatch Authorization</h3>
                </div>

                {!fileData.is_dispatched_approved ? (
                  <>
                    <div className="grid gap-4 md:grid-cols-2 items-end">
                      {ticketDeadline && (
                        <div className={`p-3 rounded-xl border flex justify-between items-center ${isPastDeadline ? 'bg-red-50 border-red-100' : 'bg-emerald-50 border-emerald-100'}`}>
                          <div>
                            <p className="text-[10px] uppercase font-black opacity-50">Ticket Deadline</p>
                            <p className="text-sm font-bold">{new Date(ticketDeadline).toLocaleString()}</p>
                          </div>
                          {isPastDeadline && <span className="bg-red-600 text-white text-[10px] px-2 py-1 rounded-md font-bold">DELAYED</span>}
                        </div>
                      )}

                      {isPastDeadline && (
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase text-gray-500">Reason for Delay</label>
                          <select
                            value={delayRemark} onChange={(e) => setDelayRemark(e.target.value)}
                            className="w-full p-2 text-sm border rounded-lg bg-white outline-none ring-indigo-500 focus:ring-2"
                          >
                            <option value="">-- Choose Reason --</option>
                            {TICKET_REMARKS.map(r => <option key={r} value={r}>{r}</option>)}
                          </select>
                        </div>
                      )}
                    </div>

                    <button
                      onClick={handleApproveDispatch}
                      disabled={approving || (isPastDeadline && !delayRemark)}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed py-3 rounded-xl font-bold transition-all"
                    >
                      {approving ? <Loader2 size={18} className="animate-spin mx-auto" /> : "Finalize Dispatch Approval"}
                    </button>
                  </>
                ) : (
                  <div className="bg-emerald-600 text-white p-6 rounded-2xl text-center space-y-2 animate-in zoom-in">
                    <CheckCircle className="mx-auto" size={40} />
                    <h4 className="font-bold text-xl">Dispatch Approved</h4>
                    <p className="text-xs opacity-80 font-mono">
                      {fileData.dispatched_approved_at ? `Timestamp: ${new Date(fileData.dispatched_approved_at).toLocaleString()}` : ""}
                    </p>
                    {fileData.approval_remarks && <p className="mt-2 text-sm italic bg-black/10 p-2 rounded">"{fileData.approval_remarks}"</p>}

                    {fileData.security_otp && (
                      <div className="mt-6 pt-4 border-t border-emerald-500/50">
                        <div className="bg-white text-emerald-900 p-4 rounded-xl shadow-inner text-left">
                          <div className="flex flex-col items-center mt-4 bg-emerald-50 p-3 rounded-lg border border-emerald-100">
                            <span className="text-xs font-bold uppercase text-emerald-600 mb-1">Security Gate OTP</span>
                            <span className="text-3xl font-black tracking-widest text-emerald-800">{fileData.security_otp}</span>
                            <p className="text-[10px] text-emerald-600 mt-2 font-medium">Share this OTP with the security guard</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {fileData && (
        <BroadwayPrintLabelDialog
          open={showPrintDialog}
          onClose={setShowPrintDialog}
          items={fileData.items || []}
          allSkus={allSkus}
        />
      )}
    </div>
  );
}
