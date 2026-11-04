"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  AlertTriangle,
  Copy,
  Check,
  Search,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

export interface InvalidSkuItem {
  sku: string;
  reasons?: string[];
  "missing fields"?: string[];
}

interface BlinkitSkuValidationDialogProps {
  open: boolean;
  onClose: () => void;
  message?: string;
  invalidSkus: InvalidSkuItem[];
}

export default function BlinkitSkuValidationDialog({
  open,
  onClose,
  message,
  invalidSkus,
}: BlinkitSkuValidationDialogProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedSku, setCopiedSku] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const filteredItems = invalidSkus.filter((item) => {
    const term = searchTerm.toLowerCase();
    const skuMatches = item.sku?.toLowerCase().includes(term);
    const reasons = item.reasons || item["missing fields"] || [];
    const reasonMatches = reasons.some((r) => r.toLowerCase().includes(term));
    return skuMatches || reasonMatches;
  });

  const handleCopySku = (sku: string) => {
    navigator.clipboard.writeText(sku);
    setCopiedSku(sku);
    toast.success(`Copied SKU: ${sku}`);
    setTimeout(() => setCopiedSku(null), 2000);
  };

  const handleCopyAll = () => {
    const text = invalidSkus
      .map((item) => {
        const reasons = (item.reasons || item["missing fields"] || []).join(", ");
        return `${item.sku}: ${reasons}`;
      })
      .join("\n");
    navigator.clipboard.writeText(text);
    setCopiedAll(true);
    toast.success(`Copied ${invalidSkus.length} failed items to clipboard`);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  return (
    <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6 overflow-hidden bg-white text-gray-900 dark:bg-gray-900 dark:text-white border dark:border-gray-800">
        {/* HEADER */}
        <DialogHeader className="pb-3 border-b dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold flex items-center gap-2 text-gray-900 dark:text-gray-100">
                SKU Validation Failed for Blinkit
                <Badge variant="destructive" className="ml-1 text-xs">
                  {invalidSkus.length} Failed
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {message ||
                  "Some SKUs in the uploaded Excel are missing required fields or not mapped in Product Master."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* SEARCH & COPY ALL */}
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between pt-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search failed SKUs or missing fields..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700"
            />
          </div>
          {invalidSkus.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyAll}
              className="gap-1.5 text-xs shrink-0"
            >
              {copiedAll ? (
                <>
                  <Check className="w-3.5 h-3.5 text-green-500" />
                  Copied All
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy All Failed SKUs
                </>
              )}
            </Button>
          )}
        </div>

        {/* LIST OF INVALID SKUS */}
        <div className="flex-1 overflow-y-auto pr-1 my-3 space-y-2.5 max-h-[48vh]">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-500">
              No matching validation errors found.
            </div>
          ) : (
            filteredItems.map((err, idx) => {
              const reasons = err.reasons || err["missing fields"] || [];
              const isUnmapped = reasons.some((r) =>
                r.toLowerCase().includes("not found")
              );

              return (
                <div
                  key={idx}
                  className="p-3 bg-red-50/60 dark:bg-red-950/20 rounded-lg border border-red-200 dark:border-red-900/60 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span className="font-semibold text-sm text-red-900 dark:text-red-300 break-all">
                        {err.sku}
                      </span>
                    </div>

                    <button
                      onClick={() => handleCopySku(err.sku)}
                      title="Copy SKU name"
                      className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 p-1 rounded"
                    >
                      {copiedSku === err.sku ? (
                        <Check className="w-3.5 h-3.5 text-green-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="ml-6 mt-1.5 space-y-1">
                    {reasons.map((r, rIdx) => (
                      <div
                        key={rIdx}
                        className="text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5"
                      >
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>

                  {isUnmapped && (
                    <div className="ml-6 mt-2">
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border-red-300"
                      >
                        Needs mapping in Product Master
                      </Badge>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* INFO FOOTER */}
        <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-800 dark:text-amber-300">
          <p className="font-medium">Required fields for Blinkit channel:</p>
          <ul className="list-disc list-inside mt-0.5 space-y-0.5 text-[11px] text-amber-700 dark:text-amber-400">
            <li><b>Barcode</b> (UPC/EAN barcode)</li>
            <li><b>Blinkit Item Code</b> (must match the item code in Blinkit system)</li>
            <li><b>Category</b> (Product category must be assigned)</li>
          </ul>
        </div>

        <DialogFooter className="mt-3 pt-3 border-t dark:border-gray-800 flex justify-end">
          <Button variant="default" onClick={onClose} className="px-5">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
