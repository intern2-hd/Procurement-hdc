"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DollarSign, Package, ShoppingCart, Truck, Loader2, Plus, Trash2 } from "lucide-react";
import type { Product } from "@/middleware";
import { OptimizedCombobox } from "@/components/ui/optimized-combobox";

interface ExportSkuItem {
  sku_id: number;
  qty: number;
  price: number;
}

interface ExportSkuPriceDialogProps {
  open: boolean;
  onClose: () => void;
  allSkus: Product[];
  /** SKU items from the SkuQtyEditor save (sku_id + qty) */
  skuItems: { sku_id: number; qty: number }[];
  /** Pre-fetched export items with existing prices from the database */
  existingItems?: { sku_id: number; qty: number; price: number }[];
  /** Pre-fetched courier charges from the database */
  existingCourierCharges?: number;
  currency?: string;
  isLoading?: boolean;
  onSave: (items: ExportSkuItem[], courierCharges: number) => Promise<boolean>;
}

const getCurrencySymbol = (curr?: string) => {
  if (!curr) return "$";
  const c = curr.toUpperCase().trim();
  if (c === "USD" || c === "$") return "$";
  if (c === "EUR" || c === "€") return "€";
  if (c === "GBP" || c === "£") return "£";
  if (c === "INR" || c === "₹") return "₹";
  return curr;
};

export default function ExportSkuPriceDialog({
  open,
  onClose,
  allSkus,
  skuItems,
  existingItems = [],
  existingCourierCharges = 0,
  currency = "$",
  isLoading = false,
  onSave,
}: ExportSkuPriceDialogProps) {
  const currencySymbol = getCurrencySymbol(currency);
  const [items, setItems] = useState<ExportSkuItem[]>([]);
  const [courierCharges, setCourierCharges] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  // Sync with incoming data — merge skuItems with existing prices
  useEffect(() => {
    if (open && skuItems.length > 0) {
      // Build a price lookup map from existing items
      const priceMap = new Map<number, number>();
      existingItems.forEach((item) => {
        if (item.sku_id) {
          priceMap.set(item.sku_id, item.price || 0);
        }
      });

      setItems(
        skuItems.map((s) => ({
          sku_id: s.sku_id,
          qty: s.qty,
          price: priceMap.get(s.sku_id) ?? 0, // Pre-fill from existing data
        }))
      );

      setCourierCharges(existingCourierCharges || 0);
    }
  }, [open, skuItems, existingItems, existingCourierCharges]);

  const skuOptions = useMemo(() =>
    allSkus.map(p => ({ label: p.sku, value: String(p.id) })),
    [allSkus]
  );

  const getSkuLabel = (id: number) => {
    const sku = allSkus.find((s) => s.id === id);
    return sku
      ? `${sku.sku}${sku.unit_of_measure ? ` (${sku.unit_of_measure})` : ""}`
      : `SKU #${id}`;
  };

  const handleAddRow = () => {
    setItems((prev) => [...prev, { sku_id: 0, qty: 1, price: 0 }]);
  };

  const handleRemoveRow = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, field: keyof ExportSkuItem, value: number) => {
    setItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const itemsTotal = useMemo(() => {
    return items.reduce((sum, item) => sum + item.qty * item.price, 0);
  }, [items]);

  const grandTotal = useMemo(() => {
    return itemsTotal + (courierCharges || 0);
  }, [itemsTotal, courierCharges]);

  const totalQty = useMemo(() => {
    return items.reduce((sum, item) => sum + item.qty, 0);
  }, [items]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const success = await onSave(items, courierCharges);
      if (success) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-white text-gray-900 dark:bg-gray-900 dark:text-white max-w-2xl">
        <DialogTitle className="flex items-center gap-2 text-lg font-bold">
          <div className="p-2 bg-orange-100 dark:bg-orange-900/30 rounded-lg">
            <DollarSign className="w-5 h-5 text-orange-600 dark:text-orange-400" />
          </div>
          Set Prices for Export SKUs
        </DialogTitle>
        <DialogDescription className="text-sm text-gray-500 dark:text-gray-400">
          Enter the price per unit for each SKU and courier charges. This will be used for the export order invoice.
        </DialogDescription>

        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
            <span className="text-sm text-gray-400">Loading existing prices...</span>
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-3 max-h-[45vh] overflow-y-auto pr-1">
              {/* Header Row */}
              <div className="grid grid-cols-12 gap-3 px-3 py-2 text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-100 dark:border-gray-800">
                <div className="col-span-5">SKU</div>
                <div className="col-span-2 text-center">Qty</div>
                <div className="col-span-2 text-center">Price ({currencySymbol})</div>
                <div className="col-span-2 text-right">Total</div>
                <div className="col-span-1 text-center"></div>
              </div>

              {items.map((item, index) => {
                const product = allSkus.find((s) => s.id === item.sku_id);
                const rowTotal = (item.qty * item.price).toFixed(2);

                return (
                  <div
                    key={index}
                    className="grid grid-cols-12 gap-3 items-center bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl border border-gray-100 dark:border-gray-700 hover:border-orange-200 dark:hover:border-orange-800 transition-colors"
                  >
                    {/* SKU Info */}
                    <div className="col-span-5 flex items-center gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <OptimizedCombobox
                          options={skuOptions}
                          value={item.sku_id ? String(item.sku_id) : ""}
                          onChange={(val) => updateItem(index, "sku_id", Number(val))}
                          placeholder="Type SKU to search..."
                          minSearchChars={1}
                          maxResults={50}
                          searchDelay={200}
                          className="w-full text-xs h-9 bg-white dark:bg-gray-800"
                        />
                        {product?.name && (
                          <p className="text-[10px] text-gray-400 truncate mt-1 pl-1">
                            {product.name}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Qty */}
                    <div className="col-span-2">
                      <Input
                        type="number"
                        min={1}
                        value={item.qty === 0 ? "" : item.qty}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "") {
                            updateItem(index, "qty", 0);
                          } else {
                            updateItem(index, "qty", Number(val));
                          }
                        }}
                        className="text-center text-sm h-9 bg-white dark:bg-gray-800"
                      />
                    </div>

                    {/* Price */}
                    <div className="col-span-2">
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 pl-2 flex items-center text-gray-400 text-xs pointer-events-none">
                          {currencySymbol}
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          value={item.price === 0 ? "" : item.price}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "") {
                              updateItem(index, "price", 0);
                            } else {
                              updateItem(index, "price", Number(val));
                            }
                          }}
                          className="pl-6 text-sm h-9 bg-white dark:bg-gray-800"
                          placeholder="0.00"
                        />
                      </div>
                    </div>

                    {/* Row Total */}
                    <div className="col-span-2 text-right">
                      <span className="text-sm font-bold text-gray-900 dark:text-white">
                        {currencySymbol}{rowTotal}
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="col-span-1 flex justify-end">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20"
                        onClick={() => handleRemoveRow(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}

              {/* Add Row Button */}
              <div className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddRow}
                  className="w-full border-dashed border-gray-300 dark:border-gray-700 text-gray-500 hover:text-orange-600 hover:border-orange-300 hover:bg-orange-50 dark:hover:bg-orange-900/20 transition-all"
                >
                  <Plus className="w-4 h-4 mr-1" /> Add SKU
                </Button>
              </div>
            </div>

            {/* Courier Charges */}
            <div className="mt-4 p-4 bg-blue-50/50 dark:bg-blue-900/10 rounded-xl border border-blue-100 dark:border-blue-800">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex-shrink-0">
                  <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider mb-1">
                    Courier / Shipping Charges
                  </label>
                  <div className="relative max-w-[200px]">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400 text-sm pointer-events-none">
                      {currencySymbol}
                    </span>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={courierCharges === 0 ? "" : courierCharges}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCourierCharges(val === "" ? 0 : Number(val));
                      }}
                      className="pl-8 text-sm h-9 bg-white dark:bg-gray-800"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Summary */}
            <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="bg-orange-50/50 dark:bg-orange-900/10 p-4 rounded-xl border border-orange-100 dark:border-orange-800">
                <div className="flex justify-between text-xs text-gray-500 mb-1">
                  <span className="flex items-center gap-1">
                    <ShoppingCart className="w-3 h-3" />
                    Total Items:
                  </span>
                  <span className="font-semibold">{items.length} SKUs • {totalQty} units</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 mb-1">
                  <span>Items Subtotal:</span>
                  <span className="font-semibold">{currencySymbol}{itemsTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 mb-2">
                  <span className="flex items-center gap-1">
                    <Truck className="w-3 h-3" />
                    Courier Charges:
                  </span>
                  <span className="font-semibold">{currencySymbol}{(courierCharges || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-orange-700 dark:text-orange-400 border-t border-orange-100 dark:border-orange-800 pt-2 mt-2">
                  <span>GRAND TOTAL:</span>
                  <span>{currencySymbol}{grandTotal.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </>
        )}

        <DialogFooter className="mt-4 flex gap-2">
          <Button variant="outline" onClick={onClose}>
            Skip
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || isLoading}
            className="bg-orange-600 hover:bg-orange-700 text-white"
          >
            {saving ? "Saving..." : "Save Prices"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
