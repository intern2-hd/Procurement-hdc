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
import { is } from "date-fns/locale";
import { toast } from "sonner";
import { formatDateGlobal } from "../ui/GlobalDateFormat";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";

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
  onSave: (values: SkuCompletionQty[]) => Promise<boolean> | void;
  dialogTitle?: string;
  isCompletionTicket?: boolean;
  department?: string;
  ticketStatus?: string;
  ticketType?: string;
}

export default function SKUCompletionQtyEditor({
  open,
  onClose,
  allSkus,
  initialValues = [],
  onSave,
  dialogTitle = "Edit Completion Quantities",
  isCompletionTicket = false,
  department = "",
  ticketStatus = "",
  ticketType = "",
}: SkuCompletionQtyEditorProps) {
  const [skuList, setSkuList] = useState<SkuCompletionQty[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  const showBinField = isCompletionTicket && department === "Production";
  const showBulkBin = ticketType === "Bulk" && department === "Production";

  // ⭐ LIVE CHECK LOGIC:
  // If this is a production ticket, check if any SKU already has a completion quantity > 0
  // Since initialValues comes from the DB, this will be true for ALL users if ONE person saves.
  const isLocked = useMemo(() => {
    const isClosed = ["Completed", "Cancelled"].includes(ticketStatus);
    const hasData = initialValues.some((item) => (item.qty || 0) > 0);

    // Lock if:
    // 1. Ticket is closed
    // 2. Inventory + Production with saved data
    // 3. Bulk + Production with saved data
    return isClosed || ((showBinField || showBulkBin) && hasData);
  }, [initialValues, showBinField, showBulkBin, ticketStatus]);

  // ⭐ NEW: Identify potentially missed items
  const underProducedItems = useMemo(() => {
    return skuList.filter((item) => (item.qty || 0) < (item.assigned_qty || 0));
  }, [skuList]);

  useEffect(() => {
    if (open) {
      setSkuList(initialValues.map((item) => ({ ...item })));
      if (["Completed", "Cancelled"].includes(ticketStatus)) {
        setError(`This ticket is ${ticketStatus}. Modifications are disabled.`);
      } else if (isLocked) {
        setError("This ticket has already been saved the completion quantities.");
      } else {
        setError(null);
      }
      setShowConfirm(false); // Reset confirmation on open
    }
  }, [initialValues, open, isLocked, ticketStatus]);

  const getSkuLabel = (id: number) => {
    const s = allSkus.find((p) => p.id === id);
    return s ? `${s.sku} (${s.unit_of_measure})` : `Unknown SKU #${id}`;
  };

  const handleChange = useCallback(
    (i: number, field: keyof SkuCompletionQty, value: number | string) => {
      if (isLocked) return; // Prevent changes if saved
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
    [isLocked],
  );

  const handleSaveAttempt = () => {
    if (isLocked) return;

    // ✅ BIN validation ONLY for Inventory + Production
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

      // Inventory → review first
      setShowConfirm(true);
      return;
    }

    // ✅ Bulk + Production → NO BIN validation, but still review
    if (showBulkBin) {
      setShowConfirm(true);
      return;
    }

    // ✅ All other cases → direct save
    onSave(skuList);
    onClose();
  };

  const handleFinalConfirm = async () => {
    setIsSubmitting(true);
    try {
      // We await the parent's save function
      const success = await onSave(skuList);

      // ONLY close if the parent returned true
      if (success) {
        onClose();
      }
    } catch (e) {
      setError("An unexpected error occurred during save.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getSkuLabelOnly = (id: number) => {
    const s = allSkus.find((p) => p.id === id);
    return s ? s.sku : `SKU-${id}`;
  };

  const canPrint = useMemo(() => {
    const printableTypes = ["Inventory", "Pendency", "Bulk"];
    return printableTypes.includes(ticketType || "") || department === "Production";
  }, [ticketType, department]);

  const handleManualPrint = async () => {
    const itemsToPrint = skuList.filter((v) => (v.qty || 0) > 0);

    if (itemsToPrint.length === 0) {
      toast.error("Enter a quantity greater than 0 to print.");
      return;
    }

    toast.info("Generating labels...");

    const payload = {
      sku: itemsToPrint.map((item) => getSkuLabelOnly(item.sku_id)),
      price: itemsToPrint.map(() => 0),
      productName: itemsToPrint.map((item) => {
        const product = allSkus.find((p) => p.id === item.sku_id);
        return product?.name || product?.sku || "N/A";
      }),
      barcode: itemsToPrint.map((item) => getSkuLabelOnly(item.sku_id)),
      category: itemsToPrint.map(() => ticketType || "General"),
      barcodetype: itemsToPrint.map(() => "inventory"),
      quantity: itemsToPrint.map((item) => item.qty),
    };

    try {
      const response = await PrintLabelService.generateLabel(payload);
      PrintLabelService.openPdf(response);
    } catch (error) {
      toast.error("Failed to generate labels.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[850px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
        {!showConfirm ? (
          /* --- REGULAR EDITING VIEW --- */
          <>
            <DialogTitle className="text-2xl font-semibold text-gray-900 dark:text-white mb-6 flex items-center gap-2">
              {dialogTitle}
              {isLocked && <Lock className="h-5 w-5 text-amber-500" />}
            </DialogTitle>
            {showBulkBin && (
              <div className="mb-5 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-900/10 flex items-center justify-between">
                <div className="flex items-center gap-5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                    Bulk Godown
                  </span>
                  <span className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Gujarat-Bulk
                  </span>
                </div>

                <span className="text-xs px-2 py-1 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-800/40 dark:text-blue-300 font-semibold">
                  Auto Assigned
                </span>
              </div>
            )}

            <div className="grid grid-cols-12 gap-4 text-sm font-semibold text-gray-500 dark:text-gray-400 border-b pb-3 mb-4 dark:border-gray-700">
              <div className="col-span-4">SKU / UOM</div>
              <div className="col-span-2 text-center">Assigned</div>
              <div className="col-span-3 text-center">Qty Completed</div>
              {(showBinField || showBulkBin) && (
                <div className="col-span-3 text-center">BIN</div>
              )}
            </div>

            <ScrollArea className="h-[400px] pr-2">
              {skuList.map((item, i) => (
                <div
                  key={i}
                  className={cn(
                    "grid grid-cols-12 gap-4 items-center mb-3 p-3 rounded-xl border transition-all bg-gray-50/80 border-gray-200 dark:bg-gray-800/40 dark:border-gray-700",
                    isLocked && "opacity-75 bg-gray-100 dark:bg-gray-900",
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
                      disabled={isLocked}
                      value={item.qty}
                      onChange={(e) => handleChange(i, "qty", e.target.value)}
                      className="text-center font-semibold rounded-lg shadow-sm bg-white dark:bg-gray-950 border-gray-300 dark:border-gray-700"
                    />
                  </div>
                  {(showBinField || showBulkBin) && (
                    <div className="col-span-3">
                      {showBulkBin ? (
                        // 🔒 BULK BIN — READ ONLY
                        <Input
                          value="SALEABLE"
                          disabled
                          readOnly
                          className="text-center font-bold uppercase rounded-lg bg-gray-100 dark:bg-gray-800 border-gray-300 cursor-not-allowed"
                        />
                      ) : (
                        // ✍️ INVENTORY / PRODUCTION BIN — EDITABLE
                        <Input
                          type="text"
                          disabled={isLocked}
                          value={item.bin ?? ""}
                          placeholder={
                            Number(item.qty) > 0 ? "BIN Required" : "BIN"
                          }
                          onChange={(e) => handleChange(i, "bin", e.target.value)}
                          className={cn(
                            "text-center rounded-lg shadow-sm uppercase bg-white dark:bg-gray-950 border-gray-300",
                            Number(item.qty) > 0 &&
                              (!item.bin || item.bin.trim() === "") &&
                              !isLocked &&
                              "border-red-400 bg-red-50/50",
                          )}
                        />
                      )}
                    </div>
                  )}
                </div>
              ))}
            </ScrollArea>

            {error && (
              <p
                className={cn(
                  "mt-4 text-sm font-medium p-2 rounded-md text-center",
                  isLocked
                    ? "text-amber-700 bg-amber-50"
                    : "text-red-500 bg-red-50",
                )}
              >
                {error}
              </p>
            )}

            <DialogFooter className="pt-6 gap-3">
              <Button variant="secondary" onClick={onClose} className="rounded-xl">
                {isLocked ? "Close" : "Cancel"}
              </Button>
              {isLocked && canPrint && (
                <Button
                  variant="outline"
                  onClick={handleManualPrint}
                  className="border-blue-600 text-blue-600 hover:bg-blue-50 rounded-xl flex items-center gap-2"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9V2h12v7"></path>
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                    <rect x="6" y="14" width="12" height="8"></rect>
                  </svg>
                  Reprint Labels
                </Button>
              )}
              {!isLocked && (
                <Button
                  onClick={handleSaveAttempt}
                  className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl px-8"
                >
                  {showBinField || showBulkBin ? "Review & Save" : "Save"}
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
            {showBulkBin && (
              <div className="mb-5 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-900/10 flex items-center justify-between">
                <div className="flex items-center gap-5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                    Bulk Godown
                  </span>
                  <span className="text-sm font-bold text-gray-900 dark:text-gray-100">
                    Gujarat-Bulk
                  </span>
                </div>

                <span className="text-xs px-2 py-1 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-800/40 dark:text-blue-300 font-semibold">
                  Auto Assigned
                </span>
              </div>
            )}
            {showBulkBin && (
              <div className="mb-6 text-sm text-gray-700 dark:text-gray-300">
                <span className="font-semibold">BIN Location:</span>{" "}
                <span className="font-bold uppercase text-gray-900 dark:text-white">
                  SALEABLE
                </span>
              </div>
            )}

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
                disabled={isSubmitting}
                className="bg-red-600 hover:bg-red-700 text-white rounded-xl px-10 shadow-lg"
              >
                {isSubmitting
                  ? "Saving..."
                  : ["Inventory", "Pendency", "Bulk"].includes(ticketType || "") ||
                      department === "Production"
                    ? "Confirm, Lock & Print"
                    : "Confirm & Lock Ticket"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
