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
  prData: PR;
  skuBifurcation: Array<any>;
  userRole: Number | undefined;
  allInventory: Array<Inventory>;
  MR: MR;
}

type prForm = z.infer<typeof prFormSchema>;

export default function EditPRForm({
  allSkus,
  allOwners,
  prData,
  skuBifurcation,
  userRole,
  allInventory,
  MR,
}: EditPRProps) {
  // States
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditable, setIsEditable] = useState(false);
  const [updatePrData, setUpdatedPrData] = useState(prData);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [updateSkuBifurcation, setUpdatedSkuBifurcation] =
    useState<Array<SkuPRBifurcation>>(skuBifurcation);

  const [data, setData] = useState<SkuPRBifurcation[]>([]);

  // Helpers for default form state
  const defaultSkuItem = {
    sku: "",
    uom: "",
    qty: 0,
    delivery_date: undefined,
    remarks: "",
    rfqid: 0,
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
    }),
    [updatePrData, updateSkuBifurcation],
  );

  // Form Definition
  const form = useForm<prForm>({
    resolver: zodResolver(prFormSchema),
    defaultValues: initialDefaultFormState,
  });

  // Watching Remarks
  const remarksValue = form.watch("remarks");

  // Field Array for SKU Bifurcation
  const { fields: fieldsSku } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: prForm) {
    // Set submitting true
    setIsSubmitting(true);

    const dataToSend = {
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
    console.log(dataToSend);

    PRService.patchEditPR(dataToSend)
      .then((response) => {
        console.log(response);
        toast.success("PR Edited Successfully!!!");
        // router.push("/procurement/prs")
      })
      .catch((error) => {
        console.error("PR Editing Error: ", error);
        toast.error(error);
      })
      .finally(() => {
        setIsSubmitting(false);
        setIsEditable(false);
      });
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
  async function onDelete() {
    try {
      await PRService.deletePR(updatePrData.id);
      router.push("/procurement/prs");
      toast.success("PR Deleted Successfully!");
    } catch (error) {
      toast.error("Failed to delete RFQ");
      console.error("RFQ Delete error: ", error);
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

  // getprmr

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
            {!prData.pr_approved_date && (
              <DeleteConfirmationDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                onConfirm={onDelete}
                itemName={`PR-${updatePrData.id}`}
                strict={true}
                confirmPhrase={`delete PR ${updatePrData.id} permanently`}
                className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
                variant="outline"
                size={undefined}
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
            <div key={field.id} className="border border-gray-400 rounded-lg ">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 items-end">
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
                        {/* Material Requests Section */}
                        <div className="w-350 h-full mt-3 ">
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
                                          <div className="grid grid-cols-6 gap-20 w-full">
                                            <span>
                                              <b>POID:</b> {mr.id}
                                            </span>
                                            <span>
                                              <b>Vendor:</b>{" "}
                                              {String(mr.vendor_code)}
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
                                                  router.push(
                                                    `/procurement/mrs/${mr.id}`,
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
