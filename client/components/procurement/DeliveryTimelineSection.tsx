"use client";

import React, { useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Copy,
  Plus,
  Trash2,
  Calendar as CalendarIcon,
  Check,
  Clock,
  Truck,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import { MRDeliveryTimeline } from "@/middleware/models/procurement/MRDeliveryTimeline";

export interface AvailableSkuInfo {
  sku: string;
  name?: string;
  totalQty?: number;
  skuid?: number;
}

interface DeliveryTimelineSectionProps {
  timeline: MRDeliveryTimeline[];
  onChange?: (newTimeline: MRDeliveryTimeline[]) => void;
  availableSkus?: AvailableSkuInfo[];
  isEditable?: boolean;
  defaultDate?: Date | string;
}

export function DeliveryTimelineSection({
  timeline = [],
  onChange,
  availableSkus = [],
  isEditable = true,
  defaultDate,
}: DeliveryTimelineSectionProps) {
  const [copied, setCopied] = useState(false);
  const [openDateIndex, setOpenDateIndex] = useState<number | null>(null);

  // Helper to format date display (matching reference: "20 Sep 2026")
  const formatDateDisplay = (dateVal: string | Date | undefined | null) => {
    if (!dateVal) return "Select date";
    try {
      const d = typeof dateVal === "string" ? parseISO(dateVal) : dateVal;
      if (isValid(d)) {
        return format(d, "dd MMM yyyy");
      }
      const fallback = new Date(dateVal);
      if (isValid(fallback)) {
        return format(fallback, "dd MMM yyyy");
      }
    } catch {
      // fallback to string
    }
    return String(dateVal);
  };

  // Convert Date object to YYYY-MM-DD
  const toDateString = (date: Date): string => {
    return format(date, "yyyy-MM-dd");
  };

  // Add a new delivery row
  const handleAddDelivery = (preferredSku?: string) => {
    if (!onChange) return;
    const nextNumber = timeline.length + 1;
    const initialSku =
      preferredSku ||
      (availableSkus.length > 0 ? availableSkus[0].sku : "");

    let initialDate = "";
    if (defaultDate) {
      const d = typeof defaultDate === "string" ? parseISO(defaultDate) : defaultDate;
      initialDate = isValid(d) ? toDateString(d) : "";
    }
    if (!initialDate) {
      initialDate = toDateString(new Date());
    }

    const newRow: MRDeliveryTimeline = {
      delivery_label: `Delivery ${nextNumber}`,
      sku: initialSku,
      delivery_date: initialDate,
      quantity: 0,
    };

    onChange([...timeline, newRow]);
  };

  // Update a field in a row
  const handleUpdateRow = (
    index: number,
    field: keyof MRDeliveryTimeline,
    val: any,
  ) => {
    if (!onChange) return;
    const updated = [...timeline];
    updated[index] = {
      ...updated[index],
      [field]: val,
    };
    onChange(updated);
  };

  // Delete a delivery row
  const handleDeleteRow = (index: number) => {
    if (!onChange) return;
    const updated = timeline.filter((_, idx) => idx !== index);
    onChange(updated);
  };

  // Copy timeline to clipboard
  const handleCopyToClipboard = () => {
    if (!timeline || timeline.length === 0) {
      toast.info("No delivery rows to copy.");
      return;
    }

    let text = "Delivery Timeline:\n";
    text += "Delivery\tSKU\tDate\tQuantity\n";
    timeline.forEach((row, i) => {
      text += `${row.delivery_label || `Delivery ${i + 1}`}\t${row.sku || "-"}\t${formatDateDisplay(row.delivery_date)}\t${row.quantity}\n`;
    });

    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      toast.success("Delivery timeline copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  // Duplicate the schedule of first SKU to other SKUs
  const handleDuplicateToAllSkus = () => {
    if (!onChange || availableSkus.length <= 1) {
      toast.info("Requires multiple SKUs in the requisition.");
      return;
    }
    if (timeline.length === 0) {
      toast.info("Add deliveries for at least one SKU first.");
      return;
    }

    const sourceSku = timeline[0].sku;
    const sourceDeliveries = timeline.filter((r) => r.sku === sourceSku);
    if (sourceDeliveries.length === 0) return;

    const newTimeline: MRDeliveryTimeline[] = [...timeline];

    availableSkus.forEach((skuInfo) => {
      if (skuInfo.sku === sourceSku) return;
      // Remove any existing for this SKU
      const filtered = newTimeline.filter((r) => r.sku !== skuInfo.sku);
      // Proportionally assign quantities if totalQty known, or copy count/dates
      const sourceTotal = sourceDeliveries.reduce((sum, r) => sum + (r.quantity || 0), 0);
      const targetTotal = skuInfo.totalQty || sourceTotal;

      const duplicated = sourceDeliveries.map((sd, idx) => {
        const ratio = sourceTotal > 0 ? (sd.quantity || 0) / sourceTotal : 1 / sourceDeliveries.length;
        const assignedQty = Number((ratio * targetTotal).toFixed(0));
        return {
          delivery_label: `Delivery ${idx + 1}`,
          sku: skuInfo.sku,
          delivery_date: sd.delivery_date,
          quantity: assignedQty,
        };
      });

      newTimeline.length = 0;
      newTimeline.push(...filtered, ...duplicated);
    });

    onChange(newTimeline);
    toast.success("Delivery schedule replicated across all SKUs!");
  };

  // SKU Balance Reconciliation calculations
  const skuTally = (availableSkus || []).map((skuInfo) => {
    const scheduled = timeline
      .filter((r) => r.sku === skuInfo.sku)
      .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
    const ordered = skuInfo.totalQty || 0;
    const balance = ordered - scheduled;
    return {
      sku: skuInfo.sku,
      name: skuInfo.name,
      ordered,
      scheduled,
      balance,
      isBalanced: ordered > 0 && scheduled === ordered,
    };
  });

  return (
    <div className="space-y-4 rounded-lg border border-gray-300 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-medium text-gray-900 dark:text-slate-100 flex items-center gap-2">
              Delivery Timeline
              <Badge variant="outline" className="text-xs font-normal border-blue-200 text-blue-700 dark:border-blue-800 dark:text-blue-300">
                {timeline.length} {timeline.length === 1 ? "Delivery" : "Deliveries"}
              </Badge>
            </h3>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Schedule multiple delivery dates, SKUs, and quantities for this requisition.
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {isEditable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleAddDelivery()}
              className="gap-1.5 text-xs font-medium h-8 border-gray-300 dark:border-slate-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Delivery
            </Button>
          )}

          <TooltipProvider>
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"
                      aria-label="Delivery Timeline Actions"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-green-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent side="top">
                  <p className="text-xs">Copy timeline actions</p>
                </TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-56 text-xs">
                <DropdownMenuItem onClick={handleCopyToClipboard} className="cursor-pointer gap-2">
                  <Copy className="w-3.5 h-3.5" />
                  Copy timeline to clipboard
                </DropdownMenuItem>
                {isEditable && availableSkus.length > 1 && (
                  <DropdownMenuItem onClick={handleDuplicateToAllSkus} className="cursor-pointer gap-2">
                    <Layers className="w-3.5 h-3.5" />
                    Replicate schedule to all SKUs
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </TooltipProvider>
        </div>
      </div>

      {/* Main Delivery Table */}
      {timeline.length === 0 ? (
        <div className="text-center py-8 px-4 border border-dashed border-gray-300 dark:border-slate-800 rounded-lg bg-gray-50/50 dark:bg-slate-900/50">
          <Clock className="w-8 h-8 mx-auto text-gray-400 mb-2 stroke-1" />
          <p className="text-xs font-semibold text-gray-700 dark:text-slate-300">
            No delivery dates added yet
          </p>
          <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            {isEditable
              ? "Click the button below to add delivery dates, assign SKUs, and specify delivery quantities."
              : "No delivery timeline was defined for this requisition."}
          </p>
          {isEditable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleAddDelivery()}
              className="mt-3 gap-1.5 text-xs font-medium border-gray-300 dark:border-slate-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Delivery
            </Button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-slate-800">
          <Table>
            <TableHeader className="bg-gray-50 dark:bg-slate-800/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center text-xs font-semibold text-gray-700 dark:text-gray-200">
                  #
                </TableHead>
                <TableHead className="w-[180px] text-xs font-semibold text-gray-700 dark:text-gray-200">
                  Delivery Label
                </TableHead>
                <TableHead className="min-w-[180px] text-xs font-semibold text-gray-700 dark:text-gray-200">
                  SKU
                </TableHead>
                <TableHead className="w-[200px] text-xs font-semibold text-gray-700 dark:text-gray-200">
                  Delivery Date
                </TableHead>
                <TableHead className="w-[160px] text-right text-xs font-semibold text-gray-700 dark:text-gray-200">
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Quantity</span>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={handleCopyToClipboard}
                            className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                            aria-label="Copy schedule"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top">
                          <p className="text-xs">Copy schedule to clipboard</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </TableHead>
                {isEditable && (
                  <TableHead className="w-16 text-center text-xs font-semibold text-gray-700 dark:text-gray-200">
                    Action
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              {timeline.map((row, index) => {
                const label = row.delivery_label || `Delivery ${index + 1}`;
                const parsedDate = row.delivery_date ? parseISO(row.delivery_date) : undefined;
                const validDate = parsedDate && isValid(parsedDate) ? parsedDate : undefined;

                return (
                  <TableRow
                    key={row.id || index}
                    className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* Index */}
                    <TableCell className="text-center font-medium text-gray-500 dark:text-slate-400">
                      {index + 1}
                    </TableCell>

                    {/* Delivery Label Column */}
                    <TableCell className="font-medium text-xs text-gray-900 dark:text-gray-100">
                      {isEditable ? (
                        <Input
                          value={label}
                          onChange={(e) =>
                            handleUpdateRow(index, "delivery_label", e.target.value)
                          }
                          placeholder={`Delivery ${index + 1}`}
                          className="h-8 text-xs font-medium w-full max-w-[160px] bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700"
                        />
                      ) : (
                        <span>{label}</span>
                      )}
                    </TableCell>

                    {/* SKU Column */}
                    <TableCell className="text-xs">
                      {isEditable ? (
                        availableSkus.length > 0 ? (
                          <Select
                            value={row.sku || ""}
                            onValueChange={(val) => handleUpdateRow(index, "sku", val)}
                          >
                            <SelectTrigger className="h-8 text-xs w-full max-w-[220px] bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700">
                              <SelectValue placeholder="Select SKU" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableSkus.map((item) => (
                                <SelectItem key={item.sku} value={item.sku} className="text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium">{item.sku}</span>
                                    {item.name && (
                                      <span className="text-muted-foreground truncate max-w-[140px]">
                                        ({item.name})
                                      </span>
                                    )}
                                  </div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={row.sku || ""}
                            onChange={(e) => handleUpdateRow(index, "sku", e.target.value)}
                            placeholder="Enter SKU"
                            className="h-8 text-xs w-full max-w-[180px] bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700"
                          />
                        )
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary" className="font-mono text-xs px-2 py-0.5">
                            {row.sku || "N/A"}
                          </Badge>
                        </div>
                      )}
                    </TableCell>

                    {/* Date Column with Auto-close on select */}
                    <TableCell className="text-xs text-gray-700 dark:text-gray-300">
                      {isEditable ? (
                        <Popover
                          open={openDateIndex === index}
                          onOpenChange={(open) => setOpenDateIndex(open ? index : null)}
                        >
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 w-full max-w-[180px] justify-start text-xs font-normal gap-2 bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700"
                            >
                              <CalendarIcon className="w-3.5 h-3.5 text-gray-500" />
                              {formatDateDisplay(row.delivery_date)}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0 z-50" align="start">
                            <Calendar
                              mode="single"
                              selected={validDate}
                              onSelect={(newDate) => {
                                if (newDate) {
                                  handleUpdateRow(index, "delivery_date", toDateString(newDate));
                                  setOpenDateIndex(null); // Auto close immediately on selection
                                }
                              }}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <div className="flex items-center gap-2">
                          <CalendarIcon className="w-3.5 h-3.5 text-gray-400" />
                          <span>{formatDateDisplay(row.delivery_date)}</span>
                        </div>
                      )}
                    </TableCell>

                    {/* Quantity Column */}
                    <TableCell className="text-right font-medium text-xs text-gray-900 dark:text-gray-100">
                      {isEditable ? (
                        <div className="flex justify-end">
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            value={row.quantity ?? ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? 0 : parseFloat(e.target.value);
                              handleUpdateRow(index, "quantity", isNaN(val) ? 0 : val);
                            }}
                            className="h-8 text-xs text-right w-24 font-mono font-semibold bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700"
                          />
                        </div>
                      ) : (
                        <span className="font-mono text-sm font-semibold">
                          {Number(row.quantity || 0).toLocaleString()}
                        </span>
                      )}
                    </TableCell>

                    {/* Actions Column */}
                    {isEditable && (
                      <TableCell className="text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteRow(index)}
                          className="h-7 w-7 p-0 text-gray-400 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/50"
                          aria-label="Delete delivery row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* SKU Reconciliation & Balance Tally */}
      {skuTally.length > 0 && (
        <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
          <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            SKU Delivery Status Summary
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {skuTally.map((item) => (
              <div
                key={item.sku}
                className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                  item.isBalanced
                    ? "border-green-200 bg-green-50/40 dark:border-green-900/50 dark:bg-green-950/20"
                    : item.scheduled > item.ordered
                      ? "border-amber-200 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20"
                      : "border-gray-200 bg-gray-50/40 dark:border-gray-800 dark:bg-gray-900/30"
                }`}
              >
                <div className="flex items-center justify-between font-medium">
                  <span className="font-mono text-gray-900 dark:text-gray-100 font-semibold truncate">
                    {item.sku}
                  </span>
                  {item.isBalanced ? (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-green-300 text-green-700 dark:text-green-300">
                      ✓ Balanced
                    </Badge>
                  ) : item.scheduled > item.ordered ? (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-300 text-amber-700 dark:text-amber-300">
                      Exceeds by {item.scheduled - item.ordered}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-gray-600 dark:text-gray-400">
                      Pending: {item.balance}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between text-muted-foreground text-[11px]">
                  <span>Ordered: {item.ordered}</span>
                  <span>Scheduled: {item.scheduled}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
