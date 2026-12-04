"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Link2,
  Search,
  CheckSquare,
  Square,
  RefreshCcw,
  Layers,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { NpdTicketServices } from "@/middleware/services/project-house/NpdTicketServices";

interface LinkTasksAcrossTicketsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "from_ticket" | "to_tickets";
  currentTicketId: number;
  currentTicketName?: string;
  sourceTask?: any | null; // Used when mode === "to_tickets"
  onCompleted: () => void;
}

export default function LinkTasksAcrossTicketsModal({
  open,
  onOpenChange,
  mode,
  currentTicketId,
  currentTicketName,
  sourceTask,
  onCompleted,
}: LinkTasksAcrossTicketsModalProps) {
  const [ticketSearch, setTicketSearch] = useState("");
  const [taskSearch, setTaskSearch] = useState("");
  const [selectedSourceTicketId, setSelectedSourceTicketId] = useState<number | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [selectedTargetTicketIds, setSelectedTargetTicketIds] = useState<number[]>([]);
  const [linkMode, setLinkMode] = useState<"sync" | "copy">("sync");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: ticketsRes, isLoading: isLoadingTickets } = useQuery({
    queryKey: ["npd-tickets-all-for-linking"],
    queryFn: async () => {
      const res = await NpdTicketServices.getAllNpdTickets();
      return Array.isArray(res) ? res : res?.data || [];
    },
    enabled: open,
    staleTime: 1000 * 60,
  });

  const otherTickets = useMemo(() => {
    const list = Array.isArray(ticketsRes) ? ticketsRes : [];
    return list
      .filter(
        (t: any) =>
          Number(t.id) !== Number(currentTicketId) &&
          ["In-Progress", "Pending Approval"].includes(t.status)
      )
      .filter((t: any) => {
        if (!ticketSearch.trim()) return true;
        const q = ticketSearch.toLowerCase().trim();
        return (
          String(t.id).includes(q) ||
          (t.project_name || "").toLowerCase().includes(q) ||
          (t.collection || "").toLowerCase().includes(q) ||
          (t.main_sku || "").toLowerCase().includes(q) ||
          (t.main_product_name || "").toLowerCase().includes(q)
        );
      });
  }, [ticketsRes, currentTicketId, ticketSearch]);

  const { data: sourceTicketTasks = [], isLoading: isLoadingSourceTasks } = useQuery({
    queryKey: ["npd-tasks", selectedSourceTicketId],
    queryFn: () => NpdTicketServices.getTasks(selectedSourceTicketId as number),
    enabled: open && mode === "from_ticket" && Boolean(selectedSourceTicketId),
  });

  const filteredSourceTasks = useMemo(() => {
    const list = Array.isArray(sourceTicketTasks) ? sourceTicketTasks : [];
    if (!taskSearch.trim()) return list;
    const q = taskSearch.toLowerCase().trim();
    return list.filter(
      (tk: any) =>
        (tk.task_details || "").toLowerCase().includes(q) ||
        (tk.task_type || "").toLowerCase().includes(q) ||
        (tk.owner_name || "").toLowerCase().includes(q)
    );
  }, [sourceTicketTasks, taskSearch]);

  const handleToggleTask = (id: number) => {
    setSelectedTaskIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleToggleTargetTicket = (id: number) => {
    setSelectedTargetTicketIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      if (mode === "from_ticket") {
        if (!selectedSourceTicketId || selectedTaskIds.length === 0) {
          toast.error("Please choose a ticket and select at least one task");
          setIsSubmitting(false);
          return;
        }
        const res = await NpdTicketServices.linkTasksFromTicket(currentTicketId, {
          source_ticket_id: selectedSourceTicketId,
          source_task_ids: selectedTaskIds,
          link_mode: linkMode,
          skip_duplicates: true,
        });
        toast.success(res?.message || "Tasks linked successfully!");
      } else {
        if (!sourceTask?.id || selectedTargetTicketIds.length === 0) {
          toast.error("Please select at least one target NPD ticket");
          setIsSubmitting(false);
          return;
        }
        const res = await NpdTicketServices.linkTaskToTickets(sourceTask.id, {
          target_ticket_ids: selectedTargetTicketIds,
          sync_status: linkMode === "sync",
        });
        toast.success(res?.message || "Task linked to selected tickets!");
      }
      setSelectedTaskIds([]);
      setSelectedTargetTicketIds([]);
      onCompleted();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to link tasks across tickets");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        style={{ display: "flex", flexDirection: "column", maxHeight: "88vh" }}
        className="max-w-4xl max-h-[88vh] !flex !flex-col gap-0 p-0 overflow-hidden bg-white dark:bg-gray-900"
      >
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <Link2 size={18} className="text-indigo-600" />
            {mode === "from_ticket"
              ? `Import / Link Existing Tasks into #${currentTicketId}`
              : `Link Task to Other NPD Ticket(s)`}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {mode === "from_ticket"
              ? `Pick another NPD ticket, check the existing tasks you want in #${currentTicketId} (${currentTicketName || "this ticket"}), and keep statuses synced or copy independently.`
              : `Link "${sourceTask?.task_details || "task"}" from Ticket #${currentTicketId} into other NPD tickets so teams can track shared progress together.`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4">
          {mode === "from_ticket" ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Left: Ticket selector */}
              <div className="md:col-span-5 flex flex-col gap-2">
                <label className="text-[11px] font-black uppercase text-gray-500">
                  1. Select Source NPD Ticket
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    placeholder="Search ticket #ID, SKU, name..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1 border border-gray-100 dark:border-gray-800 rounded-xl p-2 bg-gray-50/40 dark:bg-gray-900/30">
                  {isLoadingTickets ? (
                    <p className="text-xs text-gray-400 py-8 text-center">Loading tickets...</p>
                  ) : otherTickets.length === 0 ? (
                    <p className="text-xs text-gray-400 py-8 text-center">
                      No matching In-Progress or Pending Approval tickets
                    </p>
                  ) : (
                    otherTickets.map((t: any) => {
                      const active = selectedSourceTicketId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedSourceTicketId(t.id);
                            setSelectedTaskIds([]);
                          }}
                          className={`w-full text-left p-2.5 rounded-xl border text-xs transition-all ${
                            active
                              ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 ring-2 ring-indigo-500/20"
                              : "border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-indigo-700 dark:text-indigo-300">
                              #{t.id} &bull; {t.project_name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-bold">
                              {t.status}
                            </span>
                          </div>
                          {(t.main_product_name || t.collection) && (
                            <p className="text-[10px] text-gray-500 truncate mt-0.5">
                              {t.main_product_name || t.collection}
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Tasks checklist */}
              <div className="md:col-span-7 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black uppercase text-gray-500">
                    2. Select Tasks to Link / Copy ({selectedTaskIds.length} selected)
                  </label>
                  {filteredSourceTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedTaskIds.length === filteredSourceTasks.length) {
                          setSelectedTaskIds([]);
                        } else {
                          setSelectedTaskIds(filteredSourceTasks.map((tk: any) => tk.id));
                        }
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      {selectedTaskIds.length === filteredSourceTasks.length
                        ? "Uncheck All"
                        : "Select All"}
                    </button>
                  )}
                </div>

                {selectedSourceTicketId && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      placeholder="Filter tasks in selected ticket..."
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
                    />
                  </div>
                )}

                <div className="max-h-64 overflow-y-auto space-y-1.5 border border-gray-200 dark:border-gray-800 rounded-xl p-2 bg-gray-50/40 dark:bg-gray-900/30">
                  {!selectedSourceTicketId ? (
                    <div className="py-16 text-center text-xs text-gray-400">
                      <ArrowRight size={20} className="mx-auto mb-1 opacity-40" />
                      Select a source NPD ticket on the left to browse its tasks
                    </div>
                  ) : isLoadingSourceTasks ? (
                    <p className="text-xs text-gray-400 py-12 text-center">Loading tasks...</p>
                  ) : filteredSourceTasks.length === 0 ? (
                    <p className="text-xs text-gray-400 py-12 text-center">
                      No tasks found in Ticket #{selectedSourceTicketId}
                    </p>
                  ) : (
                    filteredSourceTasks.map((tk: any) => {
                      const checked = selectedTaskIds.includes(tk.id);
                      return (
                        <div
                          key={tk.id}
                          onClick={() => handleToggleTask(tk.id)}
                          className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2.5 text-xs transition-all ${
                            checked
                              ? "bg-white dark:bg-gray-900 border-indigo-400"
                              : "bg-white/60 dark:bg-gray-900/40 border-gray-200 dark:border-gray-800 opacity-75"
                          }`}
                        >
                          {checked ? (
                            <CheckSquare size={15} className="text-indigo-600 shrink-0 mt-0.5" />
                          ) : (
                            <Square size={15} className="text-gray-400 shrink-0 mt-0.5" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-gray-900 dark:text-white">
                              {tk.task_details}
                            </p>
                            <div className="flex items-center gap-2 flex-wrap mt-1 text-[10px] text-gray-500">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold">
                                {tk.task_type || "General"}
                              </span>
                              <span>{tk.owner_name || "Owner"}</span>
                              <span>&bull; {tk.status}</span>
                              {Array.isArray(tk.linked_skus) && tk.linked_skus.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                                  {tk.linked_skus.map((s: any) => s.sku).join(", ")}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* mode === "to_tickets" */
            <div className="space-y-3">
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 rounded-xl p-3 text-xs">
                <p className="font-black text-indigo-950 dark:text-indigo-200">
                  Task: {sourceTask?.task_details}
                </p>
                <p className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5">
                  Dept: {sourceTask?.task_type || "General"} &bull; Owner:{" "}
                  {sourceTask?.owner_name || "Unassigned"} &bull; Deadline:{" "}
                  {sourceTask?.deadline || "N/A"}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ticketSearch}
                    onChange={(e) => setTicketSearch(e.target.value)}
                    placeholder="Search target NPD tickets by #ID, SKU, or name..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl outline-none"
                  />
                </div>
                <span className="text-xs font-bold text-indigo-600">
                  {selectedTargetTicketIds.length} ticket(s) selected
                </span>
              </div>

              <div className="max-h-64 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 border border-gray-200 dark:border-gray-800 rounded-xl p-2.5 bg-gray-50/40 dark:bg-gray-900/30">
                {otherTickets.map((t: any) => {
                  const checked = selectedTargetTicketIds.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      onClick={() => handleToggleTargetTicket(t.id)}
                      className={`p-2.5 rounded-xl border cursor-pointer flex items-start gap-2 text-xs transition-all ${
                        checked
                          ? "bg-white dark:bg-gray-900 border-indigo-500 ring-1 ring-indigo-500/30"
                          : "bg-white/70 dark:bg-gray-900/50 border-gray-200 dark:border-gray-800"
                      }`}
                    >
                      {checked ? (
                        <CheckSquare size={15} className="text-indigo-600 shrink-0 mt-0.5" />
                      ) : (
                        <Square size={15} className="text-gray-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900 dark:text-white truncate">
                          #{t.id} &bull; {t.project_name}
                        </p>
                        <p className="text-[10px] text-gray-500 truncate">
                          {t.main_product_name || t.collection || t.status}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sync vs Copy Option */}
          <div className="bg-slate-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-3 flex flex-wrap items-center gap-4 text-xs">
            <span className="font-black text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
              <Layers size={14} className="text-indigo-600" /> Link Mode:
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
              <input
                type="radio"
                checked={linkMode === "sync"}
                onChange={() => setLinkMode("sync")}
              />
              <span>Link &amp; Keep Status Synced (completing one updates linked ticket)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
              <input
                type="radio"
                checked={linkMode === "copy"}
                onChange={() => setLinkMode("copy")}
              />
              <span>Copy Independently (separate status per ticket)</span>
            </label>
          </div>
        </div>

        <DialogFooter className="px-6 py-3.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900/90 shrink-0 gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
            className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              isSubmitting ||
              (mode === "from_ticket"
                ? !selectedSourceTicketId || selectedTaskIds.length === 0
                : selectedTargetTicketIds.length === 0)
            }
            onClick={handleConfirm}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold disabled:opacity-40 flex items-center gap-1.5"
          >
            {isSubmitting ? (
              <>
                <RefreshCcw size={13} className="animate-spin" />
                <span>Linking...</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={14} />
                <span>
                  {mode === "from_ticket"
                    ? `${linkMode === "sync" ? "Link" : "Copy"} ${selectedTaskIds.length} Task(s)`
                    : `Link to ${selectedTargetTicketIds.length} Ticket(s)`}
                </span>
              </>
            )}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
