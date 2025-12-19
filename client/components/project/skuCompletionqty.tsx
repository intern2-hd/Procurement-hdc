"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Product } from "@/middleware";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Lock, AlertTriangle, CheckCircle2 } from "lucide-react"; // Optional: to show a lock icon

interface SkuCompletionQty {
  assigned_qty?: number;
  sku_id: number;
  qty: number;
  bin?: string;
}

interface SkuCompletionQtyEditorProps {
  open: boolean;
  onClose: () => void;
  allSkus: Product[];
  initialValues?: SkuCompletionQty[];
  onSave: (values: SkuCompletionQty[]) => void;
  dialogTitle?: string;
  isInventoryTicket?: boolean;
  department?: string;
}

export default function SKUCompletionQtyEditor({
  open,
  onClose,
  allSkus,
  initialValues = [],
  onSave,
  dialogTitle = "Edit Completion Quantities",
  isInventoryTicket = false,
  department = "",
}: SkuCompletionQtyEditorProps) {
  const [skuList, setSkuList] = useState<SkuCompletionQty[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  const showBinField = isInventoryTicket && department === "Production";

  // ⭐ LIVE CHECK LOGIC:
  // If this is a production ticket, check if any SKU already has a completion quantity > 0
  // Since initialValues comes from the DB, this will be true for ALL users if ONE person saves.
  const isAlreadySaved = useMemo(() => {
    if (!showBinField) return false;
    return initialValues.some((item) => (item.qty || 0) > 0);
  }, [initialValues, showBinField]);

  // ⭐ NEW: Identify potentially missed items
  const underProducedItems = useMemo(() => {
    return skuList.filter((item) => (item.qty || 0) < (item.assigned_qty || 0));
  }, [skuList]);

  useEffect(() => {
    if (open) {
      setSkuList(initialValues.map((item) => ({ ...item })));
      setError(
        isAlreadySaved
          ? "This ticket has already been saved the completion quantities."
          : null,
      );
      setShowConfirm(false); // Reset confirmation on open
    }
  }, [initialValues, open, isAlreadySaved]);

  const getSkuLabel = (id: number) => {
    const s = allSkus.find((p) => p.id === id);
    return s ? `${s.sku} (${s.unit_of_measure})` : `Unknown SKU #${id}`;
  };

  const handleChange = useCallback(
    (i: number, field: keyof SkuCompletionQty, value: number | string) => {
      if (isAlreadySaved) return; // Prevent changes if saved
      setSkuList((p) =>
        p.map((item, idx) =>
          idx === i
            ? {
                ...item,
                [field]:
                  field === "qty" ? (value === "" ? 0 : Number(value)) : value,
              }
            : item,
        ),
      );
    },
    [isAlreadySaved],
  );

  const handleSaveAttempt = () => {
    if (isAlreadySaved) return;

    if (showBinField) {
      const hasInvalidBin = skuList.some((item) => {
        const qty = Number(item.qty) || 0;
        return qty > 0 && (!item.bin || item.bin.trim() === "");
      });

      if (hasInvalidBin) {
        setError(
          "A BIN is required for all items where the Completed Quantity is greater than 0.",
        );
        return;
      }
      // If Production, show the confirmation review first
      setShowConfirm(true);
    } else {
      // Direct save for other departments
      onSave(skuList);
      onClose();
    }
  };
  const handleFinalConfirm = () => {
    onSave(skuList);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[850px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
        {!showConfirm ? (
          /* --- REGULAR EDITING VIEW --- */
          <>
            <DialogTitle className="text-2xl font-semibold text-gray-900 dark:text-white mb-6 flex items-center gap-2">
              {dialogTitle}
              {isAlreadySaved && <Lock className="h-5 w-5 text-amber-500" />}
            </DialogTitle>

            <div className="grid grid-cols-12 gap-4 text-sm font-semibold text-gray-500 dark:text-gray-400 border-b pb-3 mb-4 dark:border-gray-700">
              <div className="col-span-4">SKU / UOM</div>
              <div className="col-span-2 text-center">Assigned</div>
              <div className="col-span-3 text-center">Qty Completed</div>
              {showBinField && <div className="col-span-3 text-center">BIN</div>}
            </div>

            <ScrollArea className="h-[400px] pr-2">
              {skuList.map((item, i) => (
                <div
                  key={i}
                  className={cn(
                    "grid grid-cols-12 gap-4 items-center mb-3 p-3 rounded-xl border transition-all bg-gray-50/80 border-gray-200 dark:bg-gray-800/40 dark:border-gray-700",
                    isAlreadySaved && "opacity-75 bg-gray-100 dark:bg-gray-900",
                  )}
                >
                  <div className="col-span-4">
                    <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                      {getSkuLabel(item.sku_id)}
                    </p>
                  </div>
                  <div className="col-span-2 text-center">
                    <div className="inline-block px-3 py-1 rounded-md bg-gray-200/60 dark:bg-gray-700 border border-gray-300/50 dark:border-gray-600">
                      <span className="text-sm font-bold text-gray-700 dark:text-gray-300">
                        {item.assigned_qty ?? 0}
                      </span>
                    </div>
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number"
                      min={0}
                      disabled={isAlreadySaved}
                      value={item.qty}
                      onChange={(e) => handleChange(i, "qty", e.target.value)}
                      className="text-center font-semibold rounded-lg shadow-sm bg-white dark:bg-gray-950 border-gray-300 dark:border-gray-700"
                    />
                  </div>
                  {showBinField && (
                    <div className="col-span-3">
                      <Input
                        type="text"
                        disabled={isAlreadySaved}
                        value={item.bin ?? ""}
                        placeholder={Number(item.qty) > 0 ? "BIN Required" : "BIN"}
                        onChange={(e) => handleChange(i, "bin", e.target.value)}
                        className={cn(
                          "text-center rounded-lg shadow-sm uppercase bg-white dark:bg-gray-950 border-gray-300",
                          Number(item.qty) > 0 &&
                            (!item.bin || item.bin.trim() === "") &&
                            !isAlreadySaved &&
                            "border-red-400 bg-red-50/50",
                        )}
                      />
                    </div>
                  )}
                </div>
              ))}
            </ScrollArea>

            {error && (
              <p
                className={cn(
                  "mt-4 text-sm font-medium p-2 rounded-md text-center",
                  isAlreadySaved
                    ? "text-amber-700 bg-amber-50"
                    : "text-red-500 bg-red-50",
                )}
              >
                {error}
              </p>
            )}

            <DialogFooter className="pt-6 gap-3">
              <Button variant="secondary" onClick={onClose} className="rounded-xl">
                {isAlreadySaved ? "Close" : "Cancel"}
              </Button>
              {!isAlreadySaved && (
                <Button
                  onClick={handleSaveAttempt}
                  className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl px-8"
                >
                  {showBinField ? "Review & Save" : "Save"}
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          /* --- ⭐ CONFIRMATION SUMMARY VIEW --- */
          <div className="py-4">
            <div className="flex items-center gap-3 text-amber-600 mb-6">
              <AlertTriangle className="h-8 w-8" />
              <div>
                <DialogTitle className="text-xl font-bold">
                  Final Review
                </DialogTitle>
                <p className="text-sm text-gray-500 italic">
                  This submission is permanent and cannot be edited later.
                </p>
              </div>
            </div>

            <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-xl p-5 mb-6">
              <h4 className="text-sm font-bold text-amber-800 dark:text-amber-400 mb-3">
                Review Discrepancies (Produced &lt; Assigned):
              </h4>
              <ScrollArea className="h-[200px] pr-2">
                {underProducedItems.length > 0 ? (
                  <div className="space-y-2">
                    {underProducedItems.map((item) => (
                      <div
                        key={item.sku_id}
                        className="flex justify-between items-center text-sm bg-white dark:bg-gray-800 p-3 rounded-lg border border-amber-100 dark:border-amber-900 shadow-sm"
                      >
                        <span className="font-semibold text-gray-700 dark:text-gray-300">
                          {getSkuLabel(item.sku_id)}
                        </span>
                        <div className="text-right">
                          <span
                            className={cn(
                              "font-bold",
                              item.qty === 0 ? "text-red-600" : "text-amber-600",
                            )}
                          >
                            {item.qty} / {item.assigned_qty}
                          </span>
                          <p className="text-[10px] text-gray-400 uppercase">
                            Shortfall: {(item.assigned_qty || 0) - item.qty}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-6 text-green-600 gap-2">
                    <CheckCircle2 className="h-8 w-8" />
                    <p className="text-sm font-medium">
                      Validation successful: No production shortfalls detected.
                    </p>
                  </div>
                )}
              </ScrollArea>
            </div>

            <DialogFooter className="gap-3">
              <Button
                variant="outline"
                onClick={() => setShowConfirm(false)}
                className="rounded-xl px-6"
              >
                Go Back & Edit
              </Button>
              <Button
                onClick={handleFinalConfirm}
                className="bg-red-600 hover:bg-red-700 text-white rounded-xl px-10 shadow-lg shadow-red-500/20"
              >
                Confirm & Lock Ticket
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
