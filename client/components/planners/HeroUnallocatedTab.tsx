"use client";

import React, { useEffect, useState } from "react";
import {
  HeroPlannerService,
  HERO_CHANNELS,
} from "@/middleware/services/planner/heroPlannerService";
import { toast } from "sonner";
import { Loader2, PackageOpen, Plus, Save, History, Gem, Star } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format } from "date-fns";
import useStore from "@/stores/authStore";
import useSearchStore from "@/stores/searchStore";
import { ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

interface InboundLog {
  source_type: string;
  source_id: string;
  qty: number;
  timestamp: string;
}

interface SkuData {
  sku: string;
  uom: string;
  priority: string;
  category: string;
  total_unallocated: number;
}

interface TargetAllocationRow {
  channel_name: string;
  month: string;
  qty: number;
}

const PriorityIcon = ({ priority }: { priority?: string }) => {
  if (priority === "DIAMOND") {
    return <Gem className="h-3 w-3 text-blue-500 shrink-0" />;
  }
  if (priority === "HERO") {
    return <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 shrink-0" />;
  }
  return null;
};

export default function HeroUnallocatedTab() {
  const { user } = useStore();
  const { searchTerm } = useSearchStore();
  const canAllocate = user?.role === 7 || user?.id === 11;

  const [activeTab, setActiveTab] = useState("main");
  const [data, setData] = useState<SkuData[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [logsModalOpen, setLogsModalOpen] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<InboundLog[]>([]);
  const [selectedSkuForLogs, setSelectedSkuForLogs] = useState<string>("");
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotalPages, setLogsTotalPages] = useState(1);

  // Sorting state
  const [sortConfig, setSortConfig] = useState<{
    key: string;
    direction: "asc" | "desc";
  } | null>(null);

  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [selectedSkuForAlloc, setSelectedSkuForAlloc] = useState<SkuData | null>(
    null,
  );

  // Allocation State
  const [allocContext, setAllocContext] = useState<any>(null);
  const [targetAllocMatrix, setTargetAllocMatrix] = useState<
    Record<string, Record<string, number>>
  >({});
  const [bundleReservedQty, setBundleReservedQty] = useState<number | "">(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingContext, setIsLoadingContext] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const res = await HeroPlannerService.getUnallocated();
      setData(res || []);
    } catch {
      toast.error("Failed to load unallocated inventory");
    } finally {
      setIsLoading(false);
    }
  };

  const filteredData = React.useMemo(() => {
    let result = data.filter((row) => row.category === activeTab);
    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter((row) => row.sku.toLowerCase().includes(lowerSearch));
    }

    // Default sorting by priority
    const priorityWeight: Record<string, number> = {
      DIAMOND: 3,
      HERO: 2,
      NORMAL: 1,
    };

    result.sort((a, b) => {
      if (sortConfig) {
        if (sortConfig.key === "total_unallocated") {
          return sortConfig.direction === "asc"
            ? a.total_unallocated - b.total_unallocated
            : b.total_unallocated - a.total_unallocated;
        }
      }
      // Default: sort by priority desc
      const weightA = priorityWeight[a.priority] || 0;
      const weightB = priorityWeight[b.priority] || 0;
      return weightB - weightA;
    });

    return result;
  }, [data, searchTerm, activeTab, sortConfig]);

  const toggleSort = (key: string) => {
    setSortConfig((prev) => {
      if (prev?.key === key) {
        return prev.direction === "asc" ? { key, direction: "desc" } : null; // Reset to default on 3rd click
      }
      return { key, direction: "desc" };
    });
  };

  const totalMain = data.filter((d) => d.category === "main").length;
  const totalOverstock = data.filter((d) => d.category === "overstock").length;

  const totalSkus = filteredData.length;
  const totalUnallocatedQty = filteredData.reduce(
    (acc, row) => acc + row.total_unallocated,
    0,
  );

  const handleOpenLogs = async (skuData: SkuData) => {
    setSelectedSkuForLogs(skuData.sku);
    setSelectedLogs([]);
    setLogsPage(1);
    setLogsTotalPages(1);
    setLogsModalOpen(true);
    fetchLogs(skuData.sku, 1);
  };

  const fetchLogs = async (sku: string, page: number) => {
    setIsLoadingLogs(true);
    try {
      const res = await HeroPlannerService.getUnallocatedLogs(sku, page, 15);
      setSelectedLogs(res.data || []);
      setLogsPage(res.page || 1);
      setLogsTotalPages(res.pages || 1);
    } catch {
      toast.error("Failed to load logs for this SKU");
    } finally {
      setIsLoadingLogs(false);
    }
  };

  const handleOpenAlloc = async (skuData: SkuData) => {
    setSelectedSkuForAlloc(skuData);
    setBundleReservedQty(0);
    setTargetAllocMatrix({});
    setAllocContext(null);
    setAllocModalOpen(true);

    setIsLoadingContext(true);
    try {
      const res = await HeroPlannerService.getAllocationContext(skuData.sku);
      setAllocContext(res);
      setBundleReservedQty(res?.bundle_reserved_qty || 0);
    } catch {
      toast.error("Failed to fetch allocation context for SKU");
      setAllocContext(null);
    } finally {
      setIsLoadingContext(false);
    }
  };

  const handleUpdateMatrix = (
    month: string,
    channel: string,
    val: string,
    remaining: number,
  ) => {
    // Never let a channel be allocated past what its target still needs.
    const num = Math.max(0, Math.min(Number(val) || 0, Math.max(0, remaining)));
    if (Number(val) > remaining) {
      toast.error(
        `${channel} ${month}: only ${remaining} left against the target.`,
      );
    }
    setTargetAllocMatrix((prev) => ({
      ...prev,
      [month]: {
        ...(prev[month] || {}),
        [channel]: num,
      },
    }));
  };

  const handleSaveAllocations = async () => {
    if (!selectedSkuForAlloc || !allocContext) return;

    let targetAllocations: any[] = [];
    Object.entries(targetAllocMatrix).forEach(([month, channels]) => {
      Object.entries(channels).forEach(([channel_name, qty]) => {
        if (qty > 0) {
          targetAllocations.push({ month, channel_name, qty });
        }
      });
    });

    const bundleRequested = allocContext.is_bundle_component
      ? Number(bundleReservedQty) || 0
      : 0;
    const totalTarget = targetAllocations.reduce((acc, row) => acc + row.qty, 0);
    const totalRequested = bundleRequested + totalTarget;

    if (totalRequested > selectedSkuForAlloc.total_unallocated) {
      toast.error(
        `Cannot allocate more than available unallocated balance (${selectedSkuForAlloc.total_unallocated}).`,
      );
      return;
    }

    if (totalRequested === 0) {
      toast.error("Please specify at least some quantity to allocate or reserve.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await HeroPlannerService.allocateStock({
        sku: selectedSkuForAlloc.sku,
        bundle_reserved_qty: allocContext.is_bundle_component
          ? Number(bundleReservedQty) || 0
          : undefined,
        target_allocations: targetAllocations,
      });
      toast.success("Stock allocated successfully");
      setAllocModalOpen(false);

      // Update local state instead of refetching everything
      if (res?.updated_sku) {
        setData((prev) => {
          if (res.updated_sku.total_unallocated <= 0) {
            // SKU fully allocated — remove from list
            return prev.filter((d) => d.sku !== res.updated_sku.sku);
          }
          // Update the row in-place
          return prev.map((d) =>
            d.sku === res.updated_sku.sku
              ? { ...d, total_unallocated: res.updated_sku.total_unallocated }
              : d,
          );
        });
      }
    } catch (e: any) {
      const errorMsg =
        e?.body?.data?.error ||
        e?.body?.error ||
        e?.message ||
        "Failed to allocate stock";
      toast.error(errorMsg);
    } finally {
      setIsSaving(false);
    }
  };

  const isMonthUnlocked = (monthIdx: number) => {
    if (monthIdx === 0) return true;
    const prevMonthData = allocContext?.targets?.[monthIdx - 1];
    if (!prevMonthData) return true;
    for (const ch of prevMonthData.channels) {
      const currentInput =
        targetAllocMatrix[prevMonthData.month]?.[ch.channel_name] || 0;
      const totalAllocated = ch.allocated_qty + currentInput;
      if (totalAllocated < ch.target_inv) {
        return false;
      }
    }
    return true;
  };

  const calculateTotalRequested = () => {
    let total = 0;
    Object.values(targetAllocMatrix).forEach((channels) => {
      Object.values(channels).forEach((qty) => {
        total += qty || 0;
      });
    });
    return total;
  };

  const availableMonths = [
    "2026-05",
    "2026-06",
    "2026-07",
    "2026-08",
    "2026-09",
    "2026-10",
    "2026-11",
    "2026-12",
  ]; // Just a safe range, alternatively generate dynamically

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Card className="border-t-4 border-t-amber-500 shadow-sm bg-card">
          <CardHeader className="bg-muted/10 border-b">
            <div className="flex items-center justify-between">
              <div>
                <Skeleton className="h-7 w-64 mb-2" />
                <Skeleton className="h-4 w-96 mb-3" />
                <div className="flex gap-4">
                  <Skeleton className="h-6 w-24 rounded-full" />
                  <Skeleton className="h-6 w-32 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-10 w-24" />
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-4">
            <div className="flex gap-4 border-b pb-2">
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-8 w-32" />
            </div>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex justify-between items-center py-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-8 w-32" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="border-t-4 border-t-amber-500 shadow-sm bg-card">
        <CardHeader className="bg-muted/10 border-b">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-xl flex items-center gap-2 text-foreground">
                <PackageOpen className="h-5 w-5 text-amber-500" />
                Unallocated Physical Inventory
              </CardTitle>
              <CardDescription className="mt-1">
                Manage physical stock received via Gate Entry or Production Tickets
                that has not been allocated to current or future month targets yet.
              </CardDescription>
              <div className="flex gap-4 mt-3">
                <Badge
                  variant="outline"
                  className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                >
                  Total SKUs: {totalSkus}
                </Badge>
                <Badge
                  variant="outline"
                  className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                >
                  Total Inventory: {totalUnallocatedQty.toLocaleString()} units
                </Badge>
              </div>
            </div>
            <Button variant="outline" onClick={fetchData}>
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="border-b px-4">
              <TabsList className="bg-transparent space-x-4 h-12">
                <TabsTrigger
                  value="main"
                  className="data-[state=active]:border-b-2 data-[state=active]:border-amber-500 rounded-none bg-transparent shadow-none"
                >
                  Action Required{" "}
                  <Badge
                    variant="secondary"
                    className="ml-2 bg-amber-100 text-amber-700"
                  >
                    {totalMain}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger
                  value="overstock"
                  className="data-[state=active]:border-b-2 data-[state=active]:border-amber-500 rounded-none bg-transparent shadow-none"
                >
                  Overstock{" "}
                  <Badge
                    variant="secondary"
                    className="ml-2 bg-slate-100 text-slate-700"
                  >
                    {totalOverstock}
                  </Badge>
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent
              value={activeTab}
              className="p-0 m-0 border-none outline-none"
            >
              {filteredData.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <PackageOpen className="h-12 w-12 mx-auto mb-4 opacity-20" />
                  <p>No inventory matches this category or search.</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                      <TableHead className="w-[300px] font-semibold">SKU</TableHead>
                      <TableHead
                        className="font-semibold cursor-pointer select-none"
                        onClick={() => toggleSort("total_unallocated")}
                      >
                        <div className="flex items-center gap-1">
                          Total Unallocated Qty
                          {sortConfig?.key === "total_unallocated" ? (
                            sortConfig.direction === "desc" ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronUp className="h-4 w-4" />
                            )
                          ) : (
                            <ChevronDown className="h-4 w-4 opacity-20" />
                          )}
                        </div>
                      </TableHead>
                      <TableHead className="text-right font-semibold">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredData.map((row) => (
                      <TableRow key={row.sku} className="group hover:bg-muted/10">
                        <TableCell className="font-medium">
                          <span className="flex items-center gap-2 text-foreground">
                            {row.sku}
                            <PriorityIcon priority={row.priority} />
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className="bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 text-sm"
                          >
                            {row.total_unallocated.toLocaleString()}{" "}
                            {row.uom || "units"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8"
                              onClick={() => handleOpenLogs(row)}
                            >
                              <History className="h-4 w-4 mr-2" />
                              Logs
                            </Button>
                            {canAllocate && (
                              <Button
                                variant="default"
                                size="sm"
                                className="h-8 bg-amber-600 hover:bg-amber-700 text-white"
                                onClick={() => handleOpenAlloc(row)}
                              >
                                <Plus className="h-4 w-4 mr-2" />
                                Allocate
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Logs Modal */}
      <Dialog open={logsModalOpen} onOpenChange={setLogsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Inbound Logs - {selectedSkuForLogs}</DialogTitle>
            <DialogDescription>
              History of all received quantities added to the unallocated bucket.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            {isLoadingLogs ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                <span className="ml-2 text-sm text-muted-foreground">
                  Loading logs...
                </span>
              </div>
            ) : selectedLogs.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No inbound logs found.
              </p>
            ) : (
              <div className="space-y-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Reference ID</TableHead>
                      <TableHead className="text-right">Qty Received</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedLogs.map((log, idx) => (
                      <TableRow key={idx} className="hover:bg-muted/10">
                        <TableCell className="text-sm">
                          {log.timestamp
                            ? format(new Date(log.timestamp), "PP p")
                            : "Unknown"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              log.source_type === "TICKET" ? "default" : "outline"
                            }
                          >
                            {log.source_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm">
                          {log.source_id}
                        </TableCell>
                        <TableCell className="text-right font-medium text-emerald-600 dark:text-emerald-400">
                          +{log.qty.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                {/* Pagination Controls */}
                {logsTotalPages > 1 && (
                  <div className="flex items-center justify-between border-t pt-4">
                    <p className="text-sm text-muted-foreground">
                      Page {logsPage} of {logsTotalPages}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={logsPage <= 1}
                        onClick={() => fetchLogs(selectedSkuForLogs, logsPage - 1)}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={logsPage >= logsTotalPages}
                        onClick={() => fetchLogs(selectedSkuForLogs, logsPage + 1)}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Allocation Modal */}
      <Dialog open={allocModalOpen} onOpenChange={setAllocModalOpen}>
        <DialogContent className="max-w-5xl max-h-[95vh] overflow-y-auto">
          <DialogHeader className="pb-4 border-b border-border">
            <DialogTitle className="text-2xl font-bold flex items-center gap-2">
              <PackageOpen className="h-6 w-6 text-amber-500" />
              Smart Allocation
              <span className="text-muted-foreground font-normal ml-2 text-lg">
                | {selectedSkuForAlloc?.sku}
              </span>
            </DialogTitle>
            <DialogDescription className="text-base mt-2">
              <span className="flex items-center gap-4">
                <span className="bg-muted px-3 py-1 rounded-md">
                  Absolute Bucket Size:{" "}
                  <strong className="text-foreground">
                    {selectedSkuForAlloc?.total_unallocated} units
                  </strong>
                </span>
                {allocContext && (
                  <span className="bg-amber-500/10 text-amber-700 dark:text-amber-400 px-3 py-1 rounded-md">
                    Available for targets:{" "}
                    <strong>
                      {selectedSkuForAlloc!.total_unallocated -
                        (allocContext.is_bundle_component
                          ? Number(bundleReservedQty) || 0
                          : 0)}{" "}
                      units
                    </strong>
                  </span>
                )}
              </span>
            </DialogDescription>
          </DialogHeader>

          {isLoadingContext ? (
            <div className="py-20 text-center text-muted-foreground flex flex-col items-center justify-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
              <p>Analyzing context, fetching targets...</p>
            </div>
          ) : allocContext ? (
            <div className="space-y-8 mt-6">
              {/* Section 1: Bundle Reservation */}
              {allocContext.is_bundle_component && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <PackageOpen className="h-5 w-5 text-indigo-500" />
                    <h3 className="font-semibold text-lg">1. Bundle Reservation</h3>
                  </div>
                  <div className="bg-indigo-500/5 p-4 rounded-lg border border-indigo-500/20 flex gap-6 items-center">
                    <div className="flex-1">
                      <p className="text-sm text-foreground mb-1">
                        This SKU is a component for one or more bundles.
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Reserve stock here so it is not accidentally allocated to
                        individual targets. This stock remains in the bucket but
                        will be deducted from your "Available" balance below.
                      </p>
                    </div>
                    <div className="w-[200px]">
                      <label className="text-sm font-medium mb-1 block">
                        Reserve for Bundles
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={bundleReservedQty}
                        onChange={(e) =>
                          setBundleReservedQty(
                            e.target.value === "" ? "" : Number(e.target.value),
                          )
                        }
                        placeholder="e.g. 200"
                        className="bg-background"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Section 2: Target Matrix */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="h-5 w-5 text-emerald-500" />
                    <h3 className="font-semibold text-lg">
                      {allocContext.is_bundle_component ? "3" : "2"}. Individual
                      Target Matrix
                    </h3>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  Allocate stock to specific Channels and Months.{" "}
                  <strong className="text-foreground">
                    Sequential Fulfillment:
                  </strong>{" "}
                  A future month unlocks only when all channels in the preceding
                  month have their Target Inv fully met.
                </p>

                {allocContext.targets.length === 0 ? (
                  <div className="text-sm text-muted-foreground p-8 text-center bg-muted/10 border rounded-md border-dashed border-border">
                    No future targets found for this SKU.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {allocContext.targets.map(
                      (targetMonth: any, monthIdx: number) => {
                        const unlocked = isMonthUnlocked(monthIdx);
                        return (
                          <div
                            key={targetMonth.month}
                            className={`border rounded-lg overflow-hidden transition-opacity duration-300 ${
                              unlocked
                                ? "border-border shadow-sm"
                                : "border-dashed border-border opacity-50 bg-muted/5"
                            }`}
                          >
                            <div
                              className={`px-4 py-3 border-b flex justify-between items-center ${
                                unlocked ? "bg-muted/30" : "bg-transparent"
                              }`}
                            >
                              <h4 className="font-semibold flex items-center gap-2 text-lg">
                                {format(
                                  new Date(targetMonth.month + "-01T00:00:00"),
                                  "MMMM yyyy",
                                ).toUpperCase()}
                                {!unlocked && (
                                  <span className="text-xs font-normal text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                                    Locked (Fulfill previous month first)
                                  </span>
                                )}
                              </h4>
                            </div>
                            <div className="p-0">
                              <Table>
                                <TableHeader className="bg-muted/10">
                                  <TableRow>
                                    <TableHead className="w-[180px]">
                                      Channel
                                    </TableHead>
                                    <TableHead className="text-right">
                                      Required (Target)
                                    </TableHead>
                                    <TableHead className="text-right">
                                      Already Allocated
                                    </TableHead>
                                    <TableHead className="text-right">
                                      MTD Sales
                                    </TableHead>
                                    <TableHead className="text-right w-[150px]">
                                      Allocate Now
                                    </TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {targetMonth.channels.map((ch: any) => {
                                    const currentInput =
                                      targetAllocMatrix[targetMonth.month]?.[
                                        ch.channel_name
                                      ] || 0;
                                    const totalAchieved =
                                      ch.allocated_qty + currentInput;
                                    const isMet = totalAchieved >= ch.target_inv;
                                    const remaining = Math.max(
                                      0,
                                      ch.target_inv - ch.allocated_qty,
                                    );
                                    return (
                                      <TableRow
                                        key={ch.channel_name}
                                        className={
                                          unlocked ? "hover:bg-muted/5" : ""
                                        }
                                      >
                                        <TableCell className="font-medium">
                                          {ch.channel_name}
                                        </TableCell>
                                        <TableCell className="text-right text-muted-foreground">
                                          {ch.target_inv}
                                        </TableCell>
                                        <TableCell className="text-right">
                                          <span
                                            className={
                                              isMet
                                                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                                : "text-foreground"
                                            }
                                          >
                                            {ch.allocated_qty}
                                          </span>
                                        </TableCell>
                                        <TableCell className="text-right text-muted-foreground">
                                          {ch.mtd_sales}
                                        </TableCell>
                                        <TableCell className="text-right">
                                          <Input
                                            type="number"
                                            min={0}
                                            max={remaining}
                                            disabled={!unlocked || remaining <= 0}
                                            value={
                                              targetAllocMatrix[
                                                targetMonth.month
                                              ]?.[ch.channel_name] || ""
                                            }
                                            onChange={(e) =>
                                              handleUpdateMatrix(
                                                targetMonth.month,
                                                ch.channel_name,
                                                e.target.value,
                                                remaining,
                                              )
                                            }
                                            className={`w-[100px] ml-auto text-right ${
                                              isMet && currentInput > 0
                                                ? "border-emerald-500 ring-emerald-500/20 focus-visible:ring-emerald-500"
                                                : ""
                                            }`}
                                            placeholder={
                                              remaining > 0
                                                ? `Max ${remaining}`
                                                : "Met"
                                            }
                                          />
                                        </TableCell>
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                          </div>
                        );
                      },
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* Footer */}
          <DialogFooter className="sticky bottom-0 bg-background/95 backdrop-blur z-10 mt-8 border-t border-border pt-6 pb-2 flex flex-col sm:flex-row justify-between items-center w-full gap-4">
            <div className="text-sm font-medium bg-muted/30 px-4 py-2 rounded-lg border border-border">
              Total Requested:{" "}
              <span className="text-amber-600 dark:text-amber-400 text-lg ml-1 font-bold">
                {calculateTotalRequested()}
              </span>{" "}
              /{" "}
              <span className="text-muted-foreground">
                {selectedSkuForAlloc?.total_unallocated} bucket total
              </span>
            </div>
            <div className="flex gap-3 w-full sm:w-auto">
              <Button
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => setAllocModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSaveAllocations}
                disabled={isSaving || isLoadingContext}
                className="bg-amber-600 hover:bg-amber-700 text-white flex-1 sm:flex-none"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                Execute Allocation
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
