"use client";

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
import Link from "next/link";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { boolean, z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFieldArray } from "react-hook-form";
import { useRouter } from "next/navigation";
import { Combobox } from "./ui/combobox";
import { OptimizedCombobox } from "./ui/optimized-combobox";
import { Eye, Users } from "lucide-react";
import { DatePicker } from "./ui/date-picker";
import { toast } from "sonner";
import { Plus, Minus } from "lucide-react";
import { MRType } from "@/middleware/models/procurement/MRType";
import { MRDepartment } from "@/middleware/models/procurement/MRDepartment";
import { MRReason } from "@/middleware/models/procurement/MRReason";
import { MRLocation } from "@/middleware/models/procurement/MRLocation";
import { MonthPicker } from "./ui/month-picker";
import { MRService } from "@/middleware/services/procurement/MRService";
import { useEffect, useMemo, useState } from "react";
import { FaSpinner } from "react-icons/fa";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { InventoryInfo } from "./ui/inventory-info";
import { User } from "@/middleware/models/User";
import { differenceInDays } from "date-fns";
import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { Product, UsersService } from "@/middleware";

import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";

const mrFormSchema = z
  .object({
    details: z.string().min(1, "MR Details is required").max(500),
    owner: z.string().min(1, "MR Owner is required"),
    vendor_code: z.string().min(1, "Vendor Code is required").max(500),
    po_due_date: z.date({
      required_error: "PO Due Date is required",
      invalid_type_error: "Please select a valid date",
    }),
    purchase_state: z.string().min(1, "Purchase State is required").max(100),
    payment_terms: z.string().min(1, "Payment Terms is required").max(200),

    grn: z.boolean().optional(),

    sku_bifurcation: z
      .array(
        z.object({
          sku: z.string().min(1, "SKU is required"),
          uom: z.string().min(1, "UOM is required"),
          rate: z.coerce
            .number()
            .min(0.01, "Rate is required and must be positive"),
          qty: z.coerce
            .number()
            .min(1, "Quantity is required and must be positive"),
          amount_before_tax: z.coerce
            .number()
            .min(0.01, "Amount Before Tax should be positive"),
          tax: z.coerce.number().min(0, "Tax should be positive"),
          amount_after_tax: z.coerce
            .number()
            .min(0.01, "Amount After Tax should be positive"),
          comparative_statement: z
            .string()
            .min(1, "Comparative Statement is required"),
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
    amount_bifurcation: z.array(
      z.object({
        amount: z.coerce.number().min(1, "Amount Bifurcation should be positive"),
        amount_month: z
          .date({
            required_error: "Amount Bifurcation Month is required",
            invalid_type_error: "Please select a valid date",
          })
          .refine((date) => date.getDate() === 1, {
            message: "Amount Bifurcation Month is required",
          }),
      }),
    ),

    total_amount: z.coerce.number().min(0.01, "Total Amount should be positive"),
    type: z.string().min(1, "MR Type is required"),
    department: z.string().min(1, "Department is required"),
    reason: z.string().min(1, "MR Reason is required"),
    location: z.string().min(1, "MR Location is required"),
  })
  // Check if sum of Amount Bifurcation is same as Total Amount
  .superRefine((data, ctx) => {
    const sumOfBifurcationAmounts = data.amount_bifurcation.reduce(
      (sum, item) => sum + item.amount,
      0,
    );

    if (sumOfBifurcationAmounts != data.total_amount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Sum of Amount Bifurcation must be equal to Total Amount",
        path: ["total_amount"],
      });
    }
  });

interface AddMRProps {
  allVendors: Array<User>;
  allSkus: Array<Product>;
  allTypes: Array<MRType>;
  allDepartments: Array<MRDepartment>;
  allReasons: Array<MRReason>;
  allLocations: Array<MRLocation>;
  allInventory: Array<Inventory>;
}

type mrForm = z.infer<typeof mrFormSchema>;

export default function AddMRForm({
  allVendors,
  allSkus,
  allTypes,
  allDepartments,
  allReasons,
  allLocations,
  allInventory,
}: AddMRProps) {
  // States
  const [submitting, setSubmitting] = useState(false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Helpers for default form state
  const defaultSkuItem = {
    sku: "",
    uom: "",
    rate: 0,
    qty: 0,
    amount_before_tax: 0,
    tax: -1,
    amount_after_tax: 0,
    comparative_statement: "",
  };

  const defaultExtraChargeItem = {
    extra_charges: 0,
    extra_charges_remarks: "",
    tax: -1,
    extra_charges_amount: 0,
  };

  const defaultAmountBifurcationItem = {
    amount: 0,
    amount_month: new Date("2025-08-15"),
  };

  // Default Form State
  const defaultFormState: Partial<mrForm> = {
    details: "",
    vendor_code: "",
    owner: "",
    po_due_date: undefined,
    purchase_state: "",
    payment_terms: "",
    sku_bifurcation: [defaultSkuItem],
    extra_charges_bifurcation: [defaultExtraChargeItem],
    amount_bifurcation: [defaultAmountBifurcationItem],
    total_amount: 0,
    type: "",
    department: "",
    reason: "",
    location: "",
    grn: true,
  };

  // Form Definition
  const form = useForm<mrForm>({
    resolver: zodResolver(mrFormSchema),
    defaultValues: defaultFormState,
  });

  // Field Array for SKU bifurcation
  const { fields: fieldsSku, insert: insertSku } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  // Field Array for Extra Charges bifurcation
  const {
    fields: fieldsExtraCharges,
    insert: insertExtraCharges,
    remove: removeExtraCharges,
  } = useFieldArray({
    control: form.control,
    name: "extra_charges_bifurcation",
  });

  // Field Array for Amount Bifurcation
  const {
    fields: fieldsAmount,
    insert: insertAmount,
    remove: removeAmount,
  } = useFieldArray({
    control: form.control,
    name: "amount_bifurcation",
  });

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: mrForm) {
    // Set loading true
    setSubmitting(true);

    const dataToSend = {
      ...values,
      po_due_date: convertDBDateFormat(values.po_due_date),
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        rate: Number(sku.rate.toFixed(2)),
      })),
      amount_bifurcation: values.amount_bifurcation.map((amount) => ({
        ...amount,
        amount_month: convertDBDateFormat(amount.amount_month),
      })),
    };
    console.log(dataToSend);
    MRService.postCreateMR(dataToSend)
      .then((response) => {
        router.push("/procurement/mrs");
        toast.success("MR Form submitted successfully!");
      })
      .catch((error) => console.error("MR Submitting Error: ", error))
      .finally(() => setSubmitting(false));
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
      calculateTotalAmount();
      setIsRemoving(false);
    });
  };

  const [users, setUsers] = useState<User[]>([]);

  const fetchUser = async () => {
    try {
      const res = await UsersService.getAllUser();
      if (!res) {
        return [];
      }
      setUsers(res);
    } catch (error) {
      console.log(error);
    }
  };

  useEffect(() => {
    fetchUser();
  }, []);
  // Vendor Options
  const vendorOptions = useMemo(
    () =>
      allVendors.map((vendor: any) => ({
        label: vendor.name,
        value: vendor.name,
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

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory],
  );

  // Function to calculate Total Amount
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

  // Function to calculate Amount After Tax
  const calculateAmountAfterTax = (index: number) => {
    let tax = Number(form.getValues(`sku_bifurcation.${index}.tax`)) || 0;
    if (tax < 0) {
      tax = 0;
    }
    const amount_before_tax =
      Number(form.getValues(`sku_bifurcation.${index}.amount_before_tax`)) || 0;
    form.setValue(
      `sku_bifurcation.${index}.amount_after_tax`,
      Number(((1 + tax / 100) * amount_before_tax).toFixed(2)),
    );

    // Update Total Amount
    calculateTotalAmount();
  };

  // Function to calculate Amount Before Tax
  const calculateAmountBeforeTax = (index: number) => {
    const rate = Number(form.getValues(`sku_bifurcation.${index}.rate`)) || 0;
    const qty = Number(form.getValues(`sku_bifurcation.${index}.qty`)) || 0;
    form.setValue(
      `sku_bifurcation.${index}.amount_before_tax`,
      Number((rate * qty).toFixed(2)),
    );

    // Update Amount After Tax
    calculateAmountAfterTax(index);
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit, onError)}
        className="space-y-8 m-4"
      >
        {/* MR Basic Information Section */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-6 w-full">
          {/* MR Details */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="details"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">PO Details</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter PO Details" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Mr owner  */}

          <FormField
            control={form.control}
            name="owner"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="required">PO Owner</FormLabel>
                <Combobox
                  // Use the correct `users` array
                  options={users.map((user) => ({
                    // Use a fallback for the label. If user.name is null, use the email.
                    label:
                      user.name && user.name !== "null"
                        ? `${user.name} (${user.email})`
                        : user.email,
                    value: String(user.id),
                  }))}
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="Select PO Owner"
                />
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Vendor Code */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="vendor_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">Vendor Code</FormLabel>
                  <OptimizedCombobox
                    options={vendorOptions}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Type at least 3 characters to search Vendor Code"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* PO Due Date */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="po_due_date"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">PO Due Date</FormLabel>
                  <DatePicker
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select PO Due Date"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Purchase State */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="purchase_state"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">Purchase State</FormLabel>
                  <Combobox
                    options={[
                      { label: "Same", value: "same" },
                      { label: "Different", value: "different" },
                    ]}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select Purchase State"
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
              name="payment_terms"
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
        </div>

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

                          const currentSkuBifurcation =
                            form.getValues("sku_bifurcation");
                          const newSkuValues = currentSkuBifurcation.map(
                            (s, idx) => (idx === index ? selectedValue : s.sku),
                          );

                          const containsHdc =
                            newSkuValues.includes("hdc") ||
                            selectedValue.toLowerCase() === "hdc";
                          form.setValue("grn", !containsHdc);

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
                          // Calculate Amount Before Tax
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
                            calculateAmountBeforeTax(index);
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Amount Before Tax */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.amount_before_tax`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">Amount Before Tax</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Amoount Before Tax"
                          type="number"
                          readOnly
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Tax on SKU */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.tax`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">Tax</FormLabel>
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
                        // Calculate Amount After Tax
                        onChange={(e) => {
                          field.onChange(e);
                          calculateAmountAfterTax(index);
                        }}
                        placeholder="Select Tax on SKU"
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Amount After Tax */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`sku_bifurcation.${index}.amount_after_tax`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">Amount After Tax</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Amoount After Tax"
                          type="number"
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
          ))}
        </div>

        {/* Extra Charges Bifurcation Section */}
        <div className="space-y-4">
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
                          // Calculate Extra Charges Amount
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
                      <FormControl>
                        <Input
                          placeholder="Enter Extra Charges Remarks"
                          {...field}
                        />
                      </FormControl>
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
                        // Calculate Extra Charges Amount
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
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Amount Bifurcation Section */}
        <div className="space-y-4">
          <h3 className="text-lg font-medium">Amount Bifurcation</h3>

          {fieldsAmount.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4 border border-gray-400 rounded-lg items-end"
            >
              {/* Amount to be paid */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`amount_bifurcation.${index}.amount`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">Amount Payment</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter Amount to be Paid"
                          type="number"
                          {...field}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Amount Month */}
              <div className="w-full">
                <FormField
                  control={form.control}
                  name={`amount_bifurcation.${index}.amount_month`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">
                        Amount Payment Month
                      </FormLabel>
                      <FormControl>
                        <MonthPicker
                          {...field}
                          value={
                            typeof field.value === "string" && field.value
                              ? new Date(field.value)
                              : undefined
                          }
                          onChange={field.onChange}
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
                    insertAmount(index + 1, defaultAmountBifurcationItem)
                  }
                  className="flex items-center justify-center p-2"
                >
                  <Plus className="h-4 w-4" />
                </Button>
                {fieldsAmount.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => removeAmount(index)}
                    className="flex items-center justify-center p-2"
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* MR Extra Information Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full">
          {/* Total Amount */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="total_amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">Total Amount</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Total Amount"
                      type="number"
                      readOnly
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* MR Type */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">PO Type</FormLabel>
                  <Combobox
                    options={allTypes.map((type: any) => ({
                      label: type.name,
                      value: type.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select PO Type"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* MR Department */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="department"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">PO Department</FormLabel>
                  <Combobox
                    options={allDepartments.map((department: any) => ({
                      label: department.name,
                      value: department.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select PO Department"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* MR Reason */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">PO Reason</FormLabel>
                  <Combobox
                    options={allReasons.map((reason: any) => ({
                      label: reason.name,
                      value: reason.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select PO Reason"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* MR Location */}
          <div className="w-full">
            <FormField
              control={form.control}
              name="location"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="required">PO Location</FormLabel>
                  <Combobox
                    options={allLocations.map((location: any) => ({
                      label: location.name,
                      value: location.name,
                    }))}
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Select PO Location"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>
        <div className="w-full">
          <div className="w-full">

            <FormField
              control={form.control}
              name="grn"
              disabled
              render={({ field }) => (
                <FormItem>
                  <FormLabel>GRN (Auto Set)</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

        </div>

        {/* Submit Button */}
        <div className="flex justify-center">
          <Button type="submit" className="w-60 h-70 text-lg" disabled={submitting}>
            {submitting ? (
              <>
                <FaSpinner className="animate-spin mr-2" /> {/* spinner icon */}
                Submitting PO ...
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
