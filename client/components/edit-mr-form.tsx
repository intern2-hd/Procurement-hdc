"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { useForm, useFieldArray } from "react-hook-form";
import { useRouter } from "next/navigation";
import { Combobox } from "./ui/combobox";
import { DatePicker } from "./ui/date-picker";
import { toast } from "sonner";
import {
  Plus,
  Minus,
  Pencil,
  Trash2,
  Eye,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  ShieldAlert,
  ShieldCheck,
  X,
  Check,
  Clock,
  Mail,
} from "lucide-react";
import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { MRType } from "@/middleware/models/procurement/MRType";
import { MRDepartment } from "@/middleware/models/procurement/MRDepartment";
import { MRReason } from "@/middleware/models/procurement/MRReason";
import { MRLocation } from "@/middleware/models/procurement/MRLocation";
import { MonthPicker } from "./ui/month-picker";
import { MRService } from "@/middleware/services/procurement/MRService";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import useStore from "@/stores/authStore";
import { useProcurementDropdownStore } from "@/stores/dropdownStore";
import { MR } from "@/middleware/models/procurement/MR";
import { AmountBifurcation } from "@/middleware/models/procurement/AmountBifurcation";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { InventoryInfo } from "./ui/inventory-info";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { useEffect, useMemo, useState } from "react";
import { POUploadDialog } from "./ui/po-upload";
import { JobWorkMaterialEmailDialog } from "./JobWorkMaterialEmailDialog";
import { User } from "@/middleware/models/User";
import { differenceInDays, format, isValid, parseISO } from "date-fns";
import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService";
import { FaSpinner } from "react-icons/fa";
import { Product } from "@/middleware";
import { MRDeliveryTimeline } from "@/middleware/models/procurement/MRDeliveryTimeline";
import { MRPaymentTimeline } from "@/middleware/models/procurement/MRPaymentTimeline";
import {
  DeliveryTimelineSection,
  AvailableSkuInfo,
} from "./procurement/DeliveryTimelineSection";
import { PaymentTimelineSection } from "./procurement/PaymentTimelineSection";
import { DeleteConfirmationDialog } from "./ui/confirm-delete";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const mrFormSchema = z
  .object({
    details: z.string().min(1, "MR Details is required").max(500),
    vendor_code: z.string().min(1, "Vendor Code is required").max(500),
    vendor_coordinator: z.union([z.string(), z.number()]).optional(),
    po_due_date: z.union([z.date(), z.string()]),
    purchase_state: z.string().min(1, "Purchase State is required").max(100),
    payment_terms: z.string().min(1, "Payment Terms is required").max(200),

    // Quality and Return Terms
    apply_quality_return_terms: z.boolean().default(false),
    quality_return_terms: z
      .object({
        return_allowed: z.boolean().default(true),
        replacement_allowed: z.boolean().default(true),
        replacement_days_limit: z.coerce.number().optional(),
        fault_tolerance_percentage: z.coerce.number().optional(),
        mode_of_transportation: z.string().optional(),
        transport_cost_responsibility: z
          .enum(["VENDOR", "COMPANY", "SPLIT"])
          .default("VENDOR"),
        vendor_transport_percentage: z.coerce.number().optional(),
        company_transport_percentage: z.coerce.number().optional(),
      })
      .optional(),

    // Logistic Details (First Delivery Transportation)
    logistic_details: z
      .object({
        logistic_cost_bearer: z
          .enum(["VENDOR", "COMPANY", "SPLIT"])
          .default("VENDOR"),
        logistic_vendor_percentage: z.coerce.number().min(0).max(100).optional(),
        logistic_company_percentage: z.coerce.number().min(0).max(100).optional(),
        logistic_mode_of_transport: z.string().optional(),
      })
      .optional(),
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
          prid: z.union([z.number(), z.string()]).optional(),
          rfqid: z.union([z.number(), z.string()]).optional(),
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
          comparative_statement: z.string().optional(),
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
        amount: z.coerce.number().min(0, "Amount Bifurcation should be positive"),
        amount_month: z.union([z.date(), z.string()]),
      }),
    ),
    total_amount: z.coerce.number().min(0.01, "Total Amount should be positive"),
    type: z.string().min(1, "MR Type is required"),
    department: z.string().min(1, "Department is required"),
    reason: z.string().min(1, "MR Reason is required"),
    location: z.string().min(1, "MR Location is required"),
    po_number: z.string().optional(),
    remarks: z.string().optional(),
  })
  // Check if sum of Amount Bifurcation is same as Total Amount
  .superRefine((data, ctx) => {
    if (data.amount_bifurcation && data.amount_bifurcation.length > 0) {
      const sumOfBifurcationAmounts = data.amount_bifurcation.reduce(
        (sum, item) => sum + (Number(item.amount) || 0),
        0,
      );

      if (Math.abs(sumOfBifurcationAmounts - Number(data.total_amount)) > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Sum of Amount Bifurcation must be equal to Total Amount",
          path: ["total_amount"],
        });
      }
    }
  });

interface EditMRProps {
  allVendors: Array<User>;
  allSkus: Array<Product>;
  allTypes: Array<MRType>;
  allDepartments: Array<MRDepartment>;
  allReasons: Array<MRReason>;
  allLocations: Array<MRLocation>;
  isEditable?: boolean;
  mrData: MR;
  skuBifurcation: Array<any>;
  amountBifurcation: Array<AmountBifurcation>;
  extraChargesBifurcation: Array<ExtraChargesBifurcation>;
  deliveryTimeline?: Array<MRDeliveryTimeline>;
  paymentTimeline?: Array<MRPaymentTimeline>;
  userRole: any;
  userId?: number | string;
  allInventory: Array<Inventory>;
  allUsers?: Array<User>;
}

type mrForm = z.infer<typeof mrFormSchema>;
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
          textColor: "text-white",
          dotColor: "bg-white",
          border: "border-red-500",
          glow: "shadow-[0_0_8px_rgba(239,68,68,0.6)]",
        };
      }
    } else {
      // DRR = 0 + over max = dead stock
      return {
        label: "Liquidation",
        color: "bg-red-600 border-red-400",
        textColor: "text-white",
        dotColor: "bg-white",
        border: "border-red-500",
        glow: "shadow-[0_0_8px_rgba(239,68,68,0.6)]",
      };
    }
  }

  // ---------- RUNOUT (CRITICAL) ----------
  if (drrVal > 0) {
    const daysLeft = avail / drrVal;

    if (daysLeft < ltVal) {
      return {
        label: "Critical",
        color: "bg-red-500 border-red-400",
        textColor: "text-white",
        dotColor: "bg-white",
        border: "border-red-400",
        glow: "shadow-[0_0_8px_rgba(239,68,68,0.5)]",
      };
    }
  }

  // ---------- OVERSTOCK ----------
  if (maxVal > 0 && avail > maxVal) {
    return {
      label: "Overstock",
      color: "bg-amber-400 border-amber-300",
      textColor: "text-black",
      dotColor: "bg-black",
      border: "border-amber-300",
      glow: "shadow-[0_0_8px_rgba(251,191,36,0.5)]",
    };
  }

  // ---------- DEFAULT / NORMAL ----------
  return {
    label: "Optimal",
    color: "bg-emerald-500 border-emerald-400",
    textColor: "text-white",
    dotColor: "bg-white",
    border: "border-emerald-400",
    glow: "shadow-[0_0_8px_rgba(16,185,129,0.5)]",
  };
};

export default function EditMRForm({
  allVendors,
  allSkus,
  allTypes,
  allDepartments,
  allReasons,
  allLocations,
  isEditable: initialIsEditable,
  mrData,
  skuBifurcation,
  amountBifurcation,
  extraChargesBifurcation,
  deliveryTimeline,
  paymentTimeline,
  userRole,
  userId,
  allInventory,
  allUsers = [],
}: EditMRProps) {
  // States
  const [isEditable, setIsEditable] = useState(initialIsEditable || false);
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [isJobWorkEmailOpen, setIsJobWorkEmailOpen] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [poUploadIssue, setPoUploadIssue] = useState<any | null>(null);
  const [pendingPOFile, setPendingPOFile] = useState<File | null>(null);
  const [vendorOverdueIssue, setVendorOverdueIssue] = useState<any | null>(null);
  const [revisedDates, setRevisedDates] = useState<Record<string, string>>({});
  const [tallyConfirmed, setTallyConfirmed] = useState<Record<string, boolean>>({});
  const [updatingPo, setUpdatingPo] = useState<string | null>(null);
  const [showPOReviewTermsDialog, setShowPOReviewTermsDialog] = useState(false);
  const user = useStore((state) => state.user);
  const globalOwners = useProcurementDropdownStore((state) => state.globalOwners);
  const currentRole = Number(userRole ?? user?.role);
  const currentUserId = Number(userId ?? user?.id);
  const canUserEdit =
    currentRole === 7 || currentUserId === 270 || currentUserId === 294 || currentUserId === 16;

  const getPendingApproverId = () => {
    const totalAmount = Number(
      form.watch("total_amount") ?? mrData.total_amount ?? 0,
    );
    const rawType = String(form.watch("type") ?? mrData.type ?? "").toLowerCase();
    let isMarketing = rawType.includes("marketing") || rawType.includes("advertis");
    if (!isMarketing && allTypes && allTypes.length > 0) {
      const matchedType = allTypes.find(
        (t: any) => String(t.id) === String(form.watch("type") ?? mrData.type),
      );
      if (matchedType && matchedType.name) {
        const nameLower = matchedType.name.toLowerCase();
        isMarketing =
          nameLower.includes("marketing") || nameLower.includes("advertisement");
      }
    }

    if (totalAmount >= 100000) {
      return 217;
    }
    if (isMarketing) {
      return 579;
    }
    return 270;
  };

  const canApprovePO = () => {
    if (currentRole === 7) return true;
    if (currentRole !== 1) return false;
    return currentUserId === getPendingApproverId();
  };

  const getPendingApproverName = () => {
    const targetUserId = getPendingApproverId();
    const foundUser = globalOwners?.find((u: any) => u.id === targetUserId);
    if (foundUser?.email) {
      return foundUser.email.split("@")[0];
    }
    if (targetUserId === 217) return "priyanka";
    if (targetUserId === 270) return "bhavin.solanki";
    return `User ${targetUserId}`;
  };

  // Previous purchase tracking
  const [openMRIndex, setOpenMRIndex] = useState<number | null>(null);
  const [loadingMrMap, setLoadingMrMap] = useState<Record<number, boolean>>({});
  const [mrDataMap, setMrDataMap] = useState<Record<number, any[]>>({});

  const fetchMrDataForRow = async (skuId: number, index: number) => {
    if (mrDataMap[skuId]) {
      setOpenMRIndex(openMRIndex === index ? null : index);
      return;
    }
    setLoadingMrMap((prev) => ({ ...prev, [skuId]: true }));
    setOpenMRIndex(index);
    try {
      const mrArray = await SkuPRBifurcationService.getMRBySKU(skuId);
      setMrDataMap((prev) => ({ ...prev, [skuId]: mrArray || [] }));
    } catch (error) {
      console.error(`Error fetching MR for SKU ${skuId}: `, error);
      setMrDataMap((prev) => ({ ...prev, [skuId]: [] }));
    } finally {
      setLoadingMrMap((prev) => ({ ...prev, [skuId]: false }));
    }
  };

  // Helpers for default form state
  const defaultSkuItem = {
    prid: "",
    rfqid: "",
    sku: "",
    uom: "",
    rate: 0,
    qty: 0,
    amount_before_tax: 0,
    tax: -1,
    amount_after_tax: 0,
    comparative_statement: "",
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
    amount_month: new Date(),
  };

  // Default Form State
  const defaultFormState: Partial<mrForm> = {
    details: mrData.details,
    vendor_code: String(mrData.vendor_code),
    vendor_coordinator: mrData.vendor_coordinator
      ? String(mrData.vendor_coordinator)
      : "",
    po_due_date: new Date(mrData.po_due_date),
    purchase_state: mrData.purchase_state,
    payment_terms: mrData.payment_terms,
    apply_quality_return_terms: mrData.apply_quality_return_terms ?? false,
    quality_return_terms: {
      return_allowed:
        mrData.quality_return_terms?.return_allowed ??
        mrData.return_allowed ??
        true,
      replacement_allowed:
        mrData.quality_return_terms?.replacement_allowed ??
        mrData.replacement_allowed ??
        true,
      replacement_days_limit:
        mrData.quality_return_terms?.replacement_days_limit ??
        mrData.return_days_limit ??
        undefined,
      fault_tolerance_percentage:
        mrData.quality_return_terms?.fault_tolerance_percentage ??
        mrData.fault_tolerance_pct ??
        undefined,
      mode_of_transportation:
        (mrData.quality_return_terms as any)?.mode_of_transportation ?? "Road",
      transport_cost_responsibility:
        (mrData.quality_return_terms?.transport_cost_responsibility as any) ||
        "VENDOR",
      vendor_transport_percentage:
        mrData.quality_return_terms?.vendor_transport_percentage ?? undefined,
      company_transport_percentage:
        mrData.quality_return_terms?.company_transport_percentage ?? undefined,
    },
    logistic_details: {
      logistic_cost_bearer:
        ((mrData as any).logistic_cost_bearer as "VENDOR" | "COMPANY" | "SPLIT") ||
        "VENDOR",
      logistic_vendor_percentage:
        (mrData as any).logistic_vendor_percentage ?? undefined,
      logistic_company_percentage:
        (mrData as any).logistic_company_percentage ?? undefined,
      logistic_mode_of_transport:
        (mrData as any).logistic_mode_of_transport ?? "Road",
    },
    sku_bifurcation: skuBifurcation.length
      ? skuBifurcation.map((item) => ({
          ...defaultSkuItem,
          ...item,
          prid: item.prid,
          rfqid: item.rfqid,
          remarks: item.remarks ?? "",
        }))
      : [{ ...defaultSkuItem }],
    extra_charges_bifurcation: extraChargesBifurcation
      ? extraChargesBifurcation.map((item) => ({
          ...defaultExtraChargeItem,
          extra_charges: item.amount,
          extra_charges_remarks: item.remarks,
          tax: item.tax,
          extra_charges_amount: Number(
            ((1 + item.tax / 100) * item.amount).toFixed(2),
          ),
        }))
      : [{ ...defaultExtraChargeItem }],
    amount_bifurcation: amountBifurcation.length
      ? amountBifurcation.map((item) => ({
          ...defaultAmountBifurcationItem,
          amount: item.amount,
          amount_month: new Date(item.month),
        }))
      : [{ ...defaultAmountBifurcationItem }],
    delivery_timeline: (deliveryTimeline || mrData.delivery_timeline || []).map(
      (item) => ({
        id: item.id,
        delivery_label: item.delivery_label,
        sku: item.sku,
        delivery_date: item.delivery_date,
        quantity: item.quantity,
      }),
    ),
    payment_timeline: (paymentTimeline || mrData.payment_timeline || []).map(
      (item) => ({
        id: item.id,
        payment_label: item.payment_label,
        payment_date: item.payment_date,
        amount: item.amount,
        credit_days: (item as any).credit_days,
        linked_delivery_label: (item as any).linked_delivery_label,
      }),
    ),
    total_amount: mrData.total_amount,
    type: String(mrData.type),
    department: String(mrData.department),
    reason: String(mrData.reason),
    location: String(mrData.location),
    po_number: "",
    remarks: "",
  };

  // Form Definition
  const form = useForm<mrForm>({
    resolver: zodResolver(mrFormSchema),
    defaultValues: defaultFormState,
  });

  // Watching PO Number and remarks
  const poNumberValue = form.watch("po_number");
  const remarksValue = form.watch("remarks");
  const isJobWorkType = form.watch("type") === "Job Work";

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
    setIsSubmitting(true);
    try {
      // 1. Validate payment timeline vs total PO amount if present
      const paymentTimelineItems = values.payment_timeline || [];
      if (paymentTimelineItems.length > 0 && values.total_amount > 0) {
        const totalScheduled = paymentTimelineItems.reduce(
          (sum, item) => sum + (Number(item.amount) || 0),
          0,
        );
        if (totalScheduled > values.total_amount + 0.01) {
          toast.error(
            `Total scheduled payment (₹${totalScheduled.toFixed(
              2,
            )}) cannot exceed total PO amount (₹${values.total_amount.toFixed(
              2,
            )})!`,
          );
          setIsSubmitting(false);
          return;
        }
      }

      // 2. Validate delivery timeline per SKU if present
      const deliveryTimelineItems = values.delivery_timeline || [];
      if (deliveryTimelineItems.length > 0) {
        const skuOrderedMap: Record<string, number> = {};
        (values.sku_bifurcation || []).forEach((item) => {
          if (item.sku) {
            skuOrderedMap[item.sku] =
              (skuOrderedMap[item.sku] || 0) + (Number(item.qty) || 0);
          }
        });
        const skuScheduledMap: Record<string, number> = {};
        deliveryTimelineItems.forEach((item) => {
          if (item.sku) {
            skuScheduledMap[item.sku] =
              (skuScheduledMap[item.sku] || 0) + (Number(item.quantity) || 0);
          }
        });

        for (const [sku, orderedQty] of Object.entries(skuOrderedMap)) {
          const scheduled = skuScheduledMap[sku] || 0;
          if (Math.abs(scheduled - orderedQty) > 0.001) {
            toast.error(
              `Delivery quantity for SKU "${sku}" (${scheduled} scheduled) must match ordered quantity (${orderedQty} units)!`,
            );
            setIsSubmitting(false);
            return;
          }
        }
      }

      const formattedPoDueDate =
        typeof values.po_due_date === "string"
          ? values.po_due_date
          : convertDBDateFormat(values.po_due_date);

      const dataToSend = {
        id: mrData.id,
        payment_terms: values.payment_terms,
        po_due_date: formattedPoDueDate,
        delivery_timeline: deliveryTimelineItems.map((tl) => ({
          id: tl.id,
          delivery_label: tl.delivery_label || undefined,
          sku: tl.sku || undefined,
          delivery_date:
            typeof tl.delivery_date === "string" && tl.delivery_date.includes("-")
              ? tl.delivery_date
              : formattedPoDueDate,
          quantity: Number((Number(tl.quantity) || 0).toFixed(2)),
        })),
        payment_timeline: paymentTimelineItems.map((pt) => ({
          id: pt.id,
          payment_label: pt.payment_label || undefined,
          payment_date:
            typeof pt.payment_date === "string" && pt.payment_date.includes("-")
              ? pt.payment_date
              : formattedPoDueDate,
          amount: Number((Number(pt.amount) || 0).toFixed(2)),
          credit_days:
            pt.credit_days !== undefined && pt.credit_days !== null
              ? Number(pt.credit_days)
              : undefined,
          linked_delivery_label: pt.linked_delivery_label || undefined,
        })),
        details: values.details,
        purchase_state: values.purchase_state,
        total_amount: values.total_amount,
        type: values.type,
        department: values.department,
        reason: values.reason,
        location: values.location,
        vendor_code: values.vendor_code,
        vendor_coordinator: values.vendor_coordinator
          ? Number(values.vendor_coordinator)
          : undefined,
        apply_quality_return_terms: values.apply_quality_return_terms,
        quality_return_terms: values.quality_return_terms,
        logistic_details: values.logistic_details,
      };

      await MRService.patchEditMR(dataToSend);
      toast.success("MR updated successfully!");
      setIsEditable(false);
      window.location.reload();
    } catch (err: any) {
      console.error("Error editing MR:", err);
      let errorMsg = "Failed to update MR";
      if (err?.body?.message) {
        errorMsg = err.body.message;
      } else if (err?.message) {
        errorMsg = err.message;
      }
      toast.error(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  }

  // Sku Lookup for fast access
  const skuLookup = useMemo(
    () =>
      allSkus.reduce((acc: Record<string, any>, sku: any) => {
        acc[sku.sku] = sku;
        return acc;
      }, {}),
    [allSkus],
  );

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

  // Candidate SKUs from timeline API (loads Job Work manufactured SKUs e.g. SCN-0181, EBND-0643)
  const [candidateSkusFromAPI, setCandidateSkusFromAPI] = useState<
    AvailableSkuInfo[]
  >([]);

  useEffect(() => {
    if (!mrData?.id) return;
    MRService.getTimelineSkus(mrData.id)
      .then((res) => {
        if (res?.skus && Array.isArray(res.skus) && res.skus.length > 0) {
          const mapped: AvailableSkuInfo[] = res.skus.map((s: any) => ({
            sku: s.sku,
            name: s.name || "",
            totalQty: Number(s.qty) || 0,
            skuid: s.skuid,
            process_type: s.process_type,
          }));
          setCandidateSkusFromAPI(mapped);
        }
      })
      .catch((err) =>
        console.error(
          "Error fetching timeline candidate skus in edit-mr-form:",
          err,
        ),
      );
  }, [mrData?.id]);

  const effectiveAvailableSkus: AvailableSkuInfo[] = useMemo(() => {
    if (candidateSkusFromAPI.length > 0) return candidateSkusFromAPI;
    return availableSkus;
  }, [candidateSkusFromAPI, availableSkus]);

  // Extract delivery parts for linking to payment milestones
  const watchedDeliveryTimeline = form.watch("delivery_timeline") || [];
  const deliveryParts = useMemo(() => {
    const partsMap = new Map<string, string>();
    watchedDeliveryTimeline.forEach((item) => {
      const defaultLabel = mrData?.id ? `${mrData.id}/Delivery 1` : "Delivery 1";
      const label = item.delivery_label || defaultLabel;
      if (!partsMap.has(label)) {
        partsMap.set(label, item.delivery_date || "");
      }
    });
    if (partsMap.size === 0 && mrData?.id) {
      let defaultDueStr = format(new Date(), "yyyy-MM-dd");
      if (mrData.po_due_date) {
        try {
          const parsed =
            typeof mrData.po_due_date === "string"
              ? parseISO(mrData.po_due_date)
              : mrData.po_due_date;
          if (isValid(parsed)) defaultDueStr = format(parsed, "yyyy-MM-dd");
        } catch {}
      }
      partsMap.set(`${mrData.id}/Delivery 1`, defaultDueStr);
    }
    return Array.from(partsMap.entries()).map(([label, date]) => ({ label, date }));
  }, [watchedDeliveryTimeline, mrData?.id, mrData?.po_due_date]);

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory],
  );

  // Handle MR Delete and show toasts
  async function onDelete() {
    try {
      await MRService.deleteMR(mrData.id);
      router.push("/procurement/mrs");
      toast.success("MR Deleted Successfully!");
    } catch (error) {
      toast.error("Failed to delete MR");
      console.error("MR Delete error: ", error);
    }
  }

  // MR Review Function
  async function onMRReview() {
    setIsSubmitting(true);
    MRService.patchReviewMR(mrData.id)
      .then((response) => {
        console.log(response);
        toast.success("MR Reviewed successfully!");
        router.push("/procurement/mrs");
      })
      .catch((err) => console.error(`MR Review Error: ${err}`))
      .finally(() => setIsSubmitting(false));
  }

  // PO Create Function
  async function onPOCreated() {
    const values = form.getValues();
    if (!values.po_number) {
      toast.error("PO Number is required");
      return;
    }

    setIsSubmitting(true);

    // Only PO Number is required; annex is auto-generated at release stage
    const payload = {
      po_number: values.po_number,
    };

    MRService.patchPOCreate(mrData.id, payload) // Update your service to accept an object
      .then(() => {
        toast.success("PO and Jobwork details updated!");
        router.push("/procurement/mrs");
      })
      .catch((err) => {
        console.error(err);
        const errorMsg =
          err?.body?.data?.message ||
          err?.body?.message ||
          err?.response?.data?.message ||
          err?.message ||
          "Failed to update PO details";
        toast.error(errorMsg);
      })
      .finally(() => setIsSubmitting(false));
  }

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

  // PO Review Function
  async function onPOReview(force: boolean = false) {
    setIsSubmitting(true);
    MRService.patchPOReview(mrData.id, force)
      .then((response) => {
        console.log(response);
        toast.success(
          force ? "PO Force Reviewed successfully!" : "PO Reviewed successfully!",
        );
        setVendorOverdueIssue(null);
        router.push("/procurement/mrs");
      })
      .catch((err) => {
        console.error(`PO Review Error:`, err);
        const apiData =
          err?.body?.data ||
          err?.response?.data?.data ||
          err?.body ||
          err?.response?.data;
        if (
          apiData?.status === "overdue_locked" ||
          (apiData?.overdue_pos && apiData.overdue_pos.length > 0)
        ) {
          setVendorOverdueIssue(apiData);
          return;
        }
        const errorMsg = apiData?.message || err?.message || "Failed to review PO";
        toast.error(errorMsg);
      })
      .finally(() => setIsSubmitting(false));
  }

  // Handle revising overdue PO due date from modal
  const handleReviseOverduePoDate = async (orderNumber: string) => {
    const newDate = revisedDates[orderNumber];
    const confirmed = tallyConfirmed[orderNumber];
    if (!newDate) {
      toast.error("Please select a revised due date");
      return;
    }
    if (!confirmed) {
      toast.error("Please confirm that you will update this in Tally also");
      return;
    }
    setUpdatingPo(orderNumber);
    try {
      await OpenPurchaseOrderService.reviseDueDate({
        order_number: orderNumber,
        revised_due_date: newDate,
        tally_confirmation: true,
      });
      toast.success(`Due date for PO ${orderNumber} revised successfully!`);
      // Remove this PO from the overdue list
      setVendorOverdueIssue((prev: any) => {
        if (!prev) return null;
        const remaining = prev.overdue_pos.filter(
          (p: any) => p.order_number !== orderNumber,
        );
        return {
          ...prev,
          overdue_pos: remaining,
        };
      });
    } catch (err: any) {
      console.error("Revise due date error:", err);
      const msg =
        err?.body?.data?.message ||
        err?.body?.message ||
        err?.message ||
        "Failed to revise due date";
      toast.error(msg);
    } finally {
      setUpdatingPo(null);
    }
  };

  // PO Approve Function
  async function onPOApprove() {
    setIsSubmitting(true);
    MRService.patchPOApprove(mrData.id, remarksValue ? remarksValue : "")
      .then((response) => {
        console.log(response);
        toast.success("PO Approved successfully!");
        router.push("/procurement/mrs");
      })
      .catch((err) => console.error(`PO Approval Error: ${err}`))
      .finally(() => setIsSubmitting(false));
  }

  // PO Upload Function
  async function onPOUpload(poFile: File, _challanFile?: File, force = false) {
    if (!force) {
      setPendingPOFile(poFile);
    }

    setIsSubmitting(true);

    MRService.patchPOUpload(mrData.id, poFile, undefined, force)
      .then(() => {
        toast.success("PO Uploaded Successfully!");
        router.push("/procurement/mrs");
      })
      .catch((err) => {
        const apiData =
          err?.body?.data || err?.response?.data?.data || err?.response?.data;

        if (err?.status === 409 && apiData?.status === "needs_confirmation") {
          setPoUploadIssue(apiData);
          return;
        }

        if (apiData?.status === "blocked") {
          setPoUploadIssue(apiData);
          return;
        }

        toast.error(apiData?.message || "Failed to upload PO");
      })
      .finally(() => setIsSubmitting(false));
  }

  // PO Download Function
  async function onPODownload() {
    setIsSubmitting(true);
    MRService.getPODownload(mrData.id)
      .then((response) => {
        if (response.po_download_link) {
          window.open(response.po_download_link, "_blank");
        }
        router.push("/procurement/mrs");
      })
      .catch((err) => console.error("PO Download Error: ", err))
      .finally(() => {
        setIsSubmitting(false);
      });
  }

  async function onChallanDownload() {
    setIsSubmitting(true);
    MRService.getChallanDownload(mrData.id)
      .then((response) => {
        if (response.challan_download_link) {
          window.open(response.challan_download_link, "_blank");
        }
      })
      .catch((err) => {
        console.error("Challan Download Error: ", err);
        toast.error("Failed to download Challan");
      })
      .finally(() => setIsSubmitting(false));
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

    // Small delay to show loading state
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
    const rate =
      Number(Number(form.getValues(`sku_bifurcation.${index}.rate`)).toFixed(2)) ||
      0;
    const qty = Number(form.getValues(`sku_bifurcation.${index}.qty`)) || 0;
    form.setValue(
      `sku_bifurcation.${index}.amount_before_tax`,
      Number((rate * qty).toFixed(2)),
    );

    // Update Amount After Tax
    calculateAmountAfterTax(index);
  };

  return (
    <TooltipProvider>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit, onError)}
          className="space-y-8 m-4"
        >
          {/* Basic Action Buttons */}
          <div className="flex justify-end gap-4 m-6 mb-8">
            {isEditable ? (
              <>
                <Button
                  type="button"
                  className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
                  variant="outline"
                  onClick={() => {
                    form.reset(defaultFormState);
                    setIsEditable(false);
                  }}
                  disabled={isSubmitting}
                >
                  <X className="w-4 h-4" />
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-40 text-base gap-2 bg-green-600 hover:bg-green-700 text-white dark:bg-green-500 dark:hover:bg-green-600"
                >
                  {isSubmitting ? (
                    <>
                      <FaSpinner className="animate-spin mr-2" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Save
                    </>
                  )}
                </Button>
              </>
            ) : (
              <>
                {canUserEdit && (
                  <Button
                    type="button"
                    className="w-40 text-base gap-2"
                    variant="outline"
                    onClick={() => setIsEditable(true)}
                  >
                    <Pencil className="w-4 h-4" />
                    Edit
                  </Button>
                )}

                {canUserEdit && !mrData.po_approved_date && (
                  <DeleteConfirmationDialog
                    open={deleteDialogOpen}
                    onOpenChange={setDeleteDialogOpen}
                    onConfirm={onDelete}
                    itemName={`RFQ-${mrData.id}`}
                    strict={true}
                    confirmPhrase={`delete MR ${mrData.id} permanently`}
                    className="w-40 text-base gap-2 border-red-600 text-red-600 hover:bg-red-50 dark:hover:bg-red-900"
                    variant="outline"
                    size={undefined}
                  />
                )}
              </>
            )}
          </div>

          {/* MR Owner Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full mt-6">
            {/* MR Owner */}
            <div className="w-full">PO Owner: {mrData.owner}</div>

            {/* MR Date */}
            <div className="w-full">PO Date: {mrData.date}</div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold">Priority:</span>
              {mrData.is_priority ? (
                <span className="bg-red-600 text-white text-[10px] px-2 py-0.5 rounded-full font-black uppercase animate-pulse">
                  High Priority
                </span>
              ) : (
                <span className="bg-slate-200 text-slate-600 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase">
                  Normal
                </span>
              )}
            </div>
          </div>

          {/* MR Basic Information Section */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full">
            {/* MR Details */}
            <div className="w-full">
              <FormField
                control={form.control}
                name="details"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="required">PO Details</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter PO Details"
                        {...field}
                        disabled={!isEditable}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Vendor Code */}
            <div className="w-full">
              <FormField
                control={form.control}
                name="vendor_code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="required">Vendor Code</FormLabel>
                    <Combobox
                      options={allVendors.map((vendor: any) => ({
                        label: vendor.name,
                        value: vendor.name,
                      }))}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Select Vendor Code in Tally"
                      disabled={!isEditable}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Vendor Coordinator */}
            <div className="w-full">
              <FormField
                control={form.control}
                name="vendor_coordinator"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="font-semibold text-rose-700">
                      Vendor Coordinator
                    </FormLabel>
                    <Combobox
                      options={(allUsers || []).map((user: any) => ({
                        label:
                          user.name && user.name !== "null"
                            ? `${user.name} (${user.email})`
                            : user.email,
                        value: String(user.id),
                      }))}
                      value={field.value ? String(field.value) : ""}
                      onChange={field.onChange}
                      placeholder="Select Vendor Coordinator"
                      disabled={!isEditable}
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
                          const currentTimeline =
                            form.getValues("delivery_timeline") || [];
                          if (currentTimeline.length > 0) {
                            const updatedTimeline = [...currentTimeline];
                            const lastIdx = updatedTimeline.length - 1;
                            updatedTimeline[lastIdx] = {
                              ...updatedTimeline[lastIdx],
                              delivery_date: dateStr,
                            };
                            form.setValue("delivery_timeline", updatedTimeline, {
                              shouldDirty: true,
                            });
                          }
                        }
                      }}
                      placeholder="Select PO Due Date"
                      disabled={!isEditable}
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
                name="payment_terms"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="required">Payment Terms</FormLabel>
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

          {/* Quality and Return Terms Section */}
          <div className="p-4 border border-gray-300 dark:border-gray-700 rounded-lg space-y-4 bg-gray-50/50 dark:bg-gray-900/30">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 flex items-center gap-2">
                Quality and Return Terms
              </h3>
              <FormField
                control={form.control}
                name="apply_quality_return_terms"
                render={({ field }) => (
                  <FormItem className="flex items-center space-x-3 space-y-0">
                    <FormLabel className="font-medium text-sm text-gray-700 dark:text-gray-300">
                      Apply Quality & Return Terms?
                    </FormLabel>
                    <Select
                      disabled={!isEditable}
                      onValueChange={(val) => field.onChange(val === "true")}
                      value={field.value ? "true" : "false"}
                    >
                      <FormControl>
                        <SelectTrigger className="w-[120px]">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="true">Yes</SelectItem>
                        <SelectItem value="false">No</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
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
                        <FormLabel className="required font-medium">
                          Return allowed?
                        </FormLabel>
                        <Select
                          disabled={!isEditable}
                          onValueChange={(val) => {
                            const isTrue = val === "true";
                            field.onChange(isTrue);
                            if (!isTrue) {
                              form.setValue(
                                "quality_return_terms.replacement_allowed",
                                false,
                              );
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
                            <SelectItem value="true">
                              Yes (Return Allowed)
                            </SelectItem>
                            <SelectItem value="false">
                              No (Return Not Allowed)
                            </SelectItem>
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
                        <FormLabel className="required font-medium">
                          Replacement allowed?
                        </FormLabel>
                        <Select
                          disabled={
                            !isEditable ||
                            !form.watch("quality_return_terms.return_allowed")
                          }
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
                            <SelectItem value="true">
                              Yes (Replacement Allowed)
                            </SelectItem>
                            <SelectItem value="false">
                              No (Replacement Not Allowed)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                        {form.watch("quality_return_terms.return_allowed") &&
                          !field.value && (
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
                              <FormLabel className="font-medium">
                                Replacement Days Limit
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  disabled={!isEditable}
                                  placeholder="e.g. 7, 15, 30 days"
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(e) =>
                                    field.onChange(
                                      e.target.value
                                        ? Number(e.target.value)
                                        : undefined,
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
                              <FormLabel className="font-medium">
                                Fault Tolerance %
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.1"
                                  disabled={!isEditable}
                                  placeholder="e.g. 0%, 2%, 5%"
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(e) =>
                                    field.onChange(
                                      e.target.value
                                        ? Number(e.target.value)
                                        : undefined,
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
                              <FormLabel className="font-medium">
                                Mode of Transportation
                              </FormLabel>
                              <Select
                                disabled={!isEditable}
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
                                  <SelectItem value="Self Pickup">
                                    Self Pickup
                                  </SelectItem>
                                  <SelectItem value="Vendor Delivery">
                                    Vendor Delivery
                                  </SelectItem>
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
                              <FormLabel className="font-medium">
                                Transport Cost Responsibility
                              </FormLabel>
                              <Select
                                disabled={!isEditable}
                                onValueChange={field.onChange}
                                value={field.value || "VENDOR"}
                              >
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select Responsibility" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="VENDOR">
                                    Vendor (100%)
                                  </SelectItem>
                                  <SelectItem value="COMPANY">
                                    Company (100%)
                                  </SelectItem>
                                  <SelectItem value="SPLIT">
                                    Split / Shared %
                                  </SelectItem>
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
                                    disabled={!isEditable}
                                    placeholder="e.g. 50"
                                    {...field}
                                    value={field.value ?? ""}
                                    onChange={(e) => {
                                      const val =
                                        e.target.value === ""
                                          ? undefined
                                          : Number(e.target.value);
                                      field.onChange(val);
                                      if (
                                        val !== undefined &&
                                        !isNaN(val) &&
                                        val >= 0 &&
                                        val <= 100
                                      ) {
                                        form.setValue(
                                          "quality_return_terms.company_transport_percentage",
                                          100 - val,
                                          { shouldDirty: true },
                                        );
                                      } else if (val === undefined) {
                                        form.setValue(
                                          "quality_return_terms.company_transport_percentage",
                                          undefined,
                                          { shouldDirty: true },
                                        );
                                      }
                                    }}
                                    className="pr-7 text-xs font-semibold bg-white dark:bg-slate-900"
                                  />
                                  <span className="absolute right-2.5 text-xs text-gray-500 pointer-events-none">
                                    %
                                  </span>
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
                                    disabled={!isEditable}
                                    placeholder="e.g. 50"
                                    {...field}
                                    value={field.value ?? ""}
                                    onChange={(e) => {
                                      const val =
                                        e.target.value === ""
                                          ? undefined
                                          : Number(e.target.value);
                                      field.onChange(val);
                                      if (
                                        val !== undefined &&
                                        !isNaN(val) &&
                                        val >= 0 &&
                                        val <= 100
                                      ) {
                                        form.setValue(
                                          "quality_return_terms.vendor_transport_percentage",
                                          100 - val,
                                          { shouldDirty: true },
                                        );
                                      } else if (val === undefined) {
                                        form.setValue(
                                          "quality_return_terms.vendor_transport_percentage",
                                          undefined,
                                          { shouldDirty: true },
                                        );
                                      }
                                    }}
                                    className="pr-7 text-xs font-semibold bg-white dark:bg-slate-900"
                                  />
                                  <span className="absolute right-2.5 text-xs text-gray-500 pointer-events-none">
                                    %
                                  </span>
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
          </div>

          {/* SKU Bifurcation Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-medium">SKU Bifurcation</h3>

            {fieldsSku.map((field, index) => (
              <div
                key={field.id}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 p-4 border border-gray-400 rounded-lg items-end"
              >
                {/* PR ID */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.prid`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>PR ID</FormLabel>
                        <FormControl>
                          {field.value ? (
                            <Link
                              href={`/procurement/prs/${field.value}`}
                              target="_blank"
                              className="block"
                            >
                              <Input
                                {...field}
                                readOnly
                                disabled
                                className="cursor-pointer text-blue-600 font-bold hover:bg-blue-50 border-blue-200 transition-colors"
                              />
                            </Link>
                          ) : (
                            <Input {...field} readOnly disabled />
                          )}
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                {/* RFQ ID */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.rfqid`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>RFQ ID</FormLabel>
                        <FormControl>
                          {field.value ? (
                            <Link
                              href={`/procurement/rfqs/${field.value}`}
                              target="_blank"
                              className="block"
                            >
                              <Input
                                {...field}
                                readOnly
                                disabled
                                className="cursor-pointer text-blue-600 font-bold hover:bg-blue-50 border-blue-200 transition-colors"
                              />
                            </Link>
                          ) : (
                            <Input {...field} readOnly disabled />
                          )}
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
                {/* SKU */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.sku`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">SKU</FormLabel>
                        <Combobox
                          options={allSkus.map((sku: any) => ({
                            label: sku.sku,
                            value: sku.sku,
                          }))}
                          value={field.value}
                          placeholder="Select SKU"
                          disabled={!isEditable}
                          // Update UOM when SKU is selected
                          onChange={(selectedValue: string) => {
                            field.onChange(selectedValue);

                            // Find the selected SKU to get its UOM
                            const selectedSku = allSkus.find(
                              (sku: any) => sku.sku === selectedValue,
                            );

                            // Update UOM
                            if (selectedSku) {
                              form.setValue(
                                `sku_bifurcation.${index}.uom`,
                                selectedSku.unit_of_measure || "",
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
                                  {/* 1. Stock Status Tag */}
                                  {status && (
                                    <span
                                      className={cn(
                                        "px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shadow-sm text-white",
                                        status.color,
                                      )}
                                    >
                                      {status.label}
                                    </span>
                                  )}

                                  {/* 2. Utilization Tag */}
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

                                  {/* 3. Value Tag */}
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
                                  className="text-[10px] text-blue-500 hover:text-blue-700 hover:underline inline-block w-fit font-medium"
                                >
                                  View Product Details
                                </Link>
                              </div>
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
                            disabled={!isEditable}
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
                    name={`sku_bifurcation.${index}.rate`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">Rate</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Rate"
                            type="number"
                            step="any"
                            {...field}
                            disabled={!isEditable}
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
                            step="any"
                            {...field}
                            disabled={!isEditable}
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
                        <FormLabel className="required">
                          Amount Before Tax
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Amoount Before Tax"
                            type="number"
                            step="any"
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
                          disabled={!isEditable}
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
                            step="any"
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

                {/* Comparative Statement */}
                <div className="w-full">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.comparative_statement`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="required">
                          Comparision Study
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter Comparision Study"
                            disabled={!isEditable}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Remarks */}
                <div className="w-full col-span-1 md:col-span-2 lg:col-span-4">
                  <FormField
                    control={form.control}
                    name={`sku_bifurcation.${index}.remarks`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Remarks</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Remarks from PR / notes"
                            disabled={!isEditable}
                            rows={3}
                            className="min-h-[72px] resize-y text-xs font-normal"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex gap-2 pb-1 lg:col-span-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => insertSku(index + 1, defaultSkuItem)}
                    className="flex items-center justify-center p-2"
                    disabled={!isEditable}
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
                      disabled={isRemoving || !isEditable}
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

                        {/* Image and Previous Purchase Row */}
                        <div className="col-span-full flex flex-col lg:flex-row gap-4 mt-2">
                          {/* Image Section */}
                          <div className="w-full lg:w-[350px] shrink-0 space-y-2">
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

                          {/* Previous Purchase Section */}
                          <div
                            className={
                              openMRIndex === index ? "flex-grow" : "w-auto"
                            }
                          >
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
                                onClick={() => {
                                  const currentSku = form.watch(
                                    `sku_bifurcation.${index}.sku`,
                                  );
                                  const currentSkuId = skuLookup[currentSku]?.id;

                                  if (openMRIndex === index) {
                                    setOpenMRIndex(null);
                                  } else if (currentSkuId) {
                                    fetchMrDataForRow(currentSkuId, index);
                                  } else {
                                    console.warn("No SKU ID to fetch MR data for.");
                                    setOpenMRIndex(index);
                                  }
                                }}
                              >
                                <Eye className="w-4 h-4" />
                              </Button>
                            </div>

                            {openMRIndex === index &&
                              (() => {
                                const currentSku = form.watch(
                                  `sku_bifurcation.${index}.sku`,
                                );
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
                                        mrDataMap[currentSkuId]
                                          .sort((a, b) => b.is_lowest - a.is_lowest)
                                          .map((mr, idx) => (
                                            <div
                                              key={idx}
                                              className={`flex justify-between items-center px-3 py-1 text-sm ${
                                                mr.is_lowest
                                                  ? "bg-green-50 dark:bg-green-900/20 border-l-4 border-green-500"
                                                  : ""
                                              }`}
                                            >
                                              <div className="grid grid-cols-9 gap-20 w-full">
                                                <span>
                                                  <b>POID:</b> {mr.id}
                                                  {mr.is_lowest && (
                                                    <span className="px-1.5 py-[1px] text-[10px] font-medium rounded bg-green-200 text-green-800 dark:bg-green-800/30 dark:text-green-300">
                                                      Lowest
                                                    </span>
                                                  )}
                                                </span>
                                                <span className="col-span-1">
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
                                                <span>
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
                                                  <b>Due Date:</b>{" "}
                                                  {mr.due_date ?? "N/A"}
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
                      </>
                    );
                  })()}
              </div>
            ))}
          </div>

          {/* Delivery Timeline Section */}
          <DeliveryTimelineSection
            timeline={form.watch("delivery_timeline") || []}
            onChange={handleDeliveryTimelineChange}
            availableSkus={effectiveAvailableSkus}
            isEditable={isEditable}
            defaultDate={form.watch("po_due_date")}
            mrId={mrData.id}
          />

          {/* Payment Timeline Section */}
          <PaymentTimelineSection
            timeline={form.watch("payment_timeline") || []}
            onChange={(newTimeline) =>
              form.setValue("payment_timeline", newTimeline, { shouldDirty: true })
            }
            isEditable={isEditable}
            totalPOAmount={form.watch("total_amount")}
            defaultDate={form.watch("po_due_date")}
            deliveryParts={deliveryParts}
          />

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
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || ""}
                      disabled={!isEditable}
                    >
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
                          form.setValue(
                            "logistic_details.logistic_vendor_percentage",
                            100,
                          );
                          form.setValue(
                            "logistic_details.logistic_company_percentage",
                            0,
                          );
                        } else if (val === "COMPANY") {
                          form.setValue(
                            "logistic_details.logistic_vendor_percentage",
                            0,
                          );
                          form.setValue(
                            "logistic_details.logistic_company_percentage",
                            100,
                          );
                        } else if (val === "SPLIT") {
                          form.setValue(
                            "logistic_details.logistic_vendor_percentage",
                            50,
                          );
                          form.setValue(
                            "logistic_details.logistic_company_percentage",
                            50,
                          );
                        }
                      }}
                      value={field.value || "VENDOR"}
                      disabled={!isEditable}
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
                        disabled={!isEditable}
                        {...field}
                        value={
                          field.value !== undefined && field.value !== null
                            ? field.value
                            : ""
                        }
                        onChange={(e) => {
                          const valStr = e.target.value;
                          const val = valStr === "" ? undefined : Number(valStr);
                          field.onChange(val);
                          if (
                            val !== undefined &&
                            !isNaN(val) &&
                            val >= 0 &&
                            val <= 100
                          ) {
                            form.setValue(
                              "logistic_details.logistic_company_percentage",
                              parseFloat((100 - val).toFixed(2)),
                            );
                            if (val === 100) {
                              form.setValue(
                                "logistic_details.logistic_cost_bearer",
                                "VENDOR",
                              );
                            } else if (val === 0) {
                              form.setValue(
                                "logistic_details.logistic_cost_bearer",
                                "COMPANY",
                              );
                            } else {
                              form.setValue(
                                "logistic_details.logistic_cost_bearer",
                                "SPLIT",
                              );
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
                        disabled={!isEditable}
                        {...field}
                        value={
                          field.value !== undefined && field.value !== null
                            ? field.value
                            : ""
                        }
                        onChange={(e) => {
                          const valStr = e.target.value;
                          const val = valStr === "" ? undefined : Number(valStr);
                          field.onChange(val);
                          if (
                            val !== undefined &&
                            !isNaN(val) &&
                            val >= 0 &&
                            val <= 100
                          ) {
                            form.setValue(
                              "logistic_details.logistic_vendor_percentage",
                              parseFloat((100 - val).toFixed(2)),
                            );
                            if (val === 100) {
                              form.setValue(
                                "logistic_details.logistic_cost_bearer",
                                "COMPANY",
                              );
                            } else if (val === 0) {
                              form.setValue(
                                "logistic_details.logistic_cost_bearer",
                                "VENDOR",
                              );
                            } else {
                              form.setValue(
                                "logistic_details.logistic_cost_bearer",
                                "SPLIT",
                              );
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
                            step="any"
                            {...field}
                            disabled={!isEditable}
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
                            disabled={!isEditable}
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
                          disabled={!isEditable}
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
                            step="any"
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
          {/* Advance Payment Section */}
          <div className="space-y-4">
            <h3 className="text-lg font-medium">Advance Payment Terms</h3>

            {mrData?.advances?.length > 0 ? (
              mrData.advances.map((adv: any, index: number) => (
                <div
                  key={index}
                  className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 border border-gray-400 rounded-lg"
                >
                  <div>
                    <p className="font-medium">Type</p>
                    <p>{adv.unit_type}</p>
                  </div>

                  {adv.unit_type === "Percentage" && (
                    <div>
                      <p className="font-medium">Percentage</p>
                      <p>{adv.value}%</p>
                    </div>
                  )}

                  <div>
                    <p className="font-medium">Calculated Amount</p>
                    <p>₹ {Number(adv.calculated_amount).toLocaleString("en-IN")}</p>
                  </div>

                  <div>
                    <p className="font-medium">Due Date</p>
                    <p>{new Date(adv.due_date).toLocaleDateString("en-IN")}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No advance payments added.</p>
            )}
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
                            disabled={!isEditable}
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
                            disabled={!isEditable}
                            value={
                              field.value instanceof Date
                                ? field.value
                                : field.value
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
                    disabled={!isEditable}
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
                      disabled={!isEditable}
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
                        disabled={!isEditable}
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
                      disabled={!isEditable}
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
                      disabled={!isEditable}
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
                      disabled={!isEditable}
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
                      disabled={!isEditable}
                      onChange={field.onChange}
                      placeholder="Select PO Location"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* MR Actions Input */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full mt-6">
            {/* MR is Reviewed */}
            {/* MR Review Date */}
            {mrData.mr_review_date && (
              <div className="w-full">PO Review: {mrData.mr_review_date}</div>
            )}

            {/* PO Number */}
            {!mrData.po_created_date && mrData.mr_review_date && (
              <div className="w-full">
                <FormField
                  control={form.control}
                  name="po_number"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="required">PO Number</FormLabel>
                      <FormControl>
                        <Input placeholder="Enter PO Number" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            {/* Job Work: annex is auto-generated at PO release — no manual fields needed */}

            {/* PO is Created */}
            {/* PO Number */}
            {mrData.po_created_date && (
              <div className="w-full">PO Number: {mrData.po_number}</div>
            )}

            {/* PO Created Date */}
            {mrData.po_created_date && (
              <div className="w-full">PO Created: {mrData.po_created_date}</div>
            )}

            {/* jobwork_out_order_no / material_out_challan_no are no longer shown
                — the material-issue annex is auto-appended to the PO PDF at release. */}

            {/* PO is Reviewed */}
            {/* PO Review Date */}
            {mrData.po_review_date && (
              <div className="w-full">PO Review: {mrData.po_review_date}</div>
            )}

            {/* PO is Approved */}
            {/* Remarks */}
            {!mrData.po_approved_date && mrData.po_review_date && (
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

            {/* PO Approve Date */}
            {mrData.po_approved_date && (
              <div className="w-full">PO Approved: {mrData.po_approved_date}</div>
            )}

            {/* Remarks */}
            {mrData.po_approved_date && (
              <div className="w-full">Remarks: {mrData.remarks}</div>
            )}
          </div>

          {/* MR Workflow Action Buttons */}
          <div className="flex justify-center gap-x-4">
            {!mrData.mr_review_date &&
              typeof userRole === "number" &&
              (userRole <= 2 || userRole === 7) && (
                <Button
                  type="button"
                  className="w-60 h-70 text-lg"
                  onClick={() => onMRReview()}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <FaSpinner className="animate-spin mr-2" />
                  ) : (
                    "PO Review"
                  )}
                </Button>
              )}
            {!mrData.po_created_date &&
              mrData.mr_review_date &&
              typeof userRole === "number" &&
              (userRole <= 2 || userRole === 7) && (
                <Button
                  type="button"
                  className="w-60 h-70 text-lg"
                  onClick={() => onPOCreated()}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <FaSpinner className="animate-spin mr-2" />
                  ) : (
                    "Create PO"
                  )}
                </Button>
              )}
            {!mrData.po_review_date &&
              mrData.po_created_date &&
              typeof userRole === "number" &&
              (userRole <= 1 || userRole === 7) && (
                <Button
                  type="button"
                  className="w-60 h-70 text-lg"
                  onClick={() => setShowPOReviewTermsDialog(true)}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <FaSpinner className="animate-spin mr-2" />
                  ) : (
                    "PO Review"
                  )}
                </Button>
              )}
            {!mrData.po_approved_date &&
              mrData.po_review_date &&
              (canApprovePO() ? (
                <Button
                  type="button"
                  className="w-60 h-70 text-lg"
                  onClick={() => onPOApprove()}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <FaSpinner className="animate-spin mr-2" />
                  ) : (
                    "Approve PO"
                  )}
                </Button>
              ) : (
                <div className="flex items-center gap-2 px-5 py-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 text-base font-medium shadow-sm">
                  <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-pulse flex-shrink-0" />
                  <span>
                    Approval pending from:{" "}
                    <strong className="font-semibold text-amber-950 dark:text-amber-100">
                      {getPendingApproverName()}
                    </strong>
                  </span>
                </div>
              ))}
            {/* PO Upload */}
            {mrData.po_approved_date && !mrData.po_drive_id && (
              <div className="w-full flex flex-col justify-center items-center gap-2">
                <Button
                  type="button"
                  onClick={() => setUploadDialogOpen(true)}
                  disabled={
                    isSubmitting ||
                    (isJobWorkType &&
                      mrData.is_jobwork_material_final_issued === false)
                  }
                  className="w-60 h-70 text-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <FaSpinner className="animate-spin mr-2" />{" "}
                      {/* spinner icon */}
                      Uploading PO ...
                    </>
                  ) : (
                    "Upload PO"
                  )}
                </Button>
                {isJobWorkType &&
                  mrData.is_jobwork_material_final_issued === false && (
                    <div className="flex flex-col items-center gap-2 max-w-md w-full">
                      <p className="text-xs text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 rounded-lg border border-amber-300 dark:border-amber-800 text-center w-full shadow-2xs">
                        ⚠️ PO Upload disabled: Materials must be marked as{" "}
                        <b>Final Issued</b> in the Job Work Plan before uploading the
                        PO.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsJobWorkEmailOpen(true)}
                        className="border-amber-500 text-amber-900 bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700 font-semibold text-xs gap-1.5 h-8 shadow-2xs"
                      >
                        <Mail className="w-3.5 h-3.5 text-amber-600" />
                        Send Reminder to Prahlad, Inventory & Bhuvi
                      </Button>
                    </div>
                  )}
                <POUploadDialog
                  onUpload={onPOUpload}
                  open={uploadDialogOpen}
                  setOpen={setUploadDialogOpen}
                  isJobWork={isJobWorkType}
                />
                <JobWorkMaterialEmailDialog
                  mrid={mrData.id}
                  poNumber={mrData.po_number}
                  vendorName={mrData.vendor_code}
                  open={isJobWorkEmailOpen}
                  onOpenChange={setIsJobWorkEmailOpen}
                />
              </div>
            )}

            {/* PO Download Button */}
            <div className="flex flex-wrap justify-center gap-4">
              {/* Existing PO Download Button */}
              {mrData.po_drive_id && (
                <Button
                  type="button"
                  onClick={() => onPODownload()}
                  className="w-60 h-12 text-lg bg-slate-800 hover:bg-slate-900"
                >
                  {isSubmitting ? (
                    <FaSpinner className="animate-spin mr-2" />
                  ) : (
                    "Download PO"
                  )}
                </Button>
              )}
            </div>
          </div>
          {poUploadIssue && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
              <div className="bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg shadow-lg w-full max-w-2xl p-6">
                <h2 className="text-lg font-semibold mb-2">
                  {poUploadIssue.status === "blocked"
                    ? "PO Validation Failed (Hard Block)"
                    : "PO Validation Requires Confirmation"}
                </h2>

                <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                  {poUploadIssue.message}
                </p>

                <div className="border rounded-md overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-100 dark:bg-gray-800">
                      <tr>
                        <th className="p-2 text-left text-gray-700 dark:text-gray-200">
                          Field
                        </th>
                        <th className="p-2 text-left text-gray-700 dark:text-gray-200">
                          Expected
                        </th>
                        <th className="p-2 text-left text-gray-700 dark:text-gray-200">
                          Found in PDF
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {poUploadIssue.status === "blocked" &&
                        poUploadIssue.errors?.map((err: any, idx: number) => (
                          <tr
                            key={idx}
                            className="border-t border-gray-200 dark:border-gray-700"
                          >
                            <td className="p-2 font-medium">{err.field}</td>
                            <td className="p-2 text-green-700 dark:text-green-400">
                              {err.expected}
                            </td>
                            <td className="p-2 text-red-700 dark:text-red-400">
                              {err.found}
                            </td>
                          </tr>
                        ))}

                      {poUploadIssue.status !== "blocked" &&
                        poUploadIssue.expected &&
                        Object.keys(poUploadIssue.expected).map(
                          (key: string, idx: number) => (
                            <tr key={idx} className="border-t">
                              <td className="p-2 font-medium">{key}</td>
                              <td className="p-2 text-green-700">
                                {poUploadIssue.expected[key]}
                              </td>
                              <td className="p-2 text-red-700">
                                {poUploadIssue.extracted[key]}
                              </td>
                            </tr>
                          ),
                        )}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-3 mt-4">
                  <Button variant="outline" onClick={() => setPoUploadIssue(null)}>
                    Cancel
                  </Button>

                  {poUploadIssue.can_force_submit && (
                    <Button
                      variant="destructive"
                      onClick={() => {
                        if (!pendingPOFile) {
                          toast.error("No file available to force submit");
                          return;
                        }
                        setPoUploadIssue(null);
                        // Trigger force-submit with stored PO file only
                        onPOUpload(pendingPOFile, undefined, true);
                      }}
                    >
                      {poUploadIssue.status === "blocked"
                        ? "Force Submit (Dev Override)"
                        : "Force Submit"}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {vendorOverdueIssue && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
              <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-900/50 text-gray-900 dark:text-gray-100 rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Modal Header */}
                <div className="p-6 border-b border-gray-100 dark:border-gray-800 bg-red-50/50 dark:bg-red-950/20">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-red-100 dark:bg-red-900/50 flex items-center justify-center text-red-600 dark:text-red-400">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-red-900 dark:text-red-300">
                        PO Review Locked: Vendor Has Overdue Purchase Orders
                      </h2>
                      <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">
                        Vendor:{" "}
                        <span className="font-semibold underline">
                          {vendorOverdueIssue.vendor_name || "Unknown"}
                        </span>{" "}
                        has pending purchase orders past their due date.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Modal Body */}
                <div className="p-6 overflow-y-auto space-y-4 flex-1">
                  {vendorOverdueIssue.overdue_pos &&
                  vendorOverdueIssue.overdue_pos.length > 0 ? (
                    <>
                      <p className="text-sm text-gray-600 dark:text-gray-300">
                        To unlock PO Review, revise the due dates of the overdue
                        purchase orders below, or confirm that the dates will be
                        updated in Tally:
                      </p>

                      <div className="border rounded-lg overflow-hidden dark:border-gray-800">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 dark:bg-gray-800/60 text-xs font-semibold uppercase text-gray-600 dark:text-gray-300">
                            <tr>
                              <th className="p-3 text-left">PO Number</th>
                              <th className="p-3 text-left">Items</th>
                              <th className="p-3 text-left">Due Date</th>
                              <th className="p-3 text-left">Overdue By</th>
                              <th className="p-3 text-left">Revise Due Date</th>
                              <th className="p-3 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {vendorOverdueIssue.overdue_pos.map(
                              (po: any, idx: number) => {
                                const orderNo = po.order_number;
                                const isUpdating = updatingPo === orderNo;
                                const hasDate = !!revisedDates[orderNo];
                                const isConfirmed = !!tallyConfirmed[orderNo];

                                return (
                                  <tr
                                    key={idx}
                                    className="hover:bg-gray-50/50 dark:hover:bg-gray-800/30"
                                  >
                                    <td className="p-3 font-mono font-semibold text-gray-900 dark:text-gray-100">
                                      {orderNo}
                                    </td>
                                    <td
                                      className="p-3 max-w-[180px] truncate text-xs text-gray-600 dark:text-gray-300"
                                      title={po.items_summary}
                                    >
                                      {po.items_summary || "—"}
                                    </td>
                                    <td className="p-3 whitespace-nowrap text-xs text-gray-600 dark:text-gray-400">
                                      {po.revised_due_on ? (
                                        <div>
                                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                                            {po.revised_due_on}
                                          </span>
                                          <div className="text-[10px] text-gray-400 line-through">
                                            Orig: {po.original_due_on || po.due_on}
                                          </div>
                                        </div>
                                      ) : (
                                        po.due_on || "N/A"
                                      )}
                                    </td>
                                    <td className="p-3 whitespace-nowrap">
                                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 border border-red-200 dark:border-red-800">
                                        {po.days_overdue}d overdue
                                      </span>
                                    </td>
                                    <td className="p-3 space-y-1.5 min-w-[220px]">
                                      <input
                                        type="date"
                                        min={new Date().toISOString().split("T")[0]}
                                        value={revisedDates[orderNo] || ""}
                                        onChange={(e) =>
                                          setRevisedDates((prev) => ({
                                            ...prev,
                                            [orderNo]: e.target.value,
                                          }))
                                        }
                                        className="w-full text-xs px-2 py-1 border rounded border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-primary"
                                      />
                                      <label className="flex items-start gap-1.5 text-[11px] text-gray-600 dark:text-gray-400 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={isConfirmed}
                                          onChange={(e) =>
                                            setTallyConfirmed((prev) => ({
                                              ...prev,
                                              [orderNo]: e.target.checked,
                                            }))
                                          }
                                          className="mt-0.5 rounded border-gray-300 text-primary focus:ring-primary h-3 w-3"
                                        />
                                        <span>
                                          I will change this in Tally also
                                        </span>
                                      </label>
                                    </td>
                                    <td className="p-3 text-center whitespace-nowrap">
                                      <Button
                                        size="sm"
                                        className="h-8 text-xs font-medium"
                                        disabled={
                                          !hasDate || !isConfirmed || isUpdating
                                        }
                                        onClick={() =>
                                          handleReviseOverduePoDate(orderNo)
                                        }
                                      >
                                        {isUpdating ? (
                                          <FaSpinner className="animate-spin h-3.5 w-3.5" />
                                        ) : (
                                          "Update"
                                        )}
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              },
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="p-6 border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-lg text-center space-y-3">
                      <div className="h-12 w-12 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mx-auto">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <h3 className="text-base font-semibold text-emerald-900 dark:text-emerald-300">
                        All Overdue POs Resolved!
                      </h3>
                      <p className="text-sm text-emerald-700 dark:text-emerald-400 max-w-md mx-auto">
                        All overdue purchase orders for this vendor have been
                        successfully revised. You can now proceed with reviewing
                        this purchase order.
                      </p>
                      <div className="pt-2">
                        <Button
                          className="bg-emerald-600 hover:bg-emerald-700 text-white"
                          onClick={() => onPOReview(false)}
                          disabled={isSubmitting}
                        >
                          {isSubmitting ? (
                            <FaSpinner className="animate-spin mr-2" />
                          ) : null}
                          Proceed with PO Review
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer */}
                <div className="p-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/50 flex items-center justify-between">
                  <p className="text-xs text-gray-500">
                    {vendorOverdueIssue.overdue_pos?.length > 0
                      ? `${vendorOverdueIssue.overdue_pos.length} overdue PO(s) remaining`
                      : "Ready to review"}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setVendorOverdueIssue(null)}
                    >
                      Close
                    </Button>

                    {(vendorOverdueIssue.can_force_review ||
                      user?.id === 1 ||
                      userRole === 7 ||
                      user?.role === 7) &&
                      vendorOverdueIssue.overdue_pos?.length > 0 && (
                        <Button
                          variant="destructive"
                          onClick={() => onPOReview(true)}
                          disabled={isSubmitting}
                          title="Admin override: Proceed with PO review despite vendor overdue POs"
                        >
                          {isSubmitting ? (
                            <FaSpinner className="animate-spin mr-2" />
                          ) : (
                            <ShieldAlert className="h-4 w-4 mr-1.5" />
                          )}
                          Force Review (Admin Override)
                        </Button>
                      )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PO Review Quality & Return Terms Summary Dialog */}
          <Dialog
            open={showPOReviewTermsDialog}
            onOpenChange={setShowPOReviewTermsDialog}
          >
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                  <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                  Quality & Return Terms Review
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500">
                  Please review the Quality & Return Terms configured for Purchase
                  Order{" "}
                  <strong>{mrData.po_number || `PO-REQ #${mrData.id}`}</strong>{" "}
                  before confirming PO Review.
                </DialogDescription>
              </DialogHeader>

              <div className="py-2 space-y-3 text-xs">
                {form.watch("apply_quality_return_terms") ??
                mrData.apply_quality_return_terms ? (
                  <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/40 p-3.5 space-y-3">
                    {/* Policy Status Grid */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-2.5 bg-white dark:bg-slate-900 rounded border border-gray-200 dark:border-gray-800">
                        <span className="text-[11px] text-gray-500 block">
                          Return Policy
                        </span>
                        <span className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 inline-flex items-center gap-1.5">
                          {form.watch("quality_return_terms.return_allowed") ??
                          mrData.quality_return_terms?.return_allowed ? (
                            <span className="text-emerald-600 font-medium">
                              ✓ Return Allowed
                            </span>
                          ) : (
                            <span className="text-amber-600 font-medium">
                              ✗ No Returns (Debit Note Only)
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="p-2.5 bg-white dark:bg-slate-900 rounded border border-gray-200 dark:border-gray-800">
                        <span className="text-[11px] text-gray-500 block">
                          Replacement Policy
                        </span>
                        <span className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 inline-flex items-center gap-1.5">
                          {(form.watch("quality_return_terms.return_allowed") ??
                            mrData.quality_return_terms?.return_allowed) &&
                          (form.watch("quality_return_terms.replacement_allowed") ??
                            mrData.quality_return_terms?.replacement_allowed) ? (
                            <span className="text-emerald-600 font-medium">
                              ✓ Replacement Allowed
                            </span>
                          ) : (
                            <span className="text-gray-500 font-medium">
                              ✗ No Replacements
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Replacement Conditions */}
                    {(form.watch("quality_return_terms.return_allowed") ??
                      mrData.quality_return_terms?.return_allowed) &&
                      (form.watch("quality_return_terms.replacement_allowed") ??
                        mrData.quality_return_terms?.replacement_allowed) && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="p-2.5 bg-white dark:bg-slate-900 rounded border border-gray-200 dark:border-gray-800">
                            <span className="text-[11px] text-gray-500 block">
                              Replacement Window
                            </span>
                            <span className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 block">
                              {form.watch(
                                "quality_return_terms.replacement_days_limit",
                              ) ??
                              mrData.quality_return_terms?.replacement_days_limit
                                ? `${
                                    form.watch(
                                      "quality_return_terms.replacement_days_limit",
                                    ) ??
                                    mrData.quality_return_terms
                                      ?.replacement_days_limit
                                  } Days`
                                : "Standard Policy"}
                            </span>
                          </div>

                          <div className="p-2.5 bg-white dark:bg-slate-900 rounded border border-gray-200 dark:border-gray-800">
                            <span className="text-[11px] text-gray-500 block">
                              Fault Tolerance Threshold
                            </span>
                            <span className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 block">
                              {(form.watch(
                                "quality_return_terms.fault_tolerance_percentage",
                              ) ??
                                mrData.quality_return_terms
                                  ?.fault_tolerance_percentage) !== undefined &&
                              (form.watch(
                                "quality_return_terms.fault_tolerance_percentage",
                              ) ??
                                mrData.quality_return_terms
                                  ?.fault_tolerance_percentage) !== null
                                ? `${
                                    form.watch(
                                      "quality_return_terms.fault_tolerance_percentage",
                                    ) ??
                                    mrData.quality_return_terms
                                      ?.fault_tolerance_percentage
                                  }% Defect Limit`
                                : "0% Tolerance"}
                            </span>
                          </div>
                        </div>
                      )}

                    {/* Transport & Shipping Section */}
                    <div className="p-2.5 bg-white dark:bg-slate-900 rounded border border-gray-200 dark:border-gray-800 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[11px] text-gray-500">
                          Mode of Transportation:
                        </span>
                        <span className="font-semibold text-gray-900 dark:text-gray-100">
                          {form.watch(
                            "quality_return_terms.mode_of_transportation",
                          ) ||
                            (mrData.quality_return_terms as any)
                              ?.mode_of_transportation ||
                            "Road"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs border-t border-gray-100 dark:border-gray-800 pt-1.5">
                        <span className="text-[11px] text-gray-500">
                          Transport Responsibility:
                        </span>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                          {(form.watch(
                            "quality_return_terms.transport_cost_responsibility",
                          ) ||
                            mrData.quality_return_terms
                              ?.transport_cost_responsibility) === "VENDOR"
                            ? "Vendor (100%)"
                            : (form.watch(
                                  "quality_return_terms.transport_cost_responsibility",
                                ) ||
                                  mrData.quality_return_terms
                                    ?.transport_cost_responsibility) === "COMPANY"
                              ? "Company (100%)"
                              : "Split / Shared %"}
                        </span>
                      </div>

                      {((form.watch(
                        "quality_return_terms.vendor_transport_percentage",
                      ) ??
                        mrData.quality_return_terms
                          ?.vendor_transport_percentage) !== undefined ||
                        (form.watch(
                          "quality_return_terms.company_transport_percentage",
                        ) ??
                          mrData.quality_return_terms
                            ?.company_transport_percentage) !== undefined) && (
                        <div className="flex items-center justify-between text-xs bg-blue-50/60 dark:bg-blue-950/30 p-2 rounded border border-blue-100 dark:border-blue-900">
                          <span className="text-gray-700 dark:text-gray-300">
                            Vendor Shipping:{" "}
                            <strong>
                              {form.watch(
                                "quality_return_terms.vendor_transport_percentage",
                              ) ??
                                mrData.quality_return_terms
                                  ?.vendor_transport_percentage ??
                                0}
                              %
                            </strong>
                          </span>
                          <span className="text-gray-700 dark:text-gray-300">
                            Company Shipping:{" "}
                            <strong>
                              {form.watch(
                                "quality_return_terms.company_transport_percentage",
                              ) ??
                                mrData.quality_return_terms
                                  ?.company_transport_percentage ??
                                0}
                              %
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 text-center space-y-1">
                    <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                      Quality & Return Terms Not Applied
                    </p>
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Standard company return & replacement conditions will apply
                      for this purchase order.
                    </p>
                  </div>
                )}
              </div>

              <DialogFooter className="flex flex-row justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowPOReviewTermsDialog(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                  onClick={() => {
                    setShowPOReviewTermsDialog(false);
                    onPOReview();
                  }}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <FaSpinner className="animate-spin mr-2" />
                  ) : null}
                  Proceed with PO Review
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </form>
      </Form>
    </TooltipProvider>
  );
}
