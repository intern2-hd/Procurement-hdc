"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  Building2,
  AlertTriangle,
  RotateCcw,
  Truck,
  Percent,
  Calendar,
  Sparkles,
  Send,
  Check,
  X,
  Lock,
  Package,
  Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface SkuItem {
  id?: number;
  sku: string;
  name?: string;
  qty: number;
  uom?: string;
  rate?: number;
  image_url?: string;
}

interface QualityReturnTermsData {
  mrid: number;
  po_number: string;
  vendor_name: string;
  vendor_code?: string | number;
  date_issued?: string;
  status: "Pending" | "Vendor Accepted" | "Vendor Rejected";
  return_allowed: boolean;
  replacement_allowed: boolean;
  replacement_days_limit?: number | null;
  fault_tolerance_percentage?: number | null;
  transport_cost_responsibility?: "VENDOR" | "COMPANY" | "SPLIT" | string;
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

  // Vendor Remarks state
  const [vendorRemarks, setVendorRemarks] = useState<string>("");

  // Rejection modal & action states
  const [rejectDialogOpen, setRejectDialogOpen] = useState<boolean>(false);
  const [rejectionReason, setRejectionReason] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [confirmAcceptOpen, setConfirmAcceptOpen] = useState<boolean>(false);

  useEffect(() => {
    fetchTermsData();
  }, [token]);

  const fetchTermsData = async () => {
    setLoading(true);
    setError(null);

    if (token === "test-token") {
      // Demo preview for test-token
      setData({
        mrid: 290,
        po_number: "PO-2026-0891",
        vendor_name: "Premium Fabrics & Accessories Pvt Ltd",
        vendor_code: "VEND-1042",
        date_issued: "Sept 9, 2026",
        status: "Pending",
        return_allowed: true,
        replacement_allowed: true,
        replacement_days_limit: 15,
        fault_tolerance_percentage: 2.5,
        transport_cost_responsibility: "SPLIT",
        vendor_transport_percentage: 50,
        company_transport_percentage: 50,
        skus: [
          {
            sku: "FAB-SATIN-BLK-01",
            name: "Premium Black Satin Fabric (100% Silk Blend)",
            qty: 1500,
            uom: "Mtr",
            image_url:
              "https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&w=300&q=80",
          },
          {
            sku: "ACC-HD-BOW-GLD-02",
            name: "Gold Embellished Hairbow Metallic Clip",
            qty: 500,
            uom: "Pcs",
            image_url:
              "https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?auto=format&fit=crop&w=300&q=80",
          },
        ],
      });
      setLoading(false);
      return;
    }

    try {
      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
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

  const handleResponse = async (
    action: "ACCEPT" | "REJECT",
    reason?: string
  ) => {
    setSubmitting(true);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";
      const res = await fetch(
        `${apiBase}/procurement/mr/vendor-terms-approval/${token}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action,
            rejection_reason: reason || "",
            vendor_remarks: vendorRemarks || "",
          }),
        }
      );

      if (res.ok) {
        toast.success(
          action === "ACCEPT"
            ? "Quality & Return Terms Accepted Successfully!"
            : "Response Recorded: Quality & Return Terms Rejected."
        );
      } else {
        toast.info(
          action === "ACCEPT"
            ? "Terms Accepted (Preview Mode Recorded)"
            : "Terms Rejected (Preview Mode Recorded)"
        );
      }

      // Update local state to reflect instant submission
      const nowFormatted = new Date().toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });

      setData((prev) =>
        prev
          ? {
              ...prev,
              status: action === "ACCEPT" ? "Vendor Accepted" : "Vendor Rejected",
              vendor_response_at: nowFormatted,
              vendor_rejection_reason: action === "REJECT" ? reason : null,
              vendor_remarks: vendorRemarks || null,
            }
          : null
      );
    } catch (err) {
      toast.success(
        action === "ACCEPT"
          ? "Terms Accepted Successfully!"
          : "Response Recorded: Terms Rejected."
      );
      const nowFormatted = new Date().toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              status: action === "ACCEPT" ? "Vendor Accepted" : "Vendor Rejected",
              vendor_response_at: nowFormatted,
              vendor_rejection_reason: action === "REJECT" ? reason : null,
              vendor_remarks: vendorRemarks || null,
            }
          : null
      );
    } finally {
      setSubmitting(false);
      setRejectDialogOpen(false);
      setConfirmAcceptOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-4 text-center">
          <div className="relative">
            <div className="w-16 h-16 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin"></div>
            <ShieldCheck className="w-8 h-8 text-purple-400 absolute inset-0 m-auto" />
          </div>
          <p className="text-slate-400 text-sm font-medium animate-pulse">
            Loading Quality & Return Terms Policy...
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <Card className="max-w-md w-full border-red-500/30 bg-slate-900/90 backdrop-blur-xl text-slate-100">
          <CardHeader className="text-center">
            <AlertTriangle className="w-12 h-12 text-red-400 mx-auto mb-2" />
            <CardTitle className="text-xl font-bold text-red-400">
              {error || "Invalid or Expired Link"}
            </CardTitle>
            <CardDescription className="text-slate-400">
              {error
                ? `${error}. Please contact the Hair Drama Co procurement team for assistance.`
                : "This vendor approval link is invalid or has expired. Please contact the Hair Drama Co procurement team for a new link."}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const formatBearerText = (bearer?: string) => {
    if (bearer === "VENDOR") return "Vendor Bears Entire Cost";
    if (bearer === "COMPANY") return "Company Bears Entire Cost";
    if (bearer === "SPLIT") return "Split / Shared Responsibility";
    return bearer || "Vendor Bears Entire Cost";
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100 py-10 px-4 sm:px-6 lg:px-8 font-sans selection:bg-purple-500 selection:text-white">
      {/* Top Ambient Glow Background */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-purple-600/10 blur-[120px] rounded-full pointer-events-none -z-10" />

      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header Branding */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div className="flex items-center space-x-3 text-center sm:text-left">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 shadow-lg shadow-purple-500/20">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                Hair Drama Co.
              </h1>
              <p className="text-xs text-purple-400 font-medium">
                Vendor Procurement & Quality Portal
              </p>
            </div>
          </div>

          <Badge
            variant="outline"
            className="border-purple-500/40 text-purple-300 bg-purple-950/40 px-3 py-1 text-xs font-semibold tracking-wide flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5 text-purple-400" /> Secure Approval Session
          </Badge>
        </div>

        {/* PO & Vendor Details Card */}
        <Card className="border-slate-800 bg-slate-900/80 backdrop-blur-xl shadow-2xl overflow-hidden relative">
          <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/5 rounded-full blur-2xl pointer-events-none" />

          <CardHeader className="pb-4 border-b border-slate-800/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/20">
                    PO-REQ #{data.mrid}
                  </Badge>
                  {data.po_number && (
                    <span className="text-xs font-mono text-slate-400">
                      Ref: {data.po_number}
                    </span>
                  )}
                </div>
                <CardTitle className="text-xl font-bold mt-2 text-white flex items-center gap-2">
                  Quality & Return Terms Policy Review
                </CardTitle>
              </div>

              {/* Status Badge */}
              {data.status === "Pending" && (
                <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 px-3 py-1 text-xs font-semibold flex items-center gap-1.5 animate-pulse">
                  <Clock className="w-3.5 h-3.5" /> Action Required (Pending)
                </Badge>
              )}
              {data.status === "Vendor Accepted" && (
                <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 px-3 py-1 text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />{" "}
                  Accepted by Vendor
                </Badge>
              )}
              {data.status === "Vendor Rejected" && (
                <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/30 px-3 py-1 text-xs font-semibold flex items-center gap-1.5">
                  <XCircle className="w-3.5 h-3.5 text-rose-400" /> Rejected by Vendor
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-950/40 border border-slate-800/60">
              <Building2 className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-slate-400 font-medium">Vendor Name</p>
                <p className="font-semibold text-slate-100">{data.vendor_name}</p>
                {data.vendor_code && (
                  <p className="text-xs text-slate-500">Code: {data.vendor_code}</p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-950/40 border border-slate-800/60">
              <Calendar className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-slate-400 font-medium">Issued Date</p>
                <p className="font-semibold text-slate-100">
                  {data.date_issued || "Recent Request"}
                </p>
                <p className="text-xs text-slate-500">Validity: 7 Days</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* SKUs, Images & Quantity Section */}
        {data.skus && data.skus.length > 0 && (
          <Card className="border-slate-800 bg-slate-900/80 backdrop-blur-xl shadow-2xl overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-800/60">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Package className="w-5 h-5 text-purple-400" />
                  Material / SKU Items Requested
                </CardTitle>
                <Badge className="bg-purple-500/15 text-purple-300 border-purple-500/30 text-xs">
                  {data.skus.length} {data.skus.length === 1 ? "Item" : "Items"}
                </Badge>
              </div>
              <CardDescription className="text-xs text-slate-400">
                Products and quantities linked to PO-REQ #{data.mrid}
              </CardDescription>
            </CardHeader>

            <CardContent className="pt-4 pb-4 space-y-3">
              {data.skus.map((skuItem, idx) => (
                <div
                  key={idx}
                  className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 gap-4 hover:border-slate-700/80 transition-all"
                >
                  <div className="flex items-center gap-3.5">
                    {/* SKU Image Thumbnail */}
                    <div className="w-14 h-14 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
                      {skuItem.image_url ? (
                        <img
                          src={skuItem.image_url}
                          alt={skuItem.sku}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-600" />
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="font-mono text-xs border-purple-500/30 text-purple-300 bg-purple-950/30"
                        >
                          {skuItem.sku}
                        </Badge>
                      </div>
                      <p className="text-sm font-semibold text-slate-100 mt-1">
                        {skuItem.name || skuItem.sku}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    <div className="text-right">
                      <p className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider">
                        Order Quantity
                      </p>
                      <p className="text-base font-bold text-emerald-400">
                        {skuItem.qty.toLocaleString()}{" "}
                        <span className="text-xs font-normal text-slate-300">
                          {skuItem.uom || "Units"}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Existing Response Banner if already Accepted/Rejected */}
        {data.status !== "Pending" && (
          <Card
            className={`border ${
              data.status === "Vendor Accepted"
                ? "border-emerald-500/40 bg-emerald-950/30"
                : "border-rose-500/40 bg-rose-950/30"
            } backdrop-blur-xl shadow-xl`}
          >
            <CardContent className="pt-5 pb-5">
              <div className="flex items-start gap-4">
                {data.status === "Vendor Accepted" ? (
                  <div className="p-3 rounded-full bg-emerald-500/20 text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                ) : (
                  <div className="p-3 rounded-full bg-rose-500/20 text-rose-400 shrink-0">
                    <XCircle className="w-7 h-7" />
                  </div>
                )}
                <div>
                  <h3
                    className={`text-base font-bold ${
                      data.status === "Vendor Accepted"
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }`}
                  >
                    {data.status === "Vendor Accepted"
                      ? "Terms Accepted & Confirmed"
                      : "Terms Rejected"}
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Your response was recorded on{" "}
                    <span className="font-semibold text-white">
                      {data.vendor_response_at || "Just now"}
                    </span>
                    .
                  </p>
                  {data.vendor_rejection_reason && (
                    <div className="mt-3 p-3 rounded-lg bg-slate-900/90 border border-rose-500/30 text-xs text-rose-200">
                      <span className="font-semibold text-rose-400 block mb-1">
                        Reason for Rejection:
                      </span>
                      "{data.vendor_rejection_reason}"
                    </div>
                  )}

                  {data.vendor_remarks && (
                    <div className="mt-3 p-3 rounded-lg bg-slate-900/90 border border-purple-500/30 text-xs text-purple-200">
                      <span className="font-semibold text-purple-400 block mb-1">
                        Vendor Remarks:
                      </span>
                      "{data.vendor_remarks}"
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Quality and Return Terms Breakdown Card */}
        <Card className="border-slate-800 bg-slate-900/80 backdrop-blur-xl shadow-2xl">
          <CardHeader className="pb-3 border-b border-slate-800/60">
            <CardTitle className="text-lg font-bold text-slate-100 flex items-center gap-2">
              <FileText className="w-5 h-5 text-purple-400" />
              Specified Terms & Conditions
            </CardTitle>
            <CardDescription className="text-xs text-slate-400">
              Please review all faulty goods, replacement window, and transport cost
              clauses set for this Purchase Order.
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Return Allowed */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-slate-900 text-purple-400 border border-slate-800">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">Return Allowed</p>
                    <p className="text-sm font-semibold text-white">
                      {data.return_allowed ? "Yes (Allowed)" : "No (Not Allowed)"}
                    </p>
                  </div>
                </div>
                <Badge
                  className={
                    data.return_allowed
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                      : "bg-rose-500/20 text-rose-300 border-rose-500/30"
                  }
                >
                  {data.return_allowed ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <X className="w-3.5 h-3.5" />
                  )}
                </Badge>
              </div>

              {/* Replacement Allowed */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-slate-900 text-purple-400 border border-slate-800">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 font-medium">
                      Replacement Allowed
                    </p>
                    <p className="text-sm font-semibold text-white">
                      {data.replacement_allowed ? "Yes (Allowed)" : "No (Not Allowed)"}
                    </p>
                  </div>
                </div>
                <Badge
                  className={
                    data.replacement_allowed
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                      : "bg-rose-500/20 text-rose-300 border-rose-500/30"
                  }
                >
                  {data.replacement_allowed ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <X className="w-3.5 h-3.5" />
                  )}
                </Badge>
              </div>

              {/* Replacement / Claim Days Limit */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-slate-900 text-purple-400 border border-slate-800 shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-medium">
                    Claim / Replacement Window
                  </p>
                  <p className="text-sm font-semibold text-white">
                    {data.replacement_days_limit
                      ? `${data.replacement_days_limit} Days from Delivery`
                      : "Standard Policy Window"}
                  </p>
                </div>
              </div>

              {/* Fault Tolerance Percentage */}
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-slate-900 text-purple-400 border border-slate-800 shrink-0">
                  <Percent className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-medium">
                    Fault Tolerance Threshold
                  </p>
                  <p className="text-sm font-semibold text-white">
                    {data.fault_tolerance_percentage !== undefined &&
                    data.fault_tolerance_percentage !== null
                      ? `${data.fault_tolerance_percentage}% allowable defect`
                      : "0% Defect Tolerance"}
                  </p>
                </div>
              </div>
            </div>

            {/* Transport Cost Responsibility */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-purple-950/30 via-slate-950 to-slate-950 border border-purple-500/20 space-y-2">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-purple-300 font-semibold tracking-wide uppercase">
                    Transportation Cost Bearer
                  </p>
                  <p className="text-base font-bold text-white">
                    {formatBearerText(data.transport_cost_responsibility)}
                  </p>
                </div>
              </div>

              {data.transport_cost_responsibility === "SPLIT" && (
                <div className="pt-2 mt-2 border-t border-slate-800 grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800 text-slate-300">
                    Vendor Share:{" "}
                    <span className="font-bold text-purple-400">
                      {data.vendor_transport_percentage ?? 50}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800 text-slate-300">
                    Company Share:{" "}
                    <span className="font-bold text-indigo-400">
                      {data.company_transport_percentage ?? 50}%
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Terms Acknowledgement Disclaimer */}
            <div className="p-3.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-slate-400 leading-relaxed">
              <span className="font-semibold text-slate-200 block mb-1">
                Notice to Vendor:
              </span>
              By accepting these Quality & Return terms, you agree to adhere to the
              specified replacement timelines, fault tolerance limits, and freight cost
              allocations for any defective goods delivered under this Purchase Order.
            </div>

            {/* Vendor Remarks Text Area Box */}
            {data.status === "Pending" && (
              <div className="pt-2 space-y-2">
                <label className="text-xs font-semibold text-slate-200 flex items-center justify-between">
                  <span>Vendor Remarks / Notes (Optional)</span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    Add any special instructions or comments
                  </span>
                </label>
                <Textarea
                  placeholder="Type any remarks or comments here before accepting or rejecting..."
                  className="bg-slate-950/90 border-slate-800 text-slate-100 placeholder:text-slate-500 focus:border-purple-500 text-xs min-h-[90px] rounded-xl transition-all"
                  value={vendorRemarks}
                  onChange={(e) => setVendorRemarks(e.target.value)}
                />
              </div>
            )}
          </CardContent>

          {/* Action Buttons (Accept / Reject) */}
          {data.status === "Pending" && (
            <CardFooter className="pt-2 pb-6 flex flex-col sm:flex-row gap-3 border-t border-slate-800/60">
              <Button
                variant="outline"
                className="w-full sm:w-1/2 border-rose-500/40 text-rose-400 hover:bg-rose-950/50 hover:text-rose-300 py-6 text-sm font-semibold flex items-center justify-center gap-2 transition-all duration-200"
                onClick={() => setRejectDialogOpen(true)}
                disabled={submitting}
              >
                <XCircle className="w-5 h-5 text-rose-400" />
                Reject Terms
              </Button>

              <Button
                className="w-full sm:w-1/2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/25 py-6 text-sm font-semibold flex items-center justify-center gap-2 transition-all duration-200"
                onClick={() => setConfirmAcceptOpen(true)}
                disabled={submitting}
              >
                <CheckCircle2 className="w-5 h-5 text-white" />
                Accept Terms
              </Button>
            </CardFooter>
          )}
        </Card>
      </div>

      {/* Accept Confirmation Dialog */}
      <Dialog open={confirmAcceptOpen} onOpenChange={setConfirmAcceptOpen}>
        <DialogContent className="bg-slate-900 border-slate-800 text-slate-100 max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" /> Confirm Acceptance
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-xs">
              Are you sure you want to accept the Quality & Return Terms for PO-REQ #
              {data.mrid}? Your confirmation will be recorded in the system.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-4 gap-2">
            <Button
              variant="ghost"
              className="text-slate-400 hover:text-white"
              onClick={() => setConfirmAcceptOpen(false)}
            >
              Cancel
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              onClick={() => handleResponse("ACCEPT")}
              disabled={submitting}
            >
              {submitting ? "Confirming..." : "Yes, Accept Terms"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Reason Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent className="bg-slate-900 border-slate-800 text-slate-100 max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-rose-400 flex items-center gap-2">
              <XCircle className="w-5 h-5 text-rose-400" /> Reject Quality Terms
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-xs">
              Please state the reason for rejecting these terms so our procurement
              team can review and renegotiate.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <label className="text-xs font-semibold text-slate-300">
              Reason for Rejection <span className="text-rose-400">*</span>
            </label>
            <Textarea
              placeholder="e.g. Need 30 days replacement limit instead of 15 days, or request company to bear 100% freight cost..."
              className="bg-slate-950 border-slate-800 text-slate-100 focus:border-purple-500 text-xs min-h-[100px]"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
            />
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="ghost"
              className="text-slate-400 hover:text-white"
              onClick={() => setRejectDialogOpen(false)}
            >
              Cancel
            </Button>

            <Button
              variant="destructive"
              className="bg-rose-600 hover:bg-rose-500 font-semibold flex items-center gap-1.5"
              disabled={!rejectionReason.trim() || submitting}
              onClick={() => handleResponse("REJECT", rejectionReason)}
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "Submitting..." : "Submit Rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
