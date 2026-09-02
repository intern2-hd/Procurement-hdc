"use client";

import { useEffect, useState } from "react";
import { AmazonFbaServices } from "@/middleware/services/project-house/AmazonServices";
import { Button } from "@/components/ui/button";
import AmazonPrintLabelDialog from "@/components/ui/amazonPrintLabel";
import { toast } from "sonner";
import { CheckCircle, Loader2, ExternalLink, Lock, ArrowRight, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import AmazonFbaCheckList from "./AmazonFbaCheckList";

export default function AmazonFBASection({
  ticketId,
  allSkus,
}: {
  ticketId: number;
  allSkus: any[];
}) {
  const [fileData, setFileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [uploadingChallan, setUploadingChallan] = useState(false);
  const [uploadingBoxPdf, setUploadingBoxPdf] = useState(false);
  const [uploadingLabelPdf, setUploadingLabelPdf] = useState(false);
  const [generatingExcel, setGeneratingExcel] = useState(false);
  const [isClosing, setIsClosing] = useState(false);


  const router = useRouter();

  // -------------------------------------------------------------
  // Load Amazon FBA file
  // -------------------------------------------------------------
  const loadAmazonFile = async () => {
    try {
      setLoading(true);
      const res = await AmazonFbaServices.getAmazonFile(ticketId);
      setFileData(res);
    } catch {
      setFileData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAmazonFile();
  }, [ticketId]);

  // -------------------------------------------------------------
  // Upload Amazon Excel
  // -------------------------------------------------------------
  const handleExcelUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingExcel(true);
    try {
      await AmazonFbaServices.uploadAmazonFile(ticketId, file);
      toast.success("Excel uploaded successfully");
      await loadAmazonFile();
    } catch (error) {
      toast.error("Upload failed");
    } finally {
      setUploadingExcel(false);
    }
  };

  // -------------------------------------------------------------
  // Upload Delivery Challan PDF
  // -------------------------------------------------------------
  const handleChallanUpload = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingChallan(true);
    try {
      await AmazonFbaServices.uploadDeliveryChallan(
        fileData.file_id,
        file
      );
      toast.success("Challan uploaded");
      await loadAmazonFile();
    } finally {
      setUploadingChallan(false);
    }
  };

  // -------------------------------------------------------------
  // Upload FBA Box PDF
  // -------------------------------------------------------------
  const handleUploadBoxPdf = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingBoxPdf(true);
    try {
      await AmazonFbaServices.uploadFbaBoxPdf(
        fileData.file_id,
        file
      );
      toast.success("Box PDF uploaded");
      await loadAmazonFile();
    } finally {
      setUploadingBoxPdf(false);
    }
  };

  // -------------------------------------------------------------
  // Upload FBA Label PDF
  // -------------------------------------------------------------
  const handleUploadLabelPdf = async (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingLabelPdf(true);
    try {
      await AmazonFbaServices.uploadAmazonFbaLabelPdf(
        fileData.file_id,
        file
      );
      toast.success("Label PDF uploaded");
      await loadAmazonFile();
    } finally {
      setUploadingLabelPdf(false);
    }
  };

  // -------------------------------------------------------------
  // Generate Amazon Excel
  // -------------------------------------------------------------
  const handleGenerateAmazonExcel = async () => {
    if (!fileData?.file_id) return;

    setGeneratingExcel(true);
    try {
      await AmazonFbaServices.generateAmazonExcel(fileData.file_id);
      toast.success("Amazon Excel Generated");
      await loadAmazonFile();
    } catch (error) {
      toast.error("Generation failed");
    } finally {
      setGeneratingExcel(false);
    }
  };

  // -------------------------------------------------------------
  // Approve and Close Ticket
  // -------------------------------------------------------------
  const handleApprovalAndClose = async () => {
  if (!window.confirm("Are you sure you want to approve this shipment and close the ticket?")) return;
  
  setIsClosing(true);
  try {
    await AmazonFbaServices.closeTicket(ticketId);
    
    // 1. Show success message
    toast.success("Shipment Approved and Ticket Closed");
    
    // 2. Redirect after a short delay so they can read the toast
    setTimeout(() => {
      router.push("/project-house/Tickets");
    }, 1200); 

  } catch (error) {
    console.error("Closure Error:", error);
    toast.error("Failed to close ticket. Please try again.");
  } finally {
    setIsClosing(false);
  }
};

  // -------------------------------------------------------------
  // UI
  // -------------------------------------------------------------
  return (
    <div className="p-6 rounded-2xl border shadow bg-gray-50 dark:bg-gray-900">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-2xl font-semibold">Amazon FBA Section</h2>
        {fileData?.ticket_status === "Closed" && (
          <span className="flex items-center gap-1 text-xs font-bold text-green-600 bg-green-100 px-2 py-1 rounded">
            <Lock className="w-3 h-3" /> CLOSED
          </span>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading Amazon FBA data...
        </div>
      )}

      {!loading && !fileData && (
        <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed rounded-xl">
           <label className="flex flex-col items-center space-y-4 cursor-pointer">
            <span className="text-sm font-medium text-gray-600">Upload Amazon FBA Excel to start</span>
            <div className="bg-orange-600 text-white px-4 py-2 rounded-lg hover:bg-orange-700 transition-colors">
              {uploadingExcel ? "Uploading..." : "Select File"}
            </div>
            <input type="file" className="hidden" onChange={handleExcelUpload} disabled={uploadingExcel} />
          </label>
        </div>
      )}

      {!loading && fileData && (
        <div className="space-y-6">

          {/* FILE INFO */}
          <div className="flex justify-between items-center p-3 bg-gray-200 dark:bg-gray-800 rounded-lg">
            <p className="font-medium text-sm truncate max-w-[200px]">{fileData.original_filename}</p>
            <Button asChild variant="outline" size="sm">
              <a href={fileData.file_url} target="_blank" rel="noreferrer">
                <ExternalLink className="w-4 h-4 mr-1" /> View Excel
              </a>
            </Button>
          </div>

          {/* DELIVERY CHALLAN */}
          {fileData.fba_shipment_id && (
            <UploadSection
              title={`Delivery Challan (Shipment ID: ${fileData.fba_shipment_id})`}
              fileUrl={fileData.uploaded_pdf_url}
              uploading={uploadingChallan}
              onUpload={handleChallanUpload}
              isClosed={fileData.ticket_status === "Closed"}
            />
          )}

          {/* FBA BOX PDF */}
          <UploadSection
            title="FBA Box / Delivery Box PDF"
            fileUrl={fileData.fba_box_pdf_url}
            uploading={uploadingBoxPdf}
            onUpload={handleUploadBoxPdf}
            isClosed={fileData.ticket_status === "Closed"}
          />

          {/* FBA LABEL PDF */}
          <UploadSection
            title="FBA Label PDF"
            fileUrl={fileData.fba_label_pdf_url}
            uploading={uploadingLabelPdf}
            onUpload={handleUploadLabelPdf}
            isClosed={fileData.ticket_status === "Closed"}
          />

          {/* AMAZON EXCEL & APPROVAL ACTION */}
          {fileData.uploaded_pdf_url && (
            <div className="p-4 border bg-white dark:bg-gray-800 rounded-lg space-y-4">
               <div className="flex flex-wrap items-center justify-between gap-4">
                {!fileData.generated_excel_url ? (
                  <Button
                    onClick={handleGenerateAmazonExcel}
                    disabled={generatingExcel || fileData.ticket_status === "Closed"}
                  >
                    {generatingExcel ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Generate Amazon Excel
                  </Button>
                ) : (
                  <Button asChild variant="outline" className="border-orange-500 text-orange-600">
                    <a href={fileData.generated_excel_url} target="_blank" rel="noreferrer">
                      Download Amazon Excel
                    </a>
                  </Button>
                )}

                {/* APPROVAL ACTION IS NOW HANDLED BY AMAZONFBACHECKLIST BELOW */}
              </div>
            </div>
          )}

          {/* AMAZON FBA CHECKLIST (Final Approval & OTP) */}
          {fileData.generated_excel_url && fileData.ticket_status !== "Closed" && (
            <AmazonFbaCheckList
              fileId={fileData.file_id}
              initialApproved={fileData.is_dispatch_approved}
              approvalRemarks={fileData.approval_remarks}
              approvedAt={fileData.approved_at}
              ticketDeadline={fileData.ticket_deadline}
              courierCharges={fileData.courier_charges}
              isCourierChargeAvailable={fileData.is_courier_charge_available}
              securityOtp={fileData.security_otp}
              remainingQtyRemark={fileData.remaining_qty_remark}
              ticketId={ticketId}
            />
          )}

          {/* PRINT LABEL ACTION */}
          {fileData.items?.length > 0 && (
            <div className="flex justify-end">
              <Button onClick={() => setShowPrintDialog(true)} variant="secondary">
                Print Labels
              </Button>
            </div>
          )}

          {/* ITEMS TABLE */}
          <div className="overflow-auto border rounded-lg max-h-96 bg-white dark:bg-gray-800">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 dark:bg-gray-700 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">SKU</th>
                  <th className="px-3 py-2 text-left">FNSKU</th>
                  <th className="px-3 py-2 text-left">ASIN</th>
                  <th className="px-3 py-2 text-center">Shipped</th>
                  <th className="px-3 py-2 text-right">COGS</th>
                </tr>
              </thead>
              <tbody>
                {fileData.items.map((item: any) => (
                  <tr key={item.id} className="border-t dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <td className="px-3 py-2 font-mono text-xs">{item.sku}</td>
                    <td className="px-3 py-2 text-xs">{item.fnsku}</td>
                    <td className="px-3 py-2 text-xs">{item.asin}</td>
                    <td className="px-3 py-2 text-center font-semibold">{item.shipped_qty}</td>
                    <td className="px-3 py-2 text-right">₹{item.cogs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PRINT LABEL DIALOG */}
      <AmazonPrintLabelDialog
        open={showPrintDialog}
        onClose={() => setShowPrintDialog(false)}
        items={fileData?.items || []}
        ticketId={ticketId}
        allSkus={allSkus}
      />
    </div>
  );
}

/* ---------------- UPLOAD SECTION COMPONENT ---------------- */
function UploadSection({
  title,
  fileUrl,
  uploading,
  onUpload,
  isClosed
}: any) {
  return (
    <div className="p-4 rounded-lg border bg-white dark:bg-gray-800 space-y-3">
      <h4 className="font-semibold text-sm">{title}</h4>

      {!fileUrl ? (
        <input 
          type="file" 
          accept="application/pdf" 
          onChange={onUpload} 
          disabled={isClosed}
          className="text-xs file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 disabled:opacity-50"
        />
      ) : (
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <a href={fileUrl} target="_blank" rel="noreferrer">
              View PDF
            </a>
          </Button>
          {!isClosed && (
            <label className="cursor-pointer text-xs text-blue-500 hover:underline">
              Replace
              <input type="file" hidden onChange={onUpload} accept="application/pdf" />
            </label>
          )}
        </div>
      )}

      {uploading && (
        <div className="flex items-center gap-2 text-xs text-orange-500 animate-pulse">
          <Loader2 className="w-3 h-3 animate-spin" /> Uploading…
        </div>
      )}
    </div>
  );
}