"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import {
  HeroPlannerService,
  HeroSKUCandidate,
  HeroSKURow,
  HERO_CHANNELS,
  HeroAllocationData,
} from "@/middleware/services/planner/heroPlannerService";
import {
  DashboardService,
  BundleProduct,
} from "@/middleware/services/dashboard/dashboardService";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
import { toast } from "sonner";
import { format, addMonths, startOfMonth } from "date-fns";
import {
  Plus,
  Trash2,
  Search,
  Save,
  Loader2,
  Target,
  Lock,
  Upload,
  Download,
  Unlock,
  FileUp,
  FileDown,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

// Rolling window: 4 months back + current month + 4 months ahead = 9 months total.
// Dynamically computed at render time so it always reflects the real current month.
function generateMonthOptions(): { label: string; value: string }[] {
  const now = startOfMonth(new Date());
  return Array.from({ length: 9 }, (_, i) => {
    // i goes from 0 to 8. We subtract 4 to get -4 to +4
    const d = addMonths(now, i - 4);
    return { label: format(d, "MMM yyyy"), value: format(d, "yyyy-MM") };
  });
}

const MONTH_OPTIONS = generateMonthOptions();
const CURRENT_MONTH = format(startOfMonth(new Date()), "yyyy-MM");

// ── Sub-component: SKU image hover ─────────────────────────────────────────

const SkuCell = ({
  sku,
  name,
  imageUrl,
}: {
  sku: string;
  name: string;
  imageUrl?: string | null;
}) => (
  <HoverCard openDelay={200} closeDelay={100}>
    <HoverCardTrigger asChild>
      <span className="cursor-help">
        <span className="font-mono text-xs font-semibold text-primary underline decoration-dotted underline-offset-2">
          {sku}
        </span>
        <span className="block text-[10px] text-muted-foreground truncate max-w-[120px]">
          {name}
        </span>
      </span>
    </HoverCardTrigger>
    <HoverCardContent className="w-56 p-0 overflow-hidden border shadow-xl z-[100]">
      <div className="relative aspect-square bg-muted flex items-center justify-center">
        <img
          src={imageUrl || "https://placehold.co/300x300?text=No+Image"}
          alt={sku}
          className="w-full h-full object-contain p-2"
          onError={(e) => {
            (e.target as any).src = "https://placehold.co/300x300?text=No+Image";
          }}
        />
      </div>
      <div className="p-2 bg-muted/30 border-t">
        <p className="text-[10px] font-bold text-primary tracking-tight">{sku}</p>
        <p className="text-[10px] text-muted-foreground truncate">{name}</p>
      </div>
    </HoverCardContent>
  </HoverCard>
);

const trim = (num: number, digits: number) => {
  return Number.isInteger(num) ? num.toString() : num.toFixed(digits);
};

const formatCurrency = (value: number) => {
  if (value === 0) return "0";
  if (value >= 1e7) return `₹${trim(value / 1e7, 1)}Cr`;
  if (value >= 1e5) return `₹${trim(value / 1e5, 1)}L`;
  if (value >= 1e3) return `₹${trim(value / 1e3, 1)}k`;
  return `₹${trim(value, 0)}`;
};

// ── Main Page ───────────────────────────────────────────────────────────────

export default function HeroTargetsTab() {
  const router = useRouter();
  const validationToken = useStore((s) => s.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  // ── State ──
  const [selectedMonth, setSelectedMonth] = useState(CURRENT_MONTH);
  const [candidates, setCandidates] = useState<HeroSKUCandidate[]>([]);
  const [rows, setRows] = useState<HeroSKURow[]>([]);
  const [skuSearch, setSkuSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  // local edit state: rowIndex → channelIndex → qty string
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});

  const [bundleDetails, setBundleDetails] = useState<Record<string, BundleProduct>>(
    {},
  );
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [isLocking, setIsLocking] = useState(false);

  const [isMonthLocked, setIsMonthLocked] = useState(false);
  const [allocations, setAllocations] = useState<
    Record<string, Record<string, HeroAllocationData>>
  >({});
  const [logsModalOpen, setLogsModalOpen] = useState(false);
  const [activeLogs, setActiveLogs] = useState<{
    sku: string;
    channel: string;
    data: HeroAllocationData;
  } | null>(null);

  // ── Auth check ──
  useEffect(() => {
    validationToken().then((valid) => {
      if (!valid) router.push("/auth/login");
    });
  }, []);

  useEffect(() => {
    HeroPlannerService.getCandidates()
      .then((res) => setCandidates(res.candidates || []))
      .catch(() => toast.error("Failed to load SKU candidates"));

    Promise.all([
      DashboardService.getBundleInventory(),
      DashboardService.getIndividualSkus(),
    ])
      .then(([bundles, individuals]) => {
        const bundleMap: Record<string, BundleProduct> = {};
        bundles.forEach((b) => {
          bundleMap[b.sku] = b;
        });
        individuals.forEach((i) => {
          bundleMap[i.sku] = i;
        });
        setBundleDetails(bundleMap);
      })
      .catch(() => console.error("Failed to load inventory details"));
  }, []);

  // ── Load targets whenever month changes ──
  const loadTargets = useCallback(async (month: string) => {
    setIsLoading(true);
    try {
      const res = await HeroPlannerService.getTargets(month);
      setRows(res.skus);
      // Prefill edit state from loaded data
      const initEdits: Record<string, Record<string, string>> = {};
      res.skus.forEach((row) => {
        initEdits[row.sku] = {};
        HERO_CHANNELS.forEach((ch) => {
          initEdits[row.sku][ch] = String(row.channels[ch] ?? "");
        });
      });
      setEdits(initEdits);

      setIsMonthLocked(res.locked || false);
      setAllocations(res.allocations || {});
    } catch {
      toast.error("Failed to load hero targets");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTargets(selectedMonth);
  }, [selectedMonth, loadTargets]);

  // ── Already added SKUs set ──
  const addedSkus = useMemo(() => new Set(rows.map((r) => r.sku)), [rows]);

  // ── Filtered candidates for the popover ──
  const filteredCandidates = useMemo(() => {
    const q = skuSearch.toLowerCase();
    return candidates.filter(
      (c) =>
        !addedSkus.has(c.sku) &&
        (!q ||
          c.sku.toLowerCase().includes(q) ||
          (c.name || "").toLowerCase().includes(q)),
    );
  }, [candidates, addedSkus, skuSearch]);

  // ── Handlers ──
  const toggleRow = (sku: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(sku)) {
        next.delete(sku);
      } else {
        next.add(sku);
      }
      return next;
    });
  };

  const handleAddSKU = (candidate: HeroSKUCandidate) => {
    if (addedSkus.has(candidate.sku)) {
      toast.info(`${candidate.sku} is already in the plan`);
      return;
    }
    const newRow: HeroSKURow = {
      sku: candidate.sku,
      name: candidate.name,
      asp: candidate.asp,
      image_url: candidate.image_url,
      channels: Object.fromEntries(HERO_CHANNELS.map((ch) => [ch, 0])),
    };
    setRows((prev) => [...prev, newRow]);
    setEdits((prev) => ({
      ...prev,
      [candidate.sku]: Object.fromEntries(HERO_CHANNELS.map((ch) => [ch, ""])),
    }));
    setAddOpen(false);
    setSkuSearch("");
  };

  const handleEditQty = (sku: string, channel: string, val: string) => {
    if (val !== "" && isNaN(Number(val))) return;
    setEdits((prev) => ({
      ...prev,
      [sku]: { ...(prev[sku] || {}), [channel]: val },
    }));
  };

  const handleBlur = async (sku: string, channel: string, val: string) => {
    const qty = val === "" ? 0 : Number(val);
    try {
      await HeroPlannerService.saveTargets(selectedMonth, [
        { sku, channel, target_qty: qty },
      ]);
    } catch {
      toast.error(`Failed to auto-save ${sku} for ${channel}`);
    }
  };

  const handleToggleLock = async () => {
    if (isLocking) return;
    setIsLocking(true);
    try {
      const res = await HeroPlannerService.toggleLockMonth(selectedMonth);
      setIsMonthLocked(res.locked);
      toast.success(`Month ${res.locked ? "locked" : "unlocked"}`);
      if (res.locked) {
        const allocRes = await HeroPlannerService.getAllocations(selectedMonth);
        setAllocations(allocRes.allocations || {});
      } else {
        setAllocations({});
      }
    } catch (err: any) {
      toast.error(err?.body?.error || "Failed to toggle lock");
    } finally {
      setIsLocking(false);
    }
  };

  const handleDeleteRow = (sku: string) => {
    setDeleteTarget(sku);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await HeroPlannerService.deleteSKU(deleteTarget, selectedMonth);
      setRows((prev) => prev.filter((r) => r.sku !== deleteTarget));
      setEdits((prev) => {
        const next = { ...prev };
        delete next[deleteTarget];
        return next;
      });
      toast.success(`${deleteTarget} removed from hero plan`);
    } catch {
      toast.error("Failed to remove SKU");
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const targets: { sku: string; channel: string; target_qty: number }[] = [];
      rows.forEach((row) => {
        HERO_CHANNELS.forEach((ch) => {
          const rawVal = edits[row.sku]?.[ch];
          const qty = rawVal === "" ? 0 : Number(rawVal);
          targets.push({ sku: row.sku, channel: ch, target_qty: qty });
        });
      });
      await HeroPlannerService.saveTargets(selectedMonth, targets);
      toast.success("Hero SKU targets saved!");
      // Reload to get fresh server state
      await loadTargets(selectedMonth);
    } catch {
      toast.error("Failed to save targets");
    } finally {
      setIsSaving(false);
    }
  };

  // ── Bulk upload ──
  const handleBulkUpload = async (file: File) => {
    try {
      const res = await HeroPlannerService.bulkUploadTargets(file);
      // The backend already sends a comprehensive summary message:
      // "Bulk upload complete: X saved, Y skipped, Z past-month rows ignored."
      toast.success(res.message, { duration: 5000 });
      await loadTargets(selectedMonth);
    } catch (err: any) {
      toast.error(err?.body?.error || "Bulk upload failed");
    }
  };

  // ── Download template ──
  const handleDownloadTemplate = () => {
    const headers = ["SKU", "Month", ...HERO_CHANNELS];
    const example = [
      "HDC-EXAMPLE-001",
      format(startOfMonth(new Date()), "yyyy-MM"),
      ...HERO_CHANNELS.map(() => "0"),
    ];
    const csvContent = [headers, example].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hero_sku_targets_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  // ── Past month = read-only ──
  const isPastMonth = selectedMonth < CURRENT_MONTH;
  const isLockedView = isPastMonth || isMonthLocked;

  const filteredRows = useMemo(() => {
    const q = (searchTerm || "").toLowerCase().trim();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.sku.toLowerCase().includes(q) || (r.name || "").toLowerCase().includes(q),
    );
  }, [rows, searchTerm]);

  // ── Computed totals ──
  const totals = useMemo(() => {
    const totals: Record<string, number> = {};
    HERO_CHANNELS.forEach((ch) => {
      totals[ch] = rows.reduce((acc, row) => {
        const val = Number(edits[row.sku]?.[ch] || 0);
        return acc + (isNaN(val) ? 0 : val);
      }, 0);
    });
    return totals;
  }, [rows, edits]);

  // Revenue totals per channel
  const revenueTotals = useMemo(() => {
    const rev: Record<string, number> = {};
    HERO_CHANNELS.forEach((ch) => {
      rev[ch] = rows.reduce((acc, row) => {
        const qty = Number(edits[row.sku]?.[ch] || 0);
        return acc + (isNaN(qty) ? 0 : qty * (row.asp || 0));
      }, 0);
    });
    return rev;
  }, [rows, edits]);

  const grandTotal = useMemo(
    () => Object.values(totals).reduce((a, b) => a + b, 0),
    [totals],
  );

  const grandRevenue = useMemo(
    () => Object.values(revenueTotals).reduce((a, b) => a + b, 0),
    [revenueTotals],
  );

  // ── Loading skeleton ──
  if (isLoading && rows.length === 0) {
    return (
      <div className="p-6 space-y-6 bg-background min-h-screen">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-[240px]" />
          <div className="flex gap-3">
            <Skeleton className="h-9 w-[150px]" />
            <Skeleton className="h-9 w-[120px]" />
            <Skeleton className="h-9 w-[100px]" />
          </div>
        </div>
        <Skeleton className="h-[500px] w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-hidden flex flex-col relative h-full">
      {/* ── Top Toolbar ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-4 py-2 border-b">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Channel Targets</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Set channel-wise target quantities per SKU. Revenue is auto-calculated
            from ASP.
          </p>
        </div>

        {/* Right side Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Month Selector */}
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[145px] h-9 font-semibold text-xs shadow-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[300px] overflow-y-auto">
              {MONTH_OPTIONS.map((m) => (
                <SelectItem
                  key={m.value}
                  value={m.value}
                  className={
                    m.value === CURRENT_MONTH ? "font-bold text-primary" : ""
                  }
                >
                  {m.label}
                  {m.value === CURRENT_MONTH && " ✦"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Lock/Unlock Button */}
          {!isPastMonth ? (
            <Button
              variant={isMonthLocked ? "secondary" : "outline"}
              size="sm"
              className={cn(
                "gap-2 h-9 shadow-sm transition-all",
                isMonthLocked &&
                  "bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400",
              )}
              onClick={handleToggleLock}
              disabled={isLocking}
              title={
                isMonthLocked
                  ? "Unlock targets for this month"
                  : "Lock targets for this month"
              }
            >
              {isLocking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isMonthLocked ? (
                <Lock className="h-4 w-4" />
              ) : (
                <Unlock className="h-4 w-4" />
              )}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 h-9 bg-muted/50 text-muted-foreground cursor-not-allowed opacity-80"
              disabled
              title="Past month is permanently read-only"
            >
              <Lock className="h-4 w-4" />
            </Button>
          )}

          {/* Add SKU Popover — hidden for locked months */}
          {!isLockedView && (
            <Popover open={addOpen} onOpenChange={setAddOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 h-9 font-medium shadow-sm hover:bg-accent hover:text-accent-foreground transition-all"
                >
                  <Plus className="h-4 w-4" />
                  Add SKU
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[340px] p-0" align="end">
                <div className="p-3 border-b bg-muted/30">
                  <div className="flex items-center gap-2 px-2 py-1.5 rounded-md border bg-background">
                    <Search className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <input
                      className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                      placeholder="Search by SKU or name…"
                      value={skuSearch}
                      onChange={(e) => setSkuSearch(e.target.value)}
                      autoFocus
                    />
                  </div>
                </div>
                <ScrollArea className="max-h-[260px]">
                  {filteredCandidates.length === 0 ? (
                    <div className="p-6 text-center text-sm text-muted-foreground">
                      {skuSearch
                        ? "No matching SKUs found"
                        : "All SKUs already added"}
                    </div>
                  ) : (
                    filteredCandidates.map((c) => (
                      <button
                        key={c.sku}
                        className="w-full text-left px-4 py-2.5 hover:bg-muted/60 transition-colors border-b last:border-0"
                        onClick={() => handleAddSKU(c)}
                      >
                        <span className="font-mono text-xs text-primary font-semibold">
                          {c.sku}
                        </span>
                        <span className="block text-xs text-muted-foreground truncate">
                          {c.name}
                        </span>
                        {c.asp > 0 && (
                          <span className="text-[10px] text-muted-foreground/70">
                            ASP ₹{c.asp.toLocaleString("en-IN")}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </ScrollArea>
              </PopoverContent>
            </Popover>
          )}

          {/* Import Dropdown — hidden for locked months */}
          {!isLockedView && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 gap-2 font-medium border-dashed hover:border-primary/50 transition-all shadow-sm"
                >
                  <Upload className="h-4 w-4 text-muted-foreground" />
                  <span>Import Targets</span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground/70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-[180px] p-1.5 shadow-lg rounded-xl border"
              >
                <DropdownMenuItem
                  onClick={handleDownloadTemplate}
                  className="flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors"
                >
                  <FileDown className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold">Download Template</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setUploadOpen(true)}
                  className="flex items-center gap-2 p-2 rounded-lg mt-1 cursor-pointer transition-colors"
                >
                  <FileUp className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="text-xs font-semibold">Upload Excel/CSV</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* ── Summary Cards ── */}
      {rows.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Hero SKUs
            </p>
            <p className="text-2xl font-bold">{rows.length}</p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Total Target Qty
            </p>
            <p className="text-2xl font-bold">
              {grandTotal.toLocaleString("en-IN")}
            </p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Target Revenue
            </p>
            <p className="text-2xl font-bold">{formatCurrency(grandRevenue)}</p>
          </div>
          <div className="rounded-lg border bg-card px-4 py-3">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">
              Planning Month
            </p>
            <p className="text-2xl font-bold">
              {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
            </p>
          </div>
        </div>
      )}

      {/* ── Empty State ── */}
      {rows.length === 0 && !isLoading && (
        <div className="flex flex-col items-center justify-center py-20 rounded-xl border border-dashed border-muted-foreground/30 bg-card">
          <Target className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <h3 className="text-base font-semibold text-muted-foreground">
            No Hero SKUs for{" "}
            {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
          </h3>
          <p className="text-sm text-muted-foreground/70 mt-1">
            Click <strong>Add SKU</strong> to start planning
          </p>
        </div>
      )}

      {/* ── Main Grid ── */}
      {rows.length > 0 && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-auto max-h-[calc(100vh-150px)]">
            <Table>
              <TableHeader className="sticky top-0 z-30 shadow-sm bg-muted">
                <TableRow className="bg-muted hover:bg-muted">
                  <TableHead className="sticky left-0 z-40 bg-muted min-w-[160px] font-semibold border-r">
                    SKU
                  </TableHead>
                  <TableHead className="text-right border-r min-w-[70px] font-semibold">
                    ASP (₹)
                  </TableHead>
                  <TableHead className="text-right border-r min-w-[80px] font-semibold">
                    Avail. Stock
                  </TableHead>
                  <TableHead className="text-right border-r min-w-[100px] font-semibold bg-primary/5">
                    Qty & Rev
                  </TableHead>
                  {HERO_CHANNELS.map((ch) => (
                    <TableHead
                      key={ch}
                      className="text-center min-w-[110px] font-semibold border-r last:border-r-0 whitespace-nowrap"
                    >
                      {ch}
                    </TableHead>
                  ))}
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((row) => {
                  const rowTotalQty = HERO_CHANNELS.reduce((acc, ch) => {
                    return acc + Number(edits[row.sku]?.[ch] || 0);
                  }, 0);
                  const rowRevenue = rowTotalQty * (row.asp || 0);

                  const bundle = bundleDetails[row.sku];
                  const hasComponents =
                    bundle?.bom_components && bundle.bom_components.length > 0;
                  const isExpanded = expandedRows.has(row.sku);

                  return (
                    <React.Fragment key={row.sku}>
                      <TableRow className="hover:bg-muted/30 transition-colors">
                        {/* SKU sticky column */}
                        <TableCell className="sticky left-0 z-10 bg-background border-r py-2 px-3">
                          <div className="flex items-center gap-1.5">
                            {hasComponents ? (
                              <button
                                onClick={() => toggleRow(row.sku)}
                                className="p-0.5 hover:bg-muted rounded text-muted-foreground flex-shrink-0"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </button>
                            ) : (
                              <div className="w-[20px]" />
                            )}
                            <SkuCell
                              sku={row.sku}
                              name={row.name}
                              imageUrl={row.image_url}
                            />
                          </div>
                        </TableCell>

                        {/* ASP */}
                        <TableCell className="text-right border-r py-2 text-sm text-muted-foreground">
                          {row.asp > 0
                            ? row.asp.toLocaleString("en-IN", {
                                maximumFractionDigits: 0,
                              })
                            : "—"}
                        </TableCell>

                        {/* Avail. Stock */}
                        <TableCell className="text-right border-r py-2 text-sm text-muted-foreground font-medium">
                          {bundleDetails[row.sku]?.available_qty ?? "—"}
                        </TableCell>

                        {/* Row totals */}
                        <TableCell className="text-right border-r bg-primary/5 py-2 font-semibold text-sm">
                          <div className="flex flex-col items-end">
                            <span>
                              {rowTotalQty > 0
                                ? rowTotalQty.toLocaleString("en-IN")
                                : "—"}
                            </span>
                            {rowRevenue > 0 && (
                              <span className="text-[10px] text-muted-foreground font-medium mt-0.5">
                                {formatCurrency(rowRevenue)}
                              </span>
                            )}
                          </div>
                        </TableCell>

                        {/* Channel qty inputs */}
                        {HERO_CHANNELS.map((ch) => {
                          const val = edits[row.sku]?.[ch] ?? "";
                          const numVal = Number(val);
                          const revenue =
                            val !== "" && !isNaN(numVal) && row.asp > 0
                              ? numVal * row.asp
                              : null;
                          return (
                            <TableCell
                              key={ch}
                              className="text-center border-r last:border-r-0 py-1.5 px-2"
                            >
                              <div className="flex flex-col items-center gap-0.5">
                                {isLockedView ? (
                                  (() => {
                                    const alloc =
                                      allocations[row.sku]?.[ch]?.total_allocated ||
                                      0;
                                    return (
                                      <div
                                        className="flex flex-col items-center gap-0.5 cursor-pointer hover:bg-muted/50 rounded p-1 transition-colors"
                                        onClick={() => {
                                          setActiveLogs({
                                            sku: row.sku,
                                            channel: ch,
                                            data: allocations[row.sku]?.[ch] || {
                                              total_allocated: 0,
                                              logs: [],
                                            },
                                          });
                                          setLogsModalOpen(true);
                                        }}
                                      >
                                        <span
                                          className={cn(
                                            "text-sm font-semibold whitespace-nowrap",
                                            numVal > 0
                                              ? "text-foreground"
                                              : "text-muted-foreground/40",
                                          )}
                                        >
                                          <span
                                            className={
                                              alloc > 0 ? "text-emerald-600" : ""
                                            }
                                          >
                                            {alloc > 0
                                              ? alloc.toLocaleString("en-IN")
                                              : "0"}
                                          </span>
                                          {" / "}
                                          {numVal > 0
                                            ? numVal.toLocaleString("en-IN")
                                            : "0"}
                                        </span>
                                        {revenue !== null && revenue > 0 && (
                                          <span className="text-[9px] text-muted-foreground">
                                            {formatCurrency(revenue)}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <>
                                    <Input
                                      type="number"
                                      min={0}
                                      value={val}
                                      onChange={(e) =>
                                        handleEditQty(row.sku, ch, e.target.value)
                                      }
                                      onBlur={(e) =>
                                        handleBlur(row.sku, ch, e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          (e.target as HTMLInputElement).blur();
                                        }
                                      }}
                                      placeholder="0"
                                      className={cn(
                                        "h-7 w-20 text-center text-xs px-1",
                                        numVal > 0 &&
                                          "border-primary/40 bg-primary/5 font-semibold",
                                      )}
                                    />
                                    {revenue !== null && revenue > 0 && (
                                      <span className="text-[9px] text-muted-foreground">
                                        {formatCurrency(revenue)}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </TableCell>
                          );
                        })}

                        {/* Delete — hidden for locked months */}
                        <TableCell className="py-2 px-2">
                          {!isLockedView && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive/50 hover:text-destructive hover:bg-destructive/10"
                              onClick={() => handleDeleteRow(row.sku)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                      {isExpanded && hasComponents && (
                        <TableRow className="bg-muted/20 border-b">
                          <TableCell
                            colSpan={5 + HERO_CHANNELS.length}
                            className="p-4"
                          >
                            <div className="pl-6 border-l-2 border-primary/20 ml-3">
                              <p className="text-[10px] font-bold mb-3 text-muted-foreground uppercase tracking-wider">
                                Bundle Components
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                                {bundle.bom_components.map((comp) => (
                                  <div
                                    key={comp.component_sku}
                                    className="flex items-center gap-3 p-2.5 border border-muted-foreground/20 rounded-md bg-background shadow-sm hover:border-primary/30 transition-colors"
                                  >
                                    <HoverCard openDelay={200} closeDelay={100}>
                                      <HoverCardTrigger asChild>
                                        <div className="cursor-help relative flex-shrink-0">
                                          {comp.image_url ? (
                                            <img
                                              src={comp.image_url}
                                              alt={comp.component_sku}
                                              className="w-10 h-10 object-contain rounded border"
                                            />
                                          ) : (
                                            <div className="w-10 h-10 bg-muted rounded border flex items-center justify-center text-[8px] text-muted-foreground text-center">
                                              No Img
                                            </div>
                                          )}
                                        </div>
                                      </HoverCardTrigger>
                                      <HoverCardContent className="w-56 p-0 overflow-hidden border shadow-xl z-[100]">
                                        <div className="relative aspect-square bg-muted flex items-center justify-center">
                                          <img
                                            src={
                                              comp.image_url ||
                                              "https://placehold.co/300x300?text=No+Image"
                                            }
                                            alt={comp.component_sku}
                                            className="w-full h-full object-contain p-2"
                                            onError={(e) => {
                                              (e.target as any).src =
                                                "https://placehold.co/300x300?text=No+Image";
                                            }}
                                          />
                                        </div>
                                        <div className="p-2 bg-muted/30 border-t">
                                          <p className="text-[10px] font-bold text-primary tracking-tight">
                                            {comp.component_sku}
                                          </p>
                                          <p className="text-[10px] text-muted-foreground truncate">
                                            {comp.component_name}
                                          </p>
                                        </div>
                                      </HoverCardContent>
                                    </HoverCard>
                                    <div className="flex-1 min-w-0">
                                      <p className="text-[11px] font-bold text-primary truncate">
                                        {comp.component_sku}
                                      </p>
                                      <p className="text-[9px] text-muted-foreground truncate">
                                        {comp.component_name}
                                      </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 pl-3 border-l pr-3 border-r">
                                      <p className="text-[9px] text-muted-foreground uppercase tracking-wider">
                                        Live Stock
                                      </p>
                                      <p
                                        className={cn(
                                          "text-xs font-semibold",
                                          comp.available_qty < comp.required_qty
                                            ? "text-destructive"
                                            : "text-primary",
                                        )}
                                      >
                                        {comp.available_qty}
                                      </p>
                                    </div>
                                    <div className="text-right flex-shrink-0 pl-3">
                                      <p className="text-[9px] text-muted-foreground uppercase tracking-wider">
                                        Qty/Unit
                                      </p>
                                      <p className="text-sm font-black">
                                        {comp.required_qty}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  );
                })}

                {/* Combined totals row */}
                <TableRow className="sticky bottom-0 z-20 bg-muted/90 backdrop-blur-sm border-t-2 font-bold shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] hover:bg-muted/90">
                  <TableCell className="sticky left-0 z-40 bg-muted border-r py-3 px-3 text-sm font-bold text-primary">
                    GRAND TOTALS
                  </TableCell>
                  <TableCell className="border-r bg-muted/50" />
                  <TableCell className="border-r bg-muted/50" />
                  <TableCell className="text-right border-r bg-primary/10 py-2 font-bold text-primary">
                    <div className="flex flex-col items-end">
                      <span className="text-sm">
                        {grandTotal.toLocaleString("en-IN")}
                      </span>
                      <span className="text-[10px] text-muted-foreground mt-0.5">
                        {formatCurrency(grandRevenue)}
                      </span>
                    </div>
                  </TableCell>
                  {HERO_CHANNELS.map((ch) => (
                    <TableCell
                      key={ch}
                      className="text-center border-r last:border-r-0 py-2"
                    >
                      <div className="flex flex-col items-center">
                        {totals[ch] > 0 ? (
                          <span className="font-bold text-primary text-sm">
                            {totals[ch].toLocaleString("en-IN")}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                        {revenueTotals[ch] > 0 && (
                          <span className="text-[10px] font-semibold text-primary/70 mt-0.5">
                            {formatCurrency(revenueTotals[ch])}
                          </span>
                        )}
                      </div>
                    </TableCell>
                  ))}
                  <TableCell className="bg-muted/50" />
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation ── */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Hero SKU</AlertDialogTitle>
            <AlertDialogDescription>
              Remove <strong>{deleteTarget}</strong> from the hero plan for{" "}
              <strong>
                {MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}
              </strong>
              ? This will also zero out its targets in the MTD table.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive hover:bg-destructive/90"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Allocation Logs Modal ── */}
      <Dialog open={logsModalOpen} onOpenChange={setLogsModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Allocation History</DialogTitle>
            <DialogDescription>
              {activeLogs?.sku} - {activeLogs?.channel}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            <div className="flex items-center justify-between text-sm border-b pb-2">
              <span className="text-muted-foreground">Total Target Requested:</span>
              <span className="font-semibold">
                {Number(
                  edits[activeLogs?.sku || ""]?.[activeLogs?.channel || ""] || 0,
                ).toLocaleString("en-IN")}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm border-b pb-2">
              <span className="text-muted-foreground">Total Allocated:</span>
              <span className="font-semibold text-emerald-600">
                {Number(activeLogs?.data.total_allocated || 0).toLocaleString(
                  "en-IN",
                )}
              </span>
            </div>
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground mt-2">
                Logs
              </h4>
              {!activeLogs?.data.logs || activeLogs.data.logs.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">
                  No allocations yet.
                </p>
              ) : (
                activeLogs.data.logs.map((log, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between bg-muted/30 p-2.5 rounded-md text-sm border"
                  >
                    <div>
                      <p className="font-semibold text-emerald-600">
                        +{Number(log.qty).toLocaleString("en-IN")}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        by {log.allocated_by}
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground bg-background px-2 py-1 rounded border">
                      {log.timestamp
                        ? new Date(log.timestamp).toLocaleString("en-IN")
                        : ""}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Bulk Upload Dialog ── */}
      <UploadFileDialog
        title="Bulk Upload Hero SKU Targets"
        open={uploadOpen}
        setOpen={setUploadOpen}
        showUploadOptions={false}
        onUpload={handleBulkUpload}
      />
    </div>
  );
}
