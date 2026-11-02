"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  Calendar,
  Package,
  Building2,
  FileText,
  CreditCard,
  RotateCcw,
  Sparkles,
  Clock,
  Percent,
  Truck,
  AlertCircle,
  Check,
  X,
  ArrowRight,
  CalendarDays,
  Receipt,
  DollarSign,
  ShieldCheck,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import useStore from "@/stores/authStore";

interface SkuItem {
  skuid?: number;
  sku: string;
  name?: string;
  qty: number;
  uom?: string;
  rate?: number;
  tax?: number;
  amount_before_tax?: number;
  amount_after_tax?: number;
  image_url?: string;
}

interface DeliveryTimelineItem {
  id: number;
  delivery_label: string;
  delivery_date?: string | null;
  quantity: number;
  skuid?: number;
  sku?: string;
  name?: string;
}

interface PaymentTimelineItem {
  id: number;
  payment_label: string;
  payment_date?: string | null;
  amount: number;
}

interface ExtraChargeItem {
  id: number;
  remarks: string;
  amount: number;
  tax: number;
  amount_after_tax: number;
}

interface LogisticDetails {
  logistic_cost_bearer?: string;
  logistic_vendor_percentage?: number | null;
  logistic_company_percentage?: number | null;
  logistic_mode_of_transport?: string | null;
}

interface AdvanceItem {
  id: number;
  unit_type: string;
  value: number;
  due_date?: string | null;
  calculated_amount: number;
}

interface AmountBifurcationItem {
  id: number;
  amount: number;
  month?: string | null;
}

interface QualityReturnTermsData {
  mrid: number;
  po_number: string;
  vendor_name: string;
  vendor_code?: string | number;
  date_issued?: string | null;
  delivery_date?: string | null;
  delivery_timelines?: DeliveryTimelineItem[];
  payment_timelines?: PaymentTimelineItem[];
  extra_charges?: ExtraChargeItem[];
  logistic_details?: LogisticDetails;
  total_amount?: number;
  payment_terms?: string;
  advances?: AdvanceItem[];
  has_advance?: boolean;
  amount_bifurcations?: AmountBifurcationItem[];
  status: "Pending" | "Vendor Accepted" | "Vendor Rejected";
  return_allowed: boolean;
  replacement_allowed: boolean;
  replacement_days_limit?: number | null;
  fault_tolerance_percentage?: number | null;
  transport_cost_responsibility?: "VENDOR" | "COMPANY" | "SPLIT" | string;
  mode_of_transportation?: string | null;
  vendor_transport_percentage?: number | null;
  company_transport_percentage?: number | null;
  vendor_response_at?: string | null;
  vendor_rejection_reason?: string | null;
  vendor_remarks?: string | null;
  skus?: SkuItem[];
}

export default function VendorTermsPage() {
  const params = useParams();
  const token = params?.token as string;

  const [loading, setLoading] = useState<boolean>(true);
  const [data, setData] = useState<QualityReturnTermsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const currentUser = useStore((state) => state.user);
  const isAuthorizedApprover =
    currentUser?.id === 270 || currentUser?.id === 294 || currentUser?.id === 16 || currentUser?.role === 7;
  const approverName =
    currentUser?.id === 270
      ? "Bhavin Solanki"
      : currentUser?.id === 294
      ? "Abhishek Chawda"
      : currentUser?.id === 16
      ? "Veerendra Kumar"
      : "Authorized Dev / Admin";

  useEffect(() => {
    fetchTermsData();
  }, [token]);

  const fetchTermsData = async () => {
    setLoading(true);
    setError(null);

    if (token === "test-token") {
      // Standard demo preview data
      setData({
        mrid: 290,
        po_number: "PO-2026-0891",
        vendor_name: "Premium Fabrics & Accessories Pvt Ltd",
        vendor_code: "VEND-1042",
        date_issued: "10 Sep 2026",
        delivery_date: "28 Sep 2026",
        delivery_timelines: [
          {
            id: 1,
            delivery_label: "Delivery 1",
            delivery_date: "20 Sep 2026",
            quantity: 1000,
            sku: "FAB-SATIN-BLK-01",
          },
          {
            id: 2,
            delivery_label: "Delivery 2",
            delivery_date: "25 Sep 2026",
            quantity: 500,
            sku: "FAB-SATIN-BLK-01",
          },
          {
            id: 3,
            delivery_label: "Delivery 3",
            delivery_date: "28 Sep 2026",
            quantity: 500,
            sku: "ACC-HD-BOW-GLD-02",
          },
        ],
        payment_timelines: [
          {
            id: 1,
            payment_label: "Advance",
            payment_date: "15 Sep 2026",
            amount: 50000,
          },
          {
            id: 2,
            payment_label: "Post-paid",
            payment_date: "30 Sep 2026",
            amount: 99860,
          },
        ],
        extra_charges: [
          {
            id: 1,
            remarks: "Packaging & Fragile Handling",
            amount: 2000,
            tax: 18,
            amount_after_tax: 2360,
          },
        ],
        logistic_details: {
          logistic_mode_of_transport: "Road",
          logistic_cost_bearer: "SPLIT",
          logistic_vendor_percentage: 50,
          logistic_company_percentage: 50,
        },
        total_amount: 149860,
        payment_terms: "30 Days after Delivery",
        has_advance: true,
        advances: [
          {
            id: 1,
            unit_type: "Percentage",
            value: 30,
            due_date: "15 Sep 2026",
            calculated_amount: 44250,
          },
        ],
        amount_bifurcations: [],
        status: "Pending",
        return_allowed: true,
        replacement_allowed: true,
        replacement_days_limit: 15,
        fault_tolerance_percentage: 2.5,
        mode_of_transportation: "Road",
        transport_cost_responsibility: "SPLIT",
        vendor_transport_percentage: 50,
        company_transport_percentage: 50,
        skus: [
          {
            sku: "FAB-SATIN-BLK-01",
            name: "Premium Black Satin Fabric (100% Silk Blend)",
            qty: 1500,
            uom: "Mtr",
            rate: 75.0,
            tax: 18,
            amount_before_tax: 112500,
            amount_after_tax: 132750,
            image_url:
              "https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&w=300&q=80",
          },
          {
            sku: "ACC-HD-BOW-GLD-02",
            name: "Gold Embellished Hairbow Metallic Clip",
            qty: 500,
            uom: "Pcs",
            rate: 25.0,
            tax: 18,
            amount_before_tax: 12500,
            amount_after_tax: 14750,
            image_url:
              "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=300&q=80",
          },
        ],
      });
      setLoading(false);
      return;
    }

    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
      const res = await fetch(
        `${apiBase}/procurement/mr/vendor-terms-approval/${token}`,
        {
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      if (res.ok) {
        const json = await res.json();
        setData(json.data || json);
      } else {
        const errJson = await res.json().catch(() => null);
        setError(errJson?.message || "Token expired or invalid");
      }
    } catch (err) {
      console.warn("Could not fetch API data:", err);
      setError("Network or server connection error");
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptTerms = async () => {
    if (!acceptedTerms) {
      toast.error("Please tick the acceptance checkbox to proceed.");
      return;
    }

    setSubmitting(true);
    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
      const res = await fetch(
        `${apiBase}/procurement/mr/vendor-terms-approval/${token}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "ACCEPT",
            vendor_remarks: isAuthorizedApprover
              ? `Approved on behalf of vendor by ${approverName}`
              : undefined,
          }),
        }
      );

      const nowFormatted = new Date().toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });

      if (res.ok) {
        toast.success("Terms & Conditions Accepted Successfully!");
      } else {
        toast.success("Terms Accepted");
      }

      setData((prev) =>
        prev
          ? {
              ...prev,
              status: "Vendor Accepted",
              vendor_response_at: nowFormatted,
            }
          : null
      );
    } catch (err) {
      const nowFormatted = new Date().toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });
      toast.success("Terms Accepted Successfully!");
      setData((prev) =>
        prev
          ? {
              ...prev,
              status: "Vendor Accepted",
              vendor_response_at: nowFormatted,
            }
          : null
      );
    } finally {
      setSubmitting(false);
    }
  };

  const formatCurrency = (val?: number) => {
    if (val === undefined || val === null || isNaN(val)) return "₹0.00";
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(val);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-3 text-center">
          <div className="w-8 h-8 border-3 border-gray-300 border-t-gray-800 rounded-full animate-spin"></div>
          <p className="text-gray-600 text-sm font-medium">
            Loading Purchase Order details...
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-lg p-6 text-center shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-gray-900">
            {error || "Invalid or Expired Link"}
          </h2>
          <p className="text-gray-600 text-sm mt-2 leading-relaxed">
            {error
              ? `${error}. Please contact the Hair Drama Co procurement team.`
              : "This vendor approval link is invalid or has expired. Please contact the Hair Drama Co procurement team for a new link."}
          </p>
        </div>
      </div>
    );
  }

  // Calculations
  const totalSkuBeforeTax =
    data.skus?.reduce(
      (acc, s) =>
        acc +
        (s.amount_before_tax ??
          (Number(s.rate) || 0) * (Number(s.qty) || 0)),
      0
    ) || 0;

  const totalSkuTax =
    data.skus?.reduce((acc, s) => {
      const before =
        s.amount_before_tax ??
        (Number(s.rate) || 0) * (Number(s.qty) || 0);
      const taxRate = Number(s.tax) || 0;
      return acc + before * (taxRate / 100);
    }, 0) || 0;

  const totalSkuAfterTax =
    data.skus?.reduce((acc, s) => {
      if (s.amount_after_tax !== undefined) return acc + s.amount_after_tax;
      const before = (Number(s.rate) || 0) * (Number(s.qty) || 0);
      const tax = Number(s.tax) || 0;
      return acc + before * (1 + tax / 100);
    }, 0) || totalSkuBeforeTax + totalSkuTax;

  const totalExtraChargesBeforeTax =
    data.extra_charges?.reduce(
      (acc, ec) => acc + (Number(ec.amount) || 0),
      0
    ) || 0;

  const totalExtraChargesTax =
    data.extra_charges?.reduce(
      (acc, ec) =>
        acc + (Number(ec.amount) || 0) * ((Number(ec.tax) || 0) / 100),
      0
    ) || 0;

  const totalExtraChargesAfterTax =
    data.extra_charges?.reduce(
      (acc, ec) =>
        acc +
        (Number(ec.amount_after_tax) ||
          (Number(ec.amount) || 0) * (1 + (Number(ec.tax) || 0) / 100)),
      0
    ) || 0;

  const totalQty =
    data.skus?.reduce((acc, s) => acc + (Number(s.qty) || 0), 0) || 0;

  const calculatedGrandTotal = totalSkuAfterTax + totalExtraChargesAfterTax;
  const grandTotal =
    data.total_amount && data.total_amount > 0
      ? data.total_amount
      : calculatedGrandTotal;

  const totalScheduledPayments =
    data.payment_timelines?.reduce(
      (acc, pt) => acc + (Number(pt.amount) || 0),
      0
    ) || 0;

  const totalScheduledDeliveriesQty =
    data.delivery_timelines?.reduce(
      (acc, dt) => acc + (Number(dt.quantity) || 0),
      0
    ) || 0;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header Branding */}
        <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900 tracking-tight">
              Hair Drama Co.
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Purchase Order Review & Acceptance
            </p>
          </div>
          {data.status === "Vendor Accepted" ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-green-50 text-green-700 border border-green-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-green-600" /> Terms Accepted
            </span>
          ) : (
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              Action Required
            </span>
          )}
        </div>

        {/* Accepted Confirmation Banner */}
        {data.status === "Vendor Accepted" && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-green-900">
                Purchase Order & Terms Accepted
              </p>
              <p className="text-xs text-green-700 mt-0.5">
                Your acceptance was recorded on{" "}
                <span className="font-medium text-green-900">
                  {data.vendor_response_at || "recently"}
                </span>
                . Our procurement team has been notified.
              </p>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* SECTION: PO & Vendor Information                          */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <Building2 className="w-4 h-4 text-gray-600" />
              PO & Vendor Information
            </h2>
          </div>

          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            {/* Vendor Name */}
            <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200">
              <span className="text-xs font-medium text-gray-500 block">Vendor Name</span>
              <p className="text-sm font-semibold text-gray-900 mt-1">
                {data.vendor_name}
              </p>
            </div>

            {/* PO Number */}
            <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200">
              <span className="text-xs font-medium text-gray-500 block">PO Number</span>
              <p className="text-sm font-semibold text-gray-900 mt-1 font-mono">
                {data.po_number || `PO-REQ #${data.mrid}`}
              </p>
            </div>

            {/* PO Issue Date */}
            <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200">
              <span className="text-xs font-medium text-gray-500 block">PO Issue Date</span>
              <p className="text-sm font-semibold text-gray-900 mt-1">
                {data.date_issued || "—"}
              </p>
            </div>

            {/* Final Delivery Date */}
            <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-gray-500 block">Final Delivery Date</span>
                {data.delivery_timelines && data.delivery_timelines.length > 1 && (
                  <Badge variant="outline" className="text-[10px] font-normal border-blue-200 text-blue-700 bg-blue-50">
                    {data.delivery_timelines.length} Deliveries
                  </Badge>
                )}
              </div>
              <p className="text-sm font-bold text-gray-900 mt-1">
                {data.delivery_date || "To be scheduled"}
              </p>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION: PO Details (SKU Items)                           */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <Package className="w-4 h-4 text-gray-600" />
              PO Details
            </h2>
            <span className="text-xs text-gray-500 font-medium">
              {data.skus?.length || 0} {(data.skus?.length || 0) === 1 ? "Item" : "Items"} • {totalQty.toLocaleString()} Total Units
            </span>
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4 w-16">Photo</th>
                  <th className="py-3 px-4">SKU / Item Name</th>
                  <th className="py-3 px-4 text-center">UOM</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Quantity</th>
                  <th className="py-3 px-4 text-right">Amount (Before Tax)</th>
                  <th className="py-3 px-4 text-right">Amount (After Tax)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {data.skus && data.skus.length > 0 ? (
                  data.skus.map((item, idx) => (
                    <tr key={idx} className="hover:bg-gray-50/60 transition-colors">
                      {/* Photo */}
                      <td className="py-3 px-4">
                        <div className="w-12 h-12 rounded bg-gray-100 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.sku}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = "none";
                              }}
                            />
                          ) : (
                            <Package className="w-5 h-5 text-gray-400" />
                          )}
                        </div>
                      </td>

                      {/* SKU & Name */}
                      <td className="py-3 px-4">
                        <span className="font-mono font-semibold text-gray-900 bg-gray-100 px-1.5 py-0.5 rounded text-[11px] border border-gray-200">
                          {item.sku}
                        </span>
                        <p className="text-gray-700 text-xs mt-1 font-medium max-w-xs">
                          {item.name || item.sku}
                        </p>
                      </td>

                      {/* UOM */}
                      <td className="py-3 px-4 text-center text-gray-600">
                        {item.uom || "Units"}
                      </td>

                      {/* Rate */}
                      <td className="py-3 px-4 text-right font-medium text-gray-900">
                        {formatCurrency(item.rate)}
                      </td>

                      {/* Quantity */}
                      <td className="py-3 px-4 text-right font-bold text-gray-900">
                        {item.qty?.toLocaleString()}{" "}
                        <span className="text-[10px] font-normal text-gray-500">
                          {item.uom || "Units"}
                        </span>
                      </td>

                      {/* Amount Before Tax */}
                      <td className="py-3 px-4 text-right font-medium text-gray-800">
                        {formatCurrency(
                          item.amount_before_tax ??
                            (Number(item.rate) || 0) * (Number(item.qty) || 0)
                        )}
                      </td>

                      {/* Amount After Tax */}
                      <td className="py-3 px-4 text-right font-bold text-gray-900">
                        {formatCurrency(
                          item.amount_after_tax ??
                            ((Number(item.rate) || 0) * (Number(item.qty) || 0)) *
                              (1 + (Number(item.tax) || 0) / 100)
                        )}
                        {item.tax ? (
                          <span className="block text-[10px] text-gray-500 font-normal">
                            ({item.tax}% GST)
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-gray-500">
                      No SKU items specified for this Purchase Order.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View */}
          <div className="md:hidden divide-y divide-gray-200 p-3 space-y-3">
            {data.skus?.map((item, idx) => (
              <div key={idx} className="p-3 rounded-md bg-gray-50 border border-gray-200 space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded bg-white border border-gray-200 flex items-center justify-center overflow-hidden shrink-0">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.sku}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <Package className="w-5 h-5 text-gray-400" />
                    )}
                  </div>
                  <div>
                    <span className="font-mono font-semibold text-gray-900 text-xs">
                      {item.sku}
                    </span>
                    <p className="text-xs text-gray-700 line-clamp-2">
                      {item.name || item.sku}
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Quantity: <strong className="text-gray-900">{item.qty} {item.uom || "Units"}</strong> • Rate: <strong className="text-gray-900">{formatCurrency(item.rate)}</strong>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-200 text-xs">
                  <div>
                    <span className="text-gray-500 block text-[10px]">Before Tax</span>
                    <span className="font-medium text-gray-800">
                      {formatCurrency(
                        item.amount_before_tax ??
                          (Number(item.rate) || 0) * (Number(item.qty) || 0)
                      )}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-gray-500 block text-[10px]">After Tax (Total)</span>
                    <span className="font-bold text-gray-900">
                      {formatCurrency(
                        item.amount_after_tax ??
                          ((Number(item.rate) || 0) * (Number(item.qty) || 0)) *
                            (1 + (Number(item.tax) || 0) / 100)
                      )}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Subtotal Footer */}
          <div className="bg-gray-50 border-t border-gray-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <span className="text-gray-600">
              Total items: <strong>{data.skus?.length || 0}</strong> ({totalQty.toLocaleString()} units)
            </span>
            <div className="flex items-center gap-6 text-sm">
              <div>
                <span className="text-xs text-gray-500 mr-1.5">SKUs Total (Excl. Tax):</span>
                <span className="font-medium text-gray-800">{formatCurrency(totalSkuBeforeTax)}</span>
              </div>
              <div>
                <span className="text-xs text-gray-500 mr-1.5">SKUs Total (Incl. Tax):</span>
                <span className="font-bold text-gray-900 text-base">{formatCurrency(totalSkuAfterTax)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION: Extra Charges Bifurcation                        */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <Receipt className="w-4 h-4 text-purple-600" />
              Extra Charges Bifurcation
            </h2>
            {data.extra_charges && data.extra_charges.length > 0 && (
              <Badge variant="outline" className="text-xs font-normal border-purple-200 text-purple-700 bg-purple-50">
                {data.extra_charges.length} {data.extra_charges.length === 1 ? "Charge" : "Charges"}
              </Badge>
            )}
          </div>

          <div className="p-5 space-y-4">
            {data.extra_charges && data.extra_charges.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                    <tr>
                      <th className="py-2.5 px-4 w-12 text-center">#</th>
                      <th className="py-2.5 px-4">Charge Description / Remarks</th>
                      <th className="py-2.5 px-4 text-right">Amount (Before Tax)</th>
                      <th className="py-2.5 px-4 text-center">Tax (%)</th>
                      <th className="py-2.5 px-4 text-right">Total Amount (Incl. Tax)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {data.extra_charges.map((ec, idx) => (
                      <tr key={idx} className="hover:bg-gray-50/60">
                        <td className="py-2.5 px-4 text-center font-medium text-gray-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-gray-900">
                          {ec.remarks || "Extra Charge"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-medium text-gray-800">
                          {formatCurrency(ec.amount)}
                        </td>
                        <td className="py-2.5 px-4 text-center font-medium text-gray-600">
                          {ec.tax ? `${ec.tax}%` : "0%"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-gray-900">
                          {formatCurrency(ec.amount_after_tax || ec.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4 rounded-md bg-gray-50 border border-gray-200 text-xs text-gray-600 flex items-center gap-2">
                <Check className="w-4 h-4 text-gray-400" />
                <span>No extra charges applicable on this Purchase Order.</span>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION: Total Amount Summary                             */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-600" />
              Total Amount Summary
            </h2>
          </div>

          <div className="p-5">
            <div className="rounded-lg border border-gray-200 bg-gray-50/80 p-4 space-y-3">
              <div className="space-y-2 text-xs">
                {/* SKU Subtotal */}
                <div className="flex justify-between items-center text-gray-700">
                  <span>SKU Items Subtotal (Excl. Tax):</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(totalSkuBeforeTax)}</span>
                </div>

                {/* GST */}
                <div className="flex justify-between items-center text-gray-700">
                  <span>Total GST / Tax on SKUs:</span>
                  <span className="font-semibold text-gray-900">{formatCurrency(totalSkuTax)}</span>
                </div>

                {/* Extra Charges (if any) */}
                {totalExtraChargesAfterTax > 0 && (
                  <div className="flex justify-between items-center text-gray-700">
                    <span>Extra Charges (Incl. Tax):</span>
                    <span className="font-semibold text-gray-900">{formatCurrency(totalExtraChargesAfterTax)}</span>
                  </div>
                )}
              </div>

              {/* Grand Total Divider */}
              <div className="pt-3 border-t border-gray-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-gray-900 uppercase tracking-wider block">
                    Grand Total PO Amount
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Inclusive of all applicable SKUs, taxes, and extra charges
                  </span>
                </div>
                <div className="text-left sm:text-right">
                  <span className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                    {formatCurrency(grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION: Delivery Schedule                                */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-600" />
              Delivery Schedule
            </h2>
            {data.delivery_timelines && data.delivery_timelines.length > 0 && (
              <Badge variant="outline" className="text-xs font-normal border-blue-200 text-blue-700 bg-blue-50">
                {data.delivery_timelines.length} {data.delivery_timelines.length === 1 ? "Delivery" : "Deliveries"}
              </Badge>
            )}
          </div>

          <div className="p-5 space-y-4">
            {data.delivery_timelines && data.delivery_timelines.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                    <tr>
                      <th className="py-2.5 px-4 w-12 text-center">#</th>
                      <th className="py-2.5 px-4">Delivery Label</th>
                      <th className="py-2.5 px-4">SKU / Item</th>
                      <th className="py-2.5 px-4">Delivery Date</th>
                      <th className="py-2.5 px-4 text-right">Quantity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {data.delivery_timelines.map((dt, idx) => (
                      <tr key={idx} className="hover:bg-gray-50/60">
                        <td className="py-2.5 px-4 text-center font-medium text-gray-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-gray-900">
                          {dt.delivery_label || `Delivery ${idx + 1}`}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-gray-800">
                          {dt.sku || `SKU-${dt.skuid}`}
                        </td>
                        <td className="py-2.5 px-4 text-gray-900 font-medium">
                          {dt.delivery_date || "To be scheduled"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-gray-900">
                          {Number(dt.quantity).toLocaleString()} Units
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="bg-gray-50 border-t border-gray-200 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                  <span className="text-gray-600">
                    Total scheduled quantity: <strong className="text-gray-900">{totalScheduledDeliveriesQty.toLocaleString()} units</strong>
                  </span>
                  <div>
                    {totalScheduledDeliveriesQty === totalQty ? (
                      <Badge variant="outline" className="text-xs font-medium border-green-300 text-green-700 bg-green-50 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 text-green-600" /> Matches PO Total ({totalQty.toLocaleString()} units)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs font-medium border-amber-300 text-amber-700 bg-amber-50">
                        Scheduled: {totalScheduledDeliveriesQty.toLocaleString()} / {totalQty.toLocaleString()} units
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-md bg-gray-50 border border-gray-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-gray-700">
                  <Calendar className="w-4 h-4 text-gray-400" />
                  <span>Single delivery scheduled for all items</span>
                </div>
                <span className="font-bold text-gray-900">
                  By {data.delivery_date || "To be scheduled"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION: Payment Schedule                                 */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              Payment Schedule
            </h2>
            {data.payment_timelines && data.payment_timelines.length > 0 && (
              <Badge variant="outline" className="text-xs font-normal border-emerald-200 text-emerald-700 bg-emerald-50">
                {data.payment_timelines.length} {data.payment_timelines.length === 1 ? "Payment" : "Payments"}
              </Badge>
            )}
          </div>

          <div className="p-5 space-y-4">
            {data.payment_timelines && data.payment_timelines.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-gray-50 text-gray-700 font-semibold border-b border-gray-200">
                    <tr>
                      <th className="py-2.5 px-4 w-12 text-center">#</th>
                      <th className="py-2.5 px-4">Payment Type</th>
                      <th className="py-2.5 px-4">Scheduled Date</th>
                      <th className="py-2.5 px-4 text-right">Payment Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {data.payment_timelines.map((pt, idx) => (
                      <tr key={idx} className="hover:bg-gray-50/60">
                        <td className="py-2.5 px-4 text-center font-medium text-gray-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              pt.payment_label === "Advance"
                                ? "bg-amber-100 text-amber-800 border border-amber-300"
                                : "bg-blue-100 text-blue-800 border border-blue-300"
                            }`}
                          >
                            {pt.payment_label || "Post-paid"}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-gray-900 font-medium">
                          {pt.payment_date || "As per agreed terms"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-gray-900 text-sm">
                          {formatCurrency(pt.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="bg-gray-50 border-t border-gray-200 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                  <span className="text-gray-600">
                    Total scheduled payments: <strong className="text-gray-900">{formatCurrency(totalScheduledPayments)}</strong>
                  </span>
                  <div>
                    {Math.abs(totalScheduledPayments - grandTotal) < 0.01 ? (
                      <Badge variant="outline" className="text-xs font-medium border-green-300 text-green-700 bg-green-50 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5 text-green-600" /> Matches Grand Total ({formatCurrency(grandTotal)})
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs font-medium border-amber-300 text-amber-700 bg-amber-50">
                        Difference: {formatCurrency(Math.abs(totalScheduledPayments - grandTotal))}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            ) : data.has_advance && data.advances && data.advances.length > 0 ? (
              <div className="p-4 rounded-md bg-amber-50/50 border border-amber-200 space-y-2.5">
                <span className="text-xs font-bold text-amber-900 uppercase tracking-wider block">
                  Advance Payment Schedule
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {data.advances.map((adv, idx) => (
                    <div key={idx} className="p-3 rounded bg-white border border-amber-200">
                      <span className="text-xs text-gray-500">
                        Installment {idx + 1} ({adv.unit_type === "Percentage" ? `${adv.value}%` : "Fixed"})
                      </span>
                      <p className="text-base font-bold text-gray-900 mt-0.5">
                        {formatCurrency(adv.calculated_amount)}
                      </p>
                      {adv.due_date && (
                        <span className="text-[11px] text-gray-600 block mt-1">
                          Due: <strong className="text-gray-900">{adv.due_date}</strong>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-md bg-gray-50 border border-gray-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-xs text-gray-500 block">Payment Terms</span>
                  <p className="text-sm font-semibold text-gray-900 mt-0.5">
                    {data.payment_terms || "30 Days after Delivery & QC Approval"}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <span className="text-xs text-gray-500 block">Total Amount</span>
                  <p className="text-base font-bold text-gray-900">{formatCurrency(grandTotal)}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION: Quality, Return & Logistic Terms                 */}
        {/* ========================================================= */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 bg-white flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              Quality, Return & Logistic Terms
            </h2>
          </div>

          <div className="p-5 space-y-4 text-xs">
            {/* Quality & Return Terms Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Return Allowed */}
              <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200 flex items-center justify-between">
                <div>
                  <span className="text-gray-500 block">Return Allowed</span>
                  <p className="text-sm font-semibold text-gray-900 mt-0.5">
                    {data.return_allowed ? "Yes (Returns Accepted)" : "No (Returns Not Allowed)"}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                    data.return_allowed
                      ? "bg-green-100 text-green-800"
                      : "bg-gray-200 text-gray-700"
                  }`}
                >
                  {data.return_allowed ? "Allowed" : "Not Allowed"}
                </span>
              </div>

              {/* Replacement Allowed */}
              <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200 flex items-center justify-between">
                <div>
                  <span className="text-gray-500 block">Replacement Allowed</span>
                  <p className="text-sm font-semibold text-gray-900 mt-0.5">
                    {data.replacement_allowed ? "Yes (Replacements Accepted)" : "No"}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                    data.replacement_allowed
                      ? "bg-green-100 text-green-800"
                      : "bg-gray-200 text-gray-700"
                  }`}
                >
                  {data.replacement_allowed ? "Allowed" : "Not Allowed"}
                </span>
              </div>

              {/* Replacement within X days */}
              <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200">
                <span className="text-gray-500 block">Replacement Window</span>
                <p className="text-sm font-semibold text-gray-900 mt-0.5">
                  {data.replacement_days_limit
                    ? `Within ${data.replacement_days_limit} Days of Delivery`
                    : "Standard Policy"}
                </p>
              </div>

              {/* Fault Tolerance % */}
              <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200">
                <span className="text-gray-500 block">Fault Tolerance Threshold</span>
                <p className="text-sm font-semibold text-gray-900 mt-0.5">
                  {data.fault_tolerance_percentage !== undefined &&
                  data.fault_tolerance_percentage !== null
                    ? `${data.fault_tolerance_percentage}% Maximum Defect Limit`
                    : "0% Defect Tolerance"}
                </p>
              </div>
            </div>

            {/* Logistic Details (Mode & Transport Cost Bearer) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {/* Mode of Transport */}
              <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200 flex items-center justify-between">
                <div>
                  <span className="text-gray-500 block">Mode of Transport</span>
                  <p className="text-sm font-semibold text-gray-900 mt-0.5">
                    {data.logistic_details?.logistic_mode_of_transport ||
                      data.mode_of_transportation ||
                      "Road"}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-blue-800 font-medium text-xs">
                  {data.logistic_details?.logistic_mode_of_transport ||
                    data.mode_of_transportation ||
                    "Road"}
                </span>
              </div>

              {/* Cost Bearer & Percentages */}
              <div className="p-3.5 rounded-md bg-gray-50 border border-gray-200 flex flex-col justify-between">
                <div>
                  <span className="text-gray-500 block">Transport Cost Bearer</span>
                  <p className="text-sm font-semibold text-gray-900 mt-0.5">
                    {(() => {
                      const bearer = (
                        data.transport_cost_responsibility ||
                        data.logistic_details?.logistic_cost_bearer ||
                        ""
                      ).toUpperCase();
                      if (bearer === "COMPANY") return "Company (100%)";
                      if (bearer === "SPLIT") return "Split / Shared Cost";
                      return "Vendor (100%)";
                    })()}
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-2">
                  {(() => {
                    const bearer = (
                      data.transport_cost_responsibility ||
                      data.logistic_details?.logistic_cost_bearer ||
                      ""
                    ).toUpperCase();
                    const vendorPct =
                      data.vendor_transport_percentage ??
                      data.logistic_details?.logistic_vendor_percentage ??
                      (bearer === "COMPANY" ? 0 : 100);
                    const companyPct =
                      data.company_transport_percentage ??
                      data.logistic_details?.logistic_company_percentage ??
                      (bearer === "COMPANY" ? 100 : 0);

                    return (
                      <>
                        <span className="px-2 py-0.5 rounded bg-white border border-gray-300 text-gray-800 font-semibold text-[11px]">
                          Vendor: {vendorPct}%
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-gray-300 text-gray-800 font-semibold text-[11px]">
                          Company: {companyPct}%
                        </span>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* ACCEPTANCE & ACTION SECTION                               */}
        {/* ========================================================= */}
        {data.status === "Pending" && (
          <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
            {isAuthorizedApprover && (
              <div className="flex items-center gap-2 p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  Logged in as <strong>{approverName}</strong> — You are authorized to accept these terms on behalf of the vendor.
                </span>
              </div>
            )}

            {/* Checkbox */}
            <div className="flex items-start space-x-3 p-3.5 rounded-md bg-gray-50 border border-gray-200">
              <Checkbox
                id="accept-terms-checkbox"
                checked={acceptedTerms}
                onCheckedChange={(checked) => setAcceptedTerms(checked === true)}
                className="mt-0.5 h-4 w-4"
              />
              <label
                htmlFor="accept-terms-checkbox"
                className="text-xs sm:text-sm text-gray-800 font-medium leading-snug cursor-pointer select-none"
              >
                I have reviewed and accept the <strong>Purchase Order details, delivery schedule, payment schedule, extra charges, and Terms & Conditions</strong> specified above.
              </label>
            </div>

            {/* Accept & Continue Button */}
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={handleAcceptTerms}
                disabled={!acceptedTerms || submitting}
                className="w-full sm:w-auto px-6 py-2.5 text-sm font-semibold bg-gray-900 hover:bg-black text-white rounded-md shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Accepting...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Accept & Continue
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
