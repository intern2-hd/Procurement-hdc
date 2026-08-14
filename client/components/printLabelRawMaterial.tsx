"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Printer, Loader2, ListChecks } from "lucide-react";
// Import your service here
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService"; 

interface PrintLabelDialogProps {
  isOpen: boolean;
  onClose: () => void;
  selectedProducts: any[];
}

export function PrintLabelDialog({ isOpen, onClose, selectedProducts }: PrintLabelDialogProps) {
  const [isPrinting, setIsPrinting] = useState(false);
  const [globalQty, setGlobalQty] = useState(1);
  const [targetLocation, setTargetLocation] = useState<"main" | "delhi">("main");

  const handlePrint = async () => {
    if (globalQty < 1) return toast.error("Quantity must be at least 1");
    
    setIsPrinting(true);
    try {
      const payload = {
        sku: selectedProducts.map((p) => p.sku),
        price: selectedProducts.map((p) => p.cop || 0),
        productName: selectedProducts.map((p) => p.name),
        barcode: selectedProducts.map((p) => p.barcode || p.sku),
        category: selectedProducts.map((p) => p.category_code || "RM"),
        barcodetype: selectedProducts.map(() => "raw_material"),
        quantity: selectedProducts.map(() => globalQty), 
        rm_types: selectedProducts.map((p) => p.rawmaterial_type || ""),
        rm_sizes: selectedProducts.map((p) => p.rawmaterial_size || ""),
        rm_bins: selectedProducts.map((p) => {
          if (targetLocation === "delhi") {
            return p.rm_delhi_bin || "NO DELHI BIN";
          }
          return p.rm_bin || "NO BIN";
        }),
      };

      // 1. Call the Service instead of fetch
      const response = await PrintLabelService.generateLabel(payload);

      // 2. Use the Service helper to open the PDF
      const success = PrintLabelService.openPdf(response);

      if (success) {
        toast.success(`Generated ${selectedProducts.length * globalQty} labels total!`);
        onClose();
      } else {
        throw new Error("Could not process PDF response");
      }

    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "Error generating labels");
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 shadow-2xl">
        <DialogHeader className="border-b dark:border-slate-800 pb-4">
          <DialogTitle className="flex items-center gap-2 dark:text-slate-100 font-bold">
            <Printer className="h-5 w-5 text-blue-500" />
            Bulk Label Printing
          </DialogTitle>
        </DialogHeader>

        <div className="py-6 space-y-6">
          {/* Global Quantity Input */}
          <div className="flex items-center justify-between p-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-bold dark:text-slate-200">Print Quantity</Label>
              <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium italic">Copies per selected item</p>
            </div>
            <Input
              type="number"
              min="1"
              value={globalQty}
              onChange={(e) => setGlobalQty(parseInt(e.target.value) || 0)}
              className="w-24 h-10 text-center text-lg font-bold border-blue-200 focus-visible:ring-blue-400 dark:bg-slate-800 shadow-sm"
            />
          </div>

          <div className="flex items-center justify-between p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800">
            <div className="space-y-0.5">
              <Label className="text-sm font-bold dark:text-slate-200">Target Location</Label>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium italic">Which bin location should be printed?</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant={targetLocation === "main" ? "default" : "outline"}
                className={targetLocation === "main" ? "bg-blue-600 hover:bg-blue-700" : ""}
                onClick={() => setTargetLocation("main")}
              >
                Main Bin
              </Button>
              <Button
                variant={targetLocation === "delhi" ? "default" : "outline"}
                className={targetLocation === "delhi" ? "bg-emerald-600 hover:bg-emerald-700" : ""}
                onClick={() => setTargetLocation("delhi")}
              >
                Delhi Bin
              </Button>
            </div>
          </div>

          {/* List Section */}
          <div className="space-y-2">
            <Label className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1 tracking-wider">
              <ListChecks className="h-3 w-3" /> Selected Materials ({selectedProducts.length})
            </Label>
            <div className="max-h-[150px] overflow-y-auto rounded-lg border dark:border-slate-800 divide-y dark:divide-slate-800 bg-white dark:bg-slate-950/50 shadow-inner custom-scrollbar">
              {selectedProducts.map((p) => (
                <div key={p.id} className="p-2.5 px-3 flex justify-between items-center hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  <div className="flex flex-col">
                    <span className="text-xs font-bold dark:text-slate-200">{p.sku}</span>
                    <span className="text-[9px] text-slate-500 truncate max-w-[180px]">{p.name}</span>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[10px] font-mono font-bold bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-800/50">
                      M: {p.rm_bin || "No Bin"}
                    </span>
                    <span className="text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/50">
                      D: {p.rm_delhi_bin || "No Bin"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg text-[11px] text-slate-500 dark:text-slate-400 text-center italic border border-slate-200 dark:border-slate-700">
            Total labels to be printed: <span className="text-blue-600 dark:text-blue-400 font-bold underline">{selectedProducts.length * globalQty}</span>
          </div>
        </div>

        <DialogFooter className="border-t dark:border-slate-800 pt-5 gap-2">
          <Button variant="ghost" onClick={onClose} className="dark:text-slate-400 hover:dark:bg-slate-800">
            Cancel
          </Button>
          <Button
            onClick={handlePrint}
            disabled={isPrinting || selectedProducts.length === 0}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold h-11 px-8 shadow-md"
          >
            {isPrinting ? (
              <><Loader2 className="animate-spin h-4 w-4 mr-2" /> Processing...</>
            ) : (
              `Print ${selectedProducts.length * globalQty} Labels`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}