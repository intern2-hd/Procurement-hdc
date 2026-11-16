"use client";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Product } from "@/middleware";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import {
  Lock,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Unlock,
  Info,
  Tag,
  History,
  FileText,
} from "lucide-react"; // Optional: to show a lock icon
import { is } from "date-fns/locale";
import { toast } from "sonner";
import { formatDateGlobal } from "../ui/GlobalDateFormat";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import { TicketServices } from "@/middleware/services/project-house/ticketServices";
import { ProductCategoriesService } from "@/middleware";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import useStore from "@/stores/authStore";

import { get } from "http";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@radix-ui/react-hover-card";

interface CompletionHistoryEntry {
  qty: number;
  delta?: number;
  updated_at?: string;
  updated_by_email?: string;
  tally_voucher_no?: string;
}

interface SkuCompletionQty {
  assigned_qty?: number;
  sku_id: number;
  qty: number;
  bin?: string;
  sent_qty?: number;
  received_qty?: number;
  product_tally_voucher_no?: string | null;
  completion_history?: CompletionHistoryEntry[];
  // is_final?: boolean;
}

interface SkuCompletionQtyEditorProps {
  open: boolean;
  onClose: () => void;
  allSkus: Product[];
  initialValues?: SkuCompletionQty[];
  initialIsFinal: boolean | null;
  onSave: (payload: {
    is_final: boolean | null;
    tally_voucher_no?: string;
    completion_skus: SkuCompletionQty[];
  }) => Promise<boolean> | void;
  onUnlock: (payload?: {
    sku_vouchers?: Array<{ sku_id: number; tally_voucher_no: string }>;
    tally_voucher_no?: string;
  }) => Promise<void>;
  onSaveSent: (payload: {
    is_final: boolean | null;
    sent_skus: { sku_id: number; sent_qty: number }[];
  }) => Promise<void>;
  isUnlocking: boolean;
  dialogTitle?: string;
  isCompletionTicket?: boolean;
  department?: string;
  ticketStatus?: string;
  ticketType?: string;
  isLocked: boolean;
  isComponentSheetDownloaded?: boolean;
  isProductionIssueConfirmed?: boolean;
  tallyVoucherNo?: string | null;
}

export default function SKUCompletionQtyEditor({
  open,
  onClose,
  allSkus,
  initialValues = [],
  initialIsFinal,
  onSave,
  onUnlock,
  onSaveSent,
  isUnlocking,
  dialogTitle = "Edit Completion Quantities",
  isCompletionTicket = false,
  department = "",
  ticketStatus = "",
  ticketType = "",
  isLocked,
  isComponentSheetDownloaded = false,
  isProductionIssueConfirmed = false,
  tallyVoucherNo = null,
}: SkuCompletionQtyEditorProps) {
  const [skuList, setSkuList] = useState<SkuCompletionQty[]>([]);
  const [allCategories, setAllCategories] = useState<ProductCategory[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [receivedQtyMap, setReceivedQtyMap] = useState<Record<number, number>>({});
  const [isFinalQty, setIsFinalQty] = useState<boolean | null>(null);
  const [reprintDialogOpen, setReprintDialogOpen] = useState(false);
  const [reprintQtys, setReprintQtys] = useState<Record<number, number>>({});

  const showBinField = isCompletionTicket && department === "Production";
  const showBulkBin = ticketType === "Bulk" && department === "Production";
  const isAssemblingFlow =
    ticketType === "Assembling" && department === "WH-Packaging";
  const canAddReceivedQty =
    !isAssemblingFlow ||
    (isComponentSheetDownloaded &&
      isProductionIssueConfirmed &&
      Boolean(tallyVoucherNo));
  const { user } = useStore();
  const currentUserId = user?.id;
  const currentUserRole = user?.role;
  const [sentQtyMap, setSentQtyMap] = useState<Record<number, number>>({});
  const [voucherMap, setVoucherMap] = useState<Record<number, string>>({});
  const [commonVoucher, setCommonVoucher] = useState("");

  const isEligibleForSentStage = showBinField || showBulkBin;
  const [isSavingSent, setIsSavingSent] = useState(false);

  const isSentStage = useMemo(() => {
    if (!isEligibleForSentStage) return false;
    return skuList.every((s) => (s.sent_qty || 0) === 0);
  }, [skuList, isEligibleForSentStage]);

  const isReceivedStage = useMemo(() => {
    if (!isEligibleForSentStage) return true;
    return skuList.some((s) => (s.sent_qty || 0) > 0);
  }, [skuList, isEligibleForSentStage]);
  const skuColSpan = isSentStage ? "col-span-3" : "col-span-2";

  // ⭐ LIVE CHECK LOGIC:
  // If this is a production ticket, check if any SKU already has a completion quantity > 0
  // Since initialValues comes from the DB, this will be true for ALL users if ONE person saves.
  // const isLocked = useMemo(() => {
  //   const isClosed = ["Completed", "Cancelled"].includes(ticketStatus);
  //   const hasData = initialValues.some((item) => (item.qty || 0) > 0);

  //   // Lock if:
  //   // 1. Ticket is closed
  //   // 2. Inventory + Production with saved data
  //   // 3. Bulk + Production with saved data
  //   return isClosed || ((showBinField || showBulkBin) && hasData);
  // }, [initialValues, showBinField, showBulkBin, ticketStatus]);

  // ⭐ NEW: Identify potentially missed items

  useEffect(() => {
    if (!open) return;
    async function fetchCategories() {
      try {
        const categoryData = await ProductCategoriesService.getProductCategories();
        setAllCategories(categoryData || []);
      } catch (error) {
        console.error("Error fetching categories:", error);
      }
    }
    fetchCategories();

    setSkuList(initialValues.map((item) => ({ ...item })));

    // reset received qty for this session — except Assembling, where the
    // field starts pre-filled with last round's sent_qty (0 once unlocked)
    // so it doubles as the "what did I send last time" indicator.
    const initialMap: Record<number, number> = {};
    const initialReprint: Record<number, number> = {};
    initialValues.forEach((i) => {
      initialMap[i.sku_id] = isAssemblingFlow ? i.sent_qty || 0 : 0;
      initialReprint[i.sku_id] = i.sent_qty || 0;
    });
    setReceivedQtyMap(initialMap);
    setReprintQtys(initialReprint);

    // Populate voucher map for assembling
    const initialVouchers: Record<number, string> = {};
    initialValues.forEach((i) => {
      if (i.product_tally_voucher_no) {
        initialVouchers[i.sku_id] = i.product_tally_voucher_no;
      }
    });
    setVoucherMap(initialVouchers);
    setCommonVoucher("");

    setError(
      isLocked
        ? isAssemblingFlow
          ? "This ticket is locked pending finished product Tally entry. Enter the voucher number(s) below to unlock."
          : "This ticket is locked and cannot be modified."
        : null,
    );
    setShowConfirm(false);
  }, [initialValues, open, isLocked, isAssemblingFlow]);

  useEffect(() => {
    if (!open) return;

    const sentInit: Record<number, number> = {};
    initialValues.forEach((i) => {
      sentInit[i.sku_id] = i.sent_qty || 0;
    });
    setSentQtyMap(sentInit);
  }, [initialValues, open]);
  useEffect(() => {
    if (!open) return;

    // SENT STAGE → force reset (ignore backend)
    if (isSentStage) {
      setIsFinalQty(null);
      return;
    }

    // Assembling mirrors the same pattern via is_locked instead of a
    // separate sent/received stage: ready for a new round (unlocked) →
    // force an explicit choice each time; waiting on Tally (locked) →
    // show what was actually submitted for that round.
    if (isAssemblingFlow) {
      setIsFinalQty(isLocked ? initialIsFinal ?? null : null);
      return;
    }

    // RECEIVED STAGE → hydrate from backend
    setIsFinalQty(initialIsFinal ?? null);
  }, [open, isSentStage, initialIsFinal, isAssemblingFlow, isLocked]);
  const hasSentReceivedMismatch = useMemo(() => {
    if (isSentStage) return false; // not applicable

    return skuList.some((item) => {
      const sent = item.sent_qty || 0;
      const received = receivedQtyMap[item.sku_id] || 0;

      // Only validate SKUs that were actually sent
      if (sent > 0) {
        return received !== sent;
      }
      return false;
    });
  }, [skuList, receivedQtyMap, isSentStage]);

  const formatBinSimple = (value: string) => {
    const cleaned = value.toUpperCase().replace(/[^0-9A-Z]/g, "");

    const numberPart = cleaned.match(/\d+/)?.[0] || "";
    const letterPart = cleaned.match(/[A-Z]/)?.[0] || "";

    if (!numberPart && !letterPart) return "";

    let num = numberPart.replace(/^0+/, ""); // remove leading zeros

    if (num === "") num = "0"; // handle "0", "00", etc.

    if (Number(num) < 10 && num.length === 1) {
      num = "0" + num; // pad if < 10
    }

    return `${num}${letterPart}`;
  };

  const getDisplayQty = (item: SkuCompletionQty) => {
    const received = receivedQtyMap[item.sku_id] || 0;
    // Assembling pre-fills the Received field with last round's sent_qty,
    // which is already baked into item.qty (completion_qty) while locked —
    // adding it again here would double-count. Once unlocked, sent_qty (and
    // this pre-fill) is 0, so this only matters while still locked.
    if (isAssemblingFlow && isLocked) return item.qty;
    return item.qty + received;
  };

  const getSkuLabel = (id: number) => {
    const s = allSkus.find((p) => p.id === id);
    return s ? `${s.sku} (${s.unit_of_measure})` : `Unknown SKU #${id}`;
  };

  const getSkuImage = (id: number) => {
    const s = allSkus.find((p) => p.id === id);
    return s?.image_url || null;
  };

  const underProducedItems = useMemo(() => {
    return skuList.filter((item) => getDisplayQty(item) < (item.assigned_qty || 0));
  }, [skuList, receivedQtyMap]);

  const handleChange = useCallback(
    (skuId: number, field: keyof SkuCompletionQty, value: number | string) => {
      if (isLocked) return;

      setSkuList((prev) =>
        prev.map((item) =>
          item.sku_id === skuId
            ? {
                ...item,
                [field]:
                  field === "qty" ? (value === "" ? 0 : Number(value)) : value,
              }
            : item,
        ),
      );
    },
    [isLocked],
  );

  const sortedSkuList = useMemo(() => {
    return [...skuList].sort((a, b) => {
      const sentA = sentQtyMap[a.sku_id] ?? a.sent_qty ?? 0;
      const sentB = sentQtyMap[b.sku_id] ?? b.sent_qty ?? 0;

      return sentB - sentA; // DESCENDING
    });
  }, [skuList, sentQtyMap]);

  const buildFinalSkuPayload = () => {
    return skuList.map((item) => {
      const received = receivedQtyMap[item.sku_id] || 0;
      const vno =
        (voucherMap[item.sku_id] || commonVoucher).trim() ||
        item.product_tally_voucher_no ||
        null;

      return {
        ...item,
        received_qty: received,
        qty: item.qty + received, // 🔥 THIS is the actual update
        product_tally_voucher_no: vno,
        // is_final: isFinalQty,
      };
    });
  };

  const handleSaveAttempt = async () => {
    if (isLocked) return;
    if (isAssemblingFlow && !canAddReceivedQty) {
      setError(
        "Complete the component sheet download, production issue confirmation, and Tally voucher number before adding received qty.",
      );
      return;
    }
    if (!isSentStage && hasSentReceivedMismatch) {
      setError(
        "Received quantity must exactly match Sent quantity for all dispatched SKUs.",
      );
      return;
    }
    if (showBinField || showBulkBin || isAssemblingFlow) {
      if (isFinalQty === null) {
        setError("Please select whether this is a Final or Partial receipt.");
        return;
      }
    }

    // ✅ Assembling validations
    if (isAssemblingFlow) {
      const hasAnyReceived = skuList.some(
        (item) => (receivedQtyMap[item.sku_id] || 0) > 0,
      );
      if (!hasAnyReceived) {
        setError(
          "Enter a quantity greater than 0 for at least one SKU in 'This Round'.",
        );
        return;
      }

      const overRequested = skuList.filter(
        (item) => getDisplayQty(item) > (item.assigned_qty ?? 0),
      );
      if (overRequested.length > 0) {
        setError(
          `Completion qty cannot exceed the requested qty for: ${overRequested
            .map((item) => getSkuLabel(item.sku_id))
            .join(", ")}.`,
        );
        return;
      }

      // Check voucher entered for items being assembled this round
      const missingVoucherSkus: string[] = [];
      skuList.forEach((item) => {
        const rec = receivedQtyMap[item.sku_id] || 0;
        const vno = (voucherMap[item.sku_id] || commonVoucher).trim();
        if (rec > 0 && !vno) {
          missingVoucherSkus.push(getSkuLabelOnly(item.sku_id));
        }
      });
      if (missingVoucherSkus.length > 0) {
        setError(
          `Product Tally Voucher is required for: ${missingVoucherSkus.join(", ")}`,
        );
        return;
      }
    }

    // ✅ Bulk-Ond validations: completion qty cannot exceed assigned qty
    if (ticketType?.toLowerCase() === "bulk-ond") {
      const overAssigned = skuList.filter(
        (item) => getDisplayQty(item) > (item.assigned_qty ?? 0),
      );
      if (overAssigned.length > 0) {
        const errorMsg = `Completion quantity cannot exceed assigned quantity for: ${overAssigned
          .map(
            (item) =>
              `${getSkuLabel(item.sku_id)} (Total: ${getDisplayQty(
                item,
              )}, Max: ${item.assigned_qty ?? 0})`,
          )
          .join(", ")}.`;
        setError(errorMsg);
        toast.error(errorMsg);
        return;
      }
    }

    // ✅ BIN validation ONLY for Inventory + Production
    if (showBinField) {
      const hasInvalidBin = skuList.some((item) => {
        const qty = Number(getDisplayQty(item)) || 0;
        return qty > 0 && (!item.bin || item.bin.trim() === "");
      });

      if (hasInvalidBin) {
        setError(
          "A BIN is required for all items where the Completed Quantity is greater than 0.",
        );
        return;
      }

      // Inventory → review first
      setShowConfirm(true);
      return;
    }

    // ✅ Bulk + Production → NO BIN validation, but still review
    if (showBulkBin) {
      setShowConfirm(true);
      return;
    }

    const finalPayload = {
      is_final: isFinalQty!,
      tally_voucher_no: commonVoucher.trim() || undefined,
      completion_skus: buildFinalSkuPayload(),
    };

    // ✅ Assembling → await the save (mails + auto-unlock), stays open on failure
    // (e.g. missing bins), matching the review-step flow's success handling.
    if (isAssemblingFlow) {
      setIsSubmitting(true);
      try {
        const success = await onSave(finalPayload);
        if (success) onClose();
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // ✅ All other cases → direct save
    onSave(finalPayload);
    onClose();
  };

  const handleFinalConfirm = async () => {
    if (ticketType?.toLowerCase() === "bulk-ond") {
      const overAssigned = skuList.filter(
        (item) => getDisplayQty(item) > (item.assigned_qty ?? 0),
      );
      if (overAssigned.length > 0) {
        const errorMsg = `Completion quantity cannot exceed assigned quantity for: ${overAssigned
          .map(
            (item) =>
              `${getSkuLabel(item.sku_id)} (Total: ${getDisplayQty(
                item,
              )}, Max: ${item.assigned_qty ?? 0})`,
          )
          .join(", ")}.`;
        setError(errorMsg);
        toast.error(errorMsg);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const finalPayload = {
        is_final: isFinalQty,
        completion_skus: buildFinalSkuPayload(),
      };
      // We await the parent's save function
      const success = await onSave(finalPayload);

      // ONLY close if the parent returned true
      if (success) {
        onClose();
      }
    } catch (e) {
      setError("An unexpected error occurred during save.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getSkuLabelOnly = (id: number) => {
    const s = allSkus.find((p) => p.id === id);
    return s ? s.sku : `SKU-${id}`;
  };

  const getVoucherHistory = (item: SkuCompletionQty) => {
    const history = item.completion_history || [];
    const entriesWithVoucher = history.filter(
      (h) => h.tally_voucher_no && h.tally_voucher_no.trim() !== "",
    );

    const uniqueVouchers = Array.from(
      new Set(
        [
          ...entriesWithVoucher.map((h) => h.tally_voucher_no!.trim()),
          ...(item.product_tally_voucher_no ? [item.product_tally_voucher_no.trim()] : []),
        ].filter(Boolean),
      ),
    );

    return {
      historyEntries: entriesWithVoucher,
      uniqueVouchers,
      latestVoucher:
        uniqueVouchers[uniqueVouchers.length - 1] ||
        item.product_tally_voucher_no ||
        null,
    };
  };

  const isTerminalStatus = ["Completed", "Cancelled"].includes(ticketStatus || "");

  const canUnlock = useMemo(() => {
    if (isTerminalStatus) return false;
    if (!isLocked) return false;

    const ADMIN_ROLE = 7;

    if (isAssemblingFlow) {
      const ASSEMBLING_UNLOCK_USER_IDS = [6, 12];
      return (
        currentUserRole === ADMIN_ROLE ||
        ASSEMBLING_UNLOCK_USER_IDS.includes(currentUserId)
      );
    }

    const SPECIAL_USER_ID = 225;
    const PRODUCTION_SPECIAL_USER_ID = 11;

    return currentUserRole === ADMIN_ROLE || currentUserId === SPECIAL_USER_ID || currentUserId === PRODUCTION_SPECIAL_USER_ID;
  }, [
    isTerminalStatus,
    isLocked,
    currentUserRole,
    currentUserId,
    isAssemblingFlow,
  ]);

  const handleApplyCommonVoucher = () => {
    const trimmed = commonVoucher.trim();
    if (!trimmed) {
      toast.error("Please enter a voucher number to apply to all SKUs");
      return;
    }
    const updated: Record<number, string> = {};
    skuList.forEach((s) => {
      updated[s.sku_id] = trimmed;
    });
    setVoucherMap(updated);
    setError(null);
    toast.success(`Applied "${trimmed}" to all SKUs`);
  };

  const handleUnlockWithVouchers = async () => {
    if (!canUnlock) return;

    if (isAssemblingFlow) {
      const missing: string[] = [];
      const vouchersPayload: Array<{ sku_id: number; tally_voucher_no: string }> = [];

      for (const item of skuList) {
        const sent = item.sent_qty || 0;
        const v = (voucherMap[item.sku_id] || commonVoucher).trim();
        if (sent > 0) {
          if (!v) {
            missing.push(getSkuLabelOnly(item.sku_id));
          } else {
            vouchersPayload.push({
              sku_id: item.sku_id,
              tally_voucher_no: v,
            });
          }
        } else if (v) {
          vouchersPayload.push({
            sku_id: item.sku_id,
            tally_voucher_no: v,
          });
        }
      }

      if (missing.length > 0) {
        const msg = `Product Tally Voucher is required for: ${missing.join(", ")}`;
        setError(msg);
        toast.error(msg);
        return;
      }

      setError(null);
      await onUnlock({
        sku_vouchers: vouchersPayload,
        tally_voucher_no: commonVoucher.trim() || undefined,
      });
      return;
    }

    await onUnlock();
  };

  const canPrint = useMemo(() => {
    const printableTypes = [
      "Inventory",
      "Pendency",
      "Bulk",
      "PMN",
      "Order",
      "NPD",
      "NPD-Customer-Query",
      "Gate-Pass(GP Returnable)",
      "PMN-Customer-Query",
      "Order-Customer-Query",
      "Customization-Customer-Query",
      "Gate-Pass-Customer-Query",
      "Customization",
    ];
    return printableTypes.includes(ticketType || "") || department === "Production";
  }, [ticketType, department]);

  const handleSaveSent = async () => {
    if (isLocked) return;
    if (isSavingSent) return;

    // ✅ Validate: at least one SKU must be sent
    const hasAnySent = skuList.some((s) => (sentQtyMap[s.sku_id] || 0) > 0);

    if (!hasAnySent) {
      setError("Enter sent quantity for at least one SKU.");
      return;
    }

    // ✅ is_final must be chosen (sent stage rule)
    if (isFinalQty === null) {
      setError("Please select Final / Not Final before saving sent quantities.");
      return;
    }

    setError(null);
    setIsSavingSent(true);

    const payload = {
      is_final: isFinalQty,
      sent_skus: skuList
        .map((s) => ({
          sku_id: s.sku_id,
          sent_qty: sentQtyMap[s.sku_id] || 0,
        }))
        .filter((s) => s.sent_qty > 0), // 🔥 send ONLY meaningful rows
    };

    try {
      await onSaveSent(payload);

      // ✅ Update local skuList so stage flips immediately
      setSkuList((prev) =>
        prev.map((s) => ({
          ...s,
          sent_qty: sentQtyMap[s.sku_id] || 0,
        })),
      );

      toast.success("Sent quantities saved successfully");

      // ✅ CLOSE dialog on success
      onClose();
    } catch (e: any) {
      const errorMsg =
        e?.body?.data?.message ||
        e?.body?.message ||
        e?.message ||
        "Failed to save sent quantities";
      setError(errorMsg);
      toast.error(errorMsg);
    } finally {
      setIsSavingSent(false);
    }
  };

  const handleReprintSubmit = async () => {
    const itemsToPrint = skuList.filter(
      (item) => (reprintQtys[item.sku_id] || 0) > 0,
    );

    if (itemsToPrint.length === 0) {
      toast.error("Please enter a quantity for at least one SKU.");
      return;
    }

    toast.info("Generating labels...");

    try {
      const payload = {
        sku: itemsToPrint.map((item) => getSkuLabelOnly(item.sku_id)),

        price: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);

          if (!product) {
            throw new Error(`Product not found for SKU ID ${item.sku_id}`);
          }

          if (product.mrp === undefined || product.mrp === null) {
            throw new Error(`MRP missing for SKU ${product.sku}`);
          }

          return Number(product.mrp);
        }),

        productName: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          let name = product?.name || product?.sku || "N/A";

          if (
            !name.toLowerCase().includes("hdc") &&
            !name.toLowerCase().includes("hair drama")
          ) {
            name = "Hair Drama Co. " + name;
          }

          return name;
        }),

        barcode: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          return product?.barcode || getSkuLabelOnly(item.sku_id);
        }),

        category: itemsToPrint.map((item) => {
          const product = allSkus.find((p) => p.id === item.sku_id);
          const cat = allCategories?.find((c) => c.id === product?.category);
          return cat?.code || ticketType || "General";
        }),

        barcodetype: itemsToPrint.map(() => "general"),
        quantity: itemsToPrint.map((item) => reprintQtys[item.sku_id] || 0),
      };

      const response = await PrintLabelService.generateLabel(payload);
      PrintLabelService.openPdf(response);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate labels.");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onClose}>
        <DialogContent className="sm:max-w-[850px] bg-white dark:bg-gray-900 border border-gray-700 shadow-2xl rounded-2xl p-6">
          {!showConfirm ? (
            /* --- REGULAR EDITING VIEW --- */
            <>
              <DialogTitle className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  {isAssemblingFlow && isLocked ? (
                    <>
                      <span className="p-1.5 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
                        <Unlock className="h-5 w-5" />
                      </span>
                      <span>Unlock Ticket & Record Product Voucher</span>
                    </>
                  ) : (
                    <>
                      {isLocked ? (
                        <Lock className="h-5 w-5 text-amber-500" />
                      ) : (
                        <span className="p-1.5 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                          <FileText className="h-5 w-5" />
                        </span>
                      )}
                      <span>{dialogTitle}</span>
                    </>
                  )}
                </span>
                {isLocked && (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-300 dark:border-amber-700 flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Locked Pending Tally Entry
                  </span>
                )}
              </DialogTitle>
              {isAssemblingFlow && isLocked && (
                <div className="mb-4 p-3 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 text-xs text-purple-950 dark:text-purple-200 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-purple-900 dark:text-purple-200">
                      Finished Goods Tally Entry Required
                    </p>
                    <p className="text-purple-700 dark:text-purple-300 mt-0.5 leading-relaxed">
                      Enter the Tally voucher number for this round's completed SKUs below and click <span className="font-bold underline">Unlock & Save Voucher</span> to open the ticket for the next assembling round.
                    </p>
                  </div>
                </div>
              )}
              {showBulkBin && (
                <div className="mb-5 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-900/10 flex items-center justify-between">
                  <div className="flex items-center gap-5">
                    <span className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                      Bulk Godown
                    </span>
                    <span className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      Gujarat-Bulk
                    </span>
                  </div>

                  <span className="text-xs px-2 py-1 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-800/40 dark:text-blue-300 font-semibold">
                    Auto Assigned
                  </span>
                </div>
              )}
              {isAssemblingFlow && !canAddReceivedQty && !isLocked && (
                <div className="mb-4 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-900/10 text-sm text-amber-800 dark:text-amber-300">
                  Complete these before adding received qty:
                  <ul className="list-disc list-inside mt-1">
                    {!isComponentSheetDownloaded && (
                      <li>Download the component deduction sheet</li>
                    )}
                    {!isProductionIssueConfirmed && (
                      <li>Confirm production issue (materials issued)</li>
                    )}
                    {!tallyVoucherNo && (
                      <li>Add the packaging Tally voucher number</li>
                    )}
                  </ul>
                </div>
              )}
              {(showBinField || showBulkBin || isAssemblingFlow) && (
                <div className="mb-4 flex items-center gap-3">
                  <label className="text-sm font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                    Is Final? <span className="text-red-500">*</span>
                  </label>

                  <div className="relative">
                    <select
                      disabled={
                        isLocked ||
                        (isReceivedStage && !isAssemblingFlow) ||
                        (isAssemblingFlow && !canAddReceivedQty)
                      }
                      value={isFinalQty === null ? "" : String(isFinalQty)}
                      onChange={(e) =>
                        setIsFinalQty(
                          e.target.value === "" ? null : e.target.value === "true",
                        )
                      }
                      className={cn(
                        "appearance-none w-55 h-9 pl-3 pr-9 text-sm rounded-md border",
                        "bg-white text-gray-900 border-gray-300",
                        "dark:bg-gray-800 dark:text-gray-100 dark:border-gray-600",
                        "hover:border-purple-400",
                        "focus:outline-none focus:ring-2 focus:ring-purple-500",
                        isFinalQty === null && !isLocked && "border-red-500",
                        isLocked && "opacity-70 cursor-not-allowed",
                      )}
                    >
                      <option value="" disabled>
                        -- Select --
                      </option>
                      <option value="false">Not Final, More to Receive </option>
                      <option value="true">Yes Final, Can Close ticket </option>
                    </select>

                    {/* Chevron */}
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400">
                      ▼
                    </span>
                  </div>
                </div>
              )}

              {/* Common Voucher Toolbar for Assembling */}
              {isAssemblingFlow && (
                <div className="mb-4 p-2.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="text-xs font-semibold text-purple-900 dark:text-purple-300 whitespace-nowrap flex items-center gap-1">
                      <Tag className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                      Product Tally Voucher:
                    </span>
                    <Input
                      type="text"
                      placeholder="e.g. STC-0076"
                      value={commonVoucher}
                      onChange={(e) => setCommonVoucher(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleApplyCommonVoucher();
                        }
                      }}
                      className="h-8 text-xs font-mono uppercase bg-white dark:bg-gray-900 border-purple-300 dark:border-purple-700"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleApplyCommonVoucher}
                    className="h-8 text-xs font-semibold text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-700 hover:bg-purple-100 dark:hover:bg-purple-900/40"
                  >
                    Apply to All ({skuList.length})
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-12 gap-4 text-sm font-semibold text-gray-500 dark:text-gray-400 border-b pb-3 mb-4 dark:border-gray-700">
                <div className={cn(isAssemblingFlow ? "col-span-3" : skuColSpan)}>SKU / UOM</div>
                <div className="col-span-2 text-center">Assigned</div>
                <div className="col-span-2 text-center">Qty Completed</div>
                {isEligibleForSentStage && (
                  <div className="col-span-2 text-center">Qty Sent</div>
                )}
                {!isSentStage && (
                  <div className="col-span-2 text-center">
                    {isAssemblingFlow ? "This Round" : "Qty Received"}
                  </div>
                )}
                {!isSentStage && (showBinField || showBulkBin) && (
                  <div className="col-span-2 text-center">BIN</div>
                )}
                {isAssemblingFlow && (
                  <div className="col-span-3 text-center">
                    Product Tally Voucher
                  </div>
                )}
              </div>

              <ScrollArea className="h-[400px] pr-2">
                {skuList.map((item, i) => {
                  // 1. Find the product to get the image_url
                  const product = allSkus.find((p) => p.id === item.sku_id);

                  return (
                    <div
                      key={item.sku_id}
                      className={cn(
                        "grid grid-cols-12 gap-4 items-center mb-3 p-3 rounded-xl border transition-all bg-gray-50/80 border-gray-200 dark:bg-gray-800/40 dark:border-gray-700",
                        isLocked && "opacity-95 bg-gray-100/90 dark:bg-gray-900",
                      )}
                    >
                      {/* --- 2. UPDATED FIRST COLUMN ONLY --- */}
                      {/* --- UPDATED IMAGE COLUMN WITH PORTALED PREVIEW --- */}
                      <div className={cn(isAssemblingFlow ? "col-span-3" : skuColSpan, "flex items-center gap-3")}>
                        {product?.image_url && (
                          <HoverCard openDelay={100} closeDelay={0}>
                            <HoverCardTrigger asChild>
                              <div className="shrink-0 cursor-zoom-in">
                                <img
                                  src={product.image_url}
                                  alt="sku"
                                  className="h-10 w-10 rounded-lg object-cover border border-gray-200 dark:border-gray-700 shadow-sm hover:ring-2 hover:ring-primary/50 transition-all"
                                />
                              </div>
                            </HoverCardTrigger>
                            {/* HoverCardContent automatically uses a Portal, so it won't be hidden by ScrollArea */}
                            <HoverCardContent
                              side="right"
                              align="start"
                              className="w-64 p-1 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 shadow-2xl z-[9999]"
                            >
                              <img
                                src={product.image_url}
                                alt="preview"
                                className="h-60 w-60 rounded-lg object-cover animate-in fade-in zoom-in-95 duration-150"
                              />
                              {/* Optional: Add SKU Name inside the preview for clarity */}
                              <div className="px-2 py-2">
                                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                                  SKU Preview
                                </p>
                                <p className="text-sm font-medium">{product.sku}</p>
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 ">
                            {getSkuLabel(item.sku_id)}
                          </p>
                        </div>
                      </div>

                      {/* --- 3. KEEP ALL YOUR ORIGINAL LOGIC BELOW AS IS --- */}
                      <div className="col-span-2 text-center">
                        <div className="inline-block px-3 py-1 rounded-md bg-gray-200/60 dark:bg-gray-700 border border-gray-300/50 dark:border-gray-600">
                          <span className="text-sm font-bold text-gray-700 dark:text-gray-300">
                            {item.assigned_qty ?? 0}
                          </span>
                        </div>
                      </div>
                      <div className="col-span-2">
                        <Input
                          disabled
                          readOnly
                          value={getDisplayQty(item)}
                          className="text-center font-semibold bg-gray-100 cursor-not-allowed"
                        />
                      </div>
                      {isEligibleForSentStage && (
                        <div className="col-span-2">
                          <Input
                            type="number"
                            min={0}
                            disabled={!isSentStage || isLocked}
                            value={sentQtyMap[item.sku_id] || 0}
                            onChange={(e) =>
                              setSentQtyMap((p) => ({
                                ...p,
                                [item.sku_id]: Number(e.target.value) || 0,
                              }))
                            }
                            className="text-center font-semibold"
                          />
                        </div>
                      )}

                      {!isSentStage && (
                        <div className="col-span-2 flex items-center justify-center">
                          {isLocked && isAssemblingFlow ? (
                            <div
                              className={cn(
                                "px-3 py-1 rounded-md text-xs font-bold font-mono border",
                                (item.sent_qty || 0) > 0
                                  ? "bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-700 shadow-sm"
                                  : "bg-gray-100 text-gray-500 border-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:border-gray-700",
                              )}
                            >
                              {(item.sent_qty || 0) > 0
                                ? `+${item.sent_qty} pcs`
                                : "0 pcs"}
                            </div>
                          ) : (
                            <div className="flex flex-col items-center w-full">
                              <Input
                                type="number"
                                min={0}
                                max={
                                  ticketType?.toLowerCase() === "bulk-ond"
                                    ? Math.max(0, (item.assigned_qty ?? 0) - (item.qty || 0))
                                    : undefined
                                }
                                disabled={
                                  isLocked ||
                                  isSentStage ||
                                  (isAssemblingFlow && !canAddReceivedQty)
                                }
                                value={receivedQtyMap[item.sku_id] || 0}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  if (ticketType?.toLowerCase() === "bulk-ond") {
                                    const maxAllowed = Math.max(
                                      0,
                                      (item.assigned_qty ?? 0) - (item.qty || 0),
                                    );
                                    if (val > maxAllowed) {
                                      toast.warning(
                                        `Cannot exceed assigned quantity (${item.assigned_qty ?? 0}). Max additional is ${maxAllowed}.`,
                                      );
                                    }
                                  }
                                  setReceivedQtyMap((prev) => ({
                                    ...prev,
                                    [item.sku_id]: val,
                                  }));
                                }}
                                className={cn(
                                  "text-center font-semibold",
                                  ticketType?.toLowerCase() === "bulk-ond" &&
                                    getDisplayQty(item) > (item.assigned_qty ?? 0) &&
                                    "border-red-500 bg-red-50 dark:bg-red-950/30 text-red-600 focus-visible:ring-red-500",
                                )}
                              />
                              {ticketType?.toLowerCase() === "bulk-ond" &&
                                getDisplayQty(item) > (item.assigned_qty ?? 0) && (
                                  <span className="text-[10px] text-red-600 font-bold mt-1">
                                    Exceeds {item.assigned_qty ?? 0}
                                  </span>
                                )}
                            </div>
                          )}
                        </div>
                      )}
                      {!isSentStage && (showBinField || showBulkBin) && (
                        <div className="col-span-2">
                          {showBulkBin ? (
                            // 🔒 BULK BIN — READ ONLY
                            <Input
                              value="SALEABLE"
                              disabled
                              readOnly
                              className="text-center font-bold uppercase rounded-lg bg-gray-100 dark:bg-gray-800 border-gray-300 cursor-not-allowed"
                            />
                          ) : (
                            // ✍️ INVENTORY / PRODUCTION BIN — EDITABLE
                            <Input
                              type="text"
                              disabled={isLocked || isSentStage}
                              value={item.bin ?? ""}
                              placeholder={
                                Number(getDisplayQty(item)) > 0
                                    ? "BIN Required"
                                  : "BIN"
                              }
                              onChange={(e) => {
                                if (!showBinField) return;

                                const formatted = formatBinSimple(e.target.value);
                                handleChange(item.sku_id, "bin", formatted);
                              }}
                              className={cn(
                                "text-center rounded-lg shadow-sm uppercase bg-white dark:bg-gray-950 border-gray-300",
                                Number(item.qty) > 0 &&
                                  (!item.bin || item.bin.trim() === "") &&
                                  !isLocked &&
                                  "border-red-400 bg-red-50/50",
                              )}
                            />
                          )}
                        </div>
                      )}

                      {/* Product Tally Voucher Column for Assembling: Enter Voucher + View History */}
                      {isAssemblingFlow && (
                        <div className="col-span-3 flex flex-col gap-1">
                          <Input
                            type="text"
                            placeholder={
                              (receivedQtyMap[item.sku_id] || 0) > 0
                                ? "Voucher No (Required) *"
                                : "e.g. STC-0076"
                            }
                            value={voucherMap[item.sku_id] || ""}
                            disabled={isLocked && !canUnlock}
                            onChange={(e) => {
                              const val = e.target.value;
                              setVoucherMap((prev) => ({
                                ...prev,
                                [item.sku_id]: val,
                              }));
                            }}
                            className={cn(
                              "text-center font-mono uppercase text-xs rounded-lg bg-white dark:bg-gray-950 border-gray-300 dark:border-gray-600 focus:ring-purple-500",
                              (receivedQtyMap[item.sku_id] || 0) > 0 &&
                                !(voucherMap[item.sku_id] || commonVoucher).trim() &&
                                "border-purple-400 ring-1 ring-purple-300 dark:ring-purple-800",
                            )}
                          />
                          {(() => {
                            const { historyEntries, latestVoucher } = getVoucherHistory(item);
                            if (!latestVoucher) return null;
                            return (
                              <div className="flex items-center justify-center gap-1.5 mt-0.5">
                                <span
                                  className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800"
                                  title={`Last used voucher: ${latestVoucher}`}
                                >
                                  <Tag className="w-2.5 h-2.5 text-purple-600 shrink-0" />
                                  <span className="truncate max-w-[100px]">{latestVoucher}</span>
                                </span>
                                {historyEntries.length > 0 && (
                                  <HoverCard openDelay={150}>
                                    <HoverCardTrigger asChild>
                                      <button
                                        type="button"
                                        className="text-[10px] text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-0.5 cursor-pointer font-medium"
                                      >
                                        <History className="w-2.5 h-2.5" />
                                        {historyEntries.length} round{historyEntries.length > 1 ? "s" : ""}
                                      </button>
                                    </HoverCardTrigger>
                                    <HoverCardContent
                                      side="left"
                                      className="w-56 p-2.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl rounded-xl z-[9999]"
                                    >
                                      <div className="text-xs font-bold text-gray-700 dark:text-gray-300 mb-2 flex items-center gap-1">
                                        <History className="w-3.5 h-3.5 text-purple-600" />
                                        Voucher History
                                      </div>
                                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                        {historyEntries.map((h, idx) => (
                                          <div
                                            key={idx}
                                            className="text-[11px] p-1.5 rounded bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-between"
                                          >
                                            <span className="font-semibold text-gray-700 dark:text-gray-300">
                                              +{h.delta ?? h.qty} pcs
                                            </span>
                                            <span className="font-mono text-purple-700 dark:text-purple-300 font-bold">
                                              {h.tally_voucher_no}
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    </HoverCardContent>
                                  </HoverCard>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                  );
                })}
              </ScrollArea>

              {error && (
                <p
                  className={cn(
                    "mt-4 text-sm font-medium p-2 rounded-md text-center",
                    isLocked
                      ? "text-amber-700 bg-amber-50"
                      : "text-red-500 bg-red-50",
                  )}
                >
                  {error}
                </p>
              )}

              <DialogFooter className="pt-6 gap-3">
                <Button
                  variant="secondary"
                  onClick={onClose}
                  className="rounded-xl"
                >
                  {isLocked ? "Close" : "Cancel"}
                </Button>
                {canUnlock && (
                  <Button
                    variant="destructive"
                    disabled={isUnlocking}
                    onClick={handleUnlockWithVouchers}
                    className="rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold flex items-center gap-1.5"
                  >
                    {isUnlocking ? (
                      "Unlocking..."
                    ) : isAssemblingFlow ? (
                      <>
                        <Unlock className="w-4 h-4" />
                        Unlock & Save Voucher
                      </>
                    ) : (
                      "Unlock Ticket"
                    )}
                  </Button>
                )}
                {isSentStage && !isLocked && (
                  <Button
                    onClick={handleSaveSent}
                    disabled={isSavingSent}
                    className="bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-8"
                  >
                    {isSavingSent ? "Saving..." : "Save Sent"}
                  </Button>
                )}
                {canPrint && (
                  <Button
                    variant="outline"
                    onClick={() => setReprintDialogOpen(true)}
                    className="border-blue-600 text-blue-600 hover:bg-blue-50 rounded-xl flex items-center gap-2"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M6 9V2h12v7"></path>
                      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
                      <rect x="6" y="14" width="12" height="8"></rect>
                    </svg>
                    Print Labels
                  </Button>
                )}
                {isReceivedStage && !isLocked && (
                  <Button
                    onClick={handleSaveAttempt}
                    disabled={
                      isAssemblingFlow && (isSubmitting || !canAddReceivedQty)
                    }
                    className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl px-8"
                  >
                    {isAssemblingFlow
                      ? isSubmitting
                        ? "Saving & Sending..."
                        : "Save & Download Vinculum-Up Sheet"
                      : showBinField || showBulkBin
                        ? "Review & Save"
                        : "Save"}
                  </Button>
                )}
              </DialogFooter>
            </>
          ) : (
            /* --- ⭐ CONFIRMATION SUMMARY VIEW --- */
            <div className="py-4">
              <div className="flex items-center gap-3 text-amber-600 mb-6">
                <AlertTriangle className="h-8 w-8" />
                <div>
                  <DialogTitle className="text-xl font-bold">
                    Final Review
                  </DialogTitle>
                  <p className="text-sm text-gray-500 italic">
                    This submission is permanent and cannot be edited later.
                  </p>
                </div>
              </div>
              {showBulkBin && (
                <div className="mb-5 px-4 py-3 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-900/10 flex items-center justify-between">
                  <div className="flex items-center gap-5">
                    <span className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
                      Bulk Godown
                    </span>
                    <span className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      Gujarat-Bulk
                    </span>
                  </div>

                  <span className="text-xs px-2 py-1 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-800/40 dark:text-blue-300 font-semibold">
                    Auto Assigned
                  </span>
                </div>
              )}
              {showBulkBin && (
                <div className="mb-6 text-sm text-gray-700 dark:text-gray-300">
                  <span className="font-semibold">BIN Location:</span>{" "}
                  <span className="font-bold uppercase text-gray-900 dark:text-white">
                    SALEABLE
                  </span>
                </div>
              )}

              <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800 rounded-xl p-5 mb-6">
                <h4 className="text-sm font-bold text-amber-800 dark:text-amber-400 mb-3">
                  Review Discrepancies (Produced &lt; Assigned):
                </h4>
                <ScrollArea className="h-[200px] pr-2">
                  {underProducedItems.length > 0 ? (
                    <div className="space-y-2">
                      {underProducedItems.map((item) => (
                        <div
                          key={item.sku_id}
                          className="flex justify-between items-center text-sm bg-white dark:bg-gray-800 p-3 rounded-lg border border-amber-100 dark:border-amber-900 shadow-sm"
                        >
                          <span className="font-semibold text-gray-700 dark:text-gray-300">
                            {getSkuLabel(item.sku_id)}
                          </span>
                          <div className="text-right">
                            <span
                              className={cn(
                                "font-bold",
                                item.qty === 0 ? "text-red-600" : "text-amber-600",
                              )}
                            >
                              {getDisplayQty(item)} / {item.assigned_qty}
                            </span>
                            <p className="text-[10px] text-gray-400 uppercase">
                              Shortfall:{" "}
                              {(item.assigned_qty || 0) - getDisplayQty(item)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-6 text-green-600 gap-2">
                      <CheckCircle2 className="h-8 w-8" />
                      <p className="text-sm font-medium">
                        Validation successful: No production shortfalls detected.
                      </p>
                    </div>
                  )}
                </ScrollArea>
              </div>

              <DialogFooter className="gap-3">
                <Button
                  variant="outline"
                  onClick={() => setShowConfirm(false)}
                  className="rounded-xl px-6"
                >
                  Go Back & Edit
                </Button>
                <Button
                  onClick={handleFinalConfirm}
                  disabled={isSubmitting}
                  className="bg-red-600 hover:bg-red-700 text-white rounded-xl px-10 shadow-lg"
                >
                  {isSubmitting
                    ? "Saving..."
                    : [
                          "Inventory",
                          "Pendency",
                          "Bulk",
                          "PMN",
                          "Order",
                          "NPD",
                          "NPD-Customer-Query",
                          "Gate-Pass(GP Returnable)",
                          "PMN-Customer-Query",
                          "Order-Customer-Query",
                          "Customization-Customer-Query",
                          "Gate-Pass-Customer-Query",
                          "Customization",
                        ].includes(ticketType || "") || department === "Production"
                      ? "Confirm, Lock & Print"
                      : "Confirm & Lock Ticket"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={reprintDialogOpen} onOpenChange={setReprintDialogOpen}>
        <DialogContent className="sm:max-w-[500px] bg-white dark:bg-gray-900 rounded-2xl p-6">
          <DialogTitle className="text-xl font-bold flex items-center gap-2">
            <Printer className="text-blue-600" />
            Reprint Label Quantities
          </DialogTitle>

          <p className="text-sm text-gray-500 mb-4">
            Enter the number of labels you want to print for each item.
          </p>

          <ScrollArea className="h-[350px] pr-2 mt-2">
            <div className="space-y-3">
              {sortedSkuList.map((item) => (
                <div
                  key={item.sku_id}
                  className="flex items-center justify-between p-3 border rounded-lg bg-gray-50 dark:bg-gray-800/50"
                >
                  <div className="flex-1 pr-4">
                    <p className="text-sm font-semibold truncate">
                      {getSkuLabelOnly(item.sku_id)}
                    </p>
                    <p className="text-[10px] text-gray-400">ID: {item.sku_id}</p>
                  </div>
                  <div className="w-24">
                    <Input
                      type="number"
                      min={0}
                      className="text-center font-bold"
                      value={reprintQtys[item.sku_id] || ""}
                      onChange={(e) =>
                        setReprintQtys((prev) => ({
                          ...prev,
                          [item.sku_id]: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>

          <DialogFooter className="mt-6 flex gap-2">
            <Button
              variant="outline"
              onClick={() => setReprintDialogOpen(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              onClick={handleReprintSubmit}
              className="bg-blue-600 hover:bg-blue-700 flex-1 gap-2"
            >
              <Printer className="w-4 h-4" /> Print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
