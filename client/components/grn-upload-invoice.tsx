import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "./ui/input";
import { Switch } from "@/components/ui/switch"; // Ensure this is imported or use a checkbox
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, CheckCircle, Search, FileText, ExternalLink, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { ProcurementPoProcessingInvoiceService } from "@/middleware/services/procurement/po_processing_invoice";

export default function GrnUploadComponent({ gateEntryData, invoiceData, onGrnSubmitSuccess }) {
  if (!invoiceData) {
    return (
      <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-600 dark:bg-red-950/20 dark:border-red-900/50 dark:text-red-400">
        Invoice data not available for GRN upload.
      </div>
    );
  }

  const { invoice_id, file_name, created_at, file_url } = invoiceData;
  const gateEntryId = gateEntryData?.id;

  // --- STATES ---
  const [grnNumber, setGrnNumber] = useState("");
  const [totalGrnQty, setTotalGrnQty] = useState(""); 
  const [isQcRequired, setIsQcRequired] = useState(true); 
  const [materialType, setMaterialType] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setGrnNumber("");
    setTotalGrnQty("");
    setIsQcRequired(true);
    setMaterialType("");
    setSubmitted(false);
  }, [invoice_id]);

  const handleSubmit = async () => {
    // Basic Validation
    if (!grnNumber.trim()) {
      toast.error("Please enter GRN Number");
      return;
    }
    if (!materialType) {
      toast.error("Please select Material Type");
      return;
    }
    if (isQcRequired) {
      if (!totalGrnQty || parseFloat(totalGrnQty) <= 0) {
        toast.error("Please enter a valid Total GRN Quantity");
        return;
      }
    }

    try {
      setIsLoading(true);
      const payload = {
        gate_entry_id: gateEntryId,
        invoice_id: invoice_id,
        grn_number: grnNumber.trim(),
        total_grn_qty: isQcRequired ? parseFloat(totalGrnQty) : 0,
        is_qc_required: isQcRequired,
        material_type: materialType,
      };

      // 1. Backend Service Call
      await ProcurementPoProcessingInvoiceService.updatePoInvoice(invoice_id, payload);
      
      toast.success("GRN and QC details submitted successfully!");
      setSubmitted(true);
      
      // 2. Callback to parent with the full data object
      onGrnSubmitSuccess({
        grnNumber: grnNumber.trim(),
        totalGrnQty: isQcRequired ? parseFloat(totalGrnQty) : 0,
        isQcRequired: isQcRequired,
        materialType: materialType
      });

    } catch (error) {
      toast.error("Failed to submit GRN details");
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-lg mx-auto bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xl transition-all">
      
      {/* HEADER SECTION */}
      <div className="p-5 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/30">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
            <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-none">GRN Submission</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">Link warehouse entry and set QC status</p>
          </div>
        </div>
        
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
            className="h-8 px-2 text-blue-600 dark:text-blue-400 shrink-0"
            onClick={() => window.open(file_url, "_blank")}
          >
            <ExternalLink className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* DATA GRID */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 dark:text-zinc-500">Invoice Ref</span>
            <p className="text-sm font-mono font-bold text-zinc-800 dark:text-zinc-200">#{invoice_id}</p>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 dark:text-zinc-500">Upload Date</span>
            <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200 truncate">
                {created_at ? new Date(created_at).toLocaleDateString() : "N/A"}
            </p>
          </div>
        </div>

        {/* INPUT SECTION */}
        {!submitted ? (
          <div className="space-y-5">
            {/* GRN NUMBER */}
            <div className="space-y-2">
              <Label htmlFor="grn-input" className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
                GRN Number <span className="text-red-500">*</span>
              </Label>
              <Input
                id="grn-input"
                autoFocus
                placeholder="Ex: GRN/26-27/001"
                value={grnNumber}
                onChange={(e) => setGrnNumber(e.target.value)}
                disabled={isLoading}
                className="h-11 bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 transition-all"
              />
            </div>

            {/* MATERIAL TYPE */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
                Material Type <span className="text-red-500">*</span>
              </Label>
              <Select value={materialType} onValueChange={setMaterialType} disabled={isLoading}>
                <SelectTrigger className="h-11 bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 transition-all">
                  <SelectValue placeholder="Select Material Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1: Finished good">1: Finished good</SelectItem>
                  <SelectItem value="2: raw material">2: raw material</SelectItem>
                  <SelectItem value="3: Job Work FG">3: Job Work FG</SelectItem>
                  <SelectItem value="4: Job Work SFG">4: Job Work SFG</SelectItem>
                  <SelectItem value="5: packaging">5: packaging</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* TOTAL GRN QTY */}
            {isQcRequired && (
              <div className="space-y-2">
                <Label htmlFor="qty-input" className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
                  Total GRN Quantity <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="qty-input"
                  type="number"
                  placeholder="Enter total qty received"
                  value={totalGrnQty}
                  onChange={(e) => setTotalGrnQty(e.target.value)}
                  disabled={isLoading}
                  className="h-11 bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 transition-all"
                />
              </div>
            )}

            {/* QC TOGGLE */}
            <div className="flex items-center justify-between p-3 rounded-xl border border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
                  <ClipboardCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="space-y-0.5">
                  <Label htmlFor="qc-toggle" className="text-sm font-bold text-zinc-700 dark:text-zinc-300">QC Required?</Label>
                  <p className="text-[10px] text-zinc-500">Enable to send items for quality inspection</p>
                </div>
              </div>
              <Switch
                id="qc-toggle"
                checked={isQcRequired}
                onCheckedChange={setIsQcRequired}
                disabled={isLoading}
              />
            </div>

            <Button
              onClick={handleSubmit}
              disabled={isLoading || !grnNumber }
              className="w-full h-12 bg-zinc-900 dark:bg-blue-600 hover:bg-zinc-800 dark:hover:bg-blue-500 text-white font-bold rounded-xl transition-all shadow-lg active:scale-[0.98]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="animate-spin mr-2 h-5 w-5" />
                  Processing...
                </>
              ) : (
                "Finalize GRN Entry"
              )}
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-3 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 p-4 rounded-xl border border-green-200 dark:border-green-900/50">
            <div className="p-1 bg-green-100 dark:bg-green-900/50 rounded-full shrink-0">
              <CheckCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold">Success!</p>
              <p className="text-xs opacity-90">GRN details verified and saved to Gate Entry.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}