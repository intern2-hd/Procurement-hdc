"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  Edit3,
  Calculator,
  Percent,
  Layers,
  Sparkles,
  Info,
  Clock,
  Send,
  ArrowLeft,
  Search,
  Filter,
  Check,
  Tag,
  FileSpreadsheet,
  AlertCircle,
} from "lucide-react";
import {
  MasterTemplateServices,
  MasterTemplateItem,
  MasterTemplateRow,
} from "@/middleware/services/project-house/MasterTemplateServices";
import useStore from "@/stores/authStore";
import { formatDateGlobal } from "@/components/ui/GlobalDateFormat";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";

// ==========================================
// Types & Formula Helpers
// ==========================================

const uid = () => Math.random().toString(36).slice(2, 9);

function labelFromIndex(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(97 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function labelIndexFromStr(l: string): number {
  let n = 0;
  for (const ch of l.toLowerCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 96);
  }
  return n - 1;
}

const dataRowsOnly = (rows: MasterTemplateRow[]) => rows.filter((r) => r.type !== "section");

function getRowLabel(rows: MasterTemplateRow[], id: string): string {
  const i = dataRowsOnly(rows).findIndex((r) => r.id === id);
  return i < 0 ? "??" : labelFromIndex(i);
}

function toDisplayFormula(internal: string | undefined, rows: MasterTemplateRow[]): string {
  return (internal || "").replace(/#(\w+)#/g, (_, id) => getRowLabel(rows, id));
}

function toInternalFormula(text: string, rows: MasterTemplateRow[]): string {
  const dr = dataRowsOnly(rows);
  return text.replace(/[A-Za-z]+/g, (w) => {
    const idx = labelIndexFromStr(w);
    const r = dr[idx];
    return r ? "#" + r.id + "#" : w;
  });
}

const numberFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatResult(val: number | null | undefined, fmt?: "num" | "pct"): string {
  if (val === null || val === undefined) return "—";
  if (fmt === "pct") {
    return numberFormatter.format(val * 100) + "%";
  }
  return numberFormatter.format(val);
}

// Formula Evaluator
function parseFormula(src: string, getRef: (id: string) => number): number | null {
  const toks: Array<
    | { t: "n"; v: number }
    | { t: "r"; v: string }
    | { t: "+" | "-" | "*" | "/" | "(" | ")" }
  > = [];
  let i = 0;

  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[\d.]/.test(c)) {
      const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i));
      if (!m) throw new Error(`Check number near "${src.slice(i, i + 5)}"`);
      toks.push({ t: "n", v: parseFloat(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === "#") {
      const m = /^#(\w+)#/.exec(src.slice(i));
      if (!m) throw new Error('Unexpected "#" in formula');
      toks.push({ t: "r", v: m[1] });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      const m = /^[A-Za-z]+/.exec(src.slice(i));
      throw new Error(`"${m ? m[0] : c}" is not a row in this calculator`);
    }
    if ("+-*/()×÷".includes(c)) {
      const norm = c === "×" ? "*" : c === "÷" ? "/" : c;
      toks.push({ t: norm as any });
      i++;
      continue;
    }
    throw new Error(`"${c}" is not allowed. Use + - * / and brackets`);
  }

  if (!toks.length) return null;

  let p = 0;
  const peek = () => toks[p];

  function expr(): number {
    let v = term();
    while (peek() && (peek()!.t === "+" || peek()!.t === "-")) {
      const op = toks[p++].t;
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }

  function term(): number {
    let v = factor();
    while (peek() && (peek()!.t === "*" || peek()!.t === "/")) {
      const op = toks[p++].t;
      const r = factor();
      if (op === "/") {
        if (r === 0) throw new Error("Division by zero");
        v = v / r;
      } else {
        v = v * r;
      }
    }
    return v;
  }

  function factor(): number {
    const tk = toks[p++];
    if (!tk) throw new Error("Formula ends too early");
    if (tk.t === "-") return -factor();
    if (tk.t === "+") return factor();
    if (tk.t === "n") return tk.v;
    if (tk.t === "r") return getRef(tk.v);
    if (tk.t === "(") {
      const v = expr();
      if (!peek() || peek()!.t !== ")") throw new Error("Missing closing bracket");
      p++;
      return v;
    }
    throw new Error(
      tk.t === ")"
        ? "Extra closing bracket"
        : `Missing value before "${(tk as any).t}"`
    );
  }

  const v = expr();
  if (p < toks.length) {
    throw new Error(
      toks[p].t === ")"
        ? "Extra closing bracket"
        : "Missing operator between values"
    );
  }
  return v;
}

function evaluateAllRows(rows: MasterTemplateRow[]): Record<string, { v?: number | null; e?: string }> {
  const byId: Record<string, MasterTemplateRow> = {};
  rows.forEach((r) => (byId[r.id] = r));

  const memo: Record<string, { v?: number | null; e?: string }> = {};
  const num = (s?: string) => {
    const v = parseFloat(s || "");
    return isFinite(v) ? v : 0;
  };

  function rowVal(id: string, path: Set<string>): { v?: number | null; e?: string } {
    if (memo[id]) return memo[id];
    const r = byId[id];
    if (!r) throw new Error("Refers to a deleted row (shown as ??)");
    if (r.type === "section") throw new Error("Refers to a section row (shown as ??)");
    if (path.has(id)) throw new Error("Circular reference");

    let res: { v?: number | null; e?: string };
    if (r.type === "value") {
      res = { v: num(r.value) };
    } else if (r.type === "pct") {
      res = { v: num(r.value) / 100 };
    } else {
      path.add(id);
      try {
        const v = parseFormula(r.formula || "", (rid) => {
          const x = rowVal(rid, path);
          const lb = getRowLabel(rows, rid);
          if (x.e) throw new Error(x.e === "Circular reference" ? x.e : `Row ${lb} has an error`);
          if (x.v === null || x.v === undefined) throw new Error(`Row ${lb} has no formula yet`);
          return x.v;
        });
        res = { v };
      } catch (e: any) {
        res = { e: e.message || "Formula error" };
      }
      path.delete(id);
    }
    memo[id] = res;
    return res;
  }

  rows.forEach((r) => {
    if (r.type === "section") return;
    try {
      rowVal(r.id, new Set());
    } catch (e: any) {
      memo[r.id] = { e: e.message || "Error" };
    }
  });

  return memo;
}

// ==========================================
// Main Component
// ==========================================

export default function MasterMarginCalculatorPage() {
  const queryClient = useQueryClient();
  const user = useStore((state) => state.user);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Editor modal state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateChannel, setTemplateChannel] = useState("");
  const [templateDescription, setTemplateDescription] = useState("");
  const [editorRows, setEditorRows] = useState<MasterTemplateRow[]>([]);
  const [editorViewMode, setEditorViewMode] = useState<"edit" | "view">("edit");

  // Active formula input ref
  const activeFormulaRef = useRef<{ rowId: string; el: HTMLInputElement } | null>(null);

  // Fetch all templates
  const {
    data: templates = [],
    isLoading,
    refetch,
  } = useQuery<MasterTemplateItem[]>({
    queryKey: ["master-margin-templates", statusFilter],
    queryFn: async () => {
      return await MasterTemplateServices.getAllTemplates({
        type: "margin_calculator",
        status: statusFilter === "all" ? undefined : statusFilter,
      });
    },
  });

  // Filtered templates
  const filteredTemplates = useMemo(() => {
    return templates.filter((t) => {
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.channel && t.channel.toLowerCase().includes(q)) ||
        (t.description && t.description.toLowerCase().includes(q))
      );
    });
  }, [templates, searchQuery]);

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      channel?: string;
      description?: string;
      status: "Draft" | "Published";
      rows: MasterTemplateRow[];
    }) => {
      return await MasterTemplateServices.createTemplate({
        ...payload,
        template_type: "margin_calculator",
      });
    },
    onSuccess: (res) => {
      toast.success(res.message);
      setIsEditorOpen(false);
      queryClient.invalidateQueries({ queryKey: ["master-margin-templates"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to create template");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (payload: {
      id: number;
      name?: string;
      channel?: string;
      description?: string;
      status?: "Draft" | "Published" | "Archived";
      rows?: MasterTemplateRow[];
    }) => {
      return await MasterTemplateServices.updateTemplate(payload.id, payload);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      setIsEditorOpen(false);
      queryClient.invalidateQueries({ queryKey: ["master-margin-templates"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update template");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await MasterTemplateServices.deleteTemplate(id);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ["master-margin-templates"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete template");
    },
  });

  const publishMutation = useMutation({
    mutationFn: async (id: number) => {
      return await MasterTemplateServices.publishTemplate(id);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ["master-margin-templates"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to publish template");
    },
  });

  // Open Editor for New Template
  const handleOpenCreate = () => {
    setEditingTemplateId(null);
    setTemplateName("");
    setTemplateChannel("");
    setTemplateDescription("");
    setEditorRows([
      { id: uid(), name: "MRP", type: "value", value: "0.0" },
      { id: uid(), name: "Customer Discount %", type: "pct", value: "0" },
      { id: uid(), name: "Selling Price", type: "calc", formula: "#r1# - (#r1# * #r2#)", fmt: "num" },
    ]);
    setEditorViewMode("edit");
    setIsEditorOpen(true);
  };

  // Open Editor for Existing Template
  const handleOpenEdit = (t: MasterTemplateItem) => {
    setEditingTemplateId(t.id);
    setTemplateName(t.name);
    setTemplateChannel(t.channel || "");
    setTemplateDescription(t.description || "");
    setEditorRows(t.rows || []);
    setEditorViewMode("edit");
    setIsEditorOpen(true);
  };

  // Duplicate Existing Template
  const handleDuplicate = (t: MasterTemplateItem) => {
    const idMap: Record<string, string> = {};
    const newRows: MasterTemplateRow[] = (t.rows || []).map((r) => {
      const newId = uid();
      idMap[r.id] = newId;
      return { ...r, id: newId };
    });

    newRows.forEach((r) => {
      if (r.formula) {
        r.formula = r.formula.replace(/#(\w+)#/g, (_, id) => "#" + (idMap[id] || id) + "#");
      }
    });

    createMutation.mutate({
      name: `${t.name} (Copy)`,
      channel: t.channel || undefined,
      description: t.description || undefined,
      status: "Draft",
      rows: newRows,
    });
  };

  // Save as Draft
  const handleSaveDraft = () => {
    if (!templateName.trim()) {
      toast.error("Please enter a template name");
      return;
    }
    if (editingTemplateId) {
      updateMutation.mutate({
        id: editingTemplateId,
        name: templateName.trim(),
        channel: templateChannel.trim() || undefined,
        description: templateDescription.trim() || undefined,
        status: "Draft",
        rows: editorRows,
      });
    } else {
      createMutation.mutate({
        name: templateName.trim(),
        channel: templateChannel.trim() || undefined,
        description: templateDescription.trim() || undefined,
        status: "Draft",
        rows: editorRows,
      });
    }
  };

  // Final Submit & Publish
  const handleFinalSubmit = () => {
    if (!templateName.trim()) {
      toast.error("Please enter a template name");
      return;
    }
    if (editingTemplateId) {
      updateMutation.mutate({
        id: editingTemplateId,
        name: templateName.trim(),
        channel: templateChannel.trim() || undefined,
        description: templateDescription.trim() || undefined,
        status: "Published",
        rows: editorRows,
      });
    } else {
      createMutation.mutate({
        name: templateName.trim(),
        channel: templateChannel.trim() || undefined,
        description: templateDescription.trim() || undefined,
        status: "Published",
        rows: editorRows,
      });
    }
  };

  // Row operations in editor
  const handleUpdateRow = (rowId: string, patch: Partial<MasterTemplateRow>) => {
    setEditorRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  };

  const handleAddRow = (type: MasterTemplateRow["type"], atIndex?: number) => {
    const newR: MasterTemplateRow = {
      id: uid(),
      name: "",
      type,
    };
    if (type === "calc") {
      newR.formula = "";
      newR.fmt = "num";
    } else if (type !== "section") {
      newR.value = "";
    }

    setEditorRows((prev) => {
      const copy = [...prev];
      if (atIndex == null) copy.push(newR);
      else copy.splice(atIndex, 0, newR);
      return copy;
    });
  };

  const handleMoveRow = (rowId: string, dir: -1 | 1) => {
    setEditorRows((prev) => {
      const idx = prev.findIndex((r) => r.id === rowId);
      if (idx < 0) return prev;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleDeleteRow = (rowId: string) => {
    setEditorRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleBadgeClick = (clickedRowId: string) => {
    const letter = getRowLabel(editorRows, clickedRowId);
    if (!activeFormulaRef.current) {
      toast.info("Click into a formula input first, then click a row letter badge to insert it.");
      return;
    }
    const { rowId, el } = activeFormulaRef.current;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const before = el.value.slice(0, start);
    const after = el.value.slice(end);

    const spaceBefore = before && !/[\s(]$/.test(before) ? " " : "";
    const spaceAfter = after && !/^\s/.test(after) ? " " : "";
    const insertion = spaceBefore + letter + spaceAfter;

    const newValue = before + insertion + after;
    el.value = newValue;

    const internal = toInternalFormula(newValue, editorRows);
    handleUpdateRow(rowId, { formula: internal });

    const nextPos = (before + insertion).length;
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    }, 10);
  };

  // Evaluation of editor rows
  const editorEval = useMemo(() => {
    return evaluateAllRows(editorRows);
  }, [editorRows]);

  return (
    <div className="container mx-auto py-8 px-4 space-y-6">
      {/* ========================================================
          PAGE HEADER
      ======================================================== */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs text-purple-600 font-bold uppercase tracking-wider mb-1">
            <Calculator size={15} /> Master Templates Library
          </div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            Channel Margin & Costing Calculator Templates
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-2xl">
            Configure and standardize channel calculation structures (Blinkit, Hamleys, Amazon, etc.). Save as Draft while building or Final Submit to Publish for immediate use in NPD ticket margin calculators.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/25 active:scale-95 transition-all flex items-center gap-2"
          >
            <Plus size={16} /> + Create Master Template
          </button>
        </div>
      </div>

      {/* ========================================================
          FILTERS & SEARCH BAR
      ======================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Status Filters */}
        <div className="flex items-center gap-2">
          {["all", "Published", "Draft"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                statusFilter === st
                  ? "bg-purple-600 text-white shadow-sm"
                  : "bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
              }`}
            >
              {st === "all" ? "All Templates" : st}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3 top-3 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates or channels..."
            className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl pl-9 pr-3 py-2 text-xs outline-none focus:border-purple-500"
          />
        </div>
      </div>

      {/* ========================================================
          TEMPLATES GRID
      ======================================================== */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 bg-gray-100 dark:bg-gray-800 rounded-2xl"></div>
          ))}
        </div>
      ) : filteredTemplates.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTemplates.map((t) => {
            const isPublished = t.status === "Published";
            return (
              <div
                key={t.id}
                className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-purple-400 dark:hover:border-purple-700 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                        isPublished
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300"
                      }`}
                    >
                      {t.status}
                    </span>

                    {t.channel && (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 rounded-md">
                        {t.channel}
                      </span>
                    )}
                  </div>

                  <h3 className="font-extrabold text-base text-gray-900 dark:text-white line-clamp-1">
                    {t.name}
                  </h3>

                  <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 min-h-[32px]">
                    {t.description || "No description provided."}
                  </p>

                  <div className="text-[11px] text-gray-400 font-medium pt-1">
                    {t.rows?.length || 0} component rows • Updated{" "}
                    {t.updated_at ? formatDateGlobal(t.updated_at) : "N/A"}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between pt-3 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(t)}
                    className="px-3.5 py-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5"
                  >
                    <Edit3 size={13} /> Edit Template
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDuplicate(t)}
                      title="Duplicate this template"
                      className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      <Copy size={14} />
                    </button>

                    {!isPublished ? (
                      <button
                        type="button"
                        onClick={() => publishMutation.mutate(t.id)}
                        title="Publish this template for NPD tickets"
                        className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg text-xs font-bold"
                      >
                        Publish
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          updateMutation.mutate({ id: t.id, status: "Draft" })
                        }
                        title="Revert to Draft"
                        className="px-2.5 py-1 bg-gray-100 text-gray-600 hover:bg-gray-200 rounded-lg text-xs font-bold"
                      >
                        Unpublish
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Delete master template "${t.name}"?`)) {
                          deleteMutation.mutate(t.id);
                        }
                      }}
                      title="Delete template"
                      className="p-1.5 text-gray-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-12 text-center text-gray-400 space-y-3">
          <Calculator size={36} className="mx-auto opacity-40 text-purple-600" />
          <p className="font-bold text-base text-gray-700 dark:text-gray-300">
            No templates found
          </p>
          <p className="text-xs max-w-md mx-auto">
            {searchQuery
              ? "No templates match your search."
              : "Create a standard template like Hamleys or Blinkit to use in NPD tickets."}
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-4 py-2 bg-purple-600 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/25"
          >
            + Create Template
          </button>
        </div>
      )}

      {/* ========================================================
          FULL LEDGER CALCULATOR BUILDER MODAL
      ======================================================== */}
      <Dialog open={isEditorOpen} onOpenChange={setIsEditorOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
              <Calculator size={20} className="text-purple-600" />
              {editingTemplateId ? "Edit Master Template" : "Create Master Template"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure ledger rows, types, formula expressions, and default parameters.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Template Metadata Fields */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1 md:col-span-2">
                <label className="font-bold text-gray-700 dark:text-gray-300">
                  Template Name *
                </label>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. Blinkit Quick Commerce Margin"
                  className="w-full border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 outline-none focus:border-purple-500 bg-transparent font-bold text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-700 dark:text-gray-300">
                  Target Channel (Optional)
                </label>
                <input
                  type="text"
                  value={templateChannel}
                  onChange={(e) => setTemplateChannel(e.target.value)}
                  placeholder="e.g. Blinkit, Hamleys, Amazon"
                  className="w-full border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 outline-none focus:border-purple-500 bg-transparent font-medium text-xs"
                />
              </div>

              <div className="space-y-1 md:col-span-3">
                <label className="font-bold text-gray-700 dark:text-gray-300">
                  Description / Documentation
                </label>
                <input
                  type="text"
                  value={templateDescription}
                  onChange={(e) => setTemplateDescription(e.target.value)}
                  placeholder="Explain channel margin rules, take rates, and fee deductions..."
                  className="w-full border border-gray-200 dark:border-gray-800 rounded-xl px-3 py-2 outline-none focus:border-purple-500 bg-transparent text-xs"
                />
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="flex items-center justify-between border-t border-gray-100 dark:border-gray-800 pt-3">
              <span className="font-extrabold text-gray-900 dark:text-white uppercase tracking-wider text-[11px]">
                Ledger Structure & Formulas
              </span>

              <div className="bg-gray-100 dark:bg-gray-800 p-1 rounded-xl flex items-center gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setEditorViewMode("edit")}
                  className={`px-3 py-1 rounded-lg font-bold transition-all flex items-center gap-1 ${
                    editorViewMode === "edit"
                      ? "bg-white dark:bg-gray-900 text-purple-600 shadow-sm"
                      : "text-gray-500"
                  }`}
                >
                  <Edit3 size={12} /> Edit Formulas
                </button>
                <button
                  type="button"
                  onClick={() => setEditorViewMode("view")}
                  className={`px-3 py-1 rounded-lg font-bold transition-all flex items-center gap-1 ${
                    editorViewMode === "view"
                      ? "bg-white dark:bg-gray-900 text-purple-600 shadow-sm"
                      : "text-gray-500"
                  }`}
                >
                  <Eye size={12} /> View Preview
                </button>
              </div>
            </div>

            {/* Ledger Table */}
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
              <table className="w-full text-left border-collapse min-w-[750px]">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-900/60 text-gray-500 text-[10px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                    <th className="px-3 py-2.5 w-12 text-center">Sl</th>
                    <th className="px-4 py-2.5">Component / Particulars</th>
                    {editorViewMode === "edit" && <th className="px-3 py-2.5 w-28">Type</th>}
                    <th className="px-4 py-2.5 text-right w-36">Value / Result</th>
                    {editorViewMode === "edit" && <th className="px-4 py-2.5 w-72">Formula</th>}
                    {editorViewMode === "edit" && <th className="px-3 py-2.5 text-right w-32">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs">
                  {editorRows.map((row, idx) => {
                    const isSection = row.type === "section";
                    const isCalc = row.type === "calc";
                    const letter = getRowLabel(editorRows, row.id);
                    const evalRes = editorEval[row.id] || {};

                    if (isSection) {
                      return (
                        <tr
                          key={row.id}
                          className="bg-purple-50/50 dark:bg-purple-950/20 font-bold border-t border-b border-purple-100 dark:border-purple-900/50"
                        >
                          <td className="px-3 py-2 text-center text-purple-400 font-mono text-[10px]">§</td>
                          <td colSpan={editorViewMode === "edit" ? 2 : 1} className="px-4 py-2">
                            {editorViewMode === "edit" ? (
                              <input
                                type="text"
                                value={row.name}
                                onChange={(e) => handleUpdateRow(row.id, { name: e.target.value })}
                                placeholder="Section Heading"
                                className="w-full bg-transparent font-black text-purple-900 dark:text-purple-300 uppercase tracking-wider text-[11px] outline-none"
                              />
                            ) : (
                              <span className="font-black text-purple-900 dark:text-purple-300 uppercase tracking-wider text-[11px]">
                                {row.name || "—"}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-right"></td>
                          {editorViewMode === "edit" && <td className="px-4 py-2"></td>}
                          {editorViewMode === "edit" && (
                            <td className="px-3 py-2 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleMoveRow(row.id, -1)}
                                  disabled={idx === 0}
                                  className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveRow(row.id, 1)}
                                  disabled={idx === editorRows.length - 1}
                                  className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRow(row.id)}
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={row.id}
                        className={`hover:bg-gray-50/70 transition-colors ${
                          isCalc ? "bg-purple-50/15 font-medium" : ""
                        }`}
                      >
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleBadgeClick(row.id)}
                            title="Click inside formula first, then click here to insert letter"
                            className="w-7 h-6 rounded bg-gray-100 hover:bg-purple-100 hover:text-purple-700 font-mono font-bold text-[11px] text-gray-600 border border-gray-200 inline-flex items-center justify-center cursor-pointer"
                          >
                            {letter}
                          </button>
                        </td>

                        <td className="px-4 py-2">
                          {editorViewMode === "edit" ? (
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => handleUpdateRow(row.id, { name: e.target.value })}
                              placeholder="Component name"
                              className="w-full bg-transparent border-b border-transparent hover:border-gray-300 focus:border-purple-500 py-0.5 outline-none font-semibold text-gray-900 dark:text-white"
                            />
                          ) : (
                            <span className="font-semibold text-gray-800 dark:text-gray-200">
                              {row.name}
                            </span>
                          )}
                        </td>

                        {editorViewMode === "edit" && (
                          <td className="px-3 py-2">
                            <select
                              value={row.type}
                              onChange={(e) =>
                                handleUpdateRow(row.id, {
                                  type: e.target.value as any,
                                  formula: e.target.value === "calc" ? row.formula || "" : undefined,
                                  fmt: e.target.value === "calc" ? row.fmt || "num" : undefined,
                                })
                              }
                              className="text-[11px] font-bold px-2 py-0.5 rounded border outline-none bg-gray-50"
                            >
                              <option value="value">Value</option>
                              <option value="pct">% Pct</option>
                              <option value="calc">Calculated</option>
                              <option value="section">Section</option>
                            </select>
                          </td>
                        )}

                        <td className="px-4 py-2 text-right font-mono font-bold">
                          {isCalc ? (
                            evalRes.e ? (
                              <span className="text-rose-600 text-[11px] cursor-help" title={evalRes.e}>
                                Error
                              </span>
                            ) : (
                              <span className={(evalRes.v ?? 0) < 0 ? "text-rose-600" : "text-purple-700"}>
                                {formatResult(evalRes.v, row.fmt)}
                              </span>
                            )
                          ) : editorViewMode === "edit" ? (
                            <div className="flex items-center justify-end gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={row.value || ""}
                                onChange={(e) => handleUpdateRow(row.id, { value: e.target.value })}
                                placeholder="0.0"
                                className="w-20 text-right bg-transparent border-b border-gray-200 focus:border-purple-500 outline-none font-bold"
                              />
                              {row.type === "pct" && <span className="text-amber-600">%</span>}
                            </div>
                          ) : (
                            <span>{row.type === "pct" ? `${row.value || "0"}%` : row.value}</span>
                          )}
                        </td>

                        {editorViewMode === "edit" && (
                          <td className="px-4 py-2">
                            {isCalc ? (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={toDisplayFormula(row.formula, editorRows)}
                                    onFocus={(e) => {
                                      activeFormulaRef.current = {
                                        rowId: row.id,
                                        el: e.target,
                                      };
                                    }}
                                    onChange={(e) => {
                                      const internal = toInternalFormula(e.target.value, editorRows);
                                      handleUpdateRow(row.id, { formula: internal });
                                    }}
                                    placeholder="e.g. a - (a * b)"
                                    className="flex-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 focus:border-purple-500 rounded px-2 py-0.5 font-mono text-[11px] outline-none"
                                  />
                                  <select
                                    value={row.fmt || "num"}
                                    onChange={(e) => handleUpdateRow(row.id, { fmt: e.target.value as any })}
                                    className="text-[10px] font-mono px-1 py-0.5 rounded border bg-gray-100"
                                  >
                                    <option value="num">0.0</option>
                                    <option value="pct">%</option>
                                  </select>
                                </div>
                                {evalRes.e && (
                                  <p className="text-[10px] text-rose-500">{evalRes.e}</p>
                                )}
                              </div>
                            ) : (
                              <span className="text-gray-400 font-mono text-[11px]">—</span>
                            )}
                          </td>
                        )}

                        {editorViewMode === "edit" && (
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleAddRow("value", idx + 1)}
                                className="px-1 py-0.5 hover:bg-purple-50 text-purple-600 text-[10px] font-bold"
                              >
                                +Row
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveRow(row.id, -1)}
                                disabled={idx === 0}
                                className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveRow(row.id, 1)}
                                disabled={idx === editorRows.length - 1}
                                className="p-1 text-gray-400 hover:text-gray-700 disabled:opacity-30"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row.id)}
                                className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Add Row Bar */}
            {editorViewMode === "edit" && (
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[10px] font-black uppercase text-gray-400">+ Add Row:</span>
                <button
                  type="button"
                  onClick={() => handleAddRow("value")}
                  className="px-2.5 py-1 bg-gray-100 hover:bg-gray-200 rounded text-xs font-bold"
                >
                  + Value
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRow("pct")}
                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded text-xs font-bold"
                >
                  + % Row
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRow("calc")}
                  className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded text-xs font-bold"
                >
                  + Calculated
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRow("section")}
                  className="px-2.5 py-1 bg-gray-50 border border-dashed rounded text-xs font-bold text-gray-600"
                >
                  + Section
                </button>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 border-t pt-3">
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-gray-100"
            >
              Cancel
            </button>

            {/* Save as Draft */}
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={createMutation.isPending || updateMutation.isPending}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Save size={14} /> Save as Draft
            </button>

            {/* Final Submit & Publish */}
            <button
              type="button"
              onClick={handleFinalSubmit}
              disabled={createMutation.isPending || updateMutation.isPending}
              className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/25 flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} /> Final Submit & Publish
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
