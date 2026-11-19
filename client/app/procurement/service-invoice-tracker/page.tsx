"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format, parseISO, isBefore, startOfDay } from "date-fns";
import {
  CalendarIcon,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import useStore from "@/stores/authStore";
import { withAuth } from "@/components/auth/withAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ServiceInvoiceService,
  SERVICE_INVOICE_STATUSES,
  type ServiceInvoiceMessage,
  type ServiceInvoice,
  type ServiceInvoicePurchaseOrder,
  type ServiceInvoiceStatus,
  type ServiceInvoiceUser,
} from "@/middleware";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

function displayDate(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return format(parseISO(value), "dd MMM yyyy");
  } catch {
    return value;
  }
}

function displayMessageTime(value: string) {
  try {
    return format(parseISO(value), "dd MMM yyyy, h:mm a");
  } catch {
    return value;
  }
}

function displayUserName(value: string | null | undefined) {
  if (!value || !value.trim()) return "Unnamed user";
  const trimmed = value.trim();
  if (trimmed.includes("@")) {
    const prefix = trimmed.split("@")[0];
    const parts = prefix.replace(/[._]/g, " ").split(/\s+/).filter(Boolean);
    return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
  }
  if (trimmed.includes(".") && !trimmed.includes(" ")) {
    const parts = trimmed.split(".").filter(Boolean);
    return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
  }
  return trimmed;
}

function containsSearchTerms(value: string, search: string) {
  const normalizedValue = value.toLowerCase();
  const searchTerms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return searchTerms.every((term) => normalizedValue.includes(term));
}

type ServiceInvoiceEdit = {
  assignedTo: string;
  status: ServiceInvoiceStatus;
  purchaseBookingVoucherNumber: string;
  paymentUtr: string;
  paymentAmount: string;
  paymentDate: string;
};

function createInvoiceEdit(invoice: ServiceInvoice): ServiceInvoiceEdit {
  return {
    assignedTo: invoice.assigned_to === null ? "unassigned" : String(invoice.assigned_to),
    status: invoice.status,
    purchaseBookingVoucherNumber: invoice.purchase_booking_voucher_number || "",
    paymentUtr: invoice.payment_utr || "",
    paymentAmount: invoice.payment_amount == null ? "" : String(invoice.payment_amount),
    paymentDate: invoice.payment_date || "",
  };
}

function ServiceInvoiceTrackerPage() {
  const currentUser = useStore((state) => state.user);
  const [invoices, setInvoices] = useState<ServiceInvoice[]>([]);
  const [activeTab, setActiveTab] = useState<"all" | ServiceInvoiceStatus>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [users, setUsers] = useState<ServiceInvoiceUser[]>([]);
  const [vendors, setVendors] = useState<string[]>([]);
  const [isLoadingVendors, setIsLoadingVendors] = useState(false);
  const [isVendorSuggestionsOpen, setIsVendorSuggestionsOpen] = useState(false);
  const vendorDropdownRef = useRef<HTMLDivElement>(null);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [purchaseBookingDueDate, setPurchaseBookingDueDate] = useState("");
  const [uploadAssignee, setUploadAssignee] = useState("uploader");
  const [uploadStatus, setUploadStatus] = useState<ServiceInvoiceStatus>("Invoice Uploaded");
  const [uploadComment, setUploadComment] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [selectedVendorName, setSelectedVendorName] = useState("");
  const [purchaseOrders, setPurchaseOrders] = useState<ServiceInvoicePurchaseOrder[]>([]);
  const [isLoadingPurchaseOrders, setIsLoadingPurchaseOrders] = useState(false);
  const [selectedPurchaseOrder, setSelectedPurchaseOrder] = useState("");
  const [isPurchaseOrderListOpen, setIsPurchaseOrderListOpen] = useState(false);
  const [purchaseOrderSearch, setPurchaseOrderSearch] = useState("");
  const [openingFileId, setOpeningFileId] = useState<number | null>(null);
  const [detailsInvoice, setDetailsInvoice] = useState<ServiceInvoice | null>(null);
  const [invoiceEdit, setInvoiceEdit] = useState<ServiceInvoiceEdit | null>(null);
  const [isSavingInvoice, setIsSavingInvoice] = useState(false);
  const [invoiceMessages, setInvoiceMessages] = useState<ServiceInvoiceMessage[]>([]);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [newComment, setNewComment] = useState("");
  const [commentAssignee, setCommentAssignee] = useState("keep");
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<number | null>(null);
  const [isDueDatePickerOpen, setIsDueDatePickerOpen] = useState(false);
  const [isPaymentDatePickerOpen, setIsPaymentDatePickerOpen] = useState(false);

  const fetchInvoices = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);
    try {
      setInvoices(await ServiceInvoiceService.getAll());
    } catch (error) {
      console.error("Failed to load service invoices:", error);
      toast.error("Failed to load service invoices");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  useEffect(() => {
    let cancelled = false;
    ServiceInvoiceService.getUsers()
      .then((result) => {
        if (cancelled) return;
        setUsers(
          result.sort((first, second) =>
            (first.name?.trim() || "").localeCompare(second.name?.trim() || ""),
          ),
        );
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load service invoice assignees:", error);
        toast.error("Failed to load users for invoice assignment");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const detailsInvoiceId = detailsInvoice?.id;
  useEffect(() => {
    if (!detailsInvoiceId) return;
    let cancelled = false;
    setInvoiceMessages([]);
    setIsLoadingMessages(true);
    ServiceInvoiceService.getMessages(detailsInvoiceId)
      .then((result) => {
        if (!cancelled) setInvoiceMessages(result);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load service invoice comments:", error);
        toast.error("Failed to load invoice messages");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailsInvoiceId]);

  useEffect(() => {
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [invoiceMessages, isLoadingMessages]);

  useEffect(() => {
    if (!isUploadOpen || vendors.length > 0) return;
    let cancelled = false;
    setIsLoadingVendors(true);
    ServiceInvoiceService.getVendors()
      .then((result) => {
        if (!cancelled) setVendors(result || []);
      })
      .catch((error) => {
        if (!cancelled) {
          console.error("Failed to load service invoice vendors:", error);
          toast.error("Failed to load vendors list");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingVendors(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isUploadOpen, vendors.length]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        vendorDropdownRef.current &&
        !vendorDropdownRef.current.contains(event.target as Node)
      ) {
        setIsVendorSuggestionsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredVendors = useMemo(() => {
    const search = selectedVendorName.trim().toLowerCase();
    if (!search) return vendors.slice(0, 50);
    const searchTerms = search.split(/\s+/).filter(Boolean);
    return vendors.filter((vendor) =>
      searchTerms.every((term) => vendor.toLowerCase().includes(term)),
    );
  }, [vendors, selectedVendorName]);

  const selectedVendor = selectedVendorName.trim();

  useEffect(() => {
    if (!isUploadOpen || !selectedVendor) {
      setPurchaseOrders([]);
      setSelectedPurchaseOrder("");
      setIsLoadingPurchaseOrders(false);
      return;
    }
    let cancelled = false;
    setPurchaseOrders([]);
    setSelectedPurchaseOrder("");
    setIsLoadingPurchaseOrders(true);
    const timeoutId = window.setTimeout(() => {
      void ServiceInvoiceService.getPurchaseOrders(selectedVendor)
        .then((result) => {
          if (!cancelled) setPurchaseOrders(result);
        })
        .catch((error) => {
          if (cancelled) return;
          console.error("Failed to load purchase orders for vendor:", error);
          toast.error("Failed to load purchase orders");
        })
        .finally(() => {
          if (!cancelled) setIsLoadingPurchaseOrders(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [isUploadOpen, selectedVendor]);

  const statusCounts = useMemo(() => {
    const counts: Record<"all" | ServiceInvoiceStatus, number> = {
      all: invoices.length,
      "Invoice Uploaded": 0,
      "Purchase Booking Complete": 0,
      "Payment Complete": 0,
    };
    for (const inv of invoices) {
      if (inv.status in counts) {
        counts[inv.status as ServiceInvoiceStatus]++;
      }
    }
    return counts;
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const search = invoiceSearch.trim().toLowerCase();
    return invoices.filter((invoice) => {
      if (activeTab !== "all" && invoice.status !== activeTab) {
        return false;
      }
      const searchableText = [
        String(invoice.id),
        invoice.vendor_name,
        invoice.purchase_order_number,
        invoice.invoice_file_name,
        invoice.status,
        invoice.assigned_to_name,
      ].filter(Boolean).join(" ");
      return !search
        || containsSearchTerms(searchableText, search);
    });
  }, [activeTab, invoiceSearch, invoices]);
  const filteredPurchaseOrders = purchaseOrders.filter((purchaseOrder) => {
    const search = purchaseOrderSearch.trim().toLowerCase();
    return !search
      || purchaseOrder.order_number.toLowerCase().includes(search)
      || purchaseOrder.item_names.some((item) => item.toLowerCase().includes(search));
  });

  const handleUpload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile || !purchaseBookingDueDate || !selectedVendor || !selectedPurchaseOrder) {
      toast.error("Choose a vendor, purchase order, invoice, and payment due date");
      return;
    }
    const assignedTo = uploadAssignee === "uploader"
      ? undefined
      : uploadAssignee === "unassigned"
        ? null
        : Number(uploadAssignee);
    if (assignedTo !== undefined && assignedTo !== null && !Number.isInteger(assignedTo)) {
      toast.error("Choose a valid user");
      return;
    }
    setIsUploading(true);
    try {
      const created = await ServiceInvoiceService.create(
        selectedFile,
        purchaseBookingDueDate,
        selectedVendor,
        selectedPurchaseOrder,
        assignedTo,
        uploadStatus,
      );
      let savedInvoice = created;
      let commentFailed = false;
      if (uploadComment.trim()) {
        try {
          const result = await ServiceInvoiceService.addMessage(
            created.id,
            uploadComment.trim(),
          );
          savedInvoice = result.invoice;
        } catch (error) {
          commentFailed = true;
          console.error("Invoice uploaded, but the initial comment failed:", error);
        }
      }
      setInvoices((previous) => [savedInvoice, ...previous]);
      setIsUploadOpen(false);
      setSelectedFile(null);
      setPurchaseBookingDueDate("");
      setUploadAssignee("uploader");
      setUploadStatus("Invoice Uploaded");
      setUploadComment("");
      setSelectedVendorName("");
      setSelectedPurchaseOrder("");
      setPurchaseOrderSearch("");
      setIsPurchaseOrderListOpen(false);
      setDetailsInvoice(savedInvoice);
      setInvoiceEdit(createInvoiceEdit(savedInvoice));
      setNewComment("");
      toast.success(`ID #${savedInvoice.id} uploaded`);
      if (commentFailed) {
        toast.warning("Invoice uploaded, but its comment could not be saved.");
      }
      if (savedInvoice.storage_message) toast.warning(savedInvoice.storage_message);
    } catch (error) {
      console.error("Failed to upload service invoice:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save invoice");
    } finally {
      setIsUploading(false);
    }
  };

  const openInvoiceDetails = (invoice: ServiceInvoice) => {
    setDetailsInvoice(invoice);
    setInvoiceEdit(createInvoiceEdit(invoice));
    setNewComment("");
    setCommentAssignee("keep");
  };

  const closeInvoiceDetails = () => {
    setDetailsInvoice(null);
    setInvoiceEdit(null);
    setInvoiceMessages([]);
    setNewComment("");
    setCommentAssignee("keep");
  };

  const saveInvoiceDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detailsInvoice || !invoiceEdit) return;

    let assignedTo = invoiceEdit.assignedTo === "unassigned"
      ? null
      : Number(invoiceEdit.assignedTo);
    if (commentAssignee !== "keep") {
      assignedTo = commentAssignee === "unassigned" ? null : Number(commentAssignee);
    }
    if (assignedTo !== null && !Number.isInteger(assignedTo)) {
      toast.error("Choose a valid user");
      return;
    }
    const paymentAmount = invoiceEdit.paymentAmount.trim() === ""
      ? null
      : Number(invoiceEdit.paymentAmount);
    if (paymentAmount !== null && (!Number.isFinite(paymentAmount) || paymentAmount < 0)) {
      toast.error("Enter a valid non-negative payment amount");
      return;
    }

    setIsSavingInvoice(true);
    try {
      const updated = await ServiceInvoiceService.update(detailsInvoice.id, {
        assigned_to: assignedTo,
        purchase_booking_voucher_number: invoiceEdit.purchaseBookingVoucherNumber.trim() || null,
        payment_number: detailsInvoice.payment_number || null,
        payment_utr: invoiceEdit.paymentUtr.trim() || null,
        payment_amount: paymentAmount,
        payment_date: invoiceEdit.paymentDate || null,
      });
      setInvoices((previous) =>
        previous.map((item) => item.id === updated.id ? updated : item),
      );
      setDetailsInvoice(updated);
      setInvoiceEdit(createInvoiceEdit(updated));
      setCommentAssignee("keep");
      toast.success("Invoice details saved");
    } catch (error) {
      console.error("Failed to update service invoice:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save invoice details");
    } finally {
      setIsSavingInvoice(false);
    }
  };

  const addComment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detailsInvoice) return;

    const hasNewAssignee = commentAssignee !== "keep";
    const commentTrimmed = newComment.trim();
    if (!commentTrimmed && !hasNewAssignee) return;

    const assignedTo = commentAssignee === "keep"
      ? undefined
      : commentAssignee === "unassigned"
        ? null
        : Number(commentAssignee);
    if (assignedTo !== undefined && assignedTo !== null && !Number.isInteger(assignedTo)) {
      toast.error("Choose a valid user");
      return;
    }

    let messageToSend = commentTrimmed;
    if (!messageToSend && hasNewAssignee) {
      if (assignedTo === null) {
        messageToSend = "Unassigned invoice";
      } else {
        const targetUser = users.find((u) => u.id === assignedTo);
        const targetName = targetUser ? displayUserName(targetUser.name) : `user #${assignedTo}`;
        messageToSend = `Assigned to ${targetName}`;
      }
    }

    setIsPostingComment(true);
    try {
      const result = await ServiceInvoiceService.addMessage(
        detailsInvoice.id,
        messageToSend,
        assignedTo,
      );
      setInvoiceMessages((previous) => [...previous, result.message]);
      setInvoices((previous) =>
        previous.map((item) => item.id === result.invoice.id ? result.invoice : item),
      );
      setDetailsInvoice(result.invoice);
      if (assignedTo !== undefined) {
        setInvoiceEdit((current) =>
          current
            ? {
                ...current,
                assignedTo: assignedTo === null ? "unassigned" : String(assignedTo),
              }
            : current,
        );
      }
      setNewComment("");
      setCommentAssignee("keep");
      toast.success(hasNewAssignee ? "Invoice assigned successfully" : "Comment added");
    } catch (error) {
      console.error("Failed to add service invoice comment:", error);
      toast.error(error instanceof Error ? error.message : "Failed to update assignment");
    } finally {
      setIsPostingComment(false);
    }
  };

  const downloadInvoiceFile = async (invoice: ServiceInvoice) => {
    setOpeningFileId(invoice.id);
    try {
      const fileData = await ServiceInvoiceService.getFile(invoice.id);
      const fileBlob = fileData instanceof Blob ? fileData : new Blob([fileData]);
      const objectUrl = URL.createObjectURL(fileBlob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = invoice.invoice_file_name || `invoice_${invoice.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      toast.success("Invoice downloaded");
    } catch (error) {
      console.error("Failed to download service invoice file:", error);
      toast.error("Unable to download invoice file");
    } finally {
      setOpeningFileId(null);
    }
  };

  const handleDeleteInvoice = async (invoiceId: number) => {
    setDeletingInvoiceId(invoiceId);
    try {
      await ServiceInvoiceService.delete(invoiceId);
      setInvoices((prev) => prev.filter((inv) => inv.id !== invoiceId));
      toast.success(`ID #${invoiceId} removed`);
      setConfirmDeleteId(null);
    } catch (error) {
      console.error("Failed to delete invoice:", error);
      toast.error(error instanceof Error ? error.message : "Failed to remove invoice");
    } finally {
      setDeletingInvoiceId(null);
    }
  };

  return (
    <div className="min-h-screen space-y-6 bg-slate-50/60 p-4 text-slate-900 dark:bg-slate-950/40 dark:text-slate-100 sm:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Service Invoice Tracker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select an invoice to update its assignment, payment details, status, or comments.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void fetchInvoices(true)} disabled={isLoading || isRefreshing}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button onClick={() => setIsUploadOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Upload Invoice
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <CardTitle>Invoices</CardTitle>
            <Input
              value={invoiceSearch}
              onChange={(event) => setInvoiceSearch(event.target.value)}
              placeholder="Search vendor, PO, or invoice file"
              aria-label="Search invoices by vendor, purchase order, or invoice file"
              className="sm:w-72"
            />
          </div>
          <Tabs
            value={activeTab}
            onValueChange={(val) => setActiveTab(val as "all" | ServiceInvoiceStatus)}
            className="w-full"
          >
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1">
              <TabsTrigger value="all" className="flex items-center gap-1.5 py-1.5 text-xs sm:text-sm">
                All
                <Badge variant="secondary" className="ml-1 rounded-full px-1.5 py-0 text-[11px] font-semibold">
                  {statusCounts.all}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="Invoice Uploaded" className="flex items-center gap-1.5 py-1.5 text-xs sm:text-sm">
                Invoice Uploaded
                <Badge variant="secondary" className="ml-1 rounded-full px-1.5 py-0 text-[11px] font-semibold">
                  {statusCounts["Invoice Uploaded"]}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="Purchase Booking Complete" className="flex items-center gap-1.5 py-1.5 text-xs sm:text-sm">
                Purchase Booking
                <Badge variant="secondary" className="ml-1 rounded-full px-1.5 py-0 text-[11px] font-semibold">
                  {statusCounts["Purchase Booking Complete"]}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="Payment Complete" className="flex items-center gap-1.5 py-1.5 text-xs sm:text-sm">
                Payment Complete
                <Badge variant="secondary" className="ml-1 rounded-full px-1.5 py-0 text-[11px] font-semibold">
                  {statusCounts["Payment Complete"]}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading invoices…
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <FileText className="mb-3 h-9 w-9 text-muted-foreground" />
              <p className="font-medium">
                No invoices found
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {invoices.length === 0
                  ? "Upload a PDF or PNG invoice to get started."
                  : "No invoices match the selected tab filter or search query."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID #</TableHead>
                    <TableHead>Vendor / PO</TableHead>
                    <TableHead>Assigned to</TableHead>
                    <TableHead>Payment due date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-24 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvoices.map((invoice) => {
                    const overdue = isBefore(parseISO(invoice.purchase_booking_due_date), startOfDay(new Date()));
                    const openInvoice = () => openInvoiceDetails(invoice);
                    return (
                      <TableRow
                        key={invoice.id}
                        className="cursor-pointer"
                        tabIndex={0}
                        aria-label={`Open invoice ${invoice.id}`}
                        onClick={openInvoice}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openInvoice();
                          }
                        }}
                      >
                        <TableCell>
                          <div className="font-medium">{invoice.id}</div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void downloadInvoiceFile(invoice);
                            }}
                            className="flex items-center gap-1.5 text-xs text-primary hover:underline font-normal text-left max-w-48 truncate"
                            title={`Download ${invoice.invoice_file_name}`}
                          >
                            <Download className="h-3 w-3 shrink-0 text-muted-foreground" />
                            <span className="truncate">{invoice.invoice_file_name}</span>
                          </button>
                        </TableCell>
                        <TableCell>
                          <div>{invoice.vendor_name || "—"}</div>
                          <div className="text-xs text-muted-foreground">{invoice.purchase_order_number || "—"}</div>
                        </TableCell>
                        <TableCell>
                          {invoice.assigned_to === null
                            ? "Unassigned"
                            : displayUserName(invoice.assigned_to_name)}
                        </TableCell>
                        <TableCell className={overdue ? "font-semibold text-red-600" : ""}>
                          {displayDate(invoice.purchase_booking_due_date)}
                          {overdue && <div className="text-xs">Overdue</div>}
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                            invoice.status === "Payment Complete"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : invoice.status === "Purchase Booking Complete"
                                ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}>
                            {invoice.status}
                          </span>
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()} className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-8 w-8"
                              onClick={(e) => {
                                e.stopPropagation();
                                void downloadInvoiceFile(invoice);
                              }}
                              disabled={openingFileId === invoice.id}
                              title={`Download ${invoice.invoice_file_name}`}
                              aria-label="Download invoice"
                            >
                              {openingFileId === invoice.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Download className="h-4 w-4" />
                              )}
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 border-red-200 text-red-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(invoice.id);
                              }}
                              disabled={deletingInvoiceId === invoice.id}
                              title="Remove invoice"
                              aria-label="Remove invoice"
                            >
                              {deletingInvoiceId === invoice.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Trash2 className="h-4 w-4" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isUploadOpen} onOpenChange={setIsUploadOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Upload service invoice</DialogTitle>
            <DialogDescription>
              Select the vendor and purchase order, then upload the invoice and set its payment due date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="relative space-y-2" ref={vendorDropdownRef}>
              <Label htmlFor="service-invoice-vendor">Vendor name</Label>
              <div className="relative">
                <Input
                  id="service-invoice-vendor"
                  value={selectedVendorName}
                  onChange={(event) => {
                    setSelectedVendorName(event.target.value);
                    setIsVendorSuggestionsOpen(true);
                    setSelectedPurchaseOrder("");
                    setIsPurchaseOrderListOpen(false);
                    setPurchaseOrderSearch("");
                  }}
                  onFocus={() => setIsVendorSuggestionsOpen(true)}
                  placeholder="Type partial or full vendor name (e.g. kap, international)"
                  maxLength={255}
                  autoComplete="off"
                  required
                />
                {isLoadingVendors && (
                  <div className="absolute right-3 top-2.5">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                )}
              </div>
              {isVendorSuggestionsOpen && filteredVendors.length > 0 && (
                <div className="absolute z-50 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
                  {filteredVendors.slice(0, 30).map((vendor) => (
                    <Button
                      key={vendor}
                      type="button"
                      variant="ghost"
                      className="h-auto w-full justify-start py-2 px-3 text-left text-sm font-normal hover:bg-accent"
                      onClick={() => {
                        setSelectedVendorName(vendor);
                        setIsVendorSuggestionsOpen(false);
                        setSelectedPurchaseOrder("");
                        setIsPurchaseOrderListOpen(false);
                        setPurchaseOrderSearch("");
                      }}
                    >
                      <span className="truncate">{vendor}</span>
                    </Button>
                  ))}
                </div>
              )}
              {isVendorSuggestionsOpen && selectedVendorName.trim() && filteredVendors.length === 0 && !isLoadingVendors && (
                <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover p-3 text-xs text-muted-foreground shadow-md">
                  No matching vendors found. You can still continue typing.
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-invoice-po-search">Purchase order (Open POs only)</Label>
              <Button
                id="service-invoice-po-search"
                type="button"
                variant="outline"
                className="w-full justify-between"
                disabled={!selectedVendor || isLoadingPurchaseOrders}
                aria-expanded={isPurchaseOrderListOpen}
                onClick={() => setIsPurchaseOrderListOpen((open) => !open)}
              >
                {isLoadingPurchaseOrders ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading open POs…</>
                ) : selectedPurchaseOrder ? (
                  `PO: ${selectedPurchaseOrder}`
                ) : (
                  "Select open PO"
                )}
              </Button>
              {isPurchaseOrderListOpen && (
                <div className="space-y-2 rounded-md border p-2">
                  <Input
                    value={purchaseOrderSearch}
                    onChange={(event) => setPurchaseOrderSearch(event.target.value)}
                    placeholder="Search open PO number or item"
                    aria-label="Search open purchase orders"
                  />
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {filteredPurchaseOrders.map((purchaseOrder) => (
                        <Button
                          key={purchaseOrder.order_number}
                          type="button"
                          variant="ghost"
                          className="h-auto w-full justify-start py-2 text-left"
                          onClick={() => {
                            setSelectedPurchaseOrder(purchaseOrder.order_number);
                            setIsPurchaseOrderListOpen(false);
                          }}
                        >
                          <span className="min-w-0">
                            <span className="block font-medium">{purchaseOrder.order_number}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {purchaseOrder.item_names.join(", ")}
                            </span>
                          </span>
                        </Button>
                      ))}
                    {filteredPurchaseOrders.length === 0 && (
                      <p className="py-3 text-center text-sm text-muted-foreground">
                        No open purchase orders found for this vendor.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-invoice-file">Invoice file (PDF or PNG)</Label>
              <Input
                id="service-invoice-file"
                type="file"
                accept=".pdf,.png,application/pdf,image/png"
                onChange={(event) => setSelectedFile(event.target.files?.[0] || null)}
                required
              />
              <p className="text-xs text-muted-foreground">Maximum file size: 25 MB.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="purchase-booking-due-date">Payment due date</Label>
              <Popover open={isDueDatePickerOpen} onOpenChange={setIsDueDatePickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="purchase-booking-due-date"
                    type="button"
                    variant="outline"
                    className={cn("w-full justify-start text-left font-normal", !purchaseBookingDueDate && "text-muted-foreground")}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {purchaseBookingDueDate ? displayDate(purchaseBookingDueDate) : "Pick a date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={purchaseBookingDueDate ? parseISO(purchaseBookingDueDate) : undefined}
                    onSelect={(date) => {
                      setPurchaseBookingDueDate(date ? format(date, "yyyy-MM-dd") : "");
                      setIsDueDatePickerOpen(false);
                    }}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-invoice-upload-assignee">Assigned to</Label>
              <Select value={uploadAssignee} onValueChange={setUploadAssignee}>
                <SelectTrigger id="service-invoice-upload-assignee">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="uploader">Me (uploader)</SelectItem>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={String(user.id)}>
                      {displayUserName(user.name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-invoice-initial-comment">Comments</Label>
              <Textarea
                id="service-invoice-initial-comment"
                value={uploadComment}
                onChange={(event) => setUploadComment(event.target.value)}
                placeholder="Add an optional comment for the assigned user"
                maxLength={5000}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsUploadOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isUploading}>
                {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                Upload invoice
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={detailsInvoice !== null}
        onOpenChange={(open) => {
          if (!open) closeInvoiceDetails();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>ID #{detailsInvoice?.id}</DialogTitle>
            <DialogDescription>
              Vendor, purchase order, invoice, and payment due date are read-only.
            </DialogDescription>
          </DialogHeader>
          {detailsInvoice && invoiceEdit && (
            <>
              <form onSubmit={saveInvoiceDetails} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Vendor name</Label>
                    <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                      {detailsInvoice.vendor_name || "—"}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label>Purchase order</Label>
                    <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                      {detailsInvoice.purchase_order_number || "—"}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label>Invoice</Label>
                    <div className="flex items-center gap-2">
                      <p className="min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 text-sm">
                        {detailsInvoice.invoice_file_name}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void downloadInvoiceFile(detailsInvoice)}
                        disabled={openingFileId === detailsInvoice.id}
                      >
                        {openingFileId === detailsInvoice.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          "Download"
                        )}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Payment due date</Label>
                    <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                      {displayDate(detailsInvoice.purchase_booking_due_date)}
                    </p>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="service-invoice-details-assignee">Assigned to</Label>
                    <Select
                      value={invoiceEdit.assignedTo}
                      onValueChange={(value) => {
                        setInvoiceEdit((current) =>
                          current ? { ...current, assignedTo: value } : current,
                        );
                        setCommentAssignee(value);
                      }}
                    >
                      <SelectTrigger id="service-invoice-details-assignee">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {users.map((user) => (
                          <SelectItem key={user.id} value={String(user.id)}>
                            {displayUserName(user.name)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="service-invoice-voucher-number">Purchase booking voucher number</Label>
                    <Input
                      id="service-invoice-voucher-number"
                      value={invoiceEdit.purchaseBookingVoucherNumber}
                      onChange={(event) => {
                        const voucher = event.target.value;
                        setInvoiceEdit((current) =>
                          current
                            ? {
                                ...current,
                                purchaseBookingVoucherNumber: voucher,
                              }
                            : current,
                        );
                      }}
                      maxLength={255}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="service-invoice-payment-utr">Payment UTR</Label>
                    <Input
                      id="service-invoice-payment-utr"
                      value={invoiceEdit.paymentUtr}
                      onChange={(event) => {
                        const utr = event.target.value;
                        setInvoiceEdit((current) =>
                          current
                            ? {
                                ...current,
                                paymentUtr: utr,
                              }
                            : current,
                        );
                      }}
                      maxLength={255}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="service-invoice-payment-amount">Payment amount (Rs)</Label>
                    <Input
                      id="service-invoice-payment-amount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={invoiceEdit.paymentAmount}
                      onChange={(event) => {
                        const amount = event.target.value;
                        setInvoiceEdit((current) =>
                          current
                            ? {
                                ...current,
                                paymentAmount: amount,
                              }
                            : current,
                        );
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="service-invoice-payment-date">Payment date</Label>
                    <Popover open={isPaymentDatePickerOpen} onOpenChange={setIsPaymentDatePickerOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          id="service-invoice-payment-date"
                          type="button"
                          variant="outline"
                          className={cn("w-full justify-start text-left font-normal", !invoiceEdit.paymentDate && "text-muted-foreground")}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {invoiceEdit.paymentDate ? displayDate(invoiceEdit.paymentDate) : "Pick a date"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={invoiceEdit.paymentDate ? parseISO(invoiceEdit.paymentDate) : undefined}
                          onSelect={(date) => {
                            const formattedDate = date ? format(date, "yyyy-MM-dd") : "";
                            setInvoiceEdit((current) =>
                              current
                                ? {
                                    ...current,
                                    paymentDate: formattedDate,
                                  }
                                : current,
                            );
                            setIsPaymentDatePickerOpen(false);
                          }}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={closeInvoiceDetails}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSavingInvoice}>
                    {isSavingInvoice && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save
                  </Button>
                </DialogFooter>
              </form>

              <section className="space-y-4 border-t pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="h-5 w-5 text-blue-600" />
                    <h3 className="font-semibold">Comments</h3>
                  </div>
                  <div className="rounded-md border bg-muted/50 px-2.5 py-1 text-xs">
                    <span className="text-muted-foreground">Current Owner: </span>
                    <span className="font-semibold text-foreground">
                      {detailsInvoice.assigned_to === null
                        ? "Unassigned"
                        : displayUserName(detailsInvoice.assigned_to_name)}
                    </span>
                  </div>
                </div>
                <div
                  ref={chatScrollRef}
                  className="max-h-64 space-y-3 overflow-y-auto rounded-md border bg-slate-50/60 p-4 dark:bg-slate-950/30"
                >
                  {isLoadingMessages ? (
                    <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading comments…
                    </div>
                  ) : invoiceMessages.length ? (
                    invoiceMessages.map((message) => {
                      const isAuthorCurrent =
                        currentUser?.id && message.user_id === currentUser.id;
                      return (
                        <div
                          key={message.id}
                          className="space-y-1.5 rounded-md border bg-card p-3 shadow-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">
                                {message.user_id
                                  ? displayUserName(message.user_name)
                                  : "Former user"}
                                {isAuthorCurrent && (
                                  <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                                    (You)
                                  </span>
                                )}
                              </span>
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                Current Owner:{" "}
                                <span className="font-medium text-foreground">
                                  {detailsInvoice.assigned_to === null
                                    ? "Unassigned"
                                    : displayUserName(detailsInvoice.assigned_to_name)}
                                </span>
                              </span>
                            </div>
                            <span className="text-muted-foreground">
                              {displayMessageTime(message.created_at)}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                            {message.message}
                          </p>
                        </div>
                      );
                    })
                  ) : (
                    <p className="py-5 text-center text-sm text-muted-foreground">
                      No comments yet.
                    </p>
                  )}
                </div>
                <form onSubmit={addComment} className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="service-invoice-comment-assignee">Assign with this comment</Label>
                    <Select
                      value={commentAssignee}
                      onValueChange={(value) => {
                        setCommentAssignee(value);
                        if (value !== "keep") {
                          setInvoiceEdit((current) =>
                            current ? { ...current, assignedTo: value } : current,
                          );
                        }
                      }}
                    >
                      <SelectTrigger
                        id="service-invoice-comment-assignee"
                        disabled={isPostingComment}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="keep">
                          Keep current assignee ({detailsInvoice.assigned_to === null ? "Unassigned" : displayUserName(detailsInvoice.assigned_to_name)})
                        </SelectItem>
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {users.map((user) => (
                          <SelectItem key={user.id} value={String(user.id)}>
                            {displayUserName(user.name)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Posting as:{" "}
                      <strong className="text-foreground">
                        {displayUserName(currentUser?.email || currentUser?.name || "You")}
                      </strong>
                    </span>
                    <span>
                      Current Owner:{" "}
                      <strong className="text-foreground">
                        {detailsInvoice.assigned_to === null
                          ? "Unassigned"
                          : displayUserName(detailsInvoice.assigned_to_name)}
                      </strong>
                    </span>
                  </div>
                  <Textarea
                    value={newComment}
                    onChange={(event) => setNewComment(event.target.value)}
                    placeholder={
                      commentAssignee !== "keep"
                        ? "Optional note about this assignment"
                        : "Write a comment for everyone involved"
                    }
                    maxLength={5000}
                    rows={3}
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      {newComment.length}/5000 characters
                    </span>
                    <Button
                      type="submit"
                      disabled={
                        isLoadingMessages ||
                        isPostingComment ||
                        (!newComment.trim() && commentAssignee === "keep")
                      }
                    >
                      {isPostingComment ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="mr-2 h-4 w-4" />
                      )}
                      {commentAssignee !== "keep"
                        ? newComment.trim()
                          ? "Assign & comment"
                          : "Assign"
                        : "Add comment"}
                    </Button>
                  </div>
                </form>
              </section>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDeleteId !== null} onOpenChange={(open) => !open && setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove ID #{confirmDeleteId}?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The invoice file and all its comments will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => confirmDeleteId && handleDeleteInvoice(confirmDeleteId)}
              disabled={deletingInvoiceId !== null}
            >
              {deletingInvoiceId !== null && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default withAuth(ServiceInvoiceTrackerPage, [1, 2, 4, 7, 10]);
