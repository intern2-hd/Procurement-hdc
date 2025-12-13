import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "./ui/input";
import { Loader2, CheckCircle, Search } from "lucide-react";
import { toast } from "sonner";
// Assuming the service is the same for updating the invoice record
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice"; 

export default function PurchaseBookingComponent({ invoiceData, onPBSubmitSuccess }) {
  
  if (!invoiceData) {
    return (
      <div className="p-4 rounded-lg border border-red-300 bg-red-50 text-red-600">
        Invoice data not available for Purchase Booking upload.
      </div>
    );
  }

  // Destructure relevant data from the invoice (it must have the GRN number here)
  const { invoice_id, file_name, created_at, file_url, grn_number } = invoiceData;

  const [pbNumber, setPbNumber] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // ✅ RESET STATE WHEN INVOICE CHANGES
  useEffect(() => {
    // Also check if PB number already exists in the initial data
    if (invoiceData?.purchase_booking_number) {
        setSubmitted(true);
        setPbNumber(invoiceData.purchase_booking_number);
    } else {
        setPbNumber("");
        setSubmitted(false);
    }
  }, [invoice_id, invoiceData?.purchase_booking_number]);

  const handleSubmit = async () => {
    if (!pbNumber) {
      toast.error("Please enter Purchase Booking Number");
      return;
    }

    try {
      setIsLoading(true);

      // The payload structure is similar to GRN, targeting the same API endpoint
      const payload = {
        // We only send the PB number here, but since the API is 'updatePoInvoice',
        // it expects the invoice ID and the field to update.
        // We ensure we don't accidentally overwrite the GRN number.
        purchase_booking_number: pbNumber,
      };

      // Use the same service method: updatePoInvoice(invoiceId, payload)
      await ProcurementPoProcessingInvoiceService.updatePoInvoice(invoice_id, payload);

      toast.success("Purchase Booking submitted successfully!");
      setSubmitted(true);
      // Call the success callback to trigger a refresh of the invoice list in the parent component
      onPBSubmitSuccess(pbNumber);

    } catch (error) {
      toast.error("Failed to submit Purchase Booking");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-white border rounded-xl p-6 shadow-md space-y-4 max-w-xl">

      {/* HEADER */}
      <div className="border-b pb-3">
        <h3 className="text-xl font-semibold text-gray-800">Purchase Booking Upload</h3>
        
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
      <div className="grid grid-cols-3 gap-4 text-sm bg-gray-50 p-3 rounded-lg">
        <div>
          <span className="text-gray-500">Invoice ID</span>
          <p className="font-semibold">{invoice_id}</p>
        </div>
        <div>
          <span className="text-gray-500">GRN Number</span>
          <p className="font-semibold text-green-600">{grn_number}</p>
        </div>
        <div>
          <span className="text-gray-500">Invoice Date</span>
          <p className="font-semibold">{created_at || "N/A"}</p>
        </div>
      </div>

      {/* FORM / SUCCESS MESSAGE */}
      {!submitted ? (
        <div className="space-y-4">

          <div>
            <Label className="text-sm font-medium">Purchase Booking Number *</Label>
            <Input
              placeholder="Enter Purchase Booking Number"
              value={pbNumber}
              onChange={(e) => setPbNumber(e.target.value)}
              disabled={isLoading}
              className="mt-1"
            />
          </div>

          <Button
            onClick={handleSubmit}
            disabled={isLoading || !pbNumber}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {isLoading ? (
              <>
                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                Submitting...
              </>
            ) : (
              "Submit Purchase Booking"
            )}
          </Button>

        </div>
      ) : (
        <div className="flex items-center gap-2 bg-green-50 text-green-700 p-3 rounded-lg">
          <CheckCircle size={20} />
          Purchase Booking **{pbNumber}** recorded successfully.
        </div>
      )}
    </div>
  );
}