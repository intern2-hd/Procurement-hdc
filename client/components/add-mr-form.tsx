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
import { differenceInDays, format, isValid, parseISO } from "date-fns";
import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { Product, UsersService } from "@/middleware";
import { MrSkuBifurcationRow } from "./MrSkuBifurcationRow";
import { TooltipProvider } from "./ui/tooltip";
import {
  DeliveryTimelineSection,
  AvailableSkuInfo,
} from "./procurement/DeliveryTimelineSection";
import { MRDeliveryTimeline } from "@/middleware/models/procurement/MRDeliveryTimeline";
import { PaymentTimelineSection } from "./procurement/PaymentTimelineSection";
import { MRPaymentTimeline } from "@/middleware/models/procurement/MRPaymentTimeline";
import {
  getClipboard,
  useClipboard,
  clearClipboard,
} from "@/lib/procurementClipboard";

import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";

const advanceBifurcationSchema = z
  .object({
    unit_type: z.enum(["Percentage", "Amount"]),
    value: z.coerce
      .number()
      .min(0, "Value must be positive")
      .max(100, "Percentage cannot exceed 100")
      .optional(), // Percentage value
    due_date: z.date({
      required_error: "Due Date is required",
      invalid_type_error: "Please select a valid date",
    }),
    calculated_amount: z.coerce
      .number()
      .min(0, "Calculated Amount must be positive"), // Actual calculated amount
  })
  .superRefine((data, ctx) => {
    // Custom validation for 'Percentage' type
    if (data.unit_type === "Percentage" && (!data.value || data.value <= 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Percentage value is required and must be positive.",
        path: ["value"],
      });
    }
    // Custom validation for 'Amount' type
    if (data.unit_type === "Amount" && data.calculated_amount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Fixed Amount is required and must be greater than zero.",
        path: ["calculated_amount"],
      });
    }
  });

const mrFormSchema = z
  .object({
    details: z.string().min(1, "MR Details is required").max(500),
    owner: z.string().min(1, "MR Owner is required"),
    vendor_code: z.string().min(1, "Vendor Code is required").max(500),
    vendor_coordinator: z.string().min(1, "Vendor Coordinator is required"),
    po_due_date: z.date({
      required_error: "PO Due Date is required",
      invalid_type_error: "Please select a valid date",
    }),
    purchase_state: z.string().min(1, "Purchase State is required").max(100),
    payment_terms: z.string().min(1, "Payment Terms is required").max(200),
    is_advance: z.string().min(1, "Advance Payment selection is required"),
    advance_bifurcation: z.any(),

    // Quality and Return Terms
    apply_quality_return_terms: z.boolean().default(false),
    quality_return_terms: z
      .object({
        return_allowed: z.boolean().default(true),
        replacement_allowed: z.boolean().default(true),
        replacement_days_limit: z.coerce.number().optional(),
        fault_tolerance_percentage: z.coerce.number().optional(),
        transport_cost_responsibility: z
          .enum(["VENDOR", "COMPANY", "SPLIT"])
          .default("VENDOR"),
        vendor_transport_percentage: z.coerce.number().optional(),
        company_transport_percentage: z.coerce.number().optional(),
        mode_of_transportation: z.string().optional(),
      })
      .optional(),

    // Logistic Details (First Delivery Transportation)
    logistic_details: z
      .object({
        logistic_cost_bearer: z.enum(["VENDOR", "COMPANY", "SPLIT"]).default("VENDOR"),
        logistic_vendor_percentage: z.coerce.number().min(0).max(100).optional(),
        logistic_company_percentage: z.coerce.number().min(0).max(100).optional(),
        logistic_mode_of_transport: z.string().optional(),
      })
      .optional(),

    grn: z.boolean().optional(),
    delivery_timeline: z
      .array(
        z.object({
          id: z.number().optional(),
          delivery_label: z.string().optional(),
          sku: z.string().optional(),
          delivery_date: z.string().optional(),
          quantity: z.coerce.number().optional(),
        }),
      )
      .optional(),

    payment_timeline: z
      .array(
        z.object({
          id: z.number().optional(),
          payment_label: z.string().optional(),
          payment_date: z.string().optional(),
          amount: z.coerce.number().optional(),
        }),
      )
      .optional(),

    sku_bifurcation: z
      .array(
        z.object({
          prid: z.coerce.number().optional(),
          rfqid: z.coerce.number().optional(),
          pr_line_item_id: z.coerce.number().optional(),
          sku: z.string().min(1, "SKU is required"),
          uom: z.string().min(1, "UOM is required"),
          rate: z.coerce
            .number()
            .min(0.01, "Rate is required and must be positive"),
          qty: z.coerce
            .number()
            .min(0.01, "Quantity is required and must be positive"),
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
          remarks: z.string().optional(),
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
  })
  .superRefine((data, ctx) => {
    // 1. If advance is NOT checked, skip validation and wipe errors
    if (data.is_advance !== "true") {
      return;
    }

    // 2. If advance IS checked, advance_bifurcation must be valid
    if (!data.advance_bifurcation || data.advance_bifurcation.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Advance bifurcation is required when advance is selected",
        path: ["advance_bifurcation"],
      });
    }
  })
  .superRefine((data, ctx) => {
    if (data.is_advance === "true") {
      const totalAdvance = (data.advance_bifurcation || []).reduce(
        (sum: number, adv: any) => sum + (Number(adv.calculated_amount) || 0),
        0,
      );

      if (totalAdvance <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Advance amount cannot be 0 when advance payment is enabled.",
          path: ["advance_bifurcation"],
        });
      }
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
  allUsers?: Array<User>;
  pendingMRs: Array<{
    prid: number;
    is_urgent: boolean;
    location: string | null;
    type: string | null;
    department: string | null;
    reason: string | null;
    skus: Array<{
      id: number;
      skuid: number;
      sku: string;
      qty: number;
      rfqid: number;
      rate: number | null;
      remarks?: string;
      available_stock?: number;
      drr?: number;
      max_stock?: number;
      lead_time?: number;
      value_tag?: string;
      utilization_tag?: string;
    }>;
  }>;
}

export type mrForm = z.infer<typeof mrFormSchema>;

// Helper to efficiently get all used PR/RFQ/Unique ID pairs
const getUsedSkus = (bifurcation: mrForm["sku_bifurcation"]) => {
  return bifurcation
    .filter((r) => r.prid && r.rfqid && r.pr_line_item_id) // Filter by unique ID field
    .map((r) => ({
      prid: r.prid,
      rfqid: r.rfqid,
      id: r.pr_line_item_id, // Use the unique ID for tracking usage
    }));
};

// CRITICAL: Export the filtering function so the child component can use it and memoize the call.
export const getFilteredSkuOptions = (
  prid: number,
  rfqid: number,
  currentIndex: number,
  pendingMRs: AddMRProps["pendingMRs"],
  formWatch: (typeof useForm<mrForm>)["watch"],
  currentFormFields: mrForm["sku_bifurcation"],
) => {
  const pr = pendingMRs.find((p) => p.prid === prid);
  if (!pr) return [];

  // Filter based on the unique line item ID
  const usedIds = currentFormFields
    .filter(
      (r, i) =>
        i !== currentIndex &&
        r.prid === prid &&
        r.rfqid === rfqid &&
        r.pr_line_item_id,
    )
    .map((r) => r.pr_line_item_id);

  const currentRowId = formWatch(`sku_bifurcation.${currentIndex}.pr_line_item_id`);

  const rawOptions = pr.skus
    .filter((s) => s.rfqid === rfqid)
    .map((item) => ({
      label: `${item.sku} (${item.qty} Qty)`,
      value: String(item.id),
      disabled: usedIds.includes(item.id) && item.id !== currentRowId,
    }));

  // Deduplicate by value — guards against multi-vendor join producing duplicate ids
  const seen = new Set<string>();
  return rawOptions.filter((opt) => {
    if (seen.has(opt.value)) return false;
    seen.add(opt.value);
    return true;
  });
};

export default function AddMRForm({
  allVendors,
  allSkus,
  allTypes,
  allDepartments,
  allReasons,
  allLocations,
  allInventory,
  allUsers = [],
  pendingMRs,
}: AddMRProps) {
  // States
  const [submitting, setSubmitting] = useState(false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Helpers for default form state
  const defaultSkuItem = {
    prid: undefined,
    rfqid: undefined,
    pr_line_item_id: undefined,
    sku: "",
    uom: "",
    rate: 0,
    qty: 0,
    amount_before_tax: 0,
    tax: -1,
    amount_after_tax: 0,
    comparative_statement: "N/A",
    remarks: "",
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
  const defaultAdvanceItem = {
    unit_type: "Percentage",
    value: 0,
    due_date: new Date(),
    calculated_amount: 0,
  };

  // Default Form State
  const defaultFormState: Partial<mrForm> = {
    details: "",
    vendor_code: "",
    vendor_coordinator: "",
    owner: "",
    po_due_date: undefined,
    purchase_state: "",
    payment_terms: "",
    apply_quality_return_terms: false,
    quality_return_terms: {
      return_allowed: true,
      replacement_allowed: true,
      replacement_days_limit: undefined,
      fault_tolerance_percentage: undefined,
      transport_cost_responsibility: "VENDOR",
      vendor_transport_percentage: undefined,
      company_transport_percentage: undefined,
      mode_of_transportation: "Road",
    },
    logistic_details: {
      logistic_cost_bearer: "VENDOR",
      logistic_vendor_percentage: undefined,
      logistic_company_percentage: undefined,
      logistic_mode_of_transport: "Road",
    },
    is_advance: "",
    advance_bifurcation: [defaultAdvanceItem],
    sku_bifurcation: [defaultSkuItem],
    extra_charges_bifurcation: [defaultExtraChargeItem],
    amount_bifurcation: [defaultAmountBifurcationItem],
    delivery_timeline: [],
    payment_timeline: [],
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
  const {
    fields: fieldsSku,
    insert: insertSku,
    replace: replaceSku,
  } = useFieldArray({
    control: form.control,
    name: "sku_bifurcation",
  });

  // Auto-fill header fields from a selected PR
  const handlePrSelected = (prid: number) => {
    const pr = pendingMRs.find((p) => p.prid === prid);
    if (!pr) return;
    if (pr.type) form.setValue("type", pr.type, { shouldValidate: false });
    if (pr.department)
      form.setValue("department", pr.department, { shouldValidate: false });
    if (pr.reason) form.setValue("reason", pr.reason, { shouldValidate: false });
    if (pr.location)
      form.setValue("location", pr.location, { shouldValidate: false });
  };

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
  const {
    fields: fieldsAdvance,
    insert: insertAdvance,
    remove: removeAdvance,
  } = useFieldArray({
    control: form.control,
    name: "advance_bifurcation",
  });

  // Sku Lookup for fast access
  const skuLookup = useMemo(
    () =>
      allSkus.reduce((acc: Record<string, any>, sku: any) => {
        acc[sku.sku] = sku;
        return acc;
      }, {}),
    [allSkus],
  );

  // Memoized available SKUs for Delivery Timeline from sku_bifurcation
  const watchedSkuBifurcation = form.watch("sku_bifurcation") || [];
  const availableSkus: AvailableSkuInfo[] = useMemo(() => {
    return watchedSkuBifurcation
      .filter((item) => !!item && !!item.sku)
      .map((item) => ({
        sku: item.sku,
        name: skuLookup[item.sku]?.name || "",
        totalQty: Number(item.qty) || 0,
        skuid: skuLookup[item.sku]?.id,
      }));
  }, [watchedSkuBifurcation, skuLookup]);

  // Extract delivery parts for linking to payment milestones
  const watchedDeliveryTimeline = form.watch("delivery_timeline") || [];
  const deliveryParts = useMemo(() => {
    const partsMap = new Map<string, string>();
    watchedDeliveryTimeline.forEach((item) => {
      const label = item.delivery_label || "Delivery 1";
      if (!partsMap.has(label)) {
        partsMap.set(label, item.delivery_date || "");
      }
    });
    if (partsMap.size === 0) {
      const poDate = form.getValues("po_due_date");
      const defaultDateStr = poDate
        ? convertDBDateFormat(poDate)
        : format(new Date(), "yyyy-MM-dd");
      partsMap.set("Delivery 1", defaultDateStr);
    }
    return Array.from(partsMap.entries()).map(([label, date]) => ({ label, date }));
  }, [watchedDeliveryTimeline, form]);

  // Handler for Delivery Timeline change: auto-sync last delivery date into PO Due Date
  const handleDeliveryTimelineChange = (newTimeline: MRDeliveryTimeline[]) => {
    form.setValue("delivery_timeline", newTimeline, { shouldDirty: true });

    const validDates = newTimeline
      .map((t) => t.delivery_date)
      .filter((d): d is string => !!d);

    if (validDates.length > 0) {
      const lastEntryDate = validDates[validDates.length - 1];
      const parsedDate = parseISO(lastEntryDate);
      if (isValid(parsedDate)) {
        form.setValue("po_due_date", parsedDate, {
          shouldValidate: true,
          shouldDirty: true,
        });
      }
    }
  };

  // Handler for Payment Timeline change with two-way sync to Advance Payment terms
  const handlePaymentTimelineChange = (newTimeline: MRPaymentTimeline[]) => {
    form.setValue("payment_timeline", newTimeline, { shouldDirty: true });

    const advanceRows = newTimeline.filter((row) => row.payment_label === "Advance");
    if (advanceRows.length > 0) {
      form.setValue("is_advance", "true", { shouldValidate: true, shouldDirty: true });

      const newAdvanceBifurcation = advanceRows.map((adv) => {
        let advDueDate = new Date();
        if (adv.payment_date) {
          try {
            const parsed = parseISO(adv.payment_date);
            if (isValid(parsed)) advDueDate = parsed;
          } catch {
            // fallback
          }
        }
        return {
          unit_type: "Amount",
          value: Number(adv.amount) || 0,
          due_date: advDueDate,
          calculated_amount: Number(adv.amount) || 0,
        };
      });

      form.setValue("advance_bifurcation", newAdvanceBifurcation, {
        shouldValidate: true,
        shouldDirty: true,
      });
    } else {
      // If no row is marked as Advance, auto-switch advance off
      if (form.getValues("is_advance") === "true") {
        form.setValue("is_advance", "false", { shouldValidate: true, shouldDirty: true });
        form.setValue("advance_bifurcation", [], { shouldValidate: true, shouldDirty: true });
      }
    }
  };

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: mrForm) {
    // 1. Recalculate and validate fresh PO Total Amount (SKUs After Tax + Extra Charges After Tax)
    const freshSkuTotal = (values.sku_bifurcation || []).reduce((sum, item) => {
      const rate = Number(item.rate) || 0;
      const qty = Number(item.qty) || 0;
      const tax = Number(item.tax) || 0;
      const afterTax = item.amount_after_tax !== undefined && item.amount_after_tax > 0
        ? Number(item.amount_after_tax)
        : Number(((rate * qty) * (1 + tax / 100)).toFixed(2));
      return sum + afterTax;
    }, 0);

    const freshExtraChargesTotal = (values.extra_charges_bifurcation || []).reduce((sum, item) => {
      const extra = Number(item.extra_charges) || 0;
      const tax = Number(item.tax) || 0;
      const afterTax = item.extra_charges_amount !== undefined && item.extra_charges_amount > 0
        ? Number(item.extra_charges_amount)
        : Number((extra * (1 + tax / 100)).toFixed(2));
      return sum + afterTax;
    }, 0);

    const calculatedTotalPO = Number((freshSkuTotal + freshExtraChargesTotal).toFixed(2));
    const totalPO = calculatedTotalPO > 0 ? calculatedTotalPO : (values.total_amount || 0);

    // 2. Validate Payment Timeline vs Total PO Amount
    const paymentTimelineItems = values.payment_timeline || [];
    if (paymentTimelineItems.length > 0 && totalPO > 0) {
      const totalScheduled = paymentTimelineItems.reduce(
        (sum, item) => sum + (Number(item.amount) || 0),
        0
      );
      const diff = Math.abs(Math.round(totalScheduled * 100) - Math.round(totalPO * 100)) / 100;
      if (diff > 1) {
        toast.error(
          `Total scheduled payment (₹${totalScheduled.toLocaleString("en-IN")}) must match the Total PO Amount (₹${totalPO.toLocaleString("en-IN")})! Current difference: ₹${diff.toLocaleString("en-IN")}`
        );
        return;
      }
    }

    // 3. Validate Delivery Timeline Quantity vs PO Total Quantity
    const deliveryTimelineItems = values.delivery_timeline || [];
    if (deliveryTimelineItems.length > 0) {
      const totalPOQty = (values.sku_bifurcation || []).reduce(
        (sum, item) => sum + (Number(item.qty) || 0),
        0
      );
      const totalScheduledQty = deliveryTimelineItems.reduce(
        (sum, item) => sum + (Number(item.quantity) || 0),
        0
      );

      if (Math.abs(totalScheduledQty - totalPOQty) > 0.001) {
        toast.error(
          `Delivery schedule total quantity (${totalScheduledQty.toLocaleString()} units) must match the Total PO quantity (${totalPOQty.toLocaleString()} units)!`
        );
        return;
      }

      // Validate per-SKU scheduled quantities
      const skuOrderedMap: Record<string, number> = {};
      (values.sku_bifurcation || []).forEach((item) => {
        if (item.sku) {
          skuOrderedMap[item.sku] = (skuOrderedMap[item.sku] || 0) + (Number(item.qty) || 0);
        }
      });
      const skuScheduledMap: Record<string, number> = {};
      deliveryTimelineItems.forEach((item) => {
        if (item.sku) {
          skuScheduledMap[item.sku] = (skuScheduledMap[item.sku] || 0) + (Number(item.quantity) || 0);
        }
      });

      for (const [sku, orderedQty] of Object.entries(skuOrderedMap)) {
        const scheduled = skuScheduledMap[sku] || 0;
        if (Math.abs(scheduled - orderedQty) > 0.001) {
          toast.error(
            `Delivery quantity for SKU "${sku}" (${scheduled} scheduled) must match ordered quantity (${orderedQty} units)!`
          );
          return;
        }
      }
    }

    // Set loading true
    setSubmitting(true);

    const dataToSend = {
      ...values,
      vendor_coordinator: Number(values.vendor_coordinator),
      po_due_date: convertDBDateFormat(values.po_due_date),
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        rate: Number(sku.rate.toFixed(2)),
      })),
      amount_bifurcation: values.amount_bifurcation.map((amount) => ({
        ...amount,
        amount_month: convertDBDateFormat(amount.amount_month),
      })),
      delivery_timeline: (values.delivery_timeline ?? []).map((tl) => ({
        delivery_label: tl.delivery_label || undefined,
        sku: tl.sku || undefined,
        delivery_date: tl.delivery_date || convertDBDateFormat(values.po_due_date),
        quantity: Number((Number(tl.quantity) || 0).toFixed(2)),
      })),
      payment_timeline: (values.payment_timeline ?? []).map((pt) => ({
        payment_label: pt.payment_label || undefined,
        payment_date: pt.payment_date || convertDBDateFormat(values.po_due_date),
        amount: Number((Number(pt.amount) || 0).toFixed(2)),
        credit_days: pt.credit_days !== undefined && pt.credit_days !== null ? Number(pt.credit_days) : undefined,
        linked_delivery_label: pt.linked_delivery_label || undefined,
      })),
      is_advance: values.is_advance === "true",
      advance_bifurcation:
        values.is_advance === "true"
          ? (values.advance_bifurcation ?? []).map((advance) => ({
              ...advance,
              due_date: convertDBDateFormat(advance.due_date),
              value: Number((Number(advance.value) || 0).toFixed(2)), // Ensure value is rounded/sent as number
              calculated_amount: Number(
                (Number(advance.calculated_amount) || 0).toFixed(2),
              ),
            }))
          : [],
    };
    console.log(dataToSend);
    try {
      // Await so we can handle errors synchronously
      await MRService.postCreateMR(dataToSend);

      // Broadcast update so PR page can reactively update without a full reload
      const pr_line_item_ids = values.sku_bifurcation
        .filter((sku) => sku.pr_line_item_id)
        .map((sku) => sku.pr_line_item_id);

      if (pr_line_item_ids.length > 0) {
        localStorage.setItem(
          "procurement_updated",
          JSON.stringify({
            type: "mr",
            prid: values.sku_bifurcation[0].prid,
            pr_line_item_ids,
            timestamp: Date.now(),
          }),
        );
      }

      toast.success("MR Form submitted successfully!");
      router.push("/procurement/mrs");
    } catch (err: any) {
      // Standardize extraction of server message:
      // - OpenAPI client may attach error.body or error.response
      // - fetch/axios shaped errors vary
      let serverMessage = "Failed to submit MR. Please try again.";

      // try common shapes
      if (!err) {
        serverMessage = "Unknown error occurred.";
      } else if (typeof err === "string") {
        serverMessage = err;
      } else if (err?.body?.message) {
        serverMessage = err.body.message;
      } else if (err?.response?.data?.message) {
        serverMessage = err.response.data.message;
      } else if (err?.response?.body?.message) {
        serverMessage = err.response.body.message;
      } else if (err?.message) {
        // sometimes message contains HTTP status text
        serverMessage = err.message;
      } else if (err?.status && err?.statusText) {
        serverMessage = `${err.status} ${err.statusText}`;
      }

      // Show toast and optionally mark form error
      toast.error(serverMessage);

      // You can also populate react-hook-form global error (optional)
      // form.setError("details", { type: "server", message: serverMessage });
      console.error("MR Submitting Error: ", err);
    } finally {
      setSubmitting(false);
    }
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

  // Vendor Coordinator Options (Compulsory)
  const coordinatorOptions = useMemo(
    () =>
      allUsers.map((u: any) => ({
        label: u.name ? `${u.name} (${u.email})` : u.email,
        value: String(u.id),
      })),
    [allUsers],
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
    // if (form.getValues("is_advance")) {
    //     // Iterate over all existing advance rows to recalculate them with the new Base Amount
    //     form.getValues("advance_bifurcation")?.forEach((_, advanceIndex) => {
    //         calculateAdvanceAmount(advanceIndex, calculateBaseAmount);
    //     });
    // }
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
    // if (form.getValues("is_advance")) {
    //     form.getValues("advance_bifurcation")?.forEach((_, advanceIndex) => {
    //         calculateAdvanceAmount(advanceIndex, calculateBaseAmount);
    //     });
    // }
  };

  const [baseAmount, setBaseAmount] = useState(0);

  // Real-time clipboard hook
  const { clipboardExists, clipboardData } = useClipboard("mr");

  useEffect(() => {
    const subscription = form.watch((values) => {
      const skus = values.sku_bifurcation || [];
      const skuTotal = skus.reduce(
        // FIX: Ensure we parse the value to a number
        (sum, sku) => sum + (Number(sku.amount_before_tax) || 0),
        0,
      );
      const extraCharges = values.extra_charges_bifurcation || [];
      const extraChargesTotal = extraCharges.reduce(
        // FIX: Ensure we parse the value to a number
        (sum, extra_charge) => sum + (Number(extra_charge.extra_charges) || 0),
        0,
      );
      const newBase = skuTotal + extraChargesTotal;
      setBaseAmount(newBase);
    });

    return () => subscription.unsubscribe();
  }, [form]);
  // Recalculate whenever SKUs change

  // 2. Function to calculate a single advance amount
  const calculateAdvanceAmount = (index: number) => {
    const unitType = form.getValues(`advance_bifurcation.${index}.unit_type`);
    const value = Number(form.getValues(`advance_bifurcation.${index}.value`)) || 0;

    if (unitType === "Percentage") {
      const calculated = (baseAmount * value) / 100;
      form.setValue(
        `advance_bifurcation.${index}.calculated_amount`,
        Number(calculated.toFixed(2)),
        { shouldValidate: true, shouldDirty: true },
      );
    }
  };

  // 3. Effect to automatically update advance amounts when base amount changes
  // Recalculate whenever baseAmount changes
  useEffect(() => {
    if (form.getValues("is_advance") === "true") {
      fieldsAdvance.forEach((_, index) => {
        calculateAdvanceAmount(index);
      });
    }
  }, [baseAmount, form.watch("is_advance")]);

  const usedSkusForDependency = form.watch("sku_bifurcation").map((field) => ({
    prid: field.prid,
    rfqid: field.rfqid,
    id: field.pr_line_item_id, // Watch the new field
  })); // Rework getRfqOptions to use the unique ID check

  const getRfqOptions = (prid: number, currentIndex: number) => {
    const pr = pendingMRs.find((p) => p.prid === prid);
    if (!pr) return []; // Recalculate based on current form state

    const used = getUsedSkus(form.getValues("sku_bifurcation")); // Group PR line item IDs by RFQ

    const rfqGroups = pr.skus.reduce((acc: any, s) => {
      // Store the unique line item ID (s.id) in the group
      acc[s.rfqid] = acc[s.rfqid] ? [...acc[s.rfqid], s.id] : [s.id];
      return acc;
    }, {});

    return Object.keys(rfqGroups).map((rfqidStr) => {
      const rfqid = Number(rfqidStr);
      const allUniqueIds = rfqGroups[rfqid]; // Check how many of these unique IDs are used by other rows
      const usedUniqueIds = used
        .filter((u) => u.prid === prid && u.rfqid === rfqid)
        .map((u) => u.id); // Get the unique IDs used in other rows

      const isRfqExhausted = usedUniqueIds.length >= allUniqueIds.length;

      return {
        label: rfqidStr,
        value: rfqidStr,
        disabled: isRfqExhausted,
      };
    });
  }; // The PrOptions relies on the optimized dependency array

  const prOptions = useMemo(() => {
    return pendingMRs.map((pr) => {
      const rfqOptions = getRfqOptions(pr.prid, -1);
      const isPrExhausted = rfqOptions.every((r) => r.disabled);
      const label = pr.is_urgent ? `${pr.prid} - URGENT` : `${pr.prid}`;
      return {
        label: label,
        value: String(pr.prid),
        disabled: isPrExhausted,
      };
    });
  }, [pendingMRs, usedSkusForDependency]);

  if (!pendingMRs || pendingMRs.length === 0) {
    return (
      <p className="flex items-center justify-center text-sm text-red-600 font-medium">
        No pending POs available to create PO.
      </p>
    );
  }

  return (
    <TooltipProvider>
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

            {/* Vendor Coordinator (Compulsory) */}
            <div className="w-full">
              <FormField
                control={form.control}
                name="vendor_coordinator"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="required font-semibold text-rose-700">
                      Vendor Coordinator
                    </FormLabel>
                    <OptimizedCombobox
                      options={coordinatorOptions}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select assigned Vendor Coordinator *"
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
                      onChange={(selectedDate) => {
                        field.onChange(selectedDate);
                        if (selectedDate && isValid(selectedDate)) {
                          const dateStr = format(selectedDate, "yyyy-MM-dd");
                          const currentTimeline = form.getValues("delivery_timeline") || [];
                          if (currentTimeline.length > 0) {
                            const updatedTimeline = [...currentTimeline];
                            const lastIdx = updatedTimeline.length - 1;
                            updatedTimeline[lastIdx] = {
                              ...updatedTimeline[lastIdx],
                              delivery_date: dateStr,
                            };
                            form.setValue("delivery_timeline", updatedTimeline, { shouldDirty: true });
                          }
                        }
                      }}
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
            {/* Advance Payment Dropdown */}
            <div className="w-full">
              <FormField
                control={form.control}
                name="is_advance"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="required">
                      Advance Payment Required ?
                    </FormLabel>
                    <Select
                      onValueChange={(val: "true" | "false") => {
                        field.onChange(val);

                        // Logic to clear/add advance bifurcation and sync payment timeline
                        if (val === "false") {
                          form.setValue("advance_bifurcation", []);
                          const currentPaymentTimeline = form.getValues("payment_timeline") || [];
                          if (currentPaymentTimeline.some((p) => p.payment_label === "Advance")) {
                            const updatedPT = currentPaymentTimeline.map((p) => ({
                              ...p,
                              payment_label: p.payment_label === "Advance" ? "Post-paid" : p.payment_label,
                            }));
                            form.setValue("payment_timeline", updatedPT, { shouldDirty: true });
                          }
                        } else {
                          form.setValue("advance_bifurcation", [
                            defaultAdvanceItem,
                          ]);
                          const currentPaymentTimeline = form.getValues("payment_timeline") || [];
                          if (currentPaymentTimeline.length > 0 && !currentPaymentTimeline.some((p) => p.payment_label === "Advance")) {
                            const updatedPT = [...currentPaymentTimeline];
                            updatedPT[0] = { ...updatedPT[0], payment_label: "Advance" };
                            form.setValue("payment_timeline", updatedPT, { shouldDirty: true });
                          }
                        }
                      }}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select Advance Status" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="true">Yes, Required</SelectItem>
                        <SelectItem value="false">No, Not Required</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>
          {form.watch("is_advance") === "true" && (
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Advance Payment Terms</h3>
              {/* <p className="text-sm text-gray-500">
            Base Amount for Percentage Calculation:
            **₹{calculateBaseAmount.toFixed(2)}** (Sum of all 'Amount Before Tax' from SKUs)
        </p> */}

              {fieldsAdvance.map((field, index) => (
                <div
                  key={field.id}
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
                >
                  {/* 1. Unit Type (Percentage / Amount) */}
                  <div className="w-full">
                    <FormField
                      control={form.control}
                      name={`advance_bifurcation.${index}.unit_type`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="required">Unit Type</FormLabel>
                          <Select
                            onValueChange={(val: "Percentage" | "Amount") => {
                              field.onChange(val);
                              // Reset calculation/trigger validation on change
                              form.setValue(
                                `advance_bifurcation.${index}.value`,
                                0,
                              );
                              form.setValue(
                                `advance_bifurcation.${index}.calculated_amount`,
                                0,
                              );
                              calculateAdvanceAmount(index);
                            }}
                            defaultValue={field.value}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select Unit Type" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="Percentage">Percentage</SelectItem>
                              <SelectItem value="Amount">Amount</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* 2. Value (Percentage Input) - Visible only if Percentage is selected */}
                  {form.watch(`advance_bifurcation.${index}.unit_type`) ===
                    "Percentage" && (
                    <div className="w-full">
                      <FormField
                        control={form.control}
                        name={`advance_bifurcation.${index}.value`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="required">
                              Percentage Value (%)
                            </FormLabel>
                            <FormControl>
                              <Input
                                placeholder="Enter Percentage"
                                type="number"
                                {...field}
                                onChange={(e) => {
                                  field.onChange(e);
                                  calculateAdvanceAmount(index);
                                }}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  )}

                  {/* 3. Calculated Amount / Fixed Amount (always visible) */}
                  <div className="w-full">
                    <FormField
                      control={form.control}
                      name={`advance_bifurcation.${index}.calculated_amount`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="required">
                            {form.watch(
                              `advance_bifurcation.${index}.unit_type`,
                            ) === "Percentage"
                              ? "Advance Amount"
                              : "Advance Amount (₹)"}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Amount"
                              type="number"
                              readOnly={
                                form.watch(
                                  `advance_bifurcation.${index}.unit_type`,
                                ) === "Percentage"
                              }
                              {...field}
                              onChange={(e) => {
                                field.onChange(e);
                                // Manual entry for Amount type triggers validation on final bifurcation
                                if (
                                  form.watch(
                                    `advance_bifurcation.${index}.unit_type`,
                                  ) === "Amount"
                                ) {
                                  form.trigger("amount_bifurcation");
                                }
                              }}
                              // Use calculated value if Percentage, use entered value if Amount
                              value={
                                form.watch(
                                  `advance_bifurcation.${index}.unit_type`,
                                ) === "Percentage"
                                  ? form.watch(
                                      `advance_bifurcation.${index}.calculated_amount`,
                                    )
                                  : field.value
                              }
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* 4. Due Date */}
                  <div className="w-full">
                    <FormField
                      control={form.control}
                      name={`advance_bifurcation.${index}.due_date`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="required">Due Date</FormLabel>
                          <DatePicker
                            value={field.value}
                            onChange={field.onChange}
                            placeholder="Select Due Date"
                          />
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* 5. Action Buttons (Insert/Remove) */}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => insertAdvance(index + 1, defaultAdvanceItem)}
                      className="flex items-center justify-center p-2"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                    {fieldsAdvance.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => removeAdvance(index)}
                        className="flex items-center justify-center p-2"
                      >
                        <Minus className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quality Terms & Timelines Workflow Notice */}
          <div className="p-4 border border-rose-200 dark:border-rose-900 rounded-lg space-y-2 bg-rose-50/70 dark:bg-rose-950/20">
            <h3 className="text-sm font-semibold text-rose-900 dark:text-rose-200 flex items-center gap-2">
              <span>📋</span> Terms & Timelines Delegated to Vendor Coordinator
            </h3>
            <p className="text-xs text-rose-800 dark:text-rose-300 leading-relaxed">
              Quality Return Terms, Delivery Timeline, and Payment Timeline are not required during initial MR creation.
              The assigned <strong>Vendor Coordinator</strong> will review and complete these requirements during the <strong>Vendor Coordinator Review</strong> step before PO creation.
            </p>
          </div>
            
            {form.watch("apply_quality_return_terms") && (
              <div className="space-y-4 pt-2 border-t border-gray-200 dark:border-gray-800">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Question 1: Return Allowed */}
                  <FormField
                    control={form.control}
                    name="quality_return_terms.return_allowed"
                    render={({ field }) => (
                      <FormItem className="space-y-1.5">
                        <FormLabel className="required font-medium">Return allowed?</FormLabel>
                        <Select
                          onValueChange={(val) => {
                            const isTrue = val === "true";
                            field.onChange(isTrue);
                            if (!isTrue) {
                              form.setValue("quality_return_terms.replacement_allowed", false);
                            }
                          }}
                          value={field.value ? "true" : "false"}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select Return policy" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="true">Yes (Return Allowed)</SelectItem>
                            <SelectItem value="false">No (Return Not Allowed)</SelectItem>
                          </SelectContent>
                        </Select>
                        {!field.value && (
                          <div className="text-xs font-semibold text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 p-2 rounded border border-amber-200 dark:border-amber-800">
                            No return process — Debit note only
                          </div>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Question 2: Replacement Allowed */}
                  <FormField
                    control={form.control}
                    name="quality_return_terms.replacement_allowed"
                    render={({ field }) => (
                      <FormItem className="space-y-1.5">
                        <FormLabel className="required font-medium">Replacement allowed?</FormLabel>
                        <Select
                          disabled={!form.watch("quality_return_terms.return_allowed")}
                          onValueChange={(val) => field.onChange(val === "true")}
                          value={
                            !form.watch("quality_return_terms.return_allowed")
                              ? "false"
                              : field.value
                              ? "true"
                              : "false"
                          }
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select Replacement policy" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="true">Yes (Replacement Allowed)</SelectItem>
                            <SelectItem value="false">No (Replacement Not Allowed)</SelectItem>
                          </SelectContent>
                        </Select>
                        {form.watch("quality_return_terms.return_allowed") && !field.value && (
                          <div className="text-xs font-semibold text-orange-700 bg-orange-50 dark:bg-orange-950/40 dark:text-orange-300 p-2 rounded border border-orange-200 dark:border-orange-800">
                            Refund or credit — No item exchange
                          </div>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Replacement Conditions & Transport Details */}
                {form.watch("quality_return_terms.return_allowed") &&
                  form.watch("quality_return_terms.replacement_allowed") && (
                    <div className="space-y-4 pt-2 border-t border-gray-200 dark:border-gray-800">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {/* Replacement Days Limit */}
                        <FormField
                          control={form.control}
                          name="quality_return_terms.replacement_days_limit"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="font-medium">Replacement Days Limit</FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  placeholder="e.g. 7, 15, 30 days"
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(e) =>
                                    field.onChange(
                                      e.target.value ? Number(e.target.value) : undefined
                                    )
                                  }
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Fault Tolerance % */}
                        <FormField
                          control={form.control}
                          name="quality_return_terms.fault_tolerance_percentage"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="font-medium">Fault Tolerance %</FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.1"
                                  placeholder="e.g. 0%, 2%, 5%"
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(e) =>
                                    field.onChange(
                                      e.target.value ? Number(e.target.value) : undefined
                                    )
                                  }
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Mode of Transportation */}
                        <FormField
                          control={form.control}
                          name="quality_return_terms.mode_of_transportation"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="font-medium">Mode of Transportation</FormLabel>
                              <Select
                                onValueChange={field.onChange}
                                value={field.value || "Road"}
                              >
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select Transport Mode" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="Road">Road</SelectItem>
                                  <SelectItem value="Courier">Courier</SelectItem>
                                  <SelectItem value="Self Pickup">Self Pickup</SelectItem>
                                  <SelectItem value="Vendor Delivery">Vendor Delivery</SelectItem>
                                  <SelectItem value="Other">Other</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Transport Cost Responsibility */}
                        <FormField
                          control={form.control}
                          name="quality_return_terms.transport_cost_responsibility"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="font-medium">Transport Cost Responsibility</FormLabel>
                              <Select
                                onValueChange={field.onChange}
                                value={field.value || "VENDOR"}
                              >
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select Responsibility" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="VENDOR">Vendor (100%)</SelectItem>
                                  <SelectItem value="COMPANY">Company (100%)</SelectItem>
                                  <SelectItem value="SPLIT">Split / Shared %</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      {/* Percentage breakdown for Shipping / Transport Cost */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3 bg-blue-50/50 dark:bg-blue-950/20 rounded-lg border border-blue-200 dark:border-blue-800">
                        <FormField
                          control={form.control}
                          name="quality_return_terms.vendor_transport_percentage"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="font-medium text-xs">
                                Vendor Shipping %
                              </FormLabel>
                              <FormControl>
                                <div className="relative flex items-center">
                                  <Input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="1"
                                    placeholder="e.g. 50"
                                    {...field}
                                    value={field.value ?? ""}
                                    onChange={(e) => {
                                      const val = e.target.value === "" ? undefined : Number(e.target.value);
                                      field.onChange(val);
                                      if (val !== undefined && !isNaN(val) && val >= 0 && val <= 100) {
                                        form.setValue(
                                          "quality_return_terms.company_transport_percentage",
                                          100 - val,
                                          { shouldDirty: true }
                                        );
                                      } else if (val === undefined) {
                                        form.setValue(
                                          "quality_return_terms.company_transport_percentage",
                                          undefined,
                                          { shouldDirty: true }
                                        );
                                      }
                                    }}
                                    className="pr-7 text-xs font-semibold bg-white dark:bg-slate-900"
                                  />
                                  <span className="absolute right-2.5 text-xs text-gray-500 pointer-events-none">%</span>
                                </div>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="quality_return_terms.company_transport_percentage"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="font-medium text-xs">
                                Company Shipping %
                              </FormLabel>
                              <FormControl>
                                <div className="relative flex items-center">
                                  <Input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="1"
                                    placeholder="e.g. 50"
                                    {...field}
                                    value={field.value ?? ""}
                                    onChange={(e) => {
                                      const val = e.target.value === "" ? undefined : Number(e.target.value);
                                      field.onChange(val);
                                      if (val !== undefined && !isNaN(val) && val >= 0 && val <= 100) {
                                        form.setValue(
                                          "quality_return_terms.vendor_transport_percentage",
                                          100 - val,
                                          { shouldDirty: true }
                                        );
                                      } else if (val === undefined) {
                                        form.setValue(
                                          "quality_return_terms.vendor_transport_percentage",
                                          undefined,
                                          { shouldDirty: true }
                                        );
                                      }
                                    }}
                                    className="pr-7 text-xs font-semibold bg-white dark:bg-slate-900"
                                  />
                                  <span className="absolute right-2.5 text-xs text-gray-500 pointer-events-none">%</span>
                                </div>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>
                  )}
              </div>
            )}

          {/* SKU Bifurcation Section */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="text-lg font-medium">SKU Bifurcation</h3>
              {clipboardExists && clipboardData && (
                <Button
                  type="button"
                  onClick={() => {
                    const clipboard = clipboardData;
                    if (!clipboard || clipboard.targetType !== "mr") return;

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

                      const pr = pendingMRs.find(
                        (p) => p.prid === clipboard.sourcePrId,
                      );
                      const validPrItem = pr?.skus.find(
                        (s) => s.id === item.pr_line_item_id,
                      );

                      if (validPrItem) {
                        validItems.push({
                          prid: clipboard.sourcePrId,
                          rfqid: validPrItem.rfqid,
                          pr_line_item_id: item.pr_line_item_id,
                          sku: validPrItem.sku,
                          uom: skuLookup[validPrItem.sku]?.unit_of_measure ?? "",
                          qty: validPrItem.qty,
                          rate: validPrItem.rate ?? 0,
                          amount_before_tax:
                            (validPrItem.rate ?? 0) * (validPrItem.qty ?? 0),
                          tax: -1,
                          amount_after_tax:
                            (validPrItem.rate ?? 0) * (validPrItem.qty ?? 0),
                          delivery_date: validPrItem.delivery_date
                            ? new Date(validPrItem.delivery_date)
                            : undefined,
                          payment_terms: "",
                          comparative_statement: "N/A",
                          remarks: validPrItem.remarks ?? "",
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

                      // Auto-fill header fields (Type, Dept, Reason, Location) from this PR
                      handlePrSelected(clipboard.sourcePrId);

                      // We must recalculate the base amount
                      setTimeout(() => {
                        const total = newItems.reduce(
                          (sum, item) => sum + (item.amount_before_tax || 0),
                          0,
                        );
                        setBaseAmount(total);
                      }, 100);
                    } else {
                      toast.error(
                        "No valid pending items found in clipboard. They may have already been processed.",
                      );
                    }

                    clearClipboard();
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 h-9"
                >
                  Paste from PR {clipboardData?.sourcePrId}
                </Button>
              )}
            </div>
            {fieldsSku.map((field, index) => (
              <MrSkuBifurcationRow
                key={field.id}
                index={index}
                form={form}
                skuLookup={skuLookup}
                inventoryLookup={inventoryLookup}
                pendingMRs={pendingMRs}
                prOptions={prOptions}
                getRfqOptions={getRfqOptions}
                defaultSkuItem={defaultSkuItem}
                handleRemoveSku={handleRemoveSku}
                insertSku={insertSku}
                replaceSku={replaceSku}
                handlePrSelected={handlePrSelected}
                // Pass calculation functions needed in the row
                calculateAmountBeforeTax={calculateAmountBeforeTax}
                calculateAmountAfterTax={calculateAmountAfterTax}
                openDialogIndex={openDialogIndex}
                setOpenDialogIndex={setOpenDialogIndex}
              />
            ))}
          </div>

          {/* Note: Delivery and Payment Timelines are configured by the assigned Vendor Coordinator in the review stage */}

          {/* Logistic Details Section */}
          <div className="space-y-4 p-4 border border-gray-300 rounded-lg bg-gray-50">
            <h3 className="text-lg font-medium">Logistic Details</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
              {/* Mode of Transport */}
              <FormField
                control={form.control}
                name="logistic_details.logistic_mode_of_transport"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Mode of Transport</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || ""}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select mode" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="Road">Road</SelectItem>
                        <SelectItem value="Rail">Rail</SelectItem>
                        <SelectItem value="Air">Air</SelectItem>
                        <SelectItem value="Sea">Sea</SelectItem>
                        <SelectItem value="Courier">Courier</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Cost Bearer */}
              <FormField
                control={form.control}
                name="logistic_details.logistic_cost_bearer"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Transport Cost Bearer</FormLabel>
                    <Select
                      onValueChange={(val) => {
                        field.onChange(val);
                        if (val === "VENDOR") {
                          form.setValue("logistic_details.logistic_vendor_percentage", 100);
                          form.setValue("logistic_details.logistic_company_percentage", 0);
                        } else if (val === "COMPANY") {
                          form.setValue("logistic_details.logistic_vendor_percentage", 0);
                          form.setValue("logistic_details.logistic_company_percentage", 100);
                        } else if (val === "SPLIT") {
                          form.setValue("logistic_details.logistic_vendor_percentage", 50);
                          form.setValue("logistic_details.logistic_company_percentage", 50);
                        }
                      }}
                      value={field.value || "VENDOR"}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Who bears cost?" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="VENDOR">Vendor</SelectItem>
                        <SelectItem value="COMPANY">Company</SelectItem>
                        <SelectItem value="SPLIT">Split</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Vendor % */}
              <FormField
                control={form.control}
                name="logistic_details.logistic_vendor_percentage"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Vendor %</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        placeholder="e.g. 50"
                        {...field}
                        value={field.value !== undefined && field.value !== null ? field.value : ""}
                        onChange={(e) => {
                          const valStr = e.target.value;
                          const val = valStr === "" ? undefined : Number(valStr);
                          field.onChange(val);
                          // auto-calculate company %
                          if (val !== undefined && !isNaN(val) && val >= 0 && val <= 100) {
                            form.setValue("logistic_details.logistic_company_percentage", parseFloat((100 - val).toFixed(2)));
                            if (val === 100) {
                              form.setValue("logistic_details.logistic_cost_bearer", "VENDOR");
                            } else if (val === 0) {
                              form.setValue("logistic_details.logistic_cost_bearer", "COMPANY");
                            } else {
                              form.setValue("logistic_details.logistic_cost_bearer", "SPLIT");
                            }
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Company % */}
              <FormField
                control={form.control}
                name="logistic_details.logistic_company_percentage"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Company %</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        placeholder="e.g. 50"
                        {...field}
                        value={field.value !== undefined && field.value !== null ? field.value : ""}
                        onChange={(e) => {
                          const valStr = e.target.value;
                          const val = valStr === "" ? undefined : Number(valStr);
                          field.onChange(val);
                          // auto-calculate vendor %
                          if (val !== undefined && !isNaN(val) && val >= 0 && val <= 100) {
                            form.setValue("logistic_details.logistic_vendor_percentage", parseFloat((100 - val).toFixed(2)));
                            if (val === 100) {
                              form.setValue("logistic_details.logistic_cost_bearer", "COMPANY");
                            } else if (val === 0) {
                              form.setValue("logistic_details.logistic_cost_bearer", "VENDOR");
                            } else {
                              form.setValue("logistic_details.logistic_cost_bearer", "SPLIT");
                            }
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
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

          {/* Delivery Timeline Section */}
          <DeliveryTimelineSection
            timeline={form.watch("delivery_timeline") || []}
            onChange={handleDeliveryTimelineChange}
            availableSkus={availableSkus}
            isEditable={true}
            defaultDate={form.watch("po_due_date")}
            autoPopulateCandidates={false}
          />

          {/* Payment Timeline Section */}
          <PaymentTimelineSection
            timeline={form.watch("payment_timeline") || []}
            onChange={handlePaymentTimelineChange}
            isEditable={true}
            totalPOAmount={form.watch("total_amount")}
            defaultDate={form.watch("po_due_date")}
            deliveryParts={deliveryParts}
          />

          {/* MR Extra Information Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3 w-full">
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
            <Button
              type="submit"
              className="w-60 h-70 text-lg"
              disabled={submitting}
            >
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
    </TooltipProvider>
  );
}
