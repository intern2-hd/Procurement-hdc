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
  Plus,
  Trash2,
  Calendar as CalendarIcon,
  Check,
  AlertCircle,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import { MRPaymentTimeline } from "@/middleware/models/procurement/MRPaymentTimeline";

interface PaymentTimelineSectionProps {
  timeline: MRPaymentTimeline[];
  onChange?: (newTimeline: MRPaymentTimeline[]) => void;
  isEditable?: boolean;
  totalPOAmount?: number;
  defaultDate?: Date | string;
}

export function PaymentTimelineSection({
  timeline = [],
  onChange,
  isEditable = true,
  totalPOAmount,
  defaultDate,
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

  // Add a new payment installment row
  const handleAddPaymentRow = () => {
    if (!isEditable) return;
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
    const newRow: MRPaymentTimeline = {
      payment_label: hasAdvance ? "Post-paid" : (timeline.length === 0 ? "Advance" : "Post-paid"),
      payment_date: defaultDateStr,
      amount: remainingPO > 0 ? remainingPO : 0,
    };

    const updated = [...timeline, newRow];
    onChange?.(updated);
  };

  // Remove a payment row
  const handleRemoveRow = (index: number) => {
    if (!isEditable) return;
    const updated = timeline.filter((_, i) => i !== index);
    onChange?.(updated);
  };

  // Update specific payment row field
  const handleUpdateRow = (
    index: number,
    field: keyof MRPaymentTimeline,
    value: any
  ) => {
    if (!isEditable) return;
    const updated = [...timeline];
    updated[index] = {
      ...updated[index],
      [field]: value,
    };
    onChange?.(updated);
  };

  // Quick action: Autofill single payment with full PO value
  const handleAutofillFullAmount = () => {
    if (!isEditable || !totalPOAmount) return;
    const defaultDateStr = defaultDate
      ? typeof defaultDate === "string"
        ? defaultDate
        : toDateString(defaultDate)
      : toDateString(new Date());

    const singleRow: MRPaymentTimeline = {
      payment_label: "Post-paid",
      payment_date: defaultDateStr,
      amount: Math.round(totalPOAmount * 100) / 100,
    };
    onChange?.([singleRow]);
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
              Schedule multiple payment dates and corresponding amounts for this PO.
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
                <TableHead className="w-48 text-xs font-semibold text-gray-700 dark:text-gray-200">Payment Type</TableHead>
                <TableHead className="w-52 text-xs font-semibold text-gray-700 dark:text-gray-200">Payment Date</TableHead>
                <TableHead className="text-right text-xs font-semibold text-gray-700 dark:text-gray-200">Payment Amount (₹)</TableHead>
                {isEditable && <TableHead className="w-16 text-center text-xs font-semibold text-gray-700 dark:text-gray-200">Action</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs">
              {timeline.map((row, idx) => {
                const parsedDate = row.payment_date ? parseISO(row.payment_date) : undefined;
                const validDate = parsedDate && isValid(parsedDate) ? parsedDate : undefined;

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
                          value={row.payment_label === "Advance" ? "Advance" : "Post-paid"}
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
                            row.payment_label === "Advance"
                              ? "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 font-medium"
                              : "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 font-medium"
                          }
                        >
                          {row.payment_label === "Advance" ? "Advance" : "Post-paid"}
                        </Badge>
                      )}
                    </TableCell>

                    {/* Payment Date with Auto-closing on select */}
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
                                  setOpenDateIndex(null); // Auto close immediately on selection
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

                    {/* Action Delete */}
                    {isEditable && (
                      <TableCell className="text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveRow(idx)}
                          className="h-7 w-7 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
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
      ) : (
        /* Empty State */
        <div className="flex flex-col items-center justify-center p-6 rounded-lg border border-dashed border-gray-300 dark:border-slate-800 text-center bg-gray-50/50 dark:bg-slate-900/50">
          <CreditCard className="w-8 h-8 text-gray-400 mb-2 stroke-1" />
          <p className="text-xs font-semibold text-gray-700 dark:text-slate-300">
            No Payment Timeline Rows Added
          </p>
          <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
            Click the "Add Payment" button above to define scheduled payment installments.
          </p>
          {isEditable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddPaymentRow}
              className="mt-3 h-8 text-xs border-gray-300 dark:border-slate-700"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Add First Payment
            </Button>
          )}
        </div>
      )}

      {/* Summary Footer */}
      <div className="rounded-lg border border-gray-200 bg-gray-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60 space-y-3">
        {/* 3-Column Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          {/* 1. Total PO Amount */}
          <div className="flex flex-col p-2.5 rounded-md bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
            <span className="text-[11px] font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider">
              Total PO Amount
            </span>
            <span className="text-base font-bold text-gray-900 dark:text-slate-100">
              {totalPOAmount !== undefined && totalPOAmount > 0
                ? formatCurrency(totalPOAmount)
                : "₹0.00"}
            </span>
          </div>

          {/* 2. Total Scheduled */}
          <div className="flex flex-col p-2.5 rounded-md bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
            <span className="text-[11px] font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider">
              Total Scheduled Payments ({timeline.length})
            </span>
            <span className="text-base font-bold text-gray-900 dark:text-slate-100">
              {formatCurrency(roundedTotalScheduled)}
            </span>
          </div>

          {/* 3. Difference / Status */}
          <div
            className={`flex flex-col p-2.5 rounded-md border ${
              isExceeding
                ? "bg-red-50 border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300"
                : isMatching
                ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300"
                : isRemaining
                ? "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-300"
                : "bg-white border-gray-200 text-gray-700 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300"
            }`}
          >
            <span className="text-[11px] font-medium uppercase tracking-wider">
              {isExceeding
                ? "Exceeding Amount"
                : isMatching
                ? "Balance Status"
                : isRemaining
                ? "Remaining Amount"
                : "Balance Status"}
            </span>
            <span className="text-base font-bold flex items-center gap-1.5">
              {!totalPOAmount || totalPOAmount <= 0 ? (
                <span className="text-xs text-gray-500 font-normal">Pending SKU totals</span>
              ) : isExceeding ? (
                <>
                  <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                  + {formatCurrency(Math.abs(difference))}
                </>
              ) : isMatching ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  Balanced (₹0.00)
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  {formatCurrency(difference)} left
                </>
              )}
            </span>
          </div>
        </div>

        {/* Exceeding Alert Banner */}
        {isExceeding && (
          <div className="flex items-start sm:items-center gap-2.5 p-2.5 rounded-md bg-red-100 border border-red-300 text-red-800 dark:bg-red-950/60 dark:border-red-800 dark:text-red-200 text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600 mt-0.5 sm:mt-0" />
            <div>
              <strong>Payment Timeline Exceeded:</strong> Scheduled payments total{" "}
              <strong>{formatCurrency(roundedTotalScheduled)}</strong>, exceeding the Total PO Amount (
              <strong>{formatCurrency(totalPOAmount || 0)}</strong>) by{" "}
              <strong className="underline text-red-900 dark:text-red-100">
                {formatCurrency(Math.abs(difference))}
              </strong>
              . Please reduce the payment installment amounts.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
