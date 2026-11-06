"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Save,
  Send,
  CheckCircle2,
  XCircle,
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
  ShieldCheck,
  RotateCcw,
  AlertCircle,
  TrendingUp,
  Tag,
  Lock,
  Unlock,
  ExternalLink,
  ChevronRight,
} from "lucide-react";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import {
  MasterTemplateServices,
  MasterTemplateItem,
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
// Types & Interfaces
// ==========================================

export type RowType = "value" | "pct" | "calc" | "section";
export type RowFmt = "num" | "pct";

export interface MarginRow {
  id: string;
  name: string;
  type: RowType;
  value?: string;
  formula?: string; // internal representation with #r1# IDs
  fmt?: RowFmt;
}

export interface MarginCalculatorItem {
  id: string;
  name: string;
  channel?: string;
  rows: MarginRow[];
}

export interface MarginDocData {
  id?: number;
  npd_ticket_id: number;
  status: "Draft" | "Pending Approval" | "Approved" | "Rejected";
  calculators: MarginCalculatorItem[];
  submitted_by?: number;
  submitted_by_name?: string;
  submitted_by_email?: string;
  submitted_at?: string;
  submission_notes?: string;
  approved_by?: number;
  approved_by_name?: string;
  approved_by_email?: string;
  approved_at?: string;
  approval_remarks?: string;
  created_at?: string;
  updated_at?: string;
}

interface NpdMarginCalculatorTabProps {
  ticketId: number;
  ticketName?: string;
  isReadOnly?: boolean;
}

const uid = () => Math.random().toString(36).slice(2, 9);

const ALLOWED_APPROVER_EMAILS = [
  "vivek.pawar@hairdramacompany.com",
  "utsav@hairdramacompany.com",
  "aarti@hairdramacompany.com",
  "manas@hairdramacompany.com",
  "admin@admin.com",
];

// ==========================================
// Label Helpers (a, b, c... skips section rows)
// ==========================================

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

const dataRowsOnly = (rows: MarginRow[]) => rows.filter((r) => r.type !== "section");

function getRowLabel(rows: MarginRow[], id: string): string {
  const i = dataRowsOnly(rows).findIndex((r) => r.id === id);
  return i < 0 ? "??" : labelFromIndex(i);
}

function toDisplayFormula(internal: string | undefined, rows: MarginRow[]): string {
  return (internal || "").replace(/#(\w+)#/g, (_, id) => getRowLabel(rows, id));
}

function toInternalFormula(text: string, rows: MarginRow[]): string {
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

function formatResult(val: number | null | undefined, fmt?: RowFmt): string {
  if (val === null || val === undefined) return "—";
  if (fmt === "pct") {
    return numberFormatter.format(val * 100) + "%";
  }
  return numberFormatter.format(val);
}

// ==========================================
// Formula Engine
// ==========================================

function parseFormula(
  src: string,
  getRef: (id: string) => number
): number | null {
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

function evaluateAllRows(calc: MarginCalculatorItem): Record<string, { v?: number | null; e?: string }> {
  const rows = calc.rows;
  const byId: Record<string, MarginRow> = {};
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

export default function NpdMarginCalculatorTab({
  ticketId,
  ticketName,
  isReadOnly = false,
}: NpdMarginCalculatorTabProps) {
  const queryClient = useQueryClient();
  const user = useStore((state) => state.user);

  const userEmail = (user?.email || "").toLowerCase().trim();
  const userRole = Number(user?.role);
  const isApprover =
    userRole === 1 ||
    userRole === 7 ||
    ALLOWED_APPROVER_EMAILS.includes(userEmail);

  // View / Edit mode
  const [viewMode, setViewMode] = useState<"edit" | "view">("edit");
  const [activeCalcId, setActiveCalcId] = useState<string>("");
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Dialogs
  const [isTemplatePickerOpen, setIsTemplatePickerOpen] = useState(false);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [submissionNotes, setSubmissionNotes] = useState("");
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [approvalRemarks, setApprovalRemarks] = useState("");
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectRemarks, setRejectRemarks] = useState("");
  const [isUnlocked, setIsUnlocked] = useState(false);

  // Active formula cursor reference
  const activeFormulaRef = useRef<{ calcId: string; rowId: string; el: HTMLInputElement } | null>(null);

  // Fetch Published Master Templates from DB
  const { data: masterTemplates = [], isLoading: isLoadingMasterTemplates } = useQuery<
    MasterTemplateItem[]
  >({
    queryKey: ["master-margin-templates-published"],
    queryFn: async () => {
      try {
        return await MasterTemplateServices.getAllTemplates({
          type: "margin_calculator",
          status: "Published",
        });
      } catch (e) {
        console.warn("Failed to fetch master templates:", e);
        return [];
      }
    },
    staleTime: 1000 * 60 * 5,
  });

  // Query: Get Ticket Margin Calculator Doc
  const {
    data: marginData,
    isLoading,
    refetch,
  } = useQuery<MarginDocData>({
    queryKey: ["npd-margin-calculator", ticketId],
    queryFn: async () => {
      try {
        const res = await NpdTicketServices.getMarginCalculator(ticketId);
        return res || null;
      } catch (err: any) {
        console.warn("No margin calculator found or error fetching:", err);
        return null;
      }
    },
    staleTime: 1000 * 60 * 2,
  });

  // Local Calculators state
  const [calculators, setCalculators] = useState<MarginCalculatorItem[]>([]);

  // Initialize state from server
  useEffect(() => {
    if (
      marginData &&
      marginData.calculators &&
      Array.isArray(marginData.calculators) &&
      marginData.calculators.length > 0
    ) {
      setCalculators(marginData.calculators);
      if (!activeCalcId || !marginData.calculators.find((c) => c.id === activeCalcId)) {
        setActiveCalcId(marginData.calculators[0].id);
      }
    }
  }, [marginData]);

  const docStatus = marginData?.status || "Draft";
  const isSheetLocked = (docStatus === "Pending Approval" || docStatus === "Approved") && !isUnlocked;

  // Track active calculator object
  const activeCalc = useMemo(() => {
    return calculators.find((c) => c.id === activeCalcId) || calculators[0] || null;
  }, [calculators, activeCalcId]);

  // Mutations
  const saveMutation = useMutation({
    mutationFn: async (payloadCalculators: MarginCalculatorItem[]) => {
      return await NpdTicketServices.saveMarginCalculator(ticketId, {
        calculators: payloadCalculators,
      });
    },
    onSuccess: () => {
      setIsDirty(false);
      queryClient.invalidateQueries({ queryKey: ["npd-margin-calculator", ticketId] });
      toast.success("Margin calculations saved successfully");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to save margin calculations");
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      return await NpdTicketServices.submitMarginCalculator(ticketId, {
        submission_notes: submissionNotes,
        calculators: calculators,
      });
    },
    onSuccess: () => {
      setSubmitDialogOpen(false);
      setSubmissionNotes("");
      setIsDirty(false);
      queryClient.invalidateQueries({ queryKey: ["npd-margin-calculator", ticketId] });
      toast.success("Submitted for review! Email sent to Vivek Sir & Utsav.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to submit for approval");
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      return await NpdTicketServices.approveMarginCalculator(ticketId, {
        approval_remarks: approvalRemarks,
      });
    },
    onSuccess: () => {
      setApproveDialogOpen(false);
      setApprovalRemarks("");
      setIsUnlocked(false);
      queryClient.invalidateQueries({ queryKey: ["npd-margin-calculator", ticketId] });
      toast.success("Margin calculator approved! Confirmation email dispatched.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to approve margin calculator");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      return await NpdTicketServices.rejectMarginCalculator(ticketId, {
        approval_remarks: rejectRemarks,
      });
    },
    onSuccess: () => {
      setRejectDialogOpen(false);
      setRejectRemarks("");
      queryClient.invalidateQueries({ queryKey: ["npd-margin-calculator", ticketId] });
      toast.success("Revision requested! Notification sent to submitter.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to reject margin calculator");
    },
  });

  // Apply a Master Template into this ticket's calculators
  const handleApplyMasterTemplate = (tmpl: MasterTemplateItem) => {
    const idMap: Record<string, string> = {};
    const newRows: MarginRow[] = (tmpl.rows || []).map((r) => {
      const newId = uid();
      idMap[r.id] = newId;
      return {
        id: newId,
        name: r.name,
        type: r.type,
        value: r.value,
        formula: r.formula,
        fmt: r.fmt,
      };
    });

    // Re-map internal formulas with new IDs
    newRows.forEach((r) => {
      if (r.formula) {
        r.formula = r.formula.replace(/#(\w+)#/g, (_, oldId) => `#${idMap[oldId] || oldId}#`);
      }
    });

    const newCalc: MarginCalculatorItem = {
      id: uid(),
      name: tmpl.name,
      channel: tmpl.channel || undefined,
      rows: newRows,
    };

    setCalculators((prev) => [...prev, newCalc]);
    setActiveCalcId(newCalc.id);
    setIsDirty(true);
    setIsTemplatePickerOpen(false);
    toast.success(`Loaded "${tmpl.name}" from Master Templates`);
  };

  // Add a blank custom calculator
  const handleAddBlankCalc = () => {
    const newCalc: MarginCalculatorItem = {
      id: uid(),
      name: "New Channel Margin",
      rows: [
        { id: uid(), name: "MRP", type: "value", value: "0.0" },
        { id: uid(), name: "Discount %", type: "pct", value: "0" },
        { id: uid(), name: "Selling Price", type: "calc", formula: "#r1# - (#r1# * #r2#)", fmt: "num" },
      ],
    };
    setCalculators((prev) => [...prev, newCalc]);
    setActiveCalcId(newCalc.id);
    setIsDirty(true);
    setIsTemplatePickerOpen(false);
    toast.success("Created blank calculator");
  };

  // Pull COP from Costing Tab
  const handlePullCostingCOP = async () => {
    try {
      toast.info("Fetching latest COP from Costing Tab...");
      const costingRes = await NpdTicketServices.getCosting(ticketId);
      const totalCop = costingRes?.summary?.total_cop_per_unit;

      if (totalCop === undefined || totalCop === null) {
        toast.error("Costing tab has no COP calculated yet. Fill Costing & BOM first.");
        return;
      }

      const copVal = Number(totalCop).toFixed(1);

      if (!activeCalc) return;

      setCalculators((prev) =>
        prev.map((c) => {
          if (c.id !== activeCalc.id) return c;
          const rows = [...c.rows];
          const copRowIdx = rows.findIndex(
            (r) =>
              r.name.toLowerCase().includes("cop") ||
              r.name.toLowerCase().includes("cost of production")
          );

          if (copRowIdx >= 0) {
            rows[copRowIdx] = {
              ...rows[copRowIdx],
              value: copVal,
            };
          } else {
            rows.push({
              id: uid(),
              name: "Cost of Production (COP) per unit",
              type: "value",
              value: copVal,
            });
          }
          return { ...c, rows };
        })
      );

      setIsDirty(true);
      toast.success(`Imported COP: ₹${copVal} from Costing tab into "${activeCalc.name}"!`);
    } catch (err: any) {
      toast.error("Failed to fetch costing: " + (err?.message || err));
    }
  };

  // Duplicate Calculator
  const handleDuplicateCalc = (calc: MarginCalculatorItem) => {
    const idMap: Record<string, string> = {};
    const newRows: MarginRow[] = calc.rows.map((r) => {
      const newId = uid();
      idMap[r.id] = newId;
      return { ...r, id: newId };
    });

    newRows.forEach((r) => {
      if (r.formula) {
        r.formula = r.formula.replace(/#(\w+)#/g, (_, id) => "#" + (idMap[id] || id) + "#");
      }
    });

    const dup: MarginCalculatorItem = {
      id: uid(),
      name: `${calc.name || "Calculator"} (Copy)`,
      channel: calc.channel,
      rows: newRows,
    };

    const idx = calculators.indexOf(calc);
    const updated = [...calculators];
    updated.splice(idx + 1, 0, dup);
    setCalculators(updated);
    setActiveCalcId(dup.id);
    setIsDirty(true);
    toast.success("Calculator duplicated");
  };

  const handleDeleteCalc = (calcId: string) => {
    const filtered = calculators.filter((c) => c.id !== calcId);
    setCalculators(filtered);
    if (filtered.length > 0) {
      setActiveCalcId(filtered[0].id);
    } else {
      setActiveCalcId("");
    }
    setIsDirty(true);
    toast.success("Calculator removed");
  };

  const handleMoveCalc = (calcId: string, dir: -1 | 1) => {
    const idx = calculators.findIndex((c) => c.id === calcId);
    if (idx < 0) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= calculators.length) return;
    const updated = [...calculators];
    const [moved] = updated.splice(idx, 1);
    updated.splice(targetIdx, 0, moved);
    setCalculators(updated);
    setIsDirty(true);
  };

  const handleUpdateCalcName = (calcId: string, name: string) => {
    setCalculators((prev) =>
      prev.map((c) => (c.id === calcId ? { ...c, name } : c))
    );
    setIsDirty(true);
  };

  // Row operations in active calculator
  const handleUpdateRow = (rowId: string, patch: Partial<MarginRow>) => {
    if (!activeCalc) return;
    setCalculators((prev) =>
      prev.map((c) => {
        if (c.id !== activeCalc.id) return c;
        const rows = c.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r));
        return { ...c, rows };
      })
    );
    setIsDirty(true);
  };

  const handleAddRow = (type: RowType, atIndex?: number) => {
    if (!activeCalc) return;
    const newR: MarginRow = {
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

    setCalculators((prev) =>
      prev.map((c) => {
        if (c.id !== activeCalc.id) return c;
        const rows = [...c.rows];
        if (atIndex == null) rows.push(newR);
        else rows.splice(atIndex, 0, newR);
        return { ...c, rows };
      })
    );
    setIsDirty(true);
  };

  const handleMoveRow = (rowId: string, dir: -1 | 1) => {
    if (!activeCalc) return;
    setCalculators((prev) =>
      prev.map((c) => {
        if (c.id !== activeCalc.id) return c;
        const idx = c.rows.findIndex((r) => r.id === rowId);
        if (idx < 0) return c;
        const targetIdx = idx + dir;
        if (targetIdx < 0 || targetIdx >= c.rows.length) return c;
        const rows = [...c.rows];
        const [moved] = rows.splice(idx, 1);
        rows.splice(targetIdx, 0, moved);
        return { ...c, rows };
      })
    );
    setIsDirty(true);
  };

  const handleDeleteRow = (rowId: string) => {
    if (!activeCalc) return;
    setCalculators((prev) =>
      prev.map((c) => {
        if (c.id !== activeCalc.id) return c;
        return { ...c, rows: c.rows.filter((x) => x.id !== rowId) };
      })
    );
    setIsDirty(true);
  };

  const handleBadgeClick = (clickedRowId: string) => {
    if (!activeCalc || isSheetLocked) return;
    const letter = getRowLabel(activeCalc.rows, clickedRowId);

    if (
      !activeFormulaRef.current ||
      activeFormulaRef.current.calcId !== activeCalc.id
    ) {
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

    const internal = toInternalFormula(newValue, activeCalc.rows);
    handleUpdateRow(rowId, { formula: internal });

    const nextPos = (before + insertion).length;
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    }, 10);
  };

  // Copy as TSV table for Excel
  const handleCopyTable = (calc: MarginCalculatorItem) => {
    const evalResults = evaluateAllRows(calc);
    const typeNames: Record<RowType, string> = {
      value: "Value",
      pct: "%",
      calc: "Calculated",
      section: "Section",
    };

    const lines: string[] = [
      calc.name || "Calculator",
      ["Sl", "Particulars", "Type", "Value", "Calculation / Formula"].join("\t"),
    ];

    calc.rows.forEach((r) => {
      if (r.type === "section") {
        lines.push(["", r.name || "---", "", "", ""].join("\t"));
        return;
      }
      let valStr = "";
      if (r.type === "value") {
        valStr = r.value || "0.0";
      } else if (r.type === "pct") {
        valStr = (r.value || "0") + "%";
      } else {
        const x = evalResults[r.id] || {};
        valStr = x.e
          ? "Error: " + x.e
          : r.fmt === "pct"
          ? ((x.v ?? 0) * 100).toFixed(1) + "%"
          : (x.v ?? 0).toFixed(1);
      }

      const formulaDisplay = r.type === "calc" ? toDisplayFormula(r.formula, calc.rows) : "";
      lines.push([
        getRowLabel(calc.rows, r.id),
        r.name,
        typeNames[r.type],
        valStr,
        formulaDisplay,
      ].join("\t"));
    });

    const fullTsv = lines.join("\n");
    navigator.clipboard
      .writeText(fullTsv)
      .then(() => toast.success(`Copied "${calc.name}" as TSV! Paste directly into Excel or Google Sheets.`))
      .catch(() => toast.error("Clipboard copy failed."));
  };

  const activeEval = useMemo(() => {
    if (!activeCalc) return {};
    return evaluateAllRows(activeCalc);
  }, [activeCalc]);

  return (
    <div className="space-y-6">
      {/* ========================================================
          GOVERNANCE & APPROVAL HEADER BAR
      ======================================================== */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                <Percent className="text-purple-600" size={20} />
                NPD Channel Margin & Take-Rate Calculator
              </h2>

              <span
                className={`text-xs font-black px-3 py-1 rounded-full uppercase tracking-wider flex items-center gap-1.5 ${
                  docStatus === "Approved"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800"
                    : docStatus === "Pending Approval"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800 animate-pulse"
                    : docStatus === "Rejected"
                    ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
                    : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 border border-gray-300 dark:border-gray-700"
                }`}
              >
                {docStatus === "Approved" && <CheckCircle2 size={13} />}
                {docStatus === "Pending Approval" && <Clock size={13} />}
                {docStatus === "Rejected" && <XCircle size={13} />}
                {docStatus === "Draft" && <Edit3 size={13} />}
                {docStatus}
              </span>

              {isDirty && (
                <span className="text-[11px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 rounded-full border border-amber-200">
                  Unsaved changes
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Interactive ledger model for Blinkit, Hamleys, Amazon & retail channel pricing. Build dynamic formulas, verify margin thresholds, and submit for executive approval.
            </p>
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* View / Edit Mode Switcher */}
            <div className="bg-gray-100 dark:bg-gray-800 p-1 rounded-xl flex items-center gap-1 border border-gray-200 dark:border-gray-700 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("edit")}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 ${
                  viewMode === "edit"
                    ? "bg-white dark:bg-gray-900 text-purple-600 shadow-sm"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                }`}
              >
                <Edit3 size={13} /> Edit Mode
              </button>
              <button
                type="button"
                onClick={() => setViewMode("view")}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 ${
                  viewMode === "view"
                    ? "bg-white dark:bg-gray-900 text-purple-600 shadow-sm"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                }`}
              >
                <Eye size={13} /> View Mode
              </button>
            </div>

            {/* Pull COP Button */}
            <button
              type="button"
              onClick={handlePullCostingCOP}
              disabled={isSheetLocked || !activeCalc}
              title="Query Costing & BOM tab and import unit COP"
              className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-40"
            >
              <Sparkles size={14} /> Pull COP
            </button>

            {/* Save Draft Button */}
            <button
              type="button"
              onClick={() => saveMutation.mutate(calculators)}
              disabled={saveMutation.isPending || isSheetLocked || calculators.length === 0}
              className="px-4 py-2 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-40"
            >
              <Save size={14} />
              {saveMutation.isPending ? "Saving..." : "Save Draft"}
            </button>

            {/* Submit for Review & Approval Button */}
            {docStatus !== "Approved" && calculators.length > 0 && (
              <button
                type="button"
                onClick={() => setSubmitDialogOpen(true)}
                disabled={submitMutation.isPending}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/25 active:scale-95 transition-all flex items-center gap-1.5"
              >
                <Send size={14} /> Submit for Review
              </button>
            )}

            {/* Approver Controls (Vivek Sir / Admin) */}
            {isApprover && docStatus === "Pending Approval" && (
              <>
                <button
                  type="button"
                  onClick={() => setApproveDialogOpen(true)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/25 active:scale-95 transition-all flex items-center gap-1.5"
                >
                  <ShieldCheck size={14} /> Approve Margin Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setRejectDialogOpen(true)}
                  className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  <RotateCcw size={14} /> Request Revision
                </button>
              </>
            )}

            {/* Unlock Button for Approved sheets (Admin/Approver only) */}
            {docStatus === "Approved" && isApprover && (
              <button
                type="button"
                onClick={() => setIsUnlocked(!isUnlocked)}
                className="px-3 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
              >
                {isUnlocked ? <Lock size={14} /> : <Unlock size={14} />}
                {isUnlocked ? "Lock Sheet" : "Unlock for Revision"}
              </button>
            )}
          </div>
        </div>

        {/* Status Notification Alerts */}
        {docStatus === "Approved" && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-3.5 flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0" />
            <div className="flex-1">
              <span className="font-bold">Margin Sheet Approved & Finalized!</span>{" "}
              <span>
                Approved by {marginData?.approved_by_name || "Vivek Pawar"} on{" "}
                {marginData?.approved_at ? formatDateGlobal(marginData.approved_at) : "N/A"}.
                {marginData?.approval_remarks && (
                  <span className="italic block mt-0.5 text-emerald-700 dark:text-emerald-300">
                    Remarks: "{marginData.approval_remarks}"
                  </span>
                )}
              </span>
            </div>
            {isSheetLocked && (
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-1 bg-emerald-200/50 dark:bg-emerald-900/50 rounded flex items-center gap-1">
                <Lock size={11} /> Read-Only
              </span>
            )}
          </div>
        )}

        {docStatus === "Pending Approval" && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-3.5 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-200">
            <Clock size={18} className="text-amber-600 flex-shrink-0 animate-spin" />
            <div className="flex-1">
              <span className="font-bold">Pending Review & Approval</span> — Submitted by{" "}
              {marginData?.submitted_by_name || "Team Member"} on{" "}
              {marginData?.submitted_at ? formatDateGlobal(marginData.submitted_at) : "N/A"}. Vivek Sir (
              <code className="text-amber-900 font-mono text-[11px]">vivek.pawar@hairdramacompany.com</code>) & Utsav (
              <code className="text-amber-900 font-mono text-[11px]">utsav@hairdramacompany.com</code>) have been notified.
              {marginData?.submission_notes && (
                <span className="block mt-0.5 text-amber-700 italic">
                  Notes: "{marginData.submission_notes}"
                </span>
              )}
            </div>
          </div>
        )}

        {docStatus === "Rejected" && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-xl p-3.5 flex items-center gap-3 text-xs text-rose-800 dark:text-rose-200">
            <AlertCircle size={18} className="text-rose-600 flex-shrink-0" />
            <div className="flex-1">
              <span className="font-bold">Revision Requested!</span> Please update the margin parameters and re-submit.
              {marginData?.approval_remarks && (
                <span className="block mt-0.5 text-rose-700 font-semibold">
                  Feedback from Approver: "{marginData.approval_remarks}"
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================
          CHANNEL CALCULATOR TABS & TOOLBAR
      ======================================================== */}
      {calculators.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-3">
          {/* Calculator Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
            <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider flex-shrink-0 mr-1">
              Channel Calculations:
            </span>
            {calculators.map((c, i) => {
              const isActive = c.id === activeCalcId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCalcId(c.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${
                    isActive
                      ? "bg-purple-600 text-white shadow-md shadow-purple-500/25 ring-2 ring-purple-600/30"
                      : "bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300"
                  }`}
                >
                  <span>{c.name || `Calculator ${i + 1}`}</span>
                  {c.channel && (
                    <span
                      className={`text-[9px] px-1.5 py-0.2 rounded font-black uppercase ${
                        isActive ? "bg-purple-700 text-purple-100" : "bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
                      }`}
                    >
                      {c.channel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Add Channel from Template Button */}
          {!isSheetLocked && (
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setIsTemplatePickerOpen(true)}
                className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm shadow-purple-500/20"
              >
                <Plus size={14} /> Add Channel from Template
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          ACTIVE CALCULATOR SHEET OR TEMPLATE SELECTOR SCREEN
      ======================================================== */}
      {calculators.length > 0 && activeCalc ? (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-sm overflow-hidden space-y-4 p-5">
          {/* Header of Active Calculator */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-gray-800 pb-3">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <input
                type="text"
                disabled={isSheetLocked}
                value={activeCalc.name}
                onChange={(e) => handleUpdateCalcName(activeCalc.id, e.target.value)}
                placeholder="Calculator Name (e.g. Blinkit Margins)"
                className="text-base font-extrabold text-gray-900 dark:text-white bg-transparent border border-transparent hover:border-gray-200 focus:border-purple-500 rounded-lg px-2 py-1 outline-none transition-all flex-1 min-w-[200px]"
              />
            </div>

            {/* Calculator Actions */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => handleCopyTable(activeCalc)}
                title="Copy as TSV table to paste into Excel or Google Sheets"
                className="px-3 py-1.5 border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <Copy size={13} /> Copy for Excel
              </button>

              {!isSheetLocked && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDuplicateCalc(activeCalc)}
                    title="Duplicate calculator"
                    className="px-3 py-1.5 border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5"
                  >
                    <Layers size={13} /> Duplicate
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveCalc(activeCalc.id, -1)}
                    disabled={calculators.indexOf(activeCalc) === 0}
                    title="Move calculator left"
                    className="p-1.5 border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-600 rounded-lg text-xs disabled:opacity-30"
                  >
                    <ArrowUp size={13} className="-rotate-90" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveCalc(activeCalc.id, 1)}
                    disabled={calculators.indexOf(activeCalc) === calculators.length - 1}
                    title="Move calculator right"
                    className="p-1.5 border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-600 rounded-lg text-xs disabled:opacity-30"
                  >
                    <ArrowDown size={13} className="-rotate-90" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteCalc(activeCalc.id)}
                    title="Delete this calculator"
                    className="p-1.5 border border-rose-200 hover:bg-rose-50 text-rose-600 rounded-lg text-xs"
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Ledger Table */}
          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
            <table className="w-full text-left border-collapse min-w-[850px]">
              <thead>
                <tr className="bg-gray-50 dark:bg-gray-900/60 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-wider border-b border-gray-200 dark:border-gray-800">
                  <th className="px-3 py-3 w-12 text-center">Sl</th>
                  <th className="px-4 py-3">Particulars / Component</th>
                  {viewMode === "edit" && <th className="px-3 py-3 w-28">Type</th>}
                  <th className="px-4 py-3 text-right w-44">Value / Result</th>
                  {viewMode === "edit" && <th className="px-4 py-3 w-80">Calculation / Formula</th>}
                  {viewMode === "edit" && !isSheetLocked && (
                    <th className="px-3 py-3 text-right w-36">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-xs text-gray-900 dark:text-gray-100">
                {activeCalc.rows.map((row, idx) => {
                  const isSection = row.type === "section";
                  const isCalc = row.type === "calc";
                  const letter = getRowLabel(activeCalc.rows, row.id);
                  const evalRes = activeEval[row.id] || {};

                  if (isSection) {
                    return (
                      <tr
                        key={row.id}
                        className="bg-purple-50/50 dark:bg-purple-950/20 font-bold border-t border-b border-purple-100 dark:border-purple-900/50"
                      >
                        <td className="px-3 py-2 text-center text-purple-400 font-mono text-[10px]">
                          §
                        </td>
                        <td
                          colSpan={viewMode === "edit" ? 2 : 1}
                          className="px-4 py-2"
                        >
                          {viewMode === "edit" && !isSheetLocked ? (
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) =>
                                handleUpdateRow(row.id, { name: e.target.value })
                              }
                              placeholder="Section Header (leave blank for divider gap)"
                              className="w-full bg-transparent font-black text-purple-900 dark:text-purple-300 uppercase tracking-wider text-[11px] outline-none"
                            />
                          ) : (
                            <span className="font-black text-purple-900 dark:text-purple-300 uppercase tracking-wider text-[11px]">
                              {row.name || "—"}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right"></td>
                        {viewMode === "edit" && <td className="px-4 py-2"></td>}
                        {viewMode === "edit" && !isSheetLocked && (
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleMoveRow(row.id, -1)}
                                disabled={idx === 0}
                                className="p-1 hover:bg-purple-100 dark:hover:bg-purple-900/40 rounded text-gray-500 disabled:opacity-30"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveRow(row.id, 1)}
                                disabled={idx === activeCalc.rows.length - 1}
                                className="p-1 hover:bg-purple-100 dark:hover:bg-purple-900/40 rounded text-gray-500 disabled:opacity-30"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row.id)}
                                className="p-1 hover:bg-rose-100 text-rose-500 rounded"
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
                      className={`hover:bg-gray-50/70 dark:hover:bg-gray-800/30 transition-colors ${
                        isCalc ? "bg-purple-50/15 dark:bg-purple-950/10 font-medium" : ""
                      }`}
                    >
                      {/* Row Letter Badge */}
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleBadgeClick(row.id)}
                          title="Click into a formula first, then click here to insert this row"
                          disabled={isSheetLocked}
                          className="w-7 h-6 rounded-md bg-gray-100 hover:bg-purple-100 hover:text-purple-700 dark:bg-gray-800 dark:hover:bg-purple-950/60 font-mono font-bold text-[11px] text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 transition-colors inline-flex items-center justify-center cursor-pointer"
                        >
                          {letter}
                        </button>
                      </td>

                      {/* Particulars */}
                      <td className="px-4 py-2.5">
                        {viewMode === "edit" && !isSheetLocked ? (
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) =>
                              handleUpdateRow(row.id, { name: e.target.value })
                            }
                            placeholder="Component / Particulars"
                            className="w-full bg-transparent border-b border-transparent hover:border-gray-300 focus:border-purple-500 py-0.5 outline-none font-semibold text-gray-900 dark:text-white"
                          />
                        ) : (
                          <span
                            className={`font-semibold ${
                              isCalc ? "text-purple-950 dark:text-purple-200 font-bold" : "text-gray-800 dark:text-gray-200"
                            }`}
                          >
                            {row.name}
                          </span>
                        )}
                      </td>

                      {/* Type Select */}
                      {viewMode === "edit" && (
                        <td className="px-3 py-2.5">
                          {isSheetLocked ? (
                            <span className="text-[11px] font-bold text-gray-500 capitalize">
                              {row.type === "calc" ? "Calculated" : row.type}
                            </span>
                          ) : (
                            <select
                              value={row.type}
                              onChange={(e) =>
                                handleUpdateRow(row.id, {
                                  type: e.target.value as RowType,
                                  formula: e.target.value === "calc" ? row.formula || "" : undefined,
                                  fmt: e.target.value === "calc" ? row.fmt || "num" : undefined,
                                })
                              }
                              className={`text-[11px] font-bold px-2 py-1 rounded-lg border outline-none cursor-pointer ${
                                row.type === "calc"
                                  ? "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300"
                                  : row.type === "pct"
                                  ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                                  : "bg-gray-50 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300"
                              }`}
                            >
                              <option value="value">Value</option>
                              <option value="pct">% Pct</option>
                              <option value="calc">Calculated</option>
                              <option value="section">Section</option>
                            </select>
                          )}
                        </td>
                      )}

                      {/* Value / Result */}
                      <td className="px-4 py-2.5 text-right font-mono">
                        {isCalc ? (
                          evalRes.e ? (
                            <span
                              className="text-rose-600 font-bold text-[11px] cursor-help"
                              title={evalRes.e}
                            >
                              Error
                            </span>
                          ) : (
                            <span
                              className={`font-black text-sm ${
                                (evalRes.v ?? 0) < 0
                                  ? "text-rose-600"
                                  : "text-purple-700 dark:text-purple-300"
                              }`}
                            >
                              {formatResult(evalRes.v, row.fmt)}
                            </span>
                          )
                        ) : viewMode === "edit" && !isSheetLocked ? (
                          <div className="flex items-center justify-end gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.value || ""}
                              onChange={(e) =>
                                handleUpdateRow(row.id, { value: e.target.value })
                              }
                              placeholder="0.0"
                              className="w-24 text-right bg-transparent border-b border-gray-200 dark:border-gray-700 focus:border-purple-500 py-0.5 outline-none font-bold text-gray-900 dark:text-white"
                            />
                            {row.type === "pct" && (
                              <span className="text-amber-600 font-bold text-xs">%</span>
                            )}
                          </div>
                        ) : (
                          <span className="font-bold text-gray-900 dark:text-white">
                            {row.type === "pct"
                              ? `${row.value || "0"}%`
                              : numberFormatter.format(parseFloat(row.value || "0") || 0)}
                          </span>
                        )}
                      </td>

                      {/* Formula & Format */}
                      {viewMode === "edit" && (
                        <td className="px-4 py-2.5">
                          {isCalc ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  disabled={isSheetLocked}
                                  value={toDisplayFormula(row.formula, activeCalc.rows)}
                                  onFocus={(e) => {
                                    activeFormulaRef.current = {
                                      calcId: activeCalc.id,
                                      rowId: row.id,
                                      el: e.target,
                                    };
                                  }}
                                  onChange={(e) => {
                                    const internal = toInternalFormula(
                                      e.target.value,
                                      activeCalc.rows
                                    );
                                    handleUpdateRow(row.id, { formula: internal });
                                  }}
                                  placeholder="e.g. a - (a * b)"
                                  className="flex-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 focus:border-purple-500 rounded-lg px-2 py-1 font-mono text-[11px] outline-none"
                                />
                                <select
                                  disabled={isSheetLocked}
                                  value={row.fmt || "num"}
                                  onChange={(e) =>
                                    handleUpdateRow(row.id, {
                                      fmt: e.target.value as RowFmt,
                                    })
                                  }
                                  className="text-[10px] font-mono font-bold px-1.5 py-1 rounded bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 outline-none"
                                >
                                  <option value="num">0.0</option>
                                  <option value="pct">%</option>
                                </select>
                              </div>
                              {evalRes.e && (
                                <p className="text-[10px] text-rose-500 font-semibold">
                                  {evalRes.e}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400 font-mono text-[11px]">—</span>
                          )}
                        </td>
                      )}

                      {/* Row Actions */}
                      {viewMode === "edit" && !isSheetLocked && (
                        <td className="px-3 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleAddRow("value", idx + 1)}
                              title="Insert row below"
                              className="px-1.5 py-0.5 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-600 rounded text-[11px] font-bold"
                            >
                              + Row
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveRow(row.id, -1)}
                              disabled={idx === 0}
                              className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500 disabled:opacity-30"
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveRow(row.id, 1)}
                              disabled={idx === activeCalc.rows.length - 1}
                              className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500 disabled:opacity-30"
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(row.id)}
                              className="p-1 hover:bg-rose-50 text-rose-500 rounded"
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

          {/* Add Row Bar in Edit Mode */}
          {viewMode === "edit" && !isSheetLocked && (
            <div className="flex items-center gap-2 pt-2 flex-wrap">
              <span className="text-[11px] font-black uppercase text-gray-400 tracking-wider">
                + Add to Bottom:
              </span>
              <button
                type="button"
                onClick={() => handleAddRow("value")}
                className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 rounded-lg text-xs font-bold text-gray-700 dark:text-gray-300 transition-all flex items-center gap-1"
              >
                <Plus size={12} /> Value Row
              </button>
              <button
                type="button"
                onClick={() => handleAddRow("pct")}
                className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 rounded-lg text-xs font-bold text-amber-700 dark:text-amber-300 transition-all flex items-center gap-1"
              >
                <Percent size={12} /> % Row
              </button>
              <button
                type="button"
                onClick={() => handleAddRow("calc")}
                className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 rounded-lg text-xs font-bold text-purple-700 dark:text-purple-300 transition-all flex items-center gap-1"
              >
                <Calculator size={12} /> Calculated Row
              </button>
              <button
                type="button"
                onClick={() => handleAddRow("section")}
                className="px-3 py-1.5 bg-gray-50 hover:bg-gray-100 dark:bg-gray-800/60 rounded-lg text-xs font-bold text-gray-600 dark:text-gray-400 transition-all flex items-center gap-1 border border-dashed border-gray-300"
              >
                <Layers size={12} /> Section / Gap
              </button>
            </div>
          )}

          {/* Formula Instructions Helper */}
          {viewMode === "edit" && (
            <div className="bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 text-xs text-gray-500 dark:text-gray-400 space-y-1">
              <div className="flex items-center gap-2 font-bold text-gray-700 dark:text-gray-200">
                <Info size={14} className="text-purple-600" />
                How Formula Calculation Works:
              </div>
              <ul className="list-disc list-inside space-y-0.5 pl-1">
                <li>
                  Formulas use row letters (<code className="text-purple-600 font-mono font-bold">a, b, c...</code>), numbers, brackets and operators{" "}
                  <code className="text-purple-600 font-mono font-bold">+ - * /</code>.
                </li>
                <li>
                  <b>Interactive Insertion:</b> Click inside any calculation input, then tap any row's letter badge to insert it automatically.
                </li>
                <li>
                  <b>% Fields</b> act as fractional decimals inside formulas (e.g. 18% becomes 0.18).
                </li>
                <li>
                  Section rows do not receive a letter, so inserting headers never breaks formula references.
                </li>
              </ul>
            </div>
          )}
        </div>
      ) : (
        /* ========================================================
            TEMPLATE SELECTION SCREEN (When no calculators exist)
        ======================================================== */
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-8 space-y-6">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 flex items-center justify-center mx-auto shadow-sm">
              <Calculator size={24} />
            </div>
            <h3 className="text-xl font-black text-gray-900 dark:text-white">
              Choose a Master Margin Template to Start
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Select one of the standard company channel templates (Blinkit, Hamleys, Amazon) to import its pre-configured ledger structure, formulas, and commission parameters.
            </p>
          </div>

          {/* Master Template Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {masterTemplates.map((tmpl) => (
              <div
                key={tmpl.id}
                className="border border-gray-200 dark:border-gray-800 hover:border-purple-500 dark:hover:border-purple-600 rounded-2xl p-5 bg-gray-50/50 dark:bg-gray-800/30 hover:bg-white dark:hover:bg-gray-900 transition-all flex flex-col justify-between space-y-4 group shadow-sm hover:shadow-md"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    {tmpl.channel && (
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 rounded">
                        {tmpl.channel}
                      </span>
                    )}
                    <span className="text-[10px] text-gray-400 font-medium">
                      {tmpl.rows?.length || 0} rows
                    </span>
                  </div>

                  <h4 className="font-extrabold text-sm text-gray-900 dark:text-white group-hover:text-purple-600 transition-colors">
                    {tmpl.name}
                  </h4>

                  <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                    {tmpl.description || "Standard ledger margin calculation structure."}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleApplyMasterTemplate(tmpl)}
                  className="w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus size={14} /> Apply This Template
                </button>
              </div>
            ))}
          </div>

          {/* Footer Options */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-gray-100 dark:border-gray-800 text-xs">
            <button
              type="button"
              onClick={handleAddBlankCalc}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl font-bold transition-all"
            >
              + Start with Blank Custom Calculator
            </button>

            <Link
              href="/master-template/margin-calculator"
              className="text-purple-600 hover:text-purple-700 font-bold flex items-center gap-1"
            >
              Configure Master Templates Library <ExternalLink size={13} />
            </Link>
          </div>
        </div>
      )}

      {/* ========================================================
          ADD TEMPLATE MODAL (When calculators already exist)
      ======================================================== */}
      <Dialog open={isTemplatePickerOpen} onOpenChange={setIsTemplatePickerOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus size={18} className="text-purple-600" /> Add Channel from Master Template
            </DialogTitle>
            <DialogDescription className="text-xs">
              Select a published template to add another channel calculation sheet into this ticket.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 max-h-96 overflow-y-auto">
            {masterTemplates.map((tmpl) => (
              <div
                key={tmpl.id}
                onClick={() => handleApplyMasterTemplate(tmpl)}
                className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 hover:border-purple-500 cursor-pointer hover:bg-purple-50/30 transition-all space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase text-purple-600 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded">
                    {tmpl.channel || "Channel"}
                  </span>
                  <span className="text-[10px] text-gray-400">
                    {tmpl.rows?.length || 0} rows
                  </span>
                </div>
                <h4 className="font-bold text-xs text-gray-900 dark:text-white">
                  {tmpl.name}
                </h4>
                <p className="text-[11px] text-gray-500 line-clamp-2">
                  {tmpl.description || "Standard margin calculator template"}
                </p>
              </div>
            ))}
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={handleAddBlankCalc}
              className="px-3 py-2 border rounded-xl text-xs font-bold hover:bg-gray-100"
            >
              + Blank Calculator
            </button>
            <button
              type="button"
              onClick={() => setIsTemplatePickerOpen(false)}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-xs font-bold"
            >
              Cancel
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          SUBMISSION MODAL
      ======================================================== */}
      <Dialog open={submitDialogOpen} onOpenChange={setSubmitDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send size={18} className="text-purple-600" /> Submit Margins for Approval
            </DialogTitle>
            <DialogDescription className="text-xs">
              This will lock the margin calculations and send an executive email review request to:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200 dark:border-purple-900 space-y-1">
              <p className="font-bold text-purple-900 dark:text-purple-300">
                Approver & Notification Recipients:
              </p>
              <div className="space-y-0.5 text-purple-800 dark:text-purple-200 font-mono text-[11px]">
                <div>• Vivek Pawar (<code className="font-bold">vivek.pawar@hairdramacompany.com</code>)</div>
                <div>• Utsav (<code className="font-bold">utsav@hairdramacompany.com</code>)</div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-gray-700 dark:text-gray-300 block">
                Submission Notes / Context (Optional):
              </label>
              <textarea
                value={submissionNotes}
                onChange={(e) => setSubmissionNotes(e.target.value)}
                placeholder="e.g. Completed Blinkit quick commerce 22% margin model and aligned with unit COP from BOM."
                rows={3}
                className="w-full border border-gray-200 dark:border-gray-800 rounded-xl p-2.5 text-xs outline-none focus:border-purple-500 bg-transparent resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setSubmitDialogOpen(false)}
              className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              {submitMutation.isPending ? "Submitting..." : "Confirm & Send Email"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          APPROVE MODAL (Vivek Sir / Approver)
      ======================================================== */}
      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700">
              <ShieldCheck size={20} /> Approve Margin Calculations
            </DialogTitle>
            <DialogDescription className="text-xs">
              Approving confirms these channel margin structures for production and retail onboarding.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-gray-700 dark:text-gray-300 block">
                Approval Remarks / Comments (Optional):
              </label>
              <textarea
                value={approvalRemarks}
                onChange={(e) => setApprovalRemarks(e.target.value)}
                placeholder="e.g. Approved for Blinkit launch. Margin structure complies with commercial targets."
                rows={3}
                className="w-full border border-gray-200 dark:border-gray-800 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500 bg-transparent resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setApproveDialogOpen(false)}
              className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => approveMutation.mutate()}
              disabled={approveMutation.isPending}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              {approveMutation.isPending ? "Approving..." : "Approve & Finalize"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================
          REJECT / REVISE MODAL
      ======================================================== */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <RotateCcw size={18} /> Request Margin Revision
            </DialogTitle>
            <DialogDescription className="text-xs">
              Provide feedback for the team on why the margins require adjustments.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold text-gray-700 dark:text-gray-300 block">
                Revision Feedback (Required):
              </label>
              <textarea
                value={rejectRemarks}
                onChange={(e) => setRejectRemarks(e.target.value)}
                placeholder="e.g. Blinkit dark store delivery fee is underestimated. Please recalculate with ₹32 per unit."
                rows={3}
                className="w-full border border-rose-200 dark:border-rose-900 rounded-xl p-2.5 text-xs outline-none focus:border-rose-500 bg-transparent resize-none"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setRejectDialogOpen(false)}
              className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => rejectMutation.mutate()}
              disabled={rejectMutation.isPending || !rejectRemarks.trim()}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
            >
              {rejectMutation.isPending ? "Sending..." : "Send Revision Request"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
