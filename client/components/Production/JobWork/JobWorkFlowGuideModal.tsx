"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BookOpen,
  ArrowRight,
  Shield,
  FileCheck,
  Scissors,
  CheckCircle2,
  Mail,
  HelpCircle,
  Sparkles,
  Layers,
  Building2,
  Users,
  AlertTriangle,
  ArrowDown,
  CheckCircle,
} from "lucide-react";

interface JobWorkFlowGuideModalProps {
  triggerButton?: React.ReactNode;
}

export default function JobWorkFlowGuideModal({
  triggerButton,
}: JobWorkFlowGuideModalProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("timeline");

  const stages = [
    {
      step: 1,
      title: "Plan & BOM Creation",
      actor: "Production Team",
      actorRole: "Supervisor / Planner",
      icon: Layers,
      color: "from-blue-600 to-indigo-600",
      badgeColor: "bg-blue-100 text-blue-700 border-blue-200",
      description:
        "Select target Finished Goods / SFG SKUs, planned quantities, assigned subcontractor/vendor, unit rates, and delivery deadlines.",
      highlights: [
        "Select BOM components (fabric, trims, accessories) required per SKU",
        "Generates linked PR or connects to existing Job Work PR",
        "Generates PO with released status once approved",
      ],
    },
    {
      step: 2,
      title: "Raw Material Issue & Dispatch",
      actor: "Production Supervisor (Prahlad)",
      actorRole: "Material Dispatch",
      icon: Scissors,
      color: "from-amber-500 to-orange-600",
      badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
      description:
        "Issue raw materials to the vendor as per BOM calculations. Log extra issued quantities if required.",
      highlights: [
        "Enter Issued Qty (supports 0 if vendor supplies their own materials)",
        "Log Extra Issued Qty if additional fabric/trims are dispatched",
        "Record Tally Material Issue Voucher Number",
        "Click 'Final Issued' to freeze dispatch and enable production inward",
      ],
    },
    {
      step: 3,
      title: "Factory Gate Inward Entry",
      actor: "Security Guard",
      actorRole: "Gate Inward",
      icon: Shield,
      color: "from-emerald-600 to-teal-600",
      badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
      description:
        "When vendor arrives with finished goods or SFG parcels, guard creates the initial Gate Entry at factory gate.",
      highlights: [
        "Enters Vendor Name, Delivery Challan / Invoice No., and Date",
        "Records Box / Parcel count and vehicle details",
        "Generates unique Gate Entry No. (e.g. GI-A-2806)",
      ],
    },
    {
      step: 4,
      title: "Gate Verification & Invoice Upload",
      actor: "Inward Team (Abhishek)",
      actorRole: "Gate Bifurcation",
      icon: FileCheck,
      color: "from-violet-600 to-purple-600",
      badgeColor: "bg-violet-100 text-violet-800 border-violet-200",
      description:
        "Link Job Work PO, upload scanned invoice/challan, and complete physical invoice verification checklist.",
      highlights: [
        "Select Process Type: 'Job Work' & select Vendor + Job Work PO",
        "Upload scanned Delivery Challan / Invoice file",
        "Complete Physical Invoice Verification checklist",
        "Note: Gate GRN is intentionally bypassed for Plan-linked Job Work because inward & vouchers are recorded inside Job Work Plan",
      ],
    },
    {
      step: 5,
      title: "Production Inward & Return Material",
      actor: "Production Team (Prahlad / Utsav)",
      actorRole: "Job Work Plan Inward",
      icon: Building2,
      color: "from-rose-600 to-pink-600",
      badgeColor: "bg-rose-100 text-rose-800 border-rose-200",
      description:
        "Inside Job Work Plan Detail View, Prahlad verifies arriving items, logs returns, and routes for QC.",
      highlights: [
        "Enter Inward Finished Goods quantity received from vendor",
        "Enter Raw Material Return Qty (unused fabric/accessories — can be 0 or >0)",
        "Enter Tally Production Entry Voucher Number",
        "Select QC Required: 'Yes' or 'No'",
        "Select Material Type: '3: Job Work FG' (Finished Goods) or 'Job Work SFG'",
      ],
    },
    {
      step: 6,
      title: "Quality Control (QC Inspection)",
      actor: "QC Team / Inspector",
      actorRole: "Quality Assurance",
      icon: CheckCircle2,
      color: "from-cyan-600 to-blue-600",
      badgeColor: "bg-cyan-100 text-cyan-800 border-cyan-200",
      description:
        "If QC was marked 'Yes', gate entry appears in the QC Batch Manager for rigorous quality inspection.",
      highlights: [
        "Create inspection batches and test physical samples",
        "Record Passed Quantity and Rejected / Alteration Quantity",
        "Upload QC photos or defect notes if items fail inspection",
        "Approve batch to release goods for warehouse stock inward",
      ],
    },
    {
      step: 7,
      title: "Vinculum Mail, WMS Inward & Completion",
      actor: "Accounts & Warehouse (Drashty / Preksha Ma'am)",
      actorRole: "Stock Inward & Final Settlement",
      icon: Mail,
      color: "from-indigo-600 to-slate-800",
      badgeColor: "bg-indigo-100 text-indigo-800 border-indigo-200",
      description:
        "Automated notification dispatched in Vinculum format to update WMS inventory and complete the order.",
      highlights: [
        "Automated email with Vinculum inward template sent to Preksha Ma'am, Drashty & Utsav",
        "Direct link sent to Drashty to mark warehouse physical receipt confirmation",
        "Minor shortages (e.g. 2 pcs scrap) settled via 'Settle Shortage' with note",
        "Plan automatically marks as 'Completed' once all line items are fulfilled",
      ],
    },
  ];

  const roleGuides = [
    {
      role: "Gate Security Guard",
      icon: Shield,
      tag: "Factory Gate",
      color: "border-emerald-200 bg-emerald-50/50 text-emerald-900",
      steps: [
        "Stop delivery vehicle/courier and ask for the Delivery Challan / Vendor Invoice.",
        "Count number of physical boxes / parcels.",
        "Create Gate Entry in ERP with challan number, box count, and vehicle number.",
        "Hand over the physical invoice and boxes to Abhishek (Inward Team).",
      ],
    },
    {
      role: "Inward Team (Abhishek)",
      icon: FileCheck,
      tag: "Gate Process Bifurcation",
      color: "border-violet-200 bg-violet-50/50 text-violet-900",
      steps: [
        "Open Gate Entry in 'Gate Process Bifurcation' screen.",
        "Select Process Type: 'Job Work'.",
        "Select Vendor Name and link the Job Work PO Number.",
        "Upload scanned copy / photo of the Vendor Delivery Challan / Invoice.",
        "Tick the Physical Invoice Verification checklist (verifying Bill No, Date, & Qty).",
        "Do NOT check GRN Required (GRN is handled by Production in Job Work Plan).",
      ],
    },
    {
      role: "Production Team (Prahlad / Utsav)",
      icon: Scissors,
      tag: "Subcontracting & Inward",
      color: "border-amber-200 bg-amber-50/50 text-amber-900",
      steps: [
        "STAGE 1 (Dispatch): Open Job Work Plan. Issue BOM materials, enter Tally Issue Voucher, and mark 'Final Issued'.",
        "STAGE 2 (Arrival): When vendor goods arrive, open Job Work Plan Details.",
        "Verify received quantity and enter Inward Qty.",
        "Enter Raw Material Return Qty (enter 0 if no leftover fabric/trims returned).",
        "Enter Tally Production Voucher Number.",
        "Choose if QC is Required (Yes/No) and select Material Type ('3: Job Work FG' or 'Job Work SFG').",
        "If minor balance cannot be fulfilled by vendor, click 'Settle Shortage' with a note to complete the line.",
      ],
    },
    {
      role: "Quality Control (QC Team)",
      icon: CheckCircle2,
      tag: "QC Batch Manager",
      color: "border-cyan-200 bg-cyan-50/50 text-cyan-900",
      steps: [
        "Open 'QC Batch Manager' for entries routed from Job Work.",
        "Create sample inspection batch.",
        "Verify stitch quality, measurements, finishing, packaging, and barcode tags.",
        "Input Passed Qty and Rejected Qty.",
        "Click 'Approve Batch'. This automatically triggers the Vinculum Stock Inward email.",
      ],
    },
    {
      role: "Warehouse & Accounts (Drashty / Preksha Ma'am)",
      icon: Mail,
      tag: "WMS & Tally Reconciliation",
      color: "border-blue-200 bg-blue-50/50 text-blue-900",
      steps: [
        "Receive automated Vinculum Stock Inward mail containing SKU code, batch, and quantities.",
        "Drashty clicks the confirmation button in the mail/dashboard to confirm warehouse stock receipt.",
        "Accounts team reconciles Tally Issue Voucher, Tally Production Voucher, and vendor job work charges.",
        "Invoice approved for accounts payment.",
      ],
    },
  ];

  const faqs = [
    {
      q: "Can Prahlad enter 0 for Material Issued or Material Return?",
      a: "YES. If the subcontractor is using their own materials or there is zero material returned (all fabric consumed), enter 0. The system fully supports 0 and won't block you.",
    },
    {
      q: "Why was GRN skipped for this Gate Entry during Abhishek's step?",
      a: "For Job Work linked to a Plan, GRN is not created at the security gate because the finished goods need Tally Production Entry and Raw Material Return tracking, which is completed inside the Job Work Plan Detail View.",
    },
    {
      q: "When does the Vinculum Inward Email get sent?",
      a: "The automated Vinculum mail is dispatched immediately when the QC Team approves the batch in QC Batch Manager (or immediately upon inward if QC was marked as 'No'). It goes to Preksha Ma'am, Drashty, and Utsav.",
    },
    {
      q: "What if the vendor delivers 98 pcs out of 100 and the remaining 2 pcs are spoiled?",
      a: "Instead of keeping the order pending forever, click 'Settle Shortage' on the item, enter shortage qty = 2 and a short reason (e.g. '2 pcs damaged during embroidery'). The line item will immediately mark as Completed.",
    },
    {
      q: "Can I remove or delete an unwanted SKU/item from BOM?",
      a: "Yes, in the Material Issued tab, supervisors can click the delete icon to remove unneeded BOM items, which cleans up the calculation across all linked views.",
    },
  ];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {triggerButton || (
          <Button
            variant="outline"
            className="border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100/80 text-indigo-700 font-bold uppercase text-[11px] tracking-wider h-14 px-6 rounded-2xl shadow-sm transition-all active:scale-95 flex items-center gap-2.5"
          >
            <BookOpen className="w-4 h-4 text-indigo-600" />
            <span>Workflow Guide</span>
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-w-[95vw] md:max-w-5xl max-h-[92vh] overflow-y-auto rounded-[2.5rem] border border-slate-200/80 shadow-[0_25px_70px_rgba(0,0,0,0.25)] p-0">
        {/* MODAL HEADER */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-8 rounded-t-[2.5rem] text-white border-b border-indigo-500/20 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
            <Sparkles className="w-48 h-48" />
          </div>
          <div className="space-y-2 relative z-10">
            <div className="flex items-center gap-2">
              <span className="bg-indigo-500/30 text-indigo-300 border border-indigo-400/40 text-[10px] font-black uppercase px-3 py-1 rounded-full flex items-center gap-1.5">
                <BookOpen className="w-3 h-3" />
                Standard Operating Procedure (SOP)
              </span>
              <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black uppercase px-3 py-1 rounded-full flex items-center gap-1.5">
                <CheckCircle className="w-3 h-3" />
                End-to-End Complete Flow
              </span>
            </div>
            <h2 className="text-2xl md:text-3xl font-black uppercase italic tracking-tight flex items-center gap-3">
              Job Work Lifecycle &amp; Document Flow
            </h2>
            <p className="text-slate-300 text-xs md:text-sm font-medium max-w-2xl">
              A comprehensive guide explaining the 7 stages of Job Work subcontracting:
              from BOM issuance to Gate Inward, Production Tally entry, QC batches, and Vinculum WMS notification.
            </p>
          </div>
        </div>

        {/* TABS NAVIGATION */}
        <div className="p-6 md:p-8 space-y-6">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid grid-cols-3 w-full bg-slate-100 p-1.5 rounded-2xl h-14">
              <TabsTrigger
                value="timeline"
                className="rounded-xl font-black text-xs md:text-sm uppercase tracking-wider data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-md transition-all flex items-center justify-center gap-2"
              >
                <Layers className="w-4 h-4" />
                <span>Process Timeline (7 Steps)</span>
              </TabsTrigger>
              <TabsTrigger
                value="roles"
                className="rounded-xl font-black text-xs md:text-sm uppercase tracking-wider data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-md transition-all flex items-center justify-center gap-2"
              >
                <Users className="w-4 h-4" />
                <span>Who Does What (By Role)</span>
              </TabsTrigger>
              <TabsTrigger
                value="faq"
                className="rounded-xl font-black text-xs md:text-sm uppercase tracking-wider data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-md transition-all flex items-center justify-center gap-2"
              >
                <HelpCircle className="w-4 h-4" />
                <span>Rules &amp; FAQs</span>
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: 7 STEPS TIMELINE */}
            <TabsContent value="timeline" className="space-y-6 mt-6">
              <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-4 flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-indigo-600 shrink-0" />
                <p className="text-xs text-indigo-950 font-semibold leading-relaxed">
                  Follow the steps in sequence below. Each stage hands off required documentation (Tally vouchers, Gate Pass, QC batch) to the next team.
                </p>
              </div>

              <div className="space-y-4">
                {stages.map((stage, idx) => {
                  const Icon = stage.icon;
                  const isLast = idx === stages.length - 1;
                  return (
                    <div key={stage.step} className="relative">
                      <div className="bg-white border border-slate-200/90 hover:border-indigo-300 rounded-3xl p-5 md:p-6 shadow-sm hover:shadow-md transition-all group">
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="flex items-start gap-4">
                            {/* Step Number Circle */}
                            <div
                              className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${stage.color} text-white flex items-center justify-center font-black text-base shadow-md shrink-0 group-hover:scale-105 transition-transform`}
                            >
                              <Icon className="w-6 h-6" />
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-black text-slate-400">
                                  STAGE {stage.step} OF 7
                                </span>
                                <h3 className="text-base md:text-lg font-black text-slate-900 tracking-tight">
                                  {stage.title}
                                </h3>
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${stage.badgeColor}`}
                                >
                                  {stage.actor}
                                </Badge>
                              </div>
                              <p className="text-xs md:text-sm text-slate-600 font-medium">
                                {stage.description}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Bullet Highlights */}
                        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-2">
                          {stage.highlights.map((h, hIdx) => (
                            <div
                              key={hIdx}
                              className="flex items-start gap-2 text-xs text-slate-700 bg-slate-50/80 p-2.5 rounded-xl border border-slate-100/80"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                              <span className="font-medium">{h}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Connector Arrow */}
                      {!isLast && (
                        <div className="flex justify-center my-1.5">
                          <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shadow-xs">
                            <ArrowDown className="w-3.5 h-3.5" />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </TabsContent>

            {/* TAB 2: BY ROLE */}
            <TabsContent value="roles" className="space-y-6 mt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {roleGuides.map((rg) => {
                  const RoleIcon = rg.icon;
                  return (
                    <div
                      key={rg.role}
                      className={`border rounded-3xl p-6 space-y-4 shadow-sm bg-white hover:shadow-md transition-all`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-3 bg-slate-100 rounded-2xl text-slate-800">
                            <RoleIcon className="w-6 h-6" />
                          </div>
                          <div>
                            <h3 className="font-black text-slate-900 text-base">
                              {rg.role}
                            </h3>
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                              {rg.tag}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {rg.steps.map((step, sIdx) => (
                          <div
                            key={sIdx}
                            className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed bg-slate-50 p-2.5 rounded-xl"
                          >
                            <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                              {sIdx + 1}
                            </span>
                            <span className="font-medium">{step}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </TabsContent>

            {/* TAB 3: RULES & FAQS */}
            <TabsContent value="faq" className="space-y-6 mt-6">
              <div className="space-y-4">
                {faqs.map((faq, fIdx) => (
                  <div
                    key={fIdx}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-xs hover:border-indigo-300 transition-all"
                  >
                    <div className="flex items-start gap-2.5">
                      <HelpCircle className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <h4 className="font-black text-slate-900 text-sm md:text-base">
                        {faq.q}
                      </h4>
                    </div>
                    <p className="text-xs md:text-sm text-slate-600 font-medium pl-6 leading-relaxed">
                      {faq.a}
                    </p>
                  </div>
                ))}
              </div>

              {/* Status Reference Table */}
              <div className="bg-slate-900 text-white rounded-3xl p-6 space-y-4">
                <h4 className="text-sm font-black uppercase tracking-wider text-indigo-300 flex items-center gap-2">
                  <Layers className="w-4 h-4" />
                  Job Work Plan Status Dictionary
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="bg-slate-800/80 p-3 rounded-2xl border border-slate-700">
                    <span className="font-mono font-bold text-amber-400 block mb-1">
                      PR
                    </span>
                    <p className="text-slate-300 text-[11px]">
                      Requisition created, awaiting management approval.
                    </p>
                  </div>
                  <div className="bg-slate-800/80 p-3 rounded-2xl border border-slate-700">
                    <span className="font-mono font-bold text-blue-400 block mb-1">
                      PO
                    </span>
                    <p className="text-slate-300 text-[11px]">
                      Purchase Order released and materials dispatched to vendor.
                    </p>
                  </div>
                  <div className="bg-slate-800/80 p-3 rounded-2xl border border-slate-700">
                    <span className="font-mono font-bold text-purple-400 block mb-1">
                      GateEntry
                    </span>
                    <p className="text-slate-300 text-[11px]">
                      Vendor shipment has arrived at factory gate and verified.
                    </p>
                  </div>
                  <div className="bg-slate-800/80 p-3 rounded-2xl border border-slate-700">
                    <span className="font-mono font-bold text-emerald-400 block mb-1">
                      Completed
                    </span>
                    <p className="text-slate-300 text-[11px]">
                      All quantities received, QC approved, and stock inward completed.
                    </p>
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* MODAL FOOTER */}
        <div className="bg-slate-50 p-6 rounded-b-[2.5rem] border-t border-slate-200/80 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span>Need help with an ongoing Job Work order? Contact Production &amp; IT Team.</span>
          </div>
          <Button
            onClick={() => setOpen(false)}
            className="bg-slate-900 hover:bg-slate-800 text-white font-black uppercase text-xs tracking-wider px-8 h-11 rounded-xl shadow-md transition-all active:scale-95"
          >
            Got It, Close Guide
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
