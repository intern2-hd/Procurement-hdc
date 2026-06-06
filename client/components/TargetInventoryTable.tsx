"use client";

import React, { useEffect, useState, useMemo } from "react";
import {
  DashboardService,
  ProductionRequirement,
  MaterialRequirement,
  BomTreeNode,
  SalesService,
} from "@/middleware";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  ChevronDown,
  ChevronRight,
  Package2,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import useSearchStore from "@/stores/searchStore";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";

const ProductImageHover = ({
  sku,
  name,
  imageUrl,
}: {
  sku: string;
  name?: string;
  imageUrl?: string;
}) => (
  <HoverCard openDelay={150}>
    <HoverCardTrigger asChild>
      <div className="flex items-center gap-1 cursor-help group">
        <span className="font-bold group-hover:text-blue-600 transition-colors underline decoration-dotted decoration-muted-foreground/30 underline-offset-4">
          {sku}
        </span>
        {imageUrl && (
          <ImageIcon className="h-3 w-3 text-muted-foreground/40 group-hover:text-blue-500" />
        )}
      </div>
    </HoverCardTrigger>
    <HoverCardContent className="w-64 p-2 z-50">
      {imageUrl ? (
        <div className="space-y-2">
          <img
            src={imageUrl}
            alt={sku}
            className="h-60 w-60 object-cover rounded-md border"
            onError={(e) => {
              (e.target as HTMLImageElement).src =
                "https://placehold.co/240x240/27272a/71717a?text=No+Image";
            }}
          />
          {name && (
            <p className="text-[10px] text-center font-medium text-muted-foreground truncate">
              {name}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center h-40 w-full bg-muted/30 rounded-md border border-dashed">
          <Package2 className="h-8 w-8 text-muted-foreground/20 mb-2" />
          <p className="text-xs text-muted-foreground">No Preview Available</p>
        </div>
      )}
    </HoverCardContent>
  </HoverCard>
);

interface Props {
  onWarningsFound?: (warnings: { sku: string; reason: string }[]) => void;
}

const TargetInventoryTable: React.FC<Props> = ({ onWarningsFound }) => {
  /* ---------------- STATE ---------------- */
  const [skuData, setSkuData] = useState<ProductionRequirement[]>([]);
  const [rmData, setRmData] = useState<MaterialRequirement[]>([]);
  const [bomCache, setBomCache] = useState<Record<string, BomTreeNode[]>>({});
  const [expandedSkus, setExpandedSkus] = useState<Set<string>>(new Set());
  const [loadingSku, setLoadingSku] = useState<string | null>(null);
  const [view, setView] = useState<"sku" | "rm">("sku");
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string>(
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(
      2,
      "0",
    )}`,
  );
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);

  const rawSearchTerm = useSearchStore((s) => s.searchTerm);
  const searchTerm = useMemo(() => rawSearchTerm.toLowerCase(), [rawSearchTerm]);

  /* ---------------- FETCH AVAILABLE MONTHS ---------------- */
  useEffect(() => {
    const fetchMonths = async () => {
      try {
        const res = await SalesService.getMTDAvailableMonths();
        if (res?.months) setAvailableMonths(res.months);
      } catch {}
    };
    fetchMonths();
  }, []);

  /* ---------------- FETCH DATA (CACHED PER VIEW + MONTH) ---------------- */
  useEffect(() => {
    let ignore = false;

    const fetchData = async () => {
      setLoading(true);
      try {
        if (view === "sku") {
          const res =
            await DashboardService.getProductionRequirements(selectedMonth);

          if (ignore) return;

          setSkuData(res.data || []);

          if (res.warnings && onWarningsFound) {
            // Deduplicate warnings by SKU
            const uniq = Array.from(
              new Map(res.warnings.map((w) => [w.sku, w])).values(),
            );
            onWarningsFound(uniq);
          }
        }

        if (view === "rm") {
          const res = await DashboardService.getAggregateMaterials(selectedMonth);
          if (ignore) return;
          setRmData(res);
        }
      } catch {
        toast.error("Failed to load production data");
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    fetchData();
    return () => {
      ignore = true;
    };
  }, [view, selectedMonth]);

  /* ---------------- BOM TOGGLE ---------------- */
  const toggleBom = async (item: ProductionRequirement) => {
    const canExpand = item.is_inhouse && item.has_bom;
    if (!canExpand) return;

    // Collapse
    if (expandedSkus.has(item.sku)) {
      setExpandedSkus((prev) => {
        const n = new Set(prev);
        n.delete(item.sku);
        return n;
      });
      return;
    }

    // Fetch BOM once
    if (!bomCache[item.sku]) {
      setLoadingSku(item.sku);
      try {
        const tree = await DashboardService.getBomTree(item.sku, item.net_required);
        setBomCache((prev) => ({ ...prev, [item.sku]: tree || [] }));
      } catch {
        toast.error("Failed to load BOM");
      } finally {
        setLoadingSku(null);
      }
    }

    setExpandedSkus((prev) => new Set(prev).add(item.sku));
  };

  /* ---------------- FILTERS ---------------- */
  const filteredSku = useMemo(
    () =>
      skuData.filter(
        (i) =>
          i.sku.toLowerCase().includes(searchTerm) ||
          i.name?.toLowerCase().includes(searchTerm),
      ),
    [skuData, searchTerm],
  );

  const filteredRm = useMemo(
    () =>
      rmData.filter(
        (i) =>
          i.sku.toLowerCase().includes(searchTerm) ||
          i.name?.toLowerCase().includes(searchTerm),
      ),
    [rmData, searchTerm],
  );

  /* ---------------- LOADING ---------------- */
  if (loading) {
    return (
      <div className="flex justify-center items-center p-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  /* ============================ UI ============================ */
  return (
    <div className="space-y-4">
      {/* VIEW SWITCH + MONTH SELECTOR */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={view === "sku" ? "secondary" : "ghost"}
            onClick={() => setView("sku")}
          >
            SKU Wise (Build Plan)
          </Button>
          <Button
            size="sm"
            variant={view === "rm" ? "secondary" : "ghost"}
            onClick={() => setView("rm")}
          >
            Material Aggregate (Buy Plan)
          </Button>
        </div>
        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
          <SelectTrigger className="w-[150px] h-7 text-[11px] font-bold border-primary/20">
            <SelectValue placeholder="Select Month" />
          </SelectTrigger>
          <SelectContent className="max-h-[300px] overflow-y-auto shadow-xl">
            {availableMonths.map((m) => {
              const [y, mo] = m.split("-");
              const label = new Date(Number(y), Number(mo) - 1).toLocaleString(
                "en-US",
                { month: "long", year: "numeric" },
              );
              return (
                <SelectItem key={m} value={m}>
                  {label}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      <div className="border rounded-lg overflow-hidden bg-card">
        <Table>
          <TableHeader className="bg-muted/40">
            {view === "sku" ? (
              <TableRow className="text-[10px] uppercase font-black tracking-widest">
                <TableHead className="w-10" />
                <TableHead>SKU</TableHead>
                <TableHead className="text-center">Demand</TableHead>
                <TableHead className="text-center">Remaining</TableHead>
                <TableHead className="text-center">Available</TableHead>
                <TableHead className="text-center">Net Required</TableHead>
                <TableHead className="text-center">Status</TableHead>
              </TableRow>
            ) : (
              <TableRow className="text-[10px] uppercase font-black tracking-widest">
                <TableHead className="w-10" />
                <TableHead>Material</TableHead>
                <TableHead className="text-center">Required</TableHead>
                <TableHead className="text-center">Available</TableHead>
                <TableHead className="text-center">Net Required</TableHead>
                <TableHead className="text-center">Status</TableHead>
              </TableRow>
            )}
          </TableHeader>

          <TableBody>
            {/* ================= SKU VIEW ================= */}
            {view === "sku" &&
              filteredSku.map((item) => {
                const canExpand = item.is_inhouse && item.has_bom;

                return (
                  <React.Fragment key={item.sku}>
                    <TableRow
                      className={cn(
                        "hover:bg-muted/30",
                        canExpand && "cursor-pointer",
                      )}
                      onClick={() => toggleBom(item)}
                    >
                      <TableCell className="text-center">
                        {canExpand &&
                          (loadingSku === item.sku ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : expandedSkus.has(item.sku) ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          ))}
                      </TableCell>

                      <TableCell>
                        <ProductImageHover
                          sku={item.sku}
                          name={item.name}
                          imageUrl={item.image_url}
                        />
                        <div className="text-[10px] text-muted-foreground">
                          {item.is_inhouse ? "In-House" : "Procured"}
                        </div>
                      </TableCell>

                      <TableCell className="text-center">
                        {item.planning_demand}
                      </TableCell>
                      <TableCell className="text-center font-bold text-blue-600">
                        {item.remaining_requirement}
                      </TableCell>
                      <TableCell className="text-center">
                        {item.available_stock}
                      </TableCell>
                      <TableCell className="text-center">
                        {item.net_required}
                      </TableCell>

                      <TableCell className="text-center">
                        {item.is_inhouse && !item.has_bom ? (
                          <span className="text-amber-600 font-bold flex items-center justify-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> NO BOM
                          </span>
                        ) : item.net_required > 0 ? (
                          <span className="text-red-600 font-bold flex items-center justify-center gap-1">
                            <AlertCircle className="w-3 h-3" /> SHORT
                          </span>
                        ) : (
                          <span className="text-emerald-600 font-bold flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> READY
                          </span>
                        )}
                      </TableCell>
                    </TableRow>

                    {/* BOM TREE */}
                    {expandedSkus.has(item.sku) && bomCache[item.sku] && (
                      <TableRow className="bg-muted/10">
                        <TableCell colSpan={7}>
                          <Table className="text-[11px] mx-8">
                            <TableHeader>
                              <TableRow>
                                <TableHead>Component</TableHead>
                                <TableHead className="text-center">UOM</TableHead>
                                <TableHead className="text-center">
                                  Qty/Unit
                                </TableHead>
                                <TableHead className="text-center">
                                  Total Req
                                </TableHead>
                                <TableHead className="text-center">
                                  Available
                                </TableHead>
                                <TableHead className="text-center">Gap</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {bomCache[item.sku].map((c, i) => {
                                const level =
                                  parseInt(c.level.replace("L-", "")) || 1;
                                return (
                                  <TableRow key={i}>
                                    <TableCell style={{ paddingLeft: level * 23 }}>
                                      <ProductImageHover
                                        sku={c.sku}
                                        name={c.name}
                                        imageUrl={c.image_url}
                                      />
                                    </TableCell>
                                    <TableCell className="text-center">
                                      {c.uom || "-"}
                                    </TableCell>
                                    <TableCell className="text-center">
                                      {c.qty_per_unit}
                                    </TableCell>
                                    <TableCell className="text-center font-semibold">
                                      {c.total_required}
                                    </TableCell>
                                    <TableCell className="text-center">
                                      {c.available_stock}
                                    </TableCell>
                                    <TableCell
                                      className={cn(
                                        "text-center font-bold",
                                        c.net_required > 0
                                          ? "text-red-600"
                                          : "text-emerald-600",
                                      )}
                                    >
                                      {c.net_required > 0
                                        ? `SHORT ${c.net_required}`
                                        : "OK"}
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                );
              })}

            {/* ================= RM VIEW ================= */}
            {view === "rm" &&
              filteredRm.map((rm) => (
                <TableRow key={rm.sku}>
                  <TableCell>
                    <Package2 className="h-4 w-4 opacity-40" />
                  </TableCell>

                  <TableCell>
                    <ProductImageHover
                      sku={rm.sku}
                      name={rm.name}
                      imageUrl={rm.image_url}
                    />
                    {rm.uom && (
                      <span className="text-[10px] text-muted-foreground">
                        ({rm.uom})
                      </span>
                    )}
                    <div className="text-[10px] text-muted-foreground">
                      {rm.name}
                    </div>
                  </TableCell>

                  <TableCell className="text-center font-semibold">
                    {rm.total_required}
                  </TableCell>

                  <TableCell className="text-center">
                    {rm.available_stock}
                  </TableCell>

                  <TableCell className="text-center font-bold">
                    {rm.net_required > 0 ? (
                      <span className="text-red-600">{rm.net_required}</span>
                    ) : (
                      <span className="text-emerald-600">0</span>
                    )}
                  </TableCell>

                  <TableCell className="text-center">
                    {rm.net_required > 0 ? (
                      <span className="text-red-600 font-bold">PROCURE</span>
                    ) : (
                      <span className="text-emerald-600 font-bold">OK</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default TargetInventoryTable;
