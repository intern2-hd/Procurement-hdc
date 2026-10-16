import { memo, useMemo } from "react";
import {
  FormLabel,
  FormItem,
  FormMessage,
  FormControl,
  FormField,
} from "./ui/form";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "./ui/select";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";
import { Minus, Plus, Eye } from "lucide-react";
import { UseFormReturn } from "react-hook-form";
import { Product } from "@/middleware";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { differenceInDays } from "date-fns";
import { InventoryInfo } from "./ui/inventory-info";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "./ui/carousel";
import { mrForm, getFilteredSkuOptions, AddMRProps } from "./add-mr-form"; // Import necessary types and logic
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { CachedImage } from "@/components/ui/cached-image";

// --- Component Props Definition ---
interface MrSkuBifurcationRowProps {
  index: number;
  form: UseFormReturn<mrForm>;
  skuLookup: Record<string, Product>;
  inventoryLookup: Record<string, Inventory>;
  pendingMRs: AddMRProps["pendingMRs"];
  prOptions: Array<{ label: string; value: string; disabled: boolean }>;
  getRfqOptions: (
    prid: number,
    currentIndex: number,
  ) => Array<{ label: string; value: string; disabled: boolean }>;
  defaultSkuItem: any;
  handleRemoveSku: (index: number) => void;
  insertSku: (index: number, value: any) => void;
  replaceSku: (value: any[]) => void;
  handlePrSelected: (prid: number) => void;
  calculateAmountBeforeTax: (index: number) => void;
  calculateAmountAfterTax: (index: number) => void;
  openDialogIndex: number | null;
  setOpenDialogIndex: (index: number | null) => void;
}

const getStockStatus = (product: any) => {
  const { available_stock, drr, max_stock, lead_time } = product;

  const avail = available_stock ?? 0;
  const drrVal = drr ?? 0;
  const maxVal = max_stock ?? 0;
  const ltVal = lead_time ?? 14;

  // ---------- LIQUIDATION ----------
  if (maxVal > 0 && avail > maxVal) {
    if (drrVal > 0) {
      const daysLeft = avail / drrVal;

      if (daysLeft > ltVal + 10) {
        return {
          label: "Liquidation",
          color: "bg-red-600 border-red-400",
        };
      }
    } else {
      // DRR = 0 + over max = dead stock
      return {
        label: "Liquidation",
        color: "bg-red-600 border-red-400",
      };
    }
  }

  // ---------- LOW STOCK ----------
  if (drrVal > 0) {
    const daysLeft = avail / drrVal;

    if (daysLeft <= ltVal + 3) {
      return {
        label: "Low Stock",
        color: "bg-orange-500 border-orange-400",
      };
    }
  }

  return null;
};

// --- The Memoized Row Component ---
const MrSkuBifurcationRowComponent = ({
  index,
  form,
  skuLookup,
  inventoryLookup,
  pendingMRs,
  prOptions,
  getRfqOptions,
  defaultSkuItem,
  handleRemoveSku,
  insertSku,
  replaceSku,
  handlePrSelected,
  calculateAmountBeforeTax,
  calculateAmountAfterTax,
  openDialogIndex,
  setOpenDialogIndex,
}: MrSkuBifurcationRowProps) => {
  // 1. Watch necessary fields for this row
  const currentPrId = form.watch(`sku_bifurcation.${index}.prid`);
  const currentRfqId = form.watch(`sku_bifurcation.${index}.rfqid`);
  const currentSkuCode = form.watch(`sku_bifurcation.${index}.sku`); // SKU code string for display/lookup
  const formFields = form.getValues("sku_bifurcation");
  const currentLineItemId = form.watch(`sku_bifurcation.${index}.pr_line_item_id`);

  // 2. Memoize filtered SKU options (runs only when PR/RFQ changes)
  const filteredSkuOptions = useMemo(() => {
    if (!currentPrId || !currentRfqId) return [];
    return getFilteredSkuOptions(
      currentPrId,
      currentRfqId,
      index,
      pendingMRs,
      form.watch,
      formFields,
    );
  }, [currentPrId, currentRfqId, index, pendingMRs, formFields]);
  const selectedSkuData = useMemo(() => {
    if (!currentPrId || !currentLineItemId) return null;
    const pr = pendingMRs.find((p) => p.prid === currentPrId);
    return pr?.skus.find((s) => s.id === Number(currentLineItemId));
  }, [currentPrId, currentLineItemId, pendingMRs]);

  // 3. Data lookups for Inventory/Images rely only on the SKU code
  const inventoryData = inventoryLookup[currentSkuCode];
  const imageData = skuLookup[currentSkuCode]?.image_url ?? "";
  const imageUrls = imageData.split(",").filter(Boolean);

  return (
    <div
      // key={form.getValues(`sku_bifurcation.${index}.pr_line_item_id`) ?? index} // Use unique ID in key if available
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 p-4 border border-gray-400 rounded-lg items-end"
    >
      {/* 1. PR ID */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.prid`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>PR ID</FormLabel>
              <Select
                value={field.value ? String(field.value) : ""}
                onValueChange={(val) => {
                  const prId = Number(val);
                  field.onChange(prId);

                  const currentRows = form.getValues("sku_bifurcation");
                  const selectedPr = pendingMRs.find((pr) => pr.prid === prId);

                  // Always auto-fill header fields from this PR
                  handlePrSelected(prId);

                  if (!selectedPr || selectedPr.skus.length === 0) {
                    const reset = currentRows.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            prid: prId,
                            rfqid: undefined,
                            pr_line_item_id: undefined,
                            sku: "",
                            qty: 0,
                            uom: "",
                            rate: 0,
                            remarks: "",
                          }
                        : row,
                    );
                    form.setValue("sku_bifurcation", reset as any, {
                      shouldValidate: false,
                    });
                    return;
                  }

                  // Find line item IDs already used in OTHER rows
                  const usedLineItemIds = new Set(
                    currentRows
                      .filter((_, i) => i !== index)
                      .map((r) => r.pr_line_item_id)
                      .filter(Boolean),
                  );

                  const availableSkus = selectedPr.skus.filter(
                    (item) => !usedLineItemIds.has(item.id),
                  );

                  if (availableSkus.length === 0) {
                    const reset = currentRows.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            prid: prId,
                            rfqid: undefined,
                            pr_line_item_id: undefined,
                            sku: "",
                            qty: 0,
                            uom: "",
                            rate: 0,
                            remarks: "",
                          }
                        : row,
                    );
                    form.setValue("sku_bifurcation", reset as any, {
                      shouldValidate: false,
                    });
                    return;
                  }

                  // Build all new rows — one per available SKU
                  const newRows = availableSkus.map((item) => {
                    const skuData = skuLookup[item.sku];
                    return {
                      prid: prId,
                      rfqid: item.rfqid,
                      pr_line_item_id: item.id,
                      sku: item.sku,
                      uom: skuData?.unit_of_measure ?? "",
                      rate: item.rate ?? 0,
                      qty: item.qty,
                      amount_before_tax: (item.rate ?? 0) * item.qty,
                      tax: -1,
                      amount_after_tax: (item.rate ?? 0) * item.qty,
                      comparative_statement: "N/A",
                      remarks: item.remarks ?? "",
                    };
                  });

                  // Atomically replace the entire array — deduplicate by id for safety
                  const seenIds = new Set<number>();
                  const deduped = newRows.filter((r) => {
                    if (seenIds.has(r.pr_line_item_id)) return false;
                    seenIds.add(r.pr_line_item_id);
                    return true;
                  });

                  const updatedRows = [
                    ...currentRows.slice(0, index),
                    ...deduped,
                    ...currentRows.slice(index + 1),
                  ];
                  replaceSku(updatedRows);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select PR ID" />
                </SelectTrigger>
                <SelectContent className="max-h-60 overflow-y-auto">
                  {prOptions.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      disabled={opt.disabled}
                    >
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 2. RFQ ID */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.rfqid`}
          render={({ field }) => {
            const rfqOptions = getRfqOptions(currentPrId, index);

            return (
              <FormItem>
                <FormLabel>RFQ ID</FormLabel>
                <Select
                  value={field.value ? String(field.value) : ""}
                  disabled={!currentPrId || rfqOptions.length === 0}
                  onValueChange={(val) => {
                    field.onChange(Number(val));
                    // Reset dependent fields on RFQ ID change
                    form.setValue(
                      `sku_bifurcation.${index}.pr_line_item_id`,
                      undefined,
                    ); // CRITICAL RESET
                    form.setValue(`sku_bifurcation.${index}.sku`, "");
                    form.setValue(`sku_bifurcation.${index}.qty`, 0);
                    form.setValue(`sku_bifurcation.${index}.uom`, "");
                    form.setValue(`sku_bifurcation.${index}.remarks`, "");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select RFQ ID" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60 overflow-y-auto">
                    {rfqOptions.map((opt) => (
                      <SelectItem
                        key={opt.value}
                        value={opt.value}
                        disabled={opt.disabled}
                      >
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            );
          }}
        />
      </div>

      {/* 3. SKU Dropdown (Controls the Unique ID, sets SKU string) */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.pr_line_item_id`} // CRITICAL: Controls unique ID
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">SKU</FormLabel>
              <Select
                value={field.value ? String(field.value) : ""}
                disabled={
                  !currentPrId || !currentRfqId || filteredSkuOptions.length === 0
                }
                onValueChange={(selectedIdString: string) => {
                  field.onChange(Number(selectedIdString)); // 1. Update unique ID field

                  const selectedId = Number(selectedIdString);
                  // Find the selected PR Line Item using the unique ID
                  const selectedPr = pendingMRs.find((p) => p.prid === currentPrId);
                  const selectedPrItem = selectedPr?.skus.find(
                    (s) => s.id === selectedId,
                  );

                  const skuCode = selectedPrItem?.sku ?? "";
                  const selectedSku = skuLookup[skuCode];

                  // 2. Update the 'sku' string field (needed by the backend for skuid lookup)
                  form.setValue(`sku_bifurcation.${index}.sku`, skuCode);

                  // 3. Update UOM
                  form.setValue(
                    `sku_bifurcation.${index}.uom`,
                    selectedSku?.unit_of_measure ?? "",
                  );

                  // 4. Update QTY
                  form.setValue(
                    `sku_bifurcation.${index}.qty`,
                    selectedPrItem?.qty ?? 0,
                  );

                  // 5. Update Remarks
                  form.setValue(
                    `sku_bifurcation.${index}.remarks`,
                    selectedPrItem?.remarks ?? "",
                  );

                  // 6. Trigger calculations
                  calculateAmountBeforeTax(index);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select SKU" />
                </SelectTrigger>
                <SelectContent>
                  {filteredSkuOptions.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      disabled={opt.disabled}
                    >
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        {selectedSkuData && (
          <div className="flex flex-col gap-y-1 mt-1.5 ml-1">
            {(() => {
              const product = skuLookup[currentSkuCode];
              if (product?.name) {
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 line-clamp-1 cursor-help">
                        {product.name}
                      </p>
                    </TooltipTrigger>
                    <TooltipContent
                      side="bottom"
                      className="max-w-[300px] break-words"
                    >
                      <p>{product.name}</p>
                    </TooltipContent>
                  </Tooltip>
                );
              }
              return null;
            })()}
            <div className="flex flex-wrap gap-1">
              {/* Stock Status Tag */}
              {(() => {
                const status = getStockStatus(selectedSkuData);
                return status ? (
                  <span
                    className={cn(
                      "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                      status.color,
                    )}
                  >
                    {status.label}
                  </span>
                ) : null;
              })()}

              {/* Utilization Tag */}
              {selectedSkuData.utilization_tag && (
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                    selectedSkuData.utilization_tag === "HIGH"
                      ? "bg-green-600 border-green-400"
                      : "bg-orange-500 border-orange-400",
                  )}
                >
                  U: {selectedSkuData.utilization_tag}
                </span>
              )}

              {/* Value Tag */}
              {selectedSkuData.value_tag && (
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                    selectedSkuData.value_tag === "HIGH"
                      ? "bg-green-600 border-green-500"
                      : "bg-orange-500 border-orange-400",
                  )}
                >
                  V: {selectedSkuData.value_tag}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. UOM */}
      {/* ... UOM Field remains the same, using current form.watch value ... */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.uom`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">UOM</FormLabel>
              <FormControl>
                <Input placeholder="Enter UOM" {...field} readOnly />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 5. Rate */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.rate`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Rate</FormLabel>
              <FormControl>
                <Input
                  placeholder="Enter Rate"
                  type="number"
                  step="any"
                  {...field}
                  onChange={(e) => {
                    field.onChange(e);
                    calculateAmountBeforeTax(index);
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 6. Qty */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.qty`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Qty</FormLabel>
              <FormControl>
                <Input
                  placeholder="Enter Qty"
                  type="number"
                  step="any"
                  {...field}
                  onChange={(e) => {
                    field.onChange(e);
                    calculateAmountBeforeTax(index);
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 7. Amount Before Tax */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.amount_before_tax`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Amount Before Tax</FormLabel>
              <FormControl>
                <Input
                  placeholder="Amount Before Tax"
                  type="number"
                  step="any"
                  readOnly
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 8. Tax on SKU (using Select instead of Combobox for performance/simplicity) */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.tax`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Tax</FormLabel>
              <Select
                value={field.value === -1 ? "" : String(field.value)}
                onValueChange={(val) => {
                  field.onChange(Number(val));
                  calculateAmountAfterTax(index);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Tax" />
                </SelectTrigger>
                <SelectContent>
                  {[
                    { label: "0%", value: "0" },
                    { label: "3%", value: "3" },
                    { label: "5%", value: "5" },
                    { label: "12%", value: "12" },
                    { label: "18%", value: "18" },
                    { label: "28%", value: "28" },
                  ].map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 9. Amount After Tax */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.amount_after_tax`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Amount After Tax</FormLabel>
              <FormControl>
                <Input
                  placeholder="Amount After Tax"
                  type="number"
                  step="any"
                  readOnly
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* Comparative Statement */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.comparative_statement`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Comparision Study</FormLabel>
              <FormControl>
                <Input placeholder="Enter Comparision Study" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* Remarks */}
      <div className="w-full col-span-1 md:col-span-2 lg:col-span-4">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.remarks`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Remarks</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Remarks from PR / notes"
                  rows={3}
                  className="min-h-[72px] resize-y text-xs font-normal"
                  {...field}
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* Action Buttons */}
      <div className="flex gap-2 pb-1 lg:col-span-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => insertSku(index + 1, defaultSkuItem)}
          className="flex items-center justify-center p-2"
        >
          <Plus className="h-4 w-4" />
        </Button>
        {form.getValues("sku_bifurcation").length > 1 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleRemoveSku(index)}
            disabled={false}
            className="flex items-center justify-center p-2"
          >
            <Minus className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* INVENTORY / IMAGE DISPLAY (Uses currentSkuCode) */}
      {currentSkuCode && (
        <>
          {inventoryData ? (
            <>
              <div
                className="flex flex-col gap-1 rounded-md px-3 py-2 font-medium
                bg-yellow-200 text-yellow-900
                dark:bg-yellow-300/10 dark:text-yellow-300 shadow-sm"
              >
                <div className="flex items-center gap-2 font-medium">
                  <span>
                    Inventory: {inventoryData.total_quantity} (₹
                    {Number(inventoryData.total_value.toFixed(0)).toLocaleString(
                      "en-IN",
                    )}
                    )
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    type="button"
                    onClick={() => setOpenDialogIndex(index)}
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                </div>
                <span className="text-[15px] text-yellow-800 dark:text-yellow-400">
                  Updated:{" "}
                  {(() => {
                    const updatedAt = new Date(inventoryData.updated_at);
                    const daysAgo = differenceInDays(new Date(), updatedAt);
                    return daysAgo === 0
                      ? "Today"
                      : `${daysAgo} day${daysAgo > 1 ? "s" : ""} ago`;
                  })()}
                </span>
              </div>

              <InventoryInfo
                isOpen={openDialogIndex === index}
                data={inventoryData}
                onClose={() => setOpenDialogIndex(null)}
              />
            </>
          ) : (
            <div
              className="rounded-md px-3 py-2 font-medium
            bg-yellow-200 text-yellow-900
            dark:bg-yellow-300/10 dark:text-yellow-300 shadow-sm"
            >
              No Inventory Data
            </div>
          )}

          <div className="w-full lg:w-[350px] space-y-2">
            {imageUrls.length > 0 ? (
              <div className="relative w-full rounded-md overflow-hidden">
                <Carousel className="w-full">
                  <CarouselContent>
                    {imageUrls.map((url: string, i: number) => (
                      <CarouselItem
                        key={`${url}-${i}`}
                        className="flex justify-center overflow-hidden rounded-md"
                      >
                        <CachedImage
                          src={url}
                          alt={`Product image ${i + 1}`}
                          className="w-full h-full max-h-36 object-contain"
                          skeletonClassName="w-full max-h-36"
                        />
                      </CarouselItem>
                    ))}
                  </CarouselContent>
                  {imageUrls.length > 1 && (
                    <>
                      <CarouselPrevious className="absolute top-1/2 left-0 transform -translate-y-1/2 z-10" />
                      <CarouselNext className="absolute top-1/2 right-0 transform -translate-y-1/2 z-10" />
                    </>
                  )}
                </Carousel>
              </div>
            ) : (
              <div className="flex items-center justify-center h-36 bg-muted rounded-md">
                <p className="text-muted-foreground">No images available</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export const MrSkuBifurcationRow = memo(MrSkuBifurcationRowComponent);
