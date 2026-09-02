"use client";

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { toast } from "sonner";
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  MessageSquarePlus,
  Package,
  Send,
  Star,
  Ticket,
  Loader2,
  ExternalLink,
} from "lucide-react";
import {
  DeadlineDashboardService,
  type DeadlineDashboardResponse,
  type DashboardPendencyItem,
  type DashboardTicketItem,
} from "@/middleware/services/project-house/deadlineDashboardService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";

// ── Types ────────────────────────────────────────────────────────────────────
type FilterTab = "all" | "pendency" | "pmn" | "customization";

type CombinedItem =
  | DashboardPendencyItem
  | DashboardTicketItem;

// ── Summary Card ─────────────────────────────────────────────────────────────
function SummaryCard({
  label,
  count,
  icon,
  color,
}: {
  label: string;
  count: number;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <div
      className={`rounded-xl border p-4 flex items-center gap-4 ${color}`}
    >
      <div className="rounded-lg p-2.5 bg-white/80 dark:bg-black/20 shadow-sm">
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold">{count}</p>
        <p className="text-sm opacity-80">{label}</p>
      </div>
    </div>
  );
}

// ── Remark Input Component ───────────────────────────────────────────────────
function RemarkInput({
  onSubmit,
  isSubmitting,
}: {
  onSubmit: (remark: string) => void;
  isSubmitting: boolean;
}) {
  const [remark, setRemark] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const handleSubmit = () => {
    if (!remark.trim()) return;
    onSubmit(remark.trim());
    setRemark("");
    setIsOpen(false);
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mt-1"
      >
        <MessageSquarePlus className="h-3.5 w-3.5" />
        Add Comment
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <Textarea
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        placeholder="e.g. BND-0349 raw material not available, can't make today..."
        className="text-sm min-h-[60px] resize-none"
        autoFocus
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSubmit();
          }
          if (e.key === "Escape") setIsOpen(false);
        }}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={handleSubmit}
          disabled={!remark.trim() || isSubmitting}
          className="h-7 text-xs"
        >
          {isSubmitting ? (
            <Loader2 className="h-3 w-3 animate-spin mr-1" />
          ) : (
            <Send className="h-3 w-3 mr-1" />
          )}
          Send
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setIsOpen(false);
            setRemark("");
          }}
          className="h-7 text-xs"
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ── Pendency Card ────────────────────────────────────────────────────────────
function PendencyCard({
  item,
  onAddRemark,
  onUpdateActionable,
  isSubmitting,
  isHighlighted = false,
}: {
  item: DashboardPendencyItem;
  onAddRemark: (remark: string) => void;
  onUpdateActionable: (date?: Date, transporter?: string) => void;
  isSubmitting: boolean;
  isHighlighted?: boolean;
}) {
  const [showRemarks, setShowRemarks] = useState(isHighlighted || false);
  const [showSkus, setShowSkus] = useState(false);
  const hasRemarks = !!item.remarks;

  const [updateDate, setUpdateDate] = useState<Date | undefined>(
    item.actionable_date ? new Date(item.actionable_date) : undefined
  );
  const [updateTransporter, setUpdateTransporter] = useState(item.transporter || "");
  const [isUpdatingDate, setIsUpdatingDate] = useState(false);

  useEffect(() => {
    if (isHighlighted) setShowRemarks(true);
  }, [isHighlighted]);

  const handleUpdate = async () => {
    try {
      setIsUpdatingDate(true);
      await onUpdateActionable(updateDate, updateTransporter);
    } finally {
      setIsUpdatingDate(false);
    }
  };

  const totalQty = item.skus.reduce((sum, s) => sum + (s.total_qty || 0), 0);
  const openQty = item.skus.reduce((sum, s) => sum + (s.open_qty || 0), 0);

  return (
    <div className="rounded-lg border bg-card p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="flex-1 min-w-0">
            {/* Header row */}
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant="outline"
                className="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-200 text-[10px]"
              >
                📦 PENDENCY GROUP
              </Badge>
              {item.priority_flag && (
                <Badge className="bg-amber-500 text-white text-[10px]">
                  <Star className="h-2.5 w-2.5 mr-0.5" />
                  Priority
                </Badge>
              )}
              {item.days_overdue > 0 && (
                <Badge variant="destructive" className="text-[10px]">
                  {item.days_overdue}d overdue
                </Badge>
              )}
            </div>

            {/* Order info */}
            <p className="font-semibold text-sm mt-1 truncate">
              {item.extern_order_no}
            </p>
            {item.customer_name && (
              <p className="text-xs text-muted-foreground truncate">
                {item.customer_name}
              </p>
            )}

            {/* Qty info */}
            <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
              <span>
                Open: <strong className="text-foreground">{openQty}</strong>
              </span>
              <span>
                Total: <strong className="text-foreground">{totalQty}</strong>
              </span>
              <span>
                SKUs: <strong className="text-foreground">{item.skus.length}</strong>
              </span>
            </div>

            {/* Actionable date */}
            {item.actionable_date && (
              <div className="flex items-center gap-1 mt-1.5 text-xs text-muted-foreground">
                <Calendar className="h-3 w-3" />
                <span>
                  Action Date: {new Date(item.actionable_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                  {item.actionable_date_updated_at && (
                    <span className="opacity-80 ml-1">
                      (Set at: {new Date(item.actionable_date_updated_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })})
                    </span>
                  )}
                </span>
              </div>
            )}

            {/* Update Actionable Date & Transporter */}
            <div className="mt-3 p-3 bg-muted/30 rounded-md border text-xs">
              <p className="font-medium mb-2 text-muted-foreground">Update Priority</p>
              <div className="grid gap-2">
                <div className="grid grid-cols-3 items-center gap-2">
                  <span>Action Date:</span>
                  <div className="col-span-2">
                    <DatePicker
                      value={updateDate}
                      onChange={setUpdateDate}
                      className="w-full text-xs h-7"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 items-center gap-2">
                  <span>Transporter:</span>
                  <div className="col-span-2">
                    <Input
                      value={updateTransporter}
                      onChange={(e) => setUpdateTransporter(e.target.value)}
                      placeholder="e.g. Blue Dart"
                      className="h-7 text-xs w-full"
                    />
                  </div>
                </div>
                <Button
                  onClick={handleUpdate}
                  disabled={isUpdatingDate}
                  size="sm"
                  className="h-7 w-full mt-1"
                >
                  {isUpdatingDate ? <Loader2 className="w-3 h-3 animate-spin" /> : "Save"}
                </Button>
                {item.actionable_date_updated_at && (
                  <p className="text-[10px] text-muted-foreground mt-1 text-right">
                    Last updated: {new Date(item.actionable_date_updated_at).toLocaleString("en-IN", {
                      day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
                    })}
                  </p>
                )}
              </div>
            </div>

            {/* SKUs List */}
            <Collapsible open={showSkus} onOpenChange={setShowSkus} className="mt-3 border rounded-md">
              <CollapsibleTrigger className="flex w-full items-center justify-between p-2 text-xs font-medium bg-muted/30 hover:bg-muted/50 rounded-md">
                <span>View SKUs ({item.skus.length})</span>
                {showSkus ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="p-2 space-y-2 border-t max-h-48 overflow-y-auto">
                  {item.skus.map(sku => (
                    <div key={sku.sku} className="flex gap-2 items-center text-xs p-1.5 hover:bg-muted/30 rounded">
                      {sku.image_url ? (
                        <img src={sku.image_url} alt={sku.sku} className="h-8 w-8 rounded border object-cover flex-shrink-0" />
                      ) : (
                        <div className="h-8 w-8 rounded border bg-muted flex items-center justify-center flex-shrink-0">
                          <Package className="h-3 w-3 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{sku.sku}</p>
                        <p className="text-muted-foreground text-[10px] truncate">{sku.product_name}</p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p>Open: {sku.open_qty ?? 0}</p>
                        <p className="text-muted-foreground text-[10px]">Total: {sku.total_qty ?? 0}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>

            {/* Existing remarks */}
            {hasRemarks && (
              <Collapsible open={showRemarks} onOpenChange={setShowRemarks}>
                <CollapsibleTrigger className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mt-2 cursor-pointer">
                  {showRemarks ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                  View Remarks
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className={`mt-1.5 p-2 rounded text-xs whitespace-pre-wrap border-l-2 transition-colors duration-1000 ${isHighlighted
                      ? "bg-green-50 border-green-400 dark:bg-green-900/30 dark:border-green-600"
                      : "bg-muted/50 border-muted-foreground/30"
                    }`}>
                    {item.remarks}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}

            {/* Add remark */}
            <div className="mt-2">
              <RemarkInput onSubmit={onAddRemark} isSubmitting={isSubmitting} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Ticket Card ──────────────────────────────────────────────────────────────
function TicketCard({
  item,
  onAddRemark,
  isSubmitting,
  isHighlighted = false,
}: {
  item: DashboardTicketItem;
  onAddRemark: (remark: string) => void;
  isSubmitting: boolean;
  isHighlighted?: boolean;
}) {
  const router = useRouter();
  const [showRemarks, setShowRemarks] = useState(isHighlighted || false);
  const hasFollowOn = !!item.follow_on_remarks;

  useEffect(() => {
    if (isHighlighted) setShowRemarks(true);
  }, [isHighlighted]);

  const ticketTypeBg =
    item.ticket_type === "PMN" || item.ticket_type === "PMN-Customer-Query"
      ? "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-200"
      : "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300 border-teal-200";

  const statusColor =
    item.status === "In-Progress"
      ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200"
      : item.status === "Raised"
        ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
        : "bg-gray-100 text-gray-800";

  // Total progress
  const totalQty = item.skus.reduce((s, sk) => s + sk.qty, 0);
  const completedQty = item.skus.reduce((s, sk) => s + sk.completed_qty, 0);
  const progressPct = totalQty > 0 ? Math.round((completedQty / totalQty) * 100) : 0;

  return (
    <div className="rounded-lg border bg-card p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          {/* Badges row */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="outline" className={`text-[10px] ${ticketTypeBg}`}>
              🎫 {item.ticket_type}
            </Badge>
            <Badge variant="outline" className={`text-[10px] ${statusColor}`}>
              {item.status}
            </Badge>
            {item.days_overdue > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {item.days_overdue}d overdue
              </Badge>
            )}
          </div>

          {/* Title + navigate */}
          <div className="flex items-center gap-2 mt-1">
            <p className="font-semibold text-sm">
              #{item.project_id} — {item.project_name || "Untitled"}
            </p>
            <button
              onClick={() => {
                const type = item.ticket_type;
                let tab = "bulk";
                if (type === "PMN" || type === "Customization" || type === "NPD" || type === "Order" || type === "Gate-Pass(GP Returnable)") {
                  tab = "marketing";
                } else if (type === "PMN-Customer-Query" || type === "Customization-Customer-Query" || type === "Gate-Pass-Customer-Query" || type === "Order-Customer-Query" || type === "NPD-Customer-Query") {
                  tab = "customer-query";
                } else if (type === "Inventory" || type === "Pendency") {
                  tab = "inventory";
                } else if (type === "Packaging" || type === "Assembling") {
                  tab = "packaging";
                } else if (type === "Repair-Maintenance") {
                  tab = "repair-maintenance";
                }
                router.push(`/project-house/Tickets?tab=${tab}&id=${item.project_id}`);
              }}
              className="text-muted-foreground hover:text-foreground transition-colors"
              title="Open ticket"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Meta info */}
          <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground flex-wrap">
            <span>
              Owner: <strong className="text-foreground">{item.owner_name}</strong>
            </span>
            {item.customer_name && (
              <span>
                Customer: <strong className="text-foreground">{item.customer_name}</strong>
              </span>
            )}
            {item.effective_deadline && (
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {new Date(item.effective_deadline).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            )}
          </div>

          {/* SKU progress */}
          {item.skus.length > 0 && (
            <div className="mt-2">
              <div className="flex items-center gap-2 text-xs mb-1">
                <span className="text-muted-foreground">
                  Progress: {completedQty}/{totalQty} ({progressPct}%)
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {item.skus.map((sk) => (
                  <span
                    key={sk.sku}
                    className="text-[11px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded"
                  >
                    {sk.sku}: {sk.completed_qty}/{sk.qty}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Initial remarks */}
          {item.remarks && (
            <p className="text-xs text-muted-foreground mt-1.5 italic">
              Remarks: {item.remarks}
            </p>
          )}

          {/* Follow-on remarks */}
          {hasFollowOn && (
            <Collapsible open={showRemarks} onOpenChange={setShowRemarks}>
              <CollapsibleTrigger className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mt-1.5 cursor-pointer">
                {showRemarks ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
                View Comments ({item.follow_on_remarks!.split("\n").length})
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className={`mt-1.5 p-2 rounded text-xs whitespace-pre-wrap border-l-2 max-h-40 overflow-y-auto transition-colors duration-1000 ${isHighlighted
                    ? "bg-green-50 border-green-400 dark:bg-green-900/30 dark:border-green-600"
                    : "bg-muted/50 border-muted-foreground/30"
                  }`}>
                  {item.follow_on_remarks}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}

          {/* Add remark */}
          <RemarkInput onSubmit={onAddRemark} isSubmitting={isSubmitting} />
        </div>
      </div>
    </div>
  );
}

// ── Section Component (Today / Overdue / Upcoming) ───────────────────────────
function DashboardSection({
  title,
  icon,
  color,
  borderColor,
  pendencyItems,
  ticketItems,
  onAddPendencyRemark,
  onAddTicketRemark,
  onUpdatePendencyActionable,
  submittingKey,
  highlightedKeys = new Set(),
  defaultOpen = true,
}: {
  title: string;
  icon: React.ReactNode;
  color: string;
  borderColor: string;
  pendencyItems: DashboardPendencyItem[];
  ticketItems: DashboardTicketItem[];
  onAddPendencyRemark: (item: DashboardPendencyItem, remark: string) => void;
  onAddTicketRemark: (item: DashboardTicketItem, remark: string) => void;
  onUpdatePendencyActionable: (item: DashboardPendencyItem, date?: Date, transporter?: string) => void;
  submittingKey: string | null;
  highlightedKeys: Set<string>;
  defaultOpen?: boolean;
}) {
  const totalCount = pendencyItems.length + ticketItems.length;
  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (totalCount === 0) return null;

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger className="w-full">
        <div
          className={`flex items-center justify-between p-3 rounded-lg ${color} border ${borderColor} cursor-pointer hover:opacity-90 transition-opacity`}
        >
          <div className="flex items-center gap-2">
            {icon}
            <h3 className="font-semibold text-sm">{title}</h3>
            <Badge variant="secondary" className="text-xs">
              {totalCount}
            </Badge>
            {pendencyItems.length > 0 && (
              <span className="text-xs opacity-70">
                📦 {pendencyItems.length}
              </span>
            )}
            {ticketItems.length > 0 && (
              <span className="text-xs opacity-70">
                🎫 {ticketItems.length}
              </span>
            )}
          </div>
          {isOpen ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </div>
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="grid gap-3 mt-3 md:grid-cols-2 xl:grid-cols-3">
          {/* Pendency items first */}
          {pendencyItems.map((item) => {
            const key = `p-${item.extern_order_no}`;
            return (
              <PendencyCard
                key={key}
                item={item}
                onAddRemark={(remark) => onAddPendencyRemark(item, remark)}
                onUpdateActionable={(date, transporter) => onUpdatePendencyActionable(item, date, transporter)}
                isSubmitting={submittingKey === key}
                isHighlighted={highlightedKeys.has(key)}
              />
            );
          })}

          {/* Then ticket items */}
          {ticketItems.map((item) => {
            const key = `t-${item.project_id}`;
            return (
              <TicketCard
                key={key}
                item={item}
                onAddRemark={(remark) => onAddTicketRemark(item, remark)}
                isSubmitting={submittingKey === key}
                isHighlighted={highlightedKeys.has(key)}
              />
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
//  Main Dashboard Component
// ═══════════════════════════════════════════════════════════════════════════════
export default function DeadlineDashboardClient() {
  const validationToken = useStore((state) => state.validationToken);
  const router = useRouter();

  const [data, setData] = useState<DeadlineDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [highlightedKeys, setHighlightedKeys] = useState<Set<string>>(new Set());

  // ── Load data ──────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }

    try {
      setIsLoading(true);
      const response = await DeadlineDashboardService.getDashboardData();
      setData(response);
    } catch (error) {
      console.error("Dashboard load error:", error);
      toast.error("Failed to load deadline dashboard.");
    } finally {
      setIsLoading(false);
    }
  }, [validationToken, router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ── Filter logic ───────────────────────────────────────────────────────
  const filteredData = useMemo(() => {
    if (!data) return null;

    const filterTickets = (tickets: DashboardTicketItem[]) => {
      if (activeFilter === "all") return tickets;
      if (activeFilter === "pendency") return [];
      if (activeFilter === "pmn")
        return tickets.filter(
          (t) => t.ticket_type === "PMN" || t.ticket_type === "PMN-Customer-Query",
        );
      if (activeFilter === "customization")
        return tickets.filter(
          (t) =>
            t.ticket_type === "Customization" ||
            t.ticket_type === "Customization-Customer-Query",
        );
      return tickets;
    };

    const filterPendency = (items: DashboardPendencyItem[]) => {
      if (activeFilter === "pendency" || activeFilter === "all") return items;
      return [];
    };

    return {
      pendency: {
        today: filterPendency(data.pendency.today),
        overdue: filterPendency(data.pendency.overdue),
        upcoming: filterPendency(data.pendency.upcoming),
      },
      tickets: {
        today: filterTickets(data.tickets.today),
        overdue: filterTickets(data.tickets.overdue),
        upcoming: filterTickets(data.tickets.upcoming),
      },
    };
  }, [data, activeFilter]);

  // ── Summary counts ─────────────────────────────────────────────────────
  const summaryCounts = useMemo(() => {
    if (!filteredData) return { overdue: 0, today: 0, upcoming: 0 };
    return {
      overdue:
        filteredData.pendency.overdue.length +
        filteredData.tickets.overdue.length,
      today:
        filteredData.pendency.today.length +
        filteredData.tickets.today.length,
      upcoming:
        filteredData.pendency.upcoming.length +
        filteredData.tickets.upcoming.length,
    };
  }, [filteredData]);

  // ── Remark handlers ────────────────────────────────────────────────────
  const handleAddPendencyRemark = useCallback(
    async (item: DashboardPendencyItem, remark: string) => {
      const key = `p-${item.extern_order_no}`;
      setSubmittingKey(key);
      try {
        const res = await DeadlineDashboardService.addRemark({
          type: "pendency",
          extern_order_no: item.extern_order_no,
          remark,
        });
        toast.success(res.message);

        setHighlightedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });

        // Optimistic update
        setData((prev) => {
          if (!prev) return prev;
          const updateItem = (p: DashboardPendencyItem) => {
            if (
              p.extern_order_no === item.extern_order_no
            ) {
              return { ...p, remarks: res.remarks ?? p.remarks };
            }
            return p;
          };
          return {
            ...prev,
            pendency: {
              today: prev.pendency.today.map(updateItem),
              overdue: prev.pendency.overdue.map(updateItem),
              upcoming: prev.pendency.upcoming.map(updateItem),
            },
          };
        });
      } catch (err: any) {
        toast.error("Failed to add remark", { description: err.message });
      } finally {
        setSubmittingKey(null);
      }
    },
    [],
  );

  const handleAddTicketRemark = useCallback(
    async (item: DashboardTicketItem, remark: string) => {
      const key = `t-${item.project_id}`;
      setSubmittingKey(key);
      try {
        const res = await DeadlineDashboardService.addRemark({
          type: "ticket",
          ticket_id: item.project_id,
          remark,
        });
        toast.success(res.message);

        setHighlightedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });

        // Optimistic update
        setData((prev) => {
          if (!prev) return prev;
          const updateItem = (t: DashboardTicketItem) => {
            if (t.project_id === item.project_id) {
              return {
                ...t,
                follow_on_remarks: res.follow_on_remarks ?? t.follow_on_remarks,
              };
            }
            return t;
          };
          return {
            ...prev,
            tickets: {
              today: prev.tickets.today.map(updateItem),
              overdue: prev.tickets.overdue.map(updateItem),
              upcoming: prev.tickets.upcoming.map(updateItem),
            },
          };
        });
      } catch (err: any) {
        toast.error("Failed to add remark", { description: err.message });
      } finally {
        setSubmittingKey(null);
      }
    },
    [],
  );

  const handleUpdatePendencyActionable = useCallback(
    async (item: DashboardPendencyItem, date?: Date, transporter?: string) => {
      try {
        const formattedDate = date ? format(date, "yyyy-MM-dd") : undefined;
        // Update all SKUs in this pendency group
        const itemsToUpdate = item.skus.map((s) => ({
          extern_order_no: item.extern_order_no,
          sku: s.sku,
        }));

        await OrderSkuService.updatePriority({
          items: itemsToUpdate,
          priority_flag: item.priority_flag, // retain existing priority flag
          actionable_date: formattedDate,
          transporter: transporter || undefined,
        });

        toast.success(`Priority updated for ${item.extern_order_no}`);
        // Refresh the dashboard to bucket correctly
        loadData();
      } catch (err: any) {
        toast.error("Failed to update priority", { description: err.message });
      }
    },
    [loadData]
  );

  // ── Loading state ──────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="p-4 space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-10 w-96" />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (!filteredData) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        <p>No data available.</p>
        <Button onClick={loadData} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="p-4 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <h2 className="text-2xl font-bold tracking-tight">
            Deadline Dashboard
          </h2>
          <Tabs
            value={activeFilter}
            onValueChange={(v) => setActiveFilter(v as FilterTab)}
          >
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="pendency">📦 Pendency</TabsTrigger>
              <TabsTrigger value="pmn">🎫 PMN</TabsTrigger>
              <TabsTrigger value="customization">🎨 Customization</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <Button variant="outline" onClick={loadData} size="sm">
          Refresh
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <SummaryCard
          label="Overdue"
          count={summaryCounts.overdue}
          icon={<AlertTriangle className="h-5 w-5 text-red-600" />}
          color="bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800"
        />
        <SummaryCard
          label="Due Today"
          count={summaryCounts.today}
          icon={<Clock className="h-5 w-5 text-amber-600" />}
          color="bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800"
        />
        <SummaryCard
          label="Upcoming"
          count={summaryCounts.upcoming}
          icon={<Calendar className="h-5 w-5 text-blue-600" />}
          color="bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800"
        />
      </div>

      {/* Sections */}
      <div className="space-y-5">
        {/* 1. OVERDUE (shown first — most urgent) */}
        <DashboardSection
          title="Overdue"
          icon={<AlertTriangle className="h-4 w-4 text-red-600" />}
          color="bg-red-50/60 dark:bg-red-950/20"
          borderColor="border-red-200 dark:border-red-800"
          pendencyItems={filteredData.pendency.overdue}
          ticketItems={filteredData.tickets.overdue}
          onAddPendencyRemark={handleAddPendencyRemark}
          onAddTicketRemark={handleAddTicketRemark}
          onUpdatePendencyActionable={handleUpdatePendencyActionable}
          submittingKey={submittingKey}
          highlightedKeys={highlightedKeys}
          defaultOpen={true}
        />

        {/* 2. TODAY */}
        <DashboardSection
          title="Due Today"
          icon={<Clock className="h-4 w-4 text-amber-600" />}
          color="bg-amber-50/60 dark:bg-amber-950/20"
          borderColor="border-amber-200 dark:border-amber-800"
          pendencyItems={filteredData.pendency.today}
          ticketItems={filteredData.tickets.today}
          onAddPendencyRemark={handleAddPendencyRemark}
          onAddTicketRemark={handleAddTicketRemark}
          onUpdatePendencyActionable={handleUpdatePendencyActionable}
          submittingKey={submittingKey}
          highlightedKeys={highlightedKeys}
          defaultOpen={true}
        />

        {/* 3. UPCOMING */}
        <DashboardSection
          title="Upcoming"
          icon={<Calendar className="h-4 w-4 text-blue-600" />}
          color="bg-blue-50/60 dark:bg-blue-950/20"
          borderColor="border-blue-200 dark:border-blue-800"
          pendencyItems={filteredData.pendency.upcoming}
          ticketItems={filteredData.tickets.upcoming}
          onAddPendencyRemark={handleAddPendencyRemark}
          onAddTicketRemark={handleAddTicketRemark}
          onUpdatePendencyActionable={handleUpdatePendencyActionable}
          submittingKey={submittingKey}
          highlightedKeys={highlightedKeys}
          defaultOpen={false}
        />
      </div>

      {/* Empty state */}
      {summaryCounts.overdue === 0 &&
        summaryCounts.today === 0 &&
        summaryCounts.upcoming === 0 && (
          <div className="text-center py-12 text-muted-foreground">
            <Ticket className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="text-lg font-medium">No items found</p>
            <p className="text-sm">
              {activeFilter !== "all"
                ? "Try changing the filter to see more items."
                : "No priority pendency items or PMN/Customization tickets with deadlines."}
            </p>
          </div>
        )}
    </div>
  );
}
