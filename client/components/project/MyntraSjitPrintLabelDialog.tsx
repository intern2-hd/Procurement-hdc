"use client";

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

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useEffect, useState } from "react";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { ProductCategoriesService } from "@/middleware";
import { toast } from "sonner";

type MyntraSjitPrintLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;
  items: any[];
};

export default function MyntraSjitPrintLabelDialog({
  open,
  onClose,
  items,
}: MyntraSjitPrintLabelDialogProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState<any[]>([]);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (!open) return;
    loadCategoriesAndProcess();
  }, [open, items]);

  const loadCategoriesAndProcess = async () => {
    try {
      const cats = await ProductCategoriesService.getProductCategories();
      const cmap: Record<number, string> = {};
      cats.forEach((c: any) => {
        cmap[Number(c.id)] = String(c.code).toUpperCase();
      });

      const valid: any[] = [];
      const skippedRows: any[] = [];

      items.forEach((item) => {
        // Check if mapped
        if (!item.sku_id) {
          skippedRows.push({
            skuCode: item.sku_code || "Unknown SKU",
            styleId: item.style_id || "Unknown Style",
            reason: "Item is not mapped to Product Master",
          });
          return;
        }

        const catId = Number(item.category);
        const resolvedCategory = (catId && cmap[catId]) ? cmap[catId] : "ACCESSORIES";

        valid.push({
          sku: item.sku_name,
          styleId: item.style_id,
          skuCode: item.sku_code,
          productName: item.vendor_article_name || item.sku_name || "—",
          price: item.mrp || 0,
          qty: Number(item.quantity || 0),
          barcode: item.barcode || "",
          category: resolvedCategory,
          barcodetype: "myntra-sjit-label",
          size: item.size || "OneSize",
        });
      });

      setRows(valid);
      setSkipped(skippedRows);
    } catch (err) {
      console.error("Error loading categories:", err);
      // Fallback
      const valid: any[] = [];
      const skippedRows: any[] = [];

      items.forEach((item) => {
        if (!item.sku_id) {
          skippedRows.push({
            skuCode: item.sku_code || "Unknown SKU",
            styleId: item.style_id || "Unknown Style",
            reason: "Item is not mapped to Product Master",
          });
          return;
        }

        valid.push({
          sku: item.sku_name,
          styleId: item.style_id,
          skuCode: item.sku_code,
          productName: item.vendor_article_name || item.sku_name || "—",
          price: item.mrp || 0,
          qty: Number(item.quantity || 0),
          barcode: item.barcode || "",
          category: "ACCESSORIES",
          barcodetype: "myntra-sjit-label",
          size: item.size || "OneSize",
        });
      });

      setRows(valid);
      setSkipped(skippedRows);
    }
  };

  const updateQty = (index: number, value: number) => {
    setRows((old) => {
      const copy = [...old];
      copy[index].qty = Math.max(0, value);
      return copy;
    });
  };

  const updateCategory = (index: number, value: string) => {
    setRows((old) => {
      const copy = [...old];
      copy[index].category = value;
      return copy;
    });
  };

  const handleGenerateLabel = async () => {
    if (isPrinting) return;

    if (!rows.length) {
      toast.error("No valid rows to print");
      return;
    }

    setIsPrinting(true);
    try {
      const response = await PrintLabelService.generateLabel({
        sku: rows.map((r) => r.sku),
        price: rows.map((r) => Number(r.price)),
        productName: rows.map((r) => r.productName),
        barcode: rows.map((r) => r.barcode),
        quantity: rows.map((r) => r.qty),
        category: rows.map((r) => r.category),
        barcodetype: rows.map((r) => r.barcodetype),
        sizes: rows.map((r) => r.size),
        myntra_style_ids: rows.map((r) => r.styleId),
      });

      if (response) {
        PrintLabelService.openPdf(response);
        toast.success("Myntra-Sjit Labels generated successfully");
        onClose(false);
      } else {
        toast.error("Failed to retrieve generated PDF");
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed generating Myntra-Sjit labels");
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl max-h-[85vh] flex flex-col bg-white dark:bg-gray-950 border border-gray-150 dark:border-gray-800 shadow-2xl rounded-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <DialogHeader className="p-6 bg-gradient-to-r from-blue-50/50 via-indigo-50/30 to-purple-50/50 dark:from-gray-900 dark:to-gray-950 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-2xl font-bold tracking-tight bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400 bg-clip-text text-transparent">
                Myntra-Sjit Label Printing
              </DialogTitle>
              <DialogDescription className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Verify details and configure label quantities for Myntra-Sjit PO dispatch.
              </DialogDescription>
            </div>
            <div className="flex gap-2">
              <Badge variant="secondary" className="px-3 py-1 font-semibold text-xs rounded-full">
                {rows.length} Mapped
              </Badge>
              {skipped.length > 0 && (
                <Badge variant="destructive" className="px-3 py-1 font-semibold text-xs rounded-full">
                  {skipped.length} Skipped
                </Badge>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* SKIPPED ALERT PANEL */}
          {skipped.length > 0 && (
            <div className="border border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/15 rounded-2xl p-4 transition-all duration-300">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-400 font-bold mb-2 text-sm">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="w-5 h-5 animate-pulse"
                >
                  <path
                    fillRule="evenodd"
                    d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z"
                    clipRule="evenodd"
                  />
                </svg>
                Unmapped Items (Skipped)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-amber-700 dark:text-amber-500">
                {skipped.map((s, i) => (
                  <div
                    key={i}
                    className="flex justify-between bg-amber-100/40 dark:bg-amber-900/10 p-2 rounded-lg border border-amber-200/40"
                  >
                    <span>
                      Style: <b className="font-mono">{s.styleId}</b> | SKU: <b className="font-mono">{s.skuCode}</b>
                    </span>
                    <span className="italic">{s.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TABLE CONTAINER */}
          {rows.length > 0 ? (
            <div className="border border-gray-150 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm">
              <Table>
                <TableHeader className="bg-gray-50/75 dark:bg-gray-900/50">
                  <TableRow>
                    <TableHead className="font-semibold text-xs tracking-wider">SKU Code</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider">Style ID</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider">Article Name</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider">Barcode</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider">Size</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider">MRP</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider max-w-[150px]">Category</TableHead>
                    <TableHead className="font-semibold text-xs tracking-wider text-right max-w-[100px]">Print Qty</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, idx) => (
                    <TableRow
                      key={idx}
                      className="hover:bg-blue-50/20 dark:hover:bg-slate-900/40 transition-colors duration-150"
                    >
                      <TableCell className="font-mono text-xs font-semibold text-gray-900 dark:text-gray-150">
                        {row.sku}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-gray-500">{row.styleId}</TableCell>
                      <TableCell className="text-xs font-medium max-w-xs truncate" title={row.productName}>
                        {row.productName}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-blue-600 dark:text-blue-400">
                        {row.barcode || "—"}
                      </TableCell>
                      <TableCell className="text-xs">
                        <Badge variant="outline" className="rounded-md px-2 py-0.5 text-xs bg-gray-50 dark:bg-slate-900 font-semibold">
                          {row.size}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-mono font-bold text-gray-800 dark:text-gray-200">
                        ₹{row.price}
                      </TableCell>
                      <TableCell className="max-w-[150px]">
                        <Input
                          value={row.category}
                          onChange={(e) => updateCategory(idx, e.target.value)}
                          className="h-8 text-xs bg-white dark:bg-slate-900 border-gray-200 dark:border-gray-800 rounded-lg hover:border-gray-300 focus-visible:ring-blue-500"
                        />
                      </TableCell>
                      <TableCell className="text-right max-w-[100px]">
                        <Input
                          type="number"
                          min={0}
                          value={row.qty}
                          onChange={(e) => updateQty(idx, Number(e.target.value))}
                          className="h-8 text-xs text-right bg-white dark:bg-slate-900 border-gray-200 dark:border-gray-800 rounded-lg hover:border-gray-300 focus-visible:ring-blue-500 font-bold text-indigo-600 dark:text-indigo-400 w-20 ml-auto"
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 px-4 border border-dashed border-gray-200 dark:border-gray-800 rounded-2xl text-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="w-12 h-12 text-gray-400 mb-3"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                />
              </svg>
              <h3 className="font-semibold text-gray-900 dark:text-white">No Mapped Items Found</h3>
              <p className="text-xs text-gray-500 mt-1 max-w-sm">
                Ensure style ID mappings or SKU mappings are verified in Product Master before printing labels.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="p-6 bg-gray-50/50 dark:bg-gray-950/50 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
          <Button
            variant="outline"
            onClick={() => onClose(false)}
            disabled={isPrinting}
            className="rounded-xl border-gray-200 dark:border-gray-800 font-semibold"
          >
            Cancel
          </Button>
          <Button
            onClick={handleGenerateLabel}
            disabled={isPrinting || rows.length === 0}
            className="rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold shadow-md shadow-blue-500/10 min-w-[150px] transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
          >
            {isPrinting ? "Generating PDF..." : `Print ${rows.length} Labels`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
