import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "./ui/input";
import { Loader2, CheckCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";

export default function GrnUploadComponent({ gateEntryData, invoiceData, onGrnSubmitSuccess }) {

  if (!invoiceData) {
    return (
      <div className="p-4 rounded-lg border border-red-300 bg-red-50 text-red-600">
        Invoice data not available for GRN upload.
      </div>
    );
  }

  const { invoice_id, file_name, created_at, file_url,} = invoiceData;
  const gateEntryId = gateEntryData?.id;

  const [grnNumber, setGrnNumber] = useState("");
  
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // ✅ RESET STATE WHEN INVOICE CHANGES
  useEffect(() => {
    setGrnNumber("");
    
    setSubmitted(false);
  }, [invoice_id]);

  const handleSubmit = async () => {
    if (!grnNumber) {
      toast.error("Please enter GRN Number");
      return;
    }

    try {
      setIsLoading(true);

      const payload = {
        gate_entry_id: gateEntryId,
        invoice_id: invoice_id,
        grn_number: grnNumber,
        
      };

      await ProcurementPoProcessingInvoiceService.updatePoInvoice(invoice_id, payload);

      toast.success("GRN submitted successfully!");
      setSubmitted(true);
      onGrnSubmitSuccess(grnNumber);

    } catch (error) {
      toast.error("Failed to submit GRN");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-white border rounded-xl p-6 shadow-md space-y-4 max-w-xl">

      {/* HEADER */}
      <div className="border-b pb-3">
        <h3 className="text-xl font-semibold text-gray-800">GRN Upload</h3>
        
        <Button
              variant="link"
              className="p-0 text-left h-auto justify-start text-sm font-medium truncate w-full dark:text-gray-300"
              onClick={() => window.open(file_url, "_blank")}
            >
              <Search className="w-4 h-4 mr-1 text-blue-500 flex-shrink-0" />
              <span className="truncate">{file_name}</span>
              
            </Button>
      </div>

      {/* INFO BAR */}
      <div className="grid grid-cols-2 gap-4 text-sm bg-gray-50 p-3 rounded-lg">
        <div>
          <span className="text-gray-500">Invoice ID</span>
          <p className="font-semibold">{invoice_id}</p>
        </div>
        <div>
          <span className="text-gray-500">Invoice Date</span>
          <p className="font-semibold">{created_at || "N/A"}</p>
        </div>
      </div>

      {/* FORM */}
      {!submitted ? (
        <div className="space-y-4">

          <div>
            <Label className="text-sm font-medium">GRN Number *</Label>
            <Input
              placeholder="Enter GRN Number"
              value={grnNumber}
              onChange={(e) => setGrnNumber(e.target.value)}
              disabled={isLoading}
              className="mt-1"
            />
          </div>

          

          <Button
            onClick={handleSubmit}
            disabled={isLoading || !grnNumber}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isLoading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                Submitting...
              </>
            ) : (
              "Submit GRN"
            )}
          </Button>

        </div>
      ) : (
        <div className="flex items-center gap-2 bg-green-50 text-green-700 p-3 rounded-lg">
          <CheckCircle size={20} />
          GRN submitted successfully for this invoice.
        </div>
      )}
    </div>
  );
}
