"use client";

import { useState, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { CombinedDashboardData } from "@/middleware/services/dashboard/dashboardService";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Filter as FilterIcon,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

interface CombinedDashboardTableProps {
  data: CombinedDashboardData[];
  onSortChange: (column: string) => void;
  sortColumn: string;
  sortDirection: "asc" | "desc";
  onColumnFilterChange: (field: string, value: any) => void;
  vendorSelections: number[];
  xFactorMin: string | number;
  xFactorMax: string | number;
}

export const CombinedDashboardTable = ({
  data,
  onSortChange,
  sortColumn,
  sortDirection,
  onColumnFilterChange,
  vendorSelections,
  xFactorMin,
  xFactorMax,
}: CombinedDashboardTableProps) => {
  const [tempVendors, setTempVendors] = useState<number[]>(vendorSelections);
  const [tempXMin, setTempXMin] = useState<string | number>(xFactorMin);
  const [tempXMax, setTempXMax] = useState<string | number>(xFactorMax);

  useEffect(() => {
    setTempVendors(vendorSelections);
  }, [vendorSelections]);

  useEffect(() => {
    setTempXMin(xFactorMin);
    setTempXMax(xFactorMax);
  }, [xFactorMin, xFactorMax]);

  return (
    <div className="rounded-md border relative max-h-[70vh] overflow-auto mt-4">
      <Table>
        <TableHeader className="sticky top-0 bg-background z-10">
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Collection</TableHead>
            <TableHead>Proc. Type</TableHead>
            <TableHead
              className="text-right cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={() => onSortChange("live_stock")}
            >
              <div className="flex items-center justify-end space-x-1">
                <span>Live Stock</span>
                {sortColumn === "live_stock" ? (
                  sortDirection === "asc" ? (
                    <ArrowUp className="h-4 w-4" />
                  ) : (
                    <ArrowDown className="h-4 w-4" />
                  )
                ) : (
                  <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
            </TableHead>
            <TableHead
              className="text-right cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={() => onSortChange("avg_drr")}
            >
              <div className="flex items-center justify-end space-x-1">
                <span>Avg DRR</span>
                {sortColumn === "avg_drr" ? (
                  sortDirection === "asc" ? (
                    <ArrowUp className="h-4 w-4" />
                  ) : (
                    <ArrowDown className="h-4 w-4" />
                  )
                ) : (
                  <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
            </TableHead>
            <TableHead className="text-right">Highest DRR</TableHead>
            <TableHead className="text-right">Max Stock</TableHead>
            <TableHead className="text-center">
              <div className="flex items-center justify-center space-x-1">
                <span>No. of Vendors</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      className={`p-1 rounded hover:bg-muted ${
                        vendorSelections.length > 0
                          ? "bg-muted text-primary"
                          : "text-muted-foreground"
                      }`}
                    >
                      <FilterIcon className="h-3 w-3" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-48 p-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="space-y-2">
                      <p className="font-medium text-sm">Filter by Vendors</p>
                      <div className="flex flex-col space-y-1">
                        {[0, 1, 2, 3].map((val) => {
                          const isSelected = tempVendors.includes(val);
                          return (
                            <label
                              key={val}
                              className="flex items-center space-x-2 text-sm cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {
                                  if (isSelected) {
                                    setTempVendors(
                                      tempVendors.filter((v) => v !== val),
                                    );
                                  } else {
                                    setTempVendors([...tempVendors, val]);
                                  }
                                }}
                              />
                              <span>{val === 3 ? "3+" : val} Vendors</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="flex items-center space-x-2 mt-2">
                        <Button
                          size="sm"
                          className="w-full text-xs h-7"
                          onClick={() =>
                            onColumnFilterChange("vendor_counts", tempVendors)
                          }
                        >
                          Apply
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full text-xs h-7"
                          onClick={() => {
                            setTempVendors([]);
                            onColumnFilterChange("vendor_counts", []);
                          }}
                        >
                          Clear
                        </Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </TableHead>
            <TableHead
              className="text-right cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest(".filter-btn")) return;
                onSortChange("x_factor");
              }}
            >
              <div className="flex items-center justify-end space-x-1">
                <span>X-Factor</span>
                {sortColumn === "x_factor" ? (
                  sortDirection === "asc" ? (
                    <ArrowUp className="h-4 w-4" />
                  ) : (
                    <ArrowDown className="h-4 w-4" />
                  )
                ) : (
                  <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                )}
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      className={`filter-btn p-1 rounded hover:bg-muted ${
                        xFactorMin !== "" || xFactorMax !== ""
                          ? "bg-muted text-primary"
                          : "text-muted-foreground"
                      }`}
                    >
                      <FilterIcon className="h-3 w-3" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-56 p-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="space-y-3">
                      <p className="font-medium text-sm">X-Factor Range</p>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs">Min:</span>
                        <Input
                          className="h-7 text-xs"
                          type="number"
                          placeholder="0"
                          value={tempXMin}
                          onChange={(e) => setTempXMin(e.target.value)}
                        />
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs">Max:</span>
                        <Input
                          className="h-7 text-xs"
                          type="number"
                          placeholder="Any"
                          value={tempXMax}
                          onChange={(e) => setTempXMax(e.target.value)}
                        />
                      </div>
                      <div className="flex items-center space-x-2 mt-2">
                        <Button
                          size="sm"
                          className="w-full text-xs h-7"
                          onClick={() => {
                            onColumnFilterChange("x_factor_min", tempXMin);
                            onColumnFilterChange("x_factor_max", tempXMax);
                          }}
                        >
                          Apply
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full text-xs h-7"
                          onClick={() => {
                            setTempXMin("");
                            setTempXMax("");
                            onColumnFilterChange("x_factor_min", "");
                            onColumnFilterChange("x_factor_max", "");
                          }}
                        >
                          Clear
                        </Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((product) => (
            <TableRow key={product.id}>
              <TableCell>
                <HoverCard>
                  <HoverCardTrigger asChild>
                    <span className="cursor-pointer font-medium text-primary hover:underline">
                      {product.sku}
                    </span>
                  </HoverCardTrigger>
                  <HoverCardContent className="w-68">
                    <div className="space-y-2">
                      <p className="text-sm font-semibold">
                        {product.name || "N/A"}
                      </p>
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.sku}
                          className="h-60 w-60 object-cover rounded-md"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              "https://placehold.co/160x160/27272a/71717a?text=No+Image";
                          }}
                        />
                      ) : (
                        <div className="flex items-center justify-center h-40 w-40 bg-muted rounded-md">
                          <p className="text-sm text-muted-foreground">No Image</p>
                        </div>
                      )}
                    </div>
                  </HoverCardContent>
                </HoverCard>
              </TableCell>
              <TableCell>{product.collection_name}</TableCell>
              <TableCell>
                {product.procurement_types?.join(", ") || "N/A"}
              </TableCell>
              <TableCell className="text-right font-medium">
                {product.live_stock}
              </TableCell>
              <TableCell className="text-right">
                {product.avg_drr.toFixed(2)}
              </TableCell>
              <TableCell className="text-right">
                {product.highest_drr !== null
                  ? product.highest_drr.toFixed(2)
                  : "N/A"}
              </TableCell>
              <TableCell className="text-right">{product.max_stock}</TableCell>
              <TableCell className="text-center">{product.vendor_count}</TableCell>
              <TableCell className="text-right">
                {product.x_factor !== null ? product.x_factor.toFixed(2) : "N/A"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
