import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import Link from "next/link";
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
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { Combobox } from "./ui/combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { JobWorkService } from "@/middleware/services/procurement/JobWorkServices";
import { JobWork } from "@/middleware/models/procurement/job_work";
import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService";
import { User } from "@/middleware/models/User";
import { UsersService } from "@/middleware";
import { Dialog, DialogContent, DialogTitle } from "@radix-ui/react-dialog";
import { DialogHeader } from "./ui/dialog";
import BOMForm from "./product-creation-boming";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";

import JobBomSelectionDialog from "./job_work_bom";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const OtherJobWorkSchema = z.object({
  // Use coerce to handle empty strings from the Combobox
  vendor_code: z.coerce.number().optional().or(z.literal("")),
  skuid: z.string().optional(),
  process_type: z.string().optional(),
  // Use coerce here as well to handle the <Input type="number" />
  qty: z.coerce.number().optional(),
  cop_in_house: z.coerce.number().optional(),
  cop_in_job: z.coerce.number().optional(),
  vendor_rate: z.coerce.number().optional(),
  remarks: z.string().optional(),
  // Change bom_data to z.any() temporarily to see if the error goes away
  bom_data: z.array(z.any()).optional(),
});

const prFormSchema = z.object({
  is_priority: z.boolean().default(false),
  location: z.string().min(1, "Location is required"),
  type: z.string().min(1, "PO Type is required"),
  department: z.string().min(1, "Department is required"),
  reason: z.string().min(1, "PO Reason is required"),
  sku_bifurcation: z
    .array(
      z.object({
        sku: z.string().min(1, "SKU is required"),
        uom: z.string().min(1, "UOM is required"),
        qty: z.coerce
          .number()
          .min(0.01, "Quantity is required and must be positive"),
        is_hdc: z.boolean().optional(),

        delivery_date: z.date({
          required_error: "PO Due Date is required",
          invalid_type_error: "Please select a valid date",
        }),
        remarks: z.string().min(1, "Remarks is required"),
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
  other_job_work: z.array(OtherJobWorkSchema).optional(),
});

interface AddPRProps {
  allSkus: Array<Product>;
  allInventory: Array<Inventory>;
  allOwners: Array<User>;
  allTypes: Array<any>;
  allDepartments: Array<any>;
  allReasons: Array<any>;

  extraChargesBifurcation: Array<ExtraChargesBifurcation>;
  otherJobWork: Array<any>;

  isEditable: boolean;

  allVendors: Array<User>;
}

type prForm = z.infer<typeof prFormSchema>;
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

const PROCESS_TYPES = [
  "Dying",
  "Hot fix",
  "Hand Embroidery",
  "machine Embroidery",
  "Stitching",
  "Hand Stitching",
  "Assembling",
  "Puff Band Finishing",
  "Cutting",
  "Packaging",
  "Fabric Printing",
];

export default function AddPRForm({
  allSkus,
  allInventory,
  extraChargesBifurcation,
  isEditable,
  otherJobWork,
  allVendors,
  allTypes = [],
  allDepartments = [],
  allReasons = [],
}: AddPRProps) {
  // States

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const [mrHistory, setMrHistory] = useState<Record<string, any[]>>({});
  const [loadingMR, setLoadingMR] = useState<Record<string, boolean>>({});

  const [showExtraCharges, setShowExtraCharges] = useState(false);

  const [loadingJobWork, setLoadingJobWork] = useState(false);
  const [jobWorkData, setJobWorkData] = useState<Record<string, JobWork[]>>({});
  const [showOtherJobWork, setShowOtherJobWork] = useState(false);
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);

  const [hdcRows, setHdcRows] = useState<{ [key: number]: boolean }>({});
  const [jobworkRows, setJobworkRows] = useState<{ [key: number]: boolean }>({});

  // this is my setup for Job work in add pr form so for this i had done some work but now i need your help for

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

  const OtherJobWorkItem = {
    vendor_code: "",
    skuid: "",
    qty: 0,
    cop_in_house: 0,
    cop_in_job: 0,
    vendor_rate: 0,
    remarks: "",
    bom_data: [
      {
        SelectedSkus: [""],
        unit_of_measure: "",
        quantity: 0,
        image_url: "",
        remarks: "",
      },
    ],
  };

  const createDefaultSkuItem = () => ({
    sku: "",
    uom: "",
    qty: 0,
    delivery_date: undefined,
    remarks: "",
    amount_before_tax: 0,
    tax: -1,
    amount_after_tax: 0,
    is_hdc: false,
  });

  const createDefaultExtraChargeItem = () => ({
    extra_charges: 0,
    extra_charges_remarks: "",
    tax: -1,
    extra_charges_amount: 0,
  });

  const createOtherJobWorkItem = () => ({
    vendor_code: "",
    skuid: "",
    qty: 0,
    cop_in_house: 0,
    cop_in_job: 0,
    vendor_rate: 0,
    remarks: "",
    bom_data: [
      {
        SelectedSkus: [""],
        unit_of_measure: "",
        quantity: 0,
        image_url: "",
        remarks: "",
      },
    ],
  });

  // Default form state
  const defaultFormState: Partial<prForm> = {
    is_priority: false,
    location: "",
    type: "",
    department: "",
    reason: "",
    sku_bifurcation: [createDefaultSkuItem()],
    extra_charges_bifurcation: [createDefaultExtraChargeItem()],
    other_job_work: [],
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

  const {
    fields: fieldsOtherJobWork,
    insert: insertOtherJobWork,
    remove: removeOtherJobWork,
  } = useFieldArray({
    control: form.control,
    name: "other_job_work",
  });

  useEffect(() => {
    const fetchLastUploadTime = async () => {
      try {
        const response = await OpenPurchaseOrderService.getLastUploadTime();
        setLastUploadTime(response.last_upload_time);
      } catch (error) {
        console.error("Error fetching last upload time:", error);
        setLastUploadTime(null);
      }
    };

    fetchLastUploadTime();
  }, []);

  useEffect(() => {
    if (showOtherJobWork && fieldsOtherJobWork.length === 0) {
      // If the section should be visible but there are no items, add one
      insertOtherJobWork(OtherJobWorkItem);
    } else if (!showOtherJobWork && fieldsOtherJobWork.length > 0) {
      // If the section should be hidden but has items, remove them all
      removeOtherJobWork();
    }
  }, [
    showOtherJobWork,
    fieldsOtherJobWork,
    insertOtherJobWork,
    removeOtherJobWork,
  ]);

  // Submit handler
  const router = useRouter();
  // Define a type for the payload being sent to the main PR API
  // This handles the type transformation for `delivery_date`
  interface PrPayloadType {
    sku_bifurcation: {
      sku: string;
      uom: string;
      qty: number;
      delivery_date: string; // The date is now a string for the API
      remarks: string;
    }[];
    // Include other top-level fields from your form that are part of the main API
    // such as extra_charges_bifurcation if that's also part of the main PR API
    extra_charges_bifurcation: any[]; // Or a more specific type
    // ... any other main PR fields
  }

  // All imports and other code remain the same.

  async function onSubmit(values: prForm) {
    setIsSubmitting(true);

    try {
      const { other_job_work, is_priority, ...mainPrData } = values;

      const cleanedExtraCharges = (mainPrData.extra_charges_bifurcation || []).map((c: any) => ({
        ...c,
        tax: (c.tax !== undefined && c.tax !== null && Number(c.tax) >= 0) ? Number(c.tax) : 0,
      }));

      const prPayload = {
        ...mainPrData,
        extra_charges_bifurcation: cleanedExtraCharges,
        is_priority: is_priority || false,
        sku_bifurcation: mainPrData.sku_bifurcation.map((sku) => ({
          ...sku,
          delivery_date: convertDBDateFormat(sku.delivery_date),
        })),
      } as PrPayloadType;

      const prResponse = await PRService.postCreatePR(prPayload);

      toast.success("PR data saved successfully!");

      const prid = prResponse.id;

      if (other_job_work && other_job_work.length > 0) {
        for (let i = 0; i < other_job_work.length; i++) {
          const jobWorkItem = other_job_work[i];

          const vendor = allVendors.find((v) => v.id === jobWorkItem.vendor_code);
          const sku = allSkus.find((s) => s.sku === jobWorkItem.skuid);

          if (!vendor || !sku) {
            toast.error(
              `Vendor or SKU not found for item at index ${i}. Please check your input.`,
            );
            return;
          }

          const allBomData = bomDataMap[i] || [];

          // selected items only
          const selectedBomData = allBomData.filter(
            (item: any) => item.is_selected,
          );

          // if nothing selected -> send all
          const chosenBom =
            selectedBomData.length > 0
              ? selectedBomData
              : allBomData;

          const finalBomData = chosenBom.map((b: any) => ({
            id: b.id || b.component_id,
            component_id: b.component_id || b.id,
            sku: b.sku || (Array.isArray(b.SelectedSkus) ? b.SelectedSkus[0] : b.SelectedSkus) || b.component_sku || "",
            name: b.name || b.component_name || "",
            quantity: Number(b.quantity ?? b.qty ?? 1),
            unit_of_measure: b.unit_of_measure || b.uom || "Nos",
            image_url: b.image_url || "",
            level: b.level ?? 1,
            is_selected: b.is_selected !== false,
          }));

          const jobWorkPayload = {
            prid: prid,
            vendor_code: vendor.id,
            skuid: sku.id,
            process_type: jobWorkItem.process_type,
            qty: jobWorkItem.qty,
            cop_in_house: jobWorkItem.cop_in_house,
            cop_in_job: jobWorkItem.cop_in_job,
            Vendor_rate: jobWorkItem.vendor_rate,
            vendor_rate: jobWorkItem.vendor_rate,
            remarks: jobWorkItem.remarks,
            bom_data: finalBomData,
            bomData: finalBomData,
          };

          console.log("Submitting Job Work item:", jobWorkPayload);
          await JobWorkService.postJobWork(jobWorkPayload);
        }

        toast.success("Pr with Job work  data saved successfully!");
      }

      router.push("/procurement/prs");
    } catch (error) {
      console.error("Submission Error: ", error);
      toast.error("An error occurred during submission. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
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

  const [bomDataMap, setBomDataMap] = useState<Record<number, any[]>>({});
  const [showBomDialogIndex, setShowBomDialogIndex] = useState<number | null>(null);

  const fetchBomData = async (skuId: number, rowIndex: number) => {
    try {
      const res = await ProductBomingService.getNewBomingByProductId(skuId);
      if (res && res.length > 0) {
        console.log(`BOM data for row ${rowIndex}`, res);
        const mapped = res.map((b: any) => ({
          ...b,
          is_selected: b.is_selected !== false,
        }));
        setBomDataMap((prev) => ({ ...prev, [rowIndex]: mapped }));
      } else {
        setBomDataMap((prev) => ({ ...prev, [rowIndex]: [] }));
      }
    } catch (error) {
      console.error("Failed to fetch BOM data:", error);
      setBomDataMap((prev) => ({ ...prev, [rowIndex]: [] }));
    }
  };

  const [selectedBoms, setSelectedBoms] = useState<any[]>([]);

  const handleSaveBOM = (selectedBomData: any[]) => {
    setSelectedBoms(selectedBomData);
  };

  // Handle form errors and show toasts
  const onError = (errors: any) => {
    console.log("Full Error Object:", errors); // Check the "path" array in the console

    // This will drill down into the nested errors
    Object.keys(errors).forEach((key) => {
      console.error(`Field ${key} has error:`, errors[key]);
    });

    const firstError = Object.entries(errors)[0];
    if (firstError) {
      toast.error("Validation Error: check console for details");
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

  // const skuBifurcation = form.watch("sku_bifurcation");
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

  useEffect(() => {
    const extraCharges = form.getValues("extra_charges_bifurcation");

    const shouldShow = extraCharges.some(
      (item) => item.extra_charges_remarks === "Raw Material Processing Charges",
    );

    setShowOtherJobWork(shouldShow);
  }, [form.watch("extra_charges_bifurcation")]);

  // Sku Options
  const skuOptions = useMemo(
    () =>
      allSkus.map((sku: any) => ({
        label: sku.sku,
        value: sku.sku,
      })),
    [allSkus],
  );

  // Sku Lookup for fast access (by sku code and id)
  const skuLookup = useMemo(
    () =>
      allSkus.reduce((acc: Record<string, any>, sku: any) => {
        acc[sku.sku] = sku;
        if (sku.id) acc[String(sku.id)] = sku;
        return acc;
      }, {}),
    [allSkus],
  );

  const [users, setUsers] = useState<Array<User>>([]);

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

  const vendorOptions = useMemo(() => {
    return allVendors
      .filter((vendor) => vendor.name) // This line prevents the 'trim' error
      .map((vendor) => ({
        label: vendor.name,
        value: vendor.id,
      }));
  }, [allVendors]);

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
    <TooltipProvider>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit, onError)}
          className="space-y-8 m-4"
        >
          {/* PR Level Settings - Optimized Header */}
          {/* PR Level Settings - Optimized Header */}
          <div className="flex flex-col p-5 mb-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm gap-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="h-8 w-1 bg-blue-600 rounded-full hidden md:block" />
                <h2 className="text-sm font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                  New Purchase Requisition
                </h2>
              </div>

              {/* Priority Toggle */}
              <FormField
                control={form.control}
                name="is_priority"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center space-x-3 space-y-0 bg-slate-50 dark:bg-slate-800 p-2 px-4 rounded-lg border border-slate-100">
                    <FormLabel className="text-xs font-semibold text-slate-500 cursor-pointer uppercase">
                      High Priority?
                    </FormLabel>
                    <FormControl>
                      <input
                        type="checkbox"
                        className="w-5 h-5 accent-red-600 cursor-pointer"
                        checked={field.value || false}
                        onChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            {/* Row for Location, Type, Dept, Reason */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-lg border border-slate-100">
              {/* Location */}
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-semibold text-slate-500">
                      Purchasing for Location
                    </FormLabel>

                    <Select
                      value={field.value} // ✅ controlled
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger className="bg-white dark:bg-slate-950 h-9">
                          <SelectValue placeholder="Select Location" />
                        </SelectTrigger>
                      </FormControl>

                      <SelectContent>
                        <SelectItem value="Ahmedabad">Ahmedabad</SelectItem>
                        <SelectItem value="Delhi">Delhi</SelectItem>
                      </SelectContent>
                    </Select>

                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* PO Type */}
              <FormField
                control={form.control}
                name="type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-semibold text-slate-500">
                      PR Type
                    </FormLabel>
                    <Combobox
                      options={allTypes.map((t: any) => ({
                        label: t.name,
                        value: t.name,
                      }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select Type"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* PO Department */}
              <FormField
                control={form.control}
                name="department"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-semibold text-slate-500">
                      PR Department
                    </FormLabel>
                    <Combobox
                      options={allDepartments.map((d: any) => ({
                        label: d.name,
                        value: d.name,
                      }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select Dept"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* PO Reason */}
              <FormField
                control={form.control}
                name="reason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-semibold text-slate-500">
                      PR Reason
                    </FormLabel>
                    <Combobox
                      options={allReasons.map((r: any) => ({
                        label: r.name,
                        value: r.name,
                      }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select Reason"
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
                          onChange={async (selectedValue) => {
                            field.onChange(selectedValue);

                            const selectedSku = skuLookup[selectedValue];

                            // Update UOM
                            if (selectedSku) {
                              form.setValue(
                                `sku_bifurcation.${index}.uom`,
                                selectedSku.unit_of_measure,
                              );
                            }
                            if (selectedSku && selectedSku.id) {
                              // Note: This assumes `previousPurchases` is accessible in scope
                              previousPurchases(selectedSku.id, selectedValue);
                            }
                            // Find if HDC
                            const isHdc = selectedValue.toLowerCase() === "hdc";

                            // 🚀 Set per-row HDC visibility
                            setHdcRows((prev) => ({
                              ...prev,
                              [index]: isHdc,
                            }));

                            // 🚀 Set per-row Job Work visibility
                            setJobworkRows((prev) => ({
                              ...prev,
                              [index]: isHdc, // only show when HDC
                            }));
                          }}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {(() => {
                    const currentSkuValue = form.watch(
                      `sku_bifurcation.${index}.sku`,
                    );
                    const selectedSku = skuLookup[currentSkuValue];

                    if (selectedSku && selectedSku.id) {
                      const status = getStockStatus(selectedSku);

                      return (
                        <div className="flex flex-col gap-y-1 mt-1.5 ml-1">
                          {selectedSku.name && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 line-clamp-1 cursor-help">
                                  {selectedSku.name}
                                </p>
                              </TooltipTrigger>
                              <TooltipContent
                                side="bottom"
                                className="max-w-[300px] break-words"
                              >
                                <p>{selectedSku.name}</p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                          <div className="flex flex-wrap gap-x-1.5 gap-y-1 items-center">
                            {/* 1. Stock Status Tag (Liquidation / Low Stock) */}
                            {status && (
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                                  status.label === "Liquidation"
                                    ? "bg-red-600 border-red-400"
                                    : "bg-orange-500 border-orange-400",
                                )}
                              >
                                {status.label}
                              </span>
                            )}

                            {/* 2. Utilization Tag Styling */}
                            {selectedSku.utilization_tag && (
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                                  selectedSku.utilization_tag === "HIGH"
                                    ? "bg-green-600 border-green-400"
                                    : "bg-orange-500 border-orange-400",
                                )}
                              >
                                U: {selectedSku.utilization_tag}
                              </span>
                            )}

                            {/* 3. Value Tag Styling (The one you provided) */}
                            {selectedSku.value_tag && (
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                                  selectedSku.value_tag === "HIGH"
                                    ? "bg-green-600 border-green-500"
                                    : "bg-orange-500 border-orange-400",
                                )}
                              >
                                V: {selectedSku.value_tag}
                              </span>
                            )}
                          </div>

                          <Link
                            href={`/product-master/products/${selectedSku.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-blue-500 hover:text-blue-700 hover:underline inline-block w-fit font-medium"
                          >
                            View Product Details
                          </Link>
                        </div>
                      );
                    }
                    return null;
                  })()}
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
                            step="any"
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
                      <FormItem>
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
                    onClick={() => insertSku(index + 1, createDefaultSkuItem())}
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
                        <div className="lg:col-span-3">
                          <div className="rounded-md p-3 border bg-yellow-50 dark:bg-yellow-900/20 shadow-sm">
                            <h4 className="text-sm font-semibold mb-2 text-yellow-800 dark:text-yellow-300">
                              Previous Purchases{" "}
                              {lastUploadTime && (
                                <div className="text-sm italic text-gray-500">
                                  Updated{" "}
                                  {formatDistanceToNow(new Date(lastUploadTime), {
                                    addSuffix: true,
                                  })}
                                </div>
                              )}
                            </h4>

                            <div className="max-h-55 overflow-y-auto divide-y divide-yellow-300/40 dark:divide-yellow-300/20">
                              {loadingMR[currentSku] ? (
                                <p className="p-9 text-sm text-gray-400">
                                  Loading MR data...
                                </p>
                              ) : mrHistory[currentSku]?.length > 0 ? (
                                mrHistory[currentSku]
                                  .sort((a, b) => b.is_lowest - a.is_lowest)
                                  .map((mr, idx) => (
                                    <div
                                      key={idx}
                                      className={`flex justify-between items-center px-3 py-1 text-sm ${mr.is_lowest
                                          ? "bg-green-50 dark:bg-green-900/20 border-l-4 border-green-500"
                                          : ""
                                        }`}
                                    >
                                      <div className="grid grid-cols-10 gap-20 w-full">
                                        <span>
                                          <b>POID:</b> {mr.id}
                                          {mr.is_lowest && (
                                            <span className="px-1.5 py-[1px] text-[10px] font-medium rounded bg-green-200 text-green-800 dark:bg-green-800/30 dark:text-green-300">
                                              Lowest
                                            </span>
                                          )}
                                        </span>
                                        <span className="col-span-2">
                                          <b>Vendor:</b>{" "}
                                          {mr.vendor_name ??
                                            `ID: ${mr.vendor_code}`}
                                        </span>

                                        <span>
                                          <b>Rate:</b> {mr.rate}
                                        </span>
                                        <span>
                                          <b>Order Qty:</b> {mr.qty}
                                        </span>
                                        <span>
                                          <b>Date:</b> {mr.date}
                                        </span>
                                        <span className="col-span-1">
                                          <b>Status:</b>{" "}
                                          {mr.is_open ? (
                                            <span className="font-semibold text-green-600 dark:text-green-400">
                                              Open
                                            </span>
                                          ) : (
                                            <span className="font-semibold text-red-600 dark:text-red-400">
                                              Closed
                                            </span>
                                          )}
                                        </span>
                                        <span>
                                          <b>Balance Qty:</b>{" "}
                                          {mr.balance_quantity ?? "N/A"}
                                        </span>
                                        <span>
                                          <b>Due Date:</b> {mr.due_date ?? "N/A"}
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
                  })()}
                {/* displaying the extra charges bifurcation */}

                {hdcRows[index] && (
                  <div className="col-span-full mt-4">
                    <h3 className="text-lg font-medium">Service Details</h3>

                    {fieldsExtraCharges.map((field, index) => (
                      <div
                        key={field.id}
                        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
                      >
                        {/* Extra Charges Remarks */}
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`extra_charges_bifurcation.${index}.extra_charges_remarks`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="required">
                                  Service Category
                                </FormLabel>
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

                                    {
                                      label: "Scrap Material",
                                      value: "Scrap Material",
                                    },
                                    {
                                      label: "Asset / Machinery",
                                      value: "Asset / Machinery",
                                    },
                                    {
                                      label: "Assets / Machinery",
                                      value: "Asset / Machinery",
                                    },

                                  ]}
                                  value={String(field.value)}
                                  // disabled={!isEditable}

                                  onChange={(e) => {
                                    field.onChange(e);

                                    // Extra safeguard to update state immediately
                                    const shouldShow =
                                      e === "Raw Material Processing Charges";
                                    setShowOtherJobWork(shouldShow);
                                  }}
                                  placeholder="Select Othere Services Remarks"
                                />
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        {/* Extra Charges */}
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`extra_charges_bifurcation.${index}.extra_charges`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="required">Charges</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter Extra Charges"
                                    type="number"
                                    step="any"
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

                        {/* Tax on Extra Charges */}
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`extra_charges_bifurcation.${index}.tax`}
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
                        </div>

                        {/* Extra Charges Amount */}
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`extra_charges_bifurcation.${index}.extra_charges_amount`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="required">
                                  Total Amount
                                </FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Extra Charges Amount"
                                    type="number"
                                    step="any"
                                    readOnly
                                    // disabled={!isEditable}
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
                              className="flex items-center justify-center p-2"
                            // disabled={!isEditable}
                            >
                              <Minus className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {jobworkRows[index] && (
                  <div className="col-span-full mt-4">
                    <h3 className="text-lg font-medium">Job Work Bifurcation</h3>
                    {fieldsOtherJobWork.map((field, index) => (
                      <div
                        key={field.id}
                        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
                      >
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.vendor_code`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Vendor Name</FormLabel>
                                <FormControl>
                                  <OptimizedCombobox
                                    options={
                                      vendorOptions.length > 0
                                        ? vendorOptions
                                        : [
                                          {
                                            label: "No vendors available",
                                            value: "",
                                          },
                                        ]
                                    }
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder="Type at least 3 characters to search Vendor Name"
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>

                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.skuid`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Sku Code</FormLabel>
                                <FormControl>
                                  <OptimizedCombobox
                                    options={
                                      skuOptions.length > 0
                                        ? skuOptions
                                        : [
                                          {
                                            label: "No Sku Codes available",
                                            value: "",
                                          },
                                        ]
                                    }
                                    value={field.value}
                                    onChange={async (selectedValue: string) => {
                                      field.onChange(selectedValue);

                                      const selectedSku = skuLookup[selectedValue];

                                      if (selectedSku?.id) {
                                        await fetchBomData(
                                          Number(selectedSku.id),
                                          index,
                                        );
                                      }
                                    }}
                                    placeholder="Type at least 3 characters to search Sku Code"
                                  />
                                </FormControl>
                                {(() => {
                                  const currentSkuValue = form.watch(
                                    `other_job_work.${index}.skuid`,
                                  );
                                  const selectedSku = skuLookup[currentSkuValue];
                                  if (selectedSku) {
                                    return (
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-1 line-clamp-1 cursor-help">
                                            {selectedSku.name}
                                          </p>
                                        </TooltipTrigger>
                                        <TooltipContent
                                          side="bottom"
                                          className="max-w-[300px] break-words"
                                        >
                                          <p>{selectedSku.name}</p>
                                        </TooltipContent>
                                      </Tooltip>
                                    );
                                  }
                                  return null;
                                })()}
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.qty`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Qty</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter Qty"
                                    type="number"
                                    step="any"
                                    {...field}
                                    value={field.value ?? ""}
                                    onChange={(e) => {
                                      // Convert to number manually if needed, or let Zod handle it
                                      const val =
                                        e.target.value === ""
                                          ? 0
                                          : Number(e.target.value);
                                      field.onChange(val);
                                    }}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>

                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.cop_in_house`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Cop In House</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter Cost of Production In House"
                                    type="number"
                                    step="any"
                                    {...field}
                                    value={field.value ?? ""}
                                    // Calculate Amount Before Tax
                                    onChange={(e) => {
                                      field.onChange(Number(e.target.value));
                                    }}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.cop_in_job`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Cop In Job</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter Cost of Production In Job"
                                    type="number"
                                    step="any"
                                    {...field}
                                    value={field.value ?? ""}
                                    // Calculate Amount Before Tax
                                    onChange={(e) => {
                                      field.onChange(Number(e.target.value));
                                    }}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.vendor_rate`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Vendor rate</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="Enter Cost of Vendor Rate"
                                    type="number"
                                    step="any"
                                    {...field}
                                    value={field.value ?? ""}
                                    // Calculate Amount Before Tax
                                    onChange={(e) => {
                                      field.onChange(Number(e.target.value));
                                    }}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        {/* Process Type Dropdown */}
                        <div className="w-full">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.process_type`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="font-semibold text-slate-700 dark:text-slate-300">
                                  Process Type
                                </FormLabel>
                                <Select
                                  onValueChange={field.onChange}
                                  defaultValue={field.value}
                                >
                                  <FormControl>
                                    <SelectTrigger className="w-full bg-white dark:bg-slate-950 border-slate-400 focus:ring-blue-500 transition-all">
                                      <SelectValue placeholder="Select a process..." />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent className="max-h-[250px] overflow-y-auto">
                                    {PROCESS_TYPES.map((type) => (
                                      <SelectItem
                                        key={type}
                                        value={type}
                                        className="cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        {type}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <div className="w-full ">
                          <FormField
                            control={form.control}
                            name={`other_job_work.${index}.remarks`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Remarks</FormLabel>
                                <FormControl>
                                  <Textarea
                                    placeholder="Enter Remarks"
                                    className="resize-y min-h-[80px] max-h-[200px] overflow-y-auto
            overflow-x-auto"
                                    {...field}
                                  />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                        <div className="w-full col-span-full space-y-4">
                          {bomDataMap[index]?.length > 0 ? (
                            <div>
                              <p className="text-green-600 font-medium">
                                BOM Data Found
                              </p>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="text-blue-600 underline"
                              onClick={() => setShowBomDialogIndex(index)}
                            >
                              Add BOM Data
                            </button>
                          )}

                          {/* ========================================================= */}
                          {/* SELECTED BOM TABLE */}
                          {/* ========================================================= */}

                          {bomDataMap[index]?.length > 0 && (
                            <div className="mt-4 overflow-x-auto rounded-md border">
                              <div className="flex items-center justify-between border-b bg-gray-50 px-4 py-2">
                                <h4 className="font-semibold">
                                  Selected BOM SKUs
                                </h4>

                                {/* SELECT ALL OPTION */}
                                <div className="flex items-center gap-2 text-sm">
                                  <input
                                    type="checkbox"
                                    checked={
                                      bomDataMap[index]?.every(
                                        (item: any) => item.is_selected,
                                      ) || false
                                    }
                                    onChange={(e) => {
                                      const checked = e.target.checked;

                                      const updatedBom =
                                        bomDataMap[index].map(
                                          (item: any) => ({
                                            ...item,
                                            is_selected: checked,
                                          }),
                                        );

                                      setBomDataMap((prev) => ({
                                        ...prev,
                                        [index]: updatedBom,
                                      }));

                                      form.setValue(
                                        `other_job_work.${index}.bom_data`,
                                        updatedBom,
                                      );
                                    }}
                                  />

                                  <span>Select All</span>
                                </div>
                              </div>

                              <table className="w-full table-auto">
                                <thead className="bg-gray-100">
                                  <tr>
                                    <th className="border px-3 py-2 text-center">
                                      Select
                                    </th>

                                    <th className="border px-3 py-2 text-left">
                                      SKU
                                    </th>

                                    <th className="border px-3 py-2 text-left">
                                      Unit of Measure
                                    </th>

                                    <th className="border px-3 py-2 text-left">
                                      Quantity
                                    </th>

                                    <th className="border px-3 py-2 text-left">
                                      Image
                                    </th>
                                  </tr>
                                </thead>

                                <tbody>
                                  {bomDataMap[index].map(
                                    (bomItem: any, i: number) => (
                                      <tr key={i}>
                                        {/* SELECT OPTION */}
                                        <td className="border px-3 py-2 text-center">
                                          <input
                                            type="checkbox"
                                            checked={
                                              bomItem.is_selected || false
                                            }
                                            onChange={(e) => {
                                              const updatedBom =
                                                bomDataMap[index].map(
                                                  (
                                                    item: any,
                                                    idx: number,
                                                  ) => {
                                                    if (idx !== i)
                                                      return item;

                                                    return {
                                                      ...item,
                                                      is_selected:
                                                        e.target.checked,
                                                    };
                                                  },
                                                );

                                              setBomDataMap((prev) => ({
                                                ...prev,
                                                [index]: updatedBom,
                                              }));

                                              form.setValue(
                                                `other_job_work.${index}.bom_data`,
                                                updatedBom,
                                              );
                                            }}
                                          />
                                        </td>

                                        <td className="border px-3 py-2">
                                          {bomItem.sku}
                                        </td>

                                        <td className="border px-3 py-2">
                                          {bomItem.unit_of_measure}
                                        </td>

                                        <td className="border px-3 py-2">
                                          {bomItem.quantity}
                                        </td>

                                        <td className="border px-3 py-2">
                                          {bomItem.image_url ? (
                                            <img
                                              src={bomItem.image_url}
                                              alt={bomItem.sku}
                                              className="w-12 h-12 rounded object-cover"
                                            />
                                          ) : (
                                            <span>N/A</span>
                                          )}
                                        </td>
                                      </tr>
                                    ),
                                  )}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {/* ========================================================= */}
                          {/* BOM DIALOG */}
                          {/* ========================================================= */}

                          {showBomDialogIndex === index && (
                            <Dialog
                              open={true}
                              onOpenChange={(open) =>
                                !open && setShowBomDialogIndex(null)
                              }
                            >
                              <DialogContent className="max-w-2xl">
                                <DialogHeader>
                                  <DialogTitle>
                                    Add BOM Data for Row {index}
                                  </DialogTitle>
                                </DialogHeader>

                                <JobBomSelectionDialog
                                  bomingSkus={allSkus}
                                  bombingFormState={
                                    bomDataMap[index] || []
                                  }
                                  handleBombingFormChange={(
                                    updatedData,
                                  ) => {
                                    setBomDataMap((prev) => ({
                                      ...prev,
                                      [index]: updatedData,
                                    }));
                                  }}
                                  isLoadingSkus={false}
                                  bombingMessage=""
                                />

                                <div className="flex justify-end mt-4 space-x-4">
                                  <Button
                                    variant="outline"
                                    onClick={() =>
                                      setShowBomDialogIndex(null)
                                    }
                                  >
                                    Cancel
                                  </Button>

                                  <Button
                                    onClick={() => {
                                      form.setValue(
                                        `other_job_work.${index}.bom_data`,
                                        bomDataMap[index],
                                      );

                                      setShowBomDialogIndex(null);
                                    }}
                                  >
                                    Save BOM Data
                                  </Button>
                                </div>
                              </DialogContent>
                            </Dialog>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              insertOtherJobWork(index + 1, OtherJobWorkItem)
                            }
                            className="flex items-center justify-center p-2"
                          // disabled={!isEditable}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                          {fieldsOtherJobWork.length > 1 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => removeOtherJobWork(index)}
                              className="flex items-center justify-center p-2"
                            // disabled={!isEditable}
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
    </TooltipProvider>
  );
}
