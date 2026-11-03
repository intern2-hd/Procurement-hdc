import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "./ui/input";
import { 
  Loader2, CheckCircle, Search, ReceiptText, 
  ExternalLink, Hash, AlertTriangle, XCircle, X 
} from "lucide-react";
import { toast } from "sonner";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";

interface PurchaseBookingComponentProps {
  invoiceData: any;
  onPBSubmitSuccess: (pbNumber: string) => void;
  onClose?: () => void;
}

export default function PurchaseBookingComponent({ 
  invoiceData, 
  onPBSubmitSuccess,
  onClose
}: PurchaseBookingComponentProps) {
  const [pbNumber, setPbNumber] = useState("");
  const [debitNoteNumber, setDebitNoteNumber] = useState("");
  const [isDebitNoteRequired, setIsDebitNoteRequired] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!invoiceData) {
    return (
      <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-600 dark:bg-red-950/20">
        Invoice data not available for Purchase Booking.
      </div>
    );
  }

  const { invoice_id, file_name, created_at, file_url, grn_number } = invoiceData;

  useEffect(() => {
    if (invoiceData?.purchase_booking_number) {
      setSubmitted(true);
      setPbNumber(invoiceData.purchase_booking_number);
      setDebitNoteNumber(invoiceData.debit_note_number || "");
      setIsDebitNoteRequired(!!invoiceData.debit_note_number);
    } else {
      setPbNumber("");
      setDebitNoteNumber("");
      setIsDebitNoteRequired(null);
      setSubmitted(false);
    }
  }, [invoice_id, invoiceData]);

  const handleSubmit = async () => {
    if (!pbNumber) {
      toast.error("Please enter Purchase Booking Number");
      return;
    }
    
    if (isDebitNoteRequired === true && !debitNoteNumber) {
      toast.error("Please enter Debit Note Number for the rejection");
      return;
    }

    try {
      setIsLoading(true);
      const payload = { 
        purchase_booking_number: pbNumber,
        debit_note_number: isDebitNoteRequired ? debitNoteNumber : null 
      };

      await ProcurementPoProcessingInvoiceService.updatePoInvoice(invoice_id, payload);

      toast.success("Purchase Booking & Debit Note updated!");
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
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
              <ReceiptText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-none">Purchase Booking</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Final accounting step for this invoice</p>
            </div>
          </div>
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full"
              onClick={onClose}
              title="Close section"
            >
              <X className="w-4 h-4" />
            </Button>
          )}
        </div>
        
        <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-2 flex items-center justify-between gap-3 group">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="text-sm font-medium text-zinc-600 dark:text-zinc-300 truncate">
              {file_name}
            </span>
          </div>
          <Button
            variant="ghost" size="sm"
            className="h-8 px-2 text-indigo-600"
            onClick={() => window.open(file_url, "_blank")}
          >
            <ExternalLink className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="p-5 space-y-6">
        {!submitted ? (
          <div className="space-y-6">
            {/* PB NUMBER INPUT */}
            <div className="space-y-2">
              <Label className="text-xs font-black uppercase text-zinc-500 flex items-center gap-1">
                <Hash className="w-3 h-3" /> PB Number <span className="text-red-500">*</span>
              </Label>
              <Input
                placeholder="Ex: PB/2026/0045"
                value={pbNumber}
                onChange={(e) => setPbNumber(e.target.value)}
                disabled={isLoading}
                className="h-11 bg-zinc-50 dark:bg-zinc-900 border-zinc-200 font-mono"
              />
            </div>

            {/* DEBIT NOTE TOGGLE */}
            <div className="space-y-3">
              <Label className="text-xs font-black uppercase text-zinc-500">Is a Debit Note Required?</Label>
              <div className="grid grid-cols-2 gap-3">
                <Button
                  type="button"
                  variant={isDebitNoteRequired === true ? "default" : "outline"}
                  onClick={() => setIsDebitNoteRequired(true)}
                  className={`h-12 rounded-xl border-2 transition-all ${isDebitNoteRequired === true ? 'bg-red-600 border-red-600 text-white' : ''}`}
                >
                  <AlertTriangle className="mr-2 w-4 h-4" /> Yes
                </Button>
                <Button
                  type="button"
                  variant={isDebitNoteRequired === false ? "default" : "outline"}
                  onClick={() => { setIsDebitNoteRequired(false); setDebitNoteNumber(""); }}
                  className={`h-12 rounded-xl border-2 transition-all ${isDebitNoteRequired === false ? 'bg-zinc-900 border-zinc-900 text-white' : ''}`}
                >
                  <XCircle className="mr-2 w-4 h-4" /> No
                </Button>
              </div>
            </div>

            {/* CONDITIONAL DEBIT NOTE INPUT */}
            {isDebitNoteRequired && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                <Label className="text-xs font-black uppercase text-red-500">Debit Note Number *</Label>
                <Input
                  value={debitNoteNumber}
                  onChange={(e) => setDebitNoteNumber(e.target.value)}
                  placeholder="Enter DN ID..."
                  className="h-11 border-red-200 bg-red-50/30 focus:ring-red-500"
                />
              </div>
            )}

            <Button
              onClick={handleSubmit}
              disabled={isLoading || !pbNumber || isDebitNoteRequired === null}
              className="w-full h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-lg active:scale-95"
            >
              {isLoading ? <Loader2 className="animate-spin mr-2" /> : "Verify & Complete Booking"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 bg-green-50/50 text-green-700 p-5 rounded-2xl border-2 border-dashed border-green-200">
            <CheckCircle className="w-6 h-6" />
            <div className="text-center">
              <p className="text-sm font-bold">Booking Complete</p>
              <p className="text-xs font-mono opacity-80">PB: {pbNumber}</p>
              {debitNoteNumber && <p className="text-xs font-mono text-red-600 mt-1">DN: {debitNoteNumber}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}