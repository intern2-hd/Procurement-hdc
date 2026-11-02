import { convertDBDateFormat } from "@/middleware/functions/dataUpdate";
import { Inventory } from "@/middleware/models/procurement/Inventory";
import { PR } from "@/middleware/models/procurement/PR";
import { SkuPRBifurcation } from "@/middleware/models/procurement/SkuPRBifurcation";
import { Product } from "@/middleware/models/product-master/Product";
import { PRService } from "@/middleware/services/procurement/PRService";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { zodResolver } from "@hookform/resolvers/zod";
import { usePathname, useRouter } from "next/navigation";
import { copyToClipboard } from "@/lib/procurementClipboard";
import { toast as sonnerToast } from "sonner";
import { useToast } from "@/components/ui/use-toast";
import { Checkbox } from "@/components/ui/checkbox";
import { useEffect, useMemo, useState, useCallback } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import Link from "next/link";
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
import { cn } from "@/lib/utils";
import { Input } from "./ui/input";
import { InventoryInfo } from "./ui/inventory-info";
import { DeleteConfirmationDialog } from "./ui/confirm-delete";
import { differenceInDays, set } from "date-fns";
import { FaSpinner } from "react-icons/fa";
import { Textarea } from "./ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { SkuPRBifurcationService } from "@/middleware/services/procurement/SkuPRBifurcationService";
import { MR } from "@/middleware/models/procurement/MR";

import ImageBombingCarouselDialog from "./ui/ImageBombingCarouselDialog";
import { ExtraChargesBifurcation } from "@/middleware/models/procurement/ExtraChargesBifurcation";
import { Combobox } from "./ui/combobox";

import { ExtraChargesBifurcationService } from "@/middleware/services/procurement/ExtraChargesBifurcationService";

import JobBomSelectionDialog from "./job_work_bom";
import { JobWork } from "@/middleware/models/procurement/job_work";
import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService";
import { Dialog, DialogContent, DialogTitle } from "@radix-ui/react-dialog";
import { DialogHeader } from "./ui/dialog";
import { JobWorkService } from "@/middleware/services/procurement/JobWorkServices";
import { formatDistanceToNow } from "date-fns";
import { User } from "@/middleware/models/User";
import useStore from "@/stores/authStore";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const OtherJobWorkSchema = z.object({
  vendor_code: z.number().optional(),
  skuid: z.string().optional(),
  process_type: z.string().optional(),
  qty: z.number().optional(),
  cop_in_house: z.number().optional(),
  cop_in_job: z.number().optional(),
  vendor_rate: z.number().optional(),
  remarks: z.string().optional(),

  bom_data: z
    .array(
      z.object({
        SelectedSkus: z.array(z.string()).optional(),
        unit_of_measure: z.string().optional(),
        quantity: z.number().optional(),
        image_url: z.string().optional(),
        remarks: z.string().optional(),
      }),
    )
    .optional(),
});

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

const prFormSchema = z.object({
  remarks: z.string().optional(),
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

  other_job_work: z.array(OtherJobWorkSchema).optional(),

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
  allTypes: Array<any>;
  allDepartments: Array<any>;
  allReasons: Array<any>;

  extraChargesBifurcation: Array<ExtraChargesBifurcation>;
  jobWork: Array<JobWork>;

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
  jobWork,
  extraChargesBifurcation,
  allTypes = [],
  allDepartments = [],
  allReasons = [],
}: EditPRProps) {
  // States
  const [openDialogIndex, setOpenDialogIndex] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isEditable, setIsEditable] = useState(false);
  const [updatePrData, setUpdatedPrData] = useState(prData);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);

  const { user } = useStore();
  const { toast: uiToast } = useToast();
  // const isNotApproved = !prData?.pr_approved_date;
  const isDevRole = user?.id === 7;

  const canDelete = isDevRole;

  const [updateSkuBifurcation, setUpdatedSkuBifurcation] =
    useState<Array<SkuPRBifurcation>>(skuBifurcation);

  // Filter and Selection State
  const [skuFilter, setSkuFilter] = useState<
    "all" | "pending_rfq" | "pending_mr" | "completed"
  >("all");
  const [selectedSkuIndices, setSelectedSkuIndices] = useState<Set<number>>(
    new Set(),
  );

  const [hdcRows, setHdcRows] = useState<{ [key: number]: boolean }>({});
  const [jobworkRows, setJobworkRows] = useState<{ [key: number]: boolean }>({});
  const typeName = allTypes.find((t) => t.id === prData.type)?.name ?? "";

  const departmentName =
    allDepartments.find((d) => d.id === prData.department)?.name ?? "";

  const reasonName = allReasons.find((r) => r.id === prData.reason)?.name ?? "";

  const prddd = prData;
  useEffect(() => {
    console.log("PR Data in Edit Form:", prddd);
  });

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
        sku: [""],
        unit_of_measure: "",
        quantity: 0,
        image_url: "",
        remarks: "",
      },
    ],
  };

  // Default Form State
  // Default Form State
  const initialDefaultFormState = useMemo(() => {
    const state: any = {
      remarks: "",
      is_priority: prData.is_priority === true,
      location: prData.location || "Ahmedabad",
      type: typeName,
      department: departmentName,
      reason: reasonName,
      sku_bifurcation:
        updateSkuBifurcation?.map((item) => ({
          ...defaultSkuItem,
          ...item,
          rfqid: item.rfqid || 0,
          delivery_date: item.delivery_date
            ? new Date(item.delivery_date)
            : undefined,
        })) || [],
      extra_charges_bifurcation: (() => {
        const jwTotal = (jobWork && jobWork.length > 0)
          ? jobWork.reduce(
              (sum, jw) =>
                sum +
                (Number(jw.qty) || 0) *
                  (Number(jw.Vendor_rate ?? jw.vendor_rate ?? 0)),
              0
            )
          : 0;

        if (extraChargesBifurcation?.length) {
          return extraChargesBifurcation.map((c, idx) => {
            let remarksVal = c.remarks || "";
            if (
              !remarksVal ||
              remarksVal.toLowerCase().includes("job work") ||
              ((jobWork?.length ?? 0) > 0 && !remarksVal)
            ) {
              remarksVal = "Raw Material Processing Charges";
            }
            const isJwCategory =
              remarksVal.toLowerCase() === "raw material processing charges" ||
              idx === 0;
            const chargesAmount =
              isJwCategory && jwTotal > 0 ? jwTotal : c.amount || 0;

            const safeTax =
              c.tax !== undefined && c.tax !== null && Number(c.tax) >= 0
                ? Number(c.tax)
                : 0;

            return {
              extra_charges: chargesAmount,
              tax: safeTax,
              extra_charges_remarks: remarksVal,
              extra_charges_amount:
                chargesAmount + (chargesAmount * safeTax) / 100,
            };
          });
        }

        return [
          {
            ...defaultExtraChargeItem,
            extra_charges: jwTotal > 0 ? jwTotal : 0,
            extra_charges_remarks: "Raw Material Processing Charges",
            extra_charges_amount: jwTotal > 0 ? jwTotal : 0,
          },
        ];
      })(),
      other_job_work: jobWork?.length
        ? jobWork.map((j) => {
            const matchedSku = allSkus.find(
              (s) => String(s.id) === String(j.skuid) || s.sku === j.skuid
            );
            return {
              id: j.id,
              skuid: matchedSku ? matchedSku.sku : String(j.skuid || j.id || ""),
              qty: j.qty,
              process_type: j.process_type,
              cop_in_house: j.cop_in_house ?? 0,
              cop_in_job: j.cop_in_job ?? 0,
              vendor_code: j.vendor_code,
              vendor_rate: j.Vendor_rate ?? 0,
              remarks: j.remarks,
              bom_data: Array.isArray(j.bom_data) && j.bom_data.length > 0
                ? j.bom_data
                    .filter((b: any) =>
                      Boolean(
                        b.sku ||
                          (Array.isArray(b.SelectedSkus)
                            ? b.SelectedSkus[0]
                            : b.SelectedSkus) ||
                          b.component_sku
                      )
                    )
                    .map((b: any) => ({
                      id: b.id || b.component_id,
                      component_id: b.component_id || b.id,
                      sku:
                        b.sku ||
                        (Array.isArray(b.SelectedSkus)
                          ? b.SelectedSkus[0]
                          : b.SelectedSkus) ||
                        b.component_sku ||
                        "",
                      name: b.name || b.component_name || "",
                      quantity: Number(b.quantity ?? b.qty ?? 1),
                      unit_of_measure: b.unit_of_measure || b.uom || "Nos",
                      image_url: b.image_url || "",
                      level: b.level ?? 1,
                      is_selected: b.is_selected !== false,
                    }))
                : [],
            };
          })
        : [], // <-- always an array, even if empty
    };

    return state;
  }, [updateSkuBifurcation, extraChargesBifurcation, jobWork, prData, allSkus]);
  console.log(
    "Initial Default Form State: ",
    initialDefaultFormState.other_job_work,
  );

  // Form Definition
  const form = useForm<prForm>({
    resolver: zodResolver(prFormSchema),
    defaultValues: initialDefaultFormState,
  });

  console.log("Form State After Reset", form.getValues());

  console.log("Form State After Reset", form.getValues());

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

  const {
    fields: fieldsOtherJobWork,
    insert: insertOtherJobWork,
    remove: removeOtherJobWork,
  } = useFieldArray({
    control: form.control,
    name: "other_job_work",
  });

  // useEffect(() => {
  //   form.reset({
  //     ...form.getValues(), // preserve current values
  //     ...initialDefaultFormState, // overwrite only known fields
  //   });
  // }, [initialDefaultFormState]);

  useEffect(() => {
    const extraCharges = initialDefaultFormState.extra_charges_bifurcation;

    const newHdcRows: Record<number, boolean> = {};
    const newJobworkRows: Record<number, boolean> = {};

    extraCharges.forEach((item, index) => {
      if (!item?.extra_charges_remarks) return;

      const remark = item.extra_charges_remarks.toLowerCase();

      // detect HDC
      if (remark.includes("hdc") || remark === "hdc") {
        newHdcRows[index] = true;
      }

      // detect Other Job Work
    });

    setHdcRows(newHdcRows);
    setJobworkRows(newJobworkRows);
  }, [initialDefaultFormState]);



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

  // Function to auto-calculate Extra Charges (Service Details) from Job Work Bifurcation
  const recalculateJobWorkCharges = () => {
    const jobWorks = form.getValues("other_job_work") || [];
    if (jobWorks.length === 0) return;
    const totalJobWorkCharges = jobWorks.reduce(
      (sum, jw) => sum + (Number(jw.qty) || 0) * (Number(jw.vendor_rate) || 0),
      0
    );
    const extraCharges = form.getValues("extra_charges_bifurcation") || [];
    let targetIndex = extraCharges.findIndex(
      (e) =>
        e.extra_charges_remarks?.toLowerCase() ===
          "raw material processing charges" ||
        e.extra_charges_remarks?.toLowerCase()?.includes("job work")
    );
    if (targetIndex === -1 && extraCharges.length > 0) {
      targetIndex = 0;
    }
    if (targetIndex >= 0) {
      form.setValue(
        `extra_charges_bifurcation.${targetIndex}.extra_charges`,
        totalJobWorkCharges
      );
      const currentTax = Number(
        form.getValues(`extra_charges_bifurcation.${targetIndex}.tax`)
      );
      if (currentTax < 0 || isNaN(currentTax)) {
        form.setValue(`extra_charges_bifurcation.${targetIndex}.tax`, 0);
      }
      calculateExtraChargesAmount(targetIndex);
    }
  };
  const validateJobWorkBOM = () => {
    const jobWorkEntries = form.getValues("other_job_work");

    // If there's no job work, it's valid to proceed
    if (!jobWorkEntries || jobWorkEntries.length === 0) return true;

    // Check if every job work row has bom_data with at least one item
    const allHaveBom = jobWorkEntries.every(
      (job) =>
        job.bom_data && job.bom_data.length > 0 && job.bom_data[0].sku !== "",
    );

    if (!allHaveBom) {
      sonnerToast.error(
        "Validation Failed: All Job Work items must have a BOM selected before Review/Approval.",
      );
      return false;
    }

    return true;
  };

  // Listen for cross-tab updates (e.g. from RFQ or MR forms)
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "procurement_updated" && e.newValue) {
        try {
          const update = JSON.parse(e.newValue);
          // If the update is for the current PR
          if (update.prid === prData.id) {
            const currentSkus = form.getValues("sku_bifurcation");
            let modified = false;

            const newSkus = currentSkus.map((sku: any) => {
              if (update.pr_line_item_ids.includes(sku.id)) {
                modified = true;
                if (update.type === "rfq") {
                  return { ...sku, rfqid: 1 }; // Fake an rfqid to move it to "Pending MR"
                } else if (update.type === "mr") {
                  return { ...sku, mrid: 1 }; // Fake an mrid to move it to "Completed"
                }
              }
              return sku;
            });

            if (modified) {
              form.setValue("sku_bifurcation", newSkus, { shouldValidate: false });
              // Also update the local state which is used for rendering!
              setUpdatedSkuBifurcation((prev) =>
                prev.map((sku) => {
                  if (update.pr_line_item_ids.includes(sku.id)) {
                    if (update.type === "rfq") return { ...sku, rfqid: 1 };
                    if (update.type === "mr") return { ...sku, mrid: 1 };
                  }
                  return sku;
                }),
              );
              uiToast({
                title: "PR Status Updated",
                description: `Optimistically updated ${
                  update.pr_line_item_ids.length
                } items from ${update.type.toUpperCase()} submission.`,
              });
            }
          }
        } catch (err) {}
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [prData.id, form, uiToast]);

  // Submit Handler
  const router = useRouter();
  async function onSubmit(values: prForm) {
    setIsSubmitting(true);
    const { is_priority, location, type, department, reason, ...otherValues } =
      values;

    // Prepare PR update payload
    const prDataToSend = {
      ...otherValues,
      is_priority: is_priority || false,
      location: location,
      type: type,
      department: department,
      reason: reason,
      id: updatePrData.id,
      sku_bifurcation: values.sku_bifurcation.map((sku) => ({
        ...sku,
        delivery_date: sku.delivery_date
          ? convertDBDateFormat(sku.delivery_date)
          : undefined,
        // rfqid: sku.rfqid ? Number(sku.rfqid) : null,
      })),
    };

    const otherJobWorkDataToSend = values.other_job_work?.map((job) => {
      const matchedSku = allSkus.find(
        (s) => s.sku === job.skuid || String(s.id) === String(job.skuid),
      );
      return {
        id: (job as any).id,
        skuid: matchedSku ? matchedSku.id : Number(job.skuid) || 0,
        process_type: job.process_type,
        qty: Number(job.qty),
        cop_in_house: Number(job.cop_in_house) || 0,
        cop_in_job: Number(job.cop_in_job) || 0,
        vendor_code: Number(job.vendor_code),
        vendor_rate: Number(job.vendor_rate) || 0,
        remarks: job.remarks || "",
        bom_data: job.bom_data || [],
      };
    });
    console.log("otherJobWorkDataToSend", otherJobWorkDataToSend);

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

      if (otherJobWorkDataToSend?.length > 0) {
        await JobWorkService.editJobWork(
          otherJobWorkDataToSend, // wrap in object
          updatePrData.id,
        );
      }

      sonnerToast.success("PR Edited Successfully!!!");
      // router.push("/procurement/prs")
    } catch (error) {
      console.error("PR Editing Error: ", error);
      sonnerToast.error("Failed to update PR or Extra Charges");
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
      sonnerToast.error(error.message || `${field} is required`);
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

      if (value?.other_job_work?.length > 0) {
        await JobWorkService.deleteJobWork(updatePrData.id);
      }

      router.push("/procurement/prs");
      sonnerToast.success("PR Deleted Successfully!");
    } catch (error) {
      sonnerToast.error("Failed to delete PR");
      console.error("PR Delete error: ", error);
    }
  }
  async function onPRReviewAndApprove() {
    if (!validateJobWorkBOM()) return;
    setIsSubmitting(true);

    try {
      if (!prData.pr_reviewed_date) {
        await PRService.patchPRReview(prData.id);
      }
      await PRService.patchPRApprove(prData.id, remarksValue ? remarksValue : "");
      sonnerToast.success("PR Reviewed & Approved successfully!");
      router.push("/procurement/prs");
    } catch (err: any) {
      console.error(`PR Action Error: ${err}`);
      sonnerToast.error(
        `Action failed: ${err.message || "Error communicating with server"}`,
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  // Sku Options
  const skuOptions = useMemo(() => {
    return allSkus
      .filter((sku: any) => sku.sku) // Ensure sku.sku is present
      .map((sku: any) => ({
        label: sku.sku, // Display label
        value: sku.sku, // Value as the SKU code
      }));
  }, [allSkus]);

  const skuOption = useMemo(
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

  // Inventory Lookup for fast access
  const inventoryLookup = useMemo(
    () =>
      allInventory.reduce((acc: Record<string, any>, inventory: any) => {
        acc[inventory.sku] = inventory;
        return acc;
      }, {}),
    [allInventory],
  );

  const vendorOptions = useMemo(() => {
    return allVendors
      .filter((vendor) => vendor.name) // This line prevents the 'trim' error
      .map((vendor) => ({
        label: vendor.name,
        value: vendor.id,
      }));
  }, [allVendors]);

  const [mrDataMap, setMrDataMap] = useState<Record<number, MR[]>>({});

  const [loadingMrMap, setLoadingMrMap] = useState<Record<number, boolean>>({});

  const [openMRIndex, setOpenMRIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!fieldsSku.length) return;

    const newHdcRows: Record<number, boolean> = {};

    fieldsSku.forEach((f, index) => {
      const sku = form.getValues(`sku_bifurcation.${index}.sku`);
      newHdcRows[index] = sku?.toLowerCase() === "hdc";
    });

    setHdcRows(newHdcRows);
  }, [fieldsSku]);

  const [hasHdcSku, setHasHdcSku] = useState(false);
  const [hasJobWork, setHasJobWork] = useState(false);

  // Track HDC presence and Job Work display
  useEffect(() => {
    const currentSkus = form.getValues("sku_bifurcation") || [];
    const hdcFound = currentSkus.some((sku) => sku.sku?.toLowerCase() === "hdc");
    const currentExtraCharges = form.getValues("extra_charges_bifurcation") || [];
    const extraWorkFound = currentExtraCharges.some(
      (item) =>
        item.extra_charges_remarks?.toLowerCase() ===
          "raw material processing charges" ||
        item.extra_charges_remarks?.toLowerCase()?.includes("job work"),
    );
    const hasJobWorkRecords =
      (jobWork && jobWork.length > 0) ||
      (form.getValues("other_job_work") &&
        form.getValues("other_job_work").length > 0) ||
      typeName?.toLowerCase() === "job work";

    setHasHdcSku(hdcFound);
    setHasJobWork(extraWorkFound || Boolean(hasJobWorkRecords));
  }, [
    form.watch("sku_bifurcation"),
    form.watch("extra_charges_bifurcation"),
    form.watch("other_job_work"),
    jobWork,
    typeName,
  ]);

  // Near other useMemo/useState declarations
  const isJobWorkMissingBom = useMemo(() => {
    if (!hasJobWork) return false;
    const jobWorkData = form.watch("other_job_work");
    // Returns true if there are job work rows but any row has empty bom_data
    return jobWorkData?.some(
      (job) =>
        !job.bom_data || job.bom_data.length === 0 || job.bom_data[0].sku === "",
    );
  }, [form.watch("other_job_work"), hasJobWork]);

  // useEffect(() => {
  //   async function fetchAllMR() {
  //     const newMrDataMap: Record<number, MR[]> = {};
  //     const newLoadingMap: Record<number, boolean> = {};

  //     for (const skuItem of updateSkuBifurcation) {
  //       const skuId = Number(skuItem.skuid);
  //       if (!skuId) continue;

  //       try {
  //         newLoadingMap[skuId] = true;

  //         // Make sure your service returns MR[]
  //         const mrArray = await SkuPRBifurcationService.getMRBySKU(skuId);
  //         newMrDataMap[skuId] = mrArray;
  //       } catch (error) {
  //         console.error(`Error fetching MR for SKU ${skuId}: `, error);
  //         newMrDataMap[skuId] = [];
  //       } finally {
  //         newLoadingMap[skuId] = false;
  //       }
  //     }

  //     setMrDataMap(newMrDataMap);
  //     setLoadingMrMap(newLoadingMap);
  //   }

  //   if (updateSkuBifurcation.length > 0) {
  //     fetchAllMR();
  //   }
  // }, [updateSkuBifurcation]);

  // ... inside your EditPRForm component, near your other state definitions ...

  const fetchMrDataForRow = async (skuId: number, index: number) => {
    // 1. If we already have the data, just open the panel
    if (mrDataMap[skuId]) {
      setOpenMRIndex(openMRIndex === index ? null : index);
      return;
    }

    // 2. Set loading state *for this row* and open the panel
    setLoadingMrMap((prev) => ({ ...prev, [skuId]: true }));
    setOpenMRIndex(index);

    try {
      // 3. Fetch the data
      const mrArray = await SkuPRBifurcationService.getMRBySKU(skuId);
      setMrDataMap((prev) => ({ ...prev, [skuId]: mrArray || [] }));
    } catch (error) {
      console.error(`Error fetching MR for SKU ${skuId}: `, error);
      setMrDataMap((prev) => ({ ...prev, [skuId]: [] })); // Set empty on error
    } finally {
      // 4. Turn off loading for this row
      setLoadingMrMap((prev) => ({ ...prev, [skuId]: false }));
    }
  };

  const [isCarouselOpen, setIsCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<string[]>([]);

  const handleOpenCarousel = (imageUrlsString: string) => {
    const urls = imageUrlsString.split(",").map((url) => url.trim());
    setCarouselImages(urls);
    setIsCarouselOpen(true);
  };

  const [bomDataMap, setBomDataMap] = useState<Record<number, any[]>>({});
  const [showBomDialogIndex, setShowBomDialogIndex] = useState<number | null>(null);

  const fetchBomData = useCallback(
    async (skuId: number, rowIndex: number) => {
      try {
        const res = await ProductBomingService.getNewBomingByProductId(skuId);
        if (res && res.length > 0) {
          const mapped = res.map((b: any) => ({
            id: b.id || b.component_id,
            component_id: b.component_id || b.id,
            sku:
              b.sku ||
              (Array.isArray(b.SelectedSkus)
                ? b.SelectedSkus[0]
                : b.SelectedSkus) ||
              b.component_sku ||
              "",
            name: b.name || b.component_name || "",
            quantity: Number(b.quantity ?? b.qty ?? 1),
            unit_of_measure: b.unit_of_measure || b.uom || "Nos",
            image_url: b.image_url || "",
            level: b.level ?? 1,
            is_selected: b.is_selected !== false,
          }));
          setBomDataMap((prev) => ({ ...prev, [rowIndex]: mapped }));
          form.setValue(`other_job_work.${rowIndex}.bom_data`, mapped);
        } else {
          setBomDataMap((prev) => ({ ...prev, [rowIndex]: [] }));
        }
      } catch (error) {
        console.error("Failed to fetch BOM data:", error);
        setBomDataMap((prev) => ({ ...prev, [rowIndex]: [] }));
      }
    },
    [form]
  );




  const serviceOptions = [
    { label: "Design & Develoment Charges", value: "Design & Develoment Charges" },
    {
      label: "Discount / Commission on Sales",
      value: "Discount / Commission on Sales",
    },
    { label: "Freight Charges-Inward", value: "Freight Charges-Inward" },
    {
      label: "Raw Material Processing Charges",
      value: "Raw Material Processing Charges",
    },
    {
      label: "Sample/ Raw Material Consumable",
      value: "Sample/ Raw Material Consumable",
    },
    { label: "Advertising Expenses", value: "Advertising Expenses" },
    { label: "Commision Expenss", value: "Commision Expeeness" },
    { label: "Courier Charges", value: "Courier Charges" },
    { label: "Data Entry Charges", value: "Data Entry Charges" },
    { label: "Freight Charges-Outward", value: "Freight Charges-Outward" },
    {
      label: "HR Recruitment and Training Expenses",
      value: "HR Recruitment and Training Expenses",
    },
    { label: "INTERNET EXPENSE", value: "INTERNET EXPENSE" },
    { label: "it maintenance", value: "it maintenance" },
    { label: "Marketing Expenses", value: "Marketing Expenses" },
    { label: "Office Expenses", value: "Office Expenses" },
    {
      label: "Packing & Forwarding Expenses",
      value: "Packing & Forwarding Expenses",
    },
    { label: "Printing & Stationary", value: "Printing & Stationary" },
    { label: "Professional Fee", value: "Professional Fee" },
    { label: "Rent", value: "Rent" },
    { label: "Rent for exhibition", value: "Rent for exhibition" },
    { label: "Repair & Maintenance", value: "Repair & Maintenance" },
    { label: "Retainership Charger", value: "Retainership Charger" },
    { label: "Staff Welfare", value: "Staff Welfare" },
    { label: "Traveling Expenses", value: "Traveling Expenses" },
    { label: "Web Maintenance", value: "Web Maintenance" },
    { label: "Scrap Material", value: "Scrap Material" },
    { label: "Asset / Machinery", value: "Asset / Machinery" },
    { label: "Assets / Machinery", value: "Asset / Machinery" },
  ];

  // Example: Filter the options before rendering the JSX
  const filteredServiceOptions = serviceOptions.filter((option) => {
    // Check if hasHdcSku is true. If not, filter out the "Raw Material Processing Charges" option.
    if (option.value === "Raw Material Processing Charges" && !hasHdcSku) {
      return false;
    }
    return true;
  });

  return (
    <TooltipProvider>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit, onError)}
          className="space-y-8 m-4"
        >
          {/* Basic Action Buttons */}
          {isEditable ? (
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

          {/* PR Level Settings - Optimized Header */}
          <div className="flex flex-col p-5 mb-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm gap-4">
            {/* TOP ROW: Metadata & Priority */}
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-1 bg-blue-600 rounded-full hidden md:block" />
                  <h2 className="text-sm font-bold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                    Edit Purchase Requisition
                  </h2>
                </div>
                <div className="text-[11px] text-slate-500 font-medium ml-4">
                  ID: {updatePrData?.id} | Owner: {updatePrData?.owner} | Created:{" "}
                  {updatePrData?.date}
                </div>
              </div>

              {/* Priority Field (Restored) */}
              <FormField
                control={form.control}
                name="is_priority"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center space-x-3 space-y-0 bg-slate-50 dark:bg-slate-800 p-2 px-4 rounded-lg border border-slate-100">
                    <FormLabel className="text-xs font-semibold text-slate-500 cursor-pointer uppercase tracking-tight">
                      High Priority?
                    </FormLabel>
                    <FormControl>
                      <input
                        type="checkbox"
                        className="w-5 h-5 rounded border-gray-300 text-red-600 focus:ring-red-500 accent-red-600 cursor-pointer transition-transform active:scale-90"
                        checked={field.value || false}
                        onChange={field.onChange}
                        disabled={!isEditable || !!prData.pr_approved_date}
                      />
                    </FormControl>
                    {field.value && (
                      <span className="bg-red-600 text-white text-[9px] px-2 py-0.5 rounded-md animate-pulse font-black uppercase">
                        Urgent
                      </span>
                    )}
                  </FormItem>
                )}
              />
            </div>

            {/* BOTTOM ROW: Location, Type, Dept, Reason */}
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
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                      disabled={!isEditable || !!prData.pr_approved_date}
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
                      options={allTypes.map((t) => ({
                        label: t.name,
                        value: t.name,
                      }))}
                      value={String(field.value)}
                      onChange={field.onChange}
                      disabled={!isEditable || !!prData.pr_approved_date}
                      placeholder="Select Type"
                    />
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
                      value={String(field.value)}
                      onChange={field.onChange}
                      disabled={!isEditable || !!prData.pr_approved_date}
                      placeholder="Select Dept"
                    />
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
                      value={String(field.value)}
                      onChange={field.onChange}
                      disabled={!isEditable || !!prData.pr_approved_date}
                      placeholder="Select Reason"
                    />
                  </FormItem>
                )}
              />
            </div>
          </div>

          {/* SKU Bifurcation Section */}

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="text-lg font-medium">SKU Bifurcation</h3>
              {prData.pr_approved_date && (
                <div className="flex flex-wrap items-center gap-3">
                  <Select
                    value={skuFilter}
                    onValueChange={(val: any) => {
                      setSkuFilter(val);
                      setSelectedSkuIndices(new Set());
                    }}
                  >
                    <SelectTrigger className="w-[180px] h-9">
                      <SelectValue placeholder="Filter SKUs" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All SKUs</SelectItem>
                      <SelectItem value="pending_rfq">Pending RFQ</SelectItem>
                      <SelectItem value="pending_mr">Pending MR</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>

                  {skuFilter === "pending_rfq" && selectedSkuIndices.size > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const items = Array.from(selectedSkuIndices).map(
                          (index) => {
                            const item = form.getValues(`sku_bifurcation.${index}`);
                            return {
                              pr_line_item_id: item.id,
                            };
                          },
                        );
                        copyToClipboard("rfq", prData.id, items);
                        uiToast({
                          title: "Copied for RFQ",
                          description: `${items.length} items copied. Open Add RFQ page to paste.`,
                        });
                        setSelectedSkuIndices(new Set());
                      }}
                      className="bg-blue-600 hover:bg-blue-700 h-9"
                    >
                      Copy for RFQ ({selectedSkuIndices.size})
                    </Button>
                  )}

                  {skuFilter === "pending_mr" && selectedSkuIndices.size > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const items = Array.from(selectedSkuIndices).map(
                          (index) => {
                            const item = form.getValues(`sku_bifurcation.${index}`);
                            return {
                              pr_line_item_id: item.id,
                            };
                          },
                        );
                        copyToClipboard("mr", prData.id, items);
                        uiToast({
                          title: "Copied for MR",
                          description: `${items.length} items copied. Open Add MR page to paste.`,
                        });
                        setSelectedSkuIndices(new Set());
                      }}
                      className="bg-emerald-600 hover:bg-emerald-700 h-9"
                    >
                      Copy for MR ({selectedSkuIndices.size})
                    </Button>
                  )}
                </div>
              )}
            </div>

            {fieldsSku.map((field, index) => {
              const currentItem = form.getValues(`sku_bifurcation.${index}`);
              const isPendingRfq =
                currentItem.rfqid == null || currentItem.rfqid === 0;
              const isPendingMr =
                !isPendingRfq &&
                (currentItem.mrid == null || currentItem.mrid === 0);
              const isCompleted =
                currentItem.mrid != null && currentItem.mrid !== 0;

              if (skuFilter === "pending_rfq" && !isPendingRfq) return null;
              if (skuFilter === "pending_mr" && !isPendingMr) return null;
              if (skuFilter === "completed" && !isCompleted) return null;

              const isSelectable =
                (skuFilter === "pending_rfq" && isPendingRfq) ||
                (skuFilter === "pending_mr" && isPendingMr);

              return (
                <div
                  key={field.id}
                  className={cn(
                    "border rounded-lg p-4 space-y-4 relative",
                    selectedSkuIndices.has(index)
                      ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/10"
                      : "border-gray-400",
                  )}
                >
                  {isSelectable && (
                    <div className="absolute -left-3 top-4">
                      <Checkbox
                        checked={selectedSkuIndices.has(index)}
                        onCheckedChange={(checked) => {
                          const newSet = new Set(selectedSkuIndices);
                          if (checked) newSet.add(index);
                          else newSet.delete(index);
                          setSelectedSkuIndices(newSet);
                        }}
                        className="w-6 h-6 rounded shadow-sm border-gray-300"
                      />
                    </div>
                  )}

                  <div className="flex gap-2 mb-2 absolute right-2 top-2">
                    {isPendingRfq ? (
                      prData.pr_approved_date && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700 rounded shadow-sm border">
                          Pending RFQ
                        </span>
                      )
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-slate-200 text-slate-700 rounded shadow-sm border">
                        RFQ Raised: {currentItem.rfqid}
                      </span>
                    )}
                    {!isPendingRfq && isPendingMr && (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700 rounded shadow-sm border">
                        Pending MR
                      </span>
                    )}
                    {isCompleted && (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-700 rounded shadow-sm border">
                        MR Raised: {currentItem.mrid}
                      </span>
                    )}
                  </div>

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
                              options={skuOption}
                              value={field.value}
                              placeholder="Type at least 3 characters to search SKU"
                              disabled={true} // ALWAYS disabled in edit mode
                              minSearchChars={3}
                              onChange={(val) => {
                                field.onChange(val);

                                const skuData = skuLookup[val];
                                if (skuData) {
                                  form.setValue(
                                    `sku_bifurcation.${index}.uom`,
                                    skuData.unit_of_measure,
                                  );
                                }

                                setHdcRows((prev) => ({
                                  ...prev,
                                  [index]: val.toLowerCase() === "hdc",
                                }));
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
                                value={field.value ?? ""}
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
                                  disabled={true}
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
                        const currentSku = form.watch(
                          `sku_bifurcation.${index}.sku`,
                        );
                        const currentSkuId = skuLookup[currentSku]?.id;
                        const inventoryData = inventoryLookup[currentSku];
                        const imageData = skuLookup[currentSku]?.image_url ?? "";
                        const imageUrls = imageData.split(",").filter(Boolean);

                        if (!imageUrls) return null;

                        return (
                          <div className="flex flex-row justify-start items-start gap-4">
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
                                        : `${daysAgo} day${
                                            daysAgo > 1 ? "s" : ""
                                          } ago`;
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
                                <div className="w-[90px] h-[100px] rounded-lg overflow-hidden border">
                                  <img
                                    src={imageUrls[0]} // Display the first image
                                    alt={`Product image 1`}
                                    className="w-full h-full object-cover" // This will now work as expected
                                    onClick={() => handleOpenCarousel(imageData)}
                                    onError={(e) => {
                                      e.currentTarget.src =
                                        "https://placehold.co/80x80/e2e8f0/7b7b7b?text=N/A";
                                    }}
                                  />
                                </div>
                              ) : (
                                <div className="flex items-center justify-center h-24 w-24 bg-muted rounded-lg">
                                  <p className="text-muted-foreground text-sm">
                                    No image
                                  </p>
                                </div>
                              )}
                            </div>

                            <ImageBombingCarouselDialog
                              open={isCarouselOpen}
                              onOpenChange={setIsCarouselOpen}
                              images={carouselImages}
                            />

                            <div className="w-auto">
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
                                    // Get the current SKU's ID right here
                                    const currentSku = form.watch(
                                      `sku_bifurcation.${index}.sku`,
                                    );
                                    const currentSkuId = skuLookup[currentSku]?.id;

                                    if (openMRIndex === index) {
                                      setOpenMRIndex(null); // Just close it if it's already open
                                    } else if (currentSkuId) {
                                      fetchMrDataForRow(currentSkuId, index); // Fetch data for this row
                                    } else {
                                      // No SKU ID, just open to show the "No SKU ID" message
                                      console.warn(
                                        "No SKU ID to fetch MR data for.",
                                      );
                                      setOpenMRIndex(index);
                                    }
                                  }}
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
                                        {lastUploadTime && (
                                          <div className="m-2 text-sm italic text-gray-500">
                                            Updated{" "}
                                            {formatDistanceToNow(
                                              new Date(lastUploadTime),
                                              { addSuffix: true },
                                            )}
                                          </div>
                                        )}
                                        {loadingMrMap[currentSkuId] ? (
                                          <p className="p-9 text-sm text-gray-400">
                                            Loading MR data...
                                          </p>
                                        ) : mrDataMap[currentSkuId]?.length > 0 ? (
                                          mrDataMap[currentSkuId]
                                            .sort(
                                              (a, b) => b.is_lowest - a.is_lowest,
                                            )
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
                        );
                      })()}
                  </div>

                  {form.watch(`sku_bifurcation.${index}.sku`)?.toLowerCase() ===
                    "hdc" && (
                    <div className="col-span-full mt-4">
                      <h3 className="text-lg font-medium">Service Details</h3>

                      {fieldsExtraCharges.map((field, extraIndex) => {
                        const selectedServiceCategory = form.watch(
                          `extra_charges_bifurcation.${extraIndex}.extra_charges_remarks`,
                        );

                        return (
                          <div
                            key={field.id}
                            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end"
                          >
                            {/* Service Category */}
                            <div className="w-full">
                              <FormField
                                control={form.control}
                                name={`extra_charges_bifurcation.${extraIndex}.extra_charges_remarks`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Service Category</FormLabel>
                                    <Combobox
                                      // Use the pre-filtered array here.
                                      // If you cannot pre-filter, you can define and filter the array inline:
                                      options={serviceOptions.filter((option) => {
                                        if (
                                          option.value ===
                                            "Raw Material Processing Charges" &&
                                          !hasHdcSku
                                        ) {
                                          return false;
                                        }
                                        return true;
                                      })}
                                      value={String(field.value)}
                                      disabled={!isEditable}
                                      onChange={(e) => field.onChange(e)}
                                      placeholder="Select Service Category"
                                    />
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </div>

                            {/* Charges */}
                            <div className="w-full">
                              <FormField
                                control={form.control}
                                name={`extra_charges_bifurcation.${extraIndex}.extra_charges`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Charges</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Enter Extra Charges"
                                        type="number"
                                        {...field}
                                        disabled={!isEditable}
                                        onChange={(e) => {
                                          field.onChange(e);
                                          calculateExtraChargesAmount(extraIndex);
                                        }}
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </div>

                            {/* Tax */}
                            <div className="w-full">
                              <FormField
                                control={form.control}
                                name={`extra_charges_bifurcation.${extraIndex}.tax`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Tax %</FormLabel>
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
                                        calculateExtraChargesAmount(extraIndex);
                                      }}
                                      placeholder="Select Tax"
                                    />
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </div>

                            {/* Amount */}
                            <div className="w-full">
                              <FormField
                                control={form.control}
                                name={`extra_charges_bifurcation.${extraIndex}.extra_charges_amount`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Amount</FormLabel>
                                    <FormControl>
                                      <Input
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

                            {/* ✅ SHOW JOB WORK ONLY IF CATEGORY IS RAW MATERIAL */}
                            {selectedServiceCategory ===
                              "Raw Material Processing Charges" && (
                              <div className="col-span-full mt-4"></div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {hasJobWork && (
                    <div className="col-span-full mt-4">
                      <h3 className="text-lg font-medium">Job Work Bifurcation</h3>
                      {fieldsOtherJobWork.map((field, index) => {
                        // FIX 1: Watch the BOM data specifically for THIS row index
                        const bomForRow =
                          form.watch(`other_job_work.${index}.bom_data`) || [];

                        return (
                          <div
                            key={field.id}
                            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 p-4 border border-gray-400 rounded-lg items-end mb-4"
                          >
                            <div className="w-full">
                              <FormField
                                control={form.control}
                                disabled={!isEditable}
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
                                        disabled={!isEditable}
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
                                disabled={!isEditable}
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
                                        value={skuLookup[field.value]?.sku || field.value}
                                        disabled={!isEditable}
                                        onChange={async (selectedValue: string) => {
                                          field.onChange(selectedValue);

                                          const selectedSku =
                                            skuLookup[selectedValue];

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
                                      // In EditPRForm, 'sku' state might be SKU Code string or ID depending on how it's handled.
                                      // Looking at onChange, it sets selectedValue which is field.value.
                                      const currentSkuValue = form.watch(
                                        `other_job_work.${index}.skuid`,
                                      );
                                      const selectedSku =
                                        skuLookup[currentSkuValue];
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
                                        disabled={!isEditable}
                                        {...field}
                                        // Calculate Amount Before Tax
                                        value={field.value ?? ""} // Ensures value is NEVER undefined
                                        onChange={(e) => {
                                          const val =
                                            e.target.value === ""
                                              ? ""
                                              : Number(e.target.value);
                                          field.onChange(val);
                                          setTimeout(recalculateJobWorkCharges, 0);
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
                                disabled={!isEditable}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Cop In House</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Enter Cost of Production In House"
                                        type="number"
                                        {...field}
                                        // Calculate Amount Before Tax
                                        value={field.value ?? ""}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          // Set to null or "" if empty to keep it controlled
                                          field.onChange(
                                            val === "" ? "" : Number(val),
                                          );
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
                                disabled={!isEditable}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Cop In Job</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Enter Cost of Production In Job"
                                        type="number"
                                        {...field}
                                        value={field.value ?? ""}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          // Set to null or "" if empty to keep it controlled
                                          field.onChange(
                                            val === "" ? "" : Number(val),
                                          );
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
                                disabled={!isEditable}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Vendor rate</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="Enter Cost of Vendor Rate"
                                        type="number"
                                        {...field}
                                        // Calculate Amount Before Tax
                                        onChange={(e) => {
                                          field.onChange(Number(e.target.value));
                                          setTimeout(recalculateJobWorkCharges, 0);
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
                                name={`other_job_work.${index}.process_type`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="font-semibold">
                                      Process Type
                                    </FormLabel>
                                    <Select
                                      onValueChange={field.onChange}
                                      value={field.value || ""} // Fix: Fallback to "" to keep it controlled
                                      disabled={!isEditable}
                                    >
                                      <FormControl>
                                        <SelectTrigger className="w-full border-slate-400 bg-white dark:bg-slate-950">
                                          <SelectValue placeholder="Select a process..." />
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent className="max-h-[250px] overflow-y-auto bg-white dark:bg-slate-900 border shadow-lg">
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
                                disabled={!isEditable}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel>Remarks</FormLabel>
                                    <FormControl>
                                      <Textarea
                                        placeholder="Enter Remarks"
                                        className="resize-y min-h-[80px] max-h-[200px] overflow-y-auto
                                  overflow-x-auto"
                                        {...field}
                                        value={field.value ?? ""}
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </div>

                            {/* FIX 2: Move the BOM display logic here, referring ONLY to bomForRow */}
                            <div className="col-span-full">
                              {bomForRow.length > 0 && bomForRow[0].sku !== "" ? (
                                <div className="mt-4">
                                  <div className="flex items-center justify-between mb-2">
                                    <h4 className="font-semibold">
                                      Selected BOM SKUs
                                    </h4>
                                    {isEditable && (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setShowBomDialogIndex(index)}
                                      >
                                        Edit BOM Data
                                      </Button>
                                    )}
                                  </div>
                                  <table className="w-full table-auto border">
                                    <thead>
                                      <tr>
                                        <th className="border px-2 py-1">SKU</th>
                                        <th className="border px-2 py-1">
                                          Unit of Measure
                                        </th>
                                        <th className="border px-2 py-1">
                                          Quantity per Unit
                                        </th>
                                        <th className="border px-2 py-1">Image</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {bomForRow.map((bomItem, i) => (
                                        <tr key={i}>
                                          <td className="border text-center px-2 py-1">
                                            {bomItem.sku}
                                          </td>
                                          <td className="border text-center px-2 py-1">
                                            {bomItem.unit_of_measure}
                                          </td>
                                          <td className="border text-center px-2 py-1">
                                            {bomItem.quantity}
                                          </td>
                                          <td className="border text-center px-2 py-1">
                                            {bomItem.image_url ? (
                                              <img
                                                src={bomItem.image_url}
                                                alt={bomItem.sku}
                                                className="w-12 h-12 object-cover mx-auto"
                                              />
                                            ) : (
                                              <span className="text-gray-500 text-xs">
                                                No Image
                                              </span>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="mt-2 flex items-center justify-between">
                                  <p className="text-red-600 font-bold">
                                    ⚠️ BOM Selection Required for this item
                                  </p>
                                  {isEditable && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setShowBomDialogIndex(index)}
                                    >
                                      Add BOM Data
                                    </Button>
                                  )}
                                </div>
                              )}

                              {/* BOM DIALOG */}
                              {showBomDialogIndex === index && (
                                <Dialog
                                  open={true}
                                  onOpenChange={(open) =>
                                    !open && setShowBomDialogIndex(null)
                                  }
                                >
                                  <DialogContent className="max-w-2xl bg-white dark:bg-slate-900 border p-6 rounded-2xl">
                                    <DialogHeader>
                                      <DialogTitle>
                                        BOM Data for Row {index + 1}
                                      </DialogTitle>
                                    </DialogHeader>

                                    <JobBomSelectionDialog
                                      bomingSkus={allSkus}
                                      bombingFormState={
                                        bomDataMap[index] || bomForRow || []
                                      }
                                      handleBombingFormChange={(updatedData) => {
                                        setBomDataMap((prev) => ({
                                          ...prev,
                                          [index]: updatedData,
                                        }));
                                      }}
                                      isLoadingSkus={false}
                                      bombingMessage=""
                                      onClose={() => setShowBomDialogIndex(null)}
                                    />

                                    <div className="flex justify-end mt-4 space-x-4">
                                      <Button
                                        variant="outline"
                                        onClick={() => setShowBomDialogIndex(null)}
                                      >
                                        Cancel
                                      </Button>

                                      <Button
                                        onClick={() => {
                                          const updated =
                                            bomDataMap[index] || bomForRow || [];
                                          form.setValue(
                                            `other_job_work.${index}.bom_data`,
                                            updated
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
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* MR Actions Input */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 w-full mt-6">
            {/* PO is Approved */}
            {/* PR Review Date */}
            {prData?.pr_reviewed_date && (
              <div className="w-full">PR Reviewed: {prData.pr_reviewed_date}</div>
            )}
            {/* Remarks */}
            {!prData?.pr_approved_date && (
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
            {prData?.pr_approved_date && (
              <div className="w-full">
                PR Approved Date: {prData.pr_approved_date}
              </div>
            )}

            {/* Remarks */}
            {prData?.pr_approved_date && (
              <div className="w-full">Remarks: {prData.remarks}</div>
            )}
          </div>

          {/* MR Workflow Action Buttons */}
          <div className="flex flex-col items-center gap-y-4 pb-10">
            <div className="flex justify-center gap-x-4">
              {/* Review & Approve Button */}
              {!prData?.pr_approved_date &&
                typeof userRole === "number" &&
                (userRole <= 2 || userRole === 7) && (
                  <Button
                    type="button"
                    className="w-60 h-12 text-lg"
                    onClick={() => onPRReviewAndApprove()}
                    // DISABLE if submitting OR if BOM is missing
                    disabled={isSubmitting || isJobWorkMissingBom}
                  >
                    {isSubmitting ? (
                      <FaSpinner className="animate-spin mr-2" />
                    ) : (
                      "Review & Approve PR"
                    )}
                  </Button>
                )}
            </div>

            {/* NEW: Warning message shown only when buttons are disabled due to missing BOM */}
            {isJobWorkMissingBom && (
              <div className="bg-red-50 border border-red-200 rounded-md p-3 animate-pulse">
                <p className="text-red-600 font-bold text-sm">
                  BOM Selection Required: Please add BOM details to all Job Work
                  items to proceed with Review/Approval.
                </p>
              </div>
            )}
          </div>
        </form>
      </Form>
    </TooltipProvider>
  );
}
