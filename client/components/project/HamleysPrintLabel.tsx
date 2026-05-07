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
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { Product, ProductCategoriesService } from "@/middleware";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { toast } from "sonner";

type HamleysPrintLabelDialogProps = {
  open: boolean;
  onClose: (v: boolean) => void;
  items: any[]; 
  allSkus: Product[]; 
};

export default function HamleysPrintLabelDialog({
  open,
  onClose,
  items,
  allSkus,
}: HamleysPrintLabelDialogProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [skipped, setSkipped] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (open) {
      processHamleysData();
    }
  }, [open]);

  const processHamleysData = async () => {
    setIsLoading(true);
    try {
      // 1. Fetch Categories for label metadata
      const cats = await ProductCategoriesService.getProductCategories();
      
      const cmap: Record<number, string> = {};
      cats.forEach((c: any) => (cmap[c.id] = c.code));

      // 2. Index Master Skus by ID for O(1) lookup
      const productMap: Record<number, any> = {};
      allSkus.forEach((p: any) => {
        productMap[Number(p.id)] = p;
      });

      const validRows: any[] = [];
      const skippedRows: any[] = [];

      // 3. Map Transactional Items -> Master Data
      items.forEach((item) => {
        const product = productMap[Number(item.sku_id)];

        if (!product) {
          skippedRows.push({
            id: item.article_no || `ID: ${item.sku_id}`,
            reason: `SKU ID ${item.sku_id} is missing from Product Master.`,
          });
          return;
        }

        // Validate mandatory label fields from Master
        if (!product.barcode || !product.sku) {
          skippedRows.push({
            id: product.sku || item.article_no,
            reason: "Missing Barcode or SKU code in Master Data.",
          });
          return;
        }

        validRows.push({
          sku: product.sku,               // From AllSkus
          productName: product.name,      // From AllSkus
          category: cmap[Number(product.category)] ?? "", // From AllSkus
          barcode: product.barcode,       // From AllSkus
          barcodetype: "general",         // Fixed
          price: item.mrp || product.mrp, // From Items (Transaction Price)
          qty: Number(item.qty) || 0,     // From Items (Transaction Qty)
        });
      });

      setRows(validRows);
      setSkipped(skippedRows);
    } catch (err) {
      console.error("Hamleys label processing error:", err);
      toast.error("Internal Error: Could not process product mapping.");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrint = async () => {
    if (isPrinting || rows.length === 0) return;

    // Final validation check
    const hasInvalidData = rows.some(r => !r.barcode || !r.sku || r.qty <= 0);
    if (hasInvalidData) {
      toast.error("Some items have invalid barcode or quantity data.");
      return;
    }

    setIsPrinting(true);
    try {
      const response = await PrintLabelService.generateLabel({
        sku: rows.map((r) => r.sku),
        price: rows.map((r) => r.price),
        productName: rows.map((r) => r.productName),
        barcode: rows.map((r) => r.barcode),
        category: rows.map((r) => r.category),
        barcodetype: rows.map((r) => r.barcodetype),
        quantity: rows.map((r) => r.qty),
      });

      if (response) {
        PrintLabelService.openPdf(response);
        toast.success("Labels generated successfully");
        onClose(false);
      } else {
        throw new Error("Empty response from Label Service");
      }
    } catch (e) {
      console.error("Print Service Error:", e);
      toast.error("Failed to generate PDF. Check if the Print Service is online.");
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Hamleys Label Printing</DialogTitle>
          <DialogDescription>
            Confirm details below. Data is sourced from Product Master via SKU ID.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-4">
          {skipped.length > 0 && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700">
              <strong className="block mb-1">Errors / Unmapped Items:</strong>
              <ul className="list-disc ml-4 space-y-1">
                {skipped.map((s, i) => (
                  <li key={i}><strong>{s.id}</strong>: {s.reason}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="border rounded-md">
            <Table>
              <TableHeader className="bg-slate-50 sticky top-0">
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Barcode-Type</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">MRP</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Barcode</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 animate-pulse text-rose-500 font-medium">
                      Syncing with Product Master...
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-500">
                      No matching products found to print.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row, idx) => (
                    <TableRow key={idx} className="hover:bg-slate-50 transition-colors">
                      <TableCell className="font-mono text-[10px] font-bold">{row.sku}</TableCell>
                      <TableCell className="text-xs max-w-[180px] truncate">"general"</TableCell>
                      <TableCell className="text-[10px] text-gray-500 uppercase">{row.category}</TableCell>
                      <TableCell className="text-right text-xs">₹{row.price}</TableCell>
                      <TableCell className="text-right font-bold text-rose-600">{row.qty}</TableCell>
                      <TableCell className="text-right font-mono text-[10px] text-blue-600">{row.barcode}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        <DialogFooter className="pt-4 border-t">
          <Button variant="outline" onClick={() => onClose(false)} disabled={isPrinting}>
            Cancel
          </Button>
          <Button 
            disabled={rows.length === 0 || isPrinting} 
            onClick={handlePrint}
            className="bg-rose-600 hover:bg-rose-700 shadow-md min-w-[140px]"
          >
            {isPrinting ? "Generating PDF..." : `Print ${rows.length} Labels`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}