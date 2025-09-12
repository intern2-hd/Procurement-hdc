import { SkuVendorRFQBifurcation } from "@/middleware/models/procurement/SkuVendorRFQBifurcation.ts";
import { Product } from "@/middleware/models/product-master/Product";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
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
import { Input } from "./ui/input";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { Button } from "./ui/button";
import { FaSpinner } from "react-icons/fa";
import { User } from "@/middleware/models/User";
import { SkuVendorRFQBifurcationService } from "@/middleware/services/procurement/SkuVendorRFQBifurcationService";
import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";

const editVendorRfqFormSchema = z.object({
  due_date: z.date({
    required_error: "RFQ Due Date is required",
    invalid_type_error: "Please select a valid date",
  }),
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
          .min(1, "Quantity is required and must be positive"),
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

interface EditVendorRFQProps {
  rfqData: any;
  allSkus: Array<Product>;
  allVendors: Array<User>;
  skuRfqBifurcation: Array<any>;
  skuVendorRfqBifurcation: Array<SkuVendorRFQBifurcation>;
}

type editVendorRfqForm = z.infer<typeof editVendorRfqFormSchema>;

export default function EditVendorRFQForm({
  rfqData,
  allSkus,
  allVendors,
  skuRfqBifurcation,
  skuVendorRfqBifurcation,
}: EditVendorRFQProps) {
  // States
  const [isEditable, setIsEditable] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDueDatePassed, setIsDueDatePassed] = useState(false);

  useEffect(() => {
    if (skuVendorRfqBifurcation[0]?.rate) {
      setIsEditable(false);
    }
    if (rfqData?.due_date) {
      const rfqDueDate = new Date(rfqData.due_date);
      const today = new Date();

      // Set time to 00:00:00 to compare dates only.
      // A vendor can submit ON the due date.
      today.setHours(0, 0, 0, 0);

      if (today > rfqDueDate) {
        setIsDueDatePassed(true);
      }
    }
  }, [skuVendorRfqBifurcation, rfqData]);

  // Helper for default form state
  const defaultSkuItem = {
    sku_suggested: "",
    uom_suggested: "",
    rate_suggested: 0,
    qty_suggested: 0,
    delivery_date_suggested: undefined,
    payment_terms_suggested: "",
    sku_vendor_bifurcation: [],
  };

  // Default form state
  const defaultFormState: Partial<editVendorRfqForm> = {
    due_date: new Date(rfqData.due_date),
    sku_bifurcation: skuRfqBifurcation.length
      ? skuRfqBifurcation.map((item, index) => ({
          ...defaultSkuItem,
          ...item,
          delivery_date_suggested: new Date(item.delivery_date_suggested),
          sku_vendor_bifurcation: [
            {
              vendor_id: Number(skuVendorRfqBifurcation[index].vendor_id),
              rate: skuVendorRfqBifurcation[index].rate ?? undefined,
              qty: skuVendorRfqBifurcation[index].qty ?? undefined,
              delivery_date: skuVendorRfqBifurcation[index].delivery_date
                ? new Date(skuVendorRfqBifurcation[index].delivery_date)
                : undefined,
              payment_terms:
                skuVendorRfqBifurcation[index].payment_terms ?? undefined,
            },
          ],
        }))
      : [defaultSkuItem],
  };

  // Form definition
  const form = useForm<editVendorRfqForm>({
    resolver: zodResolver(editVendorRfqFormSchema),
    defaultValues: defaultFormState,
  });

  // Field Array for SKU Bifurcation
  const { fields: fieldsSku } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  // Submit handler
  const router = useRouter();
  async function onSubmit(values: editVendorRfqForm) {
    console.log(values);
    setIsSubmitting(true);
    const dataToSend = {
      ...values,
      rfqid: rfqData.id,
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
    SkuVendorRFQBifurcationService.patch(dataToSend)
      .then((response) => {
        console.log(response);
        toast.success("Your Quote Submitted Successfully!!!");
        router.push("/procurement/rfqs/vendor");
      })
      .catch((error) => {
        toast.error(error);
        console.error("RFQ Submitting Error: ", error);
      })
      .finally(() => setIsSubmitting(false));
  }

  // Handle form errors and show toasts
  const onError = (errors: any) => {
    // Show toast only for the first error
    console.log("Form Validation Errors:", JSON.stringify(errors, null, 2));
    const firstError = Object.entries(errors)[0];
    if (firstError) {
      const [field, error] = firstError as [string, any];
      toast.error(error.message || `${field} is required`);
    }
  };

  // Vendor Lookup for fast access
  const vendorLookup = useMemo(
    () =>
      allVendors.reduce((acc: Record<string, any>, vendor: any) => {
        acc[vendor.id] = vendor.name;
        return acc;
      }, {}),
    [allVendors],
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

  // Sku Options
  const skuOptions = useMemo(
    () =>
      allSkus.map((sku: any) => ({
        label: sku.sku,
        value: sku.sku,
      })),
    [allSkus],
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
                    disabled={true}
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
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                            }}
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
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                            }}
                            disabled={true}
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
                          disabled={true}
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
                            disabled={true}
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
                    const imageData = skuLookup[currentSku]?.image_url ?? "";
                    const imageUrls = imageData.split(",").filter(Boolean);

                    return (
                      <>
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
                Vendor Quotes
              </h4>

              {/* Vendor Quotes for each SKU */}
              <div
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 items-end"
                key={`${index}`}
              >
                {/* Vendor Name */}
                <div className="w-full">
                  {/* Vendor:{" "}
                  {
                    vendorLookup[
                      `sku_bifurcation.${index}.sku_vendor_bifurcation.${Number(
                        index
                      )}.vendor_id`
                    ]
                  } */}
                  Your Quote:
                </div>

                {/* Rate */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.sku_vendor_bifurcation.0.rate`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Rate</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Rate"
                            type="number"
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                            }}
                            disabled={!isEditable || isDueDatePassed}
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
                    name={`sku_bifurcation.${index}.sku_vendor_bifurcation.0.qty`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Qty</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Qty"
                            type="number"
                            {...field}
                            onChange={(e) => {
                              field.onChange(e);
                            }}
                            disabled={!isEditable || isDueDatePassed}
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
                    name={`sku_bifurcation.${index}.sku_vendor_bifurcation.0.delivery_date`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Delivery Date</FormLabel>
                        <DatePicker
                          value={field.value}
                          onChange={field.onChange}
                          placeholder="Select Delivery Date"
                          disabled={!isEditable || isDueDatePassed}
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
                    name={`sku_bifurcation.${index}.sku_vendor_bifurcation.0.payment_terms`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Payment Terms</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Payment Terms"
                            {...field}
                            disabled={!isEditable || isDueDatePassed}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Submit Button */}
        <div className="flex flex-col items-center justify-center pt-4">
          {isDueDatePassed ? (
            // Message when the due date has passed
            <p className="text-destructive text-center mb-4 font-semibold">
              The due date for this RFQ has passed. You can no longer submit a
              quote.
            </p>
          ) : !isEditable ? (
            // Message when the quote has already been submitted
            <p className="text-green-600 dark:text-green-500 text-center mb-4 font-semibold">
              You have already submitted your quote for this RFQ.
            </p>
          ) : (
            // Show the submit button only if editable and not past due date
            <Button
              type="submit"
              className="w-60 h-70 text-lg"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <FaSpinner className="animate-spin mr-2" />
                  Submitting RFQ ...
                </>
              ) : (
                "Submit"
              )}
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
}
