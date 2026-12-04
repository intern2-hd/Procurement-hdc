"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Layers,
  Search,
  CheckCircle2,
  Calendar,
  ExternalLink,
  Tag,
  CheckSquare,
  Square,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type { NpdTaskTemplateItem } from "@/middleware/services/project-house/NpdTaskTemplateServices";

interface ApplyTaskTemplateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templates: NpdTaskTemplateItem[];
  channels: string[];
  appliedTemplateIds: number[];
  ticketDeadline?: string | null;
  isSubmitting?: boolean;
  onApply: (payload: {
    template_id: number;
    selected_item_ids: string[];
    deadline_mode: "offset_from_today" | "offset_before_ticket" | "use_excel_dates";
    override_channel?: string | null;
    send_notifications: boolean;
  }) => Promise<void>;
}

export default function ApplyTaskTemplateModal({
  open,
  onOpenChange,
  templates,
  channels,
  appliedTemplateIds,
  ticketDeadline,
  isSubmitting = false,
  onApply,
}: ApplyTaskTemplateModalProps) {
  const [searchQ, setSearchQ] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [selectedTplId, setSelectedTplId] = useState<number | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [deadlineMode, setDeadlineMode] = useState<
    "offset_from_today" | "offset_before_ticket" | "use_excel_dates"
  >("offset_from_today");
  const [overrideChannel, setOverrideChannel] = useState<string>("");
  const [sendNotifications, setSendNotifications] = useState(false);

  const filteredTemplates = useMemo(() => {
    return templates.filter((t) => {
      if (
        channelFilter !== "all" &&
        (t.channel || "General").toLowerCase() !== channelFilter.toLowerCase()
      ) {
        return false;
      }
      if (searchQ.trim()) {
        const q = searchQ.trim().toLowerCase();
        const hit =
          (t.name || "").toLowerCase().includes(q) ||
          (t.channel || "").toLowerCase().includes(q) ||
          (t.collection || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [templates, channelFilter, searchQ]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTplId) || filteredTemplates[0] || null,
    [templates, filteredTemplates, selectedTplId]
  );

  // Sync item checkboxes whenever active template changes
  useEffect(() => {
    if (activeTemplate) {
      setSelectedTplId(activeTemplate.id);
      setSelectedItemIds((activeTemplate.tasks || []).map((t) => t.id));
      setOverrideChannel("");
    }
  }, [activeTemplate?.id, open]);

  const handleToggleItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (!activeTemplate) return;
    const allIds = (activeTemplate.tasks || []).map((t) => t.id);
    if (selectedItemIds.length === allIds.length) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(allIds);
    }
  };

  const handleConfirm = async () => {
    if (!activeTemplate) {
      toast.error("Please select a template first");
      return;
    }
    if (selectedItemIds.length === 0) {
      toast.error("Please select at least one task to apply");
      return;
    }
    await onApply({
      template_id: activeTemplate.id,
      selected_item_ids: selectedItemIds,
      deadline_mode: deadlineMode,
      override_channel: overrideChannel.trim() || null,
      send_notifications: sendNotifications,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2 text-base font-black pr-6">
            <span className="flex items-center gap-2">
              <Layers size={19} className="text-purple-600" />
              Apply NPD Task Template
            </span>
            <Link
              href="/master-template/npd-tasks"
              target="_blank"
              className="text-xs font-bold text-purple-600 hover:underline flex items-center gap-1"
            >
              Manage Templates <ExternalLink size={12} />
            </Link>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Choose a channel or collection task template (e.g., Blinkit, Myntra-Sjit, Amazon-Fba) to populate this NPD ticket automatically.
          </DialogDescription>
        </DialogHeader>

        {templates.length === 0 ? (
          <div className="py-12 text-center space-y-3 border border-dashed border-gray-300 dark:border-gray-700 rounded-2xl">
            <Layers size={34} className="mx-auto text-purple-400" />
            <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
              No NPD Task Templates Created Yet
            </p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Create your first template in the Master NPD Task Templates library or import tasks directly via Upload Excel.
            </p>
            <Link
              href="/master-template/npd-tasks"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-purple-600 text-white rounded-xl text-xs font-bold"
            >
              Create First Template <ExternalLink size={13} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1 min-h-0 overflow-hidden">
            {/* Left: Template List */}
            <div className="md:col-span-5 flex flex-col gap-2.5 overflow-hidden">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Search template..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
                  />
                </div>
                <select
                  value={channelFilter}
                  onChange={(e) => setChannelFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
                >
                  <option value="all">All Channels</option>
                  {channels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {filteredTemplates.map((tpl) => {
                  const isSelected = activeTemplate?.id === tpl.id;
                  const isAlreadyApplied = appliedTemplateIds.includes(tpl.id);
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTplId(tpl.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-all space-y-1.5 ${
                        isSelected
                          ? "border-purple-500 bg-purple-50/70 dark:bg-purple-950/40 ring-2 ring-purple-500/20"
                          : "border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {tpl.channel || "General"}
                        </span>
                        <div className="flex items-center gap-1">
                          {isAlreadyApplied && (
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              Applied
                            </span>
                          )}
                          <span className="text-[10px] font-bold text-gray-500">
                            {(tpl.tasks || []).length} tasks
                          </span>
                        </div>
                      </div>
                      <p className="font-bold text-xs text-gray-900 dark:text-white">
                        {tpl.name}
                      </p>
                      {tpl.collection && (
                        <p className="text-[10px] text-purple-600 dark:text-purple-400 flex items-center gap-1">
                          <Tag size={10} /> {tpl.collection}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Selected Template Preview & Options */}
            <div className="md:col-span-7 flex flex-col gap-3 overflow-hidden border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 bg-gray-50/40 dark:bg-gray-900/40">
              {activeTemplate ? (
                <>
                  <div className="flex items-center justify-between gap-2 flex-wrap border-b border-gray-200 dark:border-gray-800 pb-2.5">
                    <div>
                      <h4 className="font-black text-sm text-gray-900 dark:text-white">
                        {activeTemplate.name}
                      </h4>
                      <p className="text-[11px] text-gray-500">
                        Select tasks to add ({selectedItemIds.length}/
                        {(activeTemplate.tasks || []).length} checked)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="text-[11px] font-bold text-purple-600 hover:underline"
                    >
                      {selectedItemIds.length === (activeTemplate.tasks || []).length
                        ? "Uncheck All"
                        : "Select All"}
                    </button>
                  </div>

                  {/* Checklist */}
                  <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-[260px]">
                    {(activeTemplate.tasks || []).map((item, idx) => {
                      const checked = selectedItemIds.includes(item.id);
                      return (
                        <div
                          key={item.id}
                          onClick={() => handleToggleItem(item.id)}
                          className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-all text-xs ${
                            checked
                              ? "bg-white dark:bg-gray-900 border-purple-200 dark:border-purple-800"
                              : "bg-gray-100/60 dark:bg-gray-800/30 border-transparent opacity-60"
                          }`}
                        >
                          {checked ? (
                            <CheckSquare size={15} className="text-purple-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square size={15} className="text-gray-400 shrink-0 mt-0.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-gray-900 dark:text-white">
                              {idx + 1}. {item.task_details}
                            </p>
                            <div className="flex items-center gap-2 flex-wrap mt-1 text-[10px] text-gray-500">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold">
                                {item.task_type}
                              </span>
                              <span>
                                Owner: {item.default_owner_name || "Auto by Dept"}
                              </span>
                              <span>&bull; +{item.days_offset ?? 3}d</span>
                              {item.channel && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                                  {item.channel}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Apply Settings */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-gray-200 dark:border-gray-800 text-xs">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase text-gray-500 flex items-center gap-1">
                        <Calendar size={11} /> Deadline Calculation
                      </label>
                      <select
                        value={deadlineMode}
                        onChange={(e) => setDeadlineMode(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs outline-none"
                      >
                        <option value="offset_from_today">From Today (+Offset Days)</option>
                        {ticketDeadline && (
                          <option value="offset_before_ticket">
                            Before Ticket Deadline ({ticketDeadline})
                          </option>
                        )}
                        <option value="use_excel_dates">
                          Use Fixed / Excel Dates (if present)
                        </option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase text-gray-500">
                        Tag Channel Override (Optional)
                      </label>
                      <select
                        value={overrideChannel}
                        onChange={(e) => setOverrideChannel(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-xs outline-none"
                      >
                        <option value="">
                          Keep Template Channel ({activeTemplate.channel || "General"})
                        </option>
                        {channels.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendNotifications}
                      onChange={(e) => setSendNotifications(e.target.checked)}
                    />
                    <span>Send task assignment email notifications to owners</span>
                  </label>
                </>
              ) : null}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold hover:bg-gray-100"
          >
            Cancel
          </button>
          {templates.length > 0 && (
            <button
              type="button"
              disabled={isSubmitting || !activeTemplate || selectedItemIds.length === 0}
              onClick={handleConfirm}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold disabled:opacity-40 flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} />
              {isSubmitting
                ? "Applying..."
                : `Apply ${selectedItemIds.length} Task(s) to Ticket`}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
