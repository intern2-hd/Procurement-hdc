"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format, parseISO, isBefore, startOfDay } from "date-fns";
import {
  CheckCircle2,
  Clock3,
  FileCheck2,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { withAuth } from "@/components/auth/withAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  type ServiceInvoiceMessage,
  type ServiceInvoice,
  type ServiceInvoiceDetails,
  type ServiceInvoicePurchaseOrder,
  type ServiceInvoiceUser,
} from "@/middleware";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type StatusFilter = "All" | "Pending" | "Done";

const EMPTY_DETAILS: ServiceInvoiceDetails = {
  invoice_number: "",
  bill_to_name: "",
  billing_address: "",
  sold_by: "",
  seller_address: "",
  payment_transaction_id: "",
  invoice_date: "",
  invoice_time: "",
  invoice_value: null,
  payment_mode: "",
};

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

function containsSearchTerms(value: string, search: string) {
  const normalizedValue = value.toLowerCase();
  const searchTerms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return searchTerms.every((term) => normalizedValue.includes(term));
}

function ServiceInvoiceTrackerPage() {
  const [invoices, setInvoices] = useState<ServiceInvoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [users, setUsers] = useState<ServiceInvoiceUser[]>([]);
  const [filter, setFilter] = useState<StatusFilter>("All");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [purchaseBookingDueDate, setPurchaseBookingDueDate] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [vendors, setVendors] = useState<string[]>([]);
  const [isLoadingVendors, setIsLoadingVendors] = useState(false);
  const [vendorSearch, setVendorSearch] = useState("");
  const [purchaseOrders, setPurchaseOrders] = useState<ServiceInvoicePurchaseOrder[]>([]);
  const [isLoadingPurchaseOrders, setIsLoadingPurchaseOrders] = useState(false);
  const [selectedPurchaseOrder, setSelectedPurchaseOrder] = useState("");
  const [isPurchaseOrderListOpen, setIsPurchaseOrderListOpen] = useState(false);
  const [purchaseOrderSearch, setPurchaseOrderSearch] = useState("");
  const [editingInvoice, setEditingInvoice] = useState<ServiceInvoice | null>(null);
  const [details, setDetails] = useState<ServiceInvoiceDetails>(EMPTY_DETAILS);
  const [editingDueDate, setEditingDueDate] = useState("");
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [bookingInvoice, setBookingInvoice] = useState<ServiceInvoice | null>(null);
  const [bookingVoucherNumber, setBookingVoucherNumber] = useState("");
  const [isMarkingBooked, setIsMarkingBooked] = useState(false);
  const [openingFileId, setOpeningFileId] = useState<number | null>(null);
  const [deletingInvoiceId, setDeletingInvoiceId] = useState<number | null>(null);
  const [conversationInvoice, setConversationInvoice] = useState<ServiceInvoice | null>(null);
  const [conversationMessages, setConversationMessages] = useState<ServiceInvoiceMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isUpdatingAssignee, setIsUpdatingAssignee] = useState(false);
  const [newMessage, setNewMessage] = useState("");
  const [isSendingMessage, setIsSendingMessage] = useState(false);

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
            (first.name?.trim() || first.email || "").localeCompare(
              second.name?.trim() || second.email || "",
            ),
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

  const conversationId = conversationInvoice?.id;
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    setConversationMessages([]);
    setIsLoadingMessages(true);
    ServiceInvoiceService.getMessages(conversationId)
      .then((result) => {
        if (!cancelled) setConversationMessages(result);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load service invoice conversation:", error);
        toast.error("Failed to load invoice messages");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const selectedVendor = vendors.find(
    (vendor) => vendor.toLowerCase() === vendorSearch.trim().toLowerCase(),
  );

  useEffect(() => {
    if (!isUploadOpen) return;
    let cancelled = false;
    setIsLoadingVendors(true);
    ServiceInvoiceService.getVendors()
      .then((result) => {
        if (!cancelled) setVendors(result);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error("Failed to load service invoice vendors:", error);
        toast.error("Failed to load vendors");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingVendors(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isUploadOpen]);

  useEffect(() => {
    if (!isUploadOpen || !selectedVendor) {
      setPurchaseOrders([]);
      setSelectedPurchaseOrder("");
      return;
    }
    let cancelled = false;
    setPurchaseOrders([]);
    setSelectedPurchaseOrder("");
    setIsLoadingPurchaseOrders(true);
    ServiceInvoiceService.getPurchaseOrders(selectedVendor)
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
    return () => {
      cancelled = true;
    };
  }, [isUploadOpen, selectedVendor]);

  const pendingCount = invoices.filter((invoice) => invoice.status === "Pending").length;
  const doneCount = invoices.filter((invoice) => invoice.status === "Done").length;
  const filteredInvoices = useMemo(() => {
    const search = invoiceSearch.trim().toLowerCase();
    return invoices.filter((invoice) => {
      const matchesStatus = filter === "All" || invoice.status === filter;
      const searchableText = [
        invoice.bill_to_name,
        invoice.sold_by,
        invoice.vendor_name,
        invoice.invoice_number,
        invoice.purchase_order_number,
      ].filter(Boolean).join(" ");
      const matchesSearch = !search
        || containsSearchTerms(searchableText, search);
      return matchesStatus && matchesSearch;
    });
  }, [filter, invoiceSearch, invoices]);
  const filteredVendorSuggestions = useMemo(() => {
    const search = vendorSearch.trim().toLowerCase();
    if (!search) return [];
    return vendors
      .filter((vendor) => containsSearchTerms(vendor, search))
      .slice(0, 8);
  }, [vendorSearch, vendors]);
  const filteredPurchaseOrders = purchaseOrders.filter((purchaseOrder) => {
    const search = purchaseOrderSearch.trim().toLowerCase();
    return !search
      || purchaseOrder.order_number.toLowerCase().includes(search)
      || purchaseOrder.item_names.some((item) => item.toLowerCase().includes(search));
  });

  const handleUpload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedFile || !purchaseBookingDueDate || !selectedVendor || !selectedPurchaseOrder) {
      toast.error("Choose a vendor, purchase order, invoice, and purchase booking due date");
      return;
    }
    setIsUploading(true);
    try {
      const created = await ServiceInvoiceService.create(
        selectedFile,
        purchaseBookingDueDate,
        selectedVendor,
        selectedPurchaseOrder,
      );
      setInvoices((previous) => [created, ...previous]);
      setIsUploadOpen(false);
      setSelectedFile(null);
      setPurchaseBookingDueDate("");
      setVendorSearch("");
      setSelectedPurchaseOrder("");
      setPurchaseOrderSearch("");
      setIsPurchaseOrderListOpen(false);
      toast.success(`Invoice #${created.id} created`);
      setEditingInvoice(created);
      setEditingDueDate(created.purchase_booking_due_date);
      setDetails({
        invoice_number: created.invoice_number || "",
        bill_to_name: created.bill_to_name || "",
        billing_address: created.billing_address || "",
        sold_by: created.sold_by || "",
        seller_address: created.seller_address || "",
        payment_transaction_id: created.payment_transaction_id || "",
        invoice_date: created.invoice_date || "",
        invoice_time: created.invoice_time || "",
        invoice_value: created.invoice_value,
        payment_mode: created.payment_mode || "",
      });
      if (created.extraction_message) toast.info(created.extraction_message);
      if (created.storage_message) toast.warning(created.storage_message);
    } catch (error) {
      console.error("Failed to upload service invoice:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save invoice");
    } finally {
      setIsUploading(false);
    }
  };

  const openDetails = (invoice: ServiceInvoice) => {
    setEditingInvoice(invoice);
    setEditingDueDate(invoice.purchase_booking_due_date);
    setDetails({
      invoice_number: invoice.invoice_number || "",
      bill_to_name: invoice.bill_to_name || "",
      billing_address: invoice.billing_address || "",
      sold_by: invoice.sold_by || "",
      seller_address: invoice.seller_address || "",
      payment_transaction_id: invoice.payment_transaction_id || "",
      invoice_date: invoice.invoice_date || "",
      invoice_time: invoice.invoice_time || "",
      invoice_value: invoice.invoice_value,
      payment_mode: invoice.payment_mode || "",
    });
  };

  const saveDetails = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingInvoice) return;
    setIsSavingDetails(true);
    try {
      const updated = await ServiceInvoiceService.update(editingInvoice.id, {
        ...details,
        purchase_booking_due_date: editingDueDate,
      });
      setInvoices((previous) => previous.map((item) => item.id === updated.id ? updated : item));
      setEditingInvoice(null);
      toast.success("Invoice details saved");
    } catch (error) {
      console.error("Failed to update service invoice details:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save invoice details");
    } finally {
      setIsSavingDetails(false);
    }
  };

  const updateAssignee = async (value: string) => {
    if (!conversationInvoice) return;
    const assignedTo = value === "unassigned" ? null : Number(value);
    if (assignedTo !== null && !Number.isInteger(assignedTo)) {
      toast.error("Choose a valid user");
      return;
    }

    setIsUpdatingAssignee(true);
    try {
      const updated = await ServiceInvoiceService.update(conversationInvoice.id, {
        assigned_to: assignedTo,
      });
      setInvoices((previous) =>
        previous.map((item) => item.id === updated.id ? updated : item),
      );
      setConversationInvoice(updated);
      toast.success("Invoice assignment updated");
    } catch (error) {
      console.error("Failed to update service invoice assignee:", error);
      toast.error(error instanceof Error ? error.message : "Failed to assign invoice");
    } finally {
      setIsUpdatingAssignee(false);
    }
  };

  const sendMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!conversationInvoice || !newMessage.trim()) return;

    setIsSendingMessage(true);
    try {
      const result = await ServiceInvoiceService.addMessage(
        conversationInvoice.id,
        newMessage.trim(),
      );
      setConversationMessages((previous) => [...previous, result.message]);
      setInvoices((previous) =>
        previous.map((item) => item.id === result.invoice.id ? result.invoice : item),
      );
      setConversationInvoice(result.invoice);
      setNewMessage("");
      toast.success("Reply sent and invoice returned to the original uploader");
    } catch (error) {
      console.error("Failed to send service invoice message:", error);
      toast.error(error instanceof Error ? error.message : "Failed to send reply");
    } finally {
      setIsSendingMessage(false);
    }
  };

  const markPurchaseBooked = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!bookingInvoice) return;
    const voucherNumber = bookingVoucherNumber.trim();
    if (!voucherNumber) {
      toast.error("Enter the purchase booking voucher number");
      return;
    }
    setIsMarkingBooked(true);
    try {
      const updated = await ServiceInvoiceService.update(bookingInvoice.id, {
        status: "Done",
        purchase_booking_voucher_number: voucherNumber,
      });
      setInvoices((previous) => previous.map((item) => item.id === updated.id ? updated : item));
      setBookingInvoice(null);
      setBookingVoucherNumber("");
      toast.success(`Invoice #${updated.id} purchase booked`);
    } catch (error) {
      console.error("Failed to mark service invoice as purchase booked:", error);
      toast.error(error instanceof Error ? error.message : "Failed to update purchase booking status");
    } finally {
      setIsMarkingBooked(false);
    }
  };

  const openInvoiceFile = async (invoice: ServiceInvoice) => {
    setOpeningFileId(invoice.id);
    try {
      const blob = await ServiceInvoiceService.getFile(invoice.id);
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      console.error("Failed to open service invoice file:", error);
      toast.error("Unable to open invoice file");
    } finally {
      setOpeningFileId(null);
    }
  };

  const removeInvoice = async (invoice: ServiceInvoice) => {
    const confirmed = window.confirm(
      `Remove invoice #${invoice.id} for ${invoice.vendor_name || "this vendor"}? This cannot be undone.`,
    );
    if (!confirmed) return;

    setDeletingInvoiceId(invoice.id);
    try {
      await ServiceInvoiceService.delete(invoice.id);
      setInvoices((previous) => previous.filter((item) => item.id !== invoice.id));
      if (editingInvoice?.id === invoice.id) setEditingInvoice(null);
      toast.success(`Invoice #${invoice.id} removed`);
    } catch (error) {
      console.error("Failed to remove service invoice:", error);
      toast.error(error instanceof Error ? error.message : "Failed to remove invoice");
    } finally {
      setDeletingInvoiceId(null);
    }
  };

  const updateDetail = <K extends keyof ServiceInvoiceDetails>(
    key: K,
    value: ServiceInvoiceDetails[K],
  ) => setDetails((previous) => ({ ...previous, [key]: value }));

  return (
    <div className="min-h-screen space-y-6 bg-slate-50/60 p-4 text-slate-900 dark:bg-slate-950/40 dark:text-slate-100 sm:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Service Invoice Tracker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload service invoices and track their purchase booking in Tally.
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

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">All invoices</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{invoices.length}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending purchase booking</CardTitle>
            <Clock3 className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{pendingCount}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Purchase booked</CardTitle>
            <FileCheck2 className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent><div className="text-2xl font-bold">{doneCount}</div></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Invoices</CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={invoiceSearch}
              onChange={(event) => setInvoiceSearch(event.target.value)}
              placeholder="Search name (contains), vendor, invoice or PO"
              aria-label="Search invoices by name, vendor, invoice number or purchase order"
              className="sm:w-72"
            />
            <div className="flex gap-2">
              {(["All", "Pending", "Done"] as const).map((status) => (
                <Button key={status} size="sm" variant={filter === status ? "default" : "outline"} onClick={() => setFilter(status)}>
                  {status === "Done" ? "Booked" : status === "Pending" ? "Pending booking" : status}
                </Button>
              ))}
            </div>
          </div>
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
                No {filter === "All" ? "" : `${filter === "Done" ? "booked" : "pending booking"} `}invoices yet
              </p>
              <p className="mt-1 text-sm text-muted-foreground">Upload a PDF or PNG invoice to create a purchase booking task.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Vendor / PO</TableHead>
                    <TableHead>Name / Sold by</TableHead>
                    <TableHead>Invoice date</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead>Booking due</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Booking voucher</TableHead>
                    <TableHead>Assigned to</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvoices.map((invoice) => {
                    const overdue = invoice.status === "Pending" && isBefore(parseISO(invoice.purchase_booking_due_date), startOfDay(new Date()));
                    return (
                      <TableRow key={invoice.id}>
                        <TableCell>
                          <div className="font-medium">#{invoice.id}{invoice.invoice_number ? ` · ${invoice.invoice_number}` : ""}</div>
                          <div className="max-w-48 truncate text-xs text-muted-foreground" title={invoice.invoice_file_name}>{invoice.invoice_file_name}</div>
                        </TableCell>
                        <TableCell>
                          <div>{invoice.vendor_name || "—"}</div>
                          <div className="text-xs text-muted-foreground">{invoice.purchase_order_number || "—"}</div>
                        </TableCell>
                        <TableCell>
                          <div>{invoice.bill_to_name || "—"}</div>
                          <div className="text-xs text-muted-foreground">{invoice.sold_by || "—"}</div>
                        </TableCell>
                        <TableCell>{displayDate(invoice.invoice_date)}</TableCell>
                        <TableCell>{invoice.invoice_value == null ? "—" : `₹${Number(invoice.invoice_value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}</TableCell>
                        <TableCell className={overdue ? "font-semibold text-red-600" : ""}>
                          {displayDate(invoice.purchase_booking_due_date)}
                          {overdue && <div className="text-xs">Overdue</div>}
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${invoice.status === "Done" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"}`}>
                            {invoice.status === "Done" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
                            {invoice.status === "Done" ? "Purchase booked" : "Pending booking"}
                          </span>
                        </TableCell>
                        <TableCell>{invoice.purchase_booking_voucher_number || "—"}</TableCell>
                        <TableCell>{invoice.assigned_to_name || "Unassigned"}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" onClick={() => openDetails(invoice)}>Details</Button>
                            <Button size="sm" variant="outline" onClick={() => {
                              setNewMessage("");
                              setConversationInvoice(invoice);
                            }}>
                              <MessageSquare className="mr-1.5 h-4 w-4" />
                              Chat
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => void openInvoiceFile(invoice)} disabled={openingFileId === invoice.id}>
                              {openingFileId === invoice.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Invoice"}
                            </Button>
                            {invoice.status === "Pending" && (
                              <Button size="sm" onClick={() => {
                                setBookingInvoice(invoice);
                                setBookingVoucherNumber(invoice.purchase_booking_voucher_number || "");
                              }}>
                                Purchase booking
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => void removeInvoice(invoice)}
                              disabled={deletingInvoiceId === invoice.id}
                            >
                              {deletingInvoiceId === invoice.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove"}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Upload service invoice</DialogTitle>
            <DialogDescription>
              Select the vendor and purchase order, then upload the invoice and set its purchase booking due date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpload} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="service-invoice-vendor">Vendor name</Label>
              <Input
                id="service-invoice-vendor"
                value={vendorSearch}
                onChange={(event) => {
                  setVendorSearch(event.target.value);
                  setSelectedPurchaseOrder("");
                  setIsPurchaseOrderListOpen(false);
                  setPurchaseOrderSearch("");
                }}
                placeholder="Type vendor name"
                autoComplete="off"
                required
              />
              {isLoadingVendors && (
                <p className="text-xs text-muted-foreground">Loading vendors…</p>
              )}
              {vendorSearch.trim() && filteredVendorSuggestions.length > 0 && (
                <div className="rounded-md border bg-background p-2">
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {filteredVendorSuggestions.map((vendor) => (
                      <button
                        key={vendor}
                        type="button"
                        className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                        onClick={() => {
                          setVendorSearch(vendor);
                          setSelectedPurchaseOrder("");
                          setPurchaseOrderSearch("");
                          setIsPurchaseOrderListOpen(false);
                        }}
                      >
                        {vendor}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {vendorSearch && !selectedVendor && !isLoadingVendors && filteredVendorSuggestions.length === 0 && (
                <p className="text-xs text-muted-foreground">No matching vendor found. Type the exact vendor name to continue.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-invoice-po-search">Purchase order</Label>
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
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading POs…</>
                ) : selectedPurchaseOrder ? (
                  `PO: ${selectedPurchaseOrder}`
                ) : (
                  "Select PO"
                )}
              </Button>
              {isPurchaseOrderListOpen && (
                <div className="space-y-2 rounded-md border p-2">
                  <Input
                    value={purchaseOrderSearch}
                    onChange={(event) => setPurchaseOrderSearch(event.target.value)}
                    placeholder="Search PO number or item"
                    aria-label="Search purchase orders"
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
                        No purchase orders found for this vendor.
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
              <p className="text-xs text-muted-foreground">Maximum file size: 25 MB. Detected fields will be prefilled for review.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="purchase-booking-due-date">Purchase booking due date</Label>
              <Input id="purchase-booking-due-date" type="date" value={purchaseBookingDueDate} onChange={(event) => setPurchaseBookingDueDate(event.target.value)} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsUploadOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isUploading}>
                {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                Create purchase booking task
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editingInvoice !== null} onOpenChange={(open) => { if (!open) setEditingInvoice(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Invoice #{editingInvoice?.id} details</DialogTitle>
            <DialogDescription>
              Review or update the extracted invoice information and purchase booking due date.
            </DialogDescription>
          </DialogHeader>
          {editingInvoice?.extraction_message && (
            <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{editingInvoice.extraction_message}</p>
          )}
          <form onSubmit={saveDetails} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="edit-purchase-booking-due-date">Purchase booking due date</Label>
                <Input id="edit-purchase-booking-due-date" type="date" value={editingDueDate} onChange={(event) => setEditingDueDate(event.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invoice-number">Invoice number</Label>
                <Input id="invoice-number" value={details.invoice_number || ""} onChange={(event) => updateDetail("invoice_number", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bill-to-name">Name / Bill to</Label>
                <Input id="bill-to-name" value={details.bill_to_name || ""} onChange={(event) => updateDetail("bill_to_name", event.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="billing-address">Billing address</Label>
                <Textarea id="billing-address" value={details.billing_address || ""} onChange={(event) => updateDetail("billing_address", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sold-by">Sold by</Label>
                <Input id="sold-by" value={details.sold_by || ""} onChange={(event) => updateDetail("sold_by", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="seller-address">Seller address</Label>
                <Input id="seller-address" value={details.seller_address || ""} onChange={(event) => updateDetail("seller_address", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invoice-date">Invoice date</Label>
                <Input id="invoice-date" type="date" value={details.invoice_date || ""} onChange={(event) => updateDetail("invoice_date", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invoice-time">Invoice time</Label>
                <Input id="invoice-time" type="time" value={details.invoice_time?.slice(0, 5) || ""} onChange={(event) => updateDetail("invoice_time", event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="invoice-value">Invoice value (₹)</Label>
                <Input id="invoice-value" type="number" min="0" step="0.01" value={details.invoice_value ?? ""} onChange={(event) => updateDetail("invoice_value", event.target.value === "" ? null : Number(event.target.value))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="payment-mode">Mode of payment</Label>
                <Input id="payment-mode" value={details.payment_mode || ""} onChange={(event) => updateDetail("payment_mode", event.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="transaction-id">Payment transaction ID</Label>
                <Input id="transaction-id" value={details.payment_transaction_id || ""} onChange={(event) => updateDetail("payment_transaction_id", event.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingInvoice(null)}>Close</Button>
              <Button type="submit" disabled={isSavingDetails}>
                {isSavingDetails && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save details
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={conversationInvoice !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConversationInvoice(null);
            setConversationMessages([]);
          }
        }}
      >
        <DialogContent className="sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>Invoice #{conversationInvoice?.id} conversation</DialogTitle>
            <DialogDescription>
              Messages stay with this invoice. Sending a reply automatically reassigns it to the original uploader.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="service-invoice-assignee">Assigned user</Label>
              <Select
                value={conversationInvoice?.assigned_to ? String(conversationInvoice.assigned_to) : "unassigned"}
                onValueChange={(value) => void updateAssignee(value)}
                disabled={isUpdatingAssignee || !users.length}
              >
                <SelectTrigger id="service-invoice-assignee">
                  <SelectValue placeholder={users.length ? "Select a user" : "No users available"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={String(user.id)}>
                      {user.name?.trim() || user.email || `User #${user.id}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                The user’s name is shown when available; email is used only when no name is set.
              </p>
            </div>

            <div className="max-h-[320px] min-h-32 space-y-3 overflow-y-auto rounded-md border p-3">
              {isLoadingMessages ? (
                <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading conversation…
                </div>
              ) : conversationMessages.length ? (
                conversationMessages.map((message) => (
                  <div key={message.id} className="rounded-md bg-muted/60 p-3">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium">
                        {message.user_name?.trim() || message.user_email || "Former user"}
                      </span>
                      <span className="text-muted-foreground">
                        {displayMessageTime(message.created_at)}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm">{message.message}</p>
                  </div>
                ))
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No messages yet. Start the conversation for this invoice.
                </p>
              )}
            </div>

            <form onSubmit={sendMessage} className="space-y-3">
              <Textarea
                value={newMessage}
                onChange={(event) => setNewMessage(event.target.value)}
                placeholder="Write a reply…"
                maxLength={5000}
                rows={3}
                required
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  {newMessage.length}/5000 characters
                </span>
                <Button
                  type="submit"
                  disabled={isLoadingMessages || isSendingMessage || !newMessage.trim()}
                >
                  {isSendingMessage ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="mr-2 h-4 w-4" />
                  )}
                  Send reply
                </Button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={bookingInvoice !== null} onOpenChange={(open) => { if (!open) setBookingInvoice(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Complete purchase booking for invoice #{bookingInvoice?.id}</DialogTitle>
            <DialogDescription>
              Enter the voucher number generated in Tally to mark this invoice as purchase booked.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={markPurchaseBooked} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="purchase-booking-voucher-number">Purchase booking voucher number</Label>
              <Input
                id="purchase-booking-voucher-number"
                value={bookingVoucherNumber}
                onChange={(event) => setBookingVoucherNumber(event.target.value)}
                maxLength={255}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBookingInvoice(null)}>Cancel</Button>
              <Button type="submit" disabled={isMarkingBooked}>
                {isMarkingBooked && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Mark purchase booked
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default withAuth(ServiceInvoiceTrackerPage, [1, 2, 4, 7, 10]);
