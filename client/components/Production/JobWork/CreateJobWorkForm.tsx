"use client";

import React, { useState, useRef, useMemo, useCallback, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Trash2,
  Upload,
  Save,
  Loader2,
  PackageOpen,
  IndianRupee,
  ChevronDown,
  ChevronRight,
  Layers,
  CheckSquare,
} from "lucide-react";
import Papa from "papaparse";
import { FastSearchableSelect, SelectOption } from "./FastSearchableSelect";
import { PRService } from "@/middleware/services/procurement/PRService";
import { JobWorkService } from "@/middleware/services/procurement/JobWorkServices";
import { ExtraChargesBifurcationService } from "@/middleware/services/procurement/ExtraChargesBifurcationService";
import {
  JobWorkPlanService,
  JobWorkPR,
} from "@/middleware/services/procurement/JobWorkPlanService";
import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService";
import useStore from "@/stores/authStore";

export const PROCESS_TYPES = [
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

// ── BOM component (as fetched from backend) ────────────────────
export interface BomComponent {
  id: number;       // ProductBombing.id or BOMMaterial.id
  sku: string;
  name?: string;
  component_id?: number;
  level?: number;
  quantity: number;
  unit_of_measure: string;
  image_url?: string;
}

export interface JobWorkItem {
  sku_id: number;
  sku_code: string;
  qty: number;
  vendor_id?: string;
  vendor_name?: string;
  vendor_rate?: number;
  process_type?: string;
  deadline?: string;
  remarks?: string;
  min_batch?: number;
  // BOM data fetched from server
  bom_components?: BomComponent[];
  // IDs of components the user has checked
  selected_bom_ids?: number[];
  // Whether the BOM panel is expanded
  bom_expanded?: boolean;
}

interface CreateJobWorkFormProps {
  products: any[];
  vendors: any[];
  isLoadingProducts: boolean;
  isLoadingVendors?: boolean;
  isEdit?: boolean;
  initialData?: {
    id?: number;
    pr_id?: number;
    planName: string;
    location?: string;
    items: JobWorkItem[];
  };
  onSuccess: (planData: {
    planName: string;
    prId?: number;
    location?: string;
    status: string;
    items: JobWorkItem[];
    createdAt: string;
  }) => void;
  onEditSuccess?: (updatedPlan: any) => void;
  onLoading?: (loading: boolean) => void;
}

// ── Per-row BOM selector panel ─────────────────────────────────
interface BomSelectorProps {
  item: JobWorkItem;
  onToggleComponent: (skuId: number, componentId: number, checked: boolean) => void;
  onSelectAll: (skuId: number, selectAll: boolean) => void;
  onToggleExpand: (skuId: number) => void;
}

const BomSelector = React.memo(function BomSelector({
  item,
  onToggleComponent,
  onSelectAll,
  onToggleExpand,
}: BomSelectorProps) {
  const bom = item.bom_components || [];
  const selectedIds = new Set(item.selected_bom_ids || []);
  const allSelected = bom.length > 0 && bom.every((c) => selectedIds.has(c.id));
  const someSelected = bom.some((c) => selectedIds.has(c.id));
  const isExpanded = !!item.bom_expanded;

  if (bom.length === 0) return null;

  return (
    <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl overflow-hidden">
      {/* BOM header / toggle */}
      <button
        type="button"
        onClick={() => onToggleExpand(item.sku_id)}
        className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-indigo-100/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-indigo-500" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-indigo-500" />
          )}
          <Layers className="w-3.5 h-3.5 text-indigo-600" />
          <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
            BOM Components ({bom.length})
          </span>
        </div>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            allSelected
              ? "bg-emerald-100 text-emerald-700"
              : someSelected
              ? "bg-amber-100 text-amber-700"
              : "bg-slate-100 text-slate-500"
          }`}
        >
          {selectedIds.size} / {bom.length} selected
        </span>
      </button>

      {/* BOM component table */}
      {isExpanded && (
        <div className="border-t border-indigo-100 bg-white">
          <div className="flex items-center gap-3 px-4 py-2 border-b border-slate-100 bg-slate-50/60">
            <Checkbox
              id={`select-all-${item.sku_id}`}
              checked={allSelected}
              onCheckedChange={(checked) =>
                onSelectAll(item.sku_id, Boolean(checked))
              }
              className="h-3.5 w-3.5"
            />
            <label
              htmlFor={`select-all-${item.sku_id}`}
              className="text-[10px] font-black uppercase text-slate-500 tracking-widest cursor-pointer"
            >
              Select All for PR
            </label>
          </div>
          <div className="divide-y divide-slate-50">
            {bom.map((comp) => {
              const isChecked = selectedIds.has(comp.id);
              return (
                <div
                  key={comp.id}
                  className={`flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 transition-colors ${
                    isChecked ? "bg-indigo-50/30" : ""
                  }`}
                >
                  <Checkbox
                    id={`bom-${item.sku_id}-${comp.id}`}
                    checked={isChecked}
                    onCheckedChange={(checked) =>
                      onToggleComponent(item.sku_id, comp.id, Boolean(checked))
                    }
                    className="h-3.5 w-3.5 shrink-0"
                  />
                  <label
                    htmlFor={`bom-${item.sku_id}-${comp.id}`}
                    className="flex-1 flex items-center gap-4 cursor-pointer"
                  >
                    <span className="text-xs font-bold text-slate-800 min-w-[80px]">
                      {comp.sku}
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      {comp.unit_of_measure || "Nos"}
                    </span>
                    <span className="text-[11px] font-bold text-indigo-600 ml-auto">
                      × {comp.quantity}
                    </span>
                  </label>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

// ── Per-row table component ────────────────────────────────────
interface JobWorkRowProps {
  item: JobWorkItem;
  vendorOptions: SelectOption[];
  isSaving: boolean;
  onUpdate: (skuId: number, field: keyof JobWorkItem, value: any) => void;
  onRemove: (skuId: number) => void;
  onToggleBomComponent: (skuId: number, componentId: number, checked: boolean) => void;
  onSelectAllBom: (skuId: number, selectAll: boolean) => void;
  onToggleBomExpand: (skuId: number) => void;
}

const JobWorkRow = React.memo(function JobWorkRow({
  item,
  vendorOptions,
  isSaving,
  onUpdate,
  onRemove,
  onToggleBomComponent,
  onSelectAllBom,
  onToggleBomExpand,
}: JobWorkRowProps) {
  const hasBom = (item.bom_components?.length || 0) > 0;

  return (
    <>
      <TableRow className="border-slate-50 group hover:bg-slate-50/50 transition-colors align-top">
        {/* SKU Code */}
        <TableCell className="font-bold text-slate-800 pl-6 pt-4">
          <div className="flex flex-col">
            <span className="text-sm font-semibold">{item.sku_code}</span>
            {item.min_batch && item.min_batch > 1 ? (
              <span className="text-[10px] text-slate-400 font-normal">
                Min batch: {item.min_batch}
              </span>
            ) : null}
            {!hasBom && (
              <span className="text-[9px] text-amber-500 font-bold mt-0.5">
                No BOM
              </span>
            )}
          </div>
        </TableCell>

        {/* QTY Input */}
        <TableCell className="text-center pt-4">
          <Input
            type="number"
            min="1"
            value={item.qty || ""}
            disabled={isSaving}
            className="w-20 h-9 mx-auto text-center font-bold bg-white rounded-lg border-slate-200 focus:ring-indigo-500 text-sm"
            placeholder="Qty"
            onChange={(e) =>
              onUpdate(item.sku_id, "qty", Math.max(1, Number(e.target.value) || 1))
            }
          />
        </TableCell>

        {/* Vendor Searchable Select */}
        <TableCell className="min-w-[140px] pt-4">
          <FastSearchableSelect
            options={vendorOptions}
            value={item.vendor_id || ""}
            onChange={(val) => onUpdate(item.sku_id, "vendor_id", val)}
            placeholder="Select Vendor..."
            searchPlaceholder="Search vendor..."
            emptyMessage="No vendors found."
            disabled={isSaving}
            clearable
            triggerClassName="h-9 text-xs rounded-lg border-slate-200"
          />
        </TableCell>

        {/* Vendor Rate Input */}
        <TableCell className="w-[160px] pt-4">
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-semibold">
              ₹
            </span>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={item.vendor_rate !== undefined ? item.vendor_rate : ""}
              disabled={isSaving}
              className="h-9 w-full pl-6 bg-white rounded-lg border-slate-200 focus:ring-indigo-500 text-xs font-bold"
              placeholder="0.00"
              onChange={(e) =>
                onUpdate(item.sku_id, "vendor_rate", parseFloat(e.target.value) || 0)
              }
            />
          </div>
        </TableCell>

        {/* Process Type Selector */}
        <TableCell className="min-w-[120px] pt-4">
          <Select
            value={item.process_type || ""}
            onValueChange={(val) => onUpdate(item.sku_id, "process_type", val)}
            disabled={isSaving}
          >
            <SelectTrigger className="h-9 w-full rounded-lg bg-white border-slate-200 text-xs font-medium">
              <SelectValue placeholder="Process Type" />
            </SelectTrigger>
            <SelectContent className="max-h-56 z-[99999]">
              {PROCESS_TYPES.map((proc) => (
                <SelectItem key={proc} value={proc} className="text-xs">
                  {proc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </TableCell>

        {/* Deadline Input */}
        <TableCell className="w-[140px] pt-4">
          <Input
            type="date"
            value={item.deadline || ""}
            disabled={isSaving}
            className="h-9 w-full rounded-lg bg-white border-slate-200 text-xs font-medium focus:ring-indigo-500"
            onChange={(e) => onUpdate(item.sku_id, "deadline", e.target.value)}
          />
        </TableCell>

        {/* Remarks Input */}
        <TableCell className="min-w-[160px] pt-4">
          <Input
            type="text"
            value={item.remarks || ""}
            disabled={isSaving}
            placeholder="Optional remarks..."
            className="h-9 w-full rounded-lg bg-white border-slate-200 text-xs font-medium focus:ring-indigo-500"
            onChange={(e) => onUpdate(item.sku_id, "remarks", e.target.value)}
          />
        </TableCell>

        {/* Remove Action */}
        <TableCell className="text-right pr-4 pt-4">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isSaving}
            className="opacity-70 group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 transition-all rounded-lg h-8 w-8"
            onClick={() => onRemove(item.sku_id)}
          >
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </TableCell>
      </TableRow>

      {/* BOM Selector Row — spans all columns */}
      {hasBom && (
        <TableRow className="border-0 hover:bg-transparent">
          <TableCell colSpan={8} className="pb-3 pt-0 px-4">
            <BomSelector
              item={item}
              onToggleComponent={onToggleBomComponent}
              onSelectAll={onSelectAllBom}
              onToggleExpand={onToggleBomExpand}
            />
          </TableCell>
        </TableRow>
      )}
    </>
  );
});

export default function CreateJobWorkForm({
  products,
  vendors,
  isLoadingProducts,
  isLoadingVendors,
  isEdit = false,
  initialData,
  onSuccess,
  onEditSuccess,
  onLoading,
}: CreateJobWorkFormProps) {
  const user = useStore((state) => state.user);
  const isDelhiUser = Boolean(
    user?.location && user.location.toLowerCase().includes("delhi")
  );

  const [planName, setPlanName] = useState(initialData?.planName || "");
  const [items, setItems] = useState<JobWorkItem[]>(initialData?.items || []);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedLocation, setSelectedLocation] = useState<string>(
    isDelhiUser
      ? "Delhi"
      : initialData?.location || useStore.getState().selectedLocation || "Ahmedabad"
  );

  useEffect(() => {
    if (isDelhiUser) {
      setSelectedLocation("Delhi");
    }
  }, [isDelhiUser]);

  const effectiveLocation = isDelhiUser ? "Delhi" : (selectedLocation || "Ahmedabad");

  // ── Existing-PR linking mode ──────────────────────────────
  const [existingPrId, setExistingPrId] = useState<number | null>(
    initialData?.pr_id ?? null
  );
  const [jobWorkPRs, setJobWorkPRs] = useState<JobWorkPR[]>([]);
  const [isLoadingPRs, setIsLoadingPRs] = useState(false);
  const [prSearch, setPrSearch] = useState("");
  const [showPrDropdown, setShowPrDropdown] = useState(false);
  const prDropdownRef = useRef<HTMLDivElement>(null);

  // Fetch job-work PRs on mount (lightweight, cached by the browser)
  useEffect(() => {
    if (isEdit) return; // not needed in edit mode
    setIsLoadingPRs(true);
    JobWorkPlanService.getJobWorkPRs()
      .then((res) => setJobWorkPRs(res.data || []))
      .catch(() => {})
      .finally(() => setIsLoadingPRs(false));
  }, [isEdit]);

  // Close PR dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (prDropdownRef.current && !prDropdownRef.current.contains(e.target as Node)) {
        setShowPrDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filteredPRs = useMemo(() => {
    const q = prSearch.toLowerCase();
    return jobWorkPRs.filter(
      (pr) =>
        String(pr.pr_id).includes(q) ||
        (pr.items.some((i) => (i.sku_code || "").toLowerCase().includes(q)))
    );
  }, [jobWorkPRs, prSearch]);

  const selectedPR = useMemo(
    () => jobWorkPRs.find((p) => p.pr_id === existingPrId) ?? null,
    [jobWorkPRs, existingPrId]
  );

  // ── Fetch BOM components for a given product id ──────────────
  const fetchBomForProduct = useCallback(async (skuId: number): Promise<BomComponent[]> => {
    try {
      const data = await ProductBomingService.getNewBomingByProductId(skuId);
      if (Array.isArray(data) && data.length > 0) {
        return data.map((b: any) => ({
          id: b.id,
          sku: b.sku,
          name: b.name || "",
          component_id: b.component_id || b.id,
          level: b.level ?? 1,
          quantity: b.quantity ?? b.qty_per_unit ?? 1,
          unit_of_measure: b.unit_of_measure || b.uom || "Nos",
          image_url: b.image_url || "",
        }));
      }
    } catch {
      // No BOM or error — silently ignore
    }
    return [];
  }, []);

  // Auto-fill items when user selects an existing PR
  const handleSelectExistingPR = useCallback(
    async (pr: JobWorkPR) => {
      setExistingPrId(pr.pr_id);
      if (pr.location) {
        setSelectedLocation(pr.location);
      }
      setShowPrDropdown(false);
      setPrSearch("");
      
      // Fetch all BOMs in parallel and map PR items cleanly
      const mapped: JobWorkItem[] = await Promise.all(
        pr.items.map(async (it) => {
          const bom = await fetchBomForProduct(it.sku_id);
          const savedBom = it.bom_data as { sku: string }[] | undefined;
          let preSelected: number[];
          if (savedBom && savedBom.length > 0) {
            const savedSkus = new Set(savedBom.map((s) => s.sku));
            preSelected = bom.filter((c) => savedSkus.has(c.sku)).map((c) => c.id);
            if (!preSelected.length) preSelected = bom.map((c) => c.id);
          } else {
            preSelected = bom.map((c) => c.id);
          }

          return {
            sku_id: it.sku_id,
            sku_code: it.sku_code || `SKU#${it.sku_id}`,
            qty: it.qty ?? 1,
            vendor_id: it.vendor_id ? String(it.vendor_id) : "",
            vendor_name: it.vendor_name || "",
            vendor_rate: it.vendor_rate ?? 0,
            process_type: it.process_type || "Stitching",
            deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
              .toISOString()
              .split("T")[0],
            bom_components: bom,
            selected_bom_ids: preSelected,
            bom_expanded: bom.length > 0,
          };
        })
      );

      setItems(mapped);
    },
    [fetchBomForProduct]
  );

  const handleClearExistingPR = useCallback(() => {
    setExistingPrId(null);
    setItems([]);
  }, []);

  // Pre-index vendors for O(1) lookup
  const vendorMap = useMemo(() => {
    const map = new Map<string, any>();
    vendors.forEach((v) => {
      map.set(String(v.id), v);
    });
    return map;
  }, [vendors]);

  // All available products for Job Work (BOM products, Raw Materials, SFG, etc.)
  const availableProducts = useMemo(() => {
    return products || [];
  }, [products]);
  const bomProducts = availableProducts;

  // Pre-index all available products for O(1) lookup
  const productMap = useMemo(() => {
    const map = new Map<string, any>();
    availableProducts.forEach((p) => {
      map.set(String(p.id), p);
      if (p.sku) map.set(p.sku.toUpperCase(), p);
    });
    return map;
  }, [availableProducts]);

  // Product select options for FastSearchableSelect (Includes Raw Materials & BOM SKUs)
  const productOptions = useMemo<SelectOption[]>(() => {
    return availableProducts.map((p) => {
      const typeBadge = p.type ? ` [${p.type}]` : "";
      return {
        value: String(p.id),
        label: p.sku || `Product #${p.id}`,
        subLabel: (p.name && p.name !== p.sku ? `${p.name}${typeBadge}` : typeBadge) || undefined,
      };
    });
  }, [availableProducts]);

  // Vendor select options for FastSearchableSelect
  const vendorOptions = useMemo<SelectOption[]>(() => {
    return vendors
      .map((v) => {
        const displayName = (v.name || "").trim() || (v.email || "").trim() || `Vendor #${v.id}`;
        const subDetails = [
          v.email && v.email !== displayName ? v.email : null,
          v.phone_number ? v.phone_number : null,
        ]
          .filter(Boolean)
          .join(" • ");

        return {
          value: String(v.id),
          label: displayName,
          subLabel: subDetails || undefined,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [vendors]);

  // ── On first load in edit mode: fetch BOM for each item ──────
  useEffect(() => {
    if (!isEdit || !initialData?.items?.length) return;
    initialData.items.forEach(async (item) => {
      if ((item.bom_components?.length ?? 0) > 0) return; // already loaded
      const bom = await fetchBomForProduct(item.sku_id);
      if (bom.length === 0) return;

      // Restore previously-saved BOM selections returned by the API as saved_bom.
      // Match by SKU string since component IDs are stable across product BOM fetches.
      const savedBom = (item as any).saved_bom as
        | { sku: string }[]
        | undefined;
      let preSelectedIds: number[];
      if (savedBom && savedBom.length > 0) {
        const savedSkus = new Set(savedBom.map((s) => s.sku));
        preSelectedIds = bom
          .filter((c) => savedSkus.has(c.sku))
          .map((c) => c.id);
        // Fallback: select all if nothing matched (e.g. SKU rename edge case)
        if (preSelectedIds.length === 0) preSelectedIds = bom.map((c) => c.id);
      } else {
        // No prior selection — default to all selected
        preSelectedIds = bom.map((c) => c.id);
      }

      setItems((prev) =>
        prev.map((i) =>
          i.sku_id === item.sku_id
            ? {
                ...i,
                bom_components: bom,
                selected_bom_ids:
                  (i.selected_bom_ids?.length ?? 0) > 0
                    ? i.selected_bom_ids
                    : preSelectedIds,
              }
            : i
        )
      );
    });
  }, []); // run once on mount

  // --- Add SKU to List ---
  const handleAddSku = useCallback(
    async (skuId: string) => {
      if (!skuId) return;
      const product = productMap.get(skuId);
      if (!product) return;

      const alreadyExists = items.some((item) => item.sku_id === product.id);
      if (alreadyExists) {
        toast.error(`SKU "${product.sku}" is already in the list`);
        return;
      }

      const defaultDeadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split("T")[0];

      // Fetch BOM in background
      const bom = await fetchBomForProduct(product.id);

      setItems((prev) => {
        if (prev.some((item) => item.sku_id === product.id)) return prev;
        toast.success(`Added ${product.sku}`);
        return [
          ...prev,
          {
            sku_id: product.id,
            sku_code: product.sku,
            qty: 1,
            vendor_id: "",
            vendor_name: "",
            vendor_rate: 0,
            process_type: "Stitching",
            deadline: defaultDeadline,
            remarks: "",
            min_batch: product.min_batch_qty || 1,
            bom_components: bom,
            selected_bom_ids: bom.map((c) => c.id), // default: all selected
            bom_expanded: bom.length > 0, // auto-expand if BOM exists
          },
        ];
      });
    },
    [productMap, items, fetchBomForProduct]
  );

  // --- Update Single Item Fields ---
  const updateItemField = useCallback(
    (skuId: number, field: keyof JobWorkItem, value: any) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.sku_id === skuId) {
            if (field === "vendor_id") {
              const vendorObj = vendorMap.get(String(value));
              return {
                ...item,
                vendor_id: String(value),
                vendor_name: vendorObj
                  ? vendorObj.name || vendorObj.email || "Vendor"
                  : "",
              };
            }
            return { ...item, [field]: value };
          }
          return item;
        })
      );
    },
    [vendorMap]
  );

  const removeItem = useCallback((skuId: number) => {
    setItems((prev) => prev.filter((i) => i.sku_id !== skuId));
  }, []);

  // --- BOM selection handlers ---
  const handleToggleBomComponent = useCallback(
    (skuId: number, componentId: number, checked: boolean) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.sku_id !== skuId) return item;
          const current = new Set(item.selected_bom_ids || []);
          if (checked) current.add(componentId);
          else current.delete(componentId);
          return { ...item, selected_bom_ids: Array.from(current) };
        })
      );
    },
    []
  );

  const handleSelectAllBom = useCallback((skuId: number, selectAll: boolean) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.sku_id !== skuId) return item;
        return {
          ...item,
          selected_bom_ids: selectAll
            ? (item.bom_components || []).map((c) => c.id)
            : [],
        };
      })
    );
  }, []);

  const handleToggleBomExpand = useCallback((skuId: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.sku_id === skuId ? { ...item, bom_expanded: !item.bom_expanded } : item
      )
    );
  }, []);

  // --- Bulk CSV Upload ---
  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          let addedCount = 0;
          const errors: string[] = [];
          const newItemsToFetch: { product: any; rowData: any }[] = [];

          setItems((currentItems) => {
            const newItems = [...currentItems];
            const existingSkuIds = new Set(newItems.map((i) => i.sku_id));

            results.data.forEach((row: any, index: number) => {
              const skuCode = (
                row.sku_name || row.sku || row.SKU || row.sku_code || ""
              )
                .trim()
                .toUpperCase();
              if (!skuCode) return;

              const rawQty = Number(row.qty || row.QTY || row.quantity || 1);
              const rawVendor = (row.vendor || row.Vendor || row.vendor_name || "").trim();
              const rawRate = parseFloat(row.vendor_rate || row.rate || row.Rate || 0);
              const rawProcess = (
                row.process_type || row.process || row.Process || "Stitching"
              ).trim();
              const rawDeadline = (row.deadline || row.Deadline || "").trim();
              const rawRemarks = (
                row.remarks || row.Remarks || row.remark || row.Remark || ""
              ).trim();

              const product = productMap.get(skuCode);

              if (product) {
                if (!existingSkuIds.has(product.id)) {
                  existingSkuIds.add(product.id);

                  let matchedVendorId = "";
                  let matchedVendorName = "";
                  if (rawVendor) {
                    const vendorObj = vendors.find(
                      (v) =>
                        v.name?.toLowerCase() === rawVendor.toLowerCase() ||
                        v.email?.toLowerCase() === rawVendor.toLowerCase() ||
                        String(v.id) === rawVendor
                    );
                    if (vendorObj) {
                      matchedVendorId = String(vendorObj.id);
                      matchedVendorName = vendorObj.name || vendorObj.email;
                    }
                  }

                  const item: JobWorkItem = {
                    sku_id: product.id,
                    sku_code: product.sku,
                    qty: isNaN(rawQty) || rawQty <= 0 ? 1 : rawQty,
                    vendor_id: matchedVendorId,
                    vendor_name: matchedVendorName,
                    vendor_rate: isNaN(rawRate) ? 0 : rawRate,
                    process_type: rawProcess || "Stitching",
                    deadline:
                      rawDeadline ||
                      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
                        .toISOString()
                        .split("T")[0],
                    remarks: rawRemarks,
                    min_batch: product.min_batch_qty || 1,
                    bom_components: [],
                    selected_bom_ids: [],
                    bom_expanded: false,
                  };
                  newItems.push(item);
                  newItemsToFetch.push({ product, rowData: item });
                  addedCount++;
                }
              } else {
                errors.push(`Row ${index + 1}: SKU "${skuCode}" not found in products list`);
              }
            });

            if (errors.length > 0) {
              toast.warning(`Imported ${addedCount} SKUs`, {
                description: `${errors.length} rows skipped (SKUs without approved BOM or not found).`,
              });
            } else {
              toast.success(`Bulk imported ${addedCount} SKUs successfully`);
            }

            return newItems;
          });

          // Fetch BOM for each new item from CSV
          newItemsToFetch.forEach(async ({ product }) => {
            const bom = await fetchBomForProduct(product.id);
            if (bom.length === 0) return;
            setItems((prev) =>
              prev.map((i) =>
                i.sku_id === product.id
                  ? {
                      ...i,
                      bom_components: bom,
                      selected_bom_ids: bom.map((c) => c.id),
                      bom_expanded: true,
                    }
                  : i
              )
            );
          });

          if (fileInputRef.current) fileInputRef.current.value = "";
        },
        error: () => {
          toast.error("Failed to parse CSV file");
        },
      });
    },
    [productMap, products, vendors, fetchBomForProduct]
  );

  // --- Helper: build selected_bom payload for a given item -----
  const buildSelectedBom = (item: JobWorkItem) => {
    const allBom = item.bom_components || [];
    if (allBom.length === 0) return [];
    const selectedIds = new Set(item.selected_bom_ids || []);
    const filtered = allBom.filter((c) => selectedIds.has(c.id));
    const chosen = filtered.length > 0 ? filtered : allBom;
    return chosen.map((c: any) => ({
      id: c.id || c.component_id,
      component_id: c.component_id || c.id,
      sku: c.sku || "",
      name: c.name || "",
      quantity: Number(c.quantity ?? 1),
      unit_of_measure: c.unit_of_measure || "Nos",
      image_url: c.image_url || "",
      level: c.level ?? 1,
      is_selected: true,
    }));
  };

  // --- Helper: build JobWork remark combining automated info and custom item remarks ---
  const buildItemRemark = (
    cleanName: string,
    vendorName: string,
    vendorRate: number,
    customRemark?: string
  ) => {
    const base = cleanName
      ? `Plan - ${cleanName}, Vendor - ${vendorName}, Price - ${vendorRate}`
      : `Vendor - ${vendorName}, Price - ${vendorRate}`;
    const trimmed = (customRemark || "").trim();
    return trimmed ? `${base}, Remarks - ${trimmed}` : base;
  };

  // --- Auto-Generate PR / Save or Update Job Work Plan ---
  const handleSavePlan = async () => {
    if (!planName.trim()) {
      return toast.error("Please enter a Job Work Plan Name");
    }
    if (items.length === 0) {
      return toast.error("Please select at least one SKU");
    }

    for (const item of items) {
      if (!item.qty || item.qty <= 0) {
        return toast.error(`Please provide a valid QTY for SKU ${item.sku_code}`);
      }
      if (!item.vendor_id) {
        return toast.error(`Please select a Vendor for SKU ${item.sku_code}`);
      }
    }

    setIsSaving(true);
    onLoading?.(true);

    try {
      // If editing existing plan
      if (isEdit && initialData?.id) {
        toast.info("Updating Job Work Plan and synchronizing PR...");
        const editPayload = {
          plan_name: planName.trim(),
          location: effectiveLocation,
          items: items.map((item) => ({
            sku_id: item.sku_id,
            qty: item.qty,
            vendor_id: Number(item.vendor_id),
            vendor_rate: Number(item.vendor_rate) || 0,
            process_type: item.process_type || "Stitching",
            deadline: item.deadline,
            remarks: item.remarks?.trim() || undefined,
            selected_bom: buildSelectedBom(item),
          })),
        };

        const res = await JobWorkPlanService.updatePlan(initialData.id, editPayload);
        toast.success("Job Work Plan & PR updated successfully!");
        onEditSuccess?.(res.data);
        return;
      }

      // 1. Determine last delivery date among deadlines
      const allDeadlines = items
        .map((i) => i.deadline)
        .filter(Boolean)
        .sort();
      const lastDeadline =
        allDeadlines.length > 0
          ? allDeadlines[allDeadlines.length - 1]
          : new Date().toISOString().split("T")[0];

      // Link to existing Job Work PR
      if (existingPrId) {
        toast.info(`Linking plan to existing PR #${existingPrId}...`);

        // 1. Upsert JobWork records on the existing PR with the BOM data
        toast.info(`Updating ${items.length} Job Work item(s) on PR #${existingPrId}...`);
        for (const item of items) {
          const bomData = buildSelectedBom(item);
          const opt = vendorOptions.find((o) => o.value === String(item.vendor_id));
          const vendorObj = item.vendor_id ? vendorMap.get(String(item.vendor_id)) : null;
          const vendorName =
            opt?.label || vendorObj?.name || item.vendor_name || "Vendor";
          const vendorRate = item.vendor_rate ?? 0;
          const cleanName = planName.trim();
          const itemRemark = buildItemRemark(
            cleanName,
            vendorName,
            vendorRate,
            item.remarks
          );

          await JobWorkService.postJobWork({
            id: 0,
            prid: existingPrId,
            vendor_code: Number(item.vendor_id),
            skuid: item.sku_id,
            process_type: item.process_type || "Stitching",
            qty: item.qty,
            cop_in_house: 0,
            cop_in_job: 0,
            Vendor_rate: Number(item.vendor_rate) || 0,
            vendor_rate: Number(item.vendor_rate) || 0,
            remarks: itemRemark,
            bom_data: bomData,
            bomData: bomData,
          });
        }

        // Sync ExtraChargesBifurcation with total vendor amount on existing PR
        const totalVendorAmount = items.reduce(
          (sum, item) => sum + (Number(item.vendor_rate) || 0) * (Number(item.qty) || 0),
          0
        );
        try {
          await ExtraChargesBifurcationService.editByPr(
            [
              {
                amount: totalVendorAmount,
                tax: 0,
                remarks: "Raw Material Processing Charges",
              },
            ],
            existingPrId
          );
        } catch (e) {
          console.warn("Failed to update extra charges for existing PR", e);
        }

        // 2. Save the Job Work Plan linked to the existing PR
        const planPayload = {
          plan_name: planName.trim(),
          pr_id: existingPrId,
          location: effectiveLocation,
          items: items.map((item) => ({
            sku_id: item.sku_id,
            qty: item.qty,
            vendor_id: Number(item.vendor_id),
            vendor_rate: Number(item.vendor_rate) || 0,
            process_type: item.process_type || "Stitching",
            deadline: item.deadline,
            remarks: item.remarks?.trim() || undefined,
            selected_bom: buildSelectedBom(item),
          })),
        };
        await JobWorkPlanService.createPlan(planPayload);

        toast.success(`Job Work Plan created — linked to existing PR #${existingPrId}.`);
        onSuccess({
          planName: planName.trim(),
          prId: existingPrId,
          location: effectiveLocation,
          status: "PR",
          items,
          createdAt: new Date().toISOString(),
        });
        setItems([]);
        setPlanName("");
        setExistingPrId(null);
        return;
      }

      // ── PATH B: Generate a brand-new PR \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

      // Auto-calculate total vendor rate amount (rate \u00d7 qty for all items)
      const totalVendorAmount = items.reduce(
        (sum, item) => sum + (Number(item.vendor_rate) || 0) * (Number(item.qty) || 0),
        0
      );

      const cleanPlanName = planName.trim();
      // Format vendor remark as "Plan - {Plan Name}, Vendor - {Vendor Name}, Price - {Vendor Rate}"
      const vendorParts = Array.from(
        new Set(
          items.map((item) => {
            const opt = vendorOptions.find((o) => o.value === String(item.vendor_id));
            const vendorObj = item.vendor_id ? vendorMap.get(String(item.vendor_id)) : null;
            const vendorName =
              opt?.label || vendorObj?.name || item.vendor_name || "Vendor";
            const vendorRate = item.vendor_rate ?? 0;
            return `Vendor - ${vendorName}, Price - ${vendorRate}`;
          })
        )
      ).join("; ");

      const fullRemark = cleanPlanName
        ? `Plan - ${cleanPlanName}, ${vendorParts}`
        : vendorParts;

      // 2. Automatically generate PR payload
      const prPayload: any = {
        location: effectiveLocation,
        type: "Job Work",
        department: "Production",
        reason: "Inventory",
        is_priority: false,
        sku_bifurcation: [
          {
            sku: "HDC",
            uom: "Nos",
            qty: 1,
            delivery_date: lastDeadline,
            remarks: fullRemark,
          },
        ],
        extra_charges_bifurcation: [
          {
            // amount is auto-filled as sum of (vendor_rate \u00d7 qty) for all items
            extra_charges: totalVendorAmount,
            tax: 0,
            extra_charges_category: "Raw Material Processing Charges",
            extra_charges_remarks: "Raw Material Processing Charges",
            amount: totalVendorAmount,
            remarks: "Raw Material Processing Charges",
          },
        ],
      };

      toast.info("Generating Purchase Requisition (PR)...");
      const prResponse = await PRService.postCreatePR(prPayload);
      const prId = prResponse.id;

      if (!prId) {
        throw new Error("Failed to obtain PR ID from PR creation response");
      }

      // 3. Create Job Work bifurcation records for each SKU in the plan
      toast.info(`Linking ${items.length} Job Work items to PR #${prId}...`);
      for (const item of items) {
        const bomData = buildSelectedBom(item);
        const opt = vendorOptions.find((o) => o.value === String(item.vendor_id));
        const vendorObj = item.vendor_id ? vendorMap.get(String(item.vendor_id)) : null;
        const vendorName =
          opt?.label || vendorObj?.name || item.vendor_name || "Vendor";
        const vendorRate = item.vendor_rate ?? 0;
        const itemRemark = buildItemRemark(
          cleanPlanName,
          vendorName,
          vendorRate,
          item.remarks
        );

        await JobWorkService.postJobWork({
          id: 0,
          prid: prId,
          vendor_code: Number(item.vendor_id),
          skuid: item.sku_id,
          process_type: item.process_type || "Stitching",
          qty: item.qty,
          cop_in_house: 0,
          cop_in_job: 0,
          Vendor_rate: Number(item.vendor_rate) || 0,
          vendor_rate: Number(item.vendor_rate) || 0,
          remarks: itemRemark,
          bom_data: bomData,
          bomData: bomData,
        });
      }

      // 4. Save the Job Work Plan itself (linking it to the new PR)
      const planPayload = {
        plan_name: planName.trim(),
        pr_id: prId,
        location: effectiveLocation,
        items: items.map((item) => ({
          sku_id: item.sku_id,
          qty: item.qty,
          vendor_id: Number(item.vendor_id),
          vendor_rate: Number(item.vendor_rate) || 0,
          process_type: item.process_type || "Stitching",
          deadline: item.deadline,
          remarks: item.remarks?.trim() || undefined,
          selected_bom: buildSelectedBom(item),
        })),
      };
      await JobWorkPlanService.createPlan(planPayload);

      const planData = {
        planName: planName.trim(),
        prId: prId,
        location: effectiveLocation,
        status: "PR",
        items: items,
        createdAt: new Date().toISOString(),
      };

      toast.success(`Job Work Plan created! PR #${prId} generated successfully.`);
      onSuccess(planData);
      setItems([]);
      setPlanName("");
    } catch (e: any) {
      console.error("Error creating/updating Job Work Plan / PR:", e);
      toast.error(
        e?.message || "Failed to save Job Work Plan. Please check inputs."
      );
    } finally {
      setIsSaving(false);
      onLoading?.(false);
    }
  };


  const totalQty = useMemo(
    () => items.reduce((acc, curr) => acc + (Number(curr.qty) || 0), 0),
    [items]
  );

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">

      {/* ── Link to Existing PR (create mode only) ──────────────── */}
      {!isEdit && (
        <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
                Link to Existing Job Work PR
              </span>
              <span className="text-[10px] text-indigo-500 font-medium">
                (optional — skips generating a new PR)
              </span>
            </div>
            {existingPrId && (
              <button
                type="button"
                onClick={handleClearExistingPR}
                className="text-[10px] text-red-500 hover:underline font-bold uppercase tracking-wider"
              >
                Clear
              </button>
            )}
          </div>

          {/* Selected PR badge */}
          {existingPrId && selectedPR ? (
            <div className="flex flex-wrap items-center gap-2 bg-white border border-indigo-200 rounded-xl px-4 py-3">
              <span className="text-xs font-black text-indigo-700">
                PR #{existingPrId}
              </span>
              <span className="text-[10px] text-slate-400">•</span>
              <span className="text-[11px] text-slate-600">
                {selectedPR.items.length} SKU(s)
              </span>
              <span className="text-[10px] text-slate-400">•</span>
              <span className="text-[11px] text-slate-500">{selectedPR.location}</span>
              {selectedPR.is_approved && (
                <span className="ml-auto text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Approved
                </span>
              )}
              {selectedPR.already_linked && (
                <span className="text-[10px] font-bold text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                  Already has a plan
                </span>
              )}
            </div>
          ) : (
            /* Searchable dropdown */
            <div className="relative" ref={prDropdownRef}>
              <div
                className="flex items-center gap-2 bg-white border border-indigo-200 rounded-xl px-4 h-11 cursor-pointer hover:border-indigo-400 transition-colors"
                onClick={() => setShowPrDropdown(true)}
              >
                {isLoadingPRs ? (
                  <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
                ) : (
                  <PackageOpen className="w-3.5 h-3.5 text-slate-400" />
                )}
                <input
                  value={prSearch}
                  onChange={(e) => {
                    setPrSearch(e.target.value);
                    setShowPrDropdown(true);
                  }}
                  onFocus={() => setShowPrDropdown(true)}
                  placeholder={
                    isLoadingPRs
                      ? "Loading Job Work PRs..."
                      : `Search existing PR by ID or SKU… (${jobWorkPRs.length} available)`
                  }
                  className="flex-1 bg-transparent text-sm font-medium text-slate-700 outline-none placeholder:text-slate-400"
                />
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </div>

              {showPrDropdown && filteredPRs.length > 0 && (
                <div className="absolute z-50 top-full mt-1.5 w-full bg-white border border-indigo-100 rounded-2xl shadow-xl overflow-hidden max-h-72 overflow-y-auto">
                  {filteredPRs.map((pr) => (
                    <button
                      key={pr.pr_id}
                      type="button"
                      disabled={pr.is_approved}
                      onClick={() => handleSelectExistingPR(pr)}
                      className="w-full text-left px-4 py-3 hover:bg-indigo-50/60 transition-colors border-b border-slate-50 last:border-0 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-black text-indigo-700 shrink-0">
                            PR #{pr.pr_id}
                          </span>
                          <span className="text-[10px] text-slate-400">{pr.date}</span>
                          <span className="text-[10px] text-slate-500 truncate">
                            {pr.items.map((i) => i.sku_code).join(", ")}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {pr.already_linked && (
                            <span className="text-[9px] font-bold text-orange-600 bg-orange-50 border border-orange-200 px-1.5 py-0.5 rounded-full">
                              Has plan
                            </span>
                          )}
                          {pr.is_reviewed && (
                            <span className="text-[9px] font-bold text-blue-600 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-full">
                              Reviewed
                            </span>
                          )}
                          {pr.is_approved && (
                            <span className="text-[9px] font-bold text-red-600 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded-full">
                              Approved
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {showPrDropdown && !isLoadingPRs && filteredPRs.length === 0 && (
                <div className="absolute z-50 top-full mt-1.5 w-full bg-white border border-indigo-100 rounded-2xl shadow-xl px-4 py-6 text-center">
                  <p className="text-xs text-slate-400 font-medium">
                    {prSearch ? `No PRs matching "${prSearch}"` : "No Job Work PRs found"}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Plan Details & Name */}
      <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-100 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-8 space-y-1.5">
            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">
              Job Work Plan Name *
            </Label>
            <Input
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="e.g. JW-2026-001 - Subcontracting Batch"
              className="bg-white rounded-xl border-slate-200 focus:ring-indigo-500 h-11 text-sm font-medium"
            />
          </div>
          <div className="md:col-span-4 space-y-1.5">
            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">
              Plan Location *
            </Label>
            {isDelhiUser ? (
              <div className="h-11 px-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold flex items-center gap-1.5">
                <span>📍</span>
                <span>Delhi (Assigned to your profile)</span>
              </div>
            ) : (
              <Select
                value={selectedLocation}
                onValueChange={setSelectedLocation}
                disabled={isSaving}
              >
                <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200 text-xs font-bold text-slate-700">
                  <SelectValue placeholder="Select Location" />
                </SelectTrigger>
                <SelectContent className="z-[99999]">
                  <SelectItem value="Ahmedabad" className="text-xs font-medium">
                    Ahmedabad
                  </SelectItem>
                  <SelectItem value="Delhi" className="text-xs font-medium">
                    Delhi
                  </SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        {/* Product Selection & Bulk Upload Toolbar (Only BOM SKUs) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-1">
          <div className="md:col-span-8 space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest">
                SELECT PRODUCT
              </Label>
              <span className="text-[10px] font-bold text-indigo-600">
                {availableProducts.length} SKUs available
              </span>
            </div>
            <FastSearchableSelect
              options={productOptions}
              onChange={handleAddSku}
              placeholder={isLoadingProducts ? "Loading Catalog..." : "Search SKU..."}
              searchPlaceholder="Search SKU or name..."
              emptyMessage="No SKU found."
              triggerClassName="h-11 rounded-xl bg-white border-slate-200 text-sm font-medium"
            />
          </div>

          <div className="md:col-span-4 flex items-end">
            <input
              type="file"
              ref={fileInputRef}
              hidden
              accept=".csv"
              onChange={handleFileUpload}
            />
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-11 rounded-xl border-dashed border-2 border-slate-300 hover:border-indigo-500 hover:bg-indigo-50/30 text-slate-700 hover:text-indigo-600 transition-all text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <Upload className="h-4 w-4" />
              BULK CSV
            </Button>
          </div>
        </div>
      </div>

      {/* Selected Items Table */}
      <div className="border border-slate-100 rounded-2xl overflow-hidden shadow-sm bg-white">
        <div className="bg-slate-50/80 px-6 py-3 border-b border-slate-100 flex justify-between items-center">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
            Selected Products ({items.length})
          </span>
          {items.length > 0 && (
            <span className="text-[11px] font-bold text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-lg">
              Total Qty: {totalQty.toLocaleString()}
            </span>
          )}
        </div>

        <div className="max-h-[520px] overflow-y-auto">
          <Table>
            <TableHeader className="bg-slate-50/60 sticky top-0 z-10">
              <TableRow className="hover:bg-transparent border-slate-100">
                <TableHead className="text-[10px] font-black uppercase text-slate-400 py-3.5 pl-6">
                  Product / SKU
                </TableHead>
                <TableHead className="text-center text-[10px] font-black uppercase text-slate-400 w-[100px]">
                  QTY *
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[140px]">
                  Vendor *
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 w-[160px]">
                  Vendor Rate
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[120px]">
                  Process Type
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 w-[140px]">
                  Deadline
                </TableHead>
                <TableHead className="text-[10px] font-black uppercase text-slate-400 min-w-[160px]">
                  Remarks
                </TableHead>
                <TableHead className="w-[50px] pr-4"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-44 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-slate-300">
                      <PackageOpen size={36} strokeWidth={1.2} />
                      <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">
                        No products added yet
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Search BOM SKU above or upload CSV to add items
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                items.map((item) => (
                  <JobWorkRow
                    key={item.sku_id}
                    item={item}
                    vendorOptions={vendorOptions}
                    isSaving={isSaving}
                    onUpdate={updateItemField}
                    onRemove={removeItem}
                    onToggleBomComponent={handleToggleBomComponent}
                    onSelectAllBom={handleSelectAllBom}
                    onToggleBomExpand={handleToggleBomExpand}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* CSV template hint */}
      <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
        <span>
          CSV format: headers{" "}
          <code className="font-mono text-slate-600 bg-slate-100 px-1 py-0.5 rounded">
            sku, qty, vendor, vendor_rate, process_type, deadline, remarks
          </code>
        </span>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => setItems([])}
            className="text-red-500 hover:underline text-[11px] font-semibold"
          >
            Clear all ({items.length})
          </button>
        )}
      </div>

      {/* Footer Submit Action */}
      <div className="flex justify-end pt-2 border-t border-slate-100">
        <Button
          type="button"
          onClick={handleSavePlan}
          disabled={items.length === 0 || isSaving || !planName.trim()}
          className="w-full md:w-[320px] h-13 bg-slate-900 hover:bg-indigo-600 text-white font-black uppercase text-[11px] tracking-[0.18em] rounded-2xl shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2"
        >
          {isSaving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
          {isSaving
            ? isEdit
              ? "Updating Plan & PR..."
              : existingPrId
              ? "Linking to PR & Saving..."
              : "Creating PR & Plan..."
            : isEdit
            ? "Update Job Work Plan"
            : existingPrId
            ? `Link to PR #${existingPrId} & Save Plan`
            : "Create Job Work Plan"}
        </Button>
      </div>
    </div>
  );
}
