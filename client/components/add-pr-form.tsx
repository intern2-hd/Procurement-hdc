import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { Product } from "@/middleware/models/product-master/Product";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useRouter } from "next/navigation";
import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { toast } from "sonner";
import { InventoryInfo } from "./ui/inventory-info";
import { differenceInDays } from "date-fns";
import { Eye, Minus, Plus } from "lucide-react";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { DatePicker } from "./ui/date-picker";
import { FaSpinner } from "react-icons/fa";
import { PRService } from "@/middleware/services/procurement/PRService";
import { Textarea } from "./ui/textarea";

import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService"; 
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { Combobox } from "./ui/combobox";

const prFormSchema = z.object({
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
      })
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
        })
    ),

    
});

interface AddPRProps {
  allSkus: Array<Product>;
  allInventory: Array<Inventory>;
  extraChargesBifurcation:Array<ExtraChargesBifurcation>
  isEditable: boolean;
}

type prForm = z.infer<typeof prFormSchema>;

export default function AddPRForm({ allSkus, allInventory,extraChargesBifurcation,isEditable }: AddPRProps) {
  // States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const [mrHistory, setMrHistory] = useState<Record<string, any[]>>({});
  const [loadingMR, setLoadingMR] = useState<Record<string, boolean>>({});
  
  const [showExtraCharges, setShowExtraCharges] = useState<Record<string, boolean>>({});


  // Helpers for default form state
  const defaultSkuItem = {
    sku: "",
    uom: "",
    qty: 0,
    delivery_date: undefined,
    remarks: "",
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

  // Default form state
  const defaultFormState: Partial<prForm> = {
    sku_bifurcation: [defaultSkuItem],
    extra_charges_bifurcation: [defaultExtraChargeItem],
  };


  
  // Form Definition
  const form = useForm<prForm>({
    resolver: zodResolver(prFormSchema),
    defaultValues: defaultFormState,
  });

  // Field Array for SKU bifurcation
  const { fields: fieldsSku, insert: insertSku } = useFieldArray({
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
  

  // Submit handler
  const router = useRouter();
  async function onSubmit(values: prForm) {
    // Set loading true
    setIsSubmitting(true);

    const dataToSend = {
      ...values,
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        delivery_date: convertDBDateFormat(sku.delivery_date),
      })),
    };
    console.log(dataToSend);

    PRService.postCreatePR(dataToSend)
      .then((response) => {
        console.log(response);
        router.push("/procurement/prs");
        toast.success("PR Form submitted Successfully!!!");
      })
      .catch((error) => console.error("PR Submitting Error: ", error))
      .finally(() => setIsSubmitting(false));
  }

  // Previous Purchases Options

const previousPurchases = async (skuId: number, selectedValue: string) => {
  setLoadingMR((prev) => ({ ...prev, [selectedValue]: true }));

  try {
    const data = await SkuPRBifurcationService.getMRBySKU(skuId);

    if (data && data.length > 0) {
      setMrHistory((prev) => ({ ...prev, [selectedValue]: data }));
    } else {
      setMrHistory((prev) => ({ ...prev, [selectedValue]: [] }));
    }
  } catch (error) {
    console.error("Failed to fetch MR:", error);
    setMrHistory((prev) => ({ ...prev, [selectedValue]: [] }));
  } finally {
    setLoadingMR((prev) => ({ ...prev, [selectedValue]: false }));
  }
};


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
        form.register(`sku_bifurcation.${idx}.qty`);
      });
      setIsRemoving(false);
    });
  };

  const skuBifurcation = form.watch("sku_bifurcation");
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
      Number(((1 + tax / 100) * extra_charges).toFixed(2))
    );

    // Update Total Amount
    calculateTotalAmount();
  };
  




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
        {/* SKU Bifurcation Section */}
        <div className="space-y-4">
          <h3 className="text-lg font-medium">SKU Bifurcation</h3>
          {fieldsSku.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 p-4 border border-gray-400 rounded-lg items-end"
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
                        onChange={async(selectedValue: string) => {
                          field.onChange(selectedValue);

                          // Find the selected SKU to get its UOM
                          const selectedSku = skuLookup[selectedValue];

                          // Update UOM
                          if (selectedSku) {
                            form.setValue(
                              `sku_bifurcation.${index}.uom`,
                              selectedSku.unit_of_measure
                            );

                            if(selectedSku.id){
                              await previousPurchases(selectedSku.id, selectedValue);


                            setShowExtraCharges((prev) => ({
    ...prev,
    [selectedValue]: selectedValue.toLowerCase() === "hdc",
  }));



                              

                            }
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
                          // Calculate Amount Before Tax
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

              {/* Expected Delivery Date */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.delivery_date`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">
                        Expected Delivery Date
                      </FormLabel>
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

              {/* Remarks */}
              <div className="w-full ">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.remarks`}
                  render={({ field }) => (
                    <FormItem >
                      <FormLabel className="required">Remarks</FormLabel>
                      <FormControl>
                        <Textarea
            placeholder="Enter Remarks"
            className="resize-y min-h-[80px] max-h-[200px] overflow-y-auto"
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
                      <div className="lg:col-span-2">
    <div className="rounded-md p-6 border bg-gray-50 dark:bg-gray-900">
      <h4 className="text-sm font-semibold mb-2">Previous Purchases</h4>

      {loadingMR[currentSku] ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : mrHistory[currentSku]?.length > 0 ? (
        <ul className="divide-y divide-gray-200 dark:divide-gray-700 text-sm">
          {mrHistory[currentSku].slice(0, 3).map((mr, i) => (
            <li key={i} className="flex justify-between py-2">
              <span><b>Rate:</b> {mr.rate}</span>
              <span><b>Quantity:</b> {mr.qty} {mr.uom}</span>
              <span><b>Date:</b> {convertDBDateFormat(mr.date)}</span>
              <span><b>Vendor:</b> {mr.vendor_name ?? `ID: ${mr.vendor_code}`}</span>
              <span><Button
                                variant="ghost"
                                size="icon"
                                type="button"
                                
                                onClick={() => window.open(`/procurement/mrs/${mr.id}`, "_blank")}
                              >
                                <Eye className="w-4 h-4 text-yellow-800 dark:text-yellow-300" />
                              </Button></span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No previous purchases</p>
      )}
    </div>
  </div>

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
                })()
                
                }
                {/* displaying the extra charges bifurcation */}

{/*                 {skuBifurcation.some((sku) => sku.sku?.toLowerCase() === "hdc") && (
  <div className="col-span-full mt-4">
    <h3 className="text-lg font-medium">OtherServices Charges Bifurcation</h3>

    {fieldsExtraCharges.map((field, index) => (
      <div
        key={field.id}
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
      > */}
        {/* Extra Charges */}
{/*         <div className="w-full">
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
 */}
        {/* Extra Charges Remarks */}
{/*         <div className="w-full">
          <FormField
            control={form.control}
            name={`extra_charges_bifurcation.${index}.extra_charges_remarks`}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Extra Charges Remarks</FormLabel>
                <Combobox
                  options={[
                    { label: "Design & Develoment Charges", value: "Design & Develoment Charges" },
                    { label: "Discount / Commission on Sales", value: "Discount / Commission on Sales" },
                    { label: "Freight Charges-Inward", value: "Freight Charges-Inward" },
                    { label: "Raw Material Processing Charges", value: "Raw Material Processing Charges" },
                    { label: "Sample/ Raw Material Consumable", value: "Sample/ Raw Material Consumable" },
                    { label: "Advertising Expenses", value: "Advertising Expenses" },
                    { label: "Commision Expenss", value: "Commision Expeeness" },
                    { label: "Courier Charges", value: "Courier Charges" },
                    { label: "Data Entry Charges", value: "Data Entry Charges" },
                    { label: "Freight Charges-Outward", value: "Freight Charges-Outward" },
                    { label: "HR Recruitment and Training Expenses", value: "HR Recruitment and Training Expenses" },
                    { label: "INTERNET EXPENSE", value: "INTERNET EXPENSE" },
                    { label: "it maintenance", value: "it maintenance" },
                    { label: "Marketing Expenses", value: "Marketing Expenses" },
                    { label: "Office Expenses", value: "Office Expenses" },
                    { label: "Packing & Forwarding Expenses", value: "Packing & Forwarding Expenses" },
                    { label: "Printing & Stationary", value: "Printing & Stationary" },
                    { label: "Professional Fee", value: "Professional Fee" },
                    { label: "Rent", value: "Rent" },
                    { label: "Rent for exhibition", value: "Rent for exhibition" },
                    { label: "Repair & Maintenance", value: "Repair & Maintenance" },
                    { label: "Retainership Charger", value: "Retainership Charger" },
                    { label: "Staff Welfare", value: "Staff Welfare" },
                    { label: "Traveling Expenses", value: "Traveling Expenses" },
                    { label: "Web Maintenance", value: "Web Maintenance" },
                    
                  ]}
                  value={String(field.value)}
                  // disabled={!isEditable}
                  onChange={(e) => field.onChange(e)}
                  placeholder="Select Othere Services Remarks"
                />
                <FormMessage />
              </FormItem>
            )}
          />
        </div> */}

        {/* Tax on Extra Charges */}
{/*         <div className="w-full">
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
                  // disabled={!isEditable}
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
        </div> */}

        {/* Extra Charges Amount */}
{/*         <div className="w-full">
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
                    // disabled={!isEditable}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div> */}

        {/* Action Buttons */}
{/*         <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => insertExtraCharges(index + 1, defaultExtraChargeItem)}
            className="flex items-center justify-center p-2"
            // disabled={!isEditable}
          >
            <Plus className="h-4 w-4" />
          </Button>
          {fieldsExtraCharges.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => removeExtraCharges(index)}
              className="flex items-center justify-center p-2" */}
              // disabled={!isEditable}
//             >
//               <Minus className="h-4 w-4" />
//             </Button>
//           )}
//         </div>
//       </div>
//     ))}
//   </div>
// )}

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
                Submitting PR ...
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
