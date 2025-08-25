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

const rfqFormSchema = z.object({
  due_date: z.date({
    required_error: "RFQ Due Date is required",
    invalid_type_error: "Please select a valid date",
  }),
  vendor_code: z.string().min(1, "Vendor Code is required"),
  sku_bifurcation: z
    .array(
      z.object({
        sku: z.string().min(1, "SKU is required"),
        uom: z.string().min(1, "UOM is required"),
        rate: z.coerce.number().min(0.01, "Rate is required and must be positive"),
        qty: z.coerce.number().min(1, "Quantity is required and must be positive"),
        delivery_date: z
          .date({
            required_error: "Delivery Date is required",
            invalid_type_error: "Please select a valid date",
          })
          .optional(),
        payment_terms: z.string().min(1, "Payment Terms is required"),
      })
    )
    .min(1, "At least one row is required"),
});

interface AddRFQProps {
  allVendors: Array<User>;
  allSkus: Array<Product>;
  allInventory: Array<Inventory>;
}

type rfqForm = z.infer<typeof rfqFormSchema>;

export default function AddRFQForm({
  allVendors,
  allSkus,
  allInventory,
}: AddRFQProps) {
  // States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);

  // Helper for default form state
  const defaultSkuItem = {
    sku: "",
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
      })),
    };
    console.log(dataToSend);

    RFQService.postCreateRFQ(dataToSend).then((response) => {
      console.log(response);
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
    [allVendors]
  );

  // Sku Options
  const skuOptions = useMemo(
    () =>
      allSkus.map((sku: any) => ({
        label: sku.sku,
        value: sku.sku,
      })),
    [allSkus]
  );

  // Sku Lookup for fast access
  const skuLookup = useMemo(
    () =>
      allSkus.reduce((acc: Record<string, any>, sku: any) => {
        acc[sku.sku] = sku;
        return acc;
      }, {}),
    [allSkus]
  );

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory]
  );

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
                              field.value.split(",").includes(String(vendor.id))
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
                      const commaSeparatedValues = Array.from(uniqueValues).join(",");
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
          <h3 className="text-lg font-medium">SKU Bifurcation</h3>
          {fieldsSku.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
            >
              {/* SKU */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.sku`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">SKU</FormLabel>
                      <OptimizedCombobox
                        options={skuOptions}
                        value={field.value}
                        placeholder="Type at least 3 characters to search SKU"
                        minSearchChars={3}
                        // Update UOM when SKU is selected
                        onChange={(selectedValue: string) => {
                          field.onChange(selectedValue);

                          // Find the selected SKU to get its UOM
                          const selectedSku = skuLookup[selectedValue];

                          // Update UOM
                          if (selectedSku) {
                            form.setValue(
                              `sku_bifurcation.${index}.uom`,
                              selectedSku.unit_of_measure
                            );
                          } else {
                            form.setValue(`sku_bifurcation.${index}.uom`, "");
                          }
                        }}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* UOM */}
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

              {/* Rate */}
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
                          {...field}
                          onChange={(e) => {
                            field.onChange(e);
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Qty */}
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
                          {...field}
                          onChange={(e) => {
                            field.onChange(e);
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Delivery Date */}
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

              {/* Payment Terms */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.payment_terms`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">Payment Terms</FormLabel>
                      <FormControl>
                        <Input placeholder="Enter Payment Terms" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Action Buttons */}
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
                {fieldsSku.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      handleRemoveSku(index);
                    }}
                    disabled={isRemoving}
                    className="flex items-center justify-center p-2"
                  >
                    {isRemoving ? (
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
                    ) : (
                      <Minus className="h-4 w-4" />
                    )}
                  </Button>
                )}
              </div>

              {/* Display Sku Image and Inventory Data */}
              {form.watch(`sku_bifurcation.${index}.sku`) &&
                (() => {
                  const currentSku = form.watch(`sku_bifurcation.${index}.sku`);
                  const inventoryData = inventoryLookup[currentSku];
                  const imageData = skuLookup[currentSku]?.image_url ?? "";
                  const imageUrls = imageData.split(",").filter(Boolean);

                  return (
                    <>
                      {/* Inventory Section */}
                      {inventoryData ? (
                        <>
                          <div
                            className="flex flex-col gap-1 rounded-md px-3 py-2 font-medium 
                bg-yellow-200 text-yellow-900 
                dark:bg-yellow-300/10 dark:text-yellow-300 shadow-sm"
                          >
                            <div className="flex items-center gap-2">
                              <span>
                                Inventory: {inventoryData.total_quantity} (₹
                                {Number(
                                  inventoryData.total_value.toFixed(0)
                                ).toLocaleString("en-IN")}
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
                                const updatedAt = new Date(
                                  inventoryData.updated_at
                                );
                                const daysAgo = differenceInDays(
                                  new Date(),
                                  updatedAt
                                );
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

                      {/* Image Section */}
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
                                    <img
                                      src={url}
                                      alt={`Product image ${i + 1}`}
                                      className="w-full h-full max-h-36 object-contain"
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
                            <p className="text-muted-foreground">
                              No images available
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
            </div>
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
