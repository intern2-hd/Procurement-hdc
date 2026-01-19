import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "./ui/input";
import { Loader2, CheckCircle, Search, ReceiptText, ExternalLink, Hash } from "lucide-react";
import { toast } from "sonner";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";

export default function PurchaseBookingComponent({ invoiceData, onPBSubmitSuccess }) {
  if (!invoiceData) {
    return (
      <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-600 dark:bg-red-950/20 dark:border-red-900/50 dark:text-red-400">
        Invoice data not available for Purchase Booking.
      </div>
    );
  }

  const { invoice_id, file_name, created_at, file_url, grn_number } = invoiceData;

  const [pbNumber, setPbNumber] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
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
      const payload = { purchase_booking_number: pbNumber };

      await ProcurementPoProcessingInvoiceService.updatePoInvoice(invoice_id, payload);

      toast.success("Purchase Booking submitted successfully!");
      setSubmitted(true);
      onPBSubmitSuccess(pbNumber);
    } catch (error) {
      toast.error("Failed to submit Purchase Booking");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-lg mx-auto bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xl transition-all">
      
      {/* HEADER SECTION */}
      <div className="p-5 border-b border-zinc-100 dark:border-zinc-800 bg-indigo-50/30 dark:bg-indigo-950/20">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
            <ReceiptText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-none">Purchase Booking</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Final accounting step for this invoice</p>
          </div>
        </div>
        
        {/* FILE LINK CONTAINER */}
        <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-2 flex items-center justify-between gap-3 group">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="text-sm font-medium text-zinc-600 dark:text-zinc-300 truncate break-all">
              {file_name}
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-indigo-600 dark:text-indigo-400 shrink-0 hover:bg-indigo-50 dark:hover:bg-indigo-900/30"
            onClick={() => window.open(file_url, "_blank")}
          >
            <ExternalLink className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* DATA GRID */}
        <div className="grid grid-cols-3 gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-4">
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 dark:text-zinc-500">Invoice ID</span>
            <p className="text-xs font-mono font-bold text-zinc-800 dark:text-zinc-200">#{invoice_id}</p>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 dark:text-zinc-500">GRN Linked</span>
            <p className="text-xs font-bold text-green-600 dark:text-green-400 truncate">
                {grn_number || "Missing"}
            </p>
          </div>
          <div className="space-y-1 text-right">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 dark:text-zinc-500">Date</span>
            <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                {created_at ? new Date(created_at).toLocaleDateString() : "N/A"}
            </p>
          </div>
        </div>

        {/* INPUT SECTION */}
        {!submitted ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pb-input" className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide flex items-center gap-1">
                <Hash className="w-3 h-3" /> PB Number <span className="text-red-500">*</span>
              </Label>
              <Input
                id="pb-input"
                autoFocus
                placeholder="Ex: PB/2026/0045"
                value={pbNumber}
                onChange={(e) => setPbNumber(e.target.value)}
                disabled={isLoading}
                className="h-11 bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 focus:ring-2 focus:ring-indigo-500 dark:focus:ring-indigo-400 transition-all font-mono"
              />
            </div>

            <Button
              onClick={handleSubmit}
              disabled={isLoading || !pbNumber}
              className="w-full h-11 bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-500/10 active:scale-[0.98]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="animate-spin mr-2 h-5 w-5" />
                  Recording PB...
                </>
              ) : (
                "Complete Purchase Booking"
              )}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 bg-green-50/50 dark:bg-green-900/10 text-green-700 dark:text-green-400 p-5 rounded-2xl border-2 border-dashed border-green-200 dark:border-green-900/50">
            <div className="p-2 bg-green-100 dark:bg-green-900/40 rounded-full">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div className="text-center">
              <p className="text-sm font-bold">Booking Recorded</p>
              <p className="text-xs font-mono opacity-80 mt-1">ID: {pbNumber}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}