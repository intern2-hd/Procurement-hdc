"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { JobWorkPlanService } from "@/middleware/services/procurement/JobWorkPlanService";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import {
  Receipt, RefreshCw, Loader2, Search, Package2, CheckCircle2,
  BookOpen, ArrowLeftRight, AlertTriangle, FileText, Clock, Save, X,
  ExternalLink, Factory, Briefcase, MapPin, ChevronDown
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ComponentRow {
  line_ids: number[];
  component_id: number;
  component_sku: string;
  component_name: string;
  uom: string;
  total_issued?: number;
  total_returned?: number;
  tally_issue_voucher_no: string | null;
  tally_return_voucher_no: string | null;
  plan_names?: string[];
}

type TabType = "mfg_issue" | "mfg_return" | "jw_issue" | "jw_return";

interface TabDef {
  id: TabType;
  label: string;
  badge: string;
  icon: any;
  source: "mfg" | "job_work";
  type: "issue" | "return";
  activeTextColor: string;
  iconColor: string;
  indicatorColor: string;
  badgeColor: string;
}

const TABS: TabDef[] = [
  {
    id: "mfg_issue",
    label: "MFG Issue",
    badge: "In-House",
    icon: BookOpen,
    source: "mfg",
    type: "issue",
    activeTextColor: "text-indigo-600",
    iconColor: "text-indigo-600",
    indicatorColor: "bg-indigo-600",
    badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  {
    id: "mfg_return",
    label: "MFG Return",
    badge: "In-House",
    icon: ArrowLeftRight,
    source: "mfg",
    type: "return",
    activeTextColor: "text-purple-600",
    iconColor: "text-purple-600",
    indicatorColor: "bg-purple-600",
    badgeColor: "bg-purple-50 text-purple-700 border-purple-200",
  },
  {
    id: "jw_issue",
    label: "Job Work Issue",
    badge: "Job Work",
    icon: BookOpen,
    source: "job_work",
    type: "issue",
    activeTextColor: "text-amber-600",
    iconColor: "text-amber-600",
    indicatorColor: "bg-amber-600",
    badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
  },
  {
    id: "jw_return",
    label: "Job Work Return",
    badge: "Job Work",
    icon: ArrowLeftRight,
    source: "job_work",
    type: "return",
    activeTextColor: "text-rose-600",
    iconColor: "text-rose-600",
    indicatorColor: "bg-rose-600",
    badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
  },
];

function SkeletonTable() {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden animate-pulse p-4 space-y-4">
      {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 bg-slate-50 rounded-xl w-full" />)}
    </div>
  );
}

export default function TallyVoucherDashboard() {
  const selectedLocation = useStore((state) => state.selectedLocation);
  const setSelectedLocation = useStore((state) => state.setSelectedLocation);
  const user = useStore((state) => state.user);

  const effectiveLocation = selectedLocation || user?.location || "Ahmedabad";
  const canSwitchLocation = user?.role === 1 || user?.role === 7 || !user?.role;

  const [activeTab, setActiveTab] = useState<TabType>("mfg_issue");
  const [mfgIssueData, setMfgIssueData] = useState<ComponentRow[]>([]);
  const [mfgReturnData, setMfgReturnData] = useState<ComponentRow[]>([]);
  const [jwIssueData, setJwIssueData] = useState<ComponentRow[]>([]);
  const [jwReturnData, setJwReturnData] = useState<ComponentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkInput, setBulkInput] = useState("");
  const [savingBulk, setSavingBulk] = useState(false);

  const currentTabDef = useMemo(() => TABS.find((t) => t.id === activeTab) || TABS[0], [activeTab]);
  const isIssue = currentTabDef.type === "issue";
  const isJobWork = currentTabDef.source === "job_work";

  const loadData = async (tab?: TabType, loc?: string) => {
    const t = tab ?? activeTab;
    const l = loc ?? effectiveLocation;
    setLoading(true);
    try {
      if (t === "mfg_issue") {
        const res = await ManufacturingPlanService.getTallyIssueDashboard(l);
        setMfgIssueData(Array.isArray(res) ? res : res?.data ?? []);
      } else if (t === "mfg_return") {
        const res = await ManufacturingPlanService.getTallyReturnDashboard(l);
        setMfgReturnData(Array.isArray(res) ? res : res?.data ?? []);
      } else if (t === "jw_issue") {
        const res = await JobWorkPlanService.getTallyIssueDashboard(l);
        setJwIssueData(Array.isArray(res) ? res : (res as any)?.data ?? []);
      } else if (t === "jw_return") {
        const res = await JobWorkPlanService.getTallyReturnDashboard(l);
        setJwReturnData(Array.isArray(res) ? res : (res as any)?.data ?? []);
      }
      setSelectedKeys(new Set());
      setBulkInput("");
    } catch {
      toast.error("Failed to load tally dashboard data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(activeTab, effectiveLocation);
  }, [activeTab, effectiveLocation]);

  const currentData = useMemo(() => {
    switch (activeTab) {
      case "mfg_issue": return mfgIssueData;
      case "mfg_return": return mfgReturnData;
      case "jw_issue": return jwIssueData;
      case "jw_return": return jwReturnData;
    }
  }, [activeTab, mfgIssueData, mfgReturnData, jwIssueData, jwReturnData]);

  const filtered = useMemo(() => {
    if (!search.trim()) return currentData;
    const q = search.toLowerCase();
    return currentData.filter((c) =>
      c.component_name?.toLowerCase().includes(q) ||
      c.component_sku?.toLowerCase().includes(q) ||
      c.tally_issue_voucher_no?.toLowerCase().includes(q) ||
      c.tally_return_voucher_no?.toLowerCase().includes(q) ||
      (c.plan_names && c.plan_names.some((p) => p.toLowerCase().includes(q)))
    );
  }, [currentData, search]);

  const getUniqueKey = (c: ComponentRow) =>
    (c.component_sku || c.component_id) + "_" + (c.tally_issue_voucher_no || c.tally_return_voucher_no || "pending");

  const selectableRows = filtered.filter((c) =>
    isIssue ? !c.tally_issue_voucher_no : !c.tally_return_voucher_no
  );
  const isAllSelected = selectableRows.length > 0 && selectableRows.every((c) => selectedKeys.has(getUniqueKey(c)));

  const handleSelectAll = () => {
    if (isAllSelected) {
      setSelectedKeys(new Set());
    } else {
      const newKeys = new Set(selectedKeys);
      selectableRows.forEach((c) => newKeys.add(getUniqueKey(c)));
      setSelectedKeys(newKeys);
    }
  };

  const handleSelectRow = (key: string) => {
    const newKeys = new Set(selectedKeys);
    if (newKeys.has(key)) newKeys.delete(key);
    else newKeys.add(key);
    setSelectedKeys(newKeys);
  };

  const handleBulkSave = async () => {
    const trimmed = bulkInput.trim();
    if (!trimmed) return toast.error("Please enter a voucher number");
    if (selectedKeys.size === 0) return toast.error("Please select at least one component");

    setSavingBulk(true);
    try {
      const allLineIds: number[] = [];
      currentData.forEach((c) => {
        if (selectedKeys.has(getUniqueKey(c))) {
          allLineIds.push(...c.line_ids);
        }
      });

      const voucherType = isIssue ? "issue" : "return";
      if (isJobWork) {
        await JobWorkPlanService.saveTallyVoucher(allLineIds, trimmed, voucherType);
      } else {
        await ManufacturingPlanService.saveTallyVoucher(allLineIds, trimmed, voucherType);
      }

      toast.success(
        `Tally voucher saved: ${trimmed} applied to ${selectedKeys.size} component(s)!`
      );
      loadData(activeTab, effectiveLocation);
    } catch (err: any) {
      if (err?.status === 409) {
        toast.error("Already recorded: " + (err?.body?.existing_voucher || "voucher exists"), {
          description: "Duplicate prevented — some of the selected lines already have a voucher.",
        });
      } else {
        toast.error(err?.body?.message || "Failed to save bulk voucher");
      }
    } finally {
      setSavingBulk(false);
    }
  };

  const totalPending = currentData.filter((c) =>
    isIssue ? !c.tally_issue_voucher_no : !c.tally_return_voucher_no
  ).length;
  const totalSaved = currentData.filter((c) =>
    isIssue ? !!c.tally_issue_voucher_no : !!c.tally_return_voucher_no
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      <div className="bg-white border-b border-slate-100 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <div
                className={`p-3 rounded-2xl shadow-lg text-white ${
                  isJobWork
                    ? "bg-gradient-to-br from-amber-500 to-orange-600 shadow-amber-200"
                    : "bg-gradient-to-br from-indigo-500 to-purple-600 shadow-indigo-200"
                }`}
              >
                {isJobWork ? <Briefcase size={22} /> : <Receipt size={22} />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-black text-slate-900 tracking-tight">Tally Voucher Dashboard</h1>
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                      isJobWork
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-indigo-50 text-indigo-800 border-indigo-200"
                    }`}
                  >
                    {isJobWork ? "Job Work Subcontracting" : "In-House Manufacturing"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 font-medium uppercase tracking-widest">
                  Raw Material Issue &amp; Return · Bulk Tally Entry Hub
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {/* Location Badge / Dropdown Switcher */}
              {canSwitchLocation ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="flex items-center gap-2 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100/80 border border-indigo-200 text-indigo-900 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all shadow-sm"
                      title="Switch location filter"
                    >
                      <MapPin size={14} className="text-indigo-600 shrink-0" />
                      <span>{effectiveLocation}</span>
                      <ChevronDown size={12} className="text-indigo-400" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem
                      onClick={() => setSelectedLocation("Delhi")}
                      className={`cursor-pointer ${effectiveLocation === "Delhi" ? "font-bold text-indigo-600 bg-indigo-50" : ""}`}
                    >
                      Delhi
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setSelectedLocation("Ahmedabad")}
                      className={`cursor-pointer ${effectiveLocation === "Ahmedabad" ? "font-bold text-indigo-600 bg-indigo-50" : ""}`}
                    >
                      Ahmedabad
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setSelectedLocation("All")}
                      className={`cursor-pointer ${effectiveLocation === "All" ? "font-bold text-indigo-600 bg-indigo-50" : ""}`}
                    >
                      All Locations
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <div className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl text-[11px] font-black uppercase tracking-wider text-slate-700">
                  <MapPin size={14} className="text-slate-500 shrink-0" />
                  <span>{effectiveLocation}</span>
                </div>
              )}

              <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 rounded-xl">
                <Clock size={14} className="text-amber-600" />
                <span className="text-[11px] font-black text-amber-700 uppercase tracking-wide">
                  {totalPending} Pending Components
                </span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 bg-emerald-50 border border-emerald-200 rounded-xl">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span className="text-[11px] font-black text-emerald-700 uppercase tracking-wide">
                  {totalSaved} Recorded
                </span>
              </div>

              <Link
                href="/worker_page/job-work-tally-dashboard"
                className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-xl text-[11px] font-black uppercase tracking-wide transition-all shadow-sm"
                title="Open dedicated separate Job Work page"
              >
                <ExternalLink size={13} />
                <span>Job Work Dedicated Page</span>
              </Link>

              <button
                onClick={() => loadData(activeTab, effectiveLocation)}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-[11px] font-black uppercase tracking-wide text-slate-600 transition-all disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>

          {/* 4 Tabs Bar */}
          <div className="flex gap-2 mt-4 border-b border-slate-100 overflow-x-auto pb-px">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative px-4 sm:px-6 py-3 text-[11px] font-black uppercase tracking-widest transition-all whitespace-nowrap flex items-center gap-2 ${
                    isActive ? tab.activeTextColor : "text-slate-400 hover:text-slate-600"
                  }`}
                >
                  <TabIcon size={14} className={isActive ? tab.iconColor : "text-slate-400"} />
                  <span>{tab.label}</span>
                  <span
                    className={`text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase tracking-tight border ${
                      isActive
                        ? tab.badgeColor
                        : "bg-slate-50 text-slate-400 border-slate-200"
                    }`}
                  >
                    {tab.badge}
                  </span>
                  {isActive && (
                    <motion.div
                      layoutId="tally-tab-line"
                      className={`absolute bottom-0 left-0 right-0 h-0.5 rounded-full ${tab.indicatorColor}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-4">
        <div className="relative">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder={
              isJobWork
                ? "Search component SKU, name, or Job Work plan name..."
                : "Search component SKU or name..."
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-medium text-slate-700 placeholder:text-slate-300 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-50 transition-all shadow-sm"
          />
        </div>

        <div
          className={`flex items-start gap-3 p-4 rounded-2xl border text-[11px] font-medium leading-relaxed ${
            isJobWork
              ? isIssue
                ? "bg-amber-50/80 border-amber-200 text-amber-900"
                : "bg-rose-50/80 border-rose-200 text-rose-900"
              : isIssue
              ? "bg-indigo-50 border-indigo-100 text-indigo-700"
              : "bg-rose-50 border-rose-100 text-rose-700"
          }`}
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>
            {isJobWork ? (
              isIssue
                ? `Job Work Material Issued (${effectiveLocation}): Shows all Job Work Plans where raw materials have been physically issued to job work vendors in ${effectiveLocation}. Select multiple components using the checkboxes, then enter ONE voucher number at the bottom to record it in Tally.`
                : `Job Work Material Returned (${effectiveLocation}): Shows Job Work Plans where unused raw materials have been returned by job work vendors in ${effectiveLocation}. Select multiple components using the checkboxes, then enter ONE voucher number at the bottom to record it in Tally.`
            ) : isIssue ? (
              `In-House Material Issued (${effectiveLocation}): Shows all unclosed dispatches where raw material has been physically issued for ${effectiveLocation}. Select multiple components using the checkboxes, then enter ONE voucher number at the bottom to apply it to all selected materials simultaneously.`
            ) : (
              `In-House Material Returned (${effectiveLocation}): Shows unclosed dispatches marked 'issued_completed' where materials have been returned for ${effectiveLocation}. Select multiple components using the checkboxes, then enter ONE voucher number at the bottom to apply it to all selected materials simultaneously.`
            )}
          </span>
        </div>

        {loading ? (
          <SkeletonTable />
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 bg-white rounded-2xl border border-dashed border-slate-200">
            <Package2 size={64} strokeWidth={1} className="text-slate-200 mb-4" />
            <p className="text-slate-500 font-black text-base">
              {search ? "No results match your search" : `No components pending voucher entry for ${effectiveLocation}.`}
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100">
                  <th className="px-6 py-4 w-12 text-center">
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 cursor-pointer disabled:opacity-30"
                      checked={isAllSelected && selectableRows.length > 0}
                      disabled={selectableRows.length === 0}
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th className="text-left px-2 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 w-[38%]">
                    Raw Material Component
                  </th>
                  <th className="text-center px-4 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    SKU
                  </th>
                  <th
                    className={`text-center px-4 py-4 text-[10px] font-black uppercase tracking-widest ${
                      isIssue
                        ? isJobWork
                          ? "text-amber-600"
                          : "text-indigo-600"
                        : "text-rose-600"
                    }`}
                  >
                    {isIssue ? "Total Issued Qty" : "Total Returned Qty"}
                  </th>
                  {isJobWork && (
                    <th className="text-center px-4 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      Linked Plans
                    </th>
                  )}
                  <th className="text-center px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 w-1/5">
                    Status / Voucher
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((comp) => {
                  const qty = isIssue ? comp.total_issued : comp.total_returned;
                  const isVouchered = isIssue
                    ? !!comp.tally_issue_voucher_no
                    : !!comp.tally_return_voucher_no;
                  const existingVoucher = isIssue
                    ? comp.tally_issue_voucher_no
                    : comp.tally_return_voucher_no;
                  const uniqueKey = getUniqueKey(comp);
                  const isSelected = selectedKeys.has(uniqueKey);

                  return (
                    <tr
                      key={uniqueKey}
                      onClick={() => !isVouchered && handleSelectRow(uniqueKey)}
                      className={`border-b border-slate-50 transition-colors ${
                        isVouchered
                          ? "bg-emerald-50/10 cursor-default"
                          : "hover:bg-slate-50 cursor-pointer"
                      } ${isSelected ? "bg-indigo-50/30" : ""}`}
                    >
                      <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                        {!isVouchered && (
                          <input
                            type="checkbox"
                            className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 cursor-pointer"
                            checked={isSelected}
                            onChange={() => handleSelectRow(uniqueKey)}
                          />
                        )}
                      </td>
                      <td className="px-2 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="font-bold text-slate-800 text-[14px] line-clamp-2 pr-4">
                            {comp.component_name}
                          </span>
                          <div className="flex items-center gap-1.5 opacity-70">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                              {comp.line_ids.length} line{comp.line_ids.length > 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className="font-mono text-base font-black text-slate-800 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg shadow-sm">
                          {comp.component_sku}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span
                          className={`font-black text-lg ${
                            isIssue
                              ? isJobWork
                                ? "text-amber-700"
                                : "text-indigo-700"
                              : "text-rose-700"
                          }`}
                        >
                          {(qty ?? 0).toFixed(2)}
                        </span>
                        <span className="text-xs font-bold text-slate-400 ml-1.5">{comp.uom}</span>
                      </td>
                      {isJobWork && (
                        <td className="px-4 py-4 text-center">
                          {comp.plan_names && comp.plan_names.length > 0 ? (
                            <div className="flex flex-wrap items-center justify-center gap-1 max-w-[200px] mx-auto">
                              {comp.plan_names.slice(0, 2).map((pn) => (
                                <span
                                  key={pn}
                                  className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md"
                                >
                                  {pn}
                                </span>
                              ))}
                              {comp.plan_names.length > 2 && (
                                <span className="text-[10px] font-bold text-slate-400">
                                  +{comp.plan_names.length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                        </td>
                      )}
                      <td className="px-6 py-4 text-center">
                        {isVouchered ? (
                          <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl w-fit mx-auto">
                            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            <span className="font-mono font-black text-[12px] text-emerald-700 tracking-wide">
                              {existingVoucher}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] font-black uppercase tracking-widest text-slate-400 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
                            Pending
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Floating Bulk Action Drawer */}
      <AnimatePresence>
        {selectedKeys.size > 0 && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            className="fixed bottom-6 left-0 right-0 mx-auto z-50 flex items-center gap-4 bg-white px-6 py-4 rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.25)] border border-slate-200 w-[90%] max-w-3xl"
          >
            <div className="flex flex-col shrink-0 min-w-[120px]">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Selected
              </span>
              <div className="flex items-center gap-2">
                <span
                  className={`text-2xl font-black ${
                    isJobWork ? "text-amber-600" : "text-indigo-600"
                  }`}
                >
                  {selectedKeys.size}
                </span>
                <span className="text-sm font-bold text-slate-700">components</span>
              </div>
            </div>

            <div className="w-px h-10 bg-slate-200 shrink-0 mx-2"></div>

            <div className="flex-1 relative">
              <FileText
                size={16}
                className={`absolute left-4 top-1/2 -translate-y-1/2 ${
                  isJobWork
                    ? isIssue
                      ? "text-amber-500"
                      : "text-rose-500"
                    : isIssue
                    ? "text-indigo-400"
                    : "text-rose-400"
                }`}
              />
              <input
                type="text"
                placeholder={
                  isJobWork
                    ? isIssue
                      ? "Enter Job Work Issue Voucher No (e.g. JW-IS/26-27/001)"
                      : "Enter Job Work Return Voucher No (e.g. JW-RET/26-27/001)"
                    : isIssue
                    ? "Enter Tally Voucher Number (e.g. MIS/26-27/001)"
                    : "Enter Tally Return Voucher Number (e.g. MRET/26-27/001)"
                }
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleBulkSave()}
                className={`w-full h-12 pl-11 pr-4 text-[13px] font-mono font-bold rounded-xl border-2 outline-none transition-all text-slate-800 placeholder:text-slate-300 ${
                  isJobWork
                    ? isIssue
                      ? "border-amber-100 bg-amber-50/30 focus:border-amber-400"
                      : "border-rose-100 bg-rose-50/30 focus:border-rose-400"
                    : isIssue
                    ? "border-indigo-100 bg-indigo-50/30 focus:border-indigo-400"
                    : "border-rose-100 bg-rose-50/30 focus:border-rose-400"
                }`}
              />
            </div>

            <button
              onClick={handleBulkSave}
              disabled={savingBulk || !bulkInput.trim()}
              className={`h-12 px-6 shrink-0 rounded-xl font-black uppercase tracking-widest text-[11px] transition-all active:scale-95 flex items-center gap-2 text-white shadow-lg disabled:opacity-50 disabled:cursor-not-allowed ${
                isJobWork
                  ? isIssue
                    ? "bg-amber-600 hover:bg-amber-700 shadow-amber-200"
                    : "bg-rose-600 hover:bg-rose-700 shadow-rose-200"
                  : isIssue
                  ? "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200"
                  : "bg-rose-600 hover:bg-rose-700 shadow-rose-200"
              }`}
            >
              {savingBulk ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Save Voucher
            </button>

            <button
              onClick={() => setSelectedKeys(new Set())}
              className="absolute -top-3 -right-3 w-8 h-8 flex items-center justify-center bg-slate-800 text-white rounded-full shadow-lg hover:bg-slate-700 transition-colors"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
