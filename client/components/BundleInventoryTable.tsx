import React, { useEffect, useState, useMemo } from "react";
import { DashboardService } from "../middleware"; // Corrected path to middleware
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table"; // Using generic table components
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { cn } from "@/lib/utils";
import useSearchStore from "@/stores/searchStore";

// --- Type Definitions (From DashboardService for consistency) ---
interface BomComponent {
  component_sku: string | null;
  component_name: string | null;
  required_qty: number;
  available_qty: number; // Available stock of the component
  image_url: string | null;
}

interface BundleProduct {
  sku: string | null;
  name: string | null;
  image_url: string | null; // Image is optional
  available_qty: number;
  calculated_available_qty: number;
  bom_components: BomComponent[];
}

// --- Bundle Inventory Component ---
const BundleInventoryTable: React.FC = () => {
  const [bundleData, setBundleData] = useState<BundleProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedSkus, setExpandedSkus] = useState<string[]>([]);
  const [lastStockSyncTime, setLastStockSyncTime] = useState<string | null>(null);
  const [lastTallySyncTime, setLastTallySyncTime] = useState<string | null>(null);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  useEffect(() => {
    const fetchBundleInventory = async () => {
      setIsLoading(true);
      try {
        const [bundleResult, stockSyncResult, tallySyncResult] = await Promise.all([
          DashboardService.getBundleInventory(),
          OrderSkuService.getLastStockUploadTime(),
          OrderSkuService.getLastTallySyncTime(),
        ]);
        setBundleData(bundleResult);
        setLastStockSyncTime(stockSyncResult.last_stock_upload_time);
        setLastTallySyncTime(tallySyncResult.last_sync_time);
      } catch (error) {
        console.error("Failed to fetch bundle inventory data:", error);
        setBundleData([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchBundleInventory();
  }, []);

  const filteredBundles = useMemo(() => {
    const search = (searchTerm ?? "").toLowerCase().trim();
    if (!search) return bundleData;

    return bundleData.filter((bundle) => {
      const matchesBundle =
        (bundle.sku ?? "").toLowerCase().includes(search) ||
        (bundle.name ?? "").toLowerCase().includes(search);

      const matchesComponent = bundle.bom_components?.some(
        (comp) =>
          (comp.component_sku ?? "").toLowerCase().includes(search) ||
          (comp.component_name ?? "").toLowerCase().includes(search),
      );

      return matchesBundle || matchesComponent;
    });
  }, [bundleData, searchTerm]);

  const toggleExpansion = (sku: string) => {
    setExpandedSkus((prev) =>
      prev.includes(sku) ? prev.filter((s) => s !== sku) : [...prev, sku],
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-4 my-8">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="my-8 w-full">
      <div className="flex items-center justify-between flex-wrap gap-4 mb-4">
        <h2 className="text-xl font-semibold">Calculated Bundle Stock</h2>
        <div className="flex items-center gap-x-6 text-sm italic text-muted-foreground">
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
          <span className="not-italic text-xs border-l pl-6">
            Showing{" "}
            <span className="font-bold text-foreground">
              {filteredBundles.length}
            </span>{" "}
            products
          </span>
        </div>
      </div>
      <Table className="rounded-md border relative max-h-[70vh] overflow-auto">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[50px]"></TableHead>
            {/* Combined column for SKU and Name */}
            <TableHead className="min-w-[250px]">SKU / Product Name</TableHead>
            <TableHead className="text-right min-w-[140px]">
              Assembled Stock
            </TableHead>
            <TableHead className="text-right font-bold text-lg min-w-[200px]">
              Calculated Max Bundles (BOM Limit)
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filteredBundles.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={4}
                className="h-24 text-center text-muted-foreground"
              >
                {searchTerm
                  ? `No bundles matching "${searchTerm}"`
                  : "No bundle products found."}
              </TableCell>
            </TableRow>
          ) : (
            filteredBundles.map((bundle) => {
              const isExpanded = expandedSkus.includes(bundle.sku ?? "");
              const hasComponents = bundle.bom_components.length > 0;

              return (
                <React.Fragment key={bundle.sku ?? ""}>
                  <TableRow
                    // Make the row clickable for expansion
                    onClick={() =>
                      hasComponents && toggleExpansion(bundle.sku ?? "")
                    }
                    className={cn(
                      "bg-card/50 hover:bg-muted/50 transition-colors",
                      hasComponents ? "cursor-pointer" : "cursor-default",
                      isExpanded && "bg-muted/70 shadow-inner",
                    )}
                  >
                    <TableCell className="pl-6 pr-0 w-[50px]">
                      {hasComponents && (
                        // This button just displays the icon; the row handles the click
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={(e) => {
                            e.stopPropagation(); // Prevent row click event
                            toggleExpansion(bundle.sku ?? "");
                          }}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </Button>
                      )}
                    </TableCell>

                    {/* SKU/Name Cell with Hover Card */}
                    <TableCell className="font-medium whitespace-nowrap text-left">
                      <HoverCard>
                        <HoverCardTrigger asChild>
                          <span className="cursor-pointer hover:text-primary transition-colors">
                            <span className="font-semibold">{bundle.sku}</span>{" "}
                            {bundle.name}
                          </span>
                        </HoverCardTrigger>
                        <HoverCardContent className="w-68 p-2">
                          {bundle.image_url ? (
                            <img
                              src={bundle.image_url}
                              alt={bundle.sku}
                              className="h-40 w-full object-cover rounded-md"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src =
                                  "https://placehold.co/240x160/27272a/71717a?text=No+Image";
                              }}
                            />
                          ) : (
                            <div className="flex items-center justify-center h-40 w-full bg-muted rounded-md">
                              <p className="text-sm text-muted-foreground">
                                No Image
                              </p>
                            </div>
                          )}
                          <p className="mt-2 text-sm text-foreground text-center font-medium">
                            {bundle.name}
                          </p>
                        </HoverCardContent>
                      </HoverCard>
                    </TableCell>

                    {/* Assembled Stock */}
                    <TableCell className="text-right text-muted-foreground font-medium">
                      {bundle.available_qty}
                    </TableCell>

                    {/* Calculated Quantity */}
                    <TableCell className="text-right font-bold text-lg text-primary">
                      {bundle.calculated_available_qty}
                    </TableCell>
                  </TableRow>

                  {/* Nested table for BOM Components (Expanded Row) */}
                  {isExpanded && hasComponents && (
                    <TableRow className="bg-muted/20 border-b-2 border-primary/20">
                      <TableCell colSpan={4} className="p-0">
                        <div className="pl-16 pr-6 py-3">
                          {/* REMOVED: h4 header tag */}
                          <Table className="w-full text-sm">
                            <TableHeader className="bg-muted">
                              <TableRow>
                                <TableHead className="w-[200px]">
                                  Component SKU
                                </TableHead>
                                <TableHead>Component Name</TableHead>
                                <TableHead className="text-center">
                                  Required Qty/Bundle
                                </TableHead>
                                <TableHead className="text-center">
                                  Available Stock
                                </TableHead>
                                <TableHead className="text-center">
                                  Max Bundles Provided
                                </TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {bundle.bom_components.map((comp) => {
                                const canMake =
                                  comp.required_qty > 0
                                    ? Math.floor(
                                        comp.available_qty / comp.required_qty,
                                      )
                                    : Infinity;
                                const isLimiting =
                                  canMake === bundle.calculated_available_qty;

                                return (
                                  <TableRow
                                    key={comp.component_sku ?? ""}
                                    className={cn(
                                      "bg-background/50",
                                      isLimiting && "bg-red-500/10",
                                    )}
                                  >
                                    <TableCell className="font-mono text-xs whitespace-nowrap">
                                      {/* HoverCard for component SKU */}
                                      <HoverCard>
                                        <HoverCardTrigger asChild>
                                          <span className="cursor-pointer hover:underline text-muted-foreground">
                                            {comp.component_sku}
                                          </span>
                                        </HoverCardTrigger>
                                        <HoverCardContent className="w-68 p-2">
                                          {comp.image_url ? (
                                            <img
                                              src={comp.image_url}
                                              alt={comp.component_sku}
                                              className="h-40 w-full object-cover rounded-md"
                                              onError={(e) => {
                                                (e.target as HTMLImageElement).src =
                                                  "https://placehold.co/240x160/27272a/71717a?text=No+Image";
                                              }}
                                            />
                                          ) : (
                                            <div className="flex items-center justify-center h-40 w-full bg-muted rounded-md">
                                              <p className="text-sm text-muted-foreground">
                                                No Image
                                              </p>
                                            </div>
                                          )}
                                          <p className="mt-2 text-sm text-foreground text-center font-medium">
                                            {comp.component_name}
                                          </p>
                                        </HoverCardContent>
                                      </HoverCard>
                                    </TableCell>
                                    <TableCell>{comp.component_name}</TableCell>
                                    <TableCell className="text-center">
                                      {comp.required_qty}
                                    </TableCell>
                                    <TableCell className="text-center">
                                      {comp.available_qty}
                                    </TableCell>
                                    <TableCell
                                      className={`text-center font-medium ${
                                        isLimiting
                                          ? "text-destructive font-semibold"
                                          : ""
                                      }`}
                                    >
                                      {canMake === Infinity ? "∞" : canMake}
                                      {isLimiting && " (LIMITING FACTOR)"}
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
};

export default BundleInventoryTable;
