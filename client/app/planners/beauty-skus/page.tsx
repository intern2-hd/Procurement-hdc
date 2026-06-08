"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  PlannerService,
  PlannerDrop,
  PlannerSavedSku,
} from "@/middleware/services/planner/plannerService";
import {
  DashboardService,
  BundleProduct,
  BomComponent,
} from "@/middleware/services/dashboard/dashboardService";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Trash2,
  Plus,
  Calendar,
  Loader2,
  Search,
  AlertTriangle,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { format, formatDistanceToNow, isPast, parseISO } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const SkuHoverImage = ({
  sku,
  imageUrl,
}: {
  sku: string;
  imageUrl?: string | null;
}) => {
  if (!imageUrl) return <span className="font-mono text-xs">{sku}</span>;
  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>
        <span className="font-mono text-xs cursor-help underline decoration-dotted underline-offset-2 decoration-muted-foreground/50 hover:text-primary transition-colors">
          {sku}
        </span>
      </HoverCardTrigger>
      <HoverCardContent className="w-64 p-0 overflow-hidden border-2 shadow-xl z-[100]">
        <div className="relative aspect-square bg-muted flex items-center justify-center">
          <img
            src={imageUrl}
            alt={sku}
            className="w-full h-full object-contain p-2"
            onError={(e) => {
              (e.target as any).src = "https://placehold.co/400x400?text=No+Image";
            }}
          />
        </div>
        <div className="p-2 bg-muted/30 border-t">
          <p className="text-[10px] font-bold text-primary tracking-tight">{sku}</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
};

const BeautySkuPlanner = () => {
  const user = useStore((s) => s.user);
  // Editors: role 7, or specific user IDs 270 or 268
  const canEdit = user?.role === 7 || user?.id === 270 || user?.id === 268;
  const searchTerm = useSearchStore((state) => state.searchTerm);

  const [drops, setDrops] = useState<PlannerDrop[]>([]);
  const [savedSkus, setSavedSkus] = useState<PlannerSavedSku[]>([]);
  const [bundleDetails, setBundleDetails] = useState<Record<string, BundleProduct>>(
    {},
  );
  const [allBundles, setAllBundles] = useState<BundleProduct[]>([]);
  const [allIndividualSkus, setAllIndividualSkus] = useState<BundleProduct[]>([]);
  const [addIndivSkuOpen, setAddIndivSkuOpen] = useState(false);
  const [indivSkuSearch, setIndivSkuSearch] = useState("");
  const [receipts, setReceipts] = useState<Record<string, Record<number, number>>>(
    {},
  );
  const [dispatches, setDispatches] = useState<
    Record<string, Record<number, number>>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [addSkuOpen, setAddSkuOpen] = useState(false);
  const [skuSearch, setSkuSearch] = useState("");
  const [addDropOpen, setAddDropOpen] = useState(false);
  const [deleteDropTarget, setDeleteDropTarget] = useState<PlannerDrop | null>(
    null,
  );
  const [lastTallySyncTime, setLastTallySyncTime] = useState<string | null>(null);
  const [lastStockSyncTime, setLastStockSyncTime] = useState<string | null>(null);
  const [pendingConflict, setPendingConflict] = useState<{
    triggerBundleId: number;
    triggerDropId: number;
    originalQty: number;
    conflicts: Array<{
      bundleSku: string;
      bundleId: number;
      dropNum: number;
      dropId: number;
      planned: number;
      newMax: number;
    }>;
  } | null>(null);
  const originalQtyRef = React.useRef<number>(0);
  const isAcceptedRef = React.useRef<boolean>(false);
  // Sorting state for the component receiving table
  const [compSortKey, setCompSortKey] = useState<"sku" | "live_stock">("sku");
  const [compSortDir, setCompSortDir] = useState<"asc" | "desc">("asc");

  // --- Data Loading ---
  const loadData = useCallback(async () => {
    try {
      const [
        dropsRes,
        skusData,
        plannerData,
        bundleInvData,
        individualSkusData,
        tallySyncRes,
        stockSyncRes,
      ] = await Promise.all([
        PlannerService.getDrops(),
        PlannerService.getSavedSkus(),
        PlannerService.getPlannerData(),
        DashboardService.getBundleInventory(),
        DashboardService.getIndividualSkus(),
        InventoryService.getLastUploadTime(),
        OrderSkuService.getLastStockUploadTime(),
      ]);
      setDrops(dropsRes.drops);
      setSavedSkus(skusData);
      setAllBundles(bundleInvData);
      setAllIndividualSkus(individualSkusData);
      setLastTallySyncTime(tallySyncRes.last_upload_time);
      setLastStockSyncTime(stockSyncRes.last_stock_upload_time);

      const bundleMap: Record<string, BundleProduct> = {};
      bundleInvData.forEach((b) => {
        bundleMap[b.sku] = b;
      });
      individualSkusData.forEach((b) => {
        bundleMap[b.sku] = b;
      });
      setBundleDetails(bundleMap);

      const rMap: Record<string, Record<number, number>> = {};
      plannerData.receipts.forEach((r) => {
        if (!rMap[r.component_sku]) rMap[r.component_sku] = {};
        rMap[r.component_sku][r.drop_id] = r.quantity;
      });
      setReceipts(rMap);

      const dMap: Record<string, Record<number, number>> = {};
      plannerData.dispatches.forEach((d) => {
        if (!dMap[d.bundle_sku_id]) dMap[d.bundle_sku_id] = {};
        dMap[d.bundle_sku_id][d.drop_id] = d.dispatch_qty;
      });
      setDispatches(dMap);
    } catch (error) {
      console.error("Failed to load planner data:", error);
      toast.error("Failed to load planner data");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // --- Sorted drops (ascending by date) ---
  const sortedDrops = useMemo(() => {
    return [...drops].sort((a, b) => {
      if (!a.expected_date && !b.expected_date)
        return a.drop_number - b.drop_number;
      if (!a.expected_date) return 1;
      if (!b.expected_date) return -1;
      return (
        new Date(a.expected_date).getTime() - new Date(b.expected_date).getTime()
      );
    });
  }, [drops]);

  // --- Unique components from all saved bundle SKUs ---
  const uniqueComponents = useMemo(() => {
    const compMap: Record<string, BomComponent> = {};
    savedSkus.forEach((s) => {
      const bundle = bundleDetails[s.sku];
      if (bundle?.bom_components) {
        bundle.bom_components.forEach((c) => {
          compMap[c.component_sku] = c;
        });
      }
    });
    return Object.values(compMap);
  }, [savedSkus, bundleDetails]);

  // --- Sorted view of unique components for Section 1 display only ---
  // The calculation engine still consumes unsorted uniqueComponents — only the row order changes.
  const sortedUniqueComponents = useMemo(() => {
    return [...uniqueComponents].sort((a, b) => {
      let cmp = 0;
      if (compSortKey === "sku") {
        cmp = a.component_sku.localeCompare(b.component_sku);
      } else {
        cmp = a.available_qty - b.available_qty;
      }
      return compSortDir === "asc" ? cmp : -cmp;
    });
  }, [uniqueComponents, compSortKey, compSortDir]);

  const handleCompSort = (key: "sku" | "live_stock") => {
    if (compSortKey === key) {
      setCompSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setCompSortKey(key);
      setCompSortDir("asc");
    }
  };

  // --- Calculation Engine (SOH, ETA, Max Produceable per drop) ---
  const calculatedData = useMemo(() => {
    const pool: Record<string, number> = {};
    uniqueComponents.forEach((c) => {
      pool[c.component_sku] = c.available_qty;
    });

    const result: Record<
      number,
      {
        dropStartSOH: Record<string, number>;
        dropStartETA: Record<string, number>;
        bundles: Record<
          string,
          {
            compSOH: Record<string, number>;
            compETA: Record<string, number>;
            maxProd: number;
            limitingComponents: string[];
          }
        >;
      }
    > = {};

    sortedDrops.forEach((drop) => {
      result[drop.id] = { dropStartSOH: {}, dropStartETA: {}, bundles: {} };

      // 1. Calculate drop start state (after incoming receipts)
      uniqueComponents.forEach((comp) => {
        const soh = pool[comp.component_sku] ?? 0;
        const incoming = receipts[comp.component_sku]?.[drop.id] || 0;
        const eta = soh + incoming;
        result[drop.id].dropStartSOH[comp.component_sku] = soh;
        result[drop.id].dropStartETA[comp.component_sku] = eta;
        pool[comp.component_sku] = eta; // Update pool with ETA for this drop
      });

      // 2. Pre-calculate total dispatched in this drop for all components
      const totalDispatchedInDrop: Record<string, number> = {};
      savedSkus.forEach((s) => {
        const bundle = bundleDetails[s.sku];
        if (!bundle?.bom_components) return;
        const dispQty = dispatches[String(bundle.id)]?.[drop.id] || 0;
        bundle.bom_components.forEach((comp) => {
          totalDispatchedInDrop[comp.component_sku] =
            (totalDispatchedInDrop[comp.component_sku] || 0) +
            dispQty * comp.required_qty;
        });
      });

      // 3. Process each bundle independently of order
      savedSkus.forEach((s) => {
        const bundle = bundleDetails[s.sku];
        if (!bundle?.bom_components) return;

        const currentCompSOH: Record<string, number> = {};
        const currentCompETA: Record<string, number> = {};

        const dispQty = dispatches[String(bundle.id)]?.[drop.id] || 0;

        // Pass 1: Find max produceable based on ETA (soh + drop incoming)
        let maxProd = Infinity;
        bundle.bom_components.forEach((comp) => {
          const otherDispatched =
            (totalDispatchedInDrop[comp.component_sku] || 0) -
            dispQty * comp.required_qty;
          const etaAvail = (pool[comp.component_sku] ?? 0) - otherDispatched;
          const compMax = Math.floor(Math.max(0, etaAvail) / comp.required_qty);
          if (compMax < maxProd) {
            maxProd = compMax;
          }
        });
        if (maxProd === Infinity) maxProd = 0;

        // Pass 2: Calculate SOH (before receipts) vs ETA (after receipts) and identify limiting factor
        // SOH = raw carryover from previous drop (pool before this drop's receipt).
        // It must NOT be reduced by the current drop's dispatches — those only affect
        // the QTY (etaAvail) column and carry over to the NEXT drop's SOH via step 4.
        const limitingComponents: string[] = [];
        bundle.bom_components.forEach((comp) => {
          const otherDispatched =
            (totalDispatchedInDrop[comp.component_sku] || 0) -
            dispQty * comp.required_qty;
          const etaAvail = (pool[comp.component_sku] ?? 0) - otherDispatched;
          // SOH = pool BEFORE this drop's receipt was added (captured in step 1).
          // This is the true "live stock at that point in time" for display purposes.
          const sohAvail = result[drop.id].dropStartSOH[comp.component_sku] ?? 0;

          currentCompSOH[comp.component_sku] = sohAvail;
          currentCompETA[comp.component_sku] = etaAvail;

          const compMax = Math.floor(Math.max(0, etaAvail) / comp.required_qty);
          if (compMax === maxProd) {
            limitingComponents.push(comp.component_sku);
          }
        });

        result[drop.id].bundles[s.sku] = {
          compSOH: currentCompSOH,
          compETA: currentCompETA,
          maxProd: maxProd,
          limitingComponents: limitingComponents,
        };
      });

      // 4. Update the pool for the next drop
      uniqueComponents.forEach((comp) => {
        pool[comp.component_sku] -= totalDispatchedInDrop[comp.component_sku] || 0;
      });
    });
    return result;
  }, [
    sortedDrops,
    uniqueComponents,
    savedSkus,
    bundleDetails,
    receipts,
    dispatches,
  ]);

  // --- Handlers (all guarded by busy state) ---
  const handleSaveReceipt = async (compSku: string, dropId: number) => {
    const qty = receipts[compSku]?.[dropId] || 0;
    try {
      await PlannerService.updatePlannerData({
        type: "receipt",
        component_sku: compSku,
        drop_id: dropId,
        quantity: qty,
      });
    } catch {
      toast.error("Failed to save receipt");
    }
  };

  const handleSaveDispatch = async (bundleId: number, dropId: number) => {
    const qty = dispatches[String(bundleId)]?.[dropId] || 0;
    try {
      await PlannerService.updatePlannerData({
        type: "dispatch",
        bundle_sku_id: bundleId,
        drop_id: dropId,
        quantity: qty,
      });
    } catch {
      toast.error("Failed to save dispatch");
    }
  };

  const handleAddDrop = async (date: Date) => {
    if (busy) return;
    setBusy(true);
    try {
      await PlannerService.createDrop(format(date, "yyyy-MM-dd"));
      const res = await PlannerService.getDrops();
      setDrops(res.drops);
      setAddDropOpen(false);
      toast.success("Drop added");
    } catch {
      toast.error("Failed to add drop");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDrop = async (drop: PlannerDrop) => {
    if (busy) return;
    setBusy(true);
    try {
      await PlannerService.deleteDrop(drop.id);
      const res = await PlannerService.getDrops();
      setDrops(res.drops);
      setDeleteDropTarget(null);
      toast.success(`Drop deleted (renumbered)`);
    } catch {
      toast.error("Failed to delete drop");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateReceiveDate = async (dropId: number, date: Date) => {
    if (busy) return;
    setBusy(true);
    try {
      await PlannerService.updateDrop(dropId, {
        expected_date: format(date, "yyyy-MM-dd"),
      });
      const res = await PlannerService.getDrops();
      setDrops(res.drops);
      toast.success("Receive date updated (renumbered)");
    } catch {
      toast.error("Failed to update date");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDispatchDate = async (dropId: number, date: Date) => {
    if (busy) return;
    const drop = drops.find((d) => d.id === dropId);
    if (drop?.expected_date && date < parseISO(drop.expected_date)) {
      toast.error("Dispatch date cannot be before the receive date");
      return;
    }
    setBusy(true);
    try {
      await PlannerService.updateDrop(dropId, {
        dispatch_date: format(date, "yyyy-MM-dd"),
      });
      const res = await PlannerService.getDrops();
      setDrops(res.drops);
      toast.success("Dispatch date updated");
    } catch {
      toast.error("Dispatch date cannot be before the receive date");
    } finally {
      setBusy(false);
    }
  };

  const handleAddSku = async (sku: string, isIndividual: boolean = false) => {
    if (busy) return;
    setBusy(true);
    try {
      await PlannerService.addSkuToPlanner(sku);
      const updated = await PlannerService.getSavedSkus();
      setSavedSkus(updated);
      if (isIndividual) {
        setAddIndivSkuOpen(false);
        setIndivSkuSearch("");
      } else {
        setAddSkuOpen(false);
        setSkuSearch("");
      }
      toast.success(`${isIndividual ? "SKU" : "Bundle"} ${sku} added`);
    } catch {
      toast.error("Failed to add SKU");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveSku = async (id: number, sku: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await PlannerService.removeSkuFromPlanner(id);
      setSavedSkus((prev) => prev.filter((s) => s.id !== id));
      toast.success(`${sku} removed`);
    } catch {
      toast.error("Failed to remove SKU");
    } finally {
      setBusy(false);
    }
  };

  const availableBundles = useMemo(() => {
    const saved = new Set(savedSkus.map((s) => s.sku));
    return allBundles
      .filter((b) => !saved.has(b.sku))
      .filter((b) => {
        if (!skuSearch) return true;
        const q = skuSearch.toLowerCase();
        return (
          (b.sku || "").toLowerCase().includes(q) ||
          (b.name || "").toLowerCase().includes(q)
        );
      });
  }, [allBundles, savedSkus, skuSearch]);

  const availableIndividualSkus = useMemo(() => {
    const saved = new Set(savedSkus.map((s) => s.sku));
    return allIndividualSkus
      .filter((b) => !saved.has(b.sku))
      .filter((b) => {
        if (!indivSkuSearch) return true;
        const q = indivSkuSearch.toLowerCase();
        return (
          (b.sku || "").toLowerCase().includes(q) ||
          (b.name || "").toLowerCase().includes(q)
        );
      });
  }, [allIndividualSkus, savedSkus, indivSkuSearch]);

  const expiredDrops = useMemo(() => {
    return sortedDrops.filter(
      (d) => d.expected_date && isPast(parseISO(d.expected_date)),
    );
  }, [sortedDrops]);

  // --- Smart search filter: match by bundle SKU/name OR any component SKU/name ---
  // Calculations (calculatedData, pool) always run on the full savedSkus list.
  // Only the rendered card list is filtered so maxProd / SOH / QTY are never affected.
  const filteredSavedSkus = useMemo(() => {
    const q = (searchTerm ?? "").toLowerCase().trim();
    if (!q) return savedSkus;
    return savedSkus.filter((s) => {
      // Match on bundle SKU or name
      const matchesBundle =
        s.sku.toLowerCase().includes(q) || (s.name ?? "").toLowerCase().includes(q);
      if (matchesBundle) return true;
      // Match if any BOM component SKU or name contains the search
      const bundle = bundleDetails[s.sku];
      return bundle?.bom_components?.some(
        (c) =>
          c.component_sku.toLowerCase().includes(q) ||
          (c.component_name ?? "").toLowerCase().includes(q),
      );
    });
  }, [savedSkus, bundleDetails, searchTerm]);

  if (isLoading) {
    return (
      <div className="p-6 space-y-6 bg-background min-h-screen">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-[250px]" />
          <div className="flex gap-3">
            <Skeleton className="h-9 w-[110px]" />
            <Skeleton className="h-9 w-[120px]" />
            <Skeleton className="h-9 w-[100px]" />
          </div>
        </div>
        <Skeleton className="h-[80px] w-full rounded-lg" />
        <div className="rounded-xl border bg-card shadow-sm p-4 space-y-3">
          <Skeleton className="h-5 w-[200px]" />
          <Skeleton className="h-[200px] w-full" />
        </div>
        <div className="rounded-xl border-2 border-primary/30 bg-card shadow-md p-4 space-y-3">
          <Skeleton className="h-6 w-[300px]" />
          <Skeleton className="h-[180px] w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-1 bg-background min-h-screen max-w-full overflow-x-auto">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Beauty SKU Planner</h1>
          <div className="flex items-center gap-x-6 text-[11px] italic text-muted-foreground mt-1">
            {lastTallySyncTime && (
              <span>
                Tally Updated:{" "}
                {formatDistanceToNow(new Date(lastTallySyncTime), {
                  addSuffix: true,
                })}
              </span>
            )}
            {lastStockSyncTime && (
              <span>
                Vinculum Synced:{" "}
                {formatDistanceToNow(new Date(lastStockSyncTime), {
                  addSuffix: true,
                })}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {!canEdit && (
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground bg-muted px-2.5 py-1 rounded-full border">
              <Lock className="h-3 w-3" />
              Read-only
            </span>
          )}
          {/* Add Drop */}
          {canEdit && (
            <Popover open={addDropOpen} onOpenChange={setAddDropOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  disabled={busy}
                >
                  <Calendar className="h-4 w-4" /> Add Drop
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <CalendarComponent
                  mode="single"
                  onSelect={(d) => d && handleAddDrop(d)}
                />
              </PopoverContent>
            </Popover>
          )}
          {/* Add Bundle */}
          {canEdit && (
            <Popover open={addSkuOpen} onOpenChange={setAddSkuOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  disabled={busy}
                >
                  <Plus className="h-4 w-4" /> Add Bundle
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[350px] p-0" align="end">
                <div className="p-3 border-b">
                  <div className="flex items-center gap-2 px-2 py-1 rounded-md border bg-muted/30">
                    <Search className="h-4 w-4 text-muted-foreground" />
                    <input
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                      placeholder="Search SKU or name..."
                      value={skuSearch}
                      onChange={(e) => setSkuSearch(e.target.value)}
                    />
                  </div>
                </div>
                <ScrollArea className="max-h-[250px]">
                  {availableBundles.length === 0 ? (
                    <div className="p-4 text-center text-sm text-muted-foreground">
                      No bundles available
                    </div>
                  ) : (
                    availableBundles.map((b) => (
                      <button
                        key={b.id}
                        className="w-full text-left px-4 py-2.5 hover:bg-muted/50 transition-colors border-b last:border-0"
                        onClick={() => handleAddSku(b.sku, false)}
                      >
                        <span className="font-mono text-xs text-primary font-semibold">
                          {b.sku}
                        </span>
                        <span className="block text-xs text-muted-foreground truncate">
                          {b.name}
                        </span>
                      </button>
                    ))
                  )}
                </ScrollArea>
              </PopoverContent>
            </Popover>
          )}
          {/* Add SKU */}
          {canEdit && (
            <Popover open={addIndivSkuOpen} onOpenChange={setAddIndivSkuOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  disabled={busy}
                >
                  <Plus className="h-4 w-4" /> Add SKU
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[350px] p-0" align="end">
                <div className="p-3 border-b">
                  <div className="flex items-center gap-2 px-2 py-1 rounded-md border bg-muted/30">
                    <Search className="h-4 w-4 text-muted-foreground" />
                    <input
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                      placeholder="Search SKU or name..."
                      value={indivSkuSearch}
                      onChange={(e) => setIndivSkuSearch(e.target.value)}
                    />
                  </div>
                </div>
                <ScrollArea className="max-h-[250px]">
                  {availableIndividualSkus.length === 0 ? (
                    <div className="p-4 text-center text-sm text-muted-foreground">
                      No SKUs available
                    </div>
                  ) : (
                    availableIndividualSkus.map((b) => (
                      <button
                        key={b.id}
                        className="w-full text-left px-4 py-2.5 hover:bg-muted/50 transition-colors border-b last:border-0"
                        onClick={() => handleAddSku(b.sku, true)}
                      >
                        <span className="font-mono text-xs text-primary font-semibold">
                          {b.sku}
                        </span>
                        <span className="block text-xs text-muted-foreground truncate">
                          {b.name}
                        </span>
                      </button>
                    ))
                  )}
                </ScrollArea>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>

      {/* Expired drops warning */}
      {expiredDrops.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600" />
          <span className="text-sm text-amber-800 dark:text-amber-300">
            {expiredDrops.length} drop(s) have passed dates.
          </span>
          {canEdit &&
            expiredDrops.map((d) => (
              <Button
                key={d.id}
                variant="outline"
                size="sm"
                className="text-xs border-amber-400 text-amber-700"
                onClick={() => setDeleteDropTarget(d)}
              >
                Delete Drop {d.drop_number} ({d.expected_date})
              </Button>
            ))}
        </div>
      )}

      {/* Drop Timeline */}
      {sortedDrops.length > 0 && (
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-semibold text-muted-foreground mb-3">
            Drop Timeline (ordered by receive date)
          </h2>
          <div className="flex gap-4 flex-wrap">
            {sortedDrops.map((drop) => {
              const isExpired =
                drop.expected_date && isPast(parseISO(drop.expected_date));
              return (
                <div
                  key={drop.id}
                  className={cn(
                    "rounded-lg border px-4 py-3 text-sm min-w-[200px]",
                    isExpired
                      ? "border-amber-300 bg-amber-50/50 dark:bg-amber-950/20"
                      : "border-primary/20 bg-primary/5",
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-base">
                      Drop {drop.drop_number}
                    </span>
                    {canEdit && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-destructive/60 hover:text-destructive"
                        onClick={() => setDeleteDropTarget(drop)}
                        disabled={busy}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                  {/* Receive Date */}
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] text-muted-foreground w-[55px]">
                      Receive:
                    </span>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-xs gap-1 px-1.5"
                          disabled={busy || !canEdit}
                        >
                          <Calendar className="h-3 w-3" />
                          {drop.expected_date
                            ? format(parseISO(drop.expected_date), "dd-MMM-yy")
                            : "Set"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                        <CalendarComponent
                          mode="single"
                          selected={
                            drop.expected_date
                              ? parseISO(drop.expected_date)
                              : undefined
                          }
                          onSelect={(d) => d && handleUpdateReceiveDate(drop.id, d)}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  {/* Dispatch Date */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground w-[55px]">
                      Dispatch:
                    </span>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-xs gap-1 px-1.5"
                          disabled={busy || !canEdit}
                        >
                          <Calendar className="h-3 w-3" />
                          {drop.dispatch_date
                            ? format(parseISO(drop.dispatch_date), "dd-MMM-yy")
                            : "Set"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                        <CalendarComponent
                          mode="single"
                          selected={
                            drop.dispatch_date
                              ? parseISO(drop.dispatch_date)
                              : undefined
                          }
                          onSelect={(d) =>
                            d && handleUpdateDispatchDate(drop.id, d)
                          }
                          disabled={
                            drop.expected_date
                              ? { before: parseISO(drop.expected_date) }
                              : undefined
                          }
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====== SECTION 1: Component Incoming Supply (like top of the Excel) ====== */}
      {uniqueComponents.length > 0 && (
        <div className="rounded-xl border bg-card shadow-sm overflow-x-auto">
          <div className="bg-muted/50 p-4 border-b">
            <h2 className="text-base font-semibold">
              Expected Receiving at Warehouse
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Enter expected incoming quantities per component per drop
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/20">
                <TableHead className="min-w-[140px] sticky left-0 bg-muted/20 z-10 p-0">
                  <button
                    onClick={() => handleCompSort("sku")}
                    className="w-full h-full px-4 py-3 flex items-center gap-1.5 hover:bg-muted/40 transition-colors font-semibold text-left"
                  >
                    SKU
                    <span className="text-[10px] text-muted-foreground ml-auto">
                      {compSortKey === "sku" ? (
                        compSortDir === "asc" ? (
                          "↑"
                        ) : (
                          "↓"
                        )
                      ) : (
                        <span className="opacity-30">↕</span>
                      )}
                    </span>
                  </button>
                </TableHead>
                <TableHead className="min-w-[200px]">Name</TableHead>
                <TableHead className="text-center min-w-[90px] p-0">
                  <button
                    onClick={() => handleCompSort("live_stock")}
                    className="w-full h-full px-4 py-3 flex items-center justify-center gap-1.5 hover:bg-muted/40 transition-colors font-bold"
                  >
                    Live Stock
                    <span className="text-[10px] text-muted-foreground">
                      {compSortKey === "live_stock" ? (
                        compSortDir === "asc" ? (
                          "↑"
                        ) : (
                          "↓"
                        )
                      ) : (
                        <span className="opacity-30">↕</span>
                      )}
                    </span>
                  </button>
                </TableHead>
                {sortedDrops.map((drop) => (
                  <TableHead key={drop.id} className="text-center min-w-[120px]">
                    <div className="font-bold">Drop {drop.drop_number}</div>
                    <div className="text-[10px] font-normal text-muted-foreground">
                      {drop.expected_date
                        ? format(parseISO(drop.expected_date), "dd-MMM-yy")
                        : "—"}
                    </div>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedUniqueComponents.map((comp) => (
                <TableRow key={comp.component_sku} className="hover:bg-muted/20">
                  <TableCell className="sticky left-0 bg-card z-10">
                    <SkuHoverImage
                      sku={comp.component_sku}
                      imageUrl={comp.image_url}
                    />
                  </TableCell>
                  <TableCell className="text-sm">{comp.component_name}</TableCell>
                  <TableCell className="text-center font-semibold text-primary">
                    {comp.available_qty}
                  </TableCell>
                  {sortedDrops.map((drop) => (
                    <TableCell key={drop.id} className="p-1">
                      <Input
                        type="number"
                        className="h-8 text-center w-[90px] mx-auto"
                        value={receipts[comp.component_sku]?.[drop.id] || ""}
                        disabled={busy || !canEdit}
                        onChange={(e) => {
                          const qty = parseInt(e.target.value) || 0;
                          setReceipts((prev) => ({
                            ...prev,
                            [comp.component_sku]: {
                              ...(prev[comp.component_sku] || {}),
                              [drop.id]: qty,
                            },
                          }));
                        }}
                        onBlur={() =>
                          handleSaveReceipt(comp.component_sku, drop.id)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* ====== SECTION 2: Per-Bundle SKU Planning Tables ====== */}
      {searchTerm && filteredSavedSkus.length === 0 && (
        <div className="rounded-xl border-2 border-dashed border-muted p-12 text-center">
          <p className="text-muted-foreground text-lg mb-1">
            No results for &ldquo;{searchTerm}&rdquo;
          </p>
          <p className="text-sm text-muted-foreground">
            Try searching by bundle SKU, bundle name, component SKU, or component
            name.
          </p>
        </div>
      )}
      {filteredSavedSkus.map((s) => {
        const bundle = bundleDetails[s.sku];
        if (!bundle?.bom_components) return null;

        return (
          <div
            key={s.id}
            className="rounded-xl border-2 border-primary/30 bg-card shadow-md overflow-x-auto"
          >
            {/* Bundle Header */}
            <div className="bg-primary/10 px-5 py-3 border-b flex justify-between items-center">
              <div className="flex items-center gap-3">
                <HoverCard openDelay={100} closeDelay={100}>
                  <HoverCardTrigger asChild>
                    <div className="h-8 w-8 rounded border bg-white overflow-hidden flex-shrink-0 cursor-zoom-in">
                      <img
                        src={
                          bundle.image_url || "https://placehold.co/100x100?text=NA"
                        }
                        alt={s.sku}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </HoverCardTrigger>
                  <HoverCardContent
                    className="w-80 p-0 overflow-hidden border-2 shadow-2xl z-[100]"
                    align="start"
                  >
                    <div className="relative aspect-square bg-white flex items-center justify-center">
                      <img
                        src={
                          bundle.image_url ||
                          "https://placehold.co/400x400?text=No+Image"
                        }
                        alt={s.sku}
                        className="w-full h-full object-contain p-2"
                      />
                    </div>
                    <div className="p-3 bg-muted/30 border-t">
                      <p className="text-xs font-bold text-primary">{s.sku}</p>
                      <p className="text-[10px] text-muted-foreground line-clamp-1">
                        {s.name}
                      </p>
                    </div>
                  </HoverCardContent>
                </HoverCard>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-primary text-base">{s.sku}</span>
                  {bundle.is_bundle ? (
                    <span className="text-[9px] font-bold uppercase tracking-wider bg-violet-100 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 px-1.5 py-0.5 rounded border border-violet-200 dark:border-violet-800">
                      Bundle
                    </span>
                  ) : (
                    <span className="text-[9px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                      SKU
                    </span>
                  )}
                  <span className="text-sm font-medium text-foreground ml-1">
                    {s.name}
                  </span>
                </div>
              </div>
              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive hover:bg-destructive/10"
                  onClick={() => handleRemoveSku(s.id, s.sku)}
                  disabled={busy}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            <Table>
              <TableHeader>
                {/* Sub-header row: fixed cols + per-drop groups */}
                <TableRow className="bg-muted/30">
                  <TableHead className="min-w-[150px] sticky left-0 bg-muted/30 z-10">
                    Component SKU
                  </TableHead>
                  <TableHead className="min-w-[200px]">Component Name</TableHead>
                  <TableHead className="text-center min-w-[70px]">BOM</TableHead>
                  <TableHead className="text-center min-w-[90px]">
                    Live Stock
                  </TableHead>
                  {sortedDrops.map((drop) => (
                    <TableHead
                      key={drop.id}
                      colSpan={2}
                      className="text-center border-l-2 border-muted min-w-[180px] p-0"
                    >
                      <div className="font-bold py-1 text-sm">
                        Drop {drop.drop_number}
                      </div>
                      <div className="text-[10px] text-muted-foreground pb-0.5">
                        Recv:{" "}
                        {drop.expected_date
                          ? format(parseISO(drop.expected_date), "dd-MMM-yy")
                          : "—"}
                      </div>
                      <div className="text-[10px] text-muted-foreground pb-1">
                        Disp:{" "}
                        {drop.dispatch_date
                          ? format(parseISO(drop.dispatch_date), "dd-MMM-yy")
                          : "—"}
                      </div>
                      <div className="grid grid-cols-2 divide-x divide-muted border-t text-[10px] font-bold bg-muted/40 uppercase">
                        <div className="py-1 text-slate-400 dark:text-slate-500">
                          SOH
                        </div>
                        <div
                          className="py-1 text-primary"
                          title="Quantity (SOH + Drop Receipt)"
                        >
                          QTY (SOH+Drop)
                        </div>
                      </div>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {/* Component rows */}
                {bundle.bom_components.map((comp) => {
                  return (
                    <TableRow
                      key={comp.component_sku}
                      className="hover:bg-muted/10"
                    >
                      <TableCell className="sticky left-0 bg-card z-10">
                        <div className="flex items-center gap-1.5">
                          <SkuHoverImage
                            sku={comp.component_sku}
                            imageUrl={comp.image_url}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {comp.component_name}
                      </TableCell>
                      <TableCell className="text-center font-bold text-primary">
                        {comp.required_qty}
                      </TableCell>
                      <TableCell className="text-center text-muted-foreground">
                        {comp.available_qty}
                      </TableCell>
                      {sortedDrops.map((drop) => {
                        const dd = calculatedData[drop.id]?.bundles[s.sku];
                        const soh = dd?.compSOH[comp.component_sku] ?? 0;
                        const eta = dd?.compETA[comp.component_sku] ?? 0;
                        const isLimiting = dd?.limitingComponents?.includes(
                          comp.component_sku,
                        );
                        return (
                          <React.Fragment key={drop.id}>
                            <TableCell
                              className={cn(
                                "text-center border-l-2 border-muted text-sm",
                                soh < 0
                                  ? "text-destructive font-bold"
                                  : "text-slate-400 dark:text-slate-500",
                                isLimiting && "bg-amber-500/10 dark:bg-amber-500/5",
                              )}
                            >
                              {soh}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-center text-sm",
                                eta < 0 ? "text-destructive font-bold" : "",
                                isLimiting
                                  ? "bg-amber-500/20 dark:bg-amber-500/10 font-bold text-amber-700 dark:text-amber-400"
                                  : "text-foreground",
                              )}
                            >
                              {eta}
                            </TableCell>
                          </React.Fragment>
                        );
                      })}
                    </TableRow>
                  );
                })}

                {/* Max Produceable row */}
                <TableRow className="bg-amber-50/60 dark:bg-amber-950/20 border-t-2">
                  <TableCell
                    colSpan={4}
                    className="text-right font-semibold text-amber-700 dark:text-amber-400 pr-4 sticky left-0 bg-amber-50/60 dark:bg-amber-950/20 z-10"
                  >
                    Max Produceable
                  </TableCell>
                  {sortedDrops.map((drop) => {
                    const maxP =
                      calculatedData[drop.id]?.bundles[s.sku]?.maxProd ?? 0;
                    return (
                      <TableCell
                        key={drop.id}
                        colSpan={2}
                        className="text-center border-l-2 border-muted"
                      >
                        <span className="font-bold text-amber-700 dark:text-amber-400 text-lg">
                          {maxP}
                        </span>
                      </TableCell>
                    );
                  })}
                </TableRow>

                {/* Dispatch Plan row */}
                <TableRow className="bg-primary/5 border-t">
                  <TableCell
                    colSpan={4}
                    className="text-right font-bold text-primary pr-4 sticky left-0 bg-primary/5 z-10"
                  >
                    Dispatch Plan
                  </TableCell>
                  {sortedDrops.map((drop) => {
                    const maxP =
                      calculatedData[drop.id]?.bundles[s.sku]?.maxProd ?? 0;
                    return (
                      <TableCell
                        key={drop.id}
                        colSpan={2}
                        className="border-l-2 border-muted p-2"
                      >
                        <Input
                          type="number"
                          className="h-9 text-center font-bold text-primary bg-white mx-auto w-[100px]"
                          value={dispatches[String(bundle.id)]?.[drop.id] || ""}
                          placeholder={`max ${maxP}`}
                          disabled={busy || !canEdit}
                          onFocus={() => {
                            originalQtyRef.current =
                              dispatches[String(bundle.id)]?.[drop.id] || 0;
                          }}
                          onChange={(e) => {
                            let qty = parseInt(e.target.value) || 0;
                            if (qty < 0) qty = 0;
                            if (qty > maxP) {
                              qty = maxP;
                              toast.warning(
                                `Cannot exceed max produceable (${maxP})`,
                                { id: "max-prod-warning" },
                              );
                            }
                            setDispatches((prev) => ({
                              ...prev,
                              [String(bundle.id)]: {
                                ...(prev[String(bundle.id)] || {}),
                                [drop.id]: qty,
                              },
                            }));
                          }}
                          onBlur={() => {
                            // Check if this new state caused any cascading conflicts
                            const conflicts: Array<{
                              bundleSku: string;
                              bundleId: number;
                              dropNum: number;
                              dropId: number;
                              planned: number;
                              newMax: number;
                            }> = [];

                            sortedDrops.forEach((d) => {
                              savedSkus.forEach((s) => {
                                const b = bundleDetails[s.sku];
                                if (!b) return;
                                // Skip the one we just edited, it's already clamped to its OWN maxP above
                                if (b.id === bundle.id && d.id === drop.id) return;

                                const max =
                                  calculatedData[d.id]?.bundles[s.sku]?.maxProd ??
                                  0;
                                const planned =
                                  dispatches[String(b.id)]?.[d.id] ?? 0;
                                if (planned > max) {
                                  conflicts.push({
                                    bundleSku: s.sku,
                                    bundleId: b.id,
                                    dropNum: d.drop_number,
                                    dropId: d.id,
                                    planned,
                                    newMax: max,
                                  });
                                }
                              });
                            });

                            if (conflicts.length > 0) {
                              isAcceptedRef.current = false;
                              setPendingConflict({
                                triggerBundleId: bundle.id,
                                triggerDropId: drop.id,
                                originalQty: originalQtyRef.current,
                                conflicts,
                              });
                            } else {
                              handleSaveDispatch(bundle.id, drop.id);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            }
                          }}
                        />
                      </TableCell>
                    );
                  })}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        );
      })}

      {/* Cascading Conflict Confirmation */}
      <AlertDialog
        open={!!pendingConflict}
        onOpenChange={(open) => {
          if (!open && pendingConflict) {
            // Revert to original if dismissed and not explicitly accepted
            if (!isAcceptedRef.current) {
              setDispatches((prev) => ({
                ...prev,
                [String(pendingConflict.triggerBundleId)]: {
                  ...(prev[String(pendingConflict.triggerBundleId)] || {}),
                  [pendingConflict.triggerDropId]: pendingConflict.originalQty,
                },
              }));
            }
            setPendingConflict(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cascading Stock Conflict</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  This change reduces the available stock for subsequent drops and
                  invalidates the following planned dispatches:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-sm text-foreground">
                  {pendingConflict?.conflicts.map((c, i) => (
                    <li key={i}>
                      <span className="font-semibold">{c.bundleSku}</span> in Drop{" "}
                      {c.dropNum}: Planned{" "}
                      <span className="text-destructive font-bold">
                        {c.planned}
                      </span>{" "}
                      &rarr; New Max <span className="font-bold">{c.newMax}</span>
                    </li>
                  ))}
                </ul>
                <p>
                  Do you want to proceed and automatically reduce these planned
                  quantities to their new limits?
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel Change</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingConflict) return;
                isAcceptedRef.current = true;

                // Adjust dispatches in client state
                setDispatches((prev) => {
                  const next = { ...prev };
                  pendingConflict.conflicts.forEach((c) => {
                    if (!next[String(c.bundleId)]) next[String(c.bundleId)] = {};
                    next[String(c.bundleId)] = {
                      ...next[String(c.bundleId)],
                      [c.dropId]: c.newMax,
                    };
                  });
                  return next;
                });

                // Auto-save edited item + all adjusted conflicts in database
                setBusy(true);
                try {
                  const promises = [
                    PlannerService.updatePlannerData({
                      type: "dispatch",
                      bundle_sku_id: pendingConflict.triggerBundleId,
                      drop_id: pendingConflict.triggerDropId,
                      quantity:
                        dispatches[String(pendingConflict.triggerBundleId)]?.[
                          pendingConflict.triggerDropId
                        ] || 0,
                    }),
                  ];

                  pendingConflict.conflicts.forEach((c) => {
                    promises.push(
                      PlannerService.updatePlannerData({
                        type: "dispatch",
                        bundle_sku_id: c.bundleId,
                        drop_id: c.dropId,
                        quantity: c.newMax,
                      }),
                    );
                  });

                  await Promise.all(promises);
                  toast.success("Dispatches updated and saved successfully");
                } catch (err) {
                  console.error("Failed to auto-save adjusted dispatches:", err);
                  toast.error("Failed to auto-save adjusted dispatches");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Yes, Auto-Adjust
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Empty state */}
      {savedSkus.length === 0 && (
        <div className="rounded-xl border-2 border-dashed border-muted p-12 text-center">
          <p className="text-muted-foreground text-lg mb-2">
            No bundle SKUs added yet
          </p>
          <p className="text-sm text-muted-foreground">
            Click &quot;Add Bundle&quot; to start planning
          </p>
        </div>
      )}

      {/* Delete Drop Confirmation */}
      <AlertDialog
        open={!!deleteDropTarget}
        onOpenChange={() => setDeleteDropTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete Drop {deleteDropTarget?.drop_number}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete Drop {deleteDropTarget?.drop_number}
              {deleteDropTarget?.expected_date &&
                ` (${format(
                  parseISO(deleteDropTarget.expected_date),
                  "dd-MMM-yyyy",
                )})`}{" "}
              and all associated receipt and dispatch data. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteDropTarget && handleDeleteDrop(deleteDropTarget)}
              disabled={busy}
            >
              Delete Drop
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default BeautySkuPlanner;
