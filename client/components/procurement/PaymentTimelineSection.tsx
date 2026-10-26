"use client";

import React, { useState, useEffect } from "react";
import { format, isValid, parseISO, addDays, differenceInCalendarDays } from "date-fns";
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
  Plus,
  Trash2,
  Calendar as CalendarIcon,
  CreditCard,
  Link as LinkIcon,
} from "lucide-react";
import { toast } from "sonner";
import { MRPaymentTimeline } from "@/middleware/models/procurement/MRPaymentTimeline";

interface PaymentTimelineSectionProps {
  timeline: MRPaymentTimeline[];
  onChange?: (newTimeline: MRPaymentTimeline[]) => void;
  isEditable?: boolean;
  totalPOAmount?: number;
  defaultDate?: Date | string;
  deliveryParts?: Array<{ label: string; date: string }>;
}

export function PaymentTimelineSection({
  timeline = [],
  onChange,
  isEditable = true,
  totalPOAmount,
  defaultDate,
  deliveryParts = [],
}: PaymentTimelineSectionProps) {
  const [openDateIndex, setOpenDateIndex] = useState<number | null>(null);

  // Helper to format date display (e.g., "20 Sep 2026")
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
      // fallback
    }
    return String(dateVal);
  };

  const toDateString = (date: Date): string => {
    return format(date, "yyyy-MM-dd");
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(amount || 0);
  };

  // Pure synchronous helper to get linked part and credit days for any row
  const getRowSettings = (row: MRPaymentTimeline) => {
    let linked = row.linked_delivery_label;
    let days = row.credit_days;

    // Smart deduction for legacy rows without credit_days/linked_delivery_label
    if ((days === undefined || days === null || !linked) && row.payment_date && deliveryParts.length > 0) {
      try {
        const payDateObj =
          typeof row.payment_date === "string" ? parseISO(row.payment_date) : new Date(row.payment_date);
        for (const part of deliveryParts) {
          if (part.date) {
            const partDateObj = parseISO(part.date);
            const diff = differenceInCalendarDays(payDateObj, partDateObj);
            if ([0, 7, 15, 30, 45, 60, 90].includes(diff)) {
              linked = linked || part.label;
              days = days ?? diff;
              break;
            }
          }
        }
      } catch (e) {
        console.error("Match error:", e);
      }
    }

    if (linked && deliveryParts.length > 0) {
      const matched = deliveryParts.find((p) => p.label.toLowerCase() === linked?.toLowerCase());
      if (matched) linked = matched.label;
    }

    return {
      linkedPart: linked || deliveryParts[0]?.label || "",
      creditDays: days !== undefined && days !== null ? Number(days) : 30,
    };
  };

  // Update specific payment row field
  const handleUpdateRow = (
    index: number,
    field: keyof MRPaymentTimeline,
    value: any
  ) => {
    if (!isEditable || !onChange) return;
    const updated = [...timeline];
    updated[index] = {
      ...updated[index],
      [field]: value,
    };
    onChange(updated);
  };

  // Add a new payment installment row
  const handleAddPaymentRow = () => {
    if (!isEditable || !onChange) return;
    const defaultDateStr = defaultDate
      ? typeof defaultDate === "string"
        ? defaultDate
        : toDateString(defaultDate)
      : toDateString(new Date());

    const totalScheduled = timeline.reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0
    );

    if (totalPOAmount && totalPOAmount > 0 && Math.round(totalScheduled * 100) >= Math.round(totalPOAmount * 100)) {
      toast.error(
        `Total PO amount of ${formatCurrency(totalPOAmount)} is already fully scheduled. Please adjust existing amounts first.`
      );
      return;
    }

    const remainingPO =
      totalPOAmount && totalPOAmount > totalScheduled
        ? Math.round((totalPOAmount - totalScheduled) * 100) / 100
        : 0;

    const hasAdvance = timeline.some((r) => r.payment_label === "Advance");
    const nextIdx = timeline.length;
    const firstDeliveryLabel = deliveryParts[0]?.label || "Delivery 1";
    const firstDeliveryDate = deliveryParts[0]?.date || defaultDateStr;

    let initialPaymentDate = defaultDateStr;
    const isPostpaid = hasAdvance || timeline.length > 0;
    if (isPostpaid && deliveryParts.length > 0) {
      try {
        initialPaymentDate = format(addDays(parseISO(firstDeliveryDate), 30), "yyyy-MM-dd");
      } catch {}
    }

    const newRow: MRPaymentTimeline = {
      payment_label: hasAdvance ? `Payment ${nextIdx + 1}` : (timeline.length === 0 ? "Advance" : `Payment ${nextIdx + 1}`),
      payment_date: initialPaymentDate,
      amount: remainingPO > 0 ? remainingPO : 0,
      credit_days: isPostpaid && deliveryParts.length > 0 ? 30 : undefined,
      linked_delivery_label: isPostpaid && deliveryParts.length > 0 ? firstDeliveryLabel : undefined,
    };

    onChange([...timeline, newRow]);
  };

  // Remove a payment row
  const handleRemoveRow = (index: number) => {
    if (!isEditable || !onChange) return;
    const updated = timeline.filter((_, i) => i !== index);
    onChange(updated);
  };

  // Change Linked Delivery Part
  const handleLinkedPartChange = (index: number, partLabel: string) => {
    if (!isEditable || !onChange) return;
    const current = getRowSettings(timeline[index]);
    const days = current.creditDays;
    const targetPart = deliveryParts.find((p) => p.label === partLabel);
    let computedDate = timeline[index]?.payment_date;
    if (targetPart && targetPart.date) {
      try {
        computedDate = format(addDays(parseISO(targetPart.date), days), "yyyy-MM-dd");
      } catch (e) {
        console.error(e);
      }
    }
    const updated = [...timeline];
    updated[index] = {
      ...updated[index],
      linked_delivery_label: partLabel,
      credit_days: days,
      payment_date: computedDate || updated[index].payment_date,
    };
    onChange(updated);
  };

  // Change Credit Days (0, 7, 15, 30, 60, 90)
  const handleCreditDaysChange = (index: number, days: number) => {
    if (!isEditable || !onChange) return;
    const current = getRowSettings(timeline[index]);
    const targetLabel = current.linkedPart;
    const targetPart = deliveryParts.find((p) => p.label === targetLabel);
    let computedDate = timeline[index]?.payment_date;
    if (targetPart && targetPart.date) {
      try {
        computedDate = format(addDays(parseISO(targetPart.date), days), "yyyy-MM-dd");
      } catch (e) {
        console.error(e);
      }
    }
    const updated = [...timeline];
    updated[index] = {
      ...updated[index],
      linked_delivery_label: targetLabel,
      credit_days: days,
      payment_date: computedDate || updated[index].payment_date,
    };
    onChange(updated);
  };

  // Quick action: Autofill single payment with full PO value
  const handleAutofillFullAmount = () => {
    if (!isEditable || !totalPOAmount || !onChange) return;
    const defaultDateStr = defaultDate
      ? typeof defaultDate === "string"
        ? defaultDate
        : toDateString(defaultDate)
      : toDateString(new Date());

    const firstDelivery = deliveryParts[0];
    let computedDate = defaultDateStr;
    if (firstDelivery?.date) {
      try {
        computedDate = format(addDays(parseISO(firstDelivery.date), 30), "yyyy-MM-dd");
      } catch {}
    }

    const singleRow: MRPaymentTimeline = {
      payment_label: "Post-paid",
      payment_date: computedDate,
      amount: Math.round(totalPOAmount * 100) / 100,
      credit_days: 30,
      linked_delivery_label: firstDelivery?.label,
    };
    onChange([singleRow]);
    toast.success("Payment timeline set to 100% full PO amount");
  };

  // Calculations
  const totalScheduled = timeline.reduce(
    (sum, item) => sum + (Number(item.amount) || 0),
    0
  );
  const roundedTotalScheduled = Math.round(totalScheduled * 100) / 100;
  const roundedPO = totalPOAmount ? Math.round(totalPOAmount * 100) / 100 : null;
  const isMatching = roundedPO !== null && Math.abs(roundedTotalScheduled - roundedPO) < 0.01;
  const difference = roundedPO !== null ? Math.round((roundedPO - roundedTotalScheduled) * 100) / 100 : 0;
  const isExceeding = roundedPO !== null && difference < -0.01;
  const isRemaining = roundedPO !== null && difference > 0.01;

  const showLinkedDelivery = deliveryParts.length > 0;

  return (
    <div className="space-y-4 rounded-lg border border-gray-300 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-medium text-gray-900 dark:text-slate-100 flex items-center gap-2">
              Payment Timeline
              <Badge variant="outline" className="text-xs font-normal border-emerald-200 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300">
                {timeline.length} {timeline.length === 1 ? "Payment" : "Payments"}
              </Badge>
            </h3>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Post-paid payments calculate dates automatically based on linked delivery part date + credit days.
            </p>
          </div>
        </div>

        {/* Right side quick actions & totals */}
        <div className="flex items-center gap-2 flex-wrap">
          {isEditable && totalPOAmount && totalPOAmount > 0 && timeline.length === 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAutofillFullAmount}
              className="text-xs h-8 border-dashed"
            >
              Auto-fill 100% PO Amount
            </Button>
          )}

          {isEditable && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddPaymentRow}
              className="h-8 gap-1.5 text-xs font-medium border-gray-300 dark:border-slate-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Payment
            </Button>
          )}
        </div>
      </div>

      {/* Table of Payments */}
      {timeline.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-slate-800">
          <Table>
            <TableHeader className="bg-gray-50 dark:bg-slate-800/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center text-xs font-semibold text-gray-700 dark:text-gray-200">#</TableHead>
                <TableHead className="w-40 text-xs font-semibold text-gray-700 dark:text-gray-200">Payment Type</TableHead>
                {showLinkedDelivery && (
                  <TableHead className="w-48 text-xs font-semibold text-gray-700 dark:text-gray-200">
                    Linked Delivery Part
                  </TableHead>
                )}
                {showLinkedDelivery && (
                  <TableHead className="w-36 text-xs font-semibold text-gray-700 dark:text-gray-200">
                    Credit Days
                  </TableHead>
                )}
                <TableHead className="w-44 text-xs font-semibold text-gray-700 dark:text-gray-200">Payment Date</TableHead>
                <TableHead className="text-right text-xs font-semibold text-gray-700 dark:text-gray-200">Payment Amount (₹)</TableHead>
                {isEditable && <TableHead className="w-16 text-center text-xs font-semibold text-gray-700 dark:text-gray-200">Action</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              {timeline.map((row, idx) => {
                const parsedDate = row.payment_date ? parseISO(row.payment_date) : undefined;
                const validDate = parsedDate && isValid(parsedDate) ? parsedDate : undefined;
                const isAdvance = (row.payment_label || "").toLowerCase().includes("advance");
                const isPostpaid = !isAdvance;
                const currentSetting = getRowSettings(row);

                return (
                  <TableRow key={idx} className="hover:bg-gray-50/50 dark:hover:bg-slate-800/40">
                    {/* Sequence Number */}
                    <TableCell className="text-center font-medium text-gray-500 dark:text-slate-400">
                      {idx + 1}
                    </TableCell>

                    {/* Payment Label Dropdown */}
                    <TableCell>
                      {isEditable ? (
                        <Select
                          value={isAdvance ? "Advance" : "Post-paid"}
                          onValueChange={(val) =>
                            handleUpdateRow(idx, "payment_label", val)
                          }
                        >
                          <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700">
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Advance">
                              <span className="font-medium text-amber-600 dark:text-amber-400">
                                Advance
                              </span>
                            </SelectItem>
                            <SelectItem value="Post-paid">
                              <span className="font-medium text-blue-600 dark:text-blue-400">
                                Post-paid
                              </span>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge
                          variant="outline"
                          className={
                            isAdvance
                              ? "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 font-medium"
                              : "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 font-medium"
                          }
                        >
                          {isAdvance ? "Advance" : (row.payment_label || "Post-paid")}
                        </Badge>
                      )}
                    </TableCell>

                    {/* Linked Delivery Part */}
                    {showLinkedDelivery && (
                      <TableCell>
                        {isPostpaid ? (
                          isEditable ? (
                            <Select
                              value={currentSetting.linkedPart || deliveryParts[0]?.label || ""}
                              onValueChange={(val) => handleLinkedPartChange(idx, val)}
                            >
                              <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 font-medium">
                                <SelectValue placeholder="Select delivery part" />
                              </SelectTrigger>
                              <SelectContent>
                                {deliveryParts.map((part) => (
                                  <SelectItem key={part.label} value={part.label}>
                                    {part.label} ({part.date || "No date"})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {currentSetting.linkedPart || deliveryParts[0]?.label || "-"}
                            </span>
                          )
                        ) : (
                          <span className="text-gray-400 italic text-[11px]">—</span>
                        )}
                      </TableCell>
                    )}

                    {/* Credit Days (0, 7, 15, 30, 60, 90 or custom) */}
                    {showLinkedDelivery && (
                      <TableCell>
                        {isPostpaid ? (
                          isEditable ? (
                            <div className="flex items-center gap-1">
                              <Select
                                value={
                                  [0, 7, 15, 30, 60, 90].includes(Number(currentSetting.creditDays))
                                    ? String(currentSetting.creditDays)
                                    : "custom"
                                }
                                onValueChange={(val) => {
                                  if (val !== "custom") {
                                    handleCreditDaysChange(idx, Number(val));
                                  }
                                }}
                              >
                                <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700 font-medium">
                                  <SelectValue placeholder="Credit days" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="0">0 Days (Immediate)</SelectItem>
                                  <SelectItem value="7">7 Days</SelectItem>
                                  <SelectItem value="15">15 Days</SelectItem>
                                  <SelectItem value="30">30 Days</SelectItem>
                                  <SelectItem value="60">60 Days</SelectItem>
                                  <SelectItem value="90">90 Days</SelectItem>
                                  <SelectItem value="custom">Custom Days</SelectItem>
                                </SelectContent>
                              </Select>
                              {(![0, 7, 15, 30, 60, 90].includes(Number(currentSetting.creditDays)) ||
                                currentSetting.creditDays === undefined) && (
                                <Input
                                  type="number"
                                  min="0"
                                  max="365"
                                  placeholder="Days"
                                  value={currentSetting.creditDays ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                                    if (!isNaN(val) && val >= 0) {
                                      handleCreditDaysChange(idx, val);
                                    }
                                  }}
                                  className="h-8 w-16 text-xs px-1.5 font-semibold border-rose-300 bg-rose-50 dark:bg-rose-950/30"
                                />
                              )}
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-xs">
                              {currentSetting.creditDays ?? 30} Days
                            </Badge>
                          )
                        ) : (
                          <span className="text-gray-400 italic text-[11px]">—</span>
                        )}
                      </TableCell>
                    )}

                    {/* Payment Date */}
                    <TableCell>
                      {isEditable ? (
                        <Popover
                          open={openDateIndex === idx}
                          onOpenChange={(open) => setOpenDateIndex(open ? idx : null)}
                        >
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              className="w-full justify-start text-left font-normal text-xs h-8 bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-700"
                            >
                              <CalendarIcon className="mr-2 h-3.5 w-3.5 text-gray-500" />
                              {formatDateDisplay(row.payment_date)}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0 z-50" align="start">
                            <Calendar
                              mode="single"
                              selected={validDate}
                              onSelect={(selectedDate) => {
                                if (selectedDate) {
                                  handleUpdateRow(
                                    idx,
                                    "payment_date",
                                    toDateString(selectedDate)
                                  );
                                  setOpenDateIndex(null);
                                }
                              }}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                      ) : (
                        <span className="text-gray-700 dark:text-slate-300 flex items-center gap-1.5 font-medium">
                          <CalendarIcon className="w-3.5 h-3.5 text-gray-400" />
                          {formatDateDisplay(row.payment_date)}
                        </span>
                      )}
                    </TableCell>

                    {/* Payment Amount */}
                    <TableCell className="text-right">
                      {isEditable ? (
                        <div className="relative flex items-center justify-end">
                          <span className="absolute left-2.5 text-gray-400 text-xs pointer-events-none">
                            ₹
                          </span>
                          <Input
                            type="number"
                            step="any"
                            min="0"
                            value={row.amount === 0 ? "" : row.amount}
                            onChange={(e) =>
                              handleUpdateRow(
                                idx,
                                "amount",
                                parseFloat(e.target.value) || 0
                              )
                            }
                            placeholder="0.00"
                            className="h-8 text-xs text-right pl-6 font-semibold bg-white dark:bg-slate-900 max-w-[180px] ml-auto border-gray-300 dark:border-slate-700"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-gray-900 dark:text-slate-100 text-sm">
                          {formatCurrency(row.amount)}
                        </span>
                      )}
                    </TableCell>

                    {/* Delete Action */}
                    {isEditable && (
                      <TableCell className="text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveRow(idx)}
                          className="h-8 w-8 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center p-8 border border-dashed border-gray-300 dark:border-slate-700 rounded-lg text-center bg-gray-50/50 dark:bg-slate-900/50">
          <CreditCard className="w-8 h-8 text-gray-400 mb-2 stroke-1" />
          <p className="text-sm font-medium text-gray-600 dark:text-slate-300">
            No payment timeline scheduled
          </p>
          <p className="text-xs text-gray-400 max-w-sm mt-1 mb-3">
            Add payment milestones or auto-fill with the full PO amount.
          </p>
          {isEditable && (
            <div className="flex items-center gap-2">
              {totalPOAmount && totalPOAmount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAutofillFullAmount}
                  className="text-xs"
                >
                  Auto-fill 100% PO Amount
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={handleAddPaymentRow}
                className="text-xs gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Payment
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Summary Row */}
      {timeline.length > 0 && totalPOAmount !== undefined && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-gray-50 dark:bg-slate-800/40 rounded-lg border border-gray-200 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-gray-500 dark:text-slate-400">Total PO Amount:</span>
            <span className="font-bold text-gray-900 dark:text-slate-100">
              {formatCurrency(totalPOAmount)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-gray-500 dark:text-slate-400">Total Scheduled:</span>
            <span
              className={`font-bold ${
                isMatching
                  ? "text-emerald-600 dark:text-emerald-400"
                  : isExceeding
                  ? "text-red-600 dark:text-red-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {formatCurrency(totalScheduled)}
            </span>

            {isMatching && (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px] py-0">
                100% Scheduled
              </Badge>
            )}
            {isRemaining && (
              <Badge className="bg-amber-100 text-amber-800 border-amber-200 text-[10px] py-0">
                {formatCurrency(difference)} Remaining
              </Badge>
            )}
            {isExceeding && (
              <Badge className="bg-red-100 text-red-800 border-red-200 text-[10px] py-0">
                Exceeds PO by {formatCurrency(Math.abs(difference))}
              </Badge>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
