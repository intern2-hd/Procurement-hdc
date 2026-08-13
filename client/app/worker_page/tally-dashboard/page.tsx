"use client";

import { useState, useEffect, useMemo } from "react";
import { ManufacturingPlanService } from "@/middleware/services/mfg_plan/mfg_plan_services";
import { toast } from "sonner";
import {
  Receipt, RefreshCw, Loader2, Search, Package2, CheckCircle2,
  BookOpen, ArrowLeftRight, AlertTriangle, FileText, Clock, Save, X
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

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
}

type TabType = "issue" | "return";

function SkeletonTable() {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden animate-pulse p-4 space-y-4">
      {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 bg-slate-50 rounded-xl w-full" />)}
    </div>
  );
}

export default function TallyVoucherDashboard() {
  const [activeTab, setActiveTab] = useState<TabType>("issue");
  const [issueData, setIssueData] = useState<ComponentRow[]>([]);
  const [returnData, setReturnData] = useState<ComponentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkInput, setBulkInput] = useState("");
  const [savingBulk, setSavingBulk] = useState(false);

  const loadData = async (tab?: TabType) => {
    const t = tab ?? activeTab;
    setLoading(true);
    try {
      if (t === "issue") {
        const res = await ManufacturingPlanService.getTallyIssueDashboard();
        setIssueData(Array.isArray(res) ? res : res?.data ?? []);
      } else {
        const res = await ManufacturingPlanService.getTallyReturnDashboard();
        setReturnData(Array.isArray(res) ? res : res?.data ?? []);
      }
      setSelectedKeys(new Set());
      setBulkInput("");
    } catch {
      toast.error("Failed to load tally dashboard data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(activeTab); }, [activeTab]);

  const currentData = activeTab === "issue" ? issueData : returnData;

  const filtered = useMemo(() => {
    if (!search.trim()) return currentData;
    const q = search.toLowerCase();
    return currentData.filter((c) =>
      c.component_name?.toLowerCase().includes(q) ||
      c.component_sku?.toLowerCase().includes(q) ||
      c.tally_issue_voucher_no?.toLowerCase().includes(q) ||
      c.tally_return_voucher_no?.toLowerCase().includes(q)
    );
  }, [currentData, search]);

  const getUniqueKey = (c: ComponentRow) => c.component_id + "_" + (c.tally_issue_voucher_no || c.tally_return_voucher_no || "pending");

  const selectableRows = filtered.filter(c => activeTab === "issue" ? !c.tally_issue_voucher_no : !c.tally_return_voucher_no);
  const isAllSelected = selectableRows.length > 0 && selectableRows.every(c => selectedKeys.has(getUniqueKey(c)));

  const handleSelectAll = () => {
    if (isAllSelected) {
      setSelectedKeys(new Set());
    } else {
      const newKeys = new Set(selectedKeys);
      selectableRows.forEach(c => newKeys.add(getUniqueKey(c)));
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
      currentData.forEach(c => {
        if (selectedKeys.has(getUniqueKey(c))) {
          allLineIds.push(...c.line_ids);
        }
      });

      await ManufacturingPlanService.saveTallyVoucher(allLineIds, trimmed, activeTab);
      toast.success("Tally voucher saved: " + trimmed + " applied to " + selectedKeys.size + " components!");
      loadData();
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

  const totalPending = currentData.filter((c) => activeTab === "issue" ? !c.tally_issue_voucher_no : !c.tally_return_voucher_no).length;
  const totalSaved = currentData.filter((c) => activeTab === "issue" ? !!c.tally_issue_voucher_no : !!c.tally_return_voucher_no).length;

  return (
    <div className="min-h-screen bg-slate-50 pb-32">
      <div className="bg-white border-b border-slate-100 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 py-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl shadow-lg shadow-indigo-200">
                <Receipt size={22} className="text-white" />
              </div>
              <div>
                <h1 className="text-xl font-black text-slate-900 tracking-tight">Tally Voucher Dashboard</h1>
                <p className="text-[11px] text-slate-400 font-medium uppercase tracking-widest">Raw Material Issue &amp; Return · Bulk Tally Entry Hub</p>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 border border-amber-200 rounded-xl">
                <Clock size={14} className="text-amber-600" />
                <span className="text-[11px] font-black text-amber-700 uppercase tracking-wide">{totalPending} Pending Components</span>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 bg-emerald-50 border border-emerald-200 rounded-xl">
                <CheckCircle2 size={14} className="text-emerald-600" />
                <span className="text-[11px] font-black text-emerald-700 uppercase tracking-wide">{totalSaved} Recorded</span>
              </div>
              <button onClick={() => loadData()} disabled={loading}
                className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-[11px] font-black uppercase tracking-wide text-slate-600 transition-all disabled:opacity-50">
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>

          <div className="flex gap-1 mt-4 border-b border-slate-100">
            {(["issue", "return"] as TabType[]).map((tab) => (
              <button key={tab} onClick={() => setActiveTab(tab)}
                className={`relative px-6 py-3 text-[11px] font-black uppercase tracking-widest transition-all ${activeTab === tab ? "text-indigo-600" : "text-slate-400 hover:text-slate-600"}`}>
                <span className="flex items-center gap-2">
                  {tab === "issue" ? <><BookOpen size={14} />Issue Vouchers</> : <><ArrowLeftRight size={14} />Return Vouchers</>}
                </span>
                {activeTab === tab && <motion.div layoutId="tally-tab-line" className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 rounded-full" />}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-4">
        <div className="relative">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="text" placeholder="Search component SKU or name..."
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 bg-white border border-slate-200 rounded-2xl text-sm font-medium text-slate-700 placeholder:text-slate-300 outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-50 transition-all" />
        </div>

        <div className={`flex items-start gap-3 p-4 rounded-2xl border text-[11px] font-medium leading-relaxed ${activeTab === "issue" ? "bg-indigo-50 border-indigo-100 text-indigo-700" : "bg-rose-50 border-rose-100 text-rose-700"}`}>
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>
            {activeTab === "issue"
              ? "Shows all unclosed dispatches where raw material has been physically issued. Select multiple components using the checkboxes, then enter ONE voucher number at the bottom to apply it to all selected materials simultaneously."
              : "Shows unclosed dispatches marked 'issued_completed' where materials have been returned. Select multiple components using the checkboxes, then enter ONE voucher number at the bottom to apply it to all selected materials simultaneously."}
          </span>
        </div>

        {loading ? (
          <SkeletonTable />
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 bg-white rounded-2xl border border-dashed border-slate-200">
            <Package2 size={64} strokeWidth={1} className="text-slate-200 mb-4" />
            <p className="text-slate-500 font-black text-base">{search ? "No results match your search" : "No components pending voucher entry."}</p>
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
                  <th className="text-left px-2 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 w-[40%]">Raw Material Component</th>
                  <th className="text-center px-4 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400">SKU</th>
                  <th className={`text-center px-4 py-4 text-[10px] font-black uppercase tracking-widest ${activeTab === "issue" ? "text-indigo-500" : "text-rose-500"}`}>
                    {activeTab === "issue" ? "Total Issued Qty" : "Total Returned Qty"}
                  </th>
                  <th className="text-center px-6 py-4 text-[10px] font-black uppercase tracking-widest text-slate-400 w-1/4">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((comp) => {
                  const qty = activeTab === "issue" ? comp.total_issued : comp.total_returned;
                  const isVouchered = activeTab === "issue" ? !!comp.tally_issue_voucher_no : !!comp.tally_return_voucher_no;
                  const existingVoucher = activeTab === "issue" ? comp.tally_issue_voucher_no : comp.tally_return_voucher_no;
                  const uniqueKey = getUniqueKey(comp);
                  const isSelected = selectedKeys.has(uniqueKey);
                  
                  return (
                    <tr 
                      key={uniqueKey} 
                      onClick={() => !isVouchered && handleSelectRow(uniqueKey)}
                      className={`border-b border-slate-50 transition-colors ${isVouchered ? "bg-emerald-50/10 cursor-default" : "hover:bg-slate-50 cursor-pointer"} ${isSelected ? "bg-indigo-50/30" : ""}`}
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
                          <span className="font-bold text-slate-800 text-[14px] line-clamp-2 pr-4">{comp.component_name}</span>
                          {comp.line_ids.length > 0 && (
                            <div className="flex items-center gap-1.5 opacity-70">
                              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{comp.line_ids.length} line{comp.line_ids.length > 1 ? "s" : ""}</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className="font-mono text-[11px] font-bold text-slate-500 bg-slate-50 border border-slate-100 px-2.5 py-1 rounded-lg shadow-sm">
                          {comp.component_sku}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className={`font-black text-lg ${activeTab === "issue" ? "text-indigo-700" : "text-rose-700"}`}>
                          {(qty ?? 0).toFixed(2)}
                        </span>
                        <span className="text-xs font-bold text-slate-400 ml-1.5">{comp.uom}</span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {isVouchered ? (
                          <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl w-fit mx-auto">
                            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            <span className="font-mono font-black text-[12px] text-emerald-700 tracking-wide">{existingVoucher}</span>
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

      <AnimatePresence>
        {selectedKeys.size > 0 && (
          <motion.div 
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 bg-white px-6 py-4 rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] border border-slate-200 w-[90%] max-w-3xl"
          >
            <div className="flex flex-col shrink-0 min-w-[120px]">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Selected</span>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-black text-indigo-600">{selectedKeys.size}</span>
                <span className="text-sm font-bold text-slate-700">components</span>
              </div>
            </div>

            <div className="w-px h-10 bg-slate-200 shrink-0 mx-2"></div>

            <div className="flex-1 relative">
              <FileText size={16} className={`absolute left-4 top-1/2 -translate-y-1/2 ${activeTab === "issue" ? "text-indigo-400" : "text-rose-400"}`} />
              <input
                type="text"
                placeholder="Enter Tally Voucher Number (e.g. MIS/26-27/001)"
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleBulkSave()}
                className={`w-full h-12 pl-11 pr-4 text-[13px] font-mono font-bold rounded-xl border-2 outline-none transition-all text-slate-800 placeholder:text-slate-300
                  ${activeTab === "issue" ? "border-indigo-100 bg-indigo-50/30 focus:border-indigo-400" : "border-rose-100 bg-rose-50/30 focus:border-rose-400"}`}
              />
            </div>

            <button
              onClick={handleBulkSave}
              disabled={savingBulk || !bulkInput.trim()}
              className={`h-12 px-6 shrink-0 rounded-xl font-black uppercase tracking-widest text-[11px] transition-all active:scale-95 flex items-center gap-2 text-white shadow-lg disabled:opacity-50 disabled:cursor-not-allowed
                ${activeTab === "issue" ? "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200" : "bg-rose-600 hover:bg-rose-700 shadow-rose-200"}`}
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
