"use client";

import { FormEvent, useEffect, useState, useRef, useMemo } from "react";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  TrendingUp,
  Package,
  BarChart3,
  AlertTriangle,
  Trophy,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ChartTooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import Top80ProductCard from "@/components/Top80ProductCard";
import { SalesService, ProductTagsService } from "@/middleware";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ChannelMatrix } from "@/middleware";
import { SalesDashboardTable } from "@/components/SalesDashboardTable";
import { MultiSelect } from "@/components/ui/multi-select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { withAuth } from "@/components/auth/withAuth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { UploadFileDialog } from "@/components/ui/bulk-upload";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import useSearchStore from "@/stores/searchStore";

// --- Type Definitions ---
interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}
interface Option {
  label: string;
  value: string;
}

// --- Hardcoded options ---
const productValues = ["HIGH", "LOW"];
const productUtilizations = ["HIGH", "LOW"];
// const channelOptions: Option[] = [
//   { label: "Shopify", value: "Shopify" },
//   { label: "Nykaa Fashion", value: "Nykaa Fashion" },
//   { label: "Myntraa", value: "Myntraa" },
//   { label: "Nykaa", value: "Nykaa" },
//   { label: "Promotional", value: "Promotional" },
//   { label: "Amazon Easyship", value: "Amazon Easyship" },
// ];
const PER_PAGE = 30;
const formatINRCompact = (value: number) => {
  const trim = (num: number, digits = 2) =>
    num
      .toFixed(digits)
      .replace(/\.0+$/, "")
      .replace(/(\.\d*[1-9])0+$/, "$1");

  if (value >= 1e7) return `₹${trim(value / 1e7)}Cr`;
  if (value >= 1e5) return `₹${trim(value / 1e5)}L`;
  if (value >= 1e3) return `₹${trim(value / 1e3, 1)}k`;
  return `₹${value}`;
};

const SalesDashboardPage = () => {
  const [cachedPages, setCachedPages] = useState<{
    [page: number]: { data: any[]; pagination: Pagination };
  }>({});
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingFilters, setIsLoadingFilters] = useState(true);

  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [collections, setCollections] = useState<ProductTag[]>([]);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const isInitialMount = useRef(true);
  const [channelOptions, setChannelOptions] = useState<Option[]>([]);
  const [isLoadingChannels, setIsLoadingChannels] = useState(true);
  const [uploadTop80DialogOpen, setUploadTop80DialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("top_80");
  const [top80Metric, setTop80Metric] = useState<"qty" | "revenue">("qty");
  const [top80Data, setTop80Data] = useState<ChannelMatrix[]>([]);
  const [isTop80Loading, setIsTop80Loading] = useState(false);

  // State for what the user is currently selecting ("draft state")
  const [filterSelections, setFilterSelections] = useState({
    product_type: "finished_goods",
    value: "HIGH",
    utilization: "HIGH",
    owner_name: "",
    collection_id: "",
    channels: [] as Option[],
    end_date: new Date(),
  });

  // State for the filters that have been submitted with the button ("committed state")
  const [appliedFilters, setAppliedFilters] = useState({
    ...filterSelections,
    channels: "",
    end_date: format(filterSelections.end_date, "yyyy-MM-dd"),
  });

  const fetchTop80Matrix = async () => {
    setIsTop80Loading(true);
    try {
      const data = await SalesService.getTop80Matrix(top80Metric);
      setTop80Data(data);
    } catch (error) {
      toast.error("Failed to load Top 80% matrix");
    } finally {
      setIsTop80Loading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "top_80") {
      fetchTop80Matrix();
    }
  }, [activeTab, top80Metric]);

  // --- Handlers for dropdowns (only update selection state) ---
  const handleFilterChange = (
    field: keyof Omit<typeof filterSelections, "channels" | "end_date">,
    value: string,
  ) => {
    const finalValue = value === "all" ? "" : value;
    setFilterSelections((prev) => {
      const newSelections = { ...prev, [field]: finalValue };
      if (field === "owner_name") {
        newSelections.collection_id = "";
      }
      return newSelections;
    });
  };
  const handleChannelChange = (selectedOptions: Option[]) => {
    setFilterSelections((prev) => ({ ...prev, channels: selectedOptions }));
  };
  const handleDateChange = (date: Date | undefined) => {
    setFilterSelections((prev) => ({ ...prev, end_date: date || new Date() }));
  };

  // "Apply Filters" button commits selections and triggers a data fetch
  const handleApplyFilters = (e: FormEvent) => {
    e.preventDefault();
    setAppliedFilters({
      ...filterSelections,
      channels: filterSelections.channels.map((c) => c.value).join(","),
      end_date: format(filterSelections.end_date, "yyyy-MM-dd"),
    });
  };
  const handleTop80SalesUpload = async (file: File) => {
    try {
      const res = await SalesService.postTop80SalesBulkImport(file);
      toast.success(res.message || "Top 80% data imported successfully.");
      if (activeTab === "top_80") fetchTop80Matrix();
    } catch (error: any) {
      toast.error(error.body?.message || "Error uploading Top 80% data.");
    }
  };

  const getSmartInsights = () => {
    if (!top80Data.length) return null;

    // 1. Top Channels (Sorted by total_metric)
    const sortedChannels = [...top80Data]
      .sort((a, b) => b.total_metric - a.total_metric)
      .slice(0, 3);

    const stockMap = new Map();
    const trendMap = new Map();
    const allSkuSet = new Set();

    // 2. Loop through channels and products
    top80Data.forEach((channel) => {
      channel.products.forEach((prod) => {
        // FIX: Add to set immediately to get accurate total count
        allSkuSet.add(prod.sku);

        // --- 1. Production Risk Logic (Safety Gap) ---
        const drr = prod.drr || 0;
        const daysLeft = drr > 0 ? prod.live_inv / drr : 999;
        const leadTime = prod.lead_time || 14; // From your new API field
        const safetyGap = daysLeft - leadTime;

        // Business Rule: Critical if stock lasts less than lead time + 3 days buffer
        if (safetyGap < 3) {
          const existing = stockMap.get(prod.sku);
          if (!existing || safetyGap < existing.safetyGap) {
            stockMap.set(prod.sku, {
              sku: prod.sku,
              name: prod.name,
              daysLeft,
              leadTime,
              safetyGap,
              live_inv: prod.live_inv,
              channel: channel.channel,
              impact: prod.period_30d, // For sorting priority
            });
          }
        }

        // --- 2. Trending Logic ---
        const last7 = prod.period_7d;
        const prev23 = prod.period_30d - prod.period_7d;
        if (prev23 <= 0) return;

        const growth = ((last7 / 7 - prev23 / 23) / (prev23 / 23 || 1)) * 100;
        const trendScore = growth * Math.log1p(prod.period_30d);

        const existingTrend = trendMap.get(prod.sku);
        if (!existingTrend || trendScore > existingTrend.trendScore) {
          trendMap.set(prod.sku, {
            sku: prod.sku,
            name: prod.name,
            growth,
            trendScore,
            channel: channel.channel,
          });
        }
      });
    });

    // Sort Alerts: Most "Late" items (lowest safetyGap) first, then by highest impact
    const stockAlerts = Array.from(stockMap.values()).sort((a, b) => {
      if (a.safetyGap !== b.safetyGap) return a.safetyGap - b.safetyGap;
      return b.impact - a.impact;
    });

    return {
      sortedChannels,
      trendingSKUs: Array.from(trendMap.values())
        .sort((a, b) => b.trendScore - a.trendScore)
        .slice(0, 3),
      stockAlerts,
      totalUniqueSkus: allSkuSet.size,
      criticalSkuCount: stockAlerts.length,
    };
  };

  // Define clean colors for Dark/Light mode
  const chartColors = ["#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#ec4899"];

  const getChartData = () => {
    // We'll map the channels into a format Recharts understands
    // x-axis: 30D Avg, 7D Avg, Yesterday
    const labels = ["30D Avg", "7D Avg", "Yesterday"];
    return labels.map((label, idx) => {
      const entry: any = { name: label };
      top80Data.forEach((channel) => {
        if (idx === 0)
          entry[channel.channel] = Math.round(
            channel.products.reduce((acc, p) => acc + p.period_30d, 0) / 30,
          );
        if (idx === 1)
          entry[channel.channel] = Math.round(
            channel.products.reduce((acc, p) => acc + p.period_7d, 0) / 7,
          );
        if (idx === 2)
          entry[channel.channel] = channel.products.reduce(
            (acc, p) => acc + p.yesterday,
            0,
          );
      });
      return entry;
    });
  };

  const insights = useMemo(() => getSmartInsights(), [top80Data, top80Metric]);

  const chartData = useMemo(() => getChartData(), [top80Data, top80Metric]);

  // --- Data Fetching Hooks ---
  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        const [types, ownerList, allCollections] = await Promise.all([
          ProductTagsService.getProductTypes(),
          ProductTagsService.getAllOwners(),
          ProductTagsService.getProductTags(),
        ]);
        setProductTypes(types);
        setOwners(ownerList);
        setCollections(allCollections.tags);
      } catch (error) {
        console.error("Failed to fetch filter data:", error);
      } finally {
        setIsLoadingFilters(false);
      }
    };
    fetchDropdownData();
  }, []);

  useEffect(() => {
    const fetchChannels = async () => {
      try {
        const res = await SalesService.getSalesChannels();
        const options: Option[] = res.channels.map((channel: string) => ({
          label: channel,
          value: channel,
        }));
        setChannelOptions(options);
      } catch (error) {
        console.error("Failed to fetch channels:", error);
        setChannelOptions([]);
      } finally {
        setIsLoadingChannels(false);
      }
    };

    fetchChannels();
  }, []);

  useEffect(() => {
    if (isLoadingFilters) return;
    const fetchCollectionsForOwner = async () => {
      try {
        if (filterSelections.owner_name) {
          const collectionList = await ProductTagsService.getCollectionsByOwner(
            filterSelections.owner_name,
          );
          setCollections(collectionList);
        } else {
          const allCollectionsResponse = await ProductTagsService.getProductTags();
          setCollections(allCollectionsResponse.tags);
        }
      } catch (error) {
        console.error("Failed to fetch collections for owner:", error);
        setCollections([]);
      }
    };
    fetchCollectionsForOwner();
  }, [filterSelections.owner_name, isLoadingFilters]);

  // This effect resets the page for BOTH search and filter changes.
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (currentPage !== 1) {
      setCurrentPage(1);
    }
    setCachedPages({}); // This is the critical line that forces a refetch
  }, [searchTerm, appliedFilters]);

  // This is the main data fetching effect.
  useEffect(() => {
    if (activeTab !== "daily_sales" || isLoadingFilters || isInitialMount.current)
      return;

    if (cachedPages[currentPage]) {
      setPagination(cachedPages[currentPage].pagination);
      return;
    }

    const queryParams = {
      ...appliedFilters,
      search_term: searchTerm,
      per_page: PER_PAGE,
      page: currentPage,
      collection_id: appliedFilters.collection_id
        ? Number(appliedFilters.collection_id)
        : undefined,
    };

    setIsLoading(true);
    SalesService.getSalesDashboardItems(queryParams)
      .then((result) => {
        setPagination(result.pagination);
        setCachedPages((prev) => ({
          ...prev,
          [currentPage]: { data: result.data, pagination: result.pagination },
        }));
      })
      .catch((error) =>
        console.error(
          `Failed to fetch sales items for page ${currentPage}:`,
          error,
        ),
      )
      .finally(() => setIsLoading(false));

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, cachedPages, isLoadingFilters, activeTab]);

  // Prefetching useEffect
  useEffect(() => {
    const prefetchAdjacentPages = async () => {
      const queryParams = {
        ...appliedFilters,
        search_term: searchTerm,
        per_page: PER_PAGE,
        collection_id: appliedFilters.collection_id
          ? Number(appliedFilters.collection_id)
          : undefined,
      };
      if (pagination?.has_next && !cachedPages[currentPage + 1]) {
        try {
          const result = await SalesService.getSalesDashboardItems({
            ...queryParams,
            page: currentPage + 1,
          });
          setCachedPages((prev) => ({
            ...prev,
            [currentPage + 1]: { data: result.data, pagination: result.pagination },
          }));
        } catch (error) {
          console.error(`Failed to prefetch page ${currentPage + 1}:`, error);
        }
      }
      if (
        pagination?.has_prev &&
        currentPage > 1 &&
        !cachedPages[currentPage - 1]
      ) {
        try {
          const result = await SalesService.getSalesDashboardItems({
            ...queryParams,
            page: currentPage - 1,
          });
          setCachedPages((prev) => ({
            ...prev,
            [currentPage - 1]: { data: result.data, pagination: result.pagination },
          }));
        } catch (error) {
          console.error(`Failed to prefetch page ${currentPage - 1}:`, error);
        }
      }
    };
    prefetchAdjacentPages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination, currentPage, appliedFilters, searchTerm, cachedPages]);

  useEffect(() => {
    setPageInput(currentPage.toString());
  }, [currentPage]);

  const handleGoToPage = (e: FormEvent) => {
    e.preventDefault();
    const pageNum = parseInt(pageInput, 10);
    if (
      pagination &&
      !isNaN(pageNum) &&
      pageNum >= 1 &&
      pageNum <= pagination.total_pages
    ) {
      setCurrentPage(pageNum);
    } else {
      setPageInput(currentPage.toString());
    }
  };

  const handleSalesUpload = async (file: File) => {
    try {
      const res = await SalesService.postSalesBulkImport(file);
      toast.success(res.message || "Sales data was imported successfully.");
      handleApplyFilters(new Event("submit", { cancelable: true }) as any);
    } catch (error: any) {
      const errorMessage =
        error.body?.message || "An error occurred during the upload.";
      toast.error(errorMessage);
      console.error("Upload error:", error);
    }
  };

  const currentData = cachedPages[currentPage]?.data || [];

  return (
    <div className="p-4 md:p-6 max-w-[1600px] mx-auto text-foreground">
      <TooltipProvider delayDuration={200}>
        {/* Header */}
        <div className="flex flex-col md:flex-row md:justify-between md:items-center mb-4 md:mb-6">
          <h1 className="text-xl md:text-2xl font-bold">Sales Dashboard</h1>

          <div className="flex items-center gap-2">
            <div className="flex flex-col items-center">
              <Button onClick={() => setUploadDialogOpen(true)}>
                Upload Sales
              </Button>
              <UploadFileDialog
                onUpload={handleSalesUpload}
                open={uploadDialogOpen}
                setOpen={setUploadDialogOpen}
                showUploadOptions={false}
              />
            </div>

            <div className="flex flex-col items-center">
              <Button
                className="bg-primary text-primary-foreground"
                onClick={() => setUploadTop80DialogOpen(true)}
              >
                Upload Top 80%
              </Button>
              <UploadFileDialog
                onUpload={handleTop80SalesUpload}
                open={uploadTop80DialogOpen}
                setOpen={setUploadTop80DialogOpen}
                showUploadOptions={false}
              />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-6">
            <TabsTrigger value="daily_sales">Daily Sales View</TabsTrigger>
            <TabsTrigger value="top_80">Top 80% Performance Matrix</TabsTrigger>
          </TabsList>

          {/* ---------------- DAILY SALES TAB ---------------- */}
          <TabsContent value="daily_sales" className="space-y-4">
            <form
              onSubmit={handleApplyFilters}
              className="flex items-end flex-wrap gap-4 mb-4 p-4 border rounded-lg bg-card"
            >
              {/* End Date */}
              <div className="flex flex-col space-y-2">
                <Label>End Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-[180px] justify-start text-left font-normal",
                        !filterSelections.end_date && "text-muted-foreground",
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {filterSelections.end_date ? (
                        format(filterSelections.end_date, "MMM d, yyyy")
                      ) : (
                        <span>Pick a date</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={filterSelections.end_date}
                      disabled={{ after: new Date() }}
                      onSelect={handleDateChange}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Product Type */}
              <div className="flex flex-col space-y-2">
                <Label>Product Type</Label>
                <Select
                  value={filterSelections.product_type || "all"}
                  onValueChange={(v) => handleFilterChange("product_type", v)}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {productTypes.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type.replace("_", " ").toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Value */}
              <div className="flex flex-col space-y-2">
                <Label>Value</Label>
                <Select
                  value={filterSelections.value || "all"}
                  onValueChange={(v) => handleFilterChange("value", v)}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Values" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Values</SelectItem>
                    {productValues.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Utilization */}
              <div className="flex flex-col space-y-2">
                <Label>Utilization</Label>
                <Select
                  value={filterSelections.utilization || "all"}
                  onValueChange={(v) => handleFilterChange("utilization", v)}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Utilizations" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Utilizations</SelectItem>
                    {productUtilizations.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Owner */}
              <div className="flex flex-col space-y-2">
                <Label>Owner</Label>
                <Select
                  value={filterSelections.owner_name || "all"}
                  onValueChange={(v) => handleFilterChange("owner_name", v)}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Owners" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Owners</SelectItem>
                    {owners.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Collection */}
              <div className="flex flex-col space-y-2">
                <Label>Collection</Label>
                <Select
                  value={filterSelections.collection_id || "all"}
                  onValueChange={(v) => handleFilterChange("collection_id", v)}
                >
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="All Collections" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[250px]">
                    <SelectItem value="all">All Collections</SelectItem>
                    {collections.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Channels */}
              <div className="flex flex-col space-y-2">
                <Label>Channels</Label>
                <MultiSelect
                  options={channelOptions}
                  selected={filterSelections.channels}
                  onChange={handleChannelChange}
                  placeholder={
                    isLoadingChannels ? "Loading channels..." : "All Channels"
                  }
                  className="w-[350px]"
                  disabled={isLoadingChannels}
                />
              </div>

              <Button type="submit" disabled={isLoading}>
                Apply Filters
              </Button>
            </form>

            {/* Data */}
            {isLoading && currentData.length === 0 ? (
              <div className="flex justify-center items-center h-64">
                Loading...
              </div>
            ) : currentData.length > 0 ? (
              <>
                <SalesDashboardTable
                  data={currentData}
                  endDate={filterSelections.end_date}
                />

                {pagination && (
                  <div className="flex items-center justify-between mt-4">
                    <p className="text-sm text-muted-foreground">
                      Showing{" "}
                      {pagination.per_page * (pagination.current_page - 1) + 1}-
                      {Math.min(
                        pagination.per_page * pagination.current_page,
                        pagination.total_items,
                      )}{" "}
                      of {pagination.total_items}
                    </p>

                    <div className="flex items-center space-x-2">
                      <Button
                        variant="outline"
                        onClick={() => setCurrentPage((p) => p - 1)}
                        disabled={!pagination.has_prev}
                      >
                        Previous
                      </Button>

                      <Input
                        value={pageInput}
                        onChange={(e) => setPageInput(e.target.value)}
                        onBlur={handleGoToPage}
                        className="h-8 w-12 text-center"
                      />

                      <Button
                        variant="outline"
                        onClick={() => setCurrentPage((p) => p + 1)}
                        disabled={!pagination.has_next}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex justify-center items-center h-64 text-muted-foreground">
                No data found for the selected filters.
              </div>
            )}
          </TabsContent>

          {/* ---------------- TOP 80 TAB ---------------- */}
          <TabsContent value="top_80" className="space-y-6 outline-none">
            {/* INSIGHTS BAR */}
            {insights && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* BOX 1: TOP CHANNELS */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help transition-all hover:bg-emerald-500/15">
                      <div className="p-3 bg-emerald-500 rounded-lg text-white shadow-lg shadow-emerald-500/20">
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">
                          Market Leader
                        </p>
                        <p className="text-base font-black truncate max-w-[150px]">
                          {insights.sortedChannels[0]?.channel}
                        </p>
                      </div>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="p-3 bg-card border shadow-xl">
                    <p className="text-xs font-bold mb-2 border-b pb-1">
                      Top 3 Channels ({top80Metric})
                    </p>
                    {insights.sortedChannels.map((c, i) => (
                      <div
                        key={i}
                        className="flex justify-between gap-8 text-xs py-1"
                      >
                        <span className="text-muted-foreground">
                          {i + 1}. {c.channel}
                        </span>
                        <span className="font-mono font-bold">
                          {top80Metric === "revenue"
                            ? formatINRCompact(c.total_metric)
                            : c.total_metric}
                        </span>
                      </div>
                    ))}
                  </TooltipContent>
                </Tooltip>

                {/* BOX 2: TRENDING SKUS */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="bg-blue-500/10 border border-blue-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help transition-all hover:bg-blue-500/15">
                      <div className="p-3 bg-blue-500 rounded-lg text-white shadow-lg shadow-blue-500/20">
                        <TrendingUp className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-blue-600 dark:text-blue-400 font-bold uppercase tracking-wider">
                          Top Mover
                        </p>
                        <p className="text-base font-black truncate max-w-[150px]">
                          {insights.trendingSKUs[0]?.sku}
                        </p>
                      </div>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="p-3 bg-card border shadow-xl">
                    <p className="text-xs font-bold mb-2 border-b pb-1">
                      Highest 7D Growth
                    </p>
                    {insights.trendingSKUs.map((s, i) => (
                      <div
                        key={i}
                        className="flex justify-between gap-8 text-xs py-1"
                      >
                        <span className="text-muted-foreground">{s.sku}</span>
                        <span className="text-blue-500 font-bold">
                          +{Math.round(s.growth)}%
                        </span>
                      </div>
                    ))}
                  </TooltipContent>
                </Tooltip>

                {/* BOX 3: STOCK ALERTS */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help transition-all hover:bg-orange-500/15">
                      <div className="p-3 bg-orange-500 rounded-lg text-white shadow-lg shadow-orange-500/20">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-orange-600 dark:text-orange-400 font-bold uppercase tracking-wider">
                          Critical Stock
                        </p>
                        <p className="text-base font-black">
                          {insights.criticalSkuCount} out of{" "}
                          {insights.totalUniqueSkus} SKUs at Risk
                        </p>
                      </div>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="p-0 bg-card border shadow-xl w-80">
                    <div className="p-3 border-b bg-orange-500/5">
                      <p className="text-xs font-bold text-orange-600 uppercase tracking-tighter">
                        Production Risk Priority
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        SKUs with stock less than Lead Time
                      </p>
                    </div>
                    <div className="max-h-[350px] overflow-y-auto no-scrollbar p-2">
                      {insights.stockAlerts.map((s, i) => {
                        const isLate = s.safetyGap < 0;
                        return (
                          <div
                            key={i}
                            className="flex flex-col py-2 border-b border-muted last:border-0 px-1"
                          >
                            <div className="flex justify-between items-start">
                              <div>
                                <span className="font-bold text-sm block">
                                  {s.sku}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  LT: {s.leadTime} days | {s.channel}
                                </span>
                              </div>
                              <div className="text-right">
                                <span
                                  className={cn(
                                    "text-[10px] font-bold px-1.5 py-0.5 rounded uppercase",
                                    isLate
                                      ? "bg-destructive/10 text-destructive"
                                      : "bg-orange-500/10 text-orange-600",
                                  )}
                                >
                                  {isLate
                                    ? `Late by ${Math.abs(s.safetyGap).toFixed(0)}d`
                                    : `Order in ${s.safetyGap.toFixed(0)}d`}
                                </span>
                                <span className="block text-[10px] font-black mt-1">
                                  {s.daysLeft.toFixed(1)} Days Left
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </TooltipContent>
                </Tooltip>
              </div>
            )}

            {/* GRAPH SECTION */}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-card p-4 rounded-xl border shadow-sm gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <BarChart3 className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider">
                    Channel Performance
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-medium">
                    Sorted by Yesterday's Impact
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-muted p-1 rounded-lg">
                <Button
                  variant={top80Metric === "qty" ? "secondary" : "ghost"}
                  size="sm"
                  className={cn(
                    "h-7 px-4 text-xs font-bold",
                    top80Metric === "qty" && "bg-background shadow-sm",
                  )}
                  onClick={() => setTop80Metric("qty")}
                >
                  By Qty
                </Button>
                <Button
                  variant={top80Metric === "revenue" ? "secondary" : "ghost"}
                  size="sm"
                  className={cn(
                    "h-7 px-4 text-xs font-bold",
                    top80Metric === "revenue" && "bg-background shadow-sm",
                  )}
                  onClick={() => setTop80Metric("revenue")}
                >
                  By Revenue
                </Button>
              </div>
            </div>

            {isTop80Loading ? (
              <div className="h-64 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                <p className="text-sm">Calculating rankings...</p>
              </div>
            ) : (
              <div className="space-y-10">
                {top80Data.map((row) => (
                  <div key={row.channel} className="space-y-4">
                    <div className="flex items-center gap-3 px-1">
                      <h3 className="text-lg font-bold tracking-tight">
                        {row.channel}
                      </h3>
                      <div className="h-[1px] flex-grow bg-border"></div>
                      <span className="text-[10px] font-bold bg-secondary text-secondary-foreground px-2 py-1 rounded">
                        TOTAL:{" "}
                        {top80Metric === "qty"
                          ? row.total_metric.toLocaleString()
                          : `₹${row.total_metric.toLocaleString()}`}
                      </span>
                    </div>

                    {/* Horizontal Container */}
                    <div className="flex gap-4 overflow-x-auto pb-4 px-1 no-scrollbar">
                      {row.products.map((prod, idx) => (
                        <Top80ProductCard
                          key={`${row.channel}-${prod.sku}`} // Unique key is critical
                          prod={prod}
                          idx={idx}
                          top80Metric={top80Metric}
                          formatINRCompact={formatINRCompact}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </TooltipProvider>
    </div>
  );
};
export default withAuth(SalesDashboardPage, [1, 2, 3, 7]);
