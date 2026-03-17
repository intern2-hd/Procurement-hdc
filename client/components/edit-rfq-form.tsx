"use client";

import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { User } from "@/middleware/models/User";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Check, Eye, Minus, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  convertDateFormat,
  convertDBDateFormat,
} from "@/middleware/functions/dataUpdate";
import { differenceInDays } from "date-fns";
import { RFQService } from "@/middleware/services/procurement/RFQService";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "./ui/form";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { DatePicker } from "./ui/date-picker";
import { MultiSelect } from "./ui/multi-select";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { InventoryInfo } from "./ui/inventory-info";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { SkuVendorRFQBifurcation } from "@/middleware/models/procurement/SkuVendorRFQBifurcation.ts";
import { DeleteConfirmationDialog } from "./ui/confirm-delete";
import { SkuRFQBifurcationService } from "@/middleware/services/procurement/SkuRFQBifurcationService";
import { SkuVendorRFQBifurcationService } from "@/middleware/services/procurement/SkuVendorRFQBifurcationService";
import { FaSpinner } from "react-icons/fa";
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
        sku_suggested: z.string().min(1, "SKU is required"),
        uom_suggested: z.string().min(1, "UOM is required"),
        rate_suggested: z.coerce
          .number()
          .min(0.01, "Rate is required and must be positive"),
        qty_suggested: z.coerce
          .number()
          .min(0.01, "Quantity is required and must be positive"),
        delivery_date_suggested: z
          .date({
            required_error: "Delivery Date is required",
            invalid_type_error: "Please select a valid date",
          })
          .optional(),
        payment_terms_suggested: z.string().min(1, "Payment Terms is required"),
        sku_vendor_bifurcation: z.array(
          z.object({
            vendor_id: z.coerce.number(),
            rate: z.coerce.number().optional(),
            qty: z.coerce.number().optional(),
            delivery_date: z.date().optional(),
            payment_terms: z.string().optional(),
          }),
        ),
      }),
    )
    .min(1, "At least one row is required"),
});

interface EditRFQProps {
  rfqData: any;
  allVendors: Array<User>;
  allOwners: Array<User>;
  allSkus: Array<Product>;
  allInventory: Array<Inventory>;
  userRole: number | undefined;
  skuRfqBifurcation: Array<any>;
  skuVendorRfqBifurcation: Array<SkuVendorRFQBifurcation>;
}

type rfqForm = z.infer<typeof rfqFormSchema>;

export default function EditRFQForm({
  rfqData,
  allVendors,
  allOwners,
  allSkus,
  allInventory,
  userRole,
  skuRfqBifurcation,
  skuVendorRfqBifurcation,
}: EditRFQProps) {
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditable, setIsEditable] = useState(false);
  const [updatedRfqData, setUpdatedRfqData] = useState(rfqData);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [updatedSkuRfqBifurcation, setUpdatedSkuRfqBifurfation] =
    useState(skuRfqBifurcation);
  const [updatedSkuVendorRfqBifurcation, setUpdatedSkuVendorRfqBifurcation] =
    useState(skuVendorRfqBifurcation);

  // Helper for default form state
  const defaultSkuItem = useMemo(
    () => ({
      sku_suggested: "",
      uom_suggested: "",
      rate_suggested: 0,
      qty_suggested: 0,
      delivery_date_suggested: undefined,
      payment_terms_suggested: "",
      sku_vendor_bifurcation: updatedRfqData.vendor_code
        .split(",")
        .map((item: string) => ({ vendor_id: item })),
    }),
    [updatedRfqData.vendor_code],
  );

  // Default Form State
  const initialDefaultFormState = useMemo(
    () => ({
      due_date: new Date(updatedRfqData.due_date),
      vendor_code: updatedRfqData.vendor_code,
      sku_bifurcation: updatedSkuRfqBifurcation.length
        ? updatedSkuRfqBifurcation.map((item) => ({
            ...defaultSkuItem,
            ...item,
            delivery_date_suggested: new Date(item.delivery_date_suggested),
            sku_vendor_bifurcation: updatedRfqData.vendor_code
              .split(",")
              .map((vendorItem: string) => {
                const requiredSkuVendorBifurcation = updatedSkuVendorRfqBifurcation
                  .filter(
                    (skuVendorItem: SkuVendorRFQBifurcation) =>
                      skuVendorItem.vendor_id == vendorItem,
                  )
                  .filter(
                    (skuVendorItem: SkuVendorRFQBifurcation) =>
                      skuVendorItem.skuid == item.skuid,
                  );
                return {
                  vendor_id: vendorItem,
                  rate: requiredSkuVendorBifurcation[0]?.rate ?? undefined,
                  qty: requiredSkuVendorBifurcation[0]?.qty ?? undefined,
                  delivery_date: requiredSkuVendorBifurcation[0]?.delivery_date
                    ? new Date(requiredSkuVendorBifurcation[0]?.delivery_date)
                    : undefined,
                  payment_terms:
                    requiredSkuVendorBifurcation[0]?.payment_terms ?? undefined,
                };
              }),
          }))
        : [{ ...defaultSkuItem }],
    }),
    [updatedRfqData, updatedSkuRfqBifurcation, updatedSkuVendorRfqBifurcation],
  );

  // Form Definition
  const form = useForm<rfqForm>({
    resolver: zodResolver(rfqFormSchema),
    defaultValues: initialDefaultFormState,
  });

  // Use Effect to update form data when changes are saved
  useEffect(() => {
    form.reset(initialDefaultFormState);
  }, [initialDefaultFormState, form.reset]);

  // Field Array for SKU Bifurcation
  const { fields: fieldsSku, insert: insertSku } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  // Create lookup maps
  const ownerMap = Object.fromEntries(
    allOwners.map((u: { id: any; email: string }) => [
      u.id,
      u.email.split("@")[0].split(".")[0].toLowerCase(),
    ]),
  );
  const skuMap = Object.fromEntries(
    allSkus.map((s) => [s.id, { sku: s.sku, unit_of_measure: s.unit_of_measure }]),
  );

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: rfqForm) {
    // Set Submitting True
    setIsSubmitting(true);

    const dataToSend = {
      ...values,
      id: updatedRfqData.id,
      due_date: convertDBDateFormat(values.due_date),
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        rate_suggested: Number(sku.rate_suggested.toFixed(2)),
        delivery_date_suggested: sku.delivery_date_suggested
          ? convertDBDateFormat(sku.delivery_date_suggested)
          : undefined,
        sku_vendor_bifurcation: sku.sku_vendor_bifurcation.map((sku_vendor) => ({
          ...sku_vendor,
          rate: sku_vendor.rate ? Number(sku_vendor.rate?.toFixed(2)) : undefined,
          delivery_date: sku_vendor?.delivery_date
            ? convertDBDateFormat(sku_vendor.delivery_date)
            : undefined,
        })),
      })),
    };
    console.log(dataToSend);

    try {
      const response = await RFQService.patchEditRFQ(dataToSend);
      console.log(response);

      // Update states based on edited data
      const skuRfqBifurcationRes = await SkuRFQBifurcationService.getByRFQ(
        updatedRfqData.id,
      );
      const skuVendorRfqBifurcationRes =
        await SkuVendorRFQBifurcationService.getByRFQ(updatedRfqData.id);
      console.log(skuVendorRfqBifurcationRes);

      const updatedRFQs = {
        ...response,
        owner_id: response.owner,
        owner: ownerMap[response.owner],
        created_at: convertDateFormat(convertDBDateFormat(response.created_at)),
      };
      const updatedSkuRfqBifurcation = skuRfqBifurcationRes.map((skuItem) => {
        return {
          ...skuItem,
          sku_suggested: skuMap[skuItem.skuid].sku,
          uom_suggested: skuMap[skuItem.skuid].unit_of_measure,
        };
      });

      setUpdatedRfqData(updatedRFQs);
      setUpdatedSkuRfqBifurfation(updatedSkuRfqBifurcation);
      setUpdatedSkuVendorRfqBifurcation(skuVendorRfqBifurcationRes);

      setIsSubmitting(false);
      setIsEditable(false);
      toast.success("RFQ Form submitted successfully!");
    } catch (err: any) {
      toast.error(err.message);
      setIsEditable(false);
      console.error("RFQ Edit Error: ", err);
    }
  }

  // Handle form errors and show toasts
  const onError = (errors: any) => {
    // Show toast only for the first error
    console.log(errors);
    const firstError = Object.entries(errors)[0];
    if (firstError) {
      const [field, error] = firstError as [string, any];
      toast.error(error.message || `${field} is required`);
    }
  };

  // Handle RFQ Delete and show toasts
  async function onDelete() {
    try {
      await RFQService.deleteRFQ(updatedRfqData.id);
      router.push("/procurement/rfqs");
      toast.success("RFQ Deleted Successfully!");
    } catch (error) {
      toast.error("Failed to delete RFQ");
      console.error("RFQ Delete error: ", error);
    }
  }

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
        form.register(`sku_bifurcation.${idx}.rate_suggested`);
        form.register(`sku_bifurcation.${idx}.qty_suggested`);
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

  // Vendor Lookup for fast access
  const vendorLookup = useMemo(
    () =>
      allVendors.reduce((acc: Record<string, any>, vendor: any) => {
        acc[vendor.id] = vendor.name;
        return acc;
      }, {}),
    [allVendors],
  );

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory],
  );

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit, onError)}
        className="space-y-8 m-4"
      >
        {/* Basic Action Buttons */}
        {isEditable && (userRole === 1 || userRole === 7) ? (
          <div className="flex justify-end gap-4 m-6 mb-8">
            <Button
              type="button"
              className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
              variant="outline"
              // Reset form to initial state and make it non editable
              onClick={() => {
                form.reset(initialDefaultFormState);
                setIsEditable(false);
              }}
            >
              <X className="w-4 h-4" />
              Cancel
            </Button>

            <Button
              type="submit"
              className="w-40 text-base gap-2 bg-green-600 hover:bg-green-700 text-white dark:bg-green-500 dark:hover:bg-green-600"
            >
              {isSubmitting ? (
                <>
                  <FaSpinner className="animate-spin mr-2" /> {/* spinner icon */}
                  Saving ...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Save
                </>
              )}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-4 m-6 mb-8">
            <Button
              type="button"
              className="w-40 text-base gap-2"
              variant="outline"
              onClick={() => setIsEditable(true)}
            >
              <Pencil className="w-4 h-4" />
              Edit
            </Button>

            {/* Delete Button and Confirm Dialog */}
            <DeleteConfirmationDialog
              open={deleteDialogOpen}
              onOpenChange={setDeleteDialogOpen}
              onConfirm={onDelete}
              itemName={`RFQ-${updatedRfqData.id}`}
              strict={true}
              confirmPhrase={`delete RFQ ${updatedRfqData.id} permanently`}
              className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
              variant="outline"
              size={undefined}
            />
          </div>
        )}

        {/* RFQ Created Information */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full mt-6">
          {/* RFQ Owner */}
          <div className="w-full">RFQ Owner: {updatedRfqData.owner}</div>

          {/* RFQ Date */}
          <div className="w-full">RFQ Created: {updatedRfqData.created_at}</div>
        </div>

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
                    disabled={!isEditable}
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
                      const uniqueValues = new Set(
                        selectedOptions.map((option) => option.value.toString()),
                      );

                      // Check if duplicates were removed and show a toast
                      if (uniqueValues.size < selectedOptions.length) {
                        toast.error("Vendor already selected.");
                      }

                      const commaSeparatedValues =
                        Array.from(uniqueValues).join(",");
                      field.onChange(commaSeparatedValues);
                      const previousVendorIdsString = field.value;

                      const prevVendorIds = previousVendorIdsString
                        ? previousVendorIdsString.split(",").map(Number)
                        : [];
                      const newVendorIds = commaSeparatedValues
                        ? commaSeparatedValues.split(",").map(Number)
                        : [];

                      const addedVendors = newVendorIds.filter(
                        (id) => !prevVendorIds.includes(id),
                      );
                      const removedVendors = prevVendorIds.filter(
                        (id) => !newVendorIds.includes(id),
                      );

                      const currentSkuBifurcation =
                        form.getValues("sku_bifurcation");

                      const updatedSkuBifurcation = currentSkuBifurcation.map(
                        (skuItem) => {
                          let newSkuVendorBifurcation =
                            skuItem.sku_vendor_bifurcation.filter(
                              (vendorBifurItem) =>
                                !removedVendors.includes(vendorBifurItem.vendor_id),
                            );

                          addedVendors.forEach((addedVendorId) => {
                            // Check if the vendor already exists for this SKU to avoid duplicates
                            if (
                              !newSkuVendorBifurcation.some(
                                (item) => item.vendor_id === addedVendorId,
                              )
                            ) {
                              newSkuVendorBifurcation.push({
                                vendor_id: addedVendorId,
                                rate: undefined,
                                qty: undefined,
                                delivery_date: undefined,
                                payment_terms: undefined,
                              });
                            }
                          });

                          // Sort by vendor_id for consistent order
                          newSkuVendorBifurcation.sort(
                            (a, b) => a.vendor_id - b.vendor_id,
                          );

                          return {
                            ...skuItem,
                            sku_vendor_bifurcation: newSkuVendorBifurcation,
                          };
                        },
                      );

                      form.setValue("sku_bifurcation", updatedSkuBifurcation, {
                        shouldValidate: true,
                        shouldDirty: true,
                      });
                    }}
                    placeholder="Select Vendors..."
                    disabled={!isEditable}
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
            <div key={field.id} className="border border-gray-400 rounded-lg ">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 items-end">
                {/* PR ID (Read Only) */}
                <div className="w-full">
                  <FormItem>
                    <FormLabel>PR ID</FormLabel>
                    <Input
                      value={updatedSkuRfqBifurcation[index]?.prid ?? ""}
                      readOnly
                      disabled
                    />
                  </FormItem>
                </div>
                {/* SKU */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.sku_suggested`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">
                          SKU (HDC Suggested)
                        </FormLabel>
                        <OptimizedCombobox
                          options={skuOptions}
                          value={field.value}
                          placeholder="Type at least 3 characters to search SKU"
                          disabled={true}
                          minSearchChars={3}
                          // Update UOM when SKU is selected
                          onChange={(selectedValue: string) => {
                            field.onChange(selectedValue);

                            // Find the selected SKU to get its UOM
                            const selectedSku = skuLookup[selectedValue];

                            // Update UOM
                            if (selectedSku) {
                              form.setValue(
                                `sku_bifurcation.${index}.uom_suggested`,
                                selectedSku.unit_of_measure,
                              );
                            } else {
                              form.setValue(
                                `sku_bifurcation.${index}.uom_suggested`,
                                "",
                              );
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
                    name={`sku_bifurcation.${index}.uom_suggested`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">UOM</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter UOM"
                            {...field}
                            readOnly
                            disabled={true}
                          />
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
                    name={`sku_bifurcation.${index}.rate_suggested`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">
                          Rate (HDC Suggested)
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Rate"
                            type="number"
                            step="any"
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                            }}
                            disabled={!isEditable}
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
                    name={`sku_bifurcation.${index}.qty_suggested`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">
                          Qty (HDC Suggested)
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Qty"
                            type="number"
                            step="any"
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                            }}
                            disabled={!isEditable}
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
                    name={`sku_bifurcation.${index}.delivery_date_suggested`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">
                          Delivery Date (HDC Suggested)
                        </FormLabel>
                        <DatePicker
                          value={field.value}
                          onChange={field.onChange}
                          placeholder="Select Delivery Date"
                          disabled={!isEditable}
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
                    name={`sku_bifurcation.${index}.payment_terms_suggested`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">
                          Payment Terms (HDC Suggested)
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Payment Terms"
                            {...field}
                            disabled={!isEditable}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Display Sku Image and Inventory Data */}
                {form.watch(`sku_bifurcation.${index}.sku_suggested`) &&
                  (() => {
                    const currentSku = form.watch(
                      `sku_bifurcation.${index}.sku_suggested`,
                    );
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
                                    inventoryData.total_value.toFixed(0),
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
                                    inventoryData.updated_at,
                                  );
                                  const daysAgo = differenceInDays(
                                    new Date(),
                                    updatedAt,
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

              {/* Vendor Quotes Data */}
              <h4 className="p-4 text-violet-700 dark:text-violet-400">
                All Vendor Quotes
              </h4>

              {/* Vendor Quotes for each SKU */}
              {field.sku_vendor_bifurcation.map(
                (vendorBifurItem: any, vendorIndex: Number) => (
                  <div
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 items-end"
                    key={vendorBifurItem.vendor_id}
                  >
                    {/* Vendor Name */}
                    <div className="w-full">
                      Vendor: {vendorLookup[vendorBifurItem.vendor_id]}
                    </div>

                    {/* Rate */}
                    <div className="w-full">
                      <FormField
                        control={form.control}
                        name={`sku_bifurcation.${index}.sku_vendor_bifurcation.${Number(
                          vendorIndex,
                        )}.rate`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Rate</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter Rate"
                                type="number"
                                step="any"
                                {...field}
                                onChange={(e) => {
                                  field.onChange(e);
                                }}
                                disabled={!isEditable}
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
                        name={`sku_bifurcation.${index}.sku_vendor_bifurcation.${Number(
                          vendorIndex,
                        )}.qty`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Qty</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter Qty"
                                type="number"
                                step="any"
                                {...field}
                                onChange={(e) => {
                                  field.onChange(e);
                                }}
                                disabled={!isEditable}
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
                        name={`sku_bifurcation.${index}.sku_vendor_bifurcation.${Number(
                          vendorIndex,
                        )}.delivery_date`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Delivery Date</FormLabel>
                            <DatePicker
                              value={field.value}
                              onChange={field.onChange}
                              placeholder="Select Delivery Date"
                              disabled={!isEditable}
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
                        name={`sku_bifurcation.${index}.sku_vendor_bifurcation.${Number(
                          vendorIndex,
                        )}.payment_terms`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Payment Terms</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter Payment Terms"
                                {...field}
                                disabled={!isEditable}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>
                ),
              )}
            </div>
          ))}
        </div>
      </form>
    </Form>
  );
}
