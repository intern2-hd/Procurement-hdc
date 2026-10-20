"use client";

import React, { useState, useEffect, useMemo } from "react";
import { format, isValid, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Copy,
  Plus,
  Trash2,
  Package,
  Truck,
  Check,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { MRDeliveryTimeline } from "@/middleware/models/procurement/MRDeliveryTimeline";
import { MRService } from "@/middleware/services/procurement/MRService";

export interface AvailableSkuInfo {
  sku: string;
  name?: string;
  totalQty?: number;
  skuid?: number;
  process_type?: string | null;
}

interface DeliveryGroupItem {
  skuid?: number;
  sku: string;
  quantity: number;
}

interface DeliveryGroup {
  id: string;
  label: string;
  date: string; // yyyy-MM-dd
  items: DeliveryGroupItem[];
}

interface DeliveryTimelineSectionProps {
  timeline: MRDeliveryTimeline[];
  onChange?: (newTimeline: MRDeliveryTimeline[]) => void;
  availableSkus?: AvailableSkuInfo[];
  isEditable?: boolean;
  defaultDate?: Date | string;
  mrId?: number | string;
  onDeliveryDateChange?: (label: string, newDate: string) => void;
  autoPopulateCandidates?: boolean;
}

export function DeliveryTimelineSection({
  timeline = [],
  onChange,
  availableSkus = [],
  isEditable = true,
  defaultDate,
  mrId,
  onDeliveryDateChange,
  autoPopulateCandidates = false,
}: DeliveryTimelineSectionProps) {
  const [copied, setCopied] = useState(false);
  const [loadingSkus, setLoadingSkus] = useState(false);
  const [fetchedSkus, setFetchedSkus] = useState<AvailableSkuInfo[]>([]);
  const [selectedSkuToAdd, setSelectedSkuToAdd] = useState<Record<string, string>>({});

  const formattedDefaultDue = useMemo(() => {
    if (!defaultDate) return format(new Date(), "yyyy-MM-dd");
    try {
      const d = typeof defaultDate === "string" ? parseISO(defaultDate) : defaultDate;
      return isValid(d) ? format(d, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
    } catch {
      return format(new Date(), "yyyy-MM-dd");
    }
  }, [defaultDate]);

  // If availableSkus was passed empty but mrId is present, automatically fetch candidate SKUs
  useEffect(() => {
    if (availableSkus && availableSkus.length > 0) {
      setFetchedSkus(availableSkus);
      return;
    }
    if (mrId) {
      setLoadingSkus(true);
      MRService.getTimelineSkus(mrId)
        .then((res) => {
          if (res?.skus && Array.isArray(res.skus) && res.skus.length > 0) {
            const mapped: AvailableSkuInfo[] = res.skus.map((s: any) => ({
              sku: s.sku,
              name: s.name || "",
              totalQty: Number(s.qty) || 0,
              skuid: s.skuid,
              process_type: s.process_type,
            }));
            setFetchedSkus(mapped);
          }
        })
        .catch((err) => console.error("Error loading candidate SKUs in DeliveryTimelineSection:", err))
        .finally(() => setLoadingSkus(false));
    }
  }, [mrId, availableSkus]);

  const candidateSkus = useMemo(() => {
    if (fetchedSkus.length > 0) return fetchedSkus;
    return availableSkus;
  }, [fetchedSkus, availableSkus]);

  // Group timeline by delivery_label
  const [groups, setGroups] = useState<DeliveryGroup[]>([]);

  // Synchronize incoming timeline or candidate SKUs
  useEffect(() => {
    if (timeline && timeline.length > 0) {
      const groupMap = new Map<string, DeliveryGroup>();

      timeline.forEach((row, idx) => {
        const defaultPartLabel = mrId ? `${mrId}/Delivery 1` : "Delivery 1";
        let label = row.delivery_label || defaultPartLabel;
        if (mrId && !label.includes("/")) {
          label = `${mrId}/${label}`;
        }
        // Capitalize Delivery
        label = label.replace(/delivery\s*(\d+)/i, "Delivery $1");

        let dateStr = formattedDefaultDue;
        if (row.delivery_date) {
          try {
            const parsed = typeof row.delivery_date === "string" ? parseISO(row.delivery_date) : row.delivery_date;
            dateStr = isValid(parsed) ? format(parsed, "yyyy-MM-dd") : String(row.delivery_date);
          } catch {
            dateStr = String(row.delivery_date);
          }
        }

        const item: DeliveryGroupItem = {
          skuid: row.skuid,
          sku: row.sku || `SKU-${row.skuid}`,
          quantity: Number(row.quantity) || 0,
        };

        const existing = groupMap.get(label);
        if (existing) {
          existing.items.push(item);
        } else {
          groupMap.set(label, {
            id: `dg-${idx}-${label}`,
            label,
            date: dateStr,
            items: [item],
          });
        }
      });

      setGroups(Array.from(groupMap.values()));
    } else if (autoPopulateCandidates && candidateSkus.length > 0 && groups.length === 0) {
      // Default: 1 group with candidate SKUs populated ONLY if explicitly allowed
      const defaultLabel = mrId ? `${mrId}/Delivery 1` : "Delivery 1";
      const initialItems: DeliveryGroupItem[] = candidateSkus.map((s) => ({
        skuid: s.skuid,
        sku: s.sku,
        quantity: s.totalQty || 0,
      }));

      const defaultGroup: DeliveryGroup = {
        id: `dg-init-${Date.now()}`,
        label: defaultLabel,
        date: formattedDefaultDue,
        items: initialItems,
      };

      setGroups([defaultGroup]);

      if (onChange) {
        onChange(
          initialItems.map((it) => ({
            delivery_label: defaultLabel,
            delivery_date: formattedDefaultDue,
            sku: it.sku,
            skuid: it.skuid,
            quantity: it.quantity,
          }))
        );
      }
    } else if (!timeline || timeline.length === 0) {
      setGroups([]);
    }
  }, [timeline, candidateSkus, mrId, formattedDefaultDue, autoPopulateCandidates]);

  // Helper to sync groups back to timeline
  const notifyChange = (updatedGroups: DeliveryGroup[]) => {
    setGroups(updatedGroups);
    if (!onChange) return;

    const flatTimeline: MRDeliveryTimeline[] = [];
    updatedGroups.forEach((g) => {
      g.items.forEach((it) => {
        flatTimeline.push({
          delivery_label: g.label,
          delivery_date: g.date,
          sku: it.sku,
          skuid: it.skuid,
          quantity: Number(it.quantity) || 0,
        });
      });
    });

    onChange(flatTimeline);
  };

  // Add a new delivery part
  const handleAddPart = () => {
    if (!isEditable) return;
    const nextIdx = groups.length + 1;
    const defaultLabel = mrId ? `${mrId}/Delivery ${nextIdx}` : `Delivery ${nextIdx}`;
    const newGroup: DeliveryGroup = {
      id: `dg-${nextIdx}-${Date.now()}`,
      label: defaultLabel,
      date: formattedDefaultDue,
      items: [],
    };
    notifyChange([...groups, newGroup]);
    toast.info(`Added ${defaultLabel}. Select SKUs below to allocate quantities.`);
  };

  // Remove a delivery part
  const handleRemovePart = (groupId: string) => {
    if (!isEditable) return;
    notifyChange(groups.filter((g) => g.id !== groupId));
  };

  // Change part label
  const handleLabelChange = (groupId: string, newLabel: string) => {
    if (!isEditable) return;
    notifyChange(
      groups.map((g) => (g.id === groupId ? { ...g, label: newLabel } : g))
    );
  };

  // Change part delivery date
  const handleDateChange = (groupId: string, newDate: string) => {
    if (!isEditable) return;
    const updated = groups.map((g) => (g.id === groupId ? { ...g, date: newDate } : g));
    notifyChange(updated);

    const changedGroup = groups.find((g) => g.id === groupId);
    if (changedGroup && onDeliveryDateChange) {
      onDeliveryDateChange(changedGroup.label, newDate);
    }
  };

  // Add SKU to group with automatic unscheduled quantity calculation
  const handleAddItemToGroup = (groupId: string, skuName: string) => {
    if (!isEditable) return;
    const skuMeta = candidateSkus.find((s) => s.sku === skuName);
    const skuid = skuMeta?.skuid;

    const targetGroup = groups.find((g) => g.id === groupId);
    if (targetGroup && targetGroup.items.some((it) => it.sku === skuName)) {
      toast.error(`SKU ${skuName} is already added in this delivery part.`);
      return;
    }

    // Calculate how much has been scheduled in other parts
    const scheduledInOtherParts = groups.reduce((acc, g) => {
      const found = g.items.find((it) => it.sku === skuName);
      return acc + (found ? Number(found.quantity) || 0 : 0);
    }, 0);

    const totalQty = skuMeta?.totalQty || 0;
    const remainingQty = Math.max(0, totalQty - scheduledInOtherParts);
    const defaultQty = remainingQty > 0 ? remainingQty : totalQty;

    notifyChange(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: [
            ...g.items,
            {
              skuid: skuid,
              sku: skuName,
              quantity: defaultQty,
            },
          ],
        };
      })
    );
    toast.success(`Added ${skuName} (${defaultQty} units) to ${targetGroup?.label || "delivery part"}`);
  };

  // Remove SKU from group
  const handleRemoveItem = (groupId: string, skuName: string) => {
    if (!isEditable) return;
    notifyChange(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.filter((it) => it.sku !== skuName),
        };
      })
    );
  };

  // Update item quantity
  const handleItemQtyChange = (groupId: string, skuName: string, qty: number) => {
    if (!isEditable) return;
    notifyChange(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) =>
            it.sku === skuName ? { ...it, quantity: qty } : it
          ),
        };
      })
    );
  };

  // Total calculations
  const totalRequiredQty = candidateSkus.reduce((sum, s) => sum + (Number(s.totalQty) || 0), 0);
  const totalScheduledQty = groups.reduce(
    (sum, g) => sum + g.items.reduce((iSum, it) => iSum + (Number(it.quantity) || 0), 0),
    0
  );
  const qtyDiff = totalScheduledQty - totalRequiredQty;

  // Copy timeline to clipboard
  const handleCopyTimeline = () => {
    let text = "Delivery Parts Schedule:\n";
    groups.forEach((g, idx) => {
      text += `\nPart #${idx + 1} (${g.label}) - Date: ${g.date}\n`;
      g.items.forEach((it) => {
        text += `  - SKU: ${it.sku} | Quantity: ${it.quantity}\n`;
      });
    });
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      toast.success("Delivery schedule copied!");
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="space-y-4 rounded-lg border border-gray-300 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                Delivery Parts & Timeline
              </h3>
              <Badge variant="outline" className="border-rose-300 bg-rose-50 text-rose-700 text-xs">
                {groups.length} {groups.length === 1 ? "Part" : "Parts"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Group candidate SKUs under delivery parts formatted as{" "}
              <code className="text-rose-600 font-bold bg-rose-50 px-1 py-0.5 rounded">
                {mrId ? `${mrId}/Delivery 1` : "Delivery 1"}
              </code>.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCopyTimeline}
            className="text-xs h-8 gap-1.5"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>

          {isEditable && (
            <Button
              type="button"
              size="sm"
              onClick={handleAddPart}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-8 gap-1.5 shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Delivery Part
            </Button>
          )}
        </div>
      </div>

      {/* Groups List */}
      <div className="space-y-4 pt-1">
        {groups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center dark:border-slate-800">
            <Package className="mx-auto h-8 w-8 text-gray-400 mb-2" />
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
              No delivery timeline specified yet
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Delivery parts and schedules can be configured later by the Vendor Coordinator during review, or click &ldquo;Add Delivery Part&rdquo; above to define them now.
            </p>
          </div>
        ) : (
          groups.map((group, gIdx) => (
          <div
            key={group.id}
            className="border rounded-lg bg-card overflow-hidden shadow-xs border-rose-200/80 dark:border-slate-800"
          >
            {/* Part Header */}
            <div className="p-3 bg-gradient-to-r from-rose-50/70 to-pink-50/40 dark:from-slate-900 dark:to-slate-800 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Badge className="bg-rose-600 text-white font-mono text-xs">
                  Part #{gIdx + 1}
                </Badge>
                <Input
                  value={group.label}
                  disabled={!isEditable}
                  onChange={(e) => handleLabelChange(group.id, e.target.value)}
                  className="h-8 w-48 text-xs font-bold bg-white dark:bg-slate-900 border-rose-300"
                  placeholder={`${mrId ? `${mrId}/` : ""}Delivery ${gIdx + 1}`}
                />
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Label className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                    Delivery Date:
                  </Label>
                  <DatePicker
                    value={group.date}
                    disabled={!isEditable}
                    onChange={(d) => {
                      if (d && isValid(d)) {
                        handleDateChange(group.id, format(d, "yyyy-MM-dd"));
                      }
                    }}
                    className="h-8 w-36 text-xs bg-white dark:bg-slate-900"
                  />
                </div>

                {isEditable && groups.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemovePart(group.id)}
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
                <div className="text-center py-4 text-xs text-muted-foreground border border-dashed rounded-md bg-muted/10">
                  No SKUs added to this delivery part yet. Select a candidate SKU below to assign quantity.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground font-medium text-left">
                        <th className="pb-2">SKU Code</th>
                        <th className="pb-2">Quantity</th>
                        {isEditable && <th className="pb-2 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {group.items.map((it) => {
                        const meta = candidateSkus.find((s) => s.sku === it.sku);
                        return (
                          <tr key={it.sku} className="hover:bg-muted/30">
                            <td className="py-2.5 font-medium flex items-center gap-2">
                              <Package className="h-3.5 w-3.5 text-muted-foreground" />
                              <span>{it.sku}</span>
                              {meta?.process_type && (
                                <Badge variant="outline" className="text-[10px] px-1 py-0">
                                  {meta.process_type}
                                </Badge>
                              )}
                            </td>
                            <td className="py-2.5">
                              <Input
                                type="number"
                                disabled={!isEditable}
                                value={it.quantity}
                                onChange={(e) =>
                                  handleItemQtyChange(
                                    group.id,
                                    it.sku,
                                    Number(e.target.value) || 0
                                  )
                                }
                                className="h-7 w-28 text-xs font-semibold"
                                min="0"
                              />
                            </td>
                            {isEditable && (
                              <td className="py-2.5 text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleRemoveItem(group.id, it.sku)}
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Add SKU Selector */}
              {isEditable && (
                <div className="pt-2 flex items-center gap-2">
                  {loadingSkus ? (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground py-1">
                      <Clock className="h-3.5 w-3.5 animate-spin text-rose-600" />
                      Loading candidate SKUs...
                    </div>
                  ) : candidateSkus.length === 0 ? (
                    <div className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded border border-amber-200">
                      No candidate SKUs found for this requisition.
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Select
                        value={selectedSkuToAdd[group.id] || ""}
                        onValueChange={(val) => {
                          if (val) {
                            handleAddItemToGroup(group.id, val);
                            setSelectedSkuToAdd((prev) => ({ ...prev, [group.id]: "" }));
                          }
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs w-80 bg-background border-dashed border-rose-300 hover:border-rose-500 font-medium text-rose-700">
                          <SelectValue placeholder="+ Add SKU to this delivery part..." />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {candidateSkus.map((sku, sIdx) => {
                            const isAlreadyInGroup = group.items.some((it) => it.sku === sku.sku);
                            const scheduledQty = groups.reduce((acc, g) => {
                              const m = g.items.find((it) => it.sku === sku.sku);
                              return acc + (m ? Number(m.quantity) || 0 : 0);
                            }, 0);
                            const total = sku.totalQty || 0;
                            const remaining = Math.max(0, total - scheduledQty);

                            return (
                              <SelectItem
                                key={`${sku.sku}-${sku.process_type || ""}-${sIdx}`}
                                value={sku.sku}
                                disabled={isAlreadyInGroup}
                              >
                                {sku.sku} {sku.process_type ? `(${sku.process_type})` : ""} — Total: {total} {isAlreadyInGroup ? "(Added)" : remaining > 0 ? `(${remaining} remaining)` : "(0 rem)"}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))
      )}
      </div>

      {/* Summary Card with Automatic Calculations */}
      <div className="p-3.5 rounded-lg border bg-slate-50 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          Total Requisition Quantity: <strong>{totalRequiredQty.toLocaleString()} units</strong>
        </span>
        <span
          className={`font-semibold ${
            Math.abs(qtyDiff) < 0.01 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
          }`}
        >
          Scheduled Quantity: {totalScheduledQty.toLocaleString()} units
          {Math.abs(qtyDiff) > 0.01 && (
            <span className="ml-1 text-rose-600 font-normal">
              ({qtyDiff > 0 ? `+${qtyDiff.toLocaleString()}` : qtyDiff.toLocaleString()} units unscheduled balance)
            </span>
          )}
          {Math.abs(qtyDiff) < 0.01 && (
            <span className="ml-1.5 text-emerald-600 font-medium">✓ Fully Scheduled</span>
          )}
        </span>
      </div>
    </div>
  );
}
