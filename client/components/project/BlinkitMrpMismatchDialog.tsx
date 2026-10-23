"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  Search,
  CheckCircle2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export interface BlinkitMrpMismatchItem {
  item_code: string;
  sku: string;
  product_name: string;
  ro_mrp: number;
  vinculum_mrp: number | null;
  diff: number | null;
  reason: string;
}

interface BlinkitMrpMismatchDialogProps {
  open: boolean;
  onClose: () => void;
  mismatches: BlinkitMrpMismatchItem[];
  onRecheckAndGenerate: () => Promise<void>;
  isChecking: boolean;
  dbSyncedCount?: number;
}

export default function BlinkitMrpMismatchDialog({
  open,
  onClose,
  mismatches,
  onRecheckAndGenerate,
  isChecking,
  dbSyncedCount = 0,
}: BlinkitMrpMismatchDialogProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedSku, setCopiedSku] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const filteredMismatches = mismatches.filter(
    (m) =>
      m.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.product_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.item_code.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleCopySku = (sku: string) => {
    navigator.clipboard.writeText(sku);
    setCopiedSku(sku);
    toast.success(`Copied SKU: ${sku}`);
    setTimeout(() => setCopiedSku(null), 2000);
  };

  const handleCopyAllSkus = () => {
    const allSkus = Array.from(new Set(mismatches.map((m) => m.sku))).join(
      "\n"
    );
    navigator.clipboard.writeText(allSkus);
    setCopiedAll(true);
    toast.success(`Copied ${mismatches.length} SKUs to clipboard`);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  return (
    <Dialog open={open} onOpenChange={(val) => !isChecking && !val && onClose()}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-6 overflow-hidden">
        {/* HEADER */}
        <DialogHeader className="pb-3 border-b">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                Vinculum ERP MRP Mismatch Detected
                <Badge variant="destructive" className="ml-1 text-xs px-2 py-0.5">
                  {mismatches.length} SKUs
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                The MRPs extracted from the Blinkit RO do not match the SKU master
                data in Vinculum ERP. Excel generation is paused until resolved.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* INFO BANNER */}
        <div className="mt-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl p-3.5 text-xs text-amber-900 dark:text-amber-200 flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              <b>Database Sync:</b> {dbSyncedCount > 0 ? (
                <span>Updated <b>{dbSyncedCount}</b> SKUs in local products table to match RO MRP.</span>
              ) : (
                <span>Internal product table MRPs already match the RO MRP.</span>
              )}
            </span>
          </div>
          <div className="flex items-start justify-between gap-4 pt-1 border-t border-amber-200/60 dark:border-amber-800/40">
            <span>
              👉 <b>Next Step:</b> Please update the MRP for the SKUs below directly in the{" "}
              <b>Vinculum ERP Portal</b>. Once updated, click <b>Re-check & Generate Excel</b>.
            </span>
            <a
              href="https://hairdramaco.vineretail.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
            >
              Open Vinculum <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* CONTROLS (SEARCH & COPY ALL) */}
        <div className="flex items-center justify-between gap-3 mt-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
            <Input
              placeholder="Search by SKU, item code, or name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyAllSkus}
            className="h-9 gap-1.5 text-xs font-medium"
          >
            {copiedAll ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                Copied All SKUs!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-gray-500" />
                Copy All SKUs ({mismatches.length})
              </>
            )}
          </Button>
        </div>

        {/* TABLE */}
        <div className="flex-1 overflow-auto mt-2 border rounded-lg bg-white dark:bg-gray-900 shadow-inner">
          <Table className="text-xs">
            <TableHeader className="sticky top-0 bg-gray-100 dark:bg-gray-800 z-10">
              <TableRow>
                <TableHead className="w-[180px] font-semibold">SKU Code</TableHead>
                <TableHead className="font-semibold">Product Description</TableHead>
                <TableHead className="text-right font-semibold">Blinkit RO MRP</TableHead>
                <TableHead className="text-right font-semibold">Vinculum ERP MRP</TableHead>
                <TableHead className="text-center font-semibold">Difference</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredMismatches.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                    No matching SKUs found.
                  </TableCell>
                </TableRow>
              ) : (
                filteredMismatches.map((item, idx) => (
                  <TableRow key={`${item.sku}-${item.item_code}-${idx}`}>
                    <TableCell className="font-mono font-medium">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                          {item.sku}
                        </span>
                        {item.sku !== "Unmapped" && (
                          <button
                            type="button"
                            onClick={() => handleCopySku(item.sku)}
                            title="Copy SKU"
                            className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                          >
                            {copiedSku === item.sku ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-400">
                        Code: {item.item_code}
                      </div>
                    </TableCell>

                    <TableCell className="max-w-[260px] truncate" title={item.product_name}>
                      <span className="text-gray-800 dark:text-gray-200">
                        {item.product_name}
                      </span>
                    </TableCell>

                    <TableCell className="text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      ₹{item.ro_mrp.toFixed(2)}
                    </TableCell>

                    <TableCell className="text-right font-semibold">
                      {item.vinculum_mrp !== null ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          ₹{item.vinculum_mrp.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-rose-500 italic">Not found</span>
                      )}
                    </TableCell>

                    <TableCell className="text-center font-mono text-xs">
                      {item.diff !== null ? (
                        <span
                          className={`font-semibold ${
                            item.diff > 0
                              ? "text-blue-600 dark:text-blue-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {item.diff > 0 ? `+₹${item.diff.toFixed(2)}` : `-₹${Math.abs(item.diff).toFixed(2)}`}
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          item.vinculum_mrp === null
                            ? "border-rose-300 text-rose-600 bg-rose-50 dark:bg-rose-950/40 text-[11px]"
                            : "border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/40 text-[11px]"
                        }
                      >
                        {item.reason}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* FOOTER */}
        <DialogFooter className="pt-3 border-t mt-3 flex items-center justify-between sm:justify-between w-full">
          <div className="text-xs text-gray-500 dark:text-gray-400">
            Showing <b>{filteredMismatches.length}</b> of <b>{mismatches.length}</b> mismatched items
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isChecking}
              className="text-xs"
            >
              Close
            </Button>

            <Button
              size="sm"
              onClick={onRecheckAndGenerate}
              disabled={isChecking}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-semibold shadow"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              {isChecking ? "Checking Vinculum..." : "Re-check & Generate Excel"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
