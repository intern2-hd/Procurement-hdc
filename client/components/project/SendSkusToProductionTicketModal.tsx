"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Factory,
  Plus,
  Search,
  Check,
  Loader2,
  Package,
  Trash2,
  Calendar,
  ExternalLink,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";
import { UsersService } from "@/middleware";

export interface ProductionPushSkuItem {
  product_id: number;
  sku: string;
  name?: string;
  uom?: string;
  qty?: number;
}

interface SendSkusToProductionTicketModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  npdTicketId: number;
  npdTicketName?: string;
  defaultDeadline?: string | null;
  defaultOwnerId?: number | null;
  initialSkus: ProductionPushSkuItem[];
  initialMode?: "add_to_existing" | "create_new";
  onCompleted: (result?: any) => void;
}

export default function SendSkusToProductionTicketModal({
  open,
  onOpenChange,
  npdTicketId,
  npdTicketName,
  defaultDeadline,
  defaultOwnerId,
  initialSkus,
  initialMode = "add_to_existing",
  onCompleted,
}: SendSkusToProductionTicketModalProps) {
  const [mode, setMode] = useState<"add_to_existing" | "create_new">(initialMode);
  const [skuRows, setSkuRows] = useState<Array<ProductionPushSkuItem & { qty: number }>>([]);

  // Existing ticket mode state
  const [ticketSearch, setTicketSearch] = useState("");
  const [showAllActiveDepts, setShowAllActiveDepts] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [qtyMode, setQtyMode] = useState<"increment" | "set">("increment");

  // New ticket mode state
  const [projectName, setProjectName] = useState("");
  const [ticketType, setTicketType] = useState("Inventory");
  const [assignedDept, setAssignedDept] = useState("Production");
  const [ownerId, setOwnerId] = useState<string>("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [location, setLocation] = useState("Ahmedabad");
  const [remarks, setRemarks] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch active production/inventory tickets
  const { data: activeTicketsRaw = [], isLoading: isLoadingTickets } = useQuery({
    queryKey: ["npd-active-production-tickets", showAllActiveDepts],
    queryFn: async () => {
      const res = await NpdTicketServices.getActiveProductionTickets({
        all_active: showAllActiveDepts,
      });
      return Array.isArray(res) ? res : res?.data || [];
    },
    enabled: open,
    staleTime: 1000 * 20,
  });

  // Fetch users list for new ticket owner
  const { data: usersRaw = [] } = useQuery({
    queryKey: ["users-dropdown"],
    queryFn: async () => {
      const res = await UsersService.getAllUser();
      return Array.isArray(res) ? res : res?.data || [];
    },
    enabled: open,
    staleTime: 1000 * 60 * 5,
  });

  const usersList: any[] = useMemo(() => {
    const raw = (usersRaw as any)?.users || usersRaw;
    return Array.isArray(raw) ? raw : [];
  }, [usersRaw]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    const normalized = (initialSkus || [])
      .filter((s) => Number(s.product_id) > 0)
      .map((s) => ({
        ...s,
        qty: s.qty && Number(s.qty) > 0 ? Number(s.qty) : 1,
        uom: s.uom || "PCS",
      }));
    setSkuRows(normalized);

    const skuPreview = normalized.slice(0, 2).map((s) => s.sku).join(", ");
    const baseName = npdTicketName || `NPD #${npdTicketId}`;
    setProjectName(skuPreview ? `${baseName} (${skuPreview})` : baseName);

    if (defaultDeadline) {
      setDeadlineDate(defaultDeadline);
    } else {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      setDeadlineDate(d.toISOString().slice(0, 10));
    }

    setTicketType("Inventory");
    setAssignedDept("Production");
    setRemarks("");
    setSelectedTicketId(null);
    setTicketSearch("");
  }, [open, initialSkus, initialMode, npdTicketId, npdTicketName, defaultDeadline]);

  useEffect(() => {
    if (!open || ownerId) return;
    const prodLead = usersList.find((u: any) =>
      String(u.email || "").toLowerCase().includes("kusum")
    );
    if (prodLead?.id) {
      setOwnerId(String(prodLead.id));
    } else if (defaultOwnerId) {
      setOwnerId(String(defaultOwnerId));
    } else if (usersList[0]?.id) {
      setOwnerId(String(usersList[0].id));
    }
  }, [open, usersList, defaultOwnerId, ownerId]);

  const filteredActiveTickets = useMemo(() => {
    const list = Array.isArray(activeTicketsRaw) ? activeTicketsRaw : [];
    if (!ticketSearch.trim()) return list;
    const q = ticketSearch.toLowerCase().trim();
    return list.filter((tk: any) => {
      const hay = `${tk.ticket_id} ${tk.project_name || ""} ${tk.ticket_type || ""} ${tk.assigned_department || ""} ${tk.status || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeTicketsRaw, ticketSearch]);

  const selectedActiveTicketObj = useMemo(
    () =>
      filteredActiveTickets.find((t: any) => Number(t.ticket_id) === Number(selectedTicketId)) ||
      (Array.isArray(activeTicketsRaw)
        ? activeTicketsRaw.find((t: any) => Number(t.ticket_id) === Number(selectedTicketId))
        : null) ||
      null,
    [filteredActiveTickets, activeTicketsRaw, selectedTicketId]
  );

  const handleQtyChange = (productId: number, val: string) => {
    const parsed = Math.max(1, parseInt(val || "1", 10) || 1);
    setSkuRows((prev) =>
      prev.map((r) => (r.product_id === productId ? { ...r, qty: parsed } : r))
    );
  };

  const handleRemoveSku = (productId: number) => {
    setSkuRows((prev) => prev.filter((r) => r.product_id !== productId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (skuRows.length === 0) {
      toast.error("Please include at least one valid Master SKU");
      return;
    }

    if (mode === "add_to_existing" && !selectedTicketId) {
      toast.error("Please select an active Production/Inventory ticket");
      return;
    }
    if (mode === "create_new") {
      if (!projectName.trim()) {
        toast.error("Please enter a Ticket / Project name");
        return;
      }
      if (!ownerId) {
        toast.error("Please select a Ticket Owner");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const payload =
        mode === "add_to_existing"
          ? {
              mode: "add_to_existing" as const,
              target_ticket_id: selectedTicketId as number,
              qty_mode: qtyMode,
              skus: skuRows.map((r) => ({
                sku_id: r.product_id,
                qty: Number(r.qty) || 1,
                uom: r.uom || "PCS",
              })),
            }
          : {
              mode: "create_new" as const,
              project_name: projectName.trim(),
              ticket_type: ticketType,
              assigned_department: assignedDept,
              owner_id: Number(ownerId),
              deadline_date: deadlineDate || undefined,
              location,
              remarks: remarks.trim() || undefined,
              skus: skuRows.map((r) => ({
                sku_id: r.product_id,
                qty: Number(r.qty) || 1,
                uom: r.uom || "PCS",
              })),
            };

      const res = await NpdTicketServices.pushSkusToProductionTicket(npdTicketId, payload);
      toast.success(
        res?.message ||
          (mode === "add_to_existing"
            ? `Added SKU(s) to Ticket #${selectedTicketId}`
            : `Created new ${ticketType} Ticket`)
      );
      onCompleted(res);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to update Production / Inventory ticket");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        style={{ display: "flex", flexDirection: "column", maxHeight: "88vh" }}
        className="max-w-3xl max-h-[88vh] !flex !flex-col gap-0 p-0 overflow-hidden bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl"
      >
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base font-black text-gray-900 dark:text-white">
            <Factory size={18} className="text-amber-600" />
            Send Linked SKU(s) to Production / Inventory Ticket
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-500">
            Add SKU quantities into an active Production ticket or create a new Production - Inventory ticket directly from NPD #{npdTicketId}.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4 text-xs"
        >
          {/* Mode Switch */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-gray-100 dark:bg-gray-800">
            <button
              type="button"
              onClick={() => setMode("add_to_existing")}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === "add_to_existing"
                  ? "bg-white dark:bg-gray-900 text-indigo-700 dark:text-indigo-300 shadow-xs"
                  : "text-gray-500 hover:text-gray-800 dark:text-gray-400"
              }`}
            >
              Add SKU + Qty to Active Ticket
            </button>
            <button
              type="button"
              onClick={() => setMode("create_new")}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                mode === "create_new"
                  ? "bg-white dark:bg-gray-900 text-amber-700 dark:text-amber-300 shadow-xs"
                  : "text-gray-500 hover:text-gray-800 dark:text-gray-400"
              }`}
            >
              + Create New Production / Inventory Ticket
            </button>
          </div>

          {/* Selected SKUs & Qty Table */}
          <div className="bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/60 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                <Package size={13} /> SKUs &amp; Quantities ({skuRows.length})
              </span>
              {selectedActiveTicketObj && mode === "add_to_existing" && (
                <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  Target: Ticket #{selectedActiveTicketObj.ticket_id}
                </span>
              )}
            </div>

            {skuRows.length > 0 ? (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {skuRows.map((row) => {
                  const existingInTarget =
                    mode === "add_to_existing" && selectedActiveTicketObj?.skus_map
                      ? selectedActiveTicketObj.skus_map[String(row.product_id)]
                      : null;

                  return (
                    <div
                      key={row.product_id}
                      className="flex items-center justify-between gap-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-indigo-700 dark:text-indigo-300">
                            {row.sku}
                          </span>
                          {existingInTarget && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              Already on #{selectedActiveTicketObj.ticket_id}: {existingInTarget.qty} {existingInTarget.uom}
                            </span>
                          )}
                        </div>
                        {row.name && (
                          <p className="text-[11px] text-gray-500 truncate">{row.name}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="text-[10px] font-bold uppercase text-gray-400">
                          {mode === "add_to_existing" && existingInTarget && qtyMode === "increment"
                            ? "Add Qty:"
                            : "Qty:"}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={row.qty}
                          onChange={(e) => handleQtyChange(row.product_id, e.target.value)}
                          className="w-20 px-2 py-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-black text-center outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <span className="text-[11px] font-bold text-gray-500 w-10">
                          {row.uom || "PCS"}
                        </span>
                        {skuRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSku(row.product_id)}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                            title="Remove SKU"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-rose-600 font-semibold">
                No valid Product Master SKUs selected. Link the SKU to Product Master first.
              </p>
            )}
          </div>

          {mode === "add_to_existing" ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    placeholder="Search active Production / Inventory tickets by #ID, name, type..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-600 dark:text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAllActiveDepts}
                    onChange={(e) => setShowAllActiveDepts(e.target.checked)}
                  />
                  Include all active departments
                </label>
              </div>

              <div className="flex items-center gap-3 bg-gray-50 dark:bg-gray-800/40 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800">
                <span className="text-[11px] font-bold text-gray-600 dark:text-gray-300">
                  If SKU already exists in ticket:
                </span>
                <label className="flex items-center gap-1 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="radio"
                    name="qtyMode"
                    checked={qtyMode === "increment"}
                    onChange={() => setQtyMode("increment")}
                  />
                  Add (+ Qty)
                </label>
                <label className="flex items-center gap-1 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="radio"
                    name="qtyMode"
                    checked={qtyMode === "set"}
                    onChange={() => setQtyMode("set")}
                  />
                  Replace Exact Qty
                </label>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5 border border-gray-200 dark:border-gray-800 rounded-xl p-2 bg-gray-50/40 dark:bg-gray-900/30">
                {isLoadingTickets ? (
                  <p className="text-xs text-gray-400 text-center py-6">
                    Loading active production tickets...
                  </p>
                ) : filteredActiveTickets.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-6">
                    No active Production / Inventory tickets match. Try switching to &quot;+ Create New Production / Inventory Ticket&quot;.
                  </p>
                ) : (
                  filteredActiveTickets.map((tk: any) => {
                    const isSelected = Number(selectedTicketId) === Number(tk.ticket_id);
                    return (
                      <div
                        key={tk.ticket_id}
                        onClick={() => setSelectedTicketId(Number(tk.ticket_id))}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 ring-2 ring-indigo-500/20"
                            : "border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50"
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-xs text-indigo-700 dark:text-indigo-300">
                              #{tk.ticket_id}
                            </span>
                            <span className="font-bold text-gray-900 dark:text-white truncate">
                              {tk.project_name}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              {tk.ticket_type}
                            </span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                              {tk.assigned_department}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-gray-500">
                            <span>Status: <strong>{tk.status}</strong></span>
                            <span>SKUs: <strong>{tk.sku_count}</strong></span>
                            {tk.deadline_date && <span>Due: {tk.deadline_date}</span>}
                            {tk.owner_name && <span>Owner: {tk.owner_name}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={`/project-house/Tickets/${tk.ticket_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50"
                            title={`Open Ticket #${tk.ticket_id}`}
                          >
                            <ExternalLink size={13} />
                          </a>
                          {isSelected && <Check size={16} className="text-indigo-600" />}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            /* mode === "create_new" */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50/70 dark:bg-gray-800/30 border border-gray-200 dark:border-gray-800 p-4 rounded-xl">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300">
                  Ticket / Project Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Copper Mascara Batch 1"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold outline-none focus:ring-2 focus:ring-amber-500"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300">
                  Ticket Type
                </label>
                <select
                  value={ticketType}
                  onChange={(e) => setTicketType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold outline-none"
                >
                  <option value="Inventory">Inventory (Production - Inventory)</option>
                  <option value="Bulk">Bulk</option>
                  <option value="NPD">NPD</option>
                  <option value="Pendency">Pendency</option>
                  <option value="Assembling">Assembling</option>
                  <option value="Customization">Customization</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300">
                  Assigned Department
                </label>
                <select
                  value={assignedDept}
                  onChange={(e) => setAssignedDept(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold outline-none"
                >
                  <option value="Production">Production</option>
                  <option value="WH-Inventory">WH-Inventory</option>
                  <option value="WH-Packaging">WH-Packaging</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300">
                  Ticket Owner <span className="text-rose-500">*</span>
                </label>
                <select
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold outline-none"
                  required
                >
                  <option value="">Select owner...</option>
                  {usersList.map((u: any) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.email || u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300 flex items-center gap-1">
                  <Calendar size={11} /> Target Deadline
                </label>
                <input
                  type="date"
                  value={deadlineDate}
                  onChange={(e) => setDeadlineDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300">
                  Location
                </label>
                <select
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold outline-none"
                >
                  <option value="Ahmedabad">Ahmedabad</option>
                  <option value="Delhi">Delhi</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-600 dark:text-gray-300">
                  Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional production / inventory instructions..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs outline-none"
                />
              </div>
            </div>
          )}

          <DialogFooter className="pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || skuRows.length === 0 || (mode === "add_to_existing" && !selectedTicketId)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-amber-500/20 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  {mode === "add_to_existing" ? "Adding SKU(s)..." : "Creating Ticket..."}
                </>
              ) : mode === "add_to_existing" ? (
                <>
                  <Check size={14} /> Add SKU(s) to Active Ticket
                </>
              ) : (
                <>
                  <Plus size={14} /> Create {ticketType} Ticket
                </>
              )}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
