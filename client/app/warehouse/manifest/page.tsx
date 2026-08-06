"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  CloudUpload,
  ListChecks,
  FileText,
  Play,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Check,
  Loader2,
  Truck,
  PackageCheck,
} from "lucide-react";
import { withAuth } from "@/components/auth/withAuth";
import { PackingService } from "@/middleware/services/warehouse/PackingService";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import {
  ProductsService,
  ProductCategoriesService,
  Product,
  ProductCategory,
} from "@/middleware";
import { cn } from "@/lib/utils";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Link from "next/link";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type UploadType = "picklist" | "manifest" | "transporter";

function WarehouseUploadPage() {
  const [loading, setLoading] = useState(false);
  const [fetchingList, setFetchingList] = useState(true);
  const [uploadType, setUploadType] = useState<UploadType>("picklist");
  const [picklists, setPicklists] = useState<any[]>([]);
  const [allSkus, setAllSkus] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<ProductCategory[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [manifests, setManifests] = useState<any[]>([]);
  const [selectedManifest, setSelectedManifest] = useState<string | null>(null);
  const [pendingOrders, setPendingOrders] = useState<any[]>([]);
  const [fetchingPending, setFetchingPending] = useState(false);
  const [mailLoading, setMailLoading] = useState<string | null>(null);
  const [closeLoading, setCloseLoading] = useState<string | null>(null);
  const [picklistLoading, setPicklistLoading] = useState<number | null>(null);
  const [markAllPackedDate, setMarkAllPackedDate] = useState<string>("");
  const [markAllPackedLoading, setMarkAllPackedLoading] = useState(false);
  const [markAllPickedDate, setMarkAllPickedDate] = useState<string>("");
  const [markAllPickedLoading, setMarkAllPickedLoading] = useState(false);
  const [markAllPicklistDate, setMarkAllPicklistDate] = useState<string>("");
  const [markAllPicklistLoading, setMarkAllPicklistLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  
  // Disable present and future dates (max date is yesterday)
  const maxDate = new Date(Date.now() - 86400000).toISOString().split("T")[0];
  const [transporters, setTransporters] = useState<any[]>([]);
  const [transporterLoading, setTransporterLoading] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<number | "All">(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPicklists, setTotalPicklists] = useState(0);
  const [totalManifests, setTotalManifests] = useState(0);
  const [totalTransporters, setTotalTransporters] = useState(0);

  // Derive total for the active tab
  const activeTotal =
    uploadType === "picklist"
      ? totalPicklists
      : uploadType === "manifest"
        ? totalManifests
        : totalTransporters;
  const totalPages =
    pageSize === "All" ? 1 : Math.ceil(activeTotal / (pageSize as number));

  const renderPageSizeDropdown = () => (
    <div className="flex items-center gap-2">
      <span className="text-sm text-muted-foreground font-medium">Rows per page:</span>
      <Select
        value={pageSize.toString()}
        onValueChange={(val) => setPageSize(val === "All" ? "All" : Number(val))}
      >
        <SelectTrigger className="w-[70px] h-8 bg-card border-primary/20">
          <SelectValue placeholder="10" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="10">10</SelectItem>
          <SelectItem value="25">25</SelectItem>
          <SelectItem value="50">50</SelectItem>
          <SelectItem value="100">100</SelectItem>
          <SelectItem value="All">All</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );

  const renderPaginationFooter = (totalItems: number, totalPgs: number) => {
    if (totalItems === 0) return null;

    const startItem = pageSize === "All" ? 1 : (currentPage - 1) * (pageSize as number) + 1;
    const endItem =
      pageSize === "All"
        ? totalItems
        : Math.min(currentPage * (pageSize as number), totalItems);

    const getPageNumbers = () => {
      if (totalPgs <= 7) return Array.from({ length: totalPgs }, (_, i) => i + 1);
      if (currentPage <= 4) return [1, 2, 3, 4, 5, "...", totalPgs];
      if (currentPage >= totalPgs - 3)
        return [1, "...", totalPgs - 4, totalPgs - 3, totalPgs - 2, totalPgs - 1, totalPgs];
      return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPgs];
    };

    return (
      <div className="flex flex-col sm:flex-row items-center justify-between px-6 py-4 border-t bg-muted/10 gap-4">
        <div className="text-sm text-muted-foreground font-medium">
          Showing {startItem}-{endItem} of {totalItems} entries
        </div>

        <Pagination className="w-auto mx-0">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className={cn(
                  "cursor-pointer bg-card",
                  currentPage === 1 && "pointer-events-none opacity-50",
                )}
              />
            </PaginationItem>

            {getPageNumbers().map((pageNum, idx) => (
              <PaginationItem key={idx}>
                {pageNum === "..." ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    onClick={() => setCurrentPage(pageNum as number)}
                    isActive={currentPage === pageNum}
                    className={cn(
                      "cursor-pointer",
                      currentPage === pageNum
                        ? "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground"
                        : "bg-card",
                    )}
                  >
                    {pageNum}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}

            <PaginationItem>
              <PaginationNext
                onClick={() => setCurrentPage((p) => Math.min(totalPgs, p + 1))}
                className={cn(
                  "cursor-pointer bg-card",
                  currentPage === totalPgs && "pointer-events-none opacity-50",
                )}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    );
  };


  useEffect(() => {
    const preventDefault = (e: DragEvent) => {
      e.preventDefault();
    };

    window.addEventListener("dragover", preventDefault);
    window.addEventListener("drop", preventDefault);

    return () => {
      window.removeEventListener("dragover", preventDefault);
      window.removeEventListener("drop", preventDefault);
    };
  }, []);

  const loadPicklists = async (page = currentPage, limit = pageSize) => {
    setFetchingList(true);
    try {
      const [plRes, skus, cats] = await Promise.all([
        PackingService.getPicklists(page, limit),
        ProductsService.getAllProducts(),
        ProductCategoriesService.getProductCategories(),
      ]);
      setPicklists(plRes.data);
      setTotalPicklists(plRes.total);
      setAllSkus(skus);
      setAllCategories(cats || []);
    } catch (err) {
      toast.error("Failed to refresh picklists");
    } finally {
      setFetchingList(false);
    }
  };
  const loadManifests = async (page = currentPage, limit = pageSize) => {
    setFetchingList(true);
    try {
      const res = await PackingService.getManifests(page, limit);
      setManifests(res.data);
      setTotalManifests(res.total);
    } catch (err) {
      toast.error("Failed to refresh manifests");
    } finally {
      setFetchingList(false);
    }
  };

  const loadTransporters = async (page = currentPage, limit = pageSize) => {
    setFetchingList(true);
    try {
      const res = await PackingService.getTransporters(page, limit);
      setTransporters(res.data);
      setTotalTransporters(res.total);
    } catch (err) {
      toast.error("Failed to refresh transporters");
    } finally {
      setFetchingList(false);
    }
  };

  const handleMarkTransporterPicked = async (transporter: string, date: string) => {
    const key = `${transporter}-${date}`;
    if (transporterLoading === key) return;
    setTransporterLoading(key);
    try {
      await PackingService.markTransporterPicked({ transporter, date });
      toast.success(`${transporter || "UNASSIGNED"} marked as Picked`);
      loadTransporters();
    } catch {
      toast.error("Failed to mark transporter");
    } finally {
      setTransporterLoading(null);
    }
  };

  const loadPendingOrders = async (manifestNo: string) => {
    setFetchingPending(true);
    try {
      const data = await PackingService.getPendingManifestOrders(manifestNo);
      setPendingOrders(data);
      setSelectedManifest(manifestNo);
    } catch {
      toast.error("Failed to fetch pending orders");
    } finally {
      setFetchingPending(false);
    }
  };

  // Re-fetch when tab changes (reset page first)
  useEffect(() => {
    setCurrentPage(1);
    if (uploadType === "picklist") {
      loadPicklists(1, pageSize);
    } else if (uploadType === "manifest") {
      loadManifests(1, pageSize);
    } else {
      loadTransporters(1, pageSize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadType]);

  // Re-fetch when page number changes (same tab)
  useEffect(() => {
    if (uploadType === "picklist") {
      loadPicklists(currentPage, pageSize);
    } else if (uploadType === "manifest") {
      loadManifests(currentPage, pageSize);
    } else {
      loadTransporters(currentPage, pageSize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage]);

  // When pageSize changes, reset to page 1 and re-fetch
  useEffect(() => {
    setCurrentPage(1);
    if (uploadType === "picklist") {
      loadPicklists(1, pageSize);
    } else if (uploadType === "manifest") {
      loadManifests(1, pageSize);
    } else {
      loadTransporters(1, pageSize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSize]);

  useEffect(() => {
    if (uploadType !== "manifest") {
      setSelectedManifest(null);
      setPendingOrders([]);
    }
  }, [uploadType]);

  const skuMap = useMemo(() => {
    const map = new Map<string, Product>();
    allSkus.forEach((p) => map.set(p.sku, p));
    return map;
  }, [allSkus]);

  const categoryMap = useMemo(() => {
    const map = new Map<number, string>();
    allCategories.forEach((c) => map.set(c.id, c.code || "General"));
    return map;
  }, [allCategories]);
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      uploadFile(file);
    }
  };

  const handlePrintMissing = (pl: any) => {
    if (!pl.issue_details?.length) {
      toast.error("No issue details found to print.");
      return;
    }

    const payload = {
      sku: pl.issue_details.map((item: any) => item.sku),
      quantity: pl.issue_details.map((item: any) => item.qty),
      price: pl.issue_details.map((item: any) => {
        const product = skuMap.get(item.sku);
        return Number(product?.mrp || 0);
      }),
      productName: pl.issue_details.map((item: any) => {
        const product = skuMap.get(item.sku);
        let name = product?.name || item.sku;
        return name.toLowerCase().includes("hair drama")
          ? name
          : `Hair Drama Co. ${name}`;
      }),
      barcode: pl.issue_details.map((item: any) => {
        const product = skuMap.get(item.sku);
        return product?.barcode || item.sku;
      }),
      category: pl.issue_details.map((item: any) => {
        const product = skuMap.get(item.sku);
        return product ? categoryMap.get(product.category) : "General";
      }),
      barcodetype: pl.issue_details.map(() => "general"),
    };

    PrintLabelService.generateLabel(payload)
      .then((response) => {
        PrintLabelService.openPdf(response);
        toast.success(`Labels printed for ${pl.picklist_no}`);
      })
      .catch(() => toast.error("Failed to generate labels"));
  };

  const handleMarkAsPicked = async (id: number) => {
    if (picklistLoading === id) return;

    setPicklistLoading(id);

    try {
      await PackingService.finalizePicklist(id);
      toast.success("Status updated to Finished.");
      loadPicklists();
    } catch {
      toast.error("Failed to update status.");
    } finally {
      setPicklistLoading(null);
    }
  };
  const handleSendManifestMail = async (manifestNo: string) => {
    if (mailLoading === manifestNo) return;

    setMailLoading(manifestNo);

    try {
      await PackingService.sendManifestIssueEmail(manifestNo);
      toast.success(`Issue mail sent for ${manifestNo}`);
    } catch {
      toast.error("Failed to send issue email");
    } finally {
      setMailLoading(null);
    }
  };
  const handleMarkManifestPacked = async (manifestNo: string) => {
    if (closeLoading === manifestNo) return;

    setCloseLoading(manifestNo);

    try {
      await PackingService.closeManifest(manifestNo);
      toast.success(`Manifest ${manifestNo} closed`);
      loadManifests();
    } catch {
      toast.error("Failed to close manifest");
    } finally {
      setCloseLoading(null);
    }
  };

  const handleMarkAllPacked = async () => {
    if (!markAllPackedDate) {
      toast.error("Please select a date first");
      return;
    }
    if (markAllPackedLoading) return;
    setMarkAllPackedLoading(true);
    try {
      const res = await PackingService.markAllPackedByDate(markAllPackedDate);
      toast.success(res?.message || "Orders marked as packed");
      loadManifests();
    } catch {
      toast.error("Failed to mark orders as packed");
    } finally {
      setMarkAllPackedLoading(false);
    }
  };

  const handleMarkAllTransporterPicked = async () => {
    if (!markAllPickedDate) {
      toast.error("Please select a date first");
      return;
    }
    if (markAllPickedLoading) return;
    setMarkAllPickedLoading(true);
    try {
      const res =
        await PackingService.markAllTransporterPickedByDate(markAllPickedDate);
      toast.success(res?.message || "Orders marked as transporter picked");
      loadTransporters();
    } catch {
      toast.error("Failed to mark orders as transporter picked");
    } finally {
      setMarkAllPickedLoading(false);
    }
  };

  const handleMarkAllPicklistsPicked = async () => {
    if (!markAllPicklistDate) {
      toast.error("Please select a date first");
      return;
    }
    if (markAllPicklistLoading) return;
    setMarkAllPicklistLoading(true);
    try {
      const res =
        await PackingService.markAllPicklistsPickedByDate(markAllPicklistDate);
      toast.success(res?.message || "Picklists marked as picked");
      loadPicklists();
    } catch {
      toast.error("Failed to mark picklists as picked");
    } finally {
      setMarkAllPicklistLoading(false);
    }
  };

  const uploadFile = async (file: File) => {
    if (!file || loading) return;

    // Quick client-side check to prevent obvious mismatches mentioned by user
    const fileName = file.name.toLowerCase();
    const isPicklistFile =
      fileName.includes("picklist") || fileName.includes("pick_list");
    const isManifestFile = fileName.includes("manifest");

    if (uploadType === "manifest" && isPicklistFile && !isManifestFile) {
      toast.error("File Mismatch", {
        description:
          "You are attempting to upload a Picklist in the Manifest tab. Please switch to the Pick List tab first.",
      });
      return;
    }

    if (uploadType === "picklist" && isManifestFile && !isPicklistFile) {
      toast.error("File Mismatch", {
        description:
          "You are attempting to upload a Manifest in the Pick List tab. Please switch to the Manifest tab first.",
      });
      return;
    }

    setLoading(true);
    try {
      if (uploadType === "manifest") {
        await PackingService.postUploadManifest(file);
        toast.success("Manifest Uploaded Successfully");
        loadManifests();
      } else {
        await PackingService.postUploadPickList(file);
        toast.success("Pick List Uploaded Successfully");
        loadPicklists();
      }
    } catch (err: any) {
      // The backend now returns a specific error if manifest markers are missing
      toast.error("Upload Failed", {
        description: err.message || "Invalid file format for this tab.",
      });
    } finally {
      setLoading(false);
      // Reset input value so same file can be uploaded again if needed
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="max-w-8xl mx-auto mt-10 p-6 space-y-12">
      <div className="flex justify-between items-end">
        <div className="space-y-2">
          <h1 className="text-3xl font-black italic uppercase tracking-tighter">
            Warehouse Imports
          </h1>
          <p className="text-muted-foreground font-medium">
            Manage picking and manifests
          </p>
        </div>
        <Tabs
          value={uploadType}
          onValueChange={(v) => setUploadType(v as UploadType)}
          className="w-[300px]"
        >
          <TabsList className="grid w-full grid-cols-3 bg-muted/50 p-1 rounded-xl">
            <TabsTrigger value="picklist" className="rounded-lg font-bold">
              <ListChecks className="w-4 h-4 mr-2" />
              Pick List
            </TabsTrigger>
            <TabsTrigger value="manifest" className="rounded-lg font-bold">
              <FileText className="w-4 h-4 mr-2" />
              Manifest
            </TabsTrigger>
            <TabsTrigger value="transporter" className="rounded-lg font-bold">
              <Truck className="w-4 h-4 mr-2" />
              Transporters
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {uploadType !== "transporter" && (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            "p-12 rounded-[2.5rem] border-4 border-dashed bg-card text-center cursor-pointer transition-all",
            dragActive
              ? "border-primary bg-primary/5"
              : "border-muted-foreground/20 hover:border-primary/40",
          )}
        >
          {loading ? (
            <Loader2 className="mx-auto w-12 h-12 text-primary animate-spin mb-4" />
          ) : (
            <CloudUpload className="mx-auto w-12 h-12 text-primary mb-4" />
          )}
          <h2 className="text-xl font-bold">
            {loading ? "Uploading..." : `Drag & Drop ${uploadType} Excel`}
          </h2>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => e.target.files && uploadFile(e.target.files[0])}
          />
        </div>
      )}

      {uploadType === "picklist" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-8 bg-primary rounded-full" />
              <h2 className="text-2xl font-black uppercase italic tracking-tighter">
                Active Picklists
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 ml-auto">
              {/* Mark All as Picked bulk action */}
              <div className="flex items-center gap-2 bg-card border border-primary/20 rounded-xl px-3 py-2 shadow-sm">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground whitespace-nowrap">
                  Picked up to
                </label>
                <input
                  type="date"
                  max={maxDate}
                  value={markAllPicklistDate}
                  onChange={(e) => setMarkAllPicklistDate(e.target.value)}
                  className="text-sm font-semibold bg-transparent border-none outline-none text-foreground cursor-pointer"
                />
                <button
                  disabled={!markAllPicklistDate || markAllPicklistLoading}
                  onClick={handleMarkAllPicklistsPicked}
                  className={cn(
                    "flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-white font-black text-[10px] uppercase tracking-wider transition-all shadow-md",
                    !markAllPicklistDate || markAllPicklistLoading
                      ? "bg-emerald-300 cursor-not-allowed"
                      : "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25",
                  )}
                >
                  {markAllPicklistLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <PackageCheck className="w-3 h-3" />
                  )}
                  Mark All Picked
                </button>
              </div>
              {renderPageSizeDropdown()}
            </div>
          </div>

          {fetchingList ? (
            /* Loader for Dashboard while fetching */
            <div className="flex flex-col items-center justify-center py-20 bg-card border rounded-[2rem] shadow-sm">
              <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
              <p className="text-sm font-bold text-muted-foreground animate-pulse">
                FETCHING LATEST PICKLISTS...
              </p>
            </div>
          ) : (
            <div className="bg-card border rounded-[2rem] overflow-scroll no-scrollbar shadow-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-muted/30 text-[10px] uppercase font-black tracking-widest text-muted-foreground">
                  <tr>
                    <th className="px-8 py-5">No</th>
                    <th className="px-8 py-5 text-center">Uploaded At</th>
                    <th className="px-8 py-5 text-center">Speed</th>
                    <th className="px-8 py-5 text-center">Progress</th>
                    <th className="px-8 py-5 text-center">Issues</th>
                    <th className="px-8 py-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-muted/10 font-medium">
                  {picklists.map((pl: any) => {
                    const is100Percent = pl.percent === 100;
                    const hasLabelIssues = pl.label_issues > 0;
                    const isFinished = pl.status === "picked";

                    return (
                      <tr
                        key={pl.id}
                        className="hover:bg-muted/5 transition-colors group text-sm"
                      >
                        {/* Picklist Number */}
                        <td className="px-8 py-6 font-black text-primary uppercase">
                          {pl.picklist_no}
                        </td>

                        {/* Uploaded At - Formatted from API */}
                        <td className="px-8 py-6 text-center text-muted-foreground whitespace-nowrap">
                          {pl.created_at}
                        </td>

                        {/* Speed Section */}
                        <td className="px-8 py-6 text-center text-[11px] font-black tracking-widest text-primary bg-primary/5 rounded-lg border-l-4 border-primary/20">
                          <div className="flex flex-col items-center gap-1">
                            <span>{pl.avg_time || "N/A"}</span>
                            {pl.total_net_time && pl.total_net_time !== "N/A" && (
                              <span className="text-[9px] text-muted-foreground bg-white/50 px-2 py-0.5 dark:bg-black/50 rounded-full border border-primary/10">
                                {pl.total_net_time} net
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Progress Section */}
                        <td className="px-8 py-6">
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-[10px] font-black uppercase tracking-tighter">
                              {pl.progress}
                            </span>
                            <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div
                                className={cn(
                                  "h-full transition-all duration-700",
                                  is100Percent ? "bg-green-500" : "bg-primary",
                                )}
                                style={{ width: `${pl.percent}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Issues Section */}
                        <td className="px-8 py-6 text-center">
                          {hasLabelIssues ? (
                            <div className="inline-flex items-center gap-1 text-red-500 font-black text-[10px] bg-red-500/10 px-2 py-1 rounded italic">
                              <AlertTriangle className="w-3 h-3" />{" "}
                              {pl.label_issues} ISSUES
                            </div>
                          ) : (
                            <span className="text-muted-foreground/30">
                              <Check className="w-4 h-4 mx-auto" />
                            </span>
                          )}
                        </td>

                        {/* DYNAMIC ACTION LOGIC */}
                        <td className="px-8 py-6 text-right">
                          {isFinished ? (
                            <div className="text-green-500 font-black text-[10px] uppercase italic flex items-center justify-end gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Finished
                            </div>
                          ) : !is100Percent ? (
                            /* Progress incomplete: Start/Resume Picking */
                            <Link href={`/warehouse/pick/${pl.id}`}>
                              <button className="px-5 py-2 rounded-lg bg-secondary text-secondary-foreground font-black text-[10px] flex items-center gap-2 hover:text-white transition-all ml-auto">
                                <Play className="w-3 h-3 fill-current" /> START
                                PICKING
                              </button>
                            </Link>
                          ) : (
                            /* Progress 100%: Handle Issues then Finalize */
                            <div className="flex justify-end gap-2">
                              {hasLabelIssues && (
                                <button
                                  onClick={() => handlePrintMissing(pl)}
                                  className="px-5 py-2 rounded-lg bg-amber-500 text-white font-black text-[10px] flex items-center gap-2 hover:bg-amber-600 transition-all shadow-lg shadow-amber-500/20"
                                >
                                  <Printer className="w-3 h-3" /> PRINT MISSING
                                </button>
                              )}
                              <button
                                disabled={picklistLoading === pl.id}
                                onClick={() => handleMarkAsPicked(pl.id)}
                                className={cn(
                                  "px-5 py-2 rounded-lg text-white font-black text-[10px] flex items-center gap-2 transition-all",
                                  picklistLoading === pl.id
                                    ? "bg-green-300 cursor-not-allowed"
                                    : "bg-green-500 hover:bg-green-600",
                                )}
                              >
                                {picklistLoading === pl.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                MARK PICKED
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {renderPaginationFooter(totalPicklists, totalPages)}
            </div>
          )}
        </div>
      ) : uploadType === "manifest" ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-8 bg-primary rounded-full" />
              <h2 className="text-2xl font-black uppercase italic tracking-tighter">
                Active Manifests
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 ml-auto">
              {/* Mark All as Packed bulk action */}
              <div className="flex items-center gap-2 bg-card border border-primary/20 rounded-xl px-3 py-2 shadow-sm">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground whitespace-nowrap">
                  Packed up to
                </label>
                <input
                  type="date"
                  max={maxDate}
                  value={markAllPackedDate}
                  onChange={(e) => setMarkAllPackedDate(e.target.value)}
                  className="text-sm font-semibold bg-transparent border-none outline-none text-foreground cursor-pointer"
                />
                <button
                  disabled={!markAllPackedDate || markAllPackedLoading}
                  onClick={handleMarkAllPacked}
                  className={cn(
                    "flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-white font-black text-[10px] uppercase tracking-wider transition-all shadow-md",
                    !markAllPackedDate || markAllPackedLoading
                      ? "bg-emerald-300 cursor-not-allowed"
                      : "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25",
                  )}
                >
                  {markAllPackedLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <PackageCheck className="w-3 h-3" />
                  )}
                  Mark All Packed
                </button>
              </div>
              {renderPageSizeDropdown()}
            </div>
          </div>

          {fetchingList ? (
            <div className="flex flex-col items-center justify-center py-20 bg-card border rounded-[2rem] shadow-sm">
              <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
              <p className="text-sm font-bold text-muted-foreground animate-pulse">
                FETCHING LATEST MANIFESTS...
              </p>
            </div>
          ) : (
            <div className="bg-card border rounded-[2rem] overflow-scroll no-scrollbar shadow-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-muted/30 text-[10px] uppercase font-black tracking-widest text-muted-foreground">
                  <tr>
                    <th className="px-8 py-5">Manifest</th>
                    <th className="px-8 py-5 text-center">Channel</th>
                    <th className="px-8 py-5 text-center">Uploaded At</th>
                    <th className="px-8 py-5 text-center">Speed</th>
                    <th className="px-8 py-5 text-center">Orders</th>
                    <th className="px-8 py-5 text-center">Qty</th>
                    <th className="px-8 py-5 text-center">Issues</th>
                    <th className="px-8 py-5 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-muted/10 font-medium">
                  {manifests.map((m: any) => {
                    const isComplete = m.percent === 100;
                    const hasIssues = m.image_issues > 0;

                    return (
                      <tr
                        key={m.manifest_no}
                        className="hover:bg-muted/5 transition-colors text-sm"
                      >
                        {/* Manifest No */}
                        <td className="px-8 py-6 font-black text-primary uppercase">
                          {m.manifest_no}
                        </td>

                        {/* Channel */}
                        <td className="px-8 py-6 text-center">{m.channel}</td>

                        {/* Uploaded */}
                        <td className="px-8 py-6 text-center text-muted-foreground whitespace-nowrap">
                          {m.created_at}
                        </td>

                        {/* Speed Section */}
                        <td className="px-8 py-6 text-center text-[11px] font-black tracking-widest text-primary bg-primary/5 rounded-lg border-l-4 border-primary/20">
                          <div className="flex flex-col items-center gap-1">
                            <span>{m.avg_time || "N/A"}</span>
                            {m.total_net_time && m.total_net_time !== "N/A" && (
                              <span className="text-[9px] text-muted-foreground bg-white/50 px-2 py-0.5 rounded-full border border-primary/10">
                                {m.total_net_time} net
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Order Progress */}
                        <td className="px-8 py-6">
                          <div
                            className="flex flex-col items-center gap-1 cursor-pointer"
                            onClick={() => loadPendingOrders(m.manifest_no)}
                          >
                            <span className="text-[10px] font-black uppercase tracking-tighter hover:underline">
                              {m.progress}
                            </span>
                            <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div
                                className={cn(
                                  "h-full transition-all duration-700",
                                  m.percent === 100 ? "bg-green-500" : "bg-primary",
                                )}
                                style={{ width: `${m.percent}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Total Qty */}
                        <td className="px-8 py-6 text-center">{m.total_qty}</td>

                        {/* Image Issues */}
                        <td className="px-8 py-6 text-center">
                          {hasIssues ? (
                            <div className="inline-flex items-center gap-1 text-red-500 font-black text-[10px] bg-red-500/10 px-2 py-1 rounded italic">
                              <AlertTriangle className="w-3 h-3" /> {m.image_issues}
                            </div>
                          ) : (
                            <span className="text-muted-foreground/30">
                              <Check className="w-4 h-4 mx-auto" />
                            </span>
                          )}
                        </td>
                        <td className="px-8 py-6 text-right">
                          {!isComplete ? (
                            // 🟡 START MANIFEST
                            <Link href={`/warehouse/qc-pack`}>
                              <button className="px-5 py-2 rounded-lg bg-secondary text-secondary-foreground font-black text-[10px] flex items-center gap-2 hover:text-white transition-all ml-auto">
                                <Play className="w-3 h-3 fill-current" /> START
                              </button>
                            </Link>
                          ) : (
                            <div className="flex justify-end gap-2">
                              {/* 🔴 SEND ISSUE MAIL */}
                              {hasIssues && (
                                <button
                                  disabled={mailLoading === m.manifest_no}
                                  onClick={() =>
                                    handleSendManifestMail(m.manifest_no)
                                  }
                                  className={cn(
                                    "px-5 py-2 rounded-lg text-white font-black text-[10px] flex items-center gap-2 transition-all shadow-lg",
                                    mailLoading === m.manifest_no
                                      ? "bg-amber-300 cursor-not-allowed"
                                      : "bg-amber-500 hover:bg-amber-600 shadow-amber-500/20",
                                  )}
                                >
                                  {mailLoading === m.manifest_no ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <AlertTriangle className="w-3 h-3" />
                                  )}
                                  SEND MAIL
                                </button>
                              )}

                              {/* 🟢 MARK MANIFEST PACKED */}
                              <button
                                disabled={closeLoading === m.manifest_no}
                                onClick={() =>
                                  handleMarkManifestPacked(m.manifest_no)
                                }
                                className={cn(
                                  "px-5 py-2 rounded-lg text-white font-black text-[10px] flex items-center gap-2 transition-all",
                                  closeLoading === m.manifest_no
                                    ? "bg-green-300 cursor-not-allowed"
                                    : "bg-green-500 hover:bg-green-600",
                                )}
                              >
                                {closeLoading === m.manifest_no ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                MARK PACKED
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {renderPaginationFooter(totalManifests, totalPages)}
            </div>
          )}
          {selectedManifest && (
            <div className="space-y-4 mt-10">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-black uppercase italic">
                  Pending Orders - {selectedManifest}
                </h3>

                <button
                  className="text-sm font-bold underline"
                  onClick={() => {
                    setSelectedManifest(null);
                    setPendingOrders([]);
                  }}
                >
                  Close
                </button>
              </div>

              {fetchingPending ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : (
                <div className="bg-card border rounded-[2rem] overflow-scroll shadow-xl">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-muted/30 text-[10px] uppercase font-black tracking-widest text-muted-foreground">
                      <tr>
                        <th className="px-8 py-5">Order No</th>
                        <th className="px-8 py-5 text-center">Channel</th>
                        <th className="px-8 py-5 text-center">Qty</th>
                        <th className="px-8 py-5 text-center">Created</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-muted/10 font-medium">
                      {pendingOrders.map((o: any) => (
                        <tr key={o.barcode} className="hover:bg-muted/5 text-sm">
                          <td className="px-8 py-6 font-bold">{o.order_no}</td>
                          <td className="px-8 py-6 text-center">{o.channel}</td>
                          <td className="px-8 py-6 text-center">{o.total_qty}</td>
                          <td className="px-8 py-6 text-center text-muted-foreground">
                            {o.created_at}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-8 bg-primary rounded-full" />
              <h2 className="text-2xl font-black uppercase italic tracking-tighter">
                Active Transporters
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 ml-auto">
              {/* Mark All as Picked bulk action */}
              <div className="flex items-center gap-2 bg-card border border-primary/20 rounded-xl px-3 py-2 shadow-sm">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground whitespace-nowrap">
                  Picked up to
                </label>
                <input
                  type="date"
                  max={maxDate}
                  value={markAllPickedDate}
                  onChange={(e) => setMarkAllPickedDate(e.target.value)}
                  className="text-sm font-semibold bg-transparent border-none outline-none text-foreground cursor-pointer"
                />
                <button
                  disabled={!markAllPickedDate || markAllPickedLoading}
                  onClick={handleMarkAllTransporterPicked}
                  className={cn(
                    "flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-white font-black text-[10px] uppercase tracking-wider transition-all shadow-md",
                    !markAllPickedDate || markAllPickedLoading
                      ? "bg-emerald-300 cursor-not-allowed"
                      : "bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25",
                  )}
                >
                  {markAllPickedLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <PackageCheck className="w-3 h-3" />
                  )}
                  Mark All Picked
                </button>
              </div>
              {renderPageSizeDropdown()}
            </div>
          </div>

          {fetchingList ? (
            <div className="flex flex-col items-center justify-center py-20 bg-card border rounded-[2rem] shadow-sm">
              <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
              <p className="text-sm font-bold text-muted-foreground animate-pulse">
                FETCHING TRANSPORTERS...
              </p>
            </div>
          ) : (
            <div className="bg-card border rounded-[2rem] overflow-scroll no-scrollbar shadow-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-muted/30 text-[10px] uppercase font-black tracking-widest text-muted-foreground">
                  <tr>
                    <th className="px-8 py-5">Date</th>
                    <th className="px-8 py-5 text-center">Transporter</th>
                    <th className="px-8 py-5 text-center">Progress</th>
                    <th className="px-8 py-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-muted/10 font-medium">
                  {transporters.map((t: any) => {
                    const isComplete = t.percent === 100;
                    const key = `${t.transporter}-${t.raw_date}`;

                    return (
                      <tr
                        key={key}
                        className="hover:bg-muted/5 transition-colors text-sm"
                      >
                        <td className="px-8 py-6 font-black text-primary uppercase">
                          {t.date}
                        </td>
                        <td className="px-8 py-6 text-center">{t.transporter}</td>
                        <td className="px-8 py-6">
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-[10px] font-black uppercase tracking-tighter hover:underline">
                              {t.progress}
                            </span>
                            <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
                              <div
                                className={cn(
                                  "h-full transition-all duration-700",
                                  t.percent === 100 ? "bg-green-500" : "bg-primary",
                                )}
                                style={{ width: `${t.percent}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-8 py-6 text-right">
                          {isComplete ? (
                            <button
                              disabled={transporterLoading === key}
                              onClick={() =>
                                handleMarkTransporterPicked(
                                  t.transporter,
                                  t.raw_date,
                                )
                              }
                              className={cn(
                                "px-5 py-2 rounded-lg text-white font-black text-[10px] flex items-center gap-2 transition-all shadow-lg ml-auto",
                                transporterLoading === key
                                  ? "bg-green-300 cursor-not-allowed"
                                  : "bg-green-500 hover:bg-green-600 shadow-green-500/20",
                              )}
                            >
                              {transporterLoading === key ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3" />
                              )}
                              MARK PICKED
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-muted-foreground uppercase italic px-5 py-2 inline-block">
                              Processing...
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {renderPaginationFooter(totalTransporters, totalPages)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default withAuth(WarehouseUploadPage, [1, 2, 3, 4, 5, 7, 8, 9, 10, 11]);
