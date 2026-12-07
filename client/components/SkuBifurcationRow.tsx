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
import { DatePicker } from "./ui/date-picker";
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
import { rfqForm } from "./add-rfq-form";
import { CachedImage } from "@/components/ui/cached-image";

// --- Component Props Definition ---
interface SkuBifurcationRowProps {
  index: number;
  form: UseFormReturn<rfqForm>;
  skuLookup: Record<string, Product>;
  inventoryLookup: Record<string, Inventory>;
  pendingPRs: Array<{
    prid: number;
    skus: Array<{
      id: number;
      skuid: number;
      sku: string;
      qty: number;
      delivery_date: string | null;
      remarks?: string | null;
    }>;
  }>;
  prOptions: Array<{ label: string; value: string; disabled: boolean }>;
  defaultSkuItem: any;
  handleRemoveSku: (index: number) => void;
  insertSku: (index: number, value: any) => void;
  openDialogIndex: number | null;
  setOpenDialogIndex: (index: number | null) => void;
}

// Inside SkuBifurcationRow.tsx:
const getFilteredSkuOptions = (
  prid: number | undefined,
  currentIndex: number,
  pendingPRs: SkuBifurcationRowProps["pendingPRs"],
  formWatch: UseFormReturn<rfqForm>["watch"],
  currentFormFields: rfqForm["sku_bifurcation"],
) => {
  if (!prid) return [];

  const selectedPr = pendingPRs.find((pr) => pr.prid === prid);
  if (!selectedPr) return [];

  // Get all used unique IDs across all rows for this PR
  const usedIds = currentFormFields
    .filter((r, i) => i !== currentIndex && r.prid === prid && r.pr_line_item_id) // Filter by the new field
    .map((r) => r.pr_line_item_id);

  // Get the current row's selected unique ID
  const currentRowId = formWatch(`sku_bifurcation.${currentIndex}.pr_line_item_id`);

  return selectedPr.skus.map((item) => ({
    label: `${item.sku} (${item.qty} Qty)`,
    value: String(item.id),
    disabled: usedIds.includes(item.id) && item.id !== currentRowId,
    skuCode: item.sku,
    qty: item.qty,
  }));
};

// --- The Memoized Row Component ---
const SkuBifurcationRowComponent = ({
  index,
  form,
  skuLookup,
  inventoryLookup,
  pendingPRs,
  prOptions,
  defaultSkuItem,
  handleRemoveSku,
  insertSku,
  openDialogIndex,
  setOpenDialogIndex,
}: SkuBifurcationRowProps) => {
  // Watch necessary fields for this row
  const currentPrId = form.watch(`sku_bifurcation.${index}.prid`);
  const currentSkuCode = form.watch(`sku_bifurcation.${index}.sku`);
  const currentLineItemId = form.watch(
    `sku_bifurcation.${index}.pr_line_item_id`,
  );
  const formFields = form.watch("sku_bifurcation"); // Dependency for cross-row usage check

  const selectedPrItem = useMemo(() => {
    if (!currentPrId || !currentLineItemId) return undefined;
    const selectedPr = pendingPRs.find((pr) => pr.prid === currentPrId);
    return selectedPr?.skus.find((s) => s.id === currentLineItemId);
  }, [currentPrId, currentLineItemId, pendingPRs]);

  const prRemarks = selectedPrItem?.remarks?.trim();

  // Find the currently selected PR line item details (SKU code, Qty, etc.)
  //   const selectedPr = pendingPRs.find(pr => pr.prid === currentPrId);
  //   const prLineItem = selectedPr?.skus.find(s => String(s.id) === currentLineItemId);
  //   const currentSkuCode = prLineItem?.sku ?? ""; // The actual SKU code (e.g., 'RMSM003')

  // Memoize filtered SKU options based on unique ID logic
  const filteredSkuOptions = useMemo(() => {
    return getFilteredSkuOptions(
      currentPrId,
      index,
      pendingPRs,
      form.watch,
      formFields,
    );
  }, [currentPrId, index, pendingPRs, formFields, form.watch]);

  // Data lookups for Inventory/Images use the actual SKU code
  const inventoryData = inventoryLookup[currentSkuCode];
  const imageData = skuLookup[currentSkuCode]?.image_url ?? "";
  const imageUrls = imageData.split(",").filter(Boolean);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-4 p-4 border border-gray-400 rounded-lg items-end">
      {/* 1. PR ID Dropdown */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.prid`}
          render={({ field }) => (
            <FormItem>
              {/* ... (PR ID Select component logic remains the same) */}
              <FormLabel>PR ID</FormLabel>
              <Select
                value={field.value ? String(field.value) : ""}
                onValueChange={(val) => {
                  const prId = Number(val);
                  field.onChange(prId);

                  const currentRows = form.getValues("sku_bifurcation");
                  const selectedPr = pendingPRs.find((pr) => pr.prid === prId);

                  if (!selectedPr || selectedPr.skus.length === 0) {
                    // Reset current row only
                    const reset = currentRows.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            prid: prId,
                            sku: "",
                            pr_line_item_id: undefined,
                            qty: 0,
                            uom: "",
                            delivery_date: undefined,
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
                            sku: "",
                            pr_line_item_id: undefined,
                            qty: 0,
                            uom: "",
                            delivery_date: undefined,
                          }
                        : row,
                    );
                    form.setValue("sku_bifurcation", reset as any, {
                      shouldValidate: false,
                    });
                    return;
                  }

                  // Build all new rows (one per available SKU from this PR)
                  const newRows = availableSkus.map((item) => {
                    const skuData = skuLookup[item.sku];
                    return {
                      prid: prId,
                      sku: item.sku,
                      pr_line_item_id: item.id,
                      uom: skuData?.unit_of_measure ?? "",
                      rate: 0,
                      qty: item.qty,
                      delivery_date: item.delivery_date
                        ? new Date(item.delivery_date)
                        : undefined,
                      payment_terms: "",
                    };
                  });

                  // Atomically replace current row + insert remaining — all in one setValue
                  const updatedRows = [
                    ...currentRows.slice(0, index), // rows before current
                    ...newRows, // first SKU replaces current row, rest are new
                    ...currentRows.slice(index + 1), // rows after current
                  ];
                  form.setValue("sku_bifurcation", updatedRows as any, {
                    shouldValidate: false,
                  });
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

      {/* 2. SKU Dropdown (Value is now the unique PR Line Item ID) */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.pr_line_item_id`} // CRITICAL: Control the new unique ID field
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">SKU</FormLabel>
              <Select
                value={field.value ? String(field.value) : ""} // The unique ID string
                onValueChange={(selectedIdString: string) => {
                  field.onChange(Number(selectedIdString)); // 1. Update unique ID field

                  const selectedId = Number(selectedIdString);
                  const selectedPr = pendingPRs.find(
                    (pr) => pr.prid === currentPrId,
                  );
                  const selectedPrItem = selectedPr?.skus.find(
                    (s) => s.id === selectedId,
                  );

                  // 2. Update the 'sku' string field (needed by the backend for skuid lookup)
                  const skuCode = selectedPrItem?.sku ?? "";
                  form.setValue(`sku_bifurcation.${index}.sku`, skuCode);

                  // Find the selected SKU to get its UOM
                  const selectedSku = skuLookup[skuCode];

                  // 3. Update UOM
                  if (selectedSku) {
                    form.setValue(
                      `sku_bifurcation.${index}.uom`,
                      selectedSku.unit_of_measure,
                    );
                  } else {
                    form.setValue(`sku_bifurcation.${index}.uom`, "");
                  }

                  // 4. Update QTY based on PR data
                  if (selectedPrItem) {
                    form.setValue(
                      `sku_bifurcation.${index}.qty`,
                      selectedPrItem.qty,
                    );
                  } else {
                    form.setValue(`sku_bifurcation.${index}.qty`, 0);
                  }
                }}
              >
                <SelectTrigger disabled={!currentPrId}>
                  <SelectValue placeholder="Select SKU" />
                </SelectTrigger>
                <SelectContent>
                  {filteredSkuOptions.map((opt) => (
                    // opt.value is the unique item ID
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

      {/* 3. UOM - Remains the same */}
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

      {/* 4. Rate - Remains the same */}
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
                  onChange={(e) => field.onChange(e.target.value)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 5. Qty - Remains the same */}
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
                  onChange={(e) => field.onChange(e.target.value)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 6. Delivery Date - Remains the same */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.delivery_date`}
          render={({ field }) => (
            <FormItem>
              <FormLabel className="required">Delivery Date</FormLabel>
              <DatePicker
                value={field.value}
                onChange={field.onChange}
                placeholder="Select Delivery Date"
              />
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* 7. Payment Terms - Remains the same */}
      <div className="w-full">
        <FormField
          control={form.control}
          name={`sku_bifurcation.${index}.payment_terms`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Payment Terms</FormLabel>
              <FormControl>
                <Input
                  placeholder="Enter Payment Terms"
                  {...field}
                  value={field.value ?? ""}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      {/* Action Buttons and Information Display (Logic copied from previous step) */}
      <div className="flex gap-2">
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

      {/* PR Remarks Reference (Read-only, not saved) */}
      {selectedPrItem && (
        <div className="col-span-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
            PR Remarks (Reference)
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed">
            {prRemarks || "No remarks in PR"}
          </p>
        </div>
      )}

      {/* Inventory and Image Info (Restructured for better layout) */}
      {currentSkuCode && (
        <div className="col-span-full grid grid-cols-2 gap-4 mt-2">
          {/* Inventory Section (uses currentSkuCode) */}
          {inventoryData ? (
            <div className="flex flex-col gap-1 rounded-md px-3 py-2 bg-yellow-200 text-yellow-900 dark:bg-yellow-300/10 dark:text-yellow-300 shadow-sm">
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

              <InventoryInfo
                isOpen={openDialogIndex === index}
                data={inventoryData}
                onClose={() => setOpenDialogIndex(null)}
              />
            </div>
          ) : (
            <div className="rounded-md px-3 py-2 font-medium bg-yellow-200 text-yellow-900 dark:bg-yellow-300/10 dark:text-yellow-300 shadow-sm">
              No Inventory Data
            </div>
          )}

          {/* Image Section (uses currentSkuCode) */}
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
        </div>
      )}
    </div>
  );
};

export const SkuBifurcationRow = memo(SkuBifurcationRowComponent);
