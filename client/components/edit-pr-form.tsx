import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { PR } from "@/middleware/models/procurement/PR";
import { SkuPRBifurcation } from "@/middleware/models/procurement/SkuPRBifurcation";
import { Product } from "@/middleware/models/product-master/Product";
import { User } from "@/middleware/models/User";
import { PRService } from "@/middleware/services/procurement/PRService";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { DatePicker } from "./ui/date-picker";
import Link from "next/link";
import { Check, Eye, Minus, Pencil, Plus, Trash2, X } from "lucide-react";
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
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { InventoryInfo } from "./ui/inventory-info";
import { DeleteConfirmationDialog } from "./ui/confirm-delete";
import { differenceInDays } from "date-fns";
import { FaSpinner } from "react-icons/fa";
import { Textarea } from "./ui/textarea";

import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService";
import { MR } from "@/middleware/models/procurement/MR";

import ImageBombingCarouselDialog from "./ui/ImageBombingCarouselDialog";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { Combobox } from "./ui/combobox";

import { ExtraChargesBifurcationService } from "@/middleware/services/procurement/ExtraChargesBifurcationService";

const prFormSchema = z.object({
  remarks: z.string().optional(),
  sku_bifurcation: z
    .array(
      z.object({
        sku: z.string().min(1, "SKU is required"),
        uom: z.string().min(1, "UOM is required"),
        qty: z.coerce.number().min(1, "Quantity is required and must be positive"),
        delivery_date: z.date({
          required_error: "PO Due Date is required",
          invalid_type_error: "Please select a valid date",
        }),
        remarks: z.string().min(1, "Remarks is required"),
        rfqid: z.coerce.number().optional(),
      }),
    )
    .min(1, "At least one row is required"),

  extra_charges_bifurcation: z.array(
    z
      .object({
        extra_charges: z.coerce.number().min(0, "Extra charges must be positive"),
        extra_charges_remarks: z.string().optional(),
        tax: z.coerce.number().min(-1, "Tax should be present"),
        extra_charges_amount: z.coerce
          .number()
          .min(0, "Extra Charges Amount should be present"),
      })
      // Make Remarks and Tax required if Extra Charge is present
      .superRefine((data, ctx) => {
        // Only apply validation if extra charges is positive
        if (data.extra_charges && data.extra_charges > 0) {
          if (
            !data.extra_charges_remarks ||
            data.extra_charges_remarks.trim() === ""
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Remarks is required if Extra Charges is present",
              path: ["extra_charges_remarks"],
            });
          }
          if (typeof data.tax === "undefined" || data.tax < 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Tax is required if Extra Charges is present",
              path: ["tax"],
            });
          }
        }
      }),
  ),

  mr_data: z
    .array(
      z.object({
        mr_id: z.coerce.number().optional(),
        vendor_code: z.string().min(1, "Vendor Code is required").max(500),
      }),
    )
    .optional(),
});

interface EditPRProps {
  allSkus: Array<Product>;
  allOwners: Array<User>;
  allVendors: Array<User>;
  prData: PR;
  skuBifurcation: Array<any>;
  userRole: Number | undefined;
  allInventory: Array<Inventory>;

  extraChargesBifurcation: Array<ExtraChargesBifurcation>;

  MR: MR;
}

type prForm = z.infer<typeof prFormSchema>;

export default function EditPRForm({
  allSkus,
  allOwners,
  allVendors,
  MR,
  prData,
  skuBifurcation,
  userRole,
  allInventory,

  extraChargesBifurcation,
}: EditPRProps) {
  // States
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditable, setIsEditable] = useState(false);
  const [updatePrData, setUpdatedPrData] = useState(prData);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [updateSkuBifurcation, setUpdatedSkuBifurcation] =
    useState<Array<SkuPRBifurcation>>(skuBifurcation);

  // Helpers for default form state
  const defaultSkuItem = {
    sku: "",
    uom: "",
    qty: 0,
    delivery_date: undefined,
    remarks: "",
    rfqid: 0,

    amount_before_tax: 0,
    tax: -1,
    amount_after_tax: 0,
  };

  const defaultExtraChargeItem = {
    extra_charges: 0,
    extra_charges_remarks: "",
    tax: -1,
    extra_charges_amount: 0,
  };

  // Default Form State
  const initialDefaultFormState = useMemo(
    () => ({
      remarks: "",
      sku_bifurcation: updateSkuBifurcation.map((item) => ({
        ...defaultSkuItem,
        ...item,
        rfqid: item.rfqid ? item.rfqid : 0,
        delivery_date: new Date(item.delivery_date),
      })),

      extra_charges_bifurcation:
        extraChargesBifurcation && extraChargesBifurcation.length > 0
          ? extraChargesBifurcation.map((c) => ({
              extra_charges: c.amount,
              tax: c.tax,
              extra_charges_remarks: c.remarks || "",
              extra_charges_amount: c.amount + (c.amount * c.tax) / 100,
            }))
          : [defaultExtraChargeItem],
    }),
    [updatePrData, updateSkuBifurcation, extraChargesBifurcation],
  );

  // Form Definition
  const form = useForm<prForm>({
    resolver: zodResolver(prFormSchema),
    defaultValues: {
      ...initialDefaultFormState,

      extra_charges_bifurcation: [defaultExtraChargeItem],
    },
  });

  // Watching Remarks
  const remarksValue = form.watch("remarks");

  // Field Array for SKU Bifurcation
  const { fields: fieldsSku } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  const {
    fields: fieldsExtraCharges,
    insert: insertExtraCharges,
    remove: removeExtraCharges,
  } = useFieldArray({
    control: form.control,
    name: "extra_charges_bifurcation",
  });

  useEffect(() => {
    if (updateSkuBifurcation || extraChargesBifurcation) {
      form.reset(initialDefaultFormState);
    }
  }, [
    updateSkuBifurcation,
    extraChargesBifurcation,
    form,
    initialDefaultFormState,
  ]);

  const calculateTotalAmount = () => {
    let total_amount = 0;

    // Adding all Amount After Tax of SKUs
    form.getValues("sku_bifurcation").forEach((sku) => {
      total_amount += sku.amount_after_tax;
    });

    // Adding all Extra Charges Amount
    form.getValues("extra_charges_bifurcation")?.forEach((extra_charge) => {
      total_amount += extra_charge.extra_charges_amount;
    });
    form.setValue("total_amount", Number(total_amount.toFixed(2)));
  };

  // Function to calculate Extra Charges Amount
  const calculateExtraChargesAmount = (index: number) => {
    let tax = Number(form.getValues(`extra_charges_bifurcation.${index}.tax`)) || 0;
    if (tax < 0) {
      tax = 0;
    }
    const extra_charges =
      Number(form.getValues(`extra_charges_bifurcation.${index}.extra_charges`)) ||
      0;
    form.setValue(
      `extra_charges_bifurcation.${index}.extra_charges_amount`,
      Number(((1 + tax / 100) * extra_charges).toFixed(2)),
    );

    // Update Total Amount
    calculateTotalAmount();
  };

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: prForm) {
    setIsSubmitting(true);

    // Prepare PR update payload
    const prDataToSend = {
      ...values,
      id: updatePrData.id,
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        delivery_date: sku.delivery_date
          ? convertDBDateFormat(sku.delivery_date)
          : undefined,
        rfqid: sku.rfqid ? Number(sku.rfqid) : null,
      })),
    };

    const hasHdc = values.sku_bifurcation.some(
      (sku) => sku.sku?.toLowerCase() === "hdc",
    );

    try {
      // 1️⃣ Update PR
      await PRService.patchEditPR(prDataToSend);

      // 2️⃣ Update Extra Charges (only if HDC exists & charges present)

      if (hasHdc) {
        const extraChargesData = values.extra_charges_bifurcation.map((charge) => ({
          amount: charge.extra_charges,
          tax: charge.tax,
          remarks: charge.extra_charges_remarks,
        }));

        await ExtraChargesBifurcationService.editByPr(
          extraChargesData,
          updatePrData.id,
        );
      }

      toast.success("PR Edited Successfully!!!");
      // router.push("/procurement/prs")
    } catch (error) {
      console.error("PR Editing Error: ", error);
      toast.error("Failed to update PR or Extra Charges");
    } finally {
      setIsSubmitting(false);
      setIsEditable(false);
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

  // Handle PR Delete and show toasts
  async function onDelete(value: prForm) {
    try {
      await PRService.deletePR(updatePrData.id);

      const hasHdc =
        value?.sku_bifurcation?.some(
          (sku) => sku?.sku?.toLowerCase().includes("hdc"),
        ) || false;

      if (hasHdc) {
        await ExtraChargesBifurcationService.deleteByPr(updatePrData.id);
      }

      router.push("/procurement/prs");
      toast.success("PR Deleted Successfully!");
    } catch (error) {
      toast.error("Failed to delete PR");
      console.error("PR Delete error: ", error);
    }
  }

  // PR Approve Function
  async function onPRApprove() {
    PRService.patchPRApprove(prData.id, remarksValue ? remarksValue : "")
      .then((response) => {
        console.log(response);
        toast.success("PR Approved successfully!");
        router.push("/procurement/prs");
      })
      .catch((err) => console.error(`PR Approval Error: ${err}`));
  }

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

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory],
  );

  const [mrDataMap, setMrDataMap] = useState<Record<number, MR[]>>({});

  const [loadingMrMap, setLoadingMrMap] = useState<Record<number, boolean>>({});

  const [openMRIndex, setOpenMRIndex] = useState<number | null>(null);

  useEffect(() => {
    async function fetchAllMR() {
      const newMrDataMap: Record<number, MR[]> = {};
      const newLoadingMap: Record<number, boolean> = {};

      for (const skuItem of updateSkuBifurcation) {
        const skuId = Number(skuItem.skuid);
        if (!skuId) continue;

        try {
          newLoadingMap[skuId] = true;

          // Make sure your service returns MR[]
          const mrArray = await SkuPRBifurcationService.getMRBySKU(skuId);
          newMrDataMap[skuId] = mrArray;
        } catch (error) {
          console.error(`Error fetching MR for SKU ${skuId}: `, error);
          newMrDataMap[skuId] = [];
        } finally {
          newLoadingMap[skuId] = false;
        }
      }

      setMrDataMap(newMrDataMap);
      setLoadingMrMap(newLoadingMap);
    }

    if (updateSkuBifurcation.length > 0) {
      fetchAllMR();
    }
  }, [updateSkuBifurcation]);

  const [isCarouselOpen, setIsCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<string[]>([]);

  const handleOpenCarousel = (imageUrlsString: string) => {
    const urls = imageUrlsString.split(",").map((url) => url.trim());
    setCarouselImages(urls);
    setIsCarouselOpen(true);
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit, onError)}
        className="space-y-8 m-4"
      >
        {/* Basic Action Buttons */}
        {isEditable && userRole == 1 ? (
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
            {prData && !prData.pr_approved_date && (
              <DeleteConfirmationDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                onConfirm={onDelete}
                itemName={`PR-${updatePrData.id}`}
                strict={true}
                confirmPhrase={`delete PR ${updatePrData.id} permanently`}
                className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
                variant="outline"
              />
            )}
          </div>
        )}

        {/* PR Created Information */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full mt-6">
          {/* PR Owner */}
          <div className="w-full">PR Owner: {updatePrData.owner}</div>

          {/* RFQ Date */}
          <div className="w-full">PR Created: {updatePrData.date}</div>
        </div>

        {/* SKU Bifurcation Section */}

        <div className="space-y-4">
          <h3 className="text-lg font-medium">SKU Bifurcation</h3>
          {fieldsSku.map((field, index) => (
            <div
              key={field.id}
              className="border border-gray-400 rounded-lg p-4 space-y-4 "
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 items-start">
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
                                `sku_bifurcation.${index}.uom`,
                                selectedSku.unit_of_measure,
                              );
                            } else {
                              form.setValue(`sku_bifurcation.${index}.uom`, "");
                            }
                          }}
                        />
                        {(() => {
                          const currentSkuValue = form.watch(
                            `sku_bifurcation.${index}.sku`,
                          );
                          const selectedSku = skuLookup[currentSkuValue];
                          if (selectedSku && selectedSku.id) {
                            return (
                              <Link
                                href={`/product-master/products/${selectedSku.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sm text-blue-600 hover:underline mt-1 inline-block"
                              >
                                View Product Details
                              </Link>
                            );
                          }
                          return null;
                        })()}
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
                            disabled={!isEditable || !!prData.pr_approved_date}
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
                        <FormLabel className="required">
                          Delivery Date (Suggested)
                        </FormLabel>
                        <DatePicker
                          value={field.value}
                          onChange={field.onChange}
                          placeholder="Select Delivery Date"
                          disabled={!isEditable || !!prData.pr_approved_date}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Remarks */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.remarks`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">Remarks</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Enter Remarks"
                            {...field}
                            disabled={!isEditable || !!prData.pr_approved_date}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* RFQ ID */}
                {prData.pr_approved_date && (
                  <div className="w-full">
                    <FormField
                      control={form.control}
                      name={`sku_bifurcation.${index}.rfqid`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>RFQ ID</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Enter RFQ ID"
                              type="number"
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
                )}

                {/* Display Sku Image and Inventory Data */}
                {form.watch(`sku_bifurcation.${index}.sku`) &&
                  (() => {
                    const currentSku = form.watch(`sku_bifurcation.${index}.sku`);
                    const currentSkuId = skuLookup[currentSku]?.id;
                    const inventoryData = inventoryLookup[currentSku];
                    const imageData = skuLookup[currentSku]?.image_url ?? "";
                    const imageUrls = imageData.split(",").filter(Boolean);

                    if (!imageUrls) return null;

                    return (
                      <div className="flex flex-row-3 gap-10">
                        {/* Inventory Section */}
                        {inventoryData ? (
                          <>
                            <div
                              className="flex flex-col-4 gap-3 rounded-md px-3 py-2 font-medium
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

                        <div className="col-span">
                          {imageUrls.length > 0 ? (
                            <div className="absolute w-full  max-w-[90px] max-h-[100px] mx-auto rounded-lg overflow-hidden border">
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
                                        className="w-full h-40 object-contain bg-white cursor-pointer"
                                        onClick={() => handleOpenCarousel(url)}
                                        onError={(e) => {
                                          e.currentTarget.src =
                                            "https://placehold.co/80x80/e2e8f0/7b7b7b?text=N/A";
                                        }}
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
                            <div className="flex items-center justify-center h-40 bg-muted rounded-lg">
                              <p className="text-muted-foreground text-sm">
                                No images available
                              </p>
                            </div>
                          )}
                        </div>

                        <ImageBombingCarouselDialog
                          open={isCarouselOpen}
                          onOpenChange={setIsCarouselOpen}
                          images={carouselImages}
                        />

                        <div className="w-350 h-full mt-3 ml-16 ">
                          <div
                            className="flex items-between justify-between rounded-md px-3 py-2 font-medium
    bg-yellow-200 text-yellow-900
    dark:bg-yellow-300/10 dark:text-yellow-300 shadow-sm"
                          >
                            <span className="text-[15px]  text-yellow-800 dark:text-yellow-400">
                              Previous Purchase
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              type="button"
                              onClick={() =>
                                setOpenMRIndex(openMRIndex === index ? null : index)
                              }
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                          </div>

                          {openMRIndex === index &&
                            (() => {
                              // 👇 get current SKU code from form
                              const currentSku = form.watch(
                                `sku_bifurcation.${index}.sku`,
                              );
                              // 👇 find numeric skuid from lookup
                              const currentSkuId = skuLookup[currentSku]?.id;

                              if (!currentSkuId) {
                                return (
                                  <p className="mt-3 text-sm text-gray-400">
                                    No SKU ID found for this row.
                                  </p>
                                );
                              }

                              return (
                                <div className="mt-3 rounded-md bg-yellow-50 dark:bg-yellow-900/20 shadow-sm">
                                  <div className="max-h-55  overflow-y-auto divide-y divide-yellow-300/40 dark:divide-yellow-300/20">
                                    {loadingMrMap[currentSkuId] ? (
                                      <p className="p-9 text-sm text-gray-400">
                                        Loading MR data...
                                      </p>
                                    ) : mrDataMap[currentSkuId]?.length > 0 ? (
                                      mrDataMap[currentSkuId].map((mr, idx) => (
                                        <div
                                          key={idx}
                                          className="flex justify-between items-center px-3 py-2 text-sm"
                                        >
                                          <div className="grid grid-cols-7 gap-20 w-full">
                                            <span>
                                              <b>POID:</b> {mr.id}
                                            </span>
                                            <span>
                                              <b>Vendor:</b>{" "}
                                              {mr.vendor_name ??
                                                `ID: ${mr.vendor_code}`}
                                            </span>

                                            <span>
                                              <b>Rate:</b> {mr.rate}
                                            </span>
                                            <span>
                                              <b>Quantity:</b> {mr.qty}
                                            </span>
                                            <span>
                                              <b>Date:</b> {mr.date}
                                            </span>
                                            <span>
                                              <Button
                                                variant="ghost"
                                                size="icon"
                                                type="button"
                                                onClick={() =>
                                                  window.open(
                                                    `/procurement/mrs/${mr.id}`,
                                                    "_blank",
                                                  )
                                                }
                                              >
                                                <Eye className="w-4 h-4 text-yellow-800 dark:text-yellow-300" />
                                              </Button>
                                            </span>
                                          </div>
                                        </div>
                                      ))
                                    ) : (
                                      <p className="p-3 text-sm text-gray-400">
                                        No MR data available
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                        </div>
                      </div>
                    );
                  })()}
              </div>

              {skuBifurcation.some((sku) => sku.sku?.toLowerCase() === "hdc") && (
                <div className="col-span-full mt-4">
                  <h3 className="text-lg font-medium">Extra Charges Bifurcation</h3>

                  {fieldsExtraCharges.map((field, index) => (
                    <div
                      key={field.id}
                      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
                    >
                      {/* Extra Charges */}
                      <div className="w-full">
                        <FormField
                          control={form.control}
                          name={`extra_charges_bifurcation.${index}.extra_charges`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Extra Charges</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Enter Extra Charges"
                                  type="number"
                                  {...field}
                                  disabled={!isEditable}
                                  onChange={(e) => {
                                    field.onChange(e);
                                    calculateExtraChargesAmount(index);
                                  }}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      {/* Extra Charges Remarks */}
                      <div className="w-full">
                        <FormField
                          control={form.control}
                          name={`extra_charges_bifurcation.${index}.extra_charges_remarks`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Extra Charges Remarks</FormLabel>
                              <Combobox
                                options={[
                                  {
                                    label: "Design & Develoment Charges",
                                    value: "Design & Develoment Charges",
                                  },
                                  {
                                    label: "Discount / Commission on Sales",
                                    value: "Discount / Commission on Sales",
                                  },
                                  {
                                    label: "Freight Charges-Inward",
                                    value: "Freight Charges-Inward",
                                  },
                                  {
                                    label: "Raw Material Processing Charges",
                                    value: "Raw Material Processing Charges",
                                  },
                                  {
                                    label: "Sample/ Raw Material Consumable",
                                    value: "Sample/ Raw Material Consumable",
                                  },
                                  {
                                    label: "Advertising Expenses",
                                    value: "Advertising Expenses",
                                  },
                                  {
                                    label: "Commision Expenss",
                                    value: "Commision Expeeness",
                                  },
                                  {
                                    label: "Courier Charges",
                                    value: "Courier Charges",
                                  },
                                  {
                                    label: "Data Entry Charges",
                                    value: "Data Entry Charges",
                                  },
                                  {
                                    label: "Freight Charges-Outward",
                                    value: "Freight Charges-Outward",
                                  },
                                  {
                                    label: "HR Recruitment and Training Expenses",
                                    value: "HR Recruitment and Training Expenses",
                                  },
                                  {
                                    label: "INTERNET EXPENSE",
                                    value: "INTERNET EXPENSE",
                                  },
                                  {
                                    label: "it maintenance",
                                    value: "it maintenance",
                                  },
                                  {
                                    label: "Marketing Expenses",
                                    value: "Marketing Expenses",
                                  },
                                  {
                                    label: "Office Expenses",
                                    value: "Office Expenses",
                                  },
                                  {
                                    label: "Packing & Forwarding Expenses",
                                    value: "Packing & Forwarding Expenses",
                                  },
                                  {
                                    label: "Printing & Stationary",
                                    value: "Printing & Stationary",
                                  },
                                  {
                                    label: "Professional Fee",
                                    value: "Professional Fee",
                                  },
                                  { label: "Rent", value: "Rent" },
                                  {
                                    label: "Rent for exhibition",
                                    value: "Rent for exhibition",
                                  },
                                  {
                                    label: "Repair & Maintenance",
                                    value: "Repair & Maintenance",
                                  },
                                  {
                                    label: "Retainership Charger",
                                    value: "Retainership Charger",
                                  },
                                  {
                                    label: "Staff Welfare",
                                    value: "Staff Welfare",
                                  },
                                  {
                                    label: "Traveling Expenses",
                                    value: "Traveling Expenses",
                                  },
                                  {
                                    label: "Web Maintenance",
                                    value: "Web Maintenance",
                                  },
                                ]}
                                value={String(field.value)}
                                disabled={!isEditable}
                                onChange={(e) => field.onChange(e)}
                                placeholder="Select Othere Services Remarks"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      {/* Tax on Extra Charges */}
                      <div className="w-full">
                        <FormField
                          control={form.control}
                          name={`extra_charges_bifurcation.${index}.tax`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Tax</FormLabel>
                              <Combobox
                                options={[
                                  { label: "0%", value: "0" },
                                  { label: "3%", value: "3" },
                                  { label: "5%", value: "5" },
                                  { label: "12%", value: "12" },
                                  { label: "18%", value: "18" },
                                  { label: "28%", value: "28" },
                                ]}
                                value={String(field.value)}
                                disabled={!isEditable}
                                onChange={(e) => {
                                  field.onChange(e);
                                  calculateExtraChargesAmount(index);
                                }}
                                placeholder="Select Tax on Extra Charges"
                              />
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      {/* Extra Charges Amount */}
                      <div className="w-full">
                        <FormField
                          control={form.control}
                          name={`extra_charges_bifurcation.${index}.extra_charges_amount`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Extra Charges Amount</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Extra Charges Amount"
                                  type="number"
                                  readOnly
                                  disabled={!isEditable}
                                  {...field}
                                />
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
                          onClick={() =>
                            insertExtraCharges(index + 1, defaultExtraChargeItem)
                          }
                          className="flex items-center justify-center p-2"
                          disabled={!isEditable}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                        {fieldsExtraCharges.length > 1 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => removeExtraCharges(index)}
                            className="flex items-center justify-center p-2"
                            disabled={!isEditable}
                          >
                            <Minus className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* MR Actions Input */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full mt-6">
          {/* PO is Approved */}
          {/* Remarks */}
          {!prData.pr_approved_date && (
            <div className="w-full">
              <FormField
                control={form.control}
                name="remarks"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Remarks</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter Remarks" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}

          {/* PR Approve Date */}
          {prData.pr_approved_date && (
            <div className="w-full">
              PO Approved Date: {prData.pr_approved_date}
            </div>
          )}

          {/* Remarks */}
          {prData.pr_approved_date && (
            <div className="w-full">Remarks: {prData.remarks}</div>
          )}
        </div>

        {/* MR Workflow Action Buttons */}
        <div className="flex justify-center gap-x-4">
          {!prData.pr_approved_date &&
            typeof userRole === "number" &&
            userRole <= 1 && (
              <Button
                type="button"
                className="w-60 h-70 text-lg"
                onClick={() => onPRApprove()}
              >
                Approve PR
              </Button>
            )}
        </div>
      </form>
    </Form>
  );
}
