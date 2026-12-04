"use client";

import { useState, useMemo } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  Upload,
  Download,
  FileSpreadsheet,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Layers,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type {
  NpdTaskTemplateItem,
  NpdTaskType,
} from "@/middleware/services/project-house/NpdTaskTemplateServices";

export interface ParsedExcelTaskRow {
  rowId: string;
  task_details: string;
  task_type: NpdTaskType;
  raw_owner: string;
  owner_id: number | null;
  deadline: string; // YYYY-MM-DD
  days_offset: number;
  collection_part: string;
  channel: string;
}

interface ErpUserOption {
  id: number;
  name: string;
  email: string;
}

interface NpdTaskExcelImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "template" | "ticket";
  users: ErpUserOption[];
  channels: string[];
  defaultCollection?: string;
  defaultChannel?: string;
  defaultOwnerId?: number;
  availableTemplates?: NpdTaskTemplateItem[];
  isSubmitting?: boolean;
  onConfirmImport: (
    rows: ParsedExcelTaskRow[],
    templateOptions?: {
      saveMode: "none" | "existing" | "new";
      templateId?: number;
      newTemplateName?: string;
      newTemplateChannel?: string;
      newTemplateCollection?: string;
    }
  ) => Promise<void> | void;
}

const TASK_TYPE_OPTIONS: NpdTaskType[] = [
  "Procurement",
  "Production",
  "Marketing",
  "Creative",
  "General",
];

function normalizeDeptType(val: any): NpdTaskType {
  const s = String(val || "").trim().toLowerCase();
  if (s.includes("procure")) return "Procurement";
  if (s.includes("produc") || s.includes("mfg")) return "Production";
  if (s.includes("market")) return "Marketing";
  if (s.includes("creat") || s.includes("design")) return "Creative";
  return "General";
}

function formatDateYMD(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function addDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return formatDateYMD(d);
}

function parseExcelDeadlineOrOffset(
  raw: any,
  fallbackIndex: number
): { deadline: string; days_offset: number } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (raw === null || raw === undefined || String(raw).trim() === "") {
    const off = fallbackIndex * 2;
    return { deadline: addDaysFromToday(off), days_offset: off };
  }

  // Numeric: either small integer days offset (e.g. 5 or +5) or Excel serial date (> 20000)
  if (typeof raw === "number") {
    if (raw > 20000) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const dt = new Date(parsed.y, parsed.m - 1, parsed.d);
        const diff = Math.max(0, Math.round((dt.getTime() - today.getTime()) / 86400000));
        return { deadline: formatDateYMD(dt), days_offset: diff };
      }
    } else {
      const off = Math.max(0, Math.round(raw));
      return { deadline: addDaysFromToday(off), days_offset: off };
    }
  }

  const str = String(raw).trim();
  // Relative offset string like "+5" or "5"
  if (/^\+?\d{1,3}$/.test(str)) {
    const off = parseInt(str.replace("+", ""), 10);
    return { deadline: addDaysFromToday(off), days_offset: off };
  }

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const dt = new Date(str.slice(0, 10) + "T00:00:00");
    if (!isNaN(dt.getTime())) {
      const diff = Math.max(0, Math.round((dt.getTime() - today.getTime()) / 86400000));
      return { deadline: str.slice(0, 10), days_offset: diff };
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const dd = parseInt(dmyMatch[1], 10);
    const mm = parseInt(dmyMatch[2], 10) - 1;
    const yyyy = parseInt(dmyMatch[3], 10);
    const dt = new Date(yyyy, mm, dd);
    if (!isNaN(dt.getTime())) {
      const diff = Math.max(0, Math.round((dt.getTime() - today.getTime()) / 86400000));
      return { deadline: formatDateYMD(dt), days_offset: diff };
    }
  }

  const dtFallback = new Date(str);
  if (!isNaN(dtFallback.getTime())) {
    const diff = Math.max(0, Math.round((dtFallback.getTime() - today.getTime()) / 86400000));
    return { deadline: formatDateYMD(dtFallback), days_offset: diff };
  }

  const off = fallbackIndex * 2;
  return { deadline: addDaysFromToday(off), days_offset: off };
}

function matchUserOwner(rawOwner: string, users: ErpUserOption[]): number | null {
  const q = rawOwner.trim().toLowerCase();
  if (!q) return null;

  // 1. Exact email
  const exactEmail = users.find((u) => (u.email || "").toLowerCase() === q);
  if (exactEmail) return exactEmail.id;

  // 2. Exact name
  const exactName = users.find((u) => (u.name || "").toLowerCase() === q);
  if (exactName) return exactName.id;

  // 3. Partial email prefix / name match
  const partial = users.find(
    (u) =>
      (u.email || "").toLowerCase().includes(q) ||
      (u.name || "").toLowerCase().includes(q)
  );
  return partial ? partial.id : null;
}

export default function NpdTaskExcelImportModal({
  open,
  onOpenChange,
  mode,
  users,
  channels,
  defaultCollection = "Winter collection 2026-27",
  defaultChannel = "General",
  defaultOwnerId,
  availableTemplates = [],
  isSubmitting = false,
  onConfirmImport,
}: NpdTaskExcelImportModalProps) {
  const [rows, setRows] = useState<ParsedExcelTaskRow[]>([]);
  const [fileName, setFileName] = useState<string>("");

  // Optional template save state when uploading inside an NPD ticket
  const [saveMode, setSaveMode] = useState<"none" | "existing" | "new">("none");
  const [targetTemplateId, setTargetTemplateId] = useState<string>("");
  const [newTemplateName, setNewTemplateName] = useState<string>("");
  const [newTemplateChannel, setNewTemplateChannel] = useState<string>(defaultChannel);

  const handleDownloadSample = () => {
    const sampleData = [
      {
        task_details: "Creative Brief & Moodboard Approval",
        task_department_type: "Creative",
        assigned_task_owner: "sanket.soni@hairdramacompany.com",
        target_deadline: addDaysFromToday(3),
        collection_part: defaultCollection,
        channel: "General",
      },
      {
        task_details: "Blinkit Item Code & Barcode Registration",
        task_department_type: "Marketing",
        assigned_task_owner: "aarti@hairdramacompany.com",
        target_deadline: addDaysFromToday(7),
        collection_part: `${defaultCollection} - Packaging`,
        channel: "Blinkit",
      },
      {
        task_details: "Sample Raw Material Sourcing & PR",
        task_department_type: "Procurement",
        assigned_task_owner: "bhavin.solanki@hairdramacompany.com",
        target_deadline: addDaysFromToday(10),
        collection_part: `${defaultCollection} - Core Material`,
        channel: "General",
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    ws["!cols"] = [
      { wch: 38 },
      { wch: 22 },
      { wch: 34 },
      { wch: 16 },
      { wch: 30 },
      { wch: 18 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "NPD_Tasks");
    XLSX.writeFile(wb, "npd_tasks_upload_template.xlsx");
    toast.success("Sample Excel downloaded!");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) {
        toast.error("Excel file has no sheets.");
        return;
      }
      const rawJson: Record<string, any>[] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {
        defval: "",
      });

      if (!rawJson.length) {
        toast.error("Excel sheet is empty.");
        return;
      }

      const parsed: ParsedExcelTaskRow[] = [];
      rawJson.forEach((rowObj, idx) => {
        // Normalize column keys flexibly
        const norm: Record<string, any> = {};
        Object.keys(rowObj).forEach((k) => {
          norm[k.trim().toLowerCase().replace(/[\s-]+/g, "_")] = rowObj[k];
        });

        const details = String(
          norm.task_details ||
            norm.task_title ||
            norm.task ||
            norm.deliverable ||
            norm.description ||
            ""
        ).trim();
        if (!details) return;

        const dept = normalizeDeptType(
          norm.task_department_type ||
            norm.task_type ||
            norm.department ||
            norm.department_type ||
            "General"
        );
        const rawOwner = String(
          norm.assigned_task_owner ||
            norm.owner ||
            norm.task_owner ||
            norm.assignee ||
            norm.owner_email ||
            ""
        ).trim();
        const matchedOwnerId = matchUserOwner(rawOwner, users) ?? defaultOwnerId ?? null;

        const { deadline, days_offset } = parseExcelDeadlineOrOffset(
          norm.target_deadline ?? norm.deadline ?? norm.days_offset,
          idx + 1
        );

        const colPart = String(
          norm.collection_part || norm.collection || defaultCollection || ""
        ).trim();
        const ch = String(norm.channel || defaultChannel || "General").trim();

        parsed.push({
          rowId: `xl_${idx}_${Date.now()}`,
          task_details: details,
          task_type: dept,
          raw_owner: rawOwner,
          owner_id: matchedOwnerId,
          deadline,
          days_offset,
          collection_part: colPart,
          channel: ch || "General",
        });
      });

      if (!parsed.length) {
        toast.error("No valid task rows found. Check column 'task_details'.");
        return;
      }

      setRows(parsed);
      toast.success(`Parsed ${parsed.length} task(s) from "${file.name}"`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to parse Excel file");
    } finally {
      e.target.value = "";
    }
  };

  const unmatchedCount = useMemo(
    () => rows.filter((r) => !r.owner_id).length,
    [rows]
  );

  const handleSubmit = async () => {
    if (!rows.length) {
      toast.error("Upload an Excel sheet with at least one task first.");
      return;
    }
    if (mode === "ticket" && unmatchedCount > 0) {
      toast.error(`Please select owners for ${unmatchedCount} unmatched row(s) before importing.`);
      return;
    }
    if (mode === "ticket" && saveMode === "existing" && !targetTemplateId) {
      toast.error("Please select an existing template to save into.");
      return;
    }
    if (mode === "ticket" && saveMode === "new" && !newTemplateName.trim()) {
      toast.error("Please enter a name for the new template.");
      return;
    }

    await onConfirmImport(rows, {
      saveMode,
      templateId: targetTemplateId ? Number(targetTemplateId) : undefined,
      newTemplateName: newTemplateName.trim() || undefined,
      newTemplateChannel: newTemplateChannel || defaultChannel,
      newTemplateCollection: defaultCollection,
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) {
          setRows([]);
          setFileName("");
          setSaveMode("none");
        }
        onOpenChange(val);
      }}
    >
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <FileSpreadsheet size={20} className="text-emerald-600" />
            Bulk Import NPD Tasks via Excel / CSV
          </DialogTitle>
          <DialogDescription className="text-xs">
            Columns supported: <code>task_details</code>, <code>task_department_type</code>,{" "}
            <code>assigned_task_owner</code>, <code>target_deadline</code> (date or days offset),{" "}
            <code>collection_part</code>, and <code>channel</code> (Blinkit, Myntra-Sjit, Amazon-Fba, etc.).
          </DialogDescription>
        </DialogHeader>

        {/* Top Upload & Sample Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all">
              <Upload size={14} />
              <span>{fileName ? `Change File (${fileName})` : "Choose Excel / CSV File"}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-gray-800 hover:bg-gray-100 text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold transition-all"
            >
              <Download size={14} className="text-indigo-600" />
              Download Sample Excel
            </button>
          </div>

          {rows.length > 0 && (
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center gap-1">
                <CheckCircle2 size={13} /> {rows.length} Tasks Ready
              </span>
              {unmatchedCount > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 flex items-center gap-1">
                  <AlertTriangle size={13} /> {unmatchedCount} Need Owner
                </span>
              )}
            </div>
          )}
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-auto border border-gray-200 dark:border-gray-800 rounded-xl min-h-[220px]">
          {rows.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center p-6 text-gray-400">
              <FileSpreadsheet size={34} className="mb-2 opacity-40" />
              <p className="text-sm font-bold text-gray-600 dark:text-gray-300">
                No file uploaded yet
              </p>
              <p className="text-xs mt-1 max-w-md">
                Download the sample Excel template, fill in your tasks, and upload it here to preview and auto-map task owners.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs min-w-[760px]">
              <thead className="bg-gray-50 dark:bg-gray-900 sticky top-0 z-10 border-b border-gray-200 dark:border-gray-800 text-[10px] uppercase font-black text-gray-500">
                <tr>
                  <th className="px-3 py-2.5 w-8">#</th>
                  <th className="px-3 py-2.5">Task Details *</th>
                  <th className="px-3 py-2.5 w-32">Department</th>
                  <th className="px-3 py-2.5 w-44">Assigned Owner *</th>
                  <th className="px-3 py-2.5 w-36">Target / Offset</th>
                  <th className="px-3 py-2.5 w-32">Channel</th>
                  <th className="px-3 py-2.5 w-40">Collection Part</th>
                  <th className="px-2 py-2.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {rows.map((r, i) => (
                  <tr key={r.rowId} className="hover:bg-gray-50/70 dark:hover:bg-gray-800/30">
                    <td className="px-3 py-2 font-mono text-gray-400">{i + 1}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={r.task_details}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId ? { ...x, task_details: e.target.value } : x
                            )
                          )
                        }
                        className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-xs outline-none focus:border-indigo-500 font-medium"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={r.task_type}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId
                                ? { ...x, task_type: e.target.value as NpdTaskType }
                                : x
                            )
                          )
                        }
                        className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-xs outline-none"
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
                        value={r.owner_id ?? ""}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId
                                ? {
                                    ...x,
                                    owner_id: e.target.value ? Number(e.target.value) : null,
                                  }
                                : x
                            )
                          )
                        }
                        className={`w-full bg-transparent border rounded-lg px-2 py-1 text-xs outline-none ${
                          !r.owner_id
                            ? "border-rose-400 bg-rose-50/60 dark:bg-rose-950/30"
                            : "border-gray-200 dark:border-gray-700"
                        }`}
                      >
                        <option value="">
                          {r.raw_owner ? `Unmatched: ${r.raw_owner}` : "Select owner..."}
                        </option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.email})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      {mode === "ticket" ? (
                        <input
                          type="date"
                          value={r.deadline}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.rowId === r.rowId ? { ...x, deadline: e.target.value } : x
                              )
                            )
                          }
                          className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-xs outline-none"
                        />
                      ) : (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={r.days_offset}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.rowId === r.rowId
                                    ? { ...x, days_offset: Number(e.target.value || 0) }
                                    : x
                                )
                              )
                            }
                            className="w-16 bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-xs outline-none"
                          />
                          <span className="text-[10px] text-gray-400">days</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={r.channel}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId ? { ...x, channel: e.target.value } : x
                            )
                          )
                        }
                        className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-xs outline-none"
                      >
                        {channels.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={r.collection_part}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId ? { ...x, collection_part: e.target.value } : x
                            )
                          )
                        }
                        placeholder="Collection / Part"
                        className="w-full bg-transparent border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-xs outline-none"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          setRows((prev) => prev.filter((x) => x.rowId !== r.rowId))
                        }
                        className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                        title="Remove row"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Optional: Also Save Uploaded Tasks to Template when inside a Ticket */}
        {mode === "ticket" && rows.length > 0 && (
          <div className="bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900 rounded-xl p-3 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-purple-900 dark:text-purple-200">
              <Layers size={14} className="text-purple-600" />
              <span>Also save these Excel tasks as a reusable Template?</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={saveMode === "none"}
                  onChange={() => setSaveMode("none")}
                />
                <span>Ticket only</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={saveMode === "existing"}
                  onChange={() => setSaveMode("existing")}
                />
                <span>Append to existing template</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={saveMode === "new"}
                  onChange={() => setSaveMode("new")}
                />
                <span>Create new template</span>
              </label>
            </div>

            {saveMode === "existing" && (
              <select
                value={targetTemplateId}
                onChange={(e) => setTargetTemplateId(e.target.value)}
                className="w-full sm:w-80 bg-white dark:bg-gray-900 border border-purple-300 dark:border-purple-800 rounded-lg px-3 py-1.5 text-xs outline-none"
              >
                <option value="">Select existing template...</option>
                {availableTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.channel || "General"})
                  </option>
                ))}
              </select>
            )}

            {saveMode === "new" && (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="New Template Name (e.g. Myntra SJIT Launch)"
                  className="flex-1 bg-white dark:bg-gray-900 border border-purple-300 dark:border-purple-800 rounded-lg px-3 py-1.5 text-xs outline-none"
                />
                <select
                  value={newTemplateChannel}
                  onChange={(e) => setNewTemplateChannel(e.target.value)}
                  className="sm:w-44 bg-white dark:bg-gray-900 border border-purple-300 dark:border-purple-800 rounded-lg px-3 py-1.5 text-xs outline-none"
                >
                  {channels.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}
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
          <button
            type="button"
            disabled={isSubmitting || rows.length === 0}
            onClick={handleSubmit}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold disabled:opacity-40 flex items-center gap-1.5"
          >
            <CheckCircle2 size={14} />
            {isSubmitting ? "Importing..." : `Import ${rows.length} Task(s)`}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
