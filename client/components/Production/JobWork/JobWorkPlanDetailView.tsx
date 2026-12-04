"use client";

import React, { useState, useMemo, useCallback, useRef, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Briefcase,
  Calendar,
  Clock,
  Package,
  Building,
  FileText,
  Search,
  Edit3,
  Layers,
  Boxes,
  CheckCircle2,
  AlertTriangle,
  RefreshCcw,
  ShieldCheck,
  RotateCcw,
  ChevronRight,
  Save,
  Zap,
  IndianRupee,
  Truck,
  FileCheck,
  ClipboardCheck,
  Receipt,
  PackageCheck,
  AlertCircle,
  ExternalLink,
  ArrowRight,
  ArrowUpRight,
  CheckCircle,
  ScanBarcode,
  History,
  Loader2,
  Download,
  ChevronDown,
  Trash2,
  ZoomIn,
  Eye,
  Lock,
  Unlock,
  Mail,
} from "lucide-react";
import { CachedImage } from "@/components/ui/cached-image";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  JobWorkPlanResponse,
  JobWorkPlanItemResponse,
  MaterialAllocationItem,
  MaterialIssueRecord,
  MaterialIssueUpsert,
  InwardGateEntry,
  JobWorkGateReceiptItem,
  JobWorkPlanService,
} from "@/middleware/services/procurement/JobWorkPlanService";
import { GateEntryPointService } from "@/middleware/services/procurement/gateEntrypoint";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import CreateJobWorkForm, { JobWorkItem } from "./CreateJobWorkForm";
import { cn } from "@/lib/utils";

interface JobWorkPlanDetailViewProps {
  plan: JobWorkPlanResponse;
  materials?: MaterialAllocationItem[];
  issueRecords?: MaterialIssueRecord[];
  inwardGateEntries?: InwardGateEntry[];
  products: any[];
  vendors: any[];
  isLoadingProducts?: boolean;
  isLoadingVendors?: boolean;
  isLoadingMaterials?: boolean;
  isLoadingInward?: boolean;
  onRefresh: () => void;
  onIssuesSaved?: () => void;
}

// ── helpers ────────────────────────────────────────────────────
function fmtQty(n: number) {
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/**
 * Returns location-specific team persona labels for a given plan location.
 * Ahmedabad → Prahlad/Abhishek/Bhuvi/Preksha
 * Delhi     → Pankaj/Veerendra/Bhaskar/Veerendra
 */
function getLocationConfig(location?: string | null) {
  const isDelhi = location && location.toLowerCase().includes("delhi");
  if (isDelhi) {
    return {
      locationLabel: "Delhi",
      materialsPersons: "Pankaj",
      returnsPersons: "Pankaj",
      invoicePerson: "Veerendra",
      inwardPerson: "Veerendra",
      productionPerson: "Bhaskar",
      oversightPerson: "Veerendra",
    };
  }
  return {
    locationLabel: "Ahmedabad",
    materialsPersons: "Prahlad",
    returnsPersons: "Prahlad",
    invoicePerson: "Abhishek",
    inwardPerson: "Prahlad",
    productionPerson: "Bhuvi",
    oversightPerson: "Preksha",
  };
}

// ── Image Preview Dialog Component ─────────────────────────────
interface ImagePreviewItem {
  url: string;
  title: string;
  sku?: string;
  uom?: string;
  stock?: number;
  targetQty?: number;
}

function ProductImagePreviewDialog({
  item,
  onClose,
}: {
  item: ImagePreviewItem | null;
  onClose: () => void;
}) {
  if (!item) return null;
  return (
    <Dialog open={!!item} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md p-0 overflow-hidden rounded-[2rem] border-slate-200 shadow-2xl bg-white">
        <DialogHeader className="p-5 pb-3 bg-slate-900 text-white">
          <DialogTitle className="text-base font-black uppercase tracking-tight flex items-center justify-between">
            <span className="truncate pr-3">{item.title}</span>
            {item.sku && (
              <span className="text-[10px] font-mono font-bold bg-indigo-600 text-white px-2.5 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                {item.sku}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="p-4 bg-slate-50 flex items-center justify-center min-h-[300px] max-h-[460px] overflow-hidden">
          <CachedImage
            src={item.url}
            alt={item.title}
            className="max-h-[420px] w-auto max-w-full object-contain rounded-xl shadow-xs"
            skeletonClassName="h-64 w-64 rounded-xl"
          />
        </div>

        <div className="p-4 bg-white border-t border-slate-100 flex items-center justify-between text-xs">
          <div className="flex items-center gap-3 text-slate-600 font-medium">
            {item.targetQty !== undefined && (
              <span>
                Target: <strong className="text-slate-900">{fmtQty(item.targetQty)} {item.uom || "Units"}</strong>
              </span>
            )}
            {item.stock !== undefined && (
              <span>
                Stock: <strong className={item.stock > 0 ? "text-emerald-600" : "text-rose-500"}>{fmtQty(item.stock)}</strong>
              </span>
            )}
          </div>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 hover:text-indigo-700 font-bold flex items-center gap-1 text-[11px] uppercase tracking-wider"
          >
            <span>Full Image</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Material Issue Allocator ────────────────────────────────────
interface IssueAllocatorProps {
  plan: JobWorkPlanResponse;
  materials: MaterialAllocationItem[];
  issueRecords: MaterialIssueRecord[];
  inwardGateEntries?: InwardGateEntry[];
  products?: any[];
  isLoading: boolean;
  onSaved: () => void;
  onNavigateToInward?: () => void;
}

type LocalIssueMap = Record<
  string, // `${plan_item_id}__${component_sku}`
  {
    plan_item_id: number;
    component_sku: string;
    bom_target_qty: number;
    issued_qty: number | "";
    extra_issued_qty: number | "";
    tally_voucher_no: string;
    tally_return_voucher_no: string;
    returned_qty: number | "";
    consumption_qty?: number;
  }
>;

function MaterialIssueAllocator({
  plan,
  materials,
  issueRecords,
  inwardGateEntries = [],
  products = [],
  isLoading,
  onSaved,
  onNavigateToInward,
}: IssueAllocatorProps) {
  const [selectedItemId, setSelectedItemId] = useState<number | null>(
    plan.items[0]?.id ?? null
  );
  const [skuSearch, setSkuSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isFinalIssuing, setIsFinalIssuing] = useState(false);
  const [showInwardModal, setShowInwardModal] = useState(false);
  const [previewImage, setPreviewImage] = useState<ImagePreviewItem | null>(null);

  // Fast product lookup map by SKU (lowercased)
  const productMap = useMemo(() => {
    const map = new Map<string, any>();
    if (Array.isArray(products)) {
      products.forEach((p) => {
        if (p?.sku) {
          map.set(p.sku.toLowerCase().trim(), p);
        }
      });
    }
    return map;
  }, [products]);

  // Delete Component from BOM modal state
  const [componentToDelete, setComponentToDelete] = useState<{
    sku: string;
    name: string;
    planItemId: number;
    skuCode: string;
  } | null>(null);
  const [isDeletingComponent, setIsDeletingComponent] = useState(false);

  const handleConfirmDeleteComponent = async () => {
    if (!componentToDelete) return;
    setIsDeletingComponent(true);
    try {
      const res = await JobWorkPlanService.deletePlanComponent(
        plan.id,
        componentToDelete.planItemId,
        componentToDelete.sku,
        false
      );
      toast.success(res.message || `Component ${componentToDelete.sku} removed from Job Work Plan ✓`);
      setComponentToDelete(null);
      setLocalEdits((prev) => {
        const next = { ...prev };
        delete next[`${componentToDelete.planItemId}__${componentToDelete.sku}`];
        return next;
      });
      onSaved();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove component from Job Work Plan");
    } finally {
      setIsDeletingComponent(false);
    }
  };

  // 🚀 Barcode scanner state
  const [barcode, setBarcode] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const scannerRef = useRef<HTMLInputElement>(null);

  // Auto-focus scanner on mount and when selected SKU changes
  useEffect(() => {
    scannerRef.current?.focus();
  }, [selectedItemId]);

  // Build a lookup: issue key → record
  const issueMap = useMemo(() => {
    const map: Record<string, MaterialIssueRecord> = {};
    issueRecords.forEach((r) => {
      map[`${r.plan_item_id}__${r.component_sku}`] = r;
    });
    return map;
  }, [issueRecords]);

  // Local edits state (mirrors persisted data + local changes)
  const [localEdits, setLocalEdits] = useState<LocalIssueMap>({});

  const getLocalOrServer = useCallback(
    (planItemId: number, componentSku: string, bomTargetQty: number) => {
      const key = `${planItemId}__${componentSku}`;
      if (localEdits[key]) return localEdits[key];
      const server = issueMap[key];
      return {
        plan_item_id: planItemId,
        component_sku: componentSku,
        bom_target_qty: bomTargetQty,
        issued_qty:
          server?.issued_qty !== undefined && server?.issued_qty !== null
            ? server.issued_qty
            : "",
        extra_issued_qty:
          server?.extra_issued_qty !== undefined && server?.extra_issued_qty !== null
            ? server.extra_issued_qty
            : "",
        tally_voucher_no: server?.tally_voucher_no ?? "",
        tally_return_voucher_no: server?.tally_return_voucher_no ?? "",
        returned_qty:
          server?.returned_qty !== undefined && server?.returned_qty !== null
            ? server.returned_qty
            : "",
        consumption_qty: server?.consumption_qty ?? 0,
      };
    },
    [localEdits, issueMap]
  );

  const updateLocal = (
    planItemId: number,
    componentSku: string,
    bomTargetQty: number,
    field:
      | "issued_qty"
      | "extra_issued_qty"
      | "tally_voucher_no"
      | "tally_return_voucher_no"
      | "returned_qty",
    value: any
  ) => {
    const key = `${planItemId}__${componentSku}`;
    const existing = getLocalOrServer(planItemId, componentSku, bomTargetQty);
    setLocalEdits((prev) => ({
      ...prev,
      [key]: { ...existing, [field]: value } as LocalIssueMap[string],
    }));
  };

  // BOM components for the selected item
  const selectedItem = plan.items.find((i) => i.id === selectedItemId);
  const isItemFinalIssued = selectedItem?.material_issue_status === "Final Issued";
  const isSelectedItemReturnsConfirmed = Boolean(selectedItem?.is_returns_confirmed);

  // Get BOM materials relevant to the selected item's sku_id
  const selectedItemMaterials = useMemo(() => {
    if (!selectedItem) return [];
    return materials.flatMap((mat) => {
      const alloc = mat.allocations.find((a) => a.sku_id === selectedItem.sku_id);
      if (!alloc) return [];
      return [{ ...mat, required_qty_for_item: alloc.required_qty }];
    });
  }, [materials, selectedItem]);

  // Handle barcode scanning to issue material
  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawVal = barcode.trim();
    if (!rawVal) return;

    const scannedUpper = rawVal.toUpperCase();
    setIsScanning(true);

    try {
      if (!selectedItemId) {
        toast.error("Please select a SKU first");
        return;
      }

      if (isItemFinalIssued) {
        toast.error(`SKU ${selectedItem?.sku_code} is already Final Issued. Cannot scan more materials.`);
        setBarcode("");
        return;
      }

      // Check if scanned value matches a component material in the active SKU
      const matched = selectedItemMaterials.find(
        (m) =>
          m.component_sku.toUpperCase() === scannedUpper ||
          (m.component_name && m.component_name.toUpperCase() === scannedUpper) ||
          String(m.component_id) === rawVal
      );

      if (matched) {
        const currentLocal = getLocalOrServer(
          selectedItemId,
          matched.component_sku,
          matched.required_qty_for_item
        );
        const currentIssued =
          typeof currentLocal.issued_qty === "number"
            ? currentLocal.issued_qty
            : Number(currentLocal.issued_qty) || 0;
        const nextIssued = currentIssued + (matched.unit_bom_qty || 1);
        updateLocal(
          selectedItemId,
          matched.component_sku,
          matched.required_qty_for_item,
          "issued_qty",
          nextIssued
        );
        toast.success(`Scanned ${matched.component_sku} ✓`, {
          description: `Issued qty increased to ${fmtQty(nextIssued)} ${matched.uom}`,
        });
        setBarcode("");
      } else {
        // Search across other plan items
        let foundInOtherSku: { planItem: any; mat: any } | null = null;
        for (const item of plan.items) {
          if (item.id === selectedItemId) continue;
          const otherMats = materials.flatMap((mat) => {
            const alloc = mat.allocations.find((a) => a.sku_id === item.sku_id);
            if (!alloc) return [];
            return [{ ...mat, required_qty_for_item: alloc.required_qty }];
          });
          const matchInOther = otherMats.find(
            (m) =>
              m.component_sku.toUpperCase() === scannedUpper ||
              (m.component_name && m.component_name.toUpperCase() === scannedUpper) ||
              String(m.component_id) === rawVal
          );
          if (matchInOther) {
            foundInOtherSku = { planItem: item, mat: matchInOther };
            break;
          }
        }

        if (foundInOtherSku) {
          if (foundInOtherSku.planItem.material_issue_status === "Final Issued") {
            toast.error(`SKU ${foundInOtherSku.planItem.sku_code} is already Final Issued.`);
            setBarcode("");
            return;
          }
          setSelectedItemId(foundInOtherSku.planItem.id);
          const currentLocal = getLocalOrServer(
            foundInOtherSku.planItem.id,
            foundInOtherSku.mat.component_sku,
            foundInOtherSku.mat.required_qty_for_item
          );
          const nextIssued =
            (currentLocal.issued_qty || 0) + (foundInOtherSku.mat.unit_bom_qty || 1);
          updateLocal(
            foundInOtherSku.planItem.id,
            foundInOtherSku.mat.component_sku,
            foundInOtherSku.mat.required_qty_for_item,
            "issued_qty",
            nextIssued
          );
          toast.success(
            `Switched to SKU ${foundInOtherSku.planItem.sku_code} & scanned ${foundInOtherSku.mat.component_sku} ✓`,
            {
              description: `Issued qty updated to ${fmtQty(nextIssued)}`,
            }
          );
          setBarcode("");
        } else {
          toast.error(`Material "${rawVal}" not found in BOM components for this plan.`);
          setBarcode("");
        }
      }
    } finally {
      setIsScanning(false);
      setTimeout(() => {
        scannerRef.current?.focus();
      }, 50);
    }
  };

  const filteredItems = useMemo(() => {
    if (!skuSearch.trim()) return plan.items;
    const q = skuSearch.toLowerCase();
    return plan.items.filter(
      (i) =>
        (i.sku_code || "").toLowerCase().includes(q) ||
        (i.vendor_name || "").toLowerCase().includes(q)
    );
  }, [plan.items, skuSearch]);

  const handleSave = async () => {
    if (!selectedItemId) return;
    setIsSaving(true);
    try {
      const toSave: MaterialIssueUpsert[] = selectedItemMaterials.map((mat) => {
        const local = getLocalOrServer(
          selectedItemId,
          mat.component_sku,
          mat.required_qty_for_item
        );
        return {
          plan_item_id: selectedItemId,
          component_sku: mat.component_sku,
          bom_target_qty: mat.required_qty_for_item,
          issued_qty:
            local.issued_qty === "" || isNaN(Number(local.issued_qty))
              ? 0
              : Number(local.issued_qty),
          extra_issued_qty:
            local.extra_issued_qty === "" || isNaN(Number(local.extra_issued_qty))
              ? 0
              : Number(local.extra_issued_qty),
          tally_voucher_no: local.tally_voucher_no || null,
          tally_return_voucher_no: local.tally_return_voucher_no || null,
          returned_qty:
            local.returned_qty === "" || isNaN(Number(local.returned_qty))
              ? 0
              : Number(local.returned_qty),
        };
      });

      await JobWorkPlanService.upsertMaterialIssues(plan.id, toSave);
      toast.success(
        isItemFinalIssued
          ? `Return quantities & vouchers saved for ${selectedItem?.sku_code || "SKU"} ✓`
          : "Material issue records saved ✓"
      );
      // Clear local edits for this item so next render shows server data
      setLocalEdits((prev) => {
        const next = { ...prev };
        selectedItemMaterials.forEach((mat) => {
          delete next[`${selectedItemId}__${mat.component_sku}`];
        });
        return next;
      });
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Failed to save material issue records");
    } finally {
      setIsSaving(false);
    }
  };

  const handleFinalIssued = async () => {
    if (!selectedItemId || !selectedItem) return;
    setIsFinalIssuing(true);
    try {
      if (selectedItemMaterials.length > 0) {
        const toSave: MaterialIssueUpsert[] = selectedItemMaterials.map((mat) => {
          const local = getLocalOrServer(
            selectedItemId,
            mat.component_sku,
            mat.required_qty_for_item
          );
          return {
            plan_item_id: selectedItemId,
            component_sku: mat.component_sku,
            bom_target_qty: mat.required_qty_for_item,
            issued_qty:
              local.issued_qty === "" || isNaN(Number(local.issued_qty))
                ? 0
                : Number(local.issued_qty),
            extra_issued_qty:
              local.extra_issued_qty === "" || isNaN(Number(local.extra_issued_qty))
                ? 0
                : Number(local.extra_issued_qty),
            tally_voucher_no: local.tally_voucher_no || null,
            tally_return_voucher_no: local.tally_return_voucher_no || null,
            returned_qty:
              local.returned_qty === "" || isNaN(Number(local.returned_qty))
                ? 0
                : Number(local.returned_qty),
          };
        });
        await JobWorkPlanService.upsertMaterialIssues(plan.id, toSave);
      }

      await JobWorkPlanService.updateItemMaterialIssueStatus(
        plan.id,
        selectedItemId,
        "Final Issued"
      );
      toast.success(`SKU ${selectedItem.sku_code} marked as Final Issued ✓`);
      selectedItem.material_issue_status = "Final Issued";
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Failed to mark as Final Issued");
    } finally {
      setIsFinalIssuing(false);
    }
  };

  const [isConfirmingReturns, setIsConfirmingReturns] = useState(false);

  const handleConfirmReturns = async () => {
    if (!selectedItemId) return;
    setIsConfirmingReturns(true);
    try {
      const toSave: MaterialIssueUpsert[] = selectedItemMaterials.map((mat) => {
        const local = getLocalOrServer(
          selectedItemId,
          mat.component_sku,
          mat.required_qty_for_item
        );
        return {
          plan_item_id: selectedItemId,
          component_sku: mat.component_sku,
          bom_target_qty: mat.required_qty_for_item,
          issued_qty:
            local.issued_qty === "" || isNaN(Number(local.issued_qty))
              ? 0
              : Number(local.issued_qty),
          extra_issued_qty:
            local.extra_issued_qty === "" || isNaN(Number(local.extra_issued_qty))
              ? 0
              : Number(local.extra_issued_qty),
          tally_voucher_no: local.tally_voucher_no || null,
          tally_return_voucher_no: local.tally_return_voucher_no || null,
          returned_qty:
            local.returned_qty === "" || isNaN(Number(local.returned_qty))
              ? 0
              : Number(local.returned_qty),
        };
      });

      await JobWorkPlanService.confirmReturns(plan.id, {
        plan_item_id: selectedItemId,
        note: `Raw material returns confirmed by ${getLocationConfig(plan.location).returnsPersons} for ${selectedItem?.sku_code || plan.plan_name}`,
        issues: toSave,
      });

      const _lc = getLocationConfig(plan.location);
      toast.success(
        `Raw material returns confirmed for ${selectedItem?.sku_code || "SKU"} by ${_lc.returnsPersons} ✓. ${_lc.productionPerson} is now unlocked to add production entries.`
      );
      onSaved();
    } catch (e: any) {
      toast.error(e?.message || "Failed to confirm material returns");
    } finally {
      setIsConfirmingReturns(false);
    }
  };

  if (isLoading && materials.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
        <RefreshCcw className="w-5 h-5 animate-spin text-indigo-500" />
        <span>Calculating BOM material requirements...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── POPUP / ALERT BANNER TO COLLECT INWARD ──────────────── */}
      {inwardGateEntries.length > 0 && (
        <div className="bg-gradient-to-r from-amber-500/15 via-indigo-500/10 to-emerald-500/15 border border-amber-300 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-md">
              <Truck className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black uppercase tracking-wider text-amber-950 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block animate-ping" />
                  Inward Gate Entry Arrived!
                </span>
                <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-black">
                  PR #{plan.pr_id} MATCHED
                </Badge>
                {inwardGateEntries[0]?.po_number && (
                  <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black">
                    PO #{inwardGateEntries[0].po_number}
                  </Badge>
                )}
                <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 text-[10px] font-bold">
                  {inwardGateEntries.length} Gate Entry Record(s)
                </Badge>
              </div>
              <p className="text-xs text-slate-700 font-medium mt-1">
                Gate Entry <strong>{inwardGateEntries[0]?.gate_entry_no}</strong> (
                {inwardGateEntries[0]?.vendor_name || "Vendor"})
                {inwardGateEntries[0]?.po_number ? ` for PO #${inwardGateEntries[0].po_number}` : ""} has arrived with finished goods. Click below to view the PR → Inward tracking flow or collect goods.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowInwardModal(true)}
              className="bg-white hover:bg-slate-50 text-slate-800 border-slate-300 text-xs font-bold rounded-xl h-9 px-3.5 shadow-xs"
            >
              Quick Details
            </Button>
            <Button
              size="sm"
              onClick={() => onNavigateToInward?.()}
              className="bg-slate-900 hover:bg-slate-800 text-white font-black uppercase text-[11px] tracking-wider rounded-xl h-9 px-4 flex items-center gap-2 shadow-sm transition-all"
            >
              <Truck className="w-3.5 h-3.5 text-indigo-400" />
              Inward Dashboard
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* ── MAIN ALLOCATOR CONTAINER ────────────────────────── */}
      <div className="flex h-[720px] rounded-2xl overflow-hidden border border-slate-200 bg-[#f3f4f8] shadow-sm">
        {/* ── LEFT PANEL: SKU list ─────────────────────────────── */}
        <div className="w-[320px] shrink-0 flex flex-col border-r border-slate-200 bg-white">
          {/* Header */}
          <div className="px-4 pt-4 pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-500" />
                DISPATCH SKUs
              </span>
              <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                {plan.items.length} found
              </span>
            </div>
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Search SKU or Product name..."
                className="w-full pl-8 pr-3 h-9 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-400/40 focus:border-indigo-400 transition-all"
              />
            </div>
          </div>

          {/* SKU cards */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {filteredItems.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs">No SKUs found</div>
            ) : (
              filteredItems.map((item) => {
                const isSelected = item.id === selectedItemId;
                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedItemId(item.id)}
                    className={cn(
                      "w-full text-left rounded-2xl border transition-all p-3 flex items-center gap-3 group",
                      isSelected
                        ? "bg-[#1a1f36] border-[#1a1f36] text-white shadow-lg"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm text-slate-800"
                    )}
                  >
                    {/* Thumbnail */}
                    <div
                      className={cn(
                        "w-11 h-11 rounded-xl shrink-0 flex items-center justify-center text-[10px] font-black uppercase overflow-hidden relative border",
                        isSelected
                          ? "bg-white/10 text-white border-white/20"
                          : "bg-slate-100 text-slate-500 border-slate-200"
                      )}
                    >
                      {(() => {
                        const itImg =
                          item.image_url ||
                          productMap.get(item.sku_code?.toLowerCase().trim())?.image_url;
                        return itImg ? (
                          <CachedImage
                            src={itImg}
                            alt={item.sku_code}
                            className="w-full h-full object-cover rounded-xl"
                            skeletonClassName="w-full h-full rounded-xl"
                          />
                        ) : (
                          <span>{(item.sku_code || "?").slice(0, 2)}</span>
                        );
                      })()}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div
                        className={cn(
                          "text-[10px] font-black uppercase tracking-wider mb-0.5",
                          isSelected ? "text-indigo-300" : "text-indigo-600"
                        )}
                      >
                        {item.sku_code}
                      </div>
                      <div
                        className={cn(
                          "text-xs font-bold truncate",
                          isSelected ? "text-white" : "text-slate-800"
                        )}
                      >
                        {item.sku_code}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={cn(
                            "text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full",
                            isSelected
                              ? "bg-white/15 text-white"
                              : "bg-slate-100 text-slate-500"
                          )}
                        >
                          {item.status || "Pending"}
                        </span>
                        <span
                          className={cn(
                            "text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full border",
                            item.material_issue_status === "Final Issued"
                              ? isSelected
                                ? "bg-emerald-500 text-white border-emerald-400"
                                : "bg-emerald-100 text-emerald-800 border-emerald-300"
                              : item.material_issue_status === "Draft"
                              ? isSelected
                                ? "bg-blue-500 text-white border-blue-400"
                                : "bg-blue-100 text-blue-800 border-blue-300"
                              : isSelected
                              ? "bg-white/10 text-white/70 border-white/20"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                          )}
                        >
                          {item.material_issue_status || "Pending"}
                        </span>
                        {item.is_returns_confirmed ? (
                          <span
                            className={cn(
                              "text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full border",
                              isSelected
                                ? "bg-emerald-500/25 text-emerald-300 border-emerald-400/50"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            )}
                            title={`Returns confirmed${item.returns_confirmed_at ? ` on ${new Date(item.returns_confirmed_at).toLocaleDateString()}` : ""}`}
                          >
                            Ret. Reconciled ✓
                          </span>
                        ) : (item.status === "Completed" || (item.completed_qty || 0) >= item.qty) ? (
                          <span
                            className={cn(
                              "text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full border",
                              isSelected
                                ? "bg-amber-500/25 text-amber-300 border-amber-400/50"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            )}
                            title="Inward completed; raw material returns pending"
                          >
                            Ret. Pending
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "text-[10px] font-bold flex items-center gap-0.5",
                            isSelected ? "text-slate-300" : "text-slate-500"
                          )}
                        >
                          ◎ {fmtQty(item.qty)} U
                        </span>
                      </div>
                    </div>

                    <ChevronRight
                      className={cn(
                        "w-3.5 h-3.5 shrink-0",
                        isSelected ? "text-slate-400" : "text-slate-300"
                      )}
                    />
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* ── RIGHT PANEL: Components table ───────────────────── */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {!selectedItem ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
              Select a SKU from the left panel
            </div>
          ) : (
            <>
              {/* SKU Header */}
              <div className="p-5 border-b border-slate-200 bg-white flex items-start gap-4">
                {/* Thumbnail */}
                <div
                  onClick={() => {
                    const skuImg =
                      selectedItem.image_url ||
                      productMap.get(selectedItem.sku_code?.toLowerCase().trim())?.image_url;
                    if (skuImg) {
                      setPreviewImage({
                        url: skuImg,
                        title: selectedItem.sku_code,
                        sku: selectedItem.sku_code,
                        targetQty: selectedItem.qty,
                      });
                    }
                  }}
                  className={cn(
                    "w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-sm font-black text-slate-400 shrink-0 overflow-hidden relative border border-slate-200 shadow-xs group",
                    (selectedItem.image_url ||
                      productMap.get(selectedItem.sku_code?.toLowerCase().trim())?.image_url)
                      ? "cursor-pointer hover:border-indigo-400 hover:shadow-md transition-all"
                      : ""
                  )}
                  title="Click to zoom image"
                >
                  {(() => {
                    const skuImg =
                      selectedItem.image_url ||
                      productMap.get(selectedItem.sku_code?.toLowerCase().trim())?.image_url;
                    return skuImg ? (
                      <>
                        <CachedImage
                          src={skuImg}
                          alt={selectedItem.sku_code}
                          className="w-full h-full object-cover rounded-2xl group-hover:scale-105 transition-transform"
                          skeletonClassName="w-full h-full rounded-2xl"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-2xl">
                          <ZoomIn className="w-5 h-5 text-white" />
                        </div>
                      </>
                    ) : (
                      (selectedItem.sku_code || "?").slice(0, 2)
                    );
                  })()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-indigo-600 text-white tracking-wider">
                      PLAN #{plan.pr_id || plan.id}
                    </span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 tracking-wider">
                      {selectedItem.status || "Pending"}
                    </span>
                    <span
                      className={cn(
                        "text-[10px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider border",
                        isItemFinalIssued
                          ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                          : selectedItem.material_issue_status === "Draft"
                          ? "bg-blue-100 text-blue-800 border-blue-300"
                          : "bg-slate-100 text-slate-700 border-slate-200"
                      )}
                    >
                      Material: {selectedItem.material_issue_status || "Pending"}
                    </span>
                  </div>
                  <h2 className="text-xl font-black uppercase tracking-tight text-slate-900 truncate">
                    {selectedItem.sku_code}
                  </h2>
                  <p className="text-xs text-slate-500 font-semibold mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>
                      TARGET:{" "}
                      <span className="font-black text-slate-800">
                        {fmtQty(selectedItem.qty)} UNITS
                      </span>
                    </span>
                    {selectedItem.is_settled && (
                      <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                        Settled Final: {fmtQty(selectedItem.completed_qty || 0)} Units (Shortage {fmtQty(selectedItem.settled_shortage_qty || 0)})
                      </span>
                    )}
                    {selectedItem.vendor_name && (
                      <>
                        {" · "}
                        <span className="text-indigo-600 font-bold">
                          {selectedItem.vendor_name}
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {/* Save button */}
                  <Button
                    size="sm"
                    disabled={isSaving || isFinalIssuing || selectedItemMaterials.length === 0}
                    onClick={handleSave}
                    className="shrink-0 h-9 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-black text-[11px] uppercase tracking-wider rounded-xl flex items-center gap-2 transition-all shadow-sm"
                  >
                    {isSaving ? (
                      <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    {isSaving
                      ? "Saving..."
                      : isItemFinalIssued
                      ? "Save Returns & Vouchers"
                      : "Save Issues"}
                  </Button>

                  {/* Final Issued button */}
                  <Button
                    size="sm"
                    disabled={isFinalIssuing || isSaving || selectedItemMaterials.length === 0 || isItemFinalIssued}
                    onClick={handleFinalIssued}
                    className={cn(
                      "shrink-0 h-9 px-4 font-black text-[11px] uppercase tracking-wider rounded-xl flex items-center gap-2 transition-all shadow-sm",
                      isItemFinalIssued
                        ? "bg-emerald-600 hover:bg-emerald-600 text-white opacity-90 cursor-default"
                        : "bg-emerald-600 hover:bg-emerald-500 text-white"
                    )}
                  >
                    {isFinalIssuing ? (
                      <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                    ) : isItemFinalIssued ? (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {isItemFinalIssued ? "Final Issued ✓" : isFinalIssuing ? "Issuing..." : "Final Issued"}
                  </Button>
                </div>
              </div>

              {/* ── RETURN MATERIAL HELPER BANNER FOR PRAHLAD (WHEN FINAL ISSUED) ── */}
              {isItemFinalIssued && (
                <div
                  className={cn(
                    "mx-5 mt-2 px-4 py-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-2xs border transition-all",
                    isSelectedItemReturnsConfirmed
                      ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                      : "bg-gradient-to-r from-amber-50 to-orange-50 border-amber-300 text-amber-950"
                  )}
                >
                  <div className="flex items-center gap-2.5 font-bold">
                    {isSelectedItemReturnsConfirmed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <RotateCcw className="w-5 h-5 text-amber-600 shrink-0" />
                    )}
                    <div>
                      <span>
                        <strong>{getLocationConfig(plan.location).returnsPersons}:</strong>{" "}
                        {isSelectedItemReturnsConfirmed
                          ? `Raw Material Returns Confirmed & Reconciled for ${selectedItem?.sku_code} ✓ (${getLocationConfig(plan.location).productionPerson} is unlocked for Tally production entry)`
                          : `Enter Returned Material Qty (0 or > 0) & Tally Return Voucher below for ${selectedItem?.sku_code}. Click Confirm Returns to unlock ${getLocationConfig(plan.location).productionPerson}.`}
                      </span>
                      {selectedItem?.returns_confirmed_at && (
                        <p className="text-[10px] font-medium text-emerald-700 mt-0.5">
                          Confirmed on {new Date(selectedItem.returns_confirmed_at).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isSelectedItemReturnsConfirmed ? (
                      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black uppercase">
                        Returns Reconciled ✓
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        disabled={isConfirmingReturns || isSaving}
                        onClick={handleConfirmReturns}
                        className="bg-amber-600 hover:bg-amber-700 text-white font-black text-xs h-8 px-3.5 rounded-xl shadow-xs flex items-center gap-1.5"
                      >
                        {isConfirmingReturns ? (
                          <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Confirm Returns ({getLocationConfig(plan.location).returnsPersons}) ✓</span>
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* 🚀 BARCODE SCANNER INTERFACE (RAW ISSUE ALLOCATOR STYLE) */}
              <div className="mx-5 mt-4 mb-2 p-1 bg-slate-900 rounded-[2.5rem] border-[5px] border-slate-800 shadow-xl flex items-center transition-all focus-within:border-indigo-500/50">
                <div
                  className={`h-12 w-12 rounded-full m-1 flex items-center justify-center transition-all shrink-0 ${
                    isScanning
                      ? "bg-amber-500 animate-spin"
                      : "bg-indigo-600 shadow-md shadow-indigo-500/30"
                  }`}
                >
                  {isScanning ? (
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                  ) : (
                    <ScanBarcode className="w-5 h-5 text-white" />
                  )}
                </div>
                <form onSubmit={handleScanSubmit} className="flex-1 px-3">
                  <p className="text-[8.5px] font-black text-indigo-400 uppercase tracking-[0.4em] mb-0.5 opacity-90 flex items-center gap-1.5">
                    <Zap size={10} fill="currentColor" /> Direct Material Scanning Active
                  </p>
                  <input
                    ref={scannerRef}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder={`${getLocationConfig(plan.location).materialsPersons}, scan raw material barcode here...`}
                    className="w-full bg-transparent border-none p-0 text-base md:text-lg font-mono text-white placeholder:text-slate-600 focus:outline-hidden focus:ring-0 uppercase tracking-widest"
                  />
                </form>
                <div className="pr-4 text-slate-600 opacity-40">
                  <History size={18} />
                </div>
              </div>

              {/* Component Table */}
              <div className="flex-1 overflow-y-auto px-5 pb-5 pt-3">
                {selectedItemMaterials.length === 0 ? (
                  <div className="h-48 flex flex-col items-center justify-center text-slate-400 gap-2">
                    <Boxes className="w-10 h-10 text-slate-200" />
                    <p className="text-xs font-bold uppercase tracking-wider">
                      No BOM components for this SKU
                    </p>
                    <p className="text-[11px]">
                      Ensure BOM is configured for {selectedItem.sku_code}
                    </p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="text-left text-[10px] font-black uppercase text-slate-400 tracking-wider py-3 pl-5">
                            Component Material
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-slate-400 tracking-wider py-3">
                            <span>BOM Target</span>
                            {selectedItem.is_settled && (
                              <span className="block text-[8px] text-rose-600 font-bold leading-none mt-0.5">(Settled)</span>
                            )}
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-slate-400 tracking-wider py-3">
                            Issued
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-amber-500 tracking-wider py-3">
                            Tally Issue
                            <br />
                            Voucher
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-orange-500 tracking-wider py-3">
                            Extra Issued
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-rose-500 tracking-wider py-3">
                            Return
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-purple-600 tracking-wider py-3">
                            Tally Return
                            <br />
                            Voucher
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-emerald-700 tracking-wider py-3">
                            <span>Actual Consumption</span>
                            <span className="block text-[8px] text-slate-400 font-normal tracking-tight leading-none mt-0.5">(Issued + Extra - Ret)</span>
                          </th>
                          <th className="text-center text-[10px] font-black uppercase text-rose-500 tracking-wider py-3 pr-4">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {selectedItemMaterials.map((mat) => {
                          const local = getLocalOrServer(
                            selectedItem.id,
                            mat.component_sku,
                            mat.required_qty_for_item
                          );
                          const isSufficient =
                            mat.current_stock >= mat.required_qty_for_item;
                          const nIssued =
                            typeof local.issued_qty === "number"
                              ? local.issued_qty
                              : Number(local.issued_qty) || 0;
                          const nExtra =
                            typeof local.extra_issued_qty === "number"
                              ? local.extra_issued_qty
                              : Number(local.extra_issued_qty) || 0;
                          const nReturned =
                            typeof local.returned_qty === "number"
                              ? local.returned_qty
                              : Number(local.returned_qty) || 0;
                          const calculatedConsumption = nIssued + nExtra - nReturned;

                          return (
                            <tr
                              key={mat.component_sku}
                              className="hover:bg-slate-50/60 transition-colors"
                            >
                              {/* Component */}
                              <td className="pl-5 py-4">
                                <div className="flex items-center gap-3">
                                  {/* Mini thumb */}
                                  <div
                                    onClick={() => {
                                      const compImg =
                                        mat.image_url ||
                                        productMap.get(mat.component_sku.toLowerCase().trim())?.image_url;
                                      if (compImg) {
                                        setPreviewImage({
                                          url: compImg,
                                          title: mat.component_name || mat.component_sku,
                                          sku: mat.component_sku,
                                          uom: mat.uom,
                                          stock: mat.current_stock,
                                          targetQty: mat.required_qty_for_item,
                                        });
                                      }
                                    }}
                                    className={cn(
                                      "w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-[9px] font-black text-slate-400 shrink-0 overflow-hidden relative border border-slate-200 shadow-2xs group",
                                      (mat.image_url ||
                                        productMap.get(mat.component_sku.toLowerCase().trim())?.image_url)
                                        ? "cursor-pointer hover:border-indigo-400 hover:shadow-md transition-all"
                                        : ""
                                    )}
                                    title="Click to zoom image"
                                  >
                                    {(() => {
                                      const compImg =
                                        mat.image_url ||
                                        productMap.get(mat.component_sku.toLowerCase().trim())?.image_url;
                                      return compImg ? (
                                        <>
                                          <CachedImage
                                            src={compImg}
                                            alt={mat.component_sku}
                                            className="w-full h-full object-cover rounded-xl group-hover:scale-110 transition-transform"
                                            skeletonClassName="w-full h-full rounded-xl"
                                          />
                                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-xl">
                                            <ZoomIn className="w-4 h-4 text-white" />
                                          </div>
                                        </>
                                      ) : (
                                        <span>{mat.component_sku.slice(0, 3)}</span>
                                      );
                                    })()}
                                  </div>
                                  <div>
                                    <div className="font-bold text-slate-800 text-sm truncate max-w-[130px]">
                                      {mat.component_name || mat.component_sku}
                                    </div>
                                    <div className="text-[10px] text-indigo-500 font-bold uppercase flex items-center gap-1.5">
                                      <span>{mat.component_sku}</span>
                                      {(() => {
                                        const compImg =
                                          mat.image_url ||
                                          productMap.get(mat.component_sku.toLowerCase().trim())?.image_url;
                                        return compImg ? (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setPreviewImage({
                                                url: compImg,
                                                title: mat.component_name || mat.component_sku,
                                                sku: mat.component_sku,
                                                uom: mat.uom,
                                                stock: mat.current_stock,
                                                targetQty: mat.required_qty_for_item,
                                              });
                                            }}
                                            className="text-slate-400 hover:text-indigo-600 transition-colors p-0.5 inline-flex items-center gap-0.5"
                                            title="Click to preview image"
                                          >
                                            <ZoomIn className="w-3 h-3" />
                                          </button>
                                        ) : null;
                                      })()}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* BOM Target */}
                              <td className="text-center py-4">
                                <div className="font-black text-slate-800 text-base leading-none">
                                  {fmtQty(mat.required_qty_for_item)}
                                </div>
                                <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                                  {mat.uom}
                                </div>
                                {!isSufficient && (
                                  <div className="text-[9px] text-rose-500 font-bold mt-0.5">
                                    ↓ Low stock
                                  </div>
                                )}
                              </td>

                              {/* Issued Qty */}
                              <td className="text-center py-4 px-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  disabled={isItemFinalIssued}
                                  value={
                                    local.issued_qty === "" ||
                                    local.issued_qty === undefined ||
                                    local.issued_qty === null
                                      ? ""
                                      : local.issued_qty
                                  }
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLocal(
                                      selectedItem.id,
                                      mat.component_sku,
                                      mat.required_qty_for_item,
                                      "issued_qty",
                                      v === "" ? "" : isNaN(Number(v)) ? v : Number(v)
                                    );
                                  }}
                                  placeholder="0"
                                  className={cn(
                                    "w-20 h-9 mx-auto block text-center text-sm font-bold rounded-xl border outline-none transition-all",
                                    isItemFinalIssued
                                      ? "bg-slate-100 text-slate-500 border-slate-200 cursor-not-allowed"
                                      : "bg-slate-50 border-slate-200 focus:ring-2 focus:ring-indigo-400/50 focus:border-indigo-400"
                                  )}
                                />
                              </td>

                              {/* Tally Issue Voucher */}
                              <td className="text-center py-4 px-2">
                                <input
                                  type="text"
                                  value={local.tally_voucher_no}
                                  onChange={(e) =>
                                    updateLocal(
                                      selectedItem.id,
                                      mat.component_sku,
                                      mat.required_qty_for_item,
                                      "tally_voucher_no",
                                      e.target.value
                                    )
                                  }
                                  placeholder="—"
                                  className="w-24 h-9 mx-auto block text-center text-xs font-bold rounded-xl border border-amber-200 bg-amber-50/40 outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-400 transition-all placeholder:text-slate-300"
                                />
                              </td>

                              {/* Extra Issued */}
                              <td className="text-center py-4 px-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={
                                    local.extra_issued_qty === "" ||
                                    local.extra_issued_qty === undefined ||
                                    local.extra_issued_qty === null
                                      ? ""
                                      : local.extra_issued_qty
                                  }
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLocal(
                                      selectedItem.id,
                                      mat.component_sku,
                                      mat.required_qty_for_item,
                                      "extra_issued_qty",
                                      v === "" ? "" : isNaN(Number(v)) ? v : Number(v)
                                    );
                                  }}
                                  placeholder="0"
                                  className="w-20 h-9 mx-auto block text-center text-sm font-bold rounded-xl border border-orange-200 bg-orange-50/40 outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition-all"
                                />
                              </td>

                              {/* Return */}
                              <td className="text-center py-4 px-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={
                                    local.returned_qty === "" ||
                                    local.returned_qty === undefined ||
                                    local.returned_qty === null
                                      ? ""
                                      : local.returned_qty
                                  }
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLocal(
                                      selectedItem.id,
                                      mat.component_sku,
                                      mat.required_qty_for_item,
                                      "returned_qty",
                                      v === "" ? "" : isNaN(Number(v)) ? v : Number(v)
                                    );
                                  }}
                                  placeholder="0"
                                  className="w-20 h-9 mx-auto block text-center text-sm font-bold rounded-xl border border-rose-200 bg-rose-50/40 outline-none focus:ring-2 focus:ring-rose-300 focus:border-rose-400 transition-all"
                                />
                              </td>

                              {/* Tally Return Voucher */}
                              <td className="text-center py-4 px-2">
                                <input
                                  type="text"
                                  value={local.tally_return_voucher_no || ""}
                                  onChange={(e) =>
                                    updateLocal(
                                      selectedItem.id,
                                      mat.component_sku,
                                      mat.required_qty_for_item,
                                      "tally_return_voucher_no",
                                      e.target.value
                                    )
                                  }
                                  placeholder="—"
                                  className="w-24 h-9 mx-auto block text-center text-xs font-bold rounded-xl border border-purple-200 bg-purple-50/40 outline-none focus:ring-2 focus:ring-purple-300 focus:border-purple-400 transition-all placeholder:text-slate-300"
                                />
                              </td>

                              {/* Actual Consumption */}
                              <td className="text-center py-4 px-3">
                                <div
                                  className={cn(
                                    "font-black text-sm leading-none",
                                    calculatedConsumption > 0
                                      ? "text-emerald-700"
                                      : "text-slate-600"
                                  )}
                                >
                                  {fmtQty(calculatedConsumption)}{" "}
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    {mat.uom}
                                  </span>
                                </div>
                                <div className="text-[9px] text-slate-500 font-mono mt-1 whitespace-nowrap">
                                  {nIssued} + {nExtra} - {nReturned} = <strong>{calculatedConsumption}</strong>
                                </div>
                                {calculatedConsumption === mat.required_qty_for_item ? (
                                  <span className="inline-block mt-1 text-[8.5px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full uppercase">
                                    Balanced ✓
                                  </span>
                                ) : calculatedConsumption > mat.required_qty_for_item ? (
                                  <span className="inline-block mt-1 text-[8.5px] font-black text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full uppercase">
                                    +{(calculatedConsumption - mat.required_qty_for_item).toFixed(2)} Excess
                                  </span>
                                ) : (
                                  <span className="inline-block mt-1 text-[8.5px] font-black text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-full uppercase">
                                    -{(mat.required_qty_for_item - calculatedConsumption).toFixed(2)} Remaining
                                  </span>
                                )}
                              </td>

                              {/* Action: Delete BOM Component */}
                              <td className="text-center py-4 px-2 pr-4">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setComponentToDelete({
                                      sku: mat.component_sku,
                                      name: mat.component_name || mat.component_sku,
                                      planItemId: selectedItem.id,
                                      skuCode: selectedItem.sku_code,
                                    })
                                  }
                                  className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                  title={`Remove ${mat.component_sku} from BOM`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* ── DELETE BOM COMPONENT CONFIRMATION DIALOG ─────────── */}
                {componentToDelete && (
                  <Dialog
                    open={Boolean(componentToDelete)}
                    onOpenChange={(open) => !open && setComponentToDelete(null)}
                  >
                    <DialogContent className="max-w-md rounded-3xl p-6">
                      <DialogHeader className="border-b border-slate-100 pb-3">
                        <DialogTitle className="text-base font-black uppercase text-rose-600 flex items-center gap-2">
                          <Trash2 className="w-5 h-5" />
                          Remove Component from BOM
                        </DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4 py-3">
                        <div className="bg-rose-50/60 p-3.5 rounded-2xl border border-rose-200/80 space-y-1">
                          <span className="text-[10px] font-black uppercase text-rose-600">
                            Material Component
                          </span>
                          <p className="text-sm font-black text-slate-900">
                            {componentToDelete.sku}
                          </p>
                          {componentToDelete.name &&
                            componentToDelete.name !== componentToDelete.sku && (
                              <p className="text-xs text-slate-600">
                                {componentToDelete.name}
                              </p>
                            )}
                          <p className="text-[11px] text-slate-500 font-semibold pt-1 border-t border-rose-200/60 mt-1">
                            Removing from SKU:{" "}
                            <strong className="text-slate-800">
                              {componentToDelete.skuCode}
                            </strong>
                          </p>
                        </div>

                        <p className="text-xs text-slate-600 font-medium">
                          This will remove this raw material component only from this Job Work plan and its linked material issue records.
                        </p>

                        <div className="flex items-center gap-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="text-xs font-bold text-emerald-800">
                            Master Product BOM will remain completely untouched.
                          </span>
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                        <Button
                          variant="outline"
                          onClick={() => setComponentToDelete(null)}
                          disabled={isDeletingComponent}
                          className="rounded-xl text-xs font-bold"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleConfirmDeleteComponent}
                          disabled={isDeletingComponent}
                          className="bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider rounded-xl px-4 flex items-center gap-1.5 shadow-sm"
                        >
                          {isDeletingComponent ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{isDeletingComponent ? "Removing..." : "Confirm & Remove"}</span>
                        </Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                )}

                {/* ── RECONCILIATION & PRODUCTION SUMMARY ─────────────── */}
                <div className="mt-5 bg-gradient-to-br from-slate-50 to-indigo-50/30 rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200/60 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-xs font-black shadow-xs">
                        <ClipboardCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase text-slate-900">
                          Reconciliation &amp; Consumption Summary: {selectedItem.sku_code}
                        </h4>
                        <span className="text-[10px] text-slate-500 font-semibold">
                          Raw material balance against finished goods inwarded
                        </span>
                      </div>
                    </div>
                    {inwardGateEntries.length > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onNavigateToInward?.()}
                        className="text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 text-[11px] font-bold rounded-xl h-8 px-2.5 flex items-center gap-1"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Gate Inward Flow ({inwardGateEntries.length})
                        <ChevronRight className="w-3 h-3" />
                      </Button>
                    )}
                  </div>

                  {/* Summary Metric Cards Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-0.5">
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Target FG Units
                      </span>
                      <p className="text-base font-black text-slate-800 font-mono">
                        {fmtQty(selectedItem.qty)}
                      </p>
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-0.5">
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Finished Goods Inwarded
                      </span>
                      <p className="text-base font-black text-indigo-600 font-mono">
                        {fmtQty(selectedItem.completed_qty || 0)} Units
                      </p>
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-0.5">
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Remaining / Shortage
                      </span>
                      <p
                        className={cn(
                          "text-base font-black font-mono",
                          selectedItem.qty - (selectedItem.completed_qty || 0) > 0
                            ? "text-rose-600"
                            : "text-emerald-600"
                        )}
                      >
                        {fmtQty(
                          Math.max(0, selectedItem.qty - (selectedItem.completed_qty || 0))
                        )}{" "}
                        Units
                      </p>
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs space-y-0.5">
                      <span className="text-[9px] font-black uppercase text-slate-400 block">
                        Shortage Status
                      </span>
                      <div>
                        {selectedItem.is_settled ? (
                          <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-black">
                            Settled ({fmtQty(selectedItem.settled_shortage_qty || 0)} pcs)
                          </Badge>
                        ) : (selectedItem.completed_qty || 0) >= selectedItem.qty &&
                          selectedItem.qty > 0 ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black">
                            Fully Inwarded ✓
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-bold">
                            Inward Pending
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Vouchers & Net Consumption Footnote */}
                  <div className="bg-white/80 p-3 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black uppercase text-[10px] text-slate-400">
                        Recorded Vouchers:
                      </span>
                      {selectedItemMaterials.some(
                        (m) =>
                          getLocalOrServer(
                            selectedItem.id,
                            m.component_sku,
                            m.required_qty_for_item
                          ).tally_voucher_no
                      ) && (
                        <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold">
                          Issue:{" "}
                          {selectedItemMaterials
                            .map(
                              (m) =>
                                getLocalOrServer(
                                  selectedItem.id,
                                  m.component_sku,
                                  m.required_qty_for_item
                                ).tally_voucher_no
                            )
                            .filter(Boolean)
                            .slice(0, 2)
                            .join(", ")}
                        </span>
                      )}
                      {selectedItemMaterials.some(
                        (m) =>
                          getLocalOrServer(
                            selectedItem.id,
                            m.component_sku,
                            m.required_qty_for_item
                          ).tally_return_voucher_no
                      ) && (
                        <span className="bg-purple-50 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold">
                          Return:{" "}
                          {selectedItemMaterials
                            .map(
                              (m) =>
                                getLocalOrServer(
                                  selectedItem.id,
                                  m.component_sku,
                                  m.required_qty_for_item
                                ).tally_return_voucher_no
                            )
                            .filter(Boolean)
                            .slice(0, 2)
                            .join(", ")}
                        </span>
                      )}
                      {inwardGateEntries.some((g) => g.production_voucher_no) && (
                        <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold">
                          Production:{" "}
                          {inwardGateEntries
                            .map((g) => g.production_voucher_no)
                            .filter(Boolean)
                            .slice(0, 2)
                            .join(", ")}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 font-medium italic">
                      Actual Consumption = (Issued + Extra Issued) − Returned
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quick Inward Modal */}
      {showInwardModal && (
        <Dialog open={showInwardModal} onOpenChange={setShowInwardModal}>
          <DialogContent className="max-w-2xl rounded-3xl p-6">
            <DialogHeader className="border-b border-slate-100 pb-3">
              <DialogTitle className="text-lg font-black uppercase text-slate-800 flex items-center gap-2">
                <Truck className="w-5 h-5 text-indigo-600" />
                Inward Gate Entries Linked to PR #{plan.pr_id}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-3 max-h-[60vh] overflow-y-auto">
              {inwardGateEntries.map((ge) => (
                <div
                  key={ge.id}
                  className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-black uppercase text-indigo-600">
                        Gate Entry #{ge.gate_entry_no}
                      </span>
                      <p className="text-sm font-bold text-slate-800">
                        {ge.vendor_name || "Vendor"}
                      </p>
                    </div>
                    <Badge className="bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase">
                      {ge.status || "Received"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        Packets
                      </span>
                      <span className="font-bold text-slate-800">{ge.no_of_packets ?? "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        GRN Number
                      </span>
                      <span className="font-bold text-slate-800">{ge.grn_number || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        In Time
                      </span>
                      <span className="font-bold text-slate-800">
                        {ge.in_time ? new Date(ge.in_time).toLocaleString() : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setShowInwardModal(false)}
                className="rounded-xl text-xs font-bold"
              >
                Close
              </Button>
              <Button
                onClick={() => {
                  setShowInwardModal(false);
                  onNavigateToInward?.();
                }}
                className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold"
              >
                View Full Inward Flow →
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ── IMAGE PREVIEW DIALOG ─────────────────────────────────── */}
      <ProductImagePreviewDialog
        item={previewImage}
        onClose={() => setPreviewImage(null)}
      />
    </div>
  );
}

// ── Inward Flow Dashboard Component ────────────────────────────
interface InwardDashboardProps {
  plan: JobWorkPlanResponse;
  materials?: MaterialAllocationItem[];
  inwardGateEntries: InwardGateEntry[];
  isLoading: boolean;
  onRefresh: () => void;
}

function InwardFlowDashboard({
  plan,
  materials = [],
  inwardGateEntries,
  isLoading,
  onRefresh,
}: InwardDashboardProps) {
  const [selectedGateEntryId, setSelectedGateEntryId] = useState<number | null>(
    inwardGateEntries[0]?.id ?? null
  );

  // Keep selected gate entry updated if list changes
  const activeGateEntry = useMemo(() => {
    if (selectedGateEntryId) {
      const found = inwardGateEntries.find((g) => g.id === selectedGateEntryId);
      if (found) return found;
    }
    return inwardGateEntries[0] || null;
  }, [inwardGateEntries, selectedGateEntryId]);

  // Routing & QC Decision state for Active Gate Entry
  const [routingMaterialType, setRoutingMaterialType] = useState<string>("3: Job Work FG");
  const [routingIsQcRequired, setRoutingIsQcRequired] = useState<boolean>(true);
  const [isUpdatingRouting, setIsUpdatingRouting] = useState(false);
  const [isEditingRouting, setIsEditingRouting] = useState(false);

  // Check if overall plan target quantity is reached (including settled shortages)
  const isPlanFinalQtyCompleted = useMemo(() => {
    if (!plan.items || plan.items.length === 0) return false;
    const totalTarget = plan.items.reduce((s, it) => s + (Number(it.qty) || 0), 0);
    const totalDone = plan.items.reduce(
      (s, it) => s + (Number(it.completed_qty) || 0) + (Number(it.settled_shortage_qty) || 0),
      0
    );
    return totalDone >= totalTarget && totalTarget > 0;
  }, [plan.items]);

  const isReturnsConfirmed = Boolean(plan.is_returns_confirmed);
  const isProductionEntryLocked = isPlanFinalQtyCompleted && !isReturnsConfirmed;

  // ✉ State & trigger for Bhuvi requesting Prahlad to enter Return Material
  const [isRequestingEmail, setIsRequestingEmail] = useState<Record<string, boolean>>({});

  const handleRequestReturnEmail = async (gateEntryId: number, skuCode?: string) => {
    setIsRequestingEmail((prev) => ({ ...prev, [String(gateEntryId)]: true }));
    try {
      const res = await JobWorkPlanService.requestReturnMaterialEmail(plan.id, gateEntryId, {
        sku_code: skuCode,
      });
      toast.success(res.message || `Email reminder sent to ${getLocationConfig(plan.location).returnsPersons} requesting return material entry ✓`);
    } catch (e: any) {
      toast.error(e?.message || `Failed to send email to ${getLocationConfig(plan.location).returnsPersons}`);
    } finally {
      setIsRequestingEmail((prev) => ({ ...prev, [String(gateEntryId)]: false }));
    }
  };

  // ✉ State & trigger for notifying Preksha, Bhuvi & Utsav about this parcel
  const [isSendingInwardEmail, setIsSendingInwardEmail] = useState(false);

  const handleSendInwardEmail = async () => {
    if (!activeGateEntry?.id) return;
    setIsSendingInwardEmail(true);
    try {
      const res = await GateEntryPointService.notifyJobWorkInward(activeGateEntry.id);
      toast.success(res?.message || "Notification email sent to Preksha, Bhuvi & Utsav!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to send notification email");
    } finally {
      setIsSendingInwardEmail(false);
    }
  };

  const getGateEntryActionInfo = (entry: InwardGateEntry) => {
    const invoiceVerified = Boolean(
      entry.is_physical_invoice_checked || entry.physical_invoice_checked_at
    );
    if (!invoiceVerified) {
      return {
        label: `${getLocationConfig(plan?.location).invoicePerson}: Invoice Pending`,
        badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
        dotClass: "bg-rose-500",
      };
    }
    const routingDone = Boolean(
      entry.material_type && typeof entry.is_qc_required === "boolean"
    );
    if (!routingDone) {
      return {
        label: `${getLocationConfig(plan?.location).inwardPerson}: Set FG/SFG & QC`,
        badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
        dotClass: "bg-amber-500",
      };
    }
    if (entry.is_qc_required && !entry.qc_completed) {
      return {
        label: "QC Team: Inspection Pending",
        badgeClass: "bg-orange-100 text-orange-800 border-orange-300",
        dotClass: "bg-orange-500",
      };
    }
    if (isPlanFinalQtyCompleted && !isReturnsConfirmed) {
      return {
        label: `${getLocationConfig(plan?.location).returnsPersons}: Return Material`,
        badgeClass: "bg-blue-100 text-blue-800 border-blue-300",
        dotClass: "bg-blue-500",
      };
    }
    if (!entry.production_voucher_no) {
      return {
        label: `${getLocationConfig(plan?.location).productionPerson}: Prod. Voucher`,
        badgeClass: "bg-purple-100 text-purple-800 border-purple-300",
        dotClass: "bg-purple-500",
      };
    }
    return {
      label: "Completed ✓",
      badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
      dotClass: "bg-emerald-500",
    };
  };

  useEffect(() => {
    if (activeGateEntry) {
      if (activeGateEntry.material_type) {
        setRoutingMaterialType(activeGateEntry.material_type);
      }
      if (typeof activeGateEntry.is_qc_required === "boolean") {
        setRoutingIsQcRequired(activeGateEntry.is_qc_required);
      }
    }
  }, [activeGateEntry]);

  // Per-SKU Production voucher state
  const [skuVoucherInputs, setSkuVoucherInputs] = useState<Record<string, string>>({});
  const [savingSkuVoucher, setSavingSkuVoucher] = useState<Record<string, boolean>>({});

  const handleSaveSkuVoucher = async (rcpt: JobWorkGateReceiptItem) => {
    const key = String(rcpt.id);
    const voucher = (skuVoucherInputs[key] ?? rcpt.production_voucher_no ?? "").trim();
    if (!voucher) {
      toast.error(`Please enter a Production Voucher Number for ${rcpt.sku_code}`);
      return;
    }
    setSavingSkuVoucher((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await JobWorkPlanService.updateProductionVoucher(rcpt.id, voucher, {
        gate_entry_id: activeGateEntry.id,
        plan_id: plan.id,
        plan_item_id: rcpt.plan_item_id || undefined,
        received_qty: rcpt.received_qty,
      });
      toast.success(res.message || `Production voucher saved for ${rcpt.sku_code} ✓`);
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save production voucher");
    } finally {
      setSavingSkuVoucher((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleUpdateRouting = async (newQcVal?: boolean, newMatType?: string) => {
    if (!activeGateEntry?.id) return;
    const qcVal = typeof newQcVal === "boolean" ? newQcVal : routingIsQcRequired;
    const matType = newMatType || routingMaterialType;
    setIsUpdatingRouting(true);
    try {
      const totalRec = gateReceipts.reduce(
        (sum, r) => sum + (Number(r.received_qty) || 0),
        0
      );
      await GateEntryPointService.updateGateEntryExtra(activeGateEntry.id, {
        grn_number: activeGateEntry.grn_number || "grn-skipped production job work",
        total_grn_qty: totalRec > 0 ? totalRec : activeGateEntry.total_grn_qty,
        material_type: matType,
        is_qc_required: qcVal,
      });
      setIsEditingRouting(false);
      toast.success(
        qcVal
          ? `Gate Entry #${activeGateEntry.gate_entry_no} routed to QC Pending Tab ✓`
          : `Gate Entry #${activeGateEntry.gate_entry_no} routed to Purchase Booking (QC Skipped) ✓`
      );
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update routing decision");
    } finally {
      setIsUpdatingRouting(false);
    }
  };

  // Settle shortage modal state
  const [settleModalItem, setSettleModalItem] = useState<JobWorkPlanItemResponse | null>(null);
  const [settleNote, setSettleNote] = useState("");
  const [settleShortageQty, setSettleShortageQty] = useState<number | "">("");
  const [isSettling, setIsSettling] = useState(false);

  const handleConfirmSettle = async () => {
    if (!settleModalItem) return;
    setIsSettling(true);
    try {
      const res = await JobWorkPlanService.settlePlanItem(
        plan.id,
        settleModalItem.id,
        settleNote.trim(),
        typeof settleShortageQty === "number" ? settleShortageQty : undefined
      );
      toast.success(res.message || `Settled shortage for ${settleModalItem.sku_code} ✓`);
      setSettleModalItem(null);
      setSettleNote("");
      setSettleShortageQty("");
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to settle shortage");
    } finally {
      setIsSettling(false);
    }
  };

  // Compute normalized gate receipts for active gate entry
  const gateReceipts = useMemo(() => {
    if (!activeGateEntry) return [];
    if (activeGateEntry.gate_receipts && activeGateEntry.gate_receipts.length > 0) {
      return activeGateEntry.gate_receipts;
    }
    // Fallback: parse identified_items if gate_receipts not yet returned
    if (activeGateEntry.identified_items) {
      let rawItems = activeGateEntry.identified_items;
      if (typeof rawItems === "string") {
        try {
          rawItems = JSON.parse(rawItems);
        } catch {
          rawItems = [];
        }
      }
      if (Array.isArray(rawItems)) {
        const valid = rawItems.filter(
          (i: any) => !i.__snapshot__ && (i.sku || i.product_name)
        );
        return valid.map((vi: any, idx: number) => {
          const matchingPlanItem = plan.items.find(
            (pi) =>
              (pi.sku_code && pi.sku_code.toUpperCase() === (vi.sku || "").toUpperCase()) ||
              String(pi.sku_id) === String(vi.skuid)
          );
          const recQty = Number(vi.received_qty || vi.qty || 0);

          const boms = (materials || []).flatMap((mat) => {
            const alloc = mat.allocations.find((a) => a.sku_id === matchingPlanItem?.sku_id);
            if (!alloc) return [];
            return [
              {
                component_id: mat.component_id,
                component_sku: mat.component_sku,
                component_name: mat.component_name,
                unit_bom_qty: mat.unit_bom_qty || 1,
                required_qty: Number((recQty * (mat.unit_bom_qty || 1)).toFixed(3)),
                uom: mat.uom,
              },
            ];
          });

          return {
            id: -(idx + 1),
            plan_id: plan.id,
            plan_item_id: matchingPlanItem?.id ?? null,
            gate_entry_id: activeGateEntry.id,
            sku_code: vi.sku || matchingPlanItem?.sku_code || "—",
            product_name: vi.product_name || matchingPlanItem?.sku_code || "—",
            plan_qty: matchingPlanItem?.qty ?? 0,
            received_qty: recQty,
            completed_qty: matchingPlanItem?.completed_qty ?? recQty,
            remaining_qty: Math.max(
              0,
              (matchingPlanItem?.qty || 0) - (matchingPlanItem?.completed_qty || recQty)
            ),
            is_settled: matchingPlanItem?.is_settled ?? false,
            settled_shortage_qty: matchingPlanItem?.settled_shortage_qty ?? 0,
            settlement_note: matchingPlanItem?.settlement_note ?? null,
            production_voucher_no: activeGateEntry.production_voucher_no ?? null,
            notes: null,
            bom_requirements: boms,
          } as JobWorkGateReceiptItem;
        });
      }
    }
    return [];
  }, [activeGateEntry, plan.items, materials]);

  // Overall Plan Metrics
  const totalUnits = useMemo(
    () => plan.items.reduce((acc, item) => acc + (Number(item.qty) || 0), 0),
    [plan.items]
  );
  const vendorList = useMemo(
    () => Array.from(new Set(plan.items.map((i) => i.vendor_name).filter(Boolean))),
    [plan.items]
  );

  // Compute highest stage achieved across all gate entries (or active entry)
  const ge = activeGateEntry;
  const isPrCreated = true;
  const isPrApproved = Boolean(plan.is_pr_approved);

  // STEP 3: Raw Material Outward - completed ONLY when all items are Final Issued
  const isFinalIssued = Boolean(
    plan.all_items_final_issued ||
    (plan.items &&
      plan.items.length > 0 &&
      plan.items.every(
        (it) =>
          it.material_issue_status === "Final Issued" ||
          (it as any).material_issue_status === "Final_Issued"
      ))
  );

  // PO Released Status
  const isPoReleased = Boolean(
    plan.is_po_released ||
    plan.po_drive_id ||
    (plan.released_pos && plan.released_pos.length > 0)
  );
  const poNumber =
    plan.po_number ||
    (plan.released_pos && plan.released_pos[0]?.po_number) ||
    ge?.po_number ||
    null;

  // Gate Entry for PO Added & Inwarded
  const isGateArrived = Boolean(ge && ge.gate_entry_no);
  const isInwarded = Boolean(
    ge &&
      (ge.is_received_by_owner ||
        ge.is_received_by_owner_at ||
        ge.is_physical_invoice_checked ||
        ge.grn_number ||
        ge.status === "closed" ||
        ge.status === "grn_done" ||
        ge.status === "pending_grn")
  );
  const isOwnerReceived = Boolean(
    ge && (ge.is_received_by_owner || ge.is_received_by_owner_at)
  );
  const isPhysicalInvoiceChecked = Boolean(
    ge && (ge.is_physical_invoice_checked || ge.physical_invoice_checked_at)
  );
  const isQcPassed = Boolean(ge && ge.qc_completed);
  const isQcPending = Boolean(ge && ge.is_qc_required && !ge.qc_completed);
  const isGrnCreated = Boolean(ge && (ge.grn_number || ge.grn_done_at));
  const isPurchaseBooked = Boolean(
    ge && (ge.purchase_booking_number || ge.purchase_booking_done_at)
  );
  const isClosed = Boolean(ge && (ge.closed_at || ge.status === "closed"));

  const allStages = [
    {
      id: 1,
      phase: "Phase 1: Planning",
      title: "Plan & PR Created",
      description: `PR #${plan.pr_id || plan.id} generated with ${plan.items.length} SKUs (${totalUnits.toLocaleString()} units)`,
      isDone: isPrCreated,
      isActive: isPrCreated && !isPrApproved,
      icon: FileText,
      timestamp: plan.created_at,
    },
    {
      id: 2,
      phase: "Phase 1: Planning",
      title: "PR Approved & Locked",
      description: isPrApproved
        ? "Management reviewed and approved subcontracting PR"
        : "Pending approval / review",
      isDone: isPrApproved,
      isActive: !isPrApproved,
      icon: ShieldCheck,
      timestamp: isPrApproved ? "Approved" : undefined,
    },
    {
      id: 3,
      phase: "Phase 2: Material Issue",
      title: "Raw Material Outward (Step 3)",
      description: isFinalIssued
        ? "All BOM raw materials Final Issued ✓ with outward Tally voucher"
        : "Raw material issue in progress (Step 3 completes only when all SKUs are Final Issued)",
      isDone: isFinalIssued,
      isActive: isPrApproved && !isFinalIssued,
      icon: Boxes,
      timestamp: isFinalIssued ? "Final Issued ✓" : undefined,
    },
    {
      id: 4,
      phase: "Phase 3: Procurement & PO",
      title: "Purchase Order (PO) Released",
      description: isPoReleased
        ? (poNumber
            ? `Purchase Order #${poNumber} released and dispatched to vendor`
            : "Purchase Order released and uploaded")
        : "Awaiting PO upload & release for subcontracting PR",
      isDone: isPoReleased,
      isActive: isFinalIssued && !isPoReleased,
      icon: FileCheck,
      timestamp: isPoReleased ? (poNumber ? `PO #${poNumber}` : "Released") : undefined,
    },
    {
      id: 5,
      phase: "Phase 3: Procurement & PO",
      title: "Vendor Subcontracting Active",
      description: isGateArrived
        ? "Goods finished and delivered by vendor to warehouse entrance"
        : `Job work processing at ${vendorList.join(", ") || "vendor workshop"}`,
      isDone: isGateArrived,
      isActive: isPoReleased && !isGateArrived,
      icon: Building,
    },
    {
      id: 6,
      phase: "Phase 4: Gate Inward",
      title: "Gate Entry for PO Added",
      description: isGateArrived
        ? `Gate Entry #${ge?.gate_entry_no} added for PO #${ge?.po_number || poNumber || "—"} (${ge?.no_of_packets ?? 0} Packets, Bill: ${ge?.bill_no || "—"})`
        : `Awaiting security gate entry log at factory entrance for PO ${poNumber ? `#${poNumber}` : ""}`,
      isDone: isGateArrived,
      isActive: isPoReleased && !isGateArrived,
      icon: Truck,
      timestamp: ge?.in_time,
    },
    {
      id: 7,
      phase: "Phase 4: Gate Inward",
      title: "Gate Entry Inwarded & Claimed",
      description: isInwarded
        ? `Gate Entry #${ge?.gate_entry_no} inwarded & received by department owner`
        : isGateArrived
        ? "Goods received at gate, awaiting department owner inward verification"
        : "Pending gate arrival",
      isDone: isInwarded,
      isActive: isGateArrived && !isInwarded,
      icon: PackageCheck,
      timestamp: ge?.is_received_by_owner_at,
    },
    {
      id: 8,
      phase: "Phase 4: Gate Inward",
      title: "Physical Invoice & Challan Check",
      description: isPhysicalInvoiceChecked
        ? "Physical invoice verified against delivery challan"
        : ge?.is_challan_flow
        ? "Challan flow active"
        : "Physical verification pending",
      isDone: isPhysicalInvoiceChecked,
      isActive: isOwnerReceived && !isPhysicalInvoiceChecked,
      icon: ClipboardCheck,
      timestamp: ge?.physical_invoice_checked_at || ge?.challan_uploaded_at,
    },
    {
      id: 9,
      phase: "Phase 5: Quality & GRN",
      title: "QC Inspection",
      description: isQcPassed
        ? "Quality Control inspection passed ✓"
        : isQcPending
        ? "QC inspection in progress / pending batch review"
        : ge?.is_qc_required === false
        ? "QC Exempt for this item"
        : "Awaiting QC check",
      isDone: isQcPassed,
      isActive: isPhysicalInvoiceChecked && !isQcPassed && isQcPending,
      icon: CheckCircle2,
    },
    {
      id: 10,
      phase: "Phase 5: Quality & GRN",
      title: "Goods Receipt Note (GRN)",
      description: isGrnCreated
        ? `GRN Created: #${ge?.grn_number || "Verified"} (Qty: ${ge?.total_grn_qty ? fmtQty(ge.total_grn_qty) : "Full"})`
        : "Pending GRN generation at warehouse",
      isDone: isGrnCreated,
      isActive: isQcPassed && !isGrnCreated,
      icon: FileCheck,
      timestamp: ge?.grn_done_at,
    },
    {
      id: 11,
      phase: "Phase 6: Accounting & Closure",
      title: "Inward Completed & Closed",
      description: isClosed
        ? `Gate entry closed and purchase booked in Tally #${ge?.purchase_booking_number || "Completed"}`
        : isPurchaseBooked
        ? `Purchase voucher booked in Tally #${ge?.purchase_booking_number || "Completed"}`
        : "Inward pipeline in progress",
      isDone: isClosed,
      isActive: isGrnCreated && !isClosed,
      icon: CheckCircle,
      timestamp: ge?.closed_at || ge?.purchase_booking_done_at,
    },
  ];

  return (
    <div className="space-y-6">
      {/* ── Top Header Card ─────────────────────────────────── */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="bg-indigo-600 text-white text-[10px] font-black uppercase px-3 py-0.5 rounded-full tracking-wider shadow-xs">
                End-to-End Lifecycle Tracking
              </span>
              {plan.pr_id && (
                <Link
                  href={`/procurement/prs/${plan.pr_id}`}
                  className="inline-flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full transition-all"
                >
                  <FileText className="w-3 h-3" />
                  PR #{plan.pr_id}
                  <ArrowUpRight className="w-2.5 h-2.5" />
                </Link>
              )}
              {inwardGateEntries.length > 0 ? (
                <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full">
                  {inwardGateEntries.length} Inward Shipment(s) Matched
                </span>
              ) : (
                <span className="bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full">
                  Awaiting Vendor Delivery
                </span>
              )}
            </div>
            <h2 className="text-2xl font-black uppercase italic tracking-tight text-slate-900 flex items-center gap-2.5">
              <Truck className="w-6 h-6 text-indigo-600" />
              Job Work PR → Gate Inward Full Pipeline Tracker
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Tracks the entire 11-stage subcontracting workflow: from PR generation and raw material dispatch to factory gate arrival, QC batch verification, GRN, and Tally purchase booking.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onRefresh}
              className="rounded-xl text-xs font-bold h-10 px-4 border-slate-200 hover:bg-slate-50 text-slate-700 shadow-xs"
            >
              <RefreshCcw className="w-3.5 h-3.5 mr-1.5" />
              Refresh Inward Status
            </Button>
          </div>
        </div>

        {/* ── High-Level 5 Phase Progress Bar ───────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* Phase 1: Planning & PR */}
          <div
            className={cn(
              "rounded-2xl p-3.5 border transition-all space-y-1 relative overflow-hidden",
              isPrApproved
                ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                : "bg-indigo-50/80 border-indigo-200 text-indigo-950"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                Phase 1
              </span>
              <CheckCircle2
                className={cn(
                  "w-3.5 h-3.5",
                  isPrApproved ? "text-emerald-600" : "text-indigo-600"
                )}
              />
            </div>
            <p className="text-xs font-black uppercase tracking-tight">Planning &amp; PR</p>
            <p className="text-[10px] font-medium text-slate-600">
              {isPrApproved ? "PR Approved ✓" : "PR Pending Approval"}
            </p>
          </div>

          {/* Phase 2: Raw Material Outward (Step 3) */}
          <div
            className={cn(
              "rounded-2xl p-3.5 border transition-all space-y-1 relative overflow-hidden",
              isFinalIssued
                ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                : isPrApproved
                ? "bg-amber-50/80 border-amber-200 text-amber-950"
                : "bg-slate-50 border-slate-200 opacity-70 text-slate-600"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                Step 3
              </span>
              {isFinalIssued ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : isPrApproved ? (
                <Clock className="w-3.5 h-3.5 text-amber-600 animate-spin" />
              ) : (
                <Boxes className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
            <p className="text-xs font-black uppercase tracking-tight">Material Outward</p>
            <p className="text-[10px] font-medium text-slate-600">
              {isFinalIssued ? "Final Issued ✓" : "Issue In Progress"}
            </p>
          </div>

          {/* Phase 3: PO Released */}
          <div
            className={cn(
              "rounded-2xl p-3.5 border transition-all space-y-1 relative overflow-hidden",
              isPoReleased
                ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                : isFinalIssued
                ? "bg-amber-50/80 border-amber-200 text-amber-950"
                : "bg-slate-50 border-slate-200 opacity-70 text-slate-600"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                Phase 3
              </span>
              {isPoReleased ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <FileCheck className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
            <p className="text-xs font-black uppercase tracking-tight">PO Released Status</p>
            <p className="text-[10px] font-medium text-slate-600">
              {isPoReleased
                ? poNumber
                  ? `PO #${poNumber} Released ✓`
                  : "PO Released ✓"
                : "Awaiting PO Release"}
            </p>
          </div>

          {/* Phase 4: Gate Entry for PO Inward */}
          <div
            className={cn(
              "rounded-2xl p-3.5 border transition-all space-y-1 relative overflow-hidden",
              isInwarded
                ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                : isGateArrived
                ? "bg-amber-50/80 border-amber-200 text-amber-950"
                : "bg-slate-50 border-slate-200 opacity-70 text-slate-600"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                Phase 4
              </span>
              {isInwarded ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : isGateArrived ? (
                <Truck className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
            <p className="text-xs font-black uppercase tracking-tight">Gate Entry Inward</p>
            <p className="text-[10px] font-medium text-slate-600">
              {isInwarded
                ? "Inward Verified ✓"
                : isGateArrived
                ? `Gate #${ge?.gate_entry_no} Logged`
                : poNumber
                ? `Awaiting PO #${poNumber} Gate`
                : "Awaiting Gate Arrival"}
            </p>
          </div>

          {/* Phase 5: QC, GRN & Closure */}
          <div
            className={cn(
              "rounded-2xl p-3.5 border transition-all space-y-1 relative overflow-hidden",
              isClosed
                ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                : isGrnCreated
                ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                : isQcPassed
                ? "bg-amber-50/80 border-amber-200 text-amber-950"
                : "bg-slate-50 border-slate-200 opacity-70 text-slate-600"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                Phase 5
              </span>
              {isClosed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : isGrnCreated ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-slate-400" />
              )}
            </div>
            <p className="text-xs font-black uppercase tracking-tight">Booking &amp; Closed</p>
            <p className="text-[10px] font-medium text-slate-600">
              {isClosed
                ? "Fully Closed ✓"
                : isPurchaseBooked
                ? "Tally Booked ✓"
                : isGrnCreated
                ? "GRN Verified ✓"
                : "Pending Intake"}
            </p>
          </div>
        </div>
      </div>

      {/* ── Multiple Gate Entry Selector Tabs (if > 1 shipment) ── */}
      {inwardGateEntries.length > 1 && (
        <div className="bg-slate-100 p-1.5 rounded-2xl border border-slate-200 flex items-center gap-2 overflow-x-auto">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-3 shrink-0">
            Select Gate Inward Shipment:
          </span>
          {inwardGateEntries.map((entry, idx) => {
            const isSelected =
              selectedGateEntryId === entry.id || (!selectedGateEntryId && idx === 0);
            const actionInfo = getGateEntryActionInfo(entry);
            return (
              <button
                key={entry.id}
                onClick={() => setSelectedGateEntryId(entry.id)}
                className={cn(
                  "px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2.5",
                  isSelected
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-700 hover:bg-slate-200/70"
                )}
              >
                <Truck className={cn("w-3.5 h-3.5", isSelected ? "text-indigo-400" : "text-slate-500")} />
                <span>Gate #{entry.gate_entry_no}</span>
                <span
                  className={cn(
                    "text-[9px] font-black uppercase px-2 py-0.5 rounded-full border flex items-center gap-1",
                    isSelected
                      ? "bg-white/20 text-white border-white/30"
                      : `${actionInfo.badgeClass}`
                  )}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full", actionInfo.dotClass)} />
                  {actionInfo.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Detailed 11-Stage Pipeline Stepper & Metadata ───── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Complete 11-Stage Vertical Stepper */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black uppercase tracking-tight text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" />
                11-Stage End-to-End Subcontracting Journey
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                Live step-by-step progress for PR #{plan.pr_id || plan.id}
                {ge && ` ➔ Gate Entry #${ge.gate_entry_no}`}
              </p>
            </div>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
              {allStages.filter((s) => s.isDone).length} of 11 Completed
            </span>
          </div>

          <div className="space-y-4">
            {allStages.map((stage, idx) => {
              const StageIcon = stage.icon;
              return (
                <div
                  key={stage.id}
                  className={cn(
                    "flex items-start gap-4 p-4 rounded-2xl border transition-all relative",
                    stage.isDone
                      ? "bg-emerald-50/40 border-emerald-200/80 shadow-xs"
                      : stage.isActive
                      ? "bg-amber-50/50 border-amber-300 ring-2 ring-amber-400/20 shadow-sm"
                      : "bg-slate-50/60 border-slate-200/70 opacity-60"
                  )}
                >
                  {/* Step Icon Badge */}
                  <div
                    className={cn(
                      "w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black shrink-0 transition-all shadow-xs",
                      stage.isDone
                        ? "bg-emerald-600 text-white"
                        : stage.isActive
                        ? "bg-amber-500 text-white animate-pulse"
                        : "bg-slate-200 text-slate-500"
                    )}
                  >
                    <StageIcon className="w-5 h-5" />
                  </div>

                  {/* Stage Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Step {stage.id} • {stage.phase}
                        </span>
                        {stage.isDone ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[9px] font-black">
                            Completed ✓
                          </Badge>
                        ) : stage.isActive ? (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[9px] font-black">
                            In Progress ✦
                          </Badge>
                        ) : (
                          <Badge className="bg-slate-100 text-slate-600 text-[9px] font-bold">
                            Upcoming
                          </Badge>
                        )}
                      </div>
                      {stage.timestamp && (
                        <span className="text-[10px] text-slate-500 font-semibold flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {typeof stage.timestamp === "string" && stage.timestamp.includes("T")
                            ? new Date(stage.timestamp).toLocaleString()
                            : stage.timestamp}
                        </span>
                      )}
                    </div>

                    <h4
                      className={cn(
                        "text-sm font-black uppercase tracking-tight mt-0.5",
                        stage.isDone
                          ? "text-emerald-950"
                          : stage.isActive
                          ? "text-amber-950"
                          : "text-slate-700"
                      )}
                    >
                      {stage.title}
                    </h4>

                    <p className="text-xs text-slate-600 font-medium mt-0.5">
                      {stage.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 1 Col: Active Gate Entry Detail Card & Actions */}
        <div className="space-y-6">
          {ge ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 font-black shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black uppercase text-slate-900">
                      Gate #{ge.gate_entry_no} Details
                    </h4>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">
                      Physical Receipt Log
                    </span>
                  </div>
                </div>
                <Badge className="bg-indigo-600 text-white text-[10px] font-bold uppercase">
                  {ge.status || "Received"}
                </Badge>
              </div>

              {/* Data Rows */}
              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Linked PO Number
                  </span>
                  <span className="font-black text-indigo-700 text-right">
                    {ge.po_number || poNumber || "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Inward Status
                  </span>
                  <span
                    className={cn(
                      "font-black text-right",
                      isInwarded ? "text-emerald-600" : "text-amber-600"
                    )}
                  >
                    {isInwarded
                      ? "Gate Entry Inwarded ✓"
                      : "Pending Inward Verification"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Vendor Name
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {ge.vendor_name || "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Carrier / Parcel Name
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {ge.parcel_name || "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    No. of Packets
                  </span>
                  <span className="font-black text-indigo-600 text-right text-sm">
                    {ge.no_of_packets ?? "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Challan / Bill No
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {ge.bill_no || "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    GRN Number
                  </span>
                  <span className="font-black text-emerald-700 text-right">
                    {ge.grn_number || "Pending"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Total GRN Qty
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {ge.total_grn_qty ? fmtQty(ge.total_grn_qty) : "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    QC Status
                  </span>
                  <span
                    className={cn(
                      "font-black text-right",
                      ge.qc_completed ? "text-emerald-600" : "text-amber-600"
                    )}
                  >
                    {ge.qc_completed
                      ? "QC Passed ✓"
                      : ge.is_qc_required
                      ? "QC Inspection Pending"
                      : "QC Exempt"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Tally Purchase Booking #
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {ge.purchase_booking_number || "Pending"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Gate Inward Time
                  </span>
                  <span className="font-medium text-slate-700 text-right">
                    {ge.in_time ? new Date(ge.in_time).toLocaleString() : "—"}
                  </span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-50">
                  <span className="text-slate-400 font-bold uppercase text-[10px]">
                    Warehouse Location
                  </span>
                  <span className="font-bold text-slate-800 text-right">
                    {ge.location || plan.location}
                  </span>
                </div>

                {ge.remarks && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-slate-600 mt-2">
                    <span className="font-bold text-[10px] text-slate-400 uppercase block mb-0.5">
                      Security &amp; Gate Notes
                    </span>
                    {ge.remarks}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center mx-auto text-amber-600">
                <Clock className="w-6 h-6 animate-spin" />
              </div>
              <h4 className="text-sm font-black uppercase text-slate-800">
                {isPoReleased ? "Awaiting Gate Entry for PO" : "Awaiting PO Release & Gate Inward"}
              </h4>
              <p className="text-xs text-slate-500">
                {isPoReleased
                  ? `PO #${poNumber || "Released"} is released. No gate entry matching PO #${poNumber || plan.pr_id} has arrived at the factory entrance yet. When received, the security gate log and QC details will populate here automatically.`
                  : `PR #${plan.pr_id} is awaiting PO release. Once materials are Final Issued (Step 3) and PO is released, vendor delivery to factory gate will be tracked here.`}
              </p>
              {isPoReleased && (
                <div className="inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold px-3 py-1 rounded-full mt-2">
                  <FileCheck className="w-3.5 h-3.5" />
                  <span>PO #{poNumber || "Released"} Released ✓</span>
                </div>
              )}
            </div>
          )}

          {/* Quick Action Box */}
          <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md space-y-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-400" />
              Quick Subcontracting Actions
            </h4>
            <div className="space-y-2">
              {plan.pr_id && (
                <Link href={`/procurement/prs/${plan.pr_id}`} className="block">
                  <Button
                    variant="outline"
                    className="w-full justify-between bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold text-xs h-10 rounded-xl"
                  >
                    <span>View PR #{plan.pr_id}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              )}
              <Button
                variant="outline"
                onClick={onRefresh}
                className="w-full justify-between bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold text-xs h-10 rounded-xl"
              >
                <span>Check Live Inward Status</span>
                <RefreshCcw className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* ── INWARDED FINISHED GOODS & PRODUCTION ENTRY (BOM ADJUSTED) ───── */}
      {ge && (
        <div className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="bg-indigo-600 text-white text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider shadow-xs">
                  Gate Entry #{ge.gate_entry_no}
                </span>
                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black uppercase">
                  {ge.status || "Received"}
                </Badge>
                {ge.po_number && (
                  <Badge className="bg-slate-100 text-slate-700 border-slate-200 text-[10px] font-bold">
                    PO #{ge.po_number}
                  </Badge>
                )}
                {activeGateEntry?.production_voucher_no && (
                  <Badge className="bg-purple-100 text-purple-800 border-purple-300 text-[10px] font-black flex items-center gap-1">
                    <Receipt className="w-3 h-3 text-purple-600" />
                    Voucher: {activeGateEntry.production_voucher_no}
                  </Badge>
                )}
              </div>
              <h3 className="text-xl font-black uppercase italic tracking-tight text-slate-900 flex items-center gap-2.5">
                <Boxes className="w-5 h-5 text-indigo-600" />
                Inward Finished Goods &amp; Production Entry
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Adjusted BOM raw material consumption calculated per received finished good quantity
              </p>
            </div>

            {/* Informational Guidance & Email Trigger Actions */}
            <div className="flex items-center gap-2 flex-wrap">
              {(!plan.is_returns_confirmed || isProductionEntryLocked) && (
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  onClick={() => handleRequestReturnEmail(ge.id)}
                  disabled={isRequestingEmail[String(ge.id)]}
                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200 text-xs font-bold rounded-xl h-9 px-3 flex items-center gap-1.5 shadow-2xs transition-all active:scale-95"
                  title={`Click to send an email to ${getLocationConfig(plan.location).returnsPersons} requesting return material entry`}
                >
                  {isRequestingEmail[String(ge.id)] ? (
                    <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5 text-indigo-600" />
                  )}
                  <span>{isRequestingEmail[String(ge.id)] ? "Sending Mail..." : `Remind ${getLocationConfig(plan.location).returnsPersons} for Returns (Email)`}</span>
                </Button>
              )}
              <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200/80 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-indigo-900 shrink-0">
                <Receipt className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Enter individual Tally Production Vouchers per SKU below</span>
              </div>
            </div>
          </div>

          {/* ── JOB WORK INWARD ROUTING & CLASSIFICATION (PRODUCTION MANAGER CONTROL) ── */}
          {(() => {
            const isInvoiceVerifiedByAbhishek = Boolean(
              ge.is_physical_invoice_checked || ge.physical_invoice_checked_at
            );
            const isRoutingDone = Boolean(
              ge.material_type && typeof ge.is_qc_required === "boolean"
            );

            // 1. Locked if Abhishek has not verified physical invoice
            if (!isInvoiceVerifiedByAbhishek) {
              return (
                <div className="bg-amber-50/80 border-2 border-amber-300 rounded-2xl p-5 space-y-3 shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-xs shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-black text-sm uppercase text-amber-950 tracking-tight flex items-center gap-2">
                        Awaiting Gate Invoice Verification ({getLocationConfig(plan.location).invoicePerson})
                        <Badge className="bg-amber-200/80 text-amber-900 border-amber-300 text-[10px] font-black uppercase">
                          Locked
                        </Badge>
                      </h4>
                      <p className="text-xs text-amber-900/90 font-medium mt-0.5">
                        {getLocationConfig(plan.location).invoicePerson} must verify the physical paper invoice for Gate Entry #{ge.gate_entry_no} at the factory gate before Production ({getLocationConfig(plan.location).inwardPerson} / {getLocationConfig(plan.location).productionPerson}) can classify Material Type (FG/SFG) or configure QC routing.
                      </p>
                    </div>
                  </div>
                </div>
              );
            }

            // 2. Completed & Locked state if already submitted and not in edit mode
            if (isRoutingDone && !isEditingRouting) {
              return (
                <div className="bg-gradient-to-r from-emerald-50/90 via-teal-50/50 to-emerald-50 border-2 border-emerald-300 rounded-2xl p-5 space-y-3 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-200/70 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-black text-sm uppercase text-emerald-950 tracking-tight flex items-center gap-2">
                          Inward Routing &amp; Quality Decision Completed ✓
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black uppercase">
                            Configured &amp; Locked
                          </Badge>
                        </h4>
                        <p className="text-[11px] text-emerald-800/80 font-medium">
                          Configured by Production for Gate #{ge.gate_entry_no}. User doesn&apos;t need to re-configure this.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isSendingInwardEmail}
                        onClick={handleSendInwardEmail}
                        className="bg-white hover:bg-emerald-50 text-emerald-900 border-emerald-300 font-bold text-xs h-8 px-3 rounded-xl shadow-xs shrink-0 flex items-center gap-1.5"
                        title="Send or resend email alert to Preksha, Bhuvi & Utsav with this parcel's SKUs"
                      >
                        {isSendingInwardEmail ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Mail className="w-3.5 h-3.5 text-emerald-700" />
                        )}
                        <span>Notify Team</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setIsEditingRouting(true)}
                        className="bg-white hover:bg-emerald-50 text-emerald-900 border-emerald-300 font-bold text-xs h-8 px-3 rounded-xl shadow-xs shrink-0 flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Change Routing</span>
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="bg-white/80 p-3 rounded-xl border border-emerald-200/80">
                      <span className="text-[10px] font-black uppercase text-slate-400 block mb-0.5">
                        Material Classification
                      </span>
                      <span className="text-xs font-black text-slate-900">
                        {ge.material_type || "3: Job Work FG"}
                      </span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {String(ge.material_type).startsWith("3")
                          ? "Finished Goods ➔ Vinculum Stock Inward"
                          : "Semi-Finished Goods ➔ In-House Production Floor"}
                      </span>
                    </div>
                    <div className="bg-white/80 p-3 rounded-xl border border-emerald-200/80">
                      <span className="text-[10px] font-black uppercase text-slate-400 block mb-0.5">
                        Quality Control Routing
                      </span>
                      <span
                        className={cn(
                          "text-xs font-black",
                          ge.is_qc_required ? "text-amber-700" : "text-emerald-700"
                        )}
                      >
                        {ge.is_qc_required
                          ? ge.qc_completed
                            ? "QC Inspection Passed ✓"
                            : "QC Inspection Pending (QC Tab)"
                          : "QC Skipped (Direct to Purchase Booking)"}
                      </span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {ge.is_qc_required
                          ? "Batch routed to Quality Control for physical inspection"
                          : "Pre-approved / direct to purchase booking without QC"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            // 3. Active editable state (if routing not yet chosen or user clicked Change Routing)
            return (
              <div className="bg-gradient-to-r from-indigo-50/70 via-purple-50/50 to-slate-50 border-2 border-indigo-200/90 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-indigo-600 text-white rounded-xl shadow-xs">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-black text-sm uppercase text-slate-900 tracking-tight flex items-center gap-2">
                        Job Work Quality &amp; Warehouse Destination Routing
                        {ge.is_qc_required === true ? (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-black uppercase">
                            QC Pending Flow
                          </Badge>
                        ) : ge.is_qc_required === false ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black uppercase">
                            QC Skipped (Direct PB)
                          </Badge>
                        ) : (
                          <Badge className="bg-slate-100 text-slate-700 border-slate-200 text-[10px] font-bold uppercase">
                            Pending Routing
                          </Badge>
                        )}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-medium">
                        Select material type classification and choose whether this inward batch requires inspection in QC Pending or bypasses QC directly to Purchase Booking.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSendingInwardEmail}
                      onClick={handleSendInwardEmail}
                      className="bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-200 font-bold text-xs h-9 px-3.5 rounded-xl shadow-xs shrink-0 flex items-center gap-1.5"
                      title="Send email alert to Preksha, Bhuvi & Utsav with this parcel's SKUs and QC routing prompt"
                    >
                      {isSendingInwardEmail ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Mail className="w-3.5 h-3.5 text-indigo-600" />
                      )}
                      <span>Email Preksha &amp; Bhuvi</span>
                    </Button>
                    {isRoutingDone && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setIsEditingRouting(false)}
                        className="text-slate-500 text-xs h-9 px-3 rounded-xl"
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      size="sm"
                      disabled={isUpdatingRouting}
                      onClick={() => handleUpdateRouting()}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs h-9 px-4 rounded-xl shadow-xs shrink-0 flex items-center gap-1.5"
                    >
                      {isUpdatingRouting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Save &amp; Lock Routing</span>
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Material Type Selector */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-black uppercase text-slate-700 flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-indigo-600" />
                      Material Type Classification <span className="text-rose-500">*</span>
                    </Label>
                    <Select
                      value={routingMaterialType}
                      onValueChange={(val) => {
                        setRoutingMaterialType(val);
                        handleUpdateRouting(undefined, val);
                      }}
                      disabled={isUpdatingRouting}
                    >
                      <SelectTrigger className="h-10 bg-white border-slate-200 text-xs font-bold">
                        <SelectValue placeholder="Select Material Type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="3: Job Work FG" className="text-xs font-bold">
                          3: Job Work FG (Finished Goods - Vinculum Stock)
                        </SelectItem>
                        <SelectItem value="4: Job Work SFG" className="text-xs font-bold">
                          4: Job Work SFG (Semi-Finished Goods - In-House Assembly)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-slate-500">
                      {routingMaterialType.startsWith("3")
                        ? "FG triggers warehouse approval email to Drashty & Preksha Ma'am for Vinculum stock receipt."
                        : "SFG stays on the production floor; no Vinculum stock inward email will be triggered."}
                    </p>
                  </div>

                  {/* QC Routing Choice */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-black uppercase text-slate-700 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                      QC Routing Decision <span className="text-rose-500">*</span>
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isUpdatingRouting}
                        onClick={() => {
                          setRoutingIsQcRequired(true);
                          handleUpdateRouting(true);
                        }}
                        className={cn(
                          "p-2.5 rounded-xl border text-left transition-all",
                          routingIsQcRequired
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                            : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                        )}
                      >
                        <span className="text-xs font-black uppercase block">Route to QC</span>
                        <span
                          className={cn(
                            "text-[10px] font-medium block mt-0.5",
                            routingIsQcRequired ? "text-indigo-100" : "text-slate-500"
                          )}
                        >
                          Inspect in QC Pending Tab
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isUpdatingRouting}
                        onClick={() => {
                          setRoutingIsQcRequired(false);
                          handleUpdateRouting(false);
                        }}
                        className={cn(
                          "p-2.5 rounded-xl border text-left transition-all",
                          !routingIsQcRequired
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                            : "bg-white text-slate-700 border-slate-200 hover:border-slate-300"
                        )}
                      >
                        <span className="text-xs font-black uppercase block">Skip QC</span>
                        <span
                          className={cn(
                            "text-[10px] font-medium block mt-0.5",
                            !routingIsQcRequired ? "text-indigo-100" : "text-slate-500"
                          )}
                        >
                          Go directly to Purchase Booking
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Received Finished Goods Items */}
          {gateReceipts.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-xs font-bold uppercase tracking-wider bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              No identified finished-goods items recorded yet for Gate Entry #{ge.gate_entry_no}
            </div>
          ) : (
            <div className="space-y-5">
              {gateReceipts.map((rcpt, rIdx) => {
                const matchingPlanItem = plan.items.find(
                  (pi) => pi.id === rcpt.plan_item_id || pi.sku_code === rcpt.sku_code
                );
                const planQty = matchingPlanItem?.qty ?? rcpt.plan_qty ?? 0;
                const completedQty = matchingPlanItem?.completed_qty ?? rcpt.completed_qty ?? rcpt.received_qty;
                const remainingQty = Math.max(0, planQty - completedQty);
                const isItemSettled = matchingPlanItem?.is_settled ?? rcpt.is_settled;
                const settlementNote = matchingPlanItem?.settlement_note ?? rcpt.settlement_note;

                return (
                  <div
                    key={rcpt.id || rIdx}
                    className="bg-slate-50/60 rounded-2xl border border-slate-200 p-5 space-y-4 hover:border-slate-300 transition-all"
                  >
                    {/* Item Top Row */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200/60 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 font-black text-xs flex items-center justify-center shrink-0">
                          {(rcpt.sku_code || "?").slice(0, 2)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black text-slate-900 uppercase">
                              {rcpt.sku_code}
                            </span>
                            {rcpt.production_voucher_no ? (
                              <Badge className="bg-purple-100 text-purple-800 border-purple-300 text-[10px] font-black flex items-center gap-1">
                                <Receipt className="w-3 h-3 text-purple-600" />
                                Voucher: {rcpt.production_voucher_no}
                              </Badge>
                            ) : (
                              <Badge className="bg-slate-100 text-slate-600 border-slate-200 text-[10px] font-bold">
                                Voucher Pending
                              </Badge>
                            )}
                            {isItemSettled ? (
                              <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-black">
                                Shortage Settled ✓
                              </Badge>
                            ) : completedQty >= planQty && planQty > 0 ? (
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-black">
                                Fully Completed ✓
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-bold">
                                Partial Inward ({fmtQty(completedQty)} / {fmtQty(planQty)})
                              </Badge>
                            )}
                          </div>
                          {rcpt.product_name && rcpt.product_name !== rcpt.sku_code && (
                            <p className="text-xs text-slate-500 font-medium truncate max-w-md">
                              {rcpt.product_name}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Quantities summary, Per-SKU Voucher Input & Settle Action */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-right">
                          <span className="text-[9px] font-black uppercase text-slate-400 block">
                            Inwarded in this Entry
                          </span>
                          <span className="text-sm font-black text-indigo-600 font-mono">
                            {fmtQty(rcpt.received_qty)} Units
                          </span>
                        </div>

                        <div className="bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-right">
                          <span className="text-[9px] font-black uppercase text-slate-400 block">
                            Cumulative Inward
                          </span>
                          <span className="text-sm font-black text-slate-800 font-mono">
                            {fmtQty(completedQty)} / {fmtQty(planQty)}
                          </span>
                        </div>

                        {/* Per-SKU Production Entry Voucher Input Box */}
                        {(() => {
                          const isRcptReturnsConfirmed = Boolean(matchingPlanItem?.is_returns_confirmed);
                          const isRcptProductionLocked = isPlanFinalQtyCompleted && !isRcptReturnsConfirmed;

                          return isRcptProductionLocked ? (
                            <div className="flex items-center gap-2.5 bg-amber-50 border border-amber-300 text-amber-950 px-3 py-1.5 rounded-xl shadow-2xs">
                              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                              <div className="text-left">
                                <span className="text-[9px] font-black uppercase text-amber-800 block leading-none">
                                  Locked for {getLocationConfig(plan.location).productionPerson}
                                </span>
                                <span className="text-[10px] font-semibold text-amber-900 block mt-0.5">
                                  {getLocationConfig(plan.location).returnsPersons} must confirm final return material for {rcpt.sku_code} first
                                </span>
                              </div>
                              <Button
                                size="sm"
                                type="button"
                                onClick={() => handleRequestReturnEmail(ge.id, rcpt.sku_code || undefined)}
                                disabled={isRequestingEmail[String(ge.id)]}
                                className="bg-amber-600 hover:bg-amber-700 text-white font-black text-[10px] uppercase tracking-wider rounded-lg h-7 px-2.5 flex items-center gap-1 shadow-2xs transition-all shrink-0 ml-1 active:scale-95"
                                title={`Click to trigger an email to ${getLocationConfig(plan.location).returnsPersons} requesting return material entry`}
                              >
                                {isRequestingEmail[String(ge.id)] ? (
                                  <RefreshCcw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Mail className="w-3 h-3" />
                                )}
                                <span>{isRequestingEmail[String(ge.id)] ? "Sending..." : `Notify ${getLocationConfig(plan.location).returnsPersons} (Email)`}</span>
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
                              <Receipt className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <div className="flex flex-col">
                                <span className="text-[9px] font-black uppercase text-slate-400 leading-none mb-0.5">
                                  Tally Voucher
                                </span>
                                <input
                                  type="text"
                                  value={skuVoucherInputs[String(rcpt.id)] ?? rcpt.production_voucher_no ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSkuVoucherInputs((prev) => ({ ...prev, [String(rcpt.id)]: val }));
                                  }}
                                  placeholder="e.g. JW-PROD-001"
                                  className="text-xs font-black text-slate-800 bg-transparent border-none outline-none focus:ring-0 p-0 w-28 sm:w-36 placeholder:font-normal placeholder:text-slate-300"
                                />
                              </div>
                              <Button
                                size="sm"
                                onClick={() => handleSaveSkuVoucher(rcpt)}
                                disabled={
                                  savingSkuVoucher[String(rcpt.id)] ||
                                  !(skuVoucherInputs[String(rcpt.id)] ?? rcpt.production_voucher_no ?? "").trim()
                                }
                                className="h-7 px-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-black text-[10px] uppercase tracking-wider rounded-lg transition-all flex items-center gap-1 shadow-2xs"
                              >
                                {savingSkuVoucher[String(rcpt.id)] ? (
                                  <RefreshCcw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Save className="w-3 h-3" />
                                )}
                                <span>Save</span>
                              </Button>
                            </div>
                          );
                        })()}

                        {remainingQty > 0 && !isItemSettled && matchingPlanItem && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSettleModalItem(matchingPlanItem);
                              setSettleShortageQty(remainingQty);
                              setSettleNote("");
                            }}
                            className="bg-white hover:bg-rose-50 text-rose-700 border-rose-200 text-xs font-bold rounded-xl h-9 px-3"
                          >
                            <AlertCircle className="w-3.5 h-3.5 mr-1" />
                            Settle Shortage ({fmtQty(remainingQty)} pcs)
                          </Button>
                        )}

                        {isItemSettled && settlementNote && (
                          <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1 font-semibold max-w-xs">
                            <span className="font-bold uppercase text-[9px] block">Shortage Note:</span>
                            {settlementNote}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* BOM Raw Material Consumption Table for Received Qty */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-indigo-600" />
                          BOM Consumption for Received Lot ({fmtQty(rcpt.received_qty)} units):
                        </span>
                        <span className="text-[10px] text-slate-400 font-semibold">
                          Required in Tally/ERP Production Entry
                        </span>
                      </div>

                      {rcpt.bom_requirements && rcpt.bom_requirements.length > 0 ? (
                        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-2xs">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-100 bg-slate-50/50">
                                <th className="text-left font-black uppercase text-[10px] text-slate-400 py-2 pl-4">
                                  Raw Material Component
                                </th>
                                <th className="text-center font-black uppercase text-[10px] text-slate-400 py-2">
                                  Unit Recipe (per FG)
                                </th>
                                <th className="text-center font-black uppercase text-[10px] text-emerald-700 py-2">
                                  BOM Consumption for this Lot
                                </th>
                                <th className="text-center font-black uppercase text-[10px] text-slate-400 py-2 pr-4">
                                  UOM
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {rcpt.bom_requirements.map((bom, bIdx) => (
                                <tr key={bIdx} className="hover:bg-slate-50/60">
                                  <td className="py-2.5 pl-4 font-bold text-slate-800">
                                    <div className="font-mono text-indigo-600 font-black">
                                      {bom.component_sku}
                                    </div>
                                    {bom.component_name && bom.component_name !== bom.component_sku && (
                                      <div className="text-[11px] text-slate-500 font-normal">
                                        {bom.component_name}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 text-center font-mono font-bold text-slate-600">
                                    {bom.unit_bom_qty}
                                  </td>
                                  <td className="py-2.5 text-center font-mono font-black text-emerald-700 bg-emerald-50/40">
                                    {fmtQty(bom.required_qty)}
                                  </td>
                                  <td className="py-2.5 text-center text-slate-500 font-semibold pr-4">
                                    {bom.uom}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="p-3 bg-white rounded-xl border border-slate-200 text-slate-400 text-xs italic">
                          No BOM recipe configured for {rcpt.sku_code}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Settle Shortage Dialog */}
      {settleModalItem && (
        <Dialog open={Boolean(settleModalItem)} onOpenChange={(open) => !open && setSettleModalItem(null)}>
          <DialogContent className="max-w-md rounded-3xl p-6">
            <DialogHeader className="border-b border-slate-100 pb-3">
              <DialogTitle className="text-base font-black uppercase text-slate-900 flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-rose-600" />
                Settle Remaining Shortage
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-3">
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-1">
                <span className="text-[10px] font-black uppercase text-slate-400">SKU</span>
                <p className="text-sm font-black text-slate-800">{settleModalItem.sku_code}</p>
                <div className="flex justify-between text-xs text-slate-600 pt-1 border-t border-slate-200/60 mt-1">
                  <span>Planned: <strong>{fmtQty(settleModalItem.qty)}</strong></span>
                  <span>Completed: <strong>{fmtQty(settleModalItem.completed_qty || 0)}</strong></span>
                  <span className="text-rose-600 font-bold">
                    Shortage: {fmtQty(Math.max(0, settleModalItem.qty - (settleModalItem.completed_qty || 0)))}
                  </span>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[11px] text-amber-900 font-medium">
                💡 <strong>Dynamic BOM Recalculation:</strong> Settling shortage will finalize this SKU at {fmtQty(settleModalItem.completed_qty || 0)} units. The BOM required quantities in Raw Material Issue will automatically recalculate from {fmtQty(settleModalItem.qty)} to {fmtQty(settleModalItem.completed_qty || 0)} units, enabling Prahlad to enter the return material entry for the balance unconsumed stock.
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Shortage Quantity to Settle / Write-off</Label>
                <Input
                  type="number"
                  value={settleShortageQty}
                  onChange={(e) => setSettleShortageQty(e.target.value === "" ? "" : Number(e.target.value))}
                  className="h-10 rounded-xl text-sm font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Settlement Reason / Note</Label>
                <Input
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g. Vendor fabric defect / Short delivery write-off"
                  className="h-10 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSettleModalItem(null)}
                className="rounded-xl text-xs font-bold"
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmSettle}
                disabled={isSettling}
                className="bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider rounded-xl px-4"
              >
                {isSettling ? "Settling..." : "Confirm & Settle Shortage"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ── Main DetailView component ──────────────────────────────────
export default function JobWorkPlanDetailView({
  plan,
  materials = [],
  issueRecords = [],
  inwardGateEntries = [],
  products,
  vendors,
  isLoadingProducts = false,
  isLoadingVendors = false,
  isLoadingMaterials = false,
  isLoadingInward = false,
  onRefresh,
  onIssuesSaved,
}: JobWorkPlanDetailViewProps) {
  const searchParams = useSearchParams();
  const initialTab = searchParams?.get("tab") || "jw-plan";
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    const tabParam = searchParams?.get("tab");
    if (tabParam && ["jw-plan", "material-issue", "inward-tracking"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isCheckingEdit, setIsCheckingEdit] = useState(false);
  const [skuSearch, setSkuSearch] = useState("");
  const [globalPreviewImage, setGlobalPreviewImage] = useState<ImagePreviewItem | null>(null);

  const mainProductMap = useMemo(() => {
    const map = new Map<string, any>();
    if (Array.isArray(products)) {
      products.forEach((p) => {
        if (p?.sku) {
          map.set(p.sku.toLowerCase().trim(), p);
        }
      });
    }
    return map;
  }, [products]);

  const [isClosureDialogOpen, setIsClosureDialogOpen] = useState(false);
  const [closureNote, setClosureNote] = useState("");
  const [isSettlingShortagesOnClose, setIsSettlingShortagesOnClose] = useState(true);
  const [isClosingPlan, setIsClosingPlan] = useState(false);

  const totalCompletedUnits = useMemo(
    () => plan.items.reduce((acc, item) => acc + (Number(item.completed_qty) || 0), 0),
    [plan.items]
  );
  const totalShortageUnits = useMemo(
    () =>
      plan.items.reduce(
        (acc, item) =>
          acc +
          Math.max(
            0,
            (Number(item.qty) || 0) - (Number(item.completed_qty) || 0)
          ),
        0
      ),
    [plan.items]
  );

  const handleConfirmClosePlan = async () => {
    setIsClosingPlan(true);
    try {
      const res = await JobWorkPlanService.closePlan(plan.id, {
        closure_note: closureNote.trim() || undefined,
        settle_shortages: isSettlingShortagesOnClose,
        force: true, // Allow production manager to finalize closure
      });
      toast.success(res.message || "Job Work Plan formally closed and completed ✓");
      setIsClosureDialogOpen(false);
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || "Failed to close plan");
    } finally {
      setIsClosingPlan(false);
    }
  };

  const handleStartEdit = async () => {
    setIsCheckingEdit(true);
    try {
      const res = await JobWorkPlanService.getPlanById(plan.id);
      if (res.data?.is_pr_approved) {
        toast.error(
          "Cannot edit: Linked PR has already been reviewed or approved and is locked."
        );
        onRefresh();
        return;
      }
      setIsEditOpen(true);
    } catch {
      toast.error("Failed to verify plan status. Please try again.");
    } finally {
      setIsCheckingEdit(false);
    }
  };

  // ── KPI calculations
  const totalQuantity = useMemo(
    () => plan.items.reduce((acc, item) => acc + (Number(item.qty) || 0), 0),
    [plan.items]
  );
  const totalVendorRateValue = useMemo(
    () =>
      plan.items.reduce(
        (acc, item) =>
          acc + (Number(item.qty) || 0) * (Number(item.vendor_rate) || 0),
        0
      ),
    [plan.items]
  );
  const distinctVendors = useMemo(
    () => Array.from(new Set(plan.items.map((i) => i.vendor_name).filter(Boolean))),
    [plan.items]
  );

  const isPrApproved = Boolean(plan.is_pr_approved);
  const canEdit = !isPrApproved;

  const isPoReleased = Boolean(plan.po_drive_id);

  const handleDownloadPO = (
    downloadUrl?: string | null,
    targetPoNumber?: string | null
  ) => {
    const url = downloadUrl || plan.po_download_link;
    if (!url) {
      toast.error("Purchase Order document link is not available yet.");
      return;
    }
    const cleanPoNumber = (
      targetPoNumber ||
      plan.po_number ||
      `PO_Plan_${plan.id}`
    ).replace(/[/\\?%*:|"<>]/g, "_");

    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.download = cleanPoNumber.endsWith(".pdf") ? cleanPoNumber : `${cleanPoNumber}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success("Purchase Order download initiated");
  };

  // ── Filtered line items for Tab 1
  const filteredItems = useMemo(() => {
    if (!skuSearch.trim()) return plan.items;
    const q = skuSearch.toLowerCase().trim();
    return plan.items.filter(
      (item) =>
        (item.sku_code || "").toLowerCase().includes(q) ||
        (item.vendor_name || "").toLowerCase().includes(q) ||
        (item.process_type || "").toLowerCase().includes(q)
    );
  }, [plan.items, skuSearch]);

  // ── editInitialData
  const editInitialData = useMemo(() => {
    return {
      id: plan.id,
      pr_id: plan.pr_id || undefined,
      planName: plan.plan_name,
      location: plan.location,
      items: plan.items.map((item) => ({
        sku_id: item.sku_id,
        sku_code: item.sku_code,
        qty: item.qty,
        vendor_id: item.vendor_id ? String(item.vendor_id) : "",
        vendor_name: item.vendor_name || "",
        vendor_rate: item.vendor_rate,
        process_type: item.process_type || "Stitching",
        deadline: item.deadline || undefined,
        remarks: item.remarks || "",
        bom_components: [],
        selected_bom_ids: [],
        bom_expanded: false,
        // Pass the saved BOM data returned by the API so that
        // CreateJobWorkForm can restore previous selections on edit.
        ...(item.saved_bom && item.saved_bom.length > 0
          ? { saved_bom: item.saved_bom }
          : {}),
      })),
    };
  }, [plan]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* ── HEADER CARD ─────────────────────────────────────── */}
      <div className="bg-slate-900 text-white p-6 md:p-8 rounded-[2.5rem] shadow-xl border-b-4 border-indigo-500/40 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 text-[10px] font-black uppercase px-3 py-0.5 rounded-full">
                Job Work Subcontracting
              </span>
              {plan.pr_id && (
                <Link
                  href={`/procurement/prs/${plan.pr_id}`}
                  className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-400/40 text-[10px] font-black uppercase tracking-wider px-3 py-0.5 rounded-full shadow-sm transition-all"
                >
                  <FileText className="w-3 h-3" />
                  PR #{plan.pr_id}
                </Link>
              )}
              {isPrApproved ? (
                <span className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3 h-3" />
                  PR Approved (Locked)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                  <Clock className="w-3 h-3" />
                  PR Pending Approval (Editable)
                </span>
              )}
              {plan.status === "Completed" ? (
                <span className="inline-flex items-center gap-1 bg-emerald-500 text-white border border-emerald-400 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full shadow-xs">
                  <CheckCircle2 className="w-3 h-3" />
                  Job Work Plan Completed ✓
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full">
                  Status: {plan.status || "In Progress"}
                </span>
              )}
            </div>

            <h1 className="text-3xl md:text-4xl font-black uppercase italic tracking-tight">
              {plan.plan_name}
            </h1>

            <div className="flex items-center gap-4 text-xs font-medium text-slate-300 flex-wrap pt-1">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                {new Date(plan.created_at).toLocaleDateString()}
              </span>
              <span>•</span>
              <span className="text-white font-bold">{plan.location}</span>
              <span>•</span>
              <span>{plan.items.length} SKUs</span>
              <span>•</span>
              <span>{totalQuantity.toLocaleString()} Total Units</span>
              {distinctVendors.length > 0 && (
                <>
                  <span>•</span>
                  <span className="text-indigo-300 font-bold flex items-center gap-1">
                    <Building className="w-3.5 h-3.5" />
                    {distinctVendors.join(", ")}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3">
            {canEdit && (
              <Button
                disabled={isCheckingEdit}
                onClick={handleStartEdit}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase text-[11px] tracking-wider px-6 h-12 rounded-2xl shadow-lg transition-all active:scale-95 flex items-center gap-2"
              >
                {isCheckingEdit ? (
                  <RefreshCcw className="w-4 h-4 animate-spin" />
                ) : (
                  <Edit3 className="w-4 h-4" />
                )}
                {isCheckingEdit ? "Checking..." : "Edit Plan"}
              </Button>
            )}
            {isPoReleased &&
              (plan.released_pos && plan.released_pos.length > 1 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className="bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40 hover:border-emerald-500/60 font-bold text-xs h-12 px-4 rounded-2xl transition-all shadow-sm active:scale-95 flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4 text-emerald-300" />
                      <span>Download PO</span>
                      <ChevronDown className="w-3.5 h-3.5 opacity-70 ml-0.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="bg-slate-900 border-slate-700 text-white min-w-[200px]"
                  >
                    {plan.released_pos.map((po) => (
                      <DropdownMenuItem
                        key={po.mr_id}
                        onClick={() =>
                          handleDownloadPO(
                            po.po_download_link,
                            po.po_number
                          )
                        }
                        className="flex items-center justify-between text-xs py-2 px-3 hover:bg-slate-800 cursor-pointer text-slate-200 hover:text-white"
                      >
                        <span className="font-semibold">
                          {po.po_number || `PO (MR #${po.mr_id})`}
                        </span>
                        <Download className="w-3.5 h-3.5 ml-2 text-emerald-400" />
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button
                  variant="outline"
                  onClick={() =>
                    handleDownloadPO(
                      plan.po_download_link,
                      plan.po_number
                    )
                  }
                  className="bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40 hover:border-emerald-500/60 font-bold text-xs h-12 px-4 rounded-2xl transition-all shadow-sm active:scale-95 flex items-center gap-2"
                >
                  <Download className="w-4 h-4 text-emerald-300" />
                  <span>Download PO</span>
                </Button>
              ))}

            {/* Complete / Close Job Work Plan Action */}
            {plan.status === "Completed" || plan.is_completed ? (
              <Button
                variant="outline"
                onClick={() => setIsClosureDialogOpen(true)}
                className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-bold text-xs h-12 px-4 rounded-2xl transition-all flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Completed Plan Details</span>
              </Button>
            ) : (
              <Button
                onClick={() => setIsClosureDialogOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-black uppercase text-[11px] tracking-wider px-5 h-12 rounded-2xl shadow-lg transition-all active:scale-95 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Complete Plan</span>
              </Button>
            )}

            <Button
              variant="outline"
              onClick={onRefresh}
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 font-bold text-xs h-12 px-4 rounded-2xl transition-all"
            >
              <RefreshCcw className="w-4 h-4 mr-1.5" />
              Refresh
            </Button>
          </div>
        </div>
        {/* Abstract Glow */}
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* ── KPI METRICS ──────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Allocated SKUs
          </span>
          <p className="text-2xl font-black text-slate-800 font-mono">{plan.items.length}</p>
        </div>
        <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Total Production Units
          </span>
          <p className="text-2xl font-black text-indigo-600 font-mono">
            {totalQuantity.toLocaleString()}
          </p>
        </div>
        <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Total Est. Vendor Rate
          </span>
          <p className="text-2xl font-black text-slate-800 font-mono">
            ₹{totalVendorRateValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </p>
        </div>
        <div className="bg-white p-4 md:p-5 rounded-2xl border border-slate-100 shadow-xs space-y-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Assigned Vendors
          </span>
          <p className="text-2xl font-black text-slate-800 font-mono">{distinctVendors.length}</p>
        </div>
      </div>

      {/* ── TABS NAVIGATION ──────────────────────────────────── */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="bg-slate-100 p-1.5 rounded-2xl h-14 border border-slate-200/60 max-w-2xl grid grid-cols-3">
          <TabsTrigger
            value="jw-plan"
            className="rounded-xl font-black uppercase text-[11px] tracking-wider data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all h-full"
          >
            JW Plan
          </TabsTrigger>
          <TabsTrigger
            value="material-issue"
            className="rounded-xl font-black uppercase text-[11px] tracking-wider data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all h-full flex items-center gap-1.5"
          >
            Material Issued
            {inwardGateEntries.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            )}
          </TabsTrigger>
          <TabsTrigger
            value="inward-tracking"
            className="rounded-xl font-black uppercase text-[11px] tracking-wider data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-lg transition-all h-full flex items-center gap-1.5"
          >
            PR → Inward Flow
            {inwardGateEntries.length > 0 && (
              <span className="bg-indigo-600 text-white text-[9px] font-bold px-1.5 py-0.2 rounded-full">
                {inwardGateEntries.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ══ TAB 1: JW Plan ══════════════════════════════════ */}
        <TabsContent value="jw-plan" className="space-y-4">
          <div className="bg-white border border-slate-100 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 bg-slate-50/80 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="relative w-full max-w-sm">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Filter by SKU, Vendor, or Process..."
                  className="pl-10 h-10 bg-white border-slate-200 rounded-xl text-xs font-medium focus:ring-indigo-500"
                />
              </div>
              <div className="text-xs text-slate-500 font-bold uppercase tracking-wider">
                Showing {filteredItems.length} of {plan.items.length} SKUs
              </div>
            </div>

            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow className="border-slate-100">
                  <TableHead className="text-[10px] font-black uppercase text-slate-400 py-3 pl-6">
                    Product / SKU
                  </TableHead>
                  <TableHead className="text-center text-[10px] font-black uppercase text-slate-400">
                    Qty
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Vendor
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Vendor Rate
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Process
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Deadline
                  </TableHead>
                  <TableHead className="text-[10px] font-black uppercase text-slate-400">
                    Remarks
                  </TableHead>
                  <TableHead className="text-right text-[10px] font-black uppercase text-slate-400 pr-6">
                    Est. Total
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((item, idx) => {
                  const estTotal = (item.qty || 0) * (item.vendor_rate || 0);
                  return (
                    <TableRow key={idx} className="border-slate-100 hover:bg-slate-50/50">
                      <TableCell className="font-bold text-slate-800 pl-6 text-sm">
                        <div className="flex items-center gap-3">
                          <div
                            onClick={() => {
                              const itImg =
                                item.image_url ||
                                mainProductMap.get(item.sku_code?.toLowerCase().trim())?.image_url;
                              if (itImg) {
                                setGlobalPreviewImage({
                                  url: itImg,
                                  title: item.sku_code,
                                  sku: item.sku_code,
                                  targetQty: item.qty,
                                });
                              }
                            }}
                            className={cn(
                              "w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[10px] font-black text-slate-400 shrink-0 overflow-hidden border border-slate-200",
                              (item.image_url ||
                                mainProductMap.get(item.sku_code?.toLowerCase().trim())?.image_url)
                                ? "cursor-pointer hover:border-indigo-400 transition-all group"
                                : ""
                            )}
                            title="Click to zoom image"
                          >
                            {(() => {
                              const itImg =
                                item.image_url ||
                                mainProductMap.get(item.sku_code?.toLowerCase().trim())?.image_url;
                              return itImg ? (
                                <CachedImage
                                  src={itImg}
                                  alt={item.sku_code}
                                  className="w-full h-full object-cover rounded-xl group-hover:scale-105 transition-transform"
                                  skeletonClassName="w-full h-full rounded-xl"
                                />
                              ) : (
                                (item.sku_code || "?").slice(0, 2)
                              );
                            })()}
                          </div>
                          <span>{item.sku_code}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-black text-indigo-600 text-sm">
                        {item.qty?.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-700">
                        {item.vendor_name || (
                          <span className="text-slate-400 italic">Not Assigned</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-bold text-slate-800">
                        {item.vendor_rate !== undefined && item.vendor_rate > 0 ? (
                          <span>₹{item.vendor_rate.toFixed(2)}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-700">
                        {item.process_type ? (
                          <span className="bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-md text-[11px] font-semibold">
                            {item.process_type}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-600">
                        {item.deadline ? (
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {item.deadline}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 max-w-[220px]">
                        {item.remarks ? (
                          <span className="break-words">{item.remarks}</span>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-bold text-slate-800 pr-6 text-xs">
                        {estTotal > 0 ? `₹${estTotal.toFixed(2)}` : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* ══ TAB 2: MATERIAL ISSUE ALLOCATOR ════════════════ */}
        <TabsContent value="material-issue">
          <MaterialIssueAllocator
            plan={plan}
            materials={materials}
            issueRecords={issueRecords}
            inwardGateEntries={inwardGateEntries}
            products={products}
            isLoading={isLoadingMaterials}
            onSaved={onIssuesSaved || (() => {})}
            onNavigateToInward={() => setActiveTab("inward-tracking")}
          />
        </TabsContent>

        {/* ══ TAB 3: PR TO INWARD FLOW DASHBOARD ══════════════ */}
        <TabsContent value="inward-tracking">
          <InwardFlowDashboard
            plan={plan}
            materials={materials}
            inwardGateEntries={inwardGateEntries}
            isLoading={isLoadingInward}
            onRefresh={onRefresh}
          />
        </TabsContent>
      </Tabs>

      {/* ── EDIT DIALOG ─────────────────────────────────────── */}
      {canEdit && (
        <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
          <DialogContent className="max-w-[85vw] w-[85vw] max-h-[90vh] overflow-y-auto rounded-[3rem] border-none shadow-[0_0_100px_rgba(0,0,0,0.4)]">
            <DialogHeader className="pb-4 border-b border-slate-100">
              <DialogTitle className="text-2xl font-black uppercase italic tracking-tight text-slate-800 flex items-center gap-2">
                <Edit3 className="w-6 h-6 text-indigo-600" />
                Edit Job Work Plan &amp; Synchronize PR
              </DialogTitle>
            </DialogHeader>
            <div className="py-4">
              <CreateJobWorkForm
                products={products}
                vendors={vendors}
                isLoadingProducts={isLoadingProducts}
                isLoadingVendors={isLoadingVendors}
                isEdit={true}
                initialData={editInitialData}
                onSuccess={() => {}}
                onEditSuccess={() => {
                  setIsEditOpen(false);
                  onRefresh();
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ── GLOBAL IMAGE PREVIEW DIALOG ────────────────────── */}
      <ProductImagePreviewDialog
        item={globalPreviewImage}
        onClose={() => setGlobalPreviewImage(null)}
      />

      {/* ── JOB WORK PLAN CLOSURE DIALOG ───────────────────────── */}
      <Dialog
        open={isClosureDialogOpen}
        onOpenChange={(open) => !open && setIsClosureDialogOpen(false)}
      >
        <DialogContent className="max-w-lg rounded-3xl p-6 md:p-8 space-y-4">
          <DialogHeader className="border-b border-slate-100 pb-4">
            <DialogTitle className="text-xl font-black uppercase tracking-tight text-slate-900 flex items-center gap-2.5">
              <PackageCheck className="w-6 h-6 text-emerald-600" />
              {plan.status === "Completed"
                ? "Job Work Plan Closure Record"
                : "Formally Close Job Work Plan"}
            </DialogTitle>
          </DialogHeader>

          {plan.status === "Completed" ? (
            <div className="space-y-4 py-2">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-black text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>Job Work Plan Successfully Completed &amp; Closed ✓</span>
                </div>
                {plan.closed_at && (
                  <p className="text-xs text-emerald-800 font-medium">
                    Closed on: {new Date(plan.closed_at).toLocaleString()}
                  </p>
                )}
                {plan.closure_notes && (
                  <p className="text-xs text-emerald-950 font-semibold bg-white/70 p-2.5 rounded-xl border border-emerald-100 mt-2">
                    Note: {plan.closure_notes}
                  </p>
                )}
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Target</span>
                  <span className="text-base font-black text-slate-800">{fmtQty(totalQuantity)}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Inwarded</span>
                  <span className="text-base font-black text-emerald-700">{fmtQty(totalCompletedUnits)}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Settled Shortage</span>
                  <span className="text-base font-black text-rose-600">{fmtQty(totalShortageUnits)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 py-2 text-xs">
              <p className="text-slate-600 font-medium">
                Closing this Job Work Plan locks the subcontracting PR, reconciles finished goods intake, and records final raw material consumption for accounting and Tally.
              </p>

              {/* Quantities Overview */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Target Qty</span>
                  <span className="text-sm font-black text-slate-800">{fmtQty(totalQuantity)}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Inwarded</span>
                  <span className="text-sm font-black text-emerald-700">{fmtQty(totalCompletedUnits)}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Shortage</span>
                  <span
                    className={cn(
                      "text-sm font-black",
                      totalShortageUnits > 0 ? "text-rose-600" : "text-slate-500"
                    )}
                  >
                    {fmtQty(totalShortageUnits)}
                  </span>
                </div>
              </div>

              {/* Status Checklist */}
              <div className="space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                  Closure Checklist
                </span>

                <div className="flex items-center justify-between">
                  <span className="text-slate-700 font-semibold flex items-center gap-2">
                    <Truck className="w-3.5 h-3.5 text-indigo-600" />
                    Gate Inwards Received ({inwardGateEntries.length} Gate Entries)
                  </span>
                  <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-bold">
                    ✓ Arrived
                  </Badge>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-700 font-semibold flex items-center gap-2">
                    <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                    Raw Material Returns Reconciled ({getLocationConfig(plan.location).returnsPersons})
                  </span>
                  {plan.is_returns_confirmed ? (
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-bold">
                      ✓ Confirmed
                    </Badge>
                  ) : (
                    <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-bold">
                      ⚠️ Pending {getLocationConfig(plan.location).returnsPersons}
                    </Badge>
                  )}
                </div>
              </div>

              {/* Auto settle shortages */}
              {totalShortageUnits > 0 && (
                <label className="flex items-start gap-2.5 p-3 bg-amber-50/70 border border-amber-200 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSettlingShortagesOnClose}
                    onChange={(e) => setIsSettlingShortagesOnClose(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-amber-950 block">
                      Auto-settle remaining shortage ({fmtQty(totalShortageUnits)} pcs)
                    </span>
                    <span className="text-[10px] text-amber-800 font-medium block">
                      Marks remaining units as vendor scrap / delivery write-off so all SKUs are completed.
                    </span>
                  </div>
                </label>
              )}

              {/* Closure Note input */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">
                  Completion Remarks / Settlement Reason
                </Label>
                <Input
                  value={closureNote}
                  onChange={(e) => setClosureNote(e.target.value)}
                  placeholder="e.g. Work completed by vendor. Physical goods verified & inwarded."
                  className="h-10 rounded-xl text-xs"
                />
              </div>

              {/* Email notice */}
              <div className="p-3 bg-indigo-50/80 border border-indigo-200 rounded-xl text-[11px] text-indigo-950">
                <p className="font-bold flex items-center gap-1.5 text-indigo-700 mb-1">
                  ✉ Automated Email Notification:
                </p>
                <p className="leading-relaxed">
                  Upon completion, an email notification will be sent automatically to the production and oversight teams stating that this Job Work Plan is completed.
                </p>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              variant="outline"
              onClick={() => setIsClosureDialogOpen(false)}
              className="rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            {plan.status !== "Completed" && !plan.is_completed && (
              <Button
                disabled={isClosingPlan}
                onClick={handleConfirmClosePlan}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 rounded-xl shadow-xs flex items-center gap-2"
              >
                {isClosingPlan ? (
                  <RefreshCcw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Confirm &amp; Complete Plan (Sends Email)</span>
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
