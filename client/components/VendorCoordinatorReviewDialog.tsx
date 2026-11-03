"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { MR } from "@/middleware/models/procurement/MR";
import { MRService } from "@/middleware/services/procurement/MRService";
import { format, addDays, parseISO, isValid, differenceInCalendarDays } from "date-fns";
import {
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  ShieldCheck,
  Truck,
  CreditCard,
  AlertCircle,
  Package,
} from "lucide-react";
import { Combobox } from "./ui/combobox";
import { UsersService } from "@/middleware/services/UsersService";
import { SkuBifurcationService } from "@/middleware/services/procurement/SkuBifurcationService";
import { User } from "@/middleware/models/User";

interface CandidateSku {
  skuid: number;
  sku: string;
  name: string;
  qty: number;
  rate?: number;
  tax?: number;
  process_type?: string | null;
  image_url?: string | null;
  source?: string;
}

interface DeliveryGroupItem {
  skuid: number;
  sku: string;
  quantity: number;
}

interface DeliveryGroup {
  id: string;
  label: string;
  date: string; // yyyy-MM-dd
  items: DeliveryGroupItem[];
}

interface PaymentRow {
  id: string;
  label: string;
  paymentType: "postpaid" | "advance" | "immediate" | "custom";
  linkedDeliveryLabel?: string;
  creditDays?: number; // 0, 7, 15, 30, 60, 90 or custom days
  paymentDate: string; // yyyy-MM-dd
  amount: number;
}

function calculateDeliveryGroupAmount(
  group: DeliveryGroup | undefined,
  candidateList: CandidateSku[]
): number {
  if (!group || !group.items || group.items.length === 0) return 0;
  let total = 0;
  for (const it of group.items) {
    const meta = candidateList.find((s) => s.skuid === it.skuid || s.sku === it.sku);
    const rate = Number(meta?.rate) || 0;
    const tax = Number(meta?.tax) || 0;
    const qty = Number(it.quantity) || 0;
    const beforeTax = Math.round(rate * qty * 100) / 100;
    const afterTax = Math.round((1 + tax / 100) * beforeTax * 100) / 100;
    total += afterTax;
  }
  return Math.round(total * 100) / 100;
}

interface VendorCoordinatorReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mr: MR | null;
  onSuccess?: () => void;
  allUsers?: Array<User>;
}

export function VendorCoordinatorReviewDialog({
  open,
  onOpenChange,
  mr,
  onSuccess,
  allUsers,
}: VendorCoordinatorReviewDialogProps) {
  const [activeTab, setActiveTab] = useState<string>("quality");
  const [loadingSkus, setLoadingSkus] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [candidateSkus, setCandidateSkus] = useState<CandidateSku[]>([]);
  const [isJobWork, setIsJobWork] = useState<boolean>(false);

  // Vendor Coordinator selection state
  const [usersList, setUsersList] = useState<User[]>(allUsers || []);
  const [selectedCoordinator, setSelectedCoordinator] = useState<string>(
    mr?.vendor_coordinator ? String(mr.vendor_coordinator) : ""
  );

  useEffect(() => {
    if (mr?.vendor_coordinator) {
      setSelectedCoordinator(String(mr.vendor_coordinator));
    } else {
      setSelectedCoordinator("");
    }
  }, [mr?.vendor_coordinator, open]);

  useEffect(() => {
    if (allUsers && allUsers.length > 0) {
      setUsersList(allUsers);
    } else if (open) {
      UsersService.getAllUser()
        .then((res) => {
          if (res && Array.isArray(res)) {
            setUsersList(res);
          }
        })
        .catch((err) => console.error("Error fetching users for coordinator review:", err));
    }
  }, [allUsers, open]);

  // 1. Quality Terms State
  const [applyQualityTerms, setApplyQualityTerms] = useState<boolean>(false);
  const [returnAllowed, setReturnAllowed] = useState<boolean>(true);
  const [replacementAllowed, setReplacementAllowed] = useState<boolean>(true);
  const [replacementDaysLimit, setReplacementDaysLimit] = useState<number | undefined>(7);
  const [faultTolerancePercentage, setFaultTolerancePercentage] = useState<number | undefined>(2);
  const [transportResponsibility, setTransportResponsibility] = useState<"VENDOR" | "COMPANY" | "SPLIT">("VENDOR");
  const [vendorTransportPct, setVendorTransportPct] = useState<number | undefined>(50);
  const [companyTransportPct, setCompanyTransportPct] = useState<number | undefined>(50);
  const [modeOfTransport, setModeOfTransport] = useState<string>("Road");

  // Logistic Details State (Image 1)
  const [logisticMode, setLogisticMode] = useState<string>("");
  const [logisticCostBearer, setLogisticCostBearer] = useState<string>("");
  const [logisticVendorPct, setLogisticVendorPct] = useState<number | undefined>(undefined);
  const [logisticCompanyPct, setLogisticCompanyPct] = useState<number | undefined>(undefined);

  // 2. Delivery Timeline State (grouped by delivery label)
  const [deliveryGroups, setDeliveryGroups] = useState<DeliveryGroup[]>([]);
  const [selectedSkuToAdd, setSelectedSkuToAdd] = useState<Record<string, string>>({});

  // 3. Payment Timeline State
  const [paymentRows, setPaymentRows] = useState<PaymentRow[]>([]);

  // Load candidate SKUs and initial state whenever MR changes
  useEffect(() => {
    if (!mr || !open) return;

    // Quality terms prefill
    setApplyQualityTerms(Boolean(mr.apply_quality_return_terms));
    if (mr.quality_return_terms) {
      setReturnAllowed(mr.quality_return_terms.return_allowed ?? true);
      setReplacementAllowed(mr.quality_return_terms.replacement_allowed ?? true);
      setReplacementDaysLimit(mr.quality_return_terms.replacement_days_limit ?? 7);
      setFaultTolerancePercentage(mr.quality_return_terms.fault_tolerance_percentage ?? 2);
      setTransportResponsibility(mr.quality_return_terms.transport_cost_responsibility ?? "VENDOR");
      setVendorTransportPct(mr.quality_return_terms.vendor_transport_percentage ?? 50);
      setCompanyTransportPct(mr.quality_return_terms.company_transport_percentage ?? 50);
      if (mr.quality_return_terms.mode_of_transportation) {
        setModeOfTransport(mr.quality_return_terms.mode_of_transportation);
      }
    }

    // Logistic details prefill
    const initMode = mr.logistic_mode_of_transport || mr.quality_return_terms?.mode_of_transportation || "";
    setLogisticMode(initMode);
    if (initMode) setModeOfTransport(initMode);

    const initBearer = (mr.logistic_cost_bearer || mr.quality_return_terms?.transport_cost_responsibility || "").toUpperCase();
    setLogisticCostBearer(initBearer);
    if (initBearer && ["VENDOR", "COMPANY", "SPLIT"].includes(initBearer)) {
      setTransportResponsibility(initBearer as any);
    }

    let initVPct = mr.logistic_vendor_percentage !== null && mr.logistic_vendor_percentage !== undefined
      ? Number(mr.logistic_vendor_percentage)
      : mr.quality_return_terms?.vendor_transport_percentage !== null && mr.quality_return_terms?.vendor_transport_percentage !== undefined
      ? Number(mr.quality_return_terms.vendor_transport_percentage)
      : undefined;

    let initCPct = mr.logistic_company_percentage !== null && mr.logistic_company_percentage !== undefined
      ? Number(mr.logistic_company_percentage)
      : mr.quality_return_terms?.company_transport_percentage !== null && mr.quality_return_terms?.company_transport_percentage !== undefined
      ? Number(mr.quality_return_terms.company_transport_percentage)
      : undefined;

    if (initBearer === "VENDOR" && initVPct === undefined) {
      initVPct = 100;
      initCPct = 0;
    } else if (initBearer === "COMPANY" && initCPct === undefined) {
      initVPct = 0;
      initCPct = 100;
    } else if (initBearer === "SPLIT" && initVPct === undefined) {
      initVPct = 50;
      initCPct = 50;
    }

    setLogisticVendorPct(initVPct);
    setLogisticCompanyPct(initCPct);
    if (initVPct !== undefined) setVendorTransportPct(initVPct);
    if (initCPct !== undefined) setCompanyTransportPct(initCPct);

    // Fetch candidate SKUs (Job work or standard)
    setLoadingSkus(true);
    Promise.all([
      MRService.getTimelineSkus(mr.id).catch((err) => {
        console.error("Failed to load timeline skus:", err);
        return null;
      }),
      SkuBifurcationService.getByMR(mr.id).catch((err) => {
        console.error("Failed to load sku bifurcations:", err);
        return [];
      }),
    ])
      .then(async ([res, bifs]) => {
        setIsJobWork(Boolean(res?.is_job_work));
        let skus = res?.skus || [];

        // Fallback to SkuBifurcation if empty
        if (skus.length === 0 && bifs && bifs.length > 0) {
          skus = bifs.map((b: any) => ({
            skuid: b.skuid,
            sku: b.sku || `SKU-${b.skuid}`,
            name: b.name || "",
            qty: Number(b.qty) || 0,
            rate: Number(b.rate) || 0,
            tax: Number(b.tax) || 0,
            source: "sku_bifurcation",
          }));
        } else if (bifs && bifs.length > 0) {
          // Merge rate and tax from SkuBifurcation if missing
          skus = skus.map((s: any) => {
            const matchedBif = bifs.find((b: any) => b.skuid === s.skuid);
            return {
              ...s,
              rate: s.rate !== undefined ? s.rate : Number(matchedBif?.rate) || 0,
              tax: s.tax !== undefined ? s.tax : Number(matchedBif?.tax) || 0,
            };
          });
        }

        setCandidateSkus(skus);

        // Initial Delivery Groups
        const defaultDue = mr.po_due_date ? format(new Date(mr.po_due_date), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");

        // Initial Delivery Groups
        let computedDeliveryGroups: DeliveryGroup[] = [];
        if (mr.delivery_timeline && mr.delivery_timeline.length > 0) {
          // Re-group existing timeline rows by delivery_label
          const groupMap = new Map<string, DeliveryGroup>();
          mr.delivery_timeline.forEach((row, idx) => {
            let label = row.delivery_label || `${mr.id}/Delivery 1`;
            if (!label.includes("/")) {
              label = `${mr.id}/${label}`;
            }
            label = label.replace(/delivery\s*(\d+)/i, "Delivery $1");
            const dateStr = row.delivery_date ? format(new Date(row.delivery_date), "yyyy-MM-dd") : defaultDue;
            const existingGroup = groupMap.get(label);

            const matchedSku = skus.find((s) => s.skuid === row.skuid);
            const skuName = matchedSku?.sku || row.sku || `SKU-${row.skuid}`;

            const item: DeliveryGroupItem = {
              skuid: row.skuid || 0,
              sku: skuName,
              quantity: Number(row.quantity) || 0,
            };

            if (existingGroup) {
              existingGroup.items.push(item);
            } else {
              groupMap.set(label, {
                id: `dg-${idx}-${Date.now()}`,
                label: label,
                date: dateStr,
                items: [item],
              });
            }
          });
          computedDeliveryGroups = Array.from(groupMap.values());
          setDeliveryGroups(computedDeliveryGroups);
        } else {
          // Default group 1 with candidate SKUs populated
          const initialItems: DeliveryGroupItem[] = skus.map((s) => ({
            skuid: s.skuid,
            sku: s.sku,
            quantity: s.qty,
          }));

          computedDeliveryGroups = [
            {
              id: `dg-1-${Date.now()}`,
              label: `${mr.id}/Delivery 1`,
              date: defaultDue,
              items: initialItems,
            },
          ];
          setDeliveryGroups(computedDeliveryGroups);
        }

        // Initial Payment Rows
        if (mr.payment_timeline && mr.payment_timeline.length > 0) {
          setPaymentRows(
            mr.payment_timeline.map((pt, idx) => {
              const lbl = (pt.payment_label || "").toLowerCase().trim();
              const isAdv =
                lbl === "advance" ||
                lbl.includes("advance") ||
                (idx === 0 && ((mr as any).is_advance === true || String((mr as any).is_advance) === "true"));
              let pType: "postpaid" | "advance" | "immediate" | "custom" = "custom";
              if (isAdv) {
                pType = "advance";
              } else if (lbl.includes("immediate")) {
                pType = "immediate";
              } else {
                pType = "postpaid";
              }

              // Determine linked delivery label and credit days
              let linkedLabel = pt.linked_delivery_label;
              let creditDaysVal = pt.credit_days;

              // If missing on legacy records, attempt smart match against delivery parts
              if (pType === "postpaid" && (creditDaysVal === undefined || creditDaysVal === null || !linkedLabel)) {
                if (pt.payment_date && computedDeliveryGroups.length > 0) {
                  try {
                    const payDateObj = typeof pt.payment_date === "string" ? parseISO(pt.payment_date) : new Date(pt.payment_date);
                    let bestMatch: { label: string; days: number } | null = null;
                    for (const dg of computedDeliveryGroups) {
                      if (dg.date) {
                        const dgDateObj = parseISO(dg.date);
                        const diff = differenceInCalendarDays(payDateObj, dgDateObj);
                        if ([0, 7, 15, 30, 45, 60, 90].includes(diff)) {
                          bestMatch = { label: dg.label, days: diff };
                          break;
                        }
                      }
                    }
                    if (bestMatch) {
                      linkedLabel = linkedLabel || bestMatch.label;
                      creditDaysVal = creditDaysVal ?? bestMatch.days;
                    }
                  } catch (e) {
                    console.error("Match error:", e);
                  }
                }
              }

              // Normalize linkedLabel case (e.g. delivery 1 vs Delivery 1)
              if (linkedLabel && computedDeliveryGroups.length > 0) {
                const matchedGroup = computedDeliveryGroups.find(
                  (g) => g.label.toLowerCase() === linkedLabel?.toLowerCase()
                );
                if (matchedGroup) {
                  linkedLabel = matchedGroup.label;
                }
              }

              const finalLinkedLabel =
                linkedLabel || computedDeliveryGroups[0]?.label || `${mr.id}/Delivery 1`;
              const finalCreditDays =
                creditDaysVal !== undefined && creditDaysVal !== null ? Number(creditDaysVal) : 30;

              return {
                id: `pr-${idx}-${Date.now()}`,
                label: pt.payment_label || (pType === "advance" ? "Advance" : `Payment ${idx + 1}`),
                paymentType: pType,
                linkedDeliveryLabel: finalLinkedLabel,
                creditDays: finalCreditDays,
                paymentDate: pt.payment_date ? format(new Date(pt.payment_date), "yyyy-MM-dd") : defaultDue,
                amount: Number(pt.amount) || 0,
              };
            })
          );
        } else {
          // Default milestones from computedDeliveryGroups
          if (computedDeliveryGroups.length > 1) {
            setPaymentRows(
              computedDeliveryGroups.map((g, idx) => {
                const gAmt = calculateDeliveryGroupAmount(g, skus);
                let payDate = g.date;
                try {
                  payDate = format(addDays(parseISO(g.date), 30), "yyyy-MM-dd");
                } catch {}
                return {
                  id: `pr-${idx + 1}-${Date.now() + idx}`,
                  label: idx === 0 ? "Post-paid" : `Payment ${idx + 1}`,
                  paymentType: "postpaid",
                  linkedDeliveryLabel: g.label,
                  creditDays: 30,
                  paymentDate: payDate,
                  amount: gAmt,
                };
              })
            );
          } else {
            const firstDeliveryLabel = computedDeliveryGroups[0]?.label || `${mr.id}/Delivery 1`;
            let calculatedPayDate = defaultDue;
            try {
              calculatedPayDate = format(addDays(parseISO(defaultDue), 30), "yyyy-MM-dd");
            } catch {
              // fallback
            }

            const initialAmt = computedDeliveryGroups[0]
              ? calculateDeliveryGroupAmount(computedDeliveryGroups[0], skus)
              : Number(mr.total_amount) || 0;

            setPaymentRows([
              {
                id: `pr-1-${Date.now()}`,
                label: `Payment 1`,
                paymentType: "postpaid",
                linkedDeliveryLabel: firstDeliveryLabel,
                creditDays: 30,
                paymentDate: calculatedPayDate,
                amount: initialAmt > 0 ? initialAmt : Number(mr.total_amount) || 0,
              },
            ]);
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load timeline skus:", err);
        toast.error("Failed to load candidate SKUs for timeline.");
      })
      .finally(() => {
        setLoadingSkus(false);
      });
  }, [mr, open]);

  // Handle Delivery Part Date Change - auto-update linked postpaid payments!
  const handleDeliveryGroupDateChange = (groupId: string, newDate: string) => {
    setDeliveryGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, date: newDate } : g))
    );

    const changedGroup = deliveryGroups.find((g) => g.id === groupId);
    if (!changedGroup) return;
    const groupLabel = changedGroup.label;

    // Recalculate any payment linked to this delivery label with creditDays
    setPaymentRows((prev) =>
      prev.map((pr) => {
        if (pr.paymentType === "postpaid" && pr.linkedDeliveryLabel === groupLabel && pr.creditDays !== undefined) {
          try {
            const computedDate = format(addDays(parseISO(newDate), pr.creditDays), "yyyy-MM-dd");
            return { ...pr, paymentDate: computedDate };
          } catch {
            return pr;
          }
        }
        return pr;
      })
    );
  };

  // Add a new Delivery Part
  const handleAddDeliveryGroup = () => {
    if (!mr) return;
    const nextIndex = deliveryGroups.length + 1;
    const defaultDue = mr.po_due_date ? format(new Date(mr.po_due_date), "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");

    setDeliveryGroups((prev) => [
      ...prev,
      {
        id: `dg-${nextIndex}-${Date.now()}`,
        label: `${mr.id}/Delivery ${nextIndex}`,
        date: defaultDue,
        items: [],
      },
    ]);
  };

  const handleRemoveDeliveryGroup = (groupId: string) => {
    if (deliveryGroups.length <= 1) {
      toast.error("At least one delivery part is required.");
      return;
    }
    setDeliveryGroups((prev) => prev.filter((g) => g.id !== groupId));
  };

  // Add SKU to a Delivery Group with automatic remaining quantity calculation
  const handleAddItemToGroup = (groupId: string, skuid: number) => {
    const skuMeta = candidateSkus.find((s) => s.skuid === skuid);
    if (!skuMeta) return;

    // Calculate quantity already scheduled in other parts
    const scheduledInOtherParts = deliveryGroups.reduce((acc, g) => {
      const match = g.items.find((it) => it.skuid === skuid);
      return acc + (match ? Number(match.quantity) || 0 : 0);
    }, 0);
    const totalQty = Number(skuMeta.qty) || 0;
    const remainingQty = Math.max(0, totalQty - scheduledInOtherParts);
    const defaultQty = remainingQty > 0 ? remainingQty : totalQty;

    let targetGroupLabel = "";
    const updatedGroups = deliveryGroups.map((g) => {
      if (g.id !== groupId) return g;
      if (g.items.some((it) => it.skuid === skuid)) {
        toast.error("SKU already added in this delivery part.");
        return g;
      }
      targetGroupLabel = g.label;
      return {
        ...g,
        items: [
          ...g.items,
          {
            skuid: skuMeta.skuid,
            sku: skuMeta.sku,
            quantity: defaultQty,
          },
        ],
      };
    });
    setDeliveryGroups(updatedGroups);

    if (targetGroupLabel) {
      const changed = updatedGroups.find((g) => g.id === groupId);
      const newAmt = calculateDeliveryGroupAmount(changed, candidateSkus);
      setPaymentRows((prev) =>
        prev.map((pr) => {
          if (pr.paymentType === "postpaid" && pr.linkedDeliveryLabel === targetGroupLabel) {
            return { ...pr, amount: newAmt };
          }
          return pr;
        })
      );
    }

    toast.success(`Added ${skuMeta.sku} (${defaultQty} units) to delivery part`);
  };

  // Remove SKU from group
  const handleRemoveItemFromGroup = (groupId: string, skuid: number) => {
    let targetGroupLabel = "";
    const updatedGroups = deliveryGroups.map((g) => {
      if (g.id !== groupId) return g;
      targetGroupLabel = g.label;
      return {
        ...g,
        items: g.items.filter((it) => it.skuid !== skuid),
      };
    });
    setDeliveryGroups(updatedGroups);

    if (targetGroupLabel) {
      const changed = updatedGroups.find((g) => g.id === groupId);
      const newAmt = calculateDeliveryGroupAmount(changed, candidateSkus);
      setPaymentRows((prev) =>
        prev.map((pr) => {
          if (pr.paymentType === "postpaid" && pr.linkedDeliveryLabel === targetGroupLabel) {
            return { ...pr, amount: newAmt };
          }
          return pr;
        })
      );
    }
  };

  // Update item quantity inside a group
  const handleItemQuantityChange = (groupId: string, skuid: number, qty: number) => {
    let targetGroupLabel = "";
    const updatedGroups = deliveryGroups.map((g) => {
      if (g.id !== groupId) return g;
      targetGroupLabel = g.label;
      return {
        ...g,
        items: g.items.map((it) => (it.skuid === skuid ? { ...it, quantity: qty } : it)),
      };
    });
    setDeliveryGroups(updatedGroups);

    if (targetGroupLabel) {
      const changed = updatedGroups.find((g) => g.id === groupId);
      const newAmt = calculateDeliveryGroupAmount(changed, candidateSkus);
      setPaymentRows((prev) =>
        prev.map((pr) => {
          if (pr.paymentType === "postpaid" && pr.linkedDeliveryLabel === targetGroupLabel) {
            return { ...pr, amount: newAmt };
          }
          return pr;
        })
      );
    }
  };

  // Handle Post-paid Credit Days Change for a Payment Row (presets or custom)
  const handleCreditDaysChange = (rowId: string, days: number) => {
    setPaymentRows((prev) =>
      prev.map((pr) => {
        if (pr.id !== rowId) return pr;

        // Find delivery date of linked label
        const linkedGroup = deliveryGroups.find((g) => g.label === pr.linkedDeliveryLabel);
        let computedDate = pr.paymentDate;
        if (linkedGroup && linkedGroup.date) {
          try {
            computedDate = format(addDays(parseISO(linkedGroup.date), days), "yyyy-MM-dd");
          } catch (e) {
            console.error("Date calc error:", e);
          }
        }

        return {
          ...pr,
          creditDays: days,
          paymentDate: computedDate,
        };
      })
    );
  };

  // Handle Linked Delivery Label Change for a Payment Row (auto-calculate date AND amount)
  const handleLinkedDeliveryLabelChange = (rowId: string, label: string) => {
    setPaymentRows((prev) =>
      prev.map((pr) => {
        if (pr.id !== rowId) return pr;

        const linkedGroup = deliveryGroups.find((g) => g.label === label);
        let computedDate = pr.paymentDate;
        let computedAmount = pr.amount;

        if (linkedGroup) {
          if (linkedGroup.date && pr.creditDays !== undefined) {
            try {
              computedDate = format(addDays(parseISO(linkedGroup.date), pr.creditDays), "yyyy-MM-dd");
            } catch (e) {
              console.error("Date calc error:", e);
            }
          }
          computedAmount = calculateDeliveryGroupAmount(linkedGroup, candidateSkus);
        }

        return {
          ...pr,
          linkedDeliveryLabel: label,
          paymentDate: computedDate,
          amount: computedAmount,
        };
      })
    );
  };

  // Add Payment Row
  const handleAddPaymentRow = () => {
    const nextIdx = paymentRows.length + 1;
    // Smart matching: pick the first delivery group not yet linked to any postpaid milestone
    const usedLabels = new Set(
      paymentRows
        .filter((r) => r.paymentType === "postpaid" && r.linkedDeliveryLabel)
        .map((r) => r.linkedDeliveryLabel)
    );
    const unlinkedGroup = deliveryGroups.find((g) => !usedLabels.has(g.label));
    const targetGroup = unlinkedGroup || deliveryGroups[0];

    const targetLabel = targetGroup?.label || `${mr?.id}/Delivery ${nextIdx}`;
    const targetDate = targetGroup?.date || format(new Date(), "yyyy-MM-dd");
    let computedDate = targetDate;
    try {
      computedDate = format(addDays(parseISO(targetDate), 30), "yyyy-MM-dd");
    } catch {
      // fallback
    }

    const calculatedAmt = targetGroup
      ? calculateDeliveryGroupAmount(targetGroup, candidateSkus)
      : 0;

    setPaymentRows((prev) => [
      ...prev,
      {
        id: `pr-${nextIdx}-${Date.now()}`,
        label: `Payment ${nextIdx}`,
        paymentType: "postpaid",
        linkedDeliveryLabel: targetLabel,
        creditDays: 30,
        paymentDate: computedDate,
        amount: calculatedAmt,
      },
    ]);
  };

  // Auto-generate milestones matching each configured delivery part
  const handleAutoGenerateMilestonesFromDeliveryGroups = () => {
    if (deliveryGroups.length === 0) {
      toast.error("Please configure at least one Delivery Part first.");
      return;
    }

    const newRows: PaymentRow[] = deliveryGroups.map((group, idx) => {
      const groupAmt = calculateDeliveryGroupAmount(group, candidateSkus);
      const groupDate = group.date || format(new Date(), "yyyy-MM-dd");
      let payDate = groupDate;
      try {
        payDate = format(addDays(parseISO(groupDate), 30), "yyyy-MM-dd");
      } catch {}

      return {
        id: `pr-${idx + 1}-${Date.now() + idx}`,
        label: idx === 0 ? "Post-paid" : `Payment ${idx + 1}`,
        paymentType: "postpaid",
        linkedDeliveryLabel: group.label,
        creditDays: 30,
        paymentDate: payDate,
        amount: groupAmt,
      };
    });

    // Check rounding difference vs totalPOAmount
    const totalScheduled = newRows.reduce((sum, r) => sum + r.amount, 0);
    const diff = Math.round((totalPOAmount - totalScheduled) * 100) / 100;
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 1 && newRows.length > 0) {
      newRows[newRows.length - 1].amount = Math.round((newRows[newRows.length - 1].amount + diff) * 100) / 100;
    }

    setPaymentRows(newRows);
    toast.success(`Generated ${newRows.length} payment milestone(s) from delivery parts.`);
  };

  const handleRemovePaymentRow = (rowId: string) => {
    if (paymentRows.length <= 1) {
      toast.error("At least one payment milestone is required.");
      return;
    }
    setPaymentRows((prev) => prev.filter((pr) => pr.id !== rowId));
  };

  // Calculation totals
  const totalPOAmount = Number(mr?.total_amount) || 0;
  const totalScheduledPayment = paymentRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const paymentDiff = Math.abs(Math.round(totalScheduledPayment * 100) - Math.round(totalPOAmount * 100)) / 100;

  const totalPOQty = candidateSkus.reduce((sum, s) => sum + (Number(s.qty) || 0), 0);
  const totalScheduledQty = deliveryGroups.reduce(
    (sum, g) => sum + g.items.reduce((iSum, it) => iSum + (Number(it.quantity) || 0), 0),
    0
  );
  const totalScheduledDeliveryValue = deliveryGroups.reduce(
    (sum, g) => sum + calculateDeliveryGroupAmount(g, candidateSkus),
    0
  );

  // Submit Handler
  const handleSubmitReview = async () => {
    if (!mr) return;

    // 1. Validate Delivery Timeline
    if (deliveryGroups.length === 0) {
      toast.error("Please configure at least one Delivery Part.");
      setActiveTab("delivery");
      return;
    }

    const flatDeliveryItems: Array<{
      delivery_label: string;
      delivery_date: string;
      skuid: number;
      quantity: number;
    }> = [];

    for (const group of deliveryGroups) {
      if (!group.date) {
        toast.error(`Please select a delivery date for ${group.label}.`);
        setActiveTab("delivery");
        return;
      }
      if (group.items.length === 0) {
        toast.error(`Please add at least one SKU to ${group.label}.`);
        setActiveTab("delivery");
        return;
      }
      for (const it of group.items) {
        if (!it.quantity || it.quantity <= 0) {
          toast.error(`Quantity for ${it.sku} in ${group.label} must be greater than 0.`);
          setActiveTab("delivery");
          return;
        }
        flatDeliveryItems.push({
          delivery_label: group.label,
          delivery_date: group.date,
          skuid: it.skuid,
          quantity: it.quantity,
        });
      }
    }

    // Check scheduled quantity vs required PO quantity
    if (totalPOQty > 0 && Math.abs(totalScheduledQty - totalPOQty) > 0.01) {
      toast.error(
        `Scheduled quantity (${totalScheduledQty.toLocaleString()} units) must equal Total Required Quantity (${totalPOQty.toLocaleString()} units). Difference: ${(totalScheduledQty - totalPOQty).toLocaleString()} units`
      );
      setActiveTab("delivery");
      return;
    }

    // 2. Validate Payment Timeline
    if (paymentRows.length === 0) {
      toast.error("Please configure at least one Payment Milestone.");
      setActiveTab("payment");
      return;
    }

    if (totalPOAmount > 0 && paymentDiff > 1) {
      toast.error(
        `Total scheduled payment (₹${totalScheduledPayment.toLocaleString("en-IN")}) must equal PO Total (₹${totalPOAmount.toLocaleString("en-IN")}). Difference: ₹${paymentDiff.toFixed(2)}`
      );
      setActiveTab("payment");
      return;
    }

    const flatPaymentItems = paymentRows.map((pr, idx) => {
      let finalLabel = (pr.label || "").trim();
      if (pr.paymentType === "advance") {
        finalLabel = "Advance";
      } else if (pr.paymentType === "immediate") {
        finalLabel = finalLabel && finalLabel !== "Advance" ? finalLabel : "Immediate";
      } else if (!finalLabel || finalLabel === "Advance") {
        finalLabel = pr.paymentType === "postpaid" ? (idx === 0 ? "Post-paid" : `Payment ${idx + 1}`) : `Payment ${idx + 1}`;
      }
      return {
        payment_label: finalLabel,
        payment_date: pr.paymentDate,
        amount: Number(pr.amount) || 0,
        credit_days: pr.paymentType === "postpaid" ? (pr.creditDays ?? 30) : undefined,
        linked_delivery_label: pr.paymentType === "postpaid" ? (pr.linkedDeliveryLabel || deliveryGroups[0]?.label) : undefined,
      };
    });

    // 3. Prepare Quality Terms & Logistics
    const effectiveCostBearer = logisticCostBearer || transportResponsibility;
    const effectiveMode = logisticMode || modeOfTransport;
    const effectiveVendorPct = effectiveCostBearer === "SPLIT" ? (logisticVendorPct ?? vendorTransportPct) : undefined;
    const effectiveCompanyPct = effectiveCostBearer === "SPLIT" ? (logisticCompanyPct ?? companyTransportPct) : undefined;

    const qualityPayload = applyQualityTerms
      ? {
          return_allowed: returnAllowed,
          replacement_allowed: replacementAllowed,
          replacement_days_limit: replacementDaysLimit,
          fault_tolerance_percentage: faultTolerancePercentage,
          transport_cost_responsibility: effectiveCostBearer,
          vendor_transport_percentage: effectiveVendorPct,
          company_transport_percentage: effectiveCompanyPct,
          mode_of_transportation: effectiveMode,
        }
      : undefined;

    // Validate Vendor Coordinator
    if (!selectedCoordinator) {
      toast.error("Please select a Vendor Coordinator for this MR before completing the review.");
      return;
    }

    setSubmitting(true);
    try {
      await MRService.patchVendorCoordinatorReview(mr.id, {
        vendor_coordinator: Number(selectedCoordinator),
        apply_quality_return_terms: applyQualityTerms,
        quality_return_terms: qualityPayload,
        delivery_timeline: flatDeliveryItems,
        payment_timeline: flatPaymentItems,
        logistic_details: {
          logistic_mode_of_transport: logisticMode || null,
          logistic_cost_bearer: logisticCostBearer || null,
          logistic_vendor_percentage: logisticCostBearer ? (logisticVendorPct ?? null) : null,
          logistic_company_percentage: logisticCostBearer ? (logisticCompanyPct ?? null) : null,
        },
        logistic_mode_of_transport: logisticMode || null,
        logistic_cost_bearer: logisticCostBearer || null,
        logistic_vendor_percentage: logisticCostBearer ? (logisticVendorPct ?? null) : null,
        logistic_company_percentage: logisticCostBearer ? (logisticCompanyPct ?? null) : null,
      });

      toast.success(`Vendor Coordinator Review completed for MR #${mr.id}! PO creation is now unblocked.`);
      onOpenChange(false);
      if (onSuccess) onSuccess();
    } catch (error: any) {
      console.error("Vendor Coordinator Review error:", error);
      toast.error(error?.message || "Failed to submit Vendor Coordinator Review.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!mr) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="p-6 pb-4 bg-gradient-to-r from-rose-50 via-pink-50 to-white dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border-b">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-rose-600 text-white flex items-center justify-center font-bold shadow-sm">
                VC
              </div>
              <div>
                <DialogTitle className="text-xl font-bold flex items-center gap-2 text-rose-950 dark:text-rose-100">
                  Vendor Coordinator Review — MR #{mr.id}
                  {isJobWork && (
                    <Badge variant="outline" className="bg-amber-100 text-amber-900 border-amber-300 font-semibold">
                      Job Work PR
                    </Badge>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Vendor: <span className="font-semibold text-foreground">{mr.vendor_name || `Vendor #${mr.vendor_code}`}</span> |
                  PO Total: <span className="font-semibold text-foreground">₹{totalPOAmount.toLocaleString("en-IN")}</span>
                </DialogDescription>
              </div>
            </div>

            {mr.vendor_coordinator_review_date ? (
              <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 py-1 px-3">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Reviewed on {format(new Date(mr.vendor_coordinator_review_date), "dd MMM yyyy")}
              </Badge>
            ) : (
              <Badge variant="outline" className="border-amber-400 text-amber-800 bg-amber-50 gap-1.5 py-1 px-3">
                <Clock className="h-3.5 w-3.5 animate-spin" />
                Review Pending
              </Badge>
            )}
          </div>
        </DialogHeader>

        {/* Vendor Coordinator Assignment Row */}
        <div className="px-6 py-3 bg-rose-50/70 dark:bg-slate-900/40 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-full bg-rose-200 dark:bg-rose-900/60 flex items-center justify-center text-rose-800 dark:text-rose-200 font-bold text-xs">
              VC
            </div>
            <div>
              <div className="text-xs font-semibold text-rose-950 dark:text-rose-100 flex items-center gap-1.5">
                Vendor Coordinator <span className="text-rose-600 font-bold">*</span>
                {selectedCoordinator ? (
                  <Badge className="bg-emerald-600 text-white text-[9px] py-0 px-1.5 font-normal">Assigned</Badge>
                ) : (
                  <Badge variant="outline" className="border-rose-400 text-rose-700 bg-rose-100/60 text-[9px] py-0 px-1.5 font-medium animate-pulse">Required</Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Responsible follow-up executive for vendor communication and delivery timelines.
              </p>
            </div>
          </div>
          <div className="w-full sm:w-80">
            <Combobox
              options={usersList.map((u: any) => ({
                label: u.name && u.name !== "null" ? `${u.name} (${u.email})` : u.email,
                value: String(u.id),
              }))}
              value={selectedCoordinator}
              onChange={(val) => setSelectedCoordinator(val)}
              placeholder="Select Vendor Coordinator (by name/email)..."
            />
          </div>
        </div>

        {/* Tabs Container */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
          <div className="px-6 border-b bg-muted/30">
            <TabsList className="bg-transparent h-12 p-0 gap-6">
              <TabsTrigger
                value="quality"
                className="data-[state=active]:border-b-2 data-[state=active]:border-rose-600 rounded-none bg-transparent px-2 font-medium flex items-center gap-2"
              >
                <ShieldCheck className="h-4 w-4" />
                Quality & Return Terms
              </TabsTrigger>
              <TabsTrigger
                value="delivery"
                className="data-[state=active]:border-b-2 data-[state=active]:border-rose-600 rounded-none bg-transparent px-2 font-medium flex items-center gap-2"
              >
                <Truck className="h-4 w-4" />
                Delivery Timeline (Grouped)
                <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0">
                  {deliveryGroups.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger
                value="payment"
                className="data-[state=active]:border-b-2 data-[state=active]:border-rose-600 rounded-none bg-transparent px-2 font-medium flex items-center gap-2"
              >
                <CreditCard className="h-4 w-4" />
                Payment Timeline (Post-paid)
                <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0">
                  {paymentRows.length}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* TAB 1: QUALITY & RETURN TERMS */}
            <TabsContent value="quality" className="mt-0 space-y-5">
              {/* Logistic Details Section (Image 1) */}
              <div className="space-y-4 p-4 border border-gray-200 dark:border-gray-800 rounded-lg bg-card shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Logistic Details</h3>
                    <p className="text-xs text-muted-foreground">Mode of transport and transport cost bearer</p>
                  </div>
                  {(logisticMode || logisticCostBearer) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setLogisticMode("");
                        setLogisticCostBearer("");
                        setLogisticVendorPct(undefined);
                        setLogisticCompanyPct(undefined);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
                  {/* Mode of Transport */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Mode of Transport</Label>
                    <Select
                      value={logisticMode || "none"}
                      onValueChange={(val) => {
                        const finalVal = val === "none" ? "" : val;
                        setLogisticMode(finalVal);
                        if (finalVal) setModeOfTransport(finalVal);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        <SelectItem value="Road">Road</SelectItem>
                        <SelectItem value="Rail">Rail</SelectItem>
                        <SelectItem value="Air">Air</SelectItem>
                        <SelectItem value="Sea">Sea</SelectItem>
                        <SelectItem value="Courier">Courier</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Transport Cost Bearer */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Transport Cost Bearer</Label>
                    <Select
                      value={logisticCostBearer || "none"}
                      onValueChange={(val) => {
                        if (val === "none" || !val) {
                          setLogisticCostBearer("");
                          setLogisticVendorPct(undefined);
                          setLogisticCompanyPct(undefined);
                        } else {
                          setLogisticCostBearer(val);
                          setTransportResponsibility(val as any);
                          if (val === "VENDOR") {
                            setLogisticVendorPct(100);
                            setLogisticCompanyPct(0);
                            setVendorTransportPct(100);
                            setCompanyTransportPct(0);
                          } else if (val === "COMPANY") {
                            setLogisticVendorPct(0);
                            setLogisticCompanyPct(100);
                            setVendorTransportPct(0);
                            setCompanyTransportPct(100);
                          } else if (val === "SPLIT") {
                            const v = logisticVendorPct !== undefined ? logisticVendorPct : 50;
                            const c = 100 - v;
                            setLogisticVendorPct(v);
                            setLogisticCompanyPct(c);
                            setVendorTransportPct(v);
                            setCompanyTransportPct(c);
                          }
                        }
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Who bears cost?" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        <SelectItem value="VENDOR">Vendor</SelectItem>
                        <SelectItem value="COMPANY">Company</SelectItem>
                        <SelectItem value="SPLIT">Split</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Vendor % */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Vendor %</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      placeholder="e.g. 50"
                      disabled={logisticCostBearer !== "SPLIT"}
                      value={logisticVendorPct !== undefined && logisticVendorPct !== null ? logisticVendorPct : ""}
                      onChange={(e) => {
                        const valStr = e.target.value;
                        const val = valStr === "" ? undefined : Number(valStr);
                        setLogisticVendorPct(val);
                        if (val !== undefined && !isNaN(val) && val >= 0 && val <= 100) {
                          const compVal = parseFloat((100 - val).toFixed(2));
                          setLogisticCompanyPct(compVal);
                          setVendorTransportPct(val);
                          setCompanyTransportPct(compVal);
                        }
                      }}
                    />
                  </div>

                  {/* Company % */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Company %</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      placeholder="e.g. 50"
                      disabled={logisticCostBearer !== "SPLIT"}
                      value={logisticCompanyPct !== undefined && logisticCompanyPct !== null ? logisticCompanyPct : ""}
                      onChange={(e) => {
                        const valStr = e.target.value;
                        const val = valStr === "" ? undefined : Number(valStr);
                        setLogisticCompanyPct(val);
                        if (val !== undefined && !isNaN(val) && val >= 0 && val <= 100) {
                          const venVal = parseFloat((100 - val).toFixed(2));
                          setLogisticVendorPct(venVal);
                          setVendorTransportPct(venVal);
                          setCompanyTransportPct(val);
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Quality Terms Toggle */}
              <div className="flex items-center justify-between p-4 rounded-lg border bg-rose-50/50 dark:bg-rose-950/20 border-rose-200">
                <div className="space-y-0.5">
                  <Label className="text-base font-semibold text-rose-950 dark:text-rose-100">
                    Require Quality & Return Terms for this PO?
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Enforces return, replacement, and transit risk parameters before vendor dispatches goods.
                  </p>
                </div>
                <Switch checked={applyQualityTerms} onCheckedChange={setApplyQualityTerms} />
              </div>

              {applyQualityTerms ? (
                <div className="space-y-5 p-5 border rounded-lg bg-card">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex items-center justify-between border p-3.5 rounded-lg">
                      <div>
                        <Label className="font-semibold text-sm">Return Allowed</Label>
                        <p className="text-xs text-muted-foreground">Accept rejection of sub-standard lots</p>
                      </div>
                      <Switch
                        checked={returnAllowed}
                        onCheckedChange={(c) => {
                          setReturnAllowed(c);
                          if (!c) setReplacementAllowed(false);
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between border p-3.5 rounded-lg">
                      <div>
                        <Label className="font-semibold text-sm">Replacement Allowed</Label>
                        <p className="text-xs text-muted-foreground">Vendor must replace defective pieces</p>
                      </div>
                      <Switch
                        checked={replacementAllowed}
                        disabled={!returnAllowed}
                        onCheckedChange={setReplacementAllowed}
                      />
                    </div>
                  </div>

                  {returnAllowed && replacementAllowed && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Replacement Window (Days)</Label>
                        <Input
                          type="number"
                          value={replacementDaysLimit ?? ""}
                          onChange={(e) => setReplacementDaysLimit(e.target.value ? Number(e.target.value) : undefined)}
                          placeholder="e.g. 7"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Fault Tolerance %</Label>
                        <div className="relative">
                          <Input
                            type="number"
                            value={faultTolerancePercentage ?? ""}
                            onChange={(e) => setFaultTolerancePercentage(e.target.value ? Number(e.target.value) : undefined)}
                            placeholder="e.g. 2"
                            className="pr-7"
                          />
                          <span className="absolute right-2.5 top-2.5 text-xs text-muted-foreground">%</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Mode of Transportation</Label>
                        <Select value={modeOfTransport} onValueChange={setModeOfTransport}>
                          <SelectTrigger>
                            <SelectValue placeholder="Select mode" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Road">Road</SelectItem>
                            <SelectItem value="Air">Air</SelectItem>
                            <SelectItem value="Train">Train</SelectItem>
                            <SelectItem value="Courier">Courier</SelectItem>
                            <SelectItem value="Local Delivery">Local Delivery</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5 md:col-span-3">
                        <Label className="text-xs font-semibold">Return Transport Cost Responsibility</Label>
                        <Select
                          value={transportResponsibility}
                          onValueChange={(v: "VENDOR" | "COMPANY" | "SPLIT") => setTransportResponsibility(v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="VENDOR">100% Vendor</SelectItem>
                            <SelectItem value="COMPANY">100% Company</SelectItem>
                            <SelectItem value="SPLIT">Custom Split %</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {transportResponsibility === "SPLIT" && (
                        <div className="grid grid-cols-2 gap-4 md:col-span-3 p-3 bg-muted/40 rounded-lg border border-dashed">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Vendor Share %</Label>
                            <Input
                              type="number"
                              value={vendorTransportPct ?? ""}
                              onChange={(e) => {
                                const val = e.target.value ? Math.min(100, Math.max(0, Number(e.target.value))) : undefined;
                                setVendorTransportPct(val);
                                if (val !== undefined) setCompanyTransportPct(100 - val);
                              }}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Company Share %</Label>
                            <Input
                              type="number"
                              value={companyTransportPct ?? ""}
                              onChange={(e) => {
                                const val = e.target.value ? Math.min(100, Math.max(0, Number(e.target.value))) : undefined;
                                setCompanyTransportPct(val);
                                if (val !== undefined) setVendorTransportPct(100 - val);
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-6 text-center border rounded-lg bg-muted/20 text-muted-foreground text-sm">
                  Quality terms are switched off for this PO Requisition.
                </div>
              )}
            </TabsContent>

            {/* TAB 2: DELIVERY TIMELINE (GROUPED BY PARTS) */}
            <TabsContent value="delivery" className="mt-0 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-foreground">
                    Delivery Parts & Grouped SKUs
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Default labels are formatted as <code className="bg-muted px-1.5 py-0.5 rounded text-rose-600 font-bold">{mr.id}/delivery 1</code>.
                    All SKUs under the same label share the scheduled delivery date.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddDeliveryGroup}
                  className="gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50"
                >
                  <Plus className="h-4 w-4" />
                  Add Delivery Part
                </Button>
              </div>

              {/* Delivery Groups List */}
              <div className="space-y-4">
                {deliveryGroups.map((group, gIdx) => (
                  <div key={group.id} className="border rounded-lg bg-card overflow-hidden shadow-sm">
                    {/* Part Header */}
                    <div className="p-3.5 bg-rose-50/70 dark:bg-rose-950/30 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge className="bg-rose-600 text-white font-mono text-xs">
                          Part #{gIdx + 1}
                        </Badge>
                        <Input
                          value={group.label}
                          onChange={(e) => {
                            const newLabel = e.target.value;
                            const oldLabel = group.label;
                            setDeliveryGroups((prev) =>
                              prev.map((g) => (g.id === group.id ? { ...g, label: newLabel } : g))
                            );
                            setPaymentRows((prev) =>
                              prev.map((pr) =>
                                pr.linkedDeliveryLabel === oldLabel
                                  ? { ...pr, linkedDeliveryLabel: newLabel }
                                  : pr
                              )
                            );
                          }}
                          className="h-8 w-48 text-xs font-bold bg-white dark:bg-slate-900 border-rose-300"
                          placeholder={`${mr.id}/delivery ${gIdx + 1}`}
                        />
                        <Badge
                          variant="outline"
                          className="text-xs bg-white/90 dark:bg-slate-900 border-rose-300 text-rose-950 dark:text-rose-100 font-bold"
                        >
                          Part Value: ₹{calculateDeliveryGroupAmount(group, candidateSkus).toLocaleString("en-IN")}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <Label className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                            Delivery Date:
                          </Label>
                          <DatePicker
                            value={group.date}
                            onChange={(d) => {
                              if (d && isValid(d)) {
                                handleDeliveryGroupDateChange(group.id, format(d, "yyyy-MM-dd"));
                              }
                            }}
                            className="h-8 w-36 text-xs bg-white dark:bg-slate-900"
                          />
                        </div>

                        {deliveryGroups.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveDeliveryGroup(group.id)}
                            className="h-8 w-8 text-rose-600 hover:text-rose-800 hover:bg-rose-100"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Part Items Table */}
                    <div className="p-4 space-y-3">
                      {group.items.length === 0 ? (
                        <div className="text-center py-4 text-xs text-muted-foreground border border-dashed rounded-md">
                          No SKUs added to this delivery part yet. Select a SKU below to assign quantity.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b text-muted-foreground font-medium text-left">
                                <th className="pb-2">SKU Code</th>
                                <th className="pb-2">PO Rate</th>
                                <th className="pb-2">Quantity</th>
                                <th className="pb-2 text-right">Amount (₹)</th>
                                <th className="pb-2 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {group.items.map((it) => {
                                const skuMeta = candidateSkus.find(
                                  (s) => s.skuid === it.skuid || s.sku === it.sku
                                );
                                const rate = Number(skuMeta?.rate) || 0;
                                const tax = Number(skuMeta?.tax) || 0;
                                const beforeTax = Math.round(rate * (Number(it.quantity) || 0) * 100) / 100;
                                const afterTax = Math.round((1 + tax / 100) * beforeTax * 100) / 100;

                                return (
                                  <tr key={it.skuid} className="hover:bg-muted/30">
                                    <td className="py-2.5 font-medium flex items-center gap-2">
                                      <Package className="h-3.5 w-3.5 text-muted-foreground" />
                                      <span>{it.sku}</span>
                                      {isJobWork && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0">
                                          Job Work
                                        </Badge>
                                      )}
                                    </td>
                                    <td className="py-2.5 text-muted-foreground">
                                      ₹{rate.toLocaleString("en-IN")}
                                      {tax > 0 && (
                                        <span className="text-[10px] ml-1 text-slate-500">
                                          (+{tax}% GST)
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2.5">
                                      <Input
                                        type="number"
                                        value={it.quantity}
                                        onChange={(e) =>
                                          handleItemQuantityChange(
                                            group.id,
                                            it.skuid,
                                            Number(e.target.value) || 0
                                          )
                                        }
                                        className="h-7 w-28 text-xs font-semibold"
                                        min="0"
                                      />
                                    </td>
                                    <td className="py-2.5 text-right font-semibold text-slate-800 dark:text-slate-200">
                                      ₹{afterTax.toLocaleString("en-IN")}
                                    </td>
                                    <td className="py-2.5 text-right">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleRemoveItemFromGroup(group.id, it.skuid)}
                                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Add SKU selector */}
                      <div className="pt-2 flex items-center gap-2">
                        {loadingSkus ? (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground py-1">
                            <Clock className="h-3.5 w-3.5 animate-spin" />
                            Loading candidate SKUs...
                          </div>
                        ) : candidateSkus.length === 0 ? (
                          <div className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded border border-amber-200">
                            No candidate SKUs found for this MR.
                          </div>
                        ) : (
                          <Select
                            value={selectedSkuToAdd[group.id] || ""}
                            onValueChange={(val) => {
                              if (val) {
                                handleAddItemToGroup(group.id, Number(val));
                                setSelectedSkuToAdd((prev) => ({ ...prev, [group.id]: "" }));
                              }
                            }}
                          >
                            <SelectTrigger className="h-8 text-xs w-80 bg-background border-dashed border-rose-300 hover:border-rose-500 font-medium text-rose-700">
                              <SelectValue placeholder="+ Add SKU to this delivery part..." />
                            </SelectTrigger>
                            <SelectContent className="max-h-60">
                              {candidateSkus.map((sku, sIdx) => {
                                const isAlreadyInGroup = group.items.some((it) => it.skuid === sku.skuid);
                                const scheduledQty = deliveryGroups.reduce((acc, g) => {
                                  const m = g.items.find((it) => it.skuid === sku.skuid);
                                  return acc + (m ? Number(m.quantity) || 0 : 0);
                                }, 0);
                                const total = Number(sku.qty) || 0;
                                const remaining = Math.max(0, total - scheduledQty);
                                const rate = Number(sku.rate) || 0;
                                return (
                                  <SelectItem
                                    key={`${sku.skuid}-${sku.process_type || ""}-${sIdx}`}
                                    value={String(sku.skuid)}
                                    disabled={isAlreadyInGroup}
                                  >
                                    {sku.sku} {sku.process_type ? `(${sku.process_type})` : ""} — Rate: ₹{rate.toLocaleString("en-IN")} | Total: {total} {isAlreadyInGroup ? "(Added)" : remaining > 0 ? `(${remaining} rem)` : "(0 rem)"}
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Quantity & Value Summary Card */}
              <div className="p-3.5 rounded-lg border bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="font-medium text-muted-foreground">
                    Required PO Quantity: <strong>{totalPOQty.toLocaleString()} units</strong>
                  </span>
                  <span className="font-medium text-muted-foreground">
                    PO Total Value: <strong>₹{totalPOAmount.toLocaleString("en-IN")}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-4 flex-wrap">
                  <span className={`font-semibold ${Math.abs(totalScheduledQty - totalPOQty) < 0.01 ? "text-emerald-700" : "text-amber-700"}`}>
                    Scheduled Qty: {totalScheduledQty.toLocaleString()} units
                    {Math.abs(totalScheduledQty - totalPOQty) > 0.01 && (
                      <span className="ml-1 text-[11px]">({(totalScheduledQty - totalPOQty > 0 ? "+" : "") + (totalScheduledQty - totalPOQty).toLocaleString()} diff)</span>
                    )}
                  </span>
                  <span className={`font-semibold ${Math.abs(totalScheduledDeliveryValue - totalPOAmount) < 1 ? "text-emerald-700" : "text-amber-700"}`}>
                    Delivery Value: ₹{totalScheduledDeliveryValue.toLocaleString("en-IN")}
                    {Math.abs(totalScheduledDeliveryValue - totalPOAmount) >= 1 && (
                      <span className="ml-1 text-[11px]">
                        (Diff: ₹{(totalScheduledDeliveryValue - totalPOAmount).toLocaleString("en-IN")})
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </TabsContent>

            {/* TAB 3: PAYMENT TIMELINE (POST-PAID AUTO-CALCULATOR) */}
            <TabsContent value="payment" className="mt-0 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-foreground">
                    Payment Timeline & Post-paid Milestones
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    When Post-paid is selected, choose the Delivery Part and Credit Days (presets or custom). Milestone amounts auto-calculate from linked delivery SKUs and PO rates!
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {deliveryGroups.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleAutoGenerateMilestonesFromDeliveryGroups}
                      className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50 text-xs font-semibold"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Auto-fill from Delivery Parts ({deliveryGroups.length})
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddPaymentRow}
                    className="gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" />
                    Add Milestone
                  </Button>
                </div>
              </div>

              {/* Payment Rows */}
              <div className="space-y-3">
                {paymentRows.map((row, rIdx) => {
                  const linkedGroup = deliveryGroups.find((g) => g.label === row.linkedDeliveryLabel);
                  const linkedPartAmount = linkedGroup ? calculateDeliveryGroupAmount(linkedGroup, candidateSkus) : 0;
                  const linkedPartQty = linkedGroup?.items?.reduce((s, it) => s + (Number(it.quantity) || 0), 0) || 0;
                  const isMatchingDelivery =
                    row.paymentType === "postpaid" &&
                    Boolean(linkedGroup) &&
                    Math.abs((Number(row.amount) || 0) - linkedPartAmount) < 0.01;

                  return (
                    <div key={row.id} className="p-4 border rounded-lg bg-card space-y-3 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3">
                        <div className="flex items-center gap-2">
                          <Badge className="bg-slate-700 text-white font-mono text-xs">
                            Milestone #{rIdx + 1}
                          </Badge>
                          <Input
                            value={row.label}
                            onChange={(e) =>
                              setPaymentRows((prev) =>
                                prev.map((r) => (r.id === row.id ? { ...r, label: e.target.value } : r))
                              )
                            }
                            className="h-8 w-44 text-xs font-semibold"
                            placeholder={`Payment ${rIdx + 1}`}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <Label className="text-xs font-semibold">Terms Type:</Label>
                          <Select
                            value={row.paymentType}
                            onValueChange={(val: any) =>
                              setPaymentRows((prev) =>
                                prev.map((r) => {
                                  if (r.id !== row.id) return r;
                                  let newLabel = r.label;
                                  if (val === "advance") {
                                    newLabel = "Advance";
                                  } else if (r.label === "Advance") {
                                    newLabel = val === "immediate" ? "Immediate" : `Payment ${rIdx + 1}`;
                                  }

                                  let newAmt = r.amount;
                                  let newDate = r.paymentDate;
                                  const linkedPart = r.linkedDeliveryLabel || deliveryGroups[0]?.label;
                                  const creditDaysVal = r.creditDays ?? 30;

                                  if (val === "postpaid") {
                                    const matchedG = deliveryGroups.find((g) => g.label === linkedPart);
                                    if (matchedG) {
                                      newAmt = calculateDeliveryGroupAmount(matchedG, candidateSkus);
                                      if (matchedG.date) {
                                        try {
                                          newDate = format(
                                            addDays(parseISO(matchedG.date), creditDaysVal),
                                            "yyyy-MM-dd"
                                          );
                                        } catch {}
                                      }
                                    }
                                  }

                                  return {
                                    ...r,
                                    paymentType: val,
                                    label: newLabel,
                                    amount: newAmt,
                                    paymentDate: newDate,
                                    linkedDeliveryLabel: linkedPart,
                                    creditDays: creditDaysVal,
                                  };
                                })
                              )
                            }
                          >
                            <SelectTrigger className="h-8 w-36 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="postpaid">Post-paid (Days)</SelectItem>
                              <SelectItem value="advance">Advance</SelectItem>
                              <SelectItem value="immediate">Immediate</SelectItem>
                              <SelectItem value="custom">Custom Date</SelectItem>
                            </SelectContent>
                          </Select>

                          {paymentRows.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemovePaymentRow(row.id)}
                              className="h-8 w-8 text-rose-600 hover:text-rose-800"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                        {/* Linked Delivery Part (if Post-paid) */}
                        {row.paymentType === "postpaid" ? (
                          <>
                            <div className="space-y-1.5">
                              <Label className="text-xs font-semibold text-rose-950 dark:text-rose-200">
                                Linked Delivery Part
                              </Label>
                              <Select
                                value={row.linkedDeliveryLabel || deliveryGroups[0]?.label}
                                onValueChange={(val) => handleLinkedDeliveryLabelChange(row.id, val)}
                              >
                                <SelectTrigger className="h-9 text-xs">
                                  <SelectValue placeholder="Select delivery part" />
                                </SelectTrigger>
                                <SelectContent>
                                  {deliveryGroups.map((g) => {
                                    const gAmt = calculateDeliveryGroupAmount(g, candidateSkus);
                                    return (
                                      <SelectItem key={g.id} value={g.label}>
                                        {g.label} ({g.date}) — ₹{gAmt.toLocaleString("en-IN")}
                                      </SelectItem>
                                    );
                                  })}
                                </SelectContent>
                              </Select>
                            </div>

                            {/* Credit Days buttons: presets & custom days option */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold text-rose-950 dark:text-rose-200">
                                  Credit Days:
                                </Label>
                                {row.creditDays !== undefined && (
                                  <span className="text-[10px] font-semibold text-rose-600">
                                    +{row.creditDays} {row.creditDays === 1 ? "day" : "days"} from delivery
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {[0, 7, 15, 30, 60, 90].map((days) => {
                                  const isSelected = row.creditDays === days;
                                  return (
                                    <Button
                                      key={days}
                                      type="button"
                                      variant={isSelected ? "default" : "outline"}
                                      size="sm"
                                      onClick={() => handleCreditDaysChange(row.id, days)}
                                      className={`h-7 px-2.5 text-xs font-bold transition-all ${
                                        isSelected
                                          ? "bg-rose-600 hover:bg-rose-700 text-white shadow-sm"
                                          : "hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300"
                                      }`}
                                    >
                                      {days}d
                                    </Button>
                                  );
                                })}

                                {/* Custom Days input */}
                                <div className="flex items-center gap-1">
                                  <Input
                                    type="number"
                                    min="0"
                                    max="365"
                                    placeholder="Custom"
                                    value={
                                      row.creditDays !== undefined &&
                                      ![0, 7, 15, 30, 60, 90].includes(row.creditDays)
                                        ? row.creditDays
                                        : ""
                                    }
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      if (raw === "") {
                                        handleCreditDaysChange(row.id, 0);
                                      } else {
                                        const num = parseInt(raw, 10);
                                        if (!isNaN(num) && num >= 0) {
                                          handleCreditDaysChange(row.id, num);
                                        }
                                      }
                                    }}
                                    className={`h-7 w-20 text-xs px-2 font-semibold ${
                                      row.creditDays !== undefined &&
                                      ![0, 7, 15, 30, 60, 90].includes(row.creditDays)
                                        ? "border-rose-600 ring-2 ring-rose-500/30 bg-rose-50/50 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100 font-bold"
                                        : "border-input"
                                    }`}
                                  />
                                  <span className="text-[11px] text-muted-foreground font-medium">days</span>
                                </div>
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="space-y-1.5 md:col-span-2">
                            <Label className="text-xs font-semibold text-muted-foreground">Terms Description</Label>
                            <p className="text-xs text-muted-foreground pt-1">
                              {row.paymentType === "advance"
                                ? "Upfront payment required prior to manufacturing/dispatch."
                                : row.paymentType === "immediate"
                                ? "Immediate payment due on delivery acceptance."
                                : "Manual custom due date."}
                            </p>
                          </div>
                        )}

                        {/* Computed / Chosen Payment Date */}
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold flex items-center justify-between">
                            <span>Payment Date</span>
                            {row.paymentType === "postpaid" && (
                              <span className="text-[10px] text-rose-600 font-bold uppercase tracking-wider">
                                Auto-calculated
                              </span>
                            )}
                          </Label>
                          <DatePicker
                            value={row.paymentDate}
                            onChange={(d) => {
                              if (d && isValid(d)) {
                                const dStr = format(d, "yyyy-MM-dd");
                                setPaymentRows((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, paymentDate: dStr } : r))
                                );
                              }
                            }}
                            className="h-9 text-xs"
                          />
                        </div>

                        {/* Amount */}
                        <div className="space-y-1.5 md:col-span-3 pt-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Label className="text-xs font-semibold">Payment Amount (₹)</Label>
                              {row.paymentType === "postpaid" && linkedGroup && (
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-medium gap-1 ${
                                    isMatchingDelivery
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                                      : "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300"
                                  }`}
                                >
                                  {isMatchingDelivery ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                      Auto-calculated from {linkedGroup.label} (₹{linkedPartAmount.toLocaleString("en-IN")})
                                    </>
                                  ) : (
                                    <>
                                      Delivery Part Value: ₹{linkedPartAmount.toLocaleString("en-IN")} ({linkedPartQty.toLocaleString()} units)
                                    </>
                                  )}
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {row.paymentType === "postpaid" && linkedGroup && !isMatchingDelivery && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setPaymentRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id ? { ...r, amount: linkedPartAmount } : r
                                      )
                                    );
                                    toast.success(
                                      `Set amount to ₹${linkedPartAmount.toLocaleString("en-IN")} from ${linkedGroup.label}`
                                    );
                                  }}
                                  className="h-6 px-2 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 border border-rose-200"
                                >
                                  Apply Part Value (₹{linkedPartAmount.toLocaleString("en-IN")})
                                </Button>
                              )}
                              <span className="text-[11px] text-muted-foreground">
                                {((Number(row.amount) / (totalPOAmount || 1)) * 100).toFixed(1)}% of total PO
                              </span>
                            </div>
                          </div>
                          <Input
                            type="number"
                            value={row.amount}
                            onChange={(e) =>
                              setPaymentRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, amount: Number(e.target.value) || 0 } : r
                                )
                              )
                            }
                            className="h-9 text-xs font-semibold"
                            min="0"
                            step="0.01"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total Balance Check */}
              <div
                className={`p-4 rounded-lg border flex items-center justify-between text-xs ${
                  paymentDiff <= 1
                    ? "bg-emerald-50/70 border-emerald-300 text-emerald-950 dark:bg-emerald-950/20"
                    : "bg-amber-50/70 border-amber-300 text-amber-950 dark:bg-amber-950/20"
                }`}
              >
                <div className="flex items-center gap-2">
                  {paymentDiff <= 1 ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                  )}
                  <span className="font-medium">
                    Total Scheduled: <strong>₹{totalScheduledPayment.toLocaleString("en-IN")}</strong> of ₹{totalPOAmount.toLocaleString("en-IN")}
                  </span>
                </div>
                <div>
                  {paymentDiff <= 1 ? (
                    <Badge className="bg-emerald-600 text-white">Balanced 100%</Badge>
                  ) : (
                    <Badge variant="outline" className="border-amber-400 text-amber-800 bg-amber-100">
                      Remaining Difference: ₹{paymentDiff.toLocaleString("en-IN")}
                    </Badge>
                  )}
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>

        {/* Footer */}
        <DialogFooter className="p-4 border-t bg-muted/20 flex items-center justify-between sm:justify-between">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              onClick={handleSubmitReview}
              disabled={submitting || loadingSkus}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold gap-1.5"
            >
              {submitting ? (
                <>
                  <Clock className="h-4 w-4 animate-spin" />
                  Submitting Review...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Complete Vendor Coordinator Review
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
