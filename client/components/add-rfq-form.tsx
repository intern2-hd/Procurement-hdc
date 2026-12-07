"use client";

import { z } from "zod";
import { toast } from "sonner";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectLabel,
  SelectItem,
} from "./ui/select";
import { FaSpinner } from "react-icons/fa";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { User } from "@/middleware/models/User";
import { useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { DatePicker } from "./ui/date-picker";
import { MultiSelect } from "./ui/multi-select";
import { Button } from "./ui/button";
import { InventoryInfo } from "./ui/inventory-info";
import { Eye, Minus, Plus } from "lucide-react";
import { differenceInDays } from "date-fns";
import { Input } from "./ui/input";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { RFQService } from "@/middleware/services/procurement/RFQService";
import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { Product } from "@/middleware";
import { SkuBifurcationRow } from "./SkuBifurcationRow";
import {
  getClipboard,
  useClipboard,
  clearClipboard,
} from "@/lib/procurementClipboard";

const rfqFormSchema = z.object({
  due_date: z.date({
    required_error: "RFQ Due Date is required",
    invalid_type_error: "Please select a valid date",
  }),
  vendor_code: z.string().min(1, "Vendor Code is required"),
  sku_bifurcation: z
    .array(
      z.object({
        prid: z.coerce.number().optional(),
        sku: z.string().min(1, "SKU is required"),
        pr_line_item_id: z.coerce.number().optional(),
        uom: z.string().min(1, "UOM is required"),
        rate: z.coerce.number().min(0.01, "Rate is required and must be positive"),
        qty: z.coerce
          .number()
          .min(0.01, "Quantity is required and must be positive"),
        delivery_date: z
          .date({
            required_error: "Delivery Date is required",
            invalid_type_error: "Please select a valid date",
          })
          .optional(),
        payment_terms: z.string().optional().default(""),
      }),
    )
    .min(1, "At least one row is required"),
});

interface AddRFQProps {
  allVendors: Array<User>;
  allSkus: Array<Product>;
  allInventory: Array<Inventory>;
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
}

export type rfqForm = z.infer<typeof rfqFormSchema>;

export default function AddRFQForm({
  allVendors,
  allSkus,
  allInventory,
  pendingPRs,
}: AddRFQProps) {
  // States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);

  // Real-time clipboard hook
  const { clipboardExists, clipboardData } = useClipboard("rfq");

  // Helper for default form state
  const defaultSkuItem = {
    prid: undefined,
    sku: "",
    pr_line_item_id: undefined,
    uom: "",
    rate: 0,
    qty: 0,
    delivery_date: undefined,
    payment_terms: "",
  };

  // Default Form State
  const defaultFormState: Partial<rfqForm> = {
    due_date: undefined,
    vendor_code: "",
    sku_bifurcation: [defaultSkuItem],
  };

  // Form Definition
  const form = useForm<rfqForm>({
    resolver: zodResolver(rfqFormSchema),
    defaultValues: defaultFormState,
  });

  // Field Array for SKU Bifurcation
  const { fields: fieldsSku, insert: insertSku } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: rfqForm) {
    // Set Submitting True
    setIsSubmitting(true);

    const dataToSend = {
      ...values,
      due_date: convertDBDateFormat(values.due_date),
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        rate: Number(sku.rate.toFixed(2)),
        delivery_date: sku.delivery_date
          ? convertDBDateFormat(sku.delivery_date)
          : undefined,
        payment_terms: sku.payment_terms ?? "",
      })),
    };
    console.log(dataToSend);

    RFQService.postCreateRFQ(dataToSend).then((response) => {
      console.log(response);

      // Broadcast update so PR page can reactively update without a full reload
      const pr_line_item_ids = values.sku_bifurcation
        .filter((sku) => sku.pr_line_item_id)
        .map((sku) => sku.pr_line_item_id);

      if (pr_line_item_ids.length > 0) {
        localStorage.setItem(
          "procurement_updated",
          JSON.stringify({
            type: "rfq",
            prid: values.sku_bifurcation[0].prid,
            pr_line_item_ids,
            timestamp: Date.now(),
          }),
        );
      }

      router.push("/procurement/rfqs");
      toast.success("RFQ Form submitted successfully!");
      setIsSubmitting(false);
    });
  }

  // Handle form errors and show toasts
  const onError = (errors: any) => {
    // Show toast only for the first error
    const firstError = Object.entries(errors)[0];
    if (firstError) {
      const [field, error] = firstError as [string, any];
      toast.error(error.message || `${field} is required`);
    }
  };

  // Handle Smooth SKU Removal
  const handleRemoveSku = async (index: number) => {
    setIsRemoving(true);

    // Small delay to show submitting state
    await new Promise((resolve) => setTimeout(resolve, 150));

    const currentValues = form.getValues("sku_bifurcation");
    const newValues = currentValues.filter((_, i) => i !== index);

    // Use a more efficient update approach
    form.setValue("sku_bifurcation", newValues, {
      shouldValidate: false,
      shouldDirty: false,
    });

    // Minimal delay for re-registration
    requestAnimationFrame(() => {
      newValues.forEach((_, idx) => {
        form.register(`sku_bifurcation.${idx}.rate`);
        form.register(`sku_bifurcation.${idx}.qty`);
      });
      setIsRemoving(false);
    });
  };

  // Vendor Options
  const vendorOptions = useMemo(
    () =>
      allVendors.map((vendor: any) => ({
        label: vendor.name,
        value: vendor.id,
      })),
    [allVendors],
  );

  // Sku Options
  const skuOptions = useMemo(
    () =>
      allSkus.map((sku: any) => ({
        label: sku.sku,
        value: sku.sku,
      })),
    [allSkus],
  );

  // Sku Lookup for fast access
  const skuLookup = useMemo(
    () =>
      allSkus.reduce((acc: Record<string, any>, sku: any) => {
        acc[sku.sku] = sku;
        return acc;
      }, {}),
    [allSkus],
  );

  const getUsedSkuEntries = (bifurcation: rfqForm["sku_bifurcation"]) => {
    return bifurcation
      .filter((r) => r.prid && r.pr_line_item_id) // Filter by the new unique ID field
      .map((r) => ({
        prid: r.prid,
        id: r.pr_line_item_id, // Use the new field
      }));
  };

  const usedPrSkus = form.watch("sku_bifurcation").map((field) => ({
    prid: field.prid,
    id: field.pr_line_item_id, // Watch the new unique ID field
  }));

  // PR Options (constant list for the dropdown)
  const prOptions = useMemo(() => {
    // Use the watched values to get current used entries
    const used = getUsedSkuEntries(form.getValues("sku_bifurcation"));

    return pendingPRs.map((pr) => {
      const prSkusCount = pr.skus.length;

      // Count how many SKUs from this specific PR are used across all rows
      const usedCountForThisPr = used.filter((u) => u.prid === pr.prid).length;

      const isPrExhausted = usedCountForThisPr >= prSkusCount && prSkusCount > 0;

      return {
        label: String(pr.prid),
        value: String(pr.prid),
        disabled: isPrExhausted,
      };
    });
  }, [pendingPRs, usedPrSkus]);

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory],
  );

  if (!pendingPRs || pendingPRs.length === 0) {
    return (
      <p className="flex items-center justify-center text-sm text-red-600 font-medium">
        No pending RFQs available to create a new RFQ.
      </p>
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit, onError)}
        className="space-y-8 m-4"
      >
        {/* RFQ Basic Information Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-4 w-full">
          {/* Due Date */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="due_date"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">RFQ Due Date</FormLabel>
                  <DatePicker
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select RFQ Due Date"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Vendor Codes */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="vendor_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">Vendor Codes</FormLabel>
                  <MultiSelect
                    options={vendorOptions}
                    selected={
                      field.value
                        ? allVendors
                            .filter((vendor) =>
                              field.value.split(",").includes(String(vendor.id)),
                            )
                            .map((vendor) => ({
                              value: String(vendor.id),
                              label: vendor.name,
                            }))
                        : []
                    }
                    onChange={(selectedOptions) => {
                      // Convert the array of selected Option objects into a comma-separated string of their values
                      const uniqueValues = new Set();
                      const duplicateFound = selectedOptions.some((option) => {
                        const value = option.value.toString();
                        if (uniqueValues.has(value)) {
                          return true;
                        }
                        uniqueValues.add(value);
                        return false;
                      });

                      if (duplicateFound) {
                        toast.error("Vendor already selected.");
                      }
                      const commaSeparatedValues =
                        Array.from(uniqueValues).join(",");
                      field.onChange(commaSeparatedValues);
                    }}
                    placeholder="Select Vendors..."
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        {/* SKU Bifurcation Section */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h3 className="text-lg font-medium">SKU Bifurcation</h3>
            {clipboardExists && clipboardData && (
              <Button
                type="button"
                onClick={() => {
                  const clipboard = clipboardData;
                  if (!clipboard || clipboard.targetType !== "rfq") return;

                  const validItems = [];
                  const currentItems = form.getValues("sku_bifurcation") || [];

                  for (const item of clipboard.items) {
                    // Prevent duplicate pasting
                    if (
                      currentItems.some(
                        (ci) => ci.pr_line_item_id === item.pr_line_item_id,
                      )
                    ) {
                      continue;
                    }

                    const pr = pendingPRs.find(
                      (p) => p.prid === clipboard.sourcePrId,
                    );
                    const validPrItem = pr?.skus.find(
                      (s) => s.id === item.pr_line_item_id,
                    );

                    if (validPrItem) {
                      validItems.push({
                        prid: clipboard.sourcePrId,
                        pr_line_item_id: item.pr_line_item_id,
                        sku: validPrItem.sku,
                        uom: skuLookup[validPrItem.sku]?.unit_of_measure ?? "",
                        qty: validPrItem.qty,
                        rate: 0,
                        delivery_date: validPrItem.delivery_date
                          ? new Date(validPrItem.delivery_date)
                          : undefined,
                        payment_terms: "",
                      });
                    }
                  }

                  if (validItems.length > 0) {
                    let newItems = [];
                    if (
                      currentItems.length === 1 &&
                      (!currentItems[0].sku || currentItems[0].sku === "")
                    ) {
                      newItems = validItems;
                    } else {
                      newItems = [...currentItems, ...validItems];
                    }
                    form.setValue("sku_bifurcation", newItems, {
                      shouldValidate: true,
                    });
                    toast.success(
                      `Pasted ${validItems.length} items from PR ${clipboard.sourcePrId}`,
                    );
                  } else {
                    toast.error(
                      "No valid pending items found in clipboard. They may have already been processed.",
                    );
                  }

                  clearClipboard();
                }}
                className="bg-blue-600 hover:bg-blue-700 h-9"
              >
                Paste from PR {clipboardData?.sourcePrId}
              </Button>
            )}
          </div>

          {fieldsSku.map((field, index) => (
            <SkuBifurcationRow
              key={field.id}
              index={index}
              form={form} // Pass the form control
              skuLookup={skuLookup}
              inventoryLookup={inventoryLookup}
              pendingPRs={pendingPRs}
              prOptions={prOptions} // The memoized global options list
              defaultSkuItem={defaultSkuItem}
              handleRemoveSku={handleRemoveSku}
              insertSku={insertSku}
              openDialogIndex={openDialogIndex}
              setOpenDialogIndex={setOpenDialogIndex}
            />
          ))}
        </div>

        {/* Submit Button */}
        <div className="flex justify-center">
          <Button
            type="submit"
            className="w-60 h-70 text-lg"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <FaSpinner className="animate-spin mr-2" /> {/* spinner icon */}
                Submitting RFQ ...
              </>
            ) : (
              "Submit"
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
