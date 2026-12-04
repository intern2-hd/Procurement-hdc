"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import {
  Plus,
  Trash2,
  Save,
  Copy,
  ArrowUp,
  ArrowDown,
  Edit3,
  Layers,
  Sparkles,
  ArrowLeft,
  Search,
  Filter,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  Download,
  Tag,
  Clock,
} from "lucide-react";
import {
  NpdTaskTemplateServices,
  NpdTaskTemplateItem,
  NpdTaskTemplateTaskItem,
  NpdTaskType,
} from "@/middleware/services/project-house/NpdTaskTemplateServices";
import NpdTaskExcelImportModal, {
  ParsedExcelTaskRow,
} from "@/components/project/NpdTaskExcelImportModal";

const uid = () => `t_${Math.random().toString(36).slice(2, 9)}`;

const TASK_TYPE_OPTIONS: NpdTaskType[] = [
  "Procurement",
  "Production",
  "Marketing",
  "Creative",
  "General",
];

const CORE_9_TASKS: Array<{ title: string; type: NpdTaskType; days: number }> = [
  { title: "1. Creative Brief Completion & Submission", type: "Creative", days: 2 },
  { title: "2. Moodboard Review & Final Design Signoff", type: "Creative", days: 4 },
  { title: "3. Sample Sourcing & Raw Material Procurement", type: "Procurement", days: 8 },
  { title: "4. Sample Development & Formulation of BOM", type: "Production", days: 13 },
  { title: "5. Quality Review & Sample Management Signoff", type: "Production", days: 16 },
  { title: "6. Costing (COP/MRP) & Commercial Pricing Approval", type: "Procurement", days: 19 },
  { title: "7. Master SKU & Barcode Generation in System", type: "Marketing", days: 22 },
  { title: "8. Packaging Artwork, Labels & Insert Approval", type: "Creative", days: 25 },
  { title: "9. Product Photography, PDP Images & Cataloging", type: "Marketing", days: 28 },
];

export default function NpdTaskTemplatesPage() {
  const queryClient = useQueryClient();

  const [view, setView] = useState<"list" | "editor">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [collectionFilter, setCollectionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Editor state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [tplName, setTplName] = useState("");
  const [tplChannel, setTplChannel] = useState("General");
  const [tplCollection, setTplCollection] = useState("All Collections");
  const [tplDescription, setTplDescription] = useState("");
  const [tplStatus, setTplStatus] = useState<"Draft" | "Published" | "Archived">("Published");
  const [tplTasks, setTplTasks] = useState<NpdTaskTemplateTaskItem[]>([]);

  // Excel import modal state
  const [isExcelOpen, setIsExcelOpen] = useState(false);

  const { data: meta } = useQuery({
    queryKey: ["npd-task-template-meta"],
    queryFn: () => NpdTaskTemplateServices.getMeta(),
    staleTime: 1000 * 60 * 5,
  });

  const channels = meta?.channels || [
    "General",
    "Blinkit",
    "Swiggy",
    "Amazon-Fba",
    "Myntra-Sjit",
    "Hamleys-Stores",
    "Retails-Stores",
    "Amazon-Exports",
    "Export-orders",
    "Broadway",
    "Aza-Fashion",
    "D2C",
    "Other",
  ];
  const collections = meta?.collections || [
    "All Collections",
    "Winter collection 2026-27",
    "Wedding collection 2026-27",
    "Gifting collection 2026-27",
    "Avant Garde 2026-27",
    "Festive collection 2026-27",
  ];
  const users = meta?.users || [];

  const { data: templates = [], isLoading } = useQuery<NpdTaskTemplateItem[]>({
    queryKey: ["npd-task-templates-all"],
    queryFn: () => NpdTaskTemplateServices.getAllTemplates({ status: "all" }),
  });

  const filteredTemplates = useMemo(() => {
    return templates.filter((t) => {
      if (statusFilter !== "all" && (t.status || "Published") !== statusFilter) return false;
      if (
        channelFilter !== "all" &&
        (t.channel || "General").toLowerCase() !== channelFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        collectionFilter !== "all" &&
        (t.collection || "All Collections").toLowerCase() !== collectionFilter.toLowerCase()
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hit =
          (t.name || "").toLowerCase().includes(q) ||
          (t.channel || "").toLowerCase().includes(q) ||
          (t.collection || "").toLowerCase().includes(q) ||
          (t.description || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [templates, statusFilter, channelFilter, collectionFilter, searchQuery]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tplName.trim()) throw new Error("Template name is required");
      const validTasks = tplTasks
        .filter((r) => (r.task_details || "").trim().length > 0)
        .map((r, idx) => ({ ...r, stage_order: idx + 1 }));

      if (editingId) {
        return await NpdTaskTemplateServices.updateTemplate(editingId, {
          name: tplName.trim(),
          channel: tplChannel || "General",
          collection: tplCollection === "All Collections" ? null : tplCollection,
          description: tplDescription.trim() || null,
          status: tplStatus,
          tasks: validTasks,
        });
      }
      return await NpdTaskTemplateServices.createTemplate({
        name: tplName.trim(),
        channel: tplChannel || "General",
        collection: tplCollection === "All Collections" ? null : tplCollection,
        description: tplDescription.trim() || null,
        status: tplStatus,
        tasks: validTasks,
      });
    },
    onSuccess: (res) => {
      toast.success(res.message || "NPD Task Template saved!");
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-all"] });
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-published"] });
      setView("list");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to save template");
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: number) => NpdTaskTemplateServices.duplicateTemplate(id),
    onSuccess: (res) => {
      toast.success(res.message || "Template duplicated");
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-all"] });
    },
    onError: (err: any) => toast.error(err?.message || "Failed to duplicate"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => NpdTaskTemplateServices.deleteTemplate(id),
    onSuccess: (res) => {
      toast.success(res.message || "Template deleted");
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-all"] });
      queryClient.invalidateQueries({ queryKey: ["npd-task-templates-published"] });
    },
    onError: (err: any) => toast.error(err?.message || "Failed to delete"),
  });

  const handleOpenNew = (initialTasks: NpdTaskTemplateTaskItem[] = []) => {
    setEditingId(null);
    setTplName("");
    setTplChannel("General");
    setTplCollection("All Collections");
    setTplDescription("");
    setTplStatus("Published");
    setTplTasks(
      initialTasks.length
        ? initialTasks
        : [
            {
              id: uid(),
              task_details: "",
              task_type: "General",
              days_offset: 3,
              stage_order: 1,
              is_active: true,
            },
          ]
    );
    setView("editor");
  };

  const handleOpenEdit = (tpl: NpdTaskTemplateItem) => {
    setEditingId(tpl.id);
    setTplName(tpl.name || "");
    setTplChannel(tpl.channel || "General");
    setTplCollection(tpl.collection || "All Collections");
    setTplDescription(tpl.description || "");
    setTplStatus(tpl.status || "Published");
    setTplTasks(
      (tpl.tasks || []).map((t, i) => ({
        ...t,
        id: t.id || uid(),
        stage_order: t.stage_order || i + 1,
      }))
    );
    setView("editor");
  };

  const handleAddRow = () => {
    setTplTasks((prev) => [
      ...prev,
      {
        id: uid(),
        task_details: "",
        task_type: "General",
        days_offset: (prev.length + 1) * 2,
        channel: tplChannel,
        collection_part: tplCollection === "All Collections" ? "" : tplCollection,
        stage_order: prev.length + 1,
        is_active: true,
      },
    ]);
  };

  const handlePrefillCore = () => {
    const newItems: NpdTaskTemplateTaskItem[] = CORE_9_TASKS.map((c, idx) => ({
      id: uid(),
      task_details: c.title,
      task_type: c.type,
      days_offset: c.days,
      channel: tplChannel,
      collection_part: tplCollection === "All Collections" ? "" : tplCollection,
      stage_order: tplTasks.length + idx + 1,
      is_active: true,
    }));
    setTplTasks((prev) => [...prev.filter((x) => x.task_details.trim()), ...newItems]);
    toast.success("Added 9 core NPD tasks");
  };

  const handleMoveRow = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tplTasks.length) return;
    const copy = [...tplTasks];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setTplTasks(copy);
  };

  const handleExcelImported = (parsedRows: ParsedExcelTaskRow[]) => {
    const converted: NpdTaskTemplateTaskItem[] = parsedRows.map((r, idx) => {
      const matchedUser = users.find((u) => u.id === r.owner_id);
      return {
        id: uid(),
        task_details: r.task_details,
        task_type: r.task_type,
        default_owner_id: r.owner_id,
        default_owner_name: matchedUser?.name || null,
        default_owner_email: matchedUser?.email || null,
        days_offset: r.days_offset,
        default_target_deadline: r.deadline,
        collection_part: r.collection_part || null,
        channel: r.channel || tplChannel,
        stage_order: tplTasks.length + idx + 1,
        is_active: true,
      };
    });

    if (view === "list") {
      handleOpenNew(converted);
    } else {
      setTplTasks((prev) => [...prev.filter((x) => x.task_details.trim()), ...converted]);
    }
    setIsExcelOpen(false);
    toast.success(`Loaded ${converted.length} task(s) from Excel into editor!`);
  };

  const handleExportTemplateExcel = () => {
    const dataRows = tplTasks
      .filter((t) => t.task_details.trim())
      .map((t) => {
        const ownerObj = users.find((u) => u.id === t.default_owner_id);
        return {
          task_details: t.task_details,
          task_department_type: t.task_type,
          assigned_task_owner: ownerObj?.email || t.default_owner_email || t.default_owner_name || "",
          target_deadline: t.default_target_deadline || t.days_offset || 3,
          collection_part: t.collection_part || tplCollection || "",
          channel: t.channel || tplChannel || "General",
        };
      });
    const ws = XLSX.utils.json_to_sheet(dataRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template_Tasks");
    XLSX.writeFile(wb, `${(tplName || "npd_task_template").replace(/\s+/g, "_")}.xlsx`);
  };

  return (
    <div className="container mx-auto py-8 px-4 max-w-7xl space-y-6">
      {view === "list" ? (
        <>
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6 shadow-sm">
            <div>
              <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2.5">
                <Layers className="text-purple-600" size={26} />
                NPD Task Templates Library
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">
                Create channel-specific and collection-based NPD task playbooks (Blinkit, Myntra-Sjit, Amazon-Fba, Hamleys, Gift Sets, etc.). Apply them to any NPD ticket in one click or import from Excel.
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setIsExcelOpen(true)}
                className="px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
              >
                <FileSpreadsheet size={15} /> Create from Excel
              </button>
              <button
                type="button"
                onClick={() => handleOpenNew()}
                className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 flex items-center gap-1.5 transition-all"
              >
                <Plus size={15} /> New Task Template
              </button>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3 shadow-xs">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search templates by name, channel, or collection..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="px-3 py-2 text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
              >
                <option value="all">All Channels</option>
                {channels.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>

              <select
                value={collectionFilter}
                onChange={(e) => setCollectionFilter(e.target.value)}
                className="px-3 py-2 text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
              >
                <option value="all">All Collections</option>
                {collections
                  .filter((c) => c !== "All Collections")
                  .map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="Published">Published</option>
                <option value="Draft">Draft</option>
                <option value="Archived">Archived</option>
              </select>
            </div>
          </div>

          {/* Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
              ))}
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-12 text-center space-y-3">
              <Layers size={36} className="mx-auto text-purple-400" />
              <h3 className="font-black text-base text-gray-800 dark:text-gray-200">
                No NPD Task Templates Found
              </h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Create your first channel or collection task playbook manually or upload an Excel task sheet so teams can populate NPD tickets in seconds.
              </p>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleOpenNew()}
                  className="px-4 py-2 bg-purple-600 text-white rounded-xl text-xs font-bold"
                >
                  + New Template
                </button>
                <button
                  type="button"
                  onClick={() => setIsExcelOpen(true)}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
                >
                  Import Excel Sheet
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((tpl) => {
                const tasksList = tpl.tasks || [];
                const depts = Array.from(new Set(tasksList.map((x) => x.task_type).filter(Boolean)));
                return (
                  <div
                    key={tpl.id}
                    className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-purple-400 rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4 transition-all"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {tpl.channel || "General"}
                        </span>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            tpl.status === "Published"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : tpl.status === "Draft"
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {tpl.status}
                        </span>
                      </div>

                      <h3 className="font-black text-base text-gray-900 dark:text-white leading-snug">
                        {tpl.name}
                      </h3>

                      {tpl.collection && (
                        <div className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 flex items-center gap-1">
                          <Tag size={11} /> {tpl.collection}
                        </div>
                      )}

                      {tpl.description && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                          {tpl.description}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <span className="text-[11px] font-bold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-md">
                          {tasksList.length} Task{tasksList.length === 1 ? "" : "s"}
                        </span>
                        {depts.slice(0, 3).map((d) => (
                          <span
                            key={d}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100 dark:border-gray-800">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(tpl)}
                        className="flex-1 py-2 px-3 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                      >
                        <Edit3 size={13} /> Edit Tasks
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateMutation.mutate(tpl.id)}
                        title="Duplicate Template"
                        className="p-2 border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl text-gray-600 dark:text-gray-300"
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Delete template "${tpl.name}"?`)) {
                            deleteMutation.mutate(tpl.id);
                          }
                        }}
                        title="Delete Template"
                        className="p-2 border border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl text-rose-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ================= EDITOR VIEW ================= */
        <div className="space-y-5">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setView("list")}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-gray-900 dark:text-gray-400"
              >
                <ArrowLeft size={15} /> Back to Templates Library
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsExcelOpen(true)}
                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Upload size={14} /> Upload Excel Rows
                </button>
                <button
                  type="button"
                  onClick={handleExportTemplateExcel}
                  className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Download size={14} /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save size={14} />
                  {saveMutation.isPending ? "Saving..." : "Save Template"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div className="md:col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-500">
                  Template Name *
                </label>
                <input
                  type="text"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="e.g. Blinkit Launch Kit or Winter Gift Set Playbook"
                  className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none focus:ring-2 focus:ring-purple-500 font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-500">
                  Channel Type
                </label>
                <select
                  value={tplChannel}
                  onChange={(e) => setTplChannel(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none font-bold"
                >
                  {channels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-500">
                  Collection / Status
                </label>
                <div className="flex gap-2">
                  <select
                    value={tplCollection}
                    onChange={(e) => setTplCollection(e.target.value)}
                    className="flex-1 px-2.5 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
                  >
                    {collections.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={tplStatus}
                    onChange={(e) => setTplStatus(e.target.value as any)}
                    className="w-28 px-2.5 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none font-bold"
                  >
                    <option value="Published">Published</option>
                    <option value="Draft">Draft</option>
                    <option value="Archived">Archived</option>
                  </select>
                </div>
              </div>
            </div>

            <input
              type="text"
              value={tplDescription}
              onChange={(e) => setTplDescription(e.target.value)}
              placeholder="Optional description (when team members should pick this template)..."
              className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
            />
          </div>

          {/* Task Rows Builder */}
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
                Template Tasks ({tplTasks.length})
              </h2>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handlePrefillCore}
                  className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1"
                >
                  <Sparkles size={13} /> + Add 9 Core NPD Tasks
                </button>
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1"
                >
                  <Plus size={14} /> Add Task Row
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs min-w-[920px]">
                <thead className="bg-gray-50 dark:bg-gray-800/60 text-[10px] uppercase font-black text-gray-500 border-b border-gray-200 dark:border-gray-800">
                  <tr>
                    <th className="px-3 py-2.5 w-14 text-center">#</th>
                    <th className="px-3 py-2.5">Task Details *</th>
                    <th className="px-3 py-2.5 w-32">Department</th>
                    <th className="px-3 py-2.5 w-48">Default Owner</th>
                    <th className="px-3 py-2.5 w-28">Offset Days</th>
                    <th className="px-3 py-2.5 w-32">Channel</th>
                    <th className="px-3 py-2.5 w-40">Collection Part</th>
                    <th className="px-3 py-2.5 w-24 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {tplTasks.map((row, idx) => (
                    <tr key={row.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/20">
                      <td className="px-3 py-2 text-center font-mono text-gray-400">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.task_details}
                          onChange={(e) =>
                            setTplTasks((prev) =>
                              prev.map((x) =>
                                x.id === row.id ? { ...x, task_details: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Enter task title / deliverable..."
                          className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-purple-500 font-medium"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={row.task_type}
                          onChange={(e) =>
                            setTplTasks((prev) =>
                              prev.map((x) =>
                                x.id === row.id
                                  ? { ...x, task_type: e.target.value as NpdTaskType }
                                  : x
                              )
                            )
                          }
                          className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs outline-none"
                        >
                          {TASK_TYPE_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={row.default_owner_id ?? ""}
                          onChange={(e) => {
                            const uidVal = e.target.value ? Number(e.target.value) : null;
                            const uObj = users.find((u) => u.id === uidVal);
                            setTplTasks((prev) =>
                              prev.map((x) =>
                                x.id === row.id
                                  ? {
                                      ...x,
                                      default_owner_id: uidVal,
                                      default_owner_name: uObj?.name || null,
                                      default_owner_email: uObj?.email || null,
                                    }
                                  : x
                              )
                            );
                          }}
                          className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs outline-none"
                        >
                          <option value="">Auto by Dept Lead</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <span className="text-gray-400">+</span>
                          <input
                            type="number"
                            min={0}
                            value={row.days_offset ?? 3}
                            onChange={(e) =>
                              setTplTasks((prev) =>
                                prev.map((x) =>
                                  x.id === row.id
                                    ? { ...x, days_offset: Number(e.target.value || 0) }
                                    : x
                                )
                              )
                            }
                            className="w-16 bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs outline-none"
                          />
                          <span className="text-[10px] text-gray-400">d</span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={row.channel || tplChannel || "General"}
                          onChange={(e) =>
                            setTplTasks((prev) =>
                              prev.map((x) =>
                                x.id === row.id ? { ...x, channel: e.target.value } : x
                              )
                            )
                          }
                          className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs outline-none"
                        >
                          {channels.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.collection_part || ""}
                          onChange={(e) =>
                            setTplTasks((prev) =>
                              prev.map((x) =>
                                x.id === row.id ? { ...x, collection_part: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Optional part"
                          className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs outline-none"
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveRow(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 text-gray-500 hover:bg-gray-100 rounded disabled:opacity-30"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveRow(idx, 1)}
                            disabled={idx === tplTasks.length - 1}
                            className="p-1 text-gray-500 hover:bg-gray-100 rounded disabled:opacity-30"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTplTasks((prev) => prev.filter((x) => x.id !== row.id))
                            }
                            className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <NpdTaskExcelImportModal
        open={isExcelOpen}
        onOpenChange={setIsExcelOpen}
        mode="template"
        users={users}
        channels={channels}
        defaultCollection={tplCollection === "All Collections" ? collections[1] || "Winter collection 2026-27" : tplCollection}
        defaultChannel={tplChannel}
        onConfirmImport={handleExcelImported}
      />
    </div>
  );
}
