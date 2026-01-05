"use client";

import { FormEvent, useEffect, useState, useRef, useMemo } from "react";
import { format } from "date-fns";
import React from "react";
import {
  Calendar as CalendarIcon,
  TrendingUp,
  Package,
  BarChart3,
  AlertTriangle,
  Trophy,
} from "lucide-react";
import formatDistanceToNow from "date-fns/formatDistanceToNow";
import Top80ProductCard from "@/components/Top80ProductCard";
import { SalesService, ProductTagsService } from "@/middleware";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import {
  ChannelMatrix,
  Top80Response,
  Top80Insights,
  Top80Product,
  MTDResponse,
  RiskSkusResponse,
} from "@/middleware";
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

// --- NEW COMPONENT: MTD Sales Table ---
const MTDSalesTable = ({ data, channels, sortConfig, onSort }: any) => {
  const toggleSort = (key: string) => {
    onSort({
      key,
      direction:
        sortConfig.key === key && sortConfig.direction === "asc" ? "desc" : "asc",
    });
  };

  return (
    <div className="border rounded-lg overflow-hidden bg-card">
      <div className="overflow-x-auto max-w-full no-scrollbar">
        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="bg-muted/50 border-b">
              {/* Sticky SKU Column */}
              <th
                className="p-3 border-r sticky left-0 bg-secondary/10 backdrop-blur-sm z-20 min-w-[140px] cursor-pointer hover:bg-secondary/20"
                onClick={() => toggleSort("sku")}
              >
                SKU{" "}
                {sortConfig.key === "sku" &&
                  (sortConfig.direction === "asc" ? "↑" : "↓")}
              </th>
              <th
                className="p-3 border-r min-w-[120px] cursor-pointer hover:bg-muted"
                onClick={() => toggleSort("sales_owner")}
              >
                Owner
              </th>
              {channels.map((ch: string) => (
                <th
                  key={ch}
                  colSpan={2}
                  className="p-3 border-r text-center bg-primary/5 uppercase text-[10px] font-black tracking-widest text-primary"
                >
                  {ch}
                </th>
              ))}
            </tr>
            <tr className="bg-muted/30 border-b text-[10px] font-bold uppercase tracking-tighter">
              <th className="p-2 border-r sticky left-0 bg-muted/30 z-20">
                Product Name
              </th>
              <th className="p-2 border-r">Category</th>
              {channels.map((ch: string) => (
                <React.Fragment key={ch}>
                  <th
                    className="p-2 border-r cursor-pointer hover:bg-muted text-right"
                    onClick={() => toggleSort(`${ch}_sales`)}
                  >
                    Sales
                  </th>
                  <th
                    className="p-2 border-r cursor-pointer hover:bg-muted text-right text-muted-foreground"
                    onClick={() => toggleSort(`${ch}_target`)}
                  >
                    Target
                  </th>
                </React.Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={2 + channels.length * 2}
                  className="p-10 text-center text-muted-foreground"
                >
                  No products found matching your search.
                </td>
              </tr>
            ) : (
              data.map((item: any) => (
                <tr
                  key={item.sku}
                  className="border-b hover:bg-muted/20 transition-colors"
                >
                  <td className="p-3 border-r sticky left-0 bg-background z-30 group-hover:bg-muted/50 transition-colors">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex flex-col cursor-help">
                            <span className="font-bold text-primary">
                              {item.sku}
                            </span>
                            <span className="text-[10px] text-muted-foreground truncate max-w-[130px]">
                              {item.product_name}
                            </span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent
                          side="right"
                          className="p-0 border-none shadow-2xl"
                        >
                          {item.image_url ? (
                            <div className="relative w-48 h-48 bg-white rounded-lg overflow-hidden">
                              <img
                                src={item.image_url}
                                alt={item.sku}
                                className="object-contain w-full h-full"
                              />
                            </div>
                          ) : (
                            <div className="w-48 h-48 flex items-center justify-center bg-muted text-[10px]">
                              No Image Available
                            </div>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </td>
                  <td className="p-3 border-r text-muted-foreground whitespace-nowrap">
                    {item.sales_owner}
                  </td>
                  {channels.map((ch: string) => {
                    const chanData = item.channels.find(
                      (c: any) => c.channel_name === ch,
                    );
                    const sales = chanData?.revenue_mtd || 0;
                    const target = chanData?.target || 0;
                    const isMet = sales >= target && target > 0;
                    return (
                      <React.Fragment key={`${item.sku}_${ch}`}>
                        <td
                          className={cn(
                            "p-3 border-r font-mono text-right",
                            isMet
                              ? "text-emerald-600 font-black"
                              : "text-foreground",
                          )}
                        >
                          {sales > 0 ? formatINRCompact(sales) : "0"}
                        </td>
                        <td className="p-3 border-r font-mono text-right text-muted-foreground/60 italic">
                          {target > 0 ? formatINRCompact(target) : "0"}
                        </td>
                      </React.Fragment>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const getRelativeTime = (isoString: string | undefined) => {
  if (!isoString || isoString === "Loading...") return "Loading...";
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return "Loading...";

    return formatDistanceToNow(date, { addSuffix: true });
  } catch (e) {
    return "Failed to load";
  }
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
  const [top80Metric, setTop80Metric] = useState<"qty" | "revenue">("revenue");
  const [top80Period, setTop80Period] = useState<"yesterday" | "7d" | "30d">(
    "yesterday",
  );
  const [top80RawData, setTop80RawData] = useState<Top80Response | null>(null);
  const [isTop80Loading, setIsTop80Loading] = useState(false);
  const [uploadMTDDialogOpen, setUploadMTDDialogOpen] = useState(false);
  const [mtdRawData, setMtdRawData] = useState<MTDResponse | null>(null);
  const [isMTDLoading, setIsMTDLoading] = useState(false);
  const [mtdSortConfig, setMtdSortConfig] = useState<{
    key: string;
    direction: "asc" | "desc";
  }>({
    key: "sku",
    direction: "asc",
  });
  const [riskData, setRiskData] = useState<RiskSkusResponse | null>(null);
  const [isRiskLoading, setIsRiskLoading] = useState(false);
  const [riskView, setRiskView] = useState<"overstock" | "low_stock">("overstock");
  const [riskPage, setRiskPage] = useState(1);
  const RISK_PER_PAGE = 50;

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
      const response = await SalesService.getTop80Matrix(top80Metric);
      setTop80RawData(response); // Store the whole object { channels, insights }
    } catch (error) {
      toast.error("Failed to load Top 80% data");
    } finally {
      setIsTop80Loading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "top_80" && !top80RawData) {
      fetchTop80Matrix();
    }
  }, [activeTab]);

  const fetchRiskData = async () => {
    setIsRiskLoading(true);
    try {
      const response = await SalesService.getRiskSkus();
      setRiskData(response);
    } catch (error) {
      toast.error("Failed to load Risk data");
    } finally {
      setIsRiskLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "risk_skus" && !riskData) {
      fetchRiskData();
    }
  }, [activeTab]);

  // 1. Filter the 6,000+ items based on the global search term
  const filteredRiskData = useMemo(() => {
    if (!riskData) return [];

    const currentList =
      riskView === "overstock" ? riskData.overstock : riskData.low_inventory;
    const search = searchTerm.toLowerCase();

    // This filters the entire list of 6,000 items instantly
    return currentList.filter(
      (item) =>
        item.sku.toLowerCase().includes(search) ||
        item.owner.toLowerCase().includes(search),
    );
  }, [riskData, riskView, searchTerm]);

  // 2. ONLY render a subset (e.g., first 50) to keep the browser fast
  const displayedRisks = useMemo(() => {
    return filteredRiskData.slice(0, riskPage * RISK_PER_PAGE);
  }, [filteredRiskData, riskPage]);

  // Function to load the next set of items
  const handleLoadMore = () => {
    setRiskPage((prev) => prev + 1);
  };

  // Reset page when switching views or searching
  useEffect(() => {
    setRiskPage(1);
  }, [riskView, searchTerm]);

  const fetchMTDData = async () => {
    setIsMTDLoading(true);
    try {
      const response = await SalesService.getMTDDashboardData();
      setMtdRawData(response);
    } catch (error) {
      toast.error("Failed to load MTD data");
    } finally {
      setIsMTDLoading(false);
    }
  };

  // --- Add to your Tab Effect ---
  useEffect(() => {
    if (activeTab === "mtd_view" && !mtdRawData) {
      fetchMTDData();
    }
  }, [activeTab]);

  const processedMTDData = useMemo(() => {
    if (!mtdRawData) return [];

    // 1. Filter by Search Term (SKU, Owner, or Channel Name)
    let filtered = mtdRawData.data.filter((item) => {
      const searchLower = searchTerm.toLowerCase();
      const matchesSku = item.sku.toLowerCase().includes(searchLower);
      const matchesOwner = item.sales_owner.toLowerCase().includes(searchLower);
      const matchesChannel = item.channels.some((c) =>
        c.channel_name.toLowerCase().includes(searchLower),
      );
      return matchesSku || matchesOwner || matchesChannel;
    });

    // 2. Sorting Logic
    return [...filtered].sort((a, b) => {
      const { key, direction } = mtdSortConfig;
      let aVal: any = a[key as keyof typeof a] || "";
      let bVal: any = b[key as keyof typeof b] || "";

      // Handle nested channel sorting (e.g., "Blinkit_sales")
      if (key.includes("_")) {
        const [channel, metric] = key.split("_");
        const aChan = a.channels.find((c) => c.channel_name === channel);
        const bChan = b.channels.find((c) => c.channel_name === channel);
        aVal = metric === "sales" ? aChan?.revenue_mtd || 0 : aChan?.target || 0;
        bVal = metric === "sales" ? bChan?.revenue_mtd || 0 : bChan?.target || 0;
      }

      if (aVal < bVal) return direction === "asc" ? -1 : 1;
      if (aVal > bVal) return direction === "asc" ? 1 : -1;
      return 0;
    });
  }, [mtdRawData, searchTerm, mtdSortConfig]);

  const handleMTDUpload = async (file: File) => {
    try {
      const res = await SalesService.postMTDSalesBulkImport(file);
      toast.success(res.message);
      fetchMTDData();
    } catch (error: any) {
      toast.error(error.body?.message || "MTD Upload Failed");
    }
  };

  const processedTop80Data = useMemo(() => {
    if (!top80RawData) return [];
    const metricPrefix = top80Metric === "qty" ? "qty" : "rev";
    const periodSuffix = top80Period === "yesterday" ? "yesterday" : top80Period;
    const sortKey = `${metricPrefix}_${periodSuffix}` as keyof Top80Product;

    return [...top80RawData.channels]
      .map((channel) => {
        const sortedProducts = [...channel.products].sort(
          (a, b) => (b[sortKey] as number) - (a[sortKey] as number),
        );
        const totalForPeriod = sortedProducts.reduce(
          (sum, p) => sum + (p[sortKey] as number),
          0,
        );
        return {
          ...channel,
          products: sortedProducts,
          activeTotal: totalForPeriod,
        };
      })
      .sort((a, b) => b.activeTotal - a.activeTotal);
  }, [top80RawData, top80Metric, top80Period]);

  const topMovers = useMemo(() => {
    if (!top80RawData?.insights) return [];

    return top80Metric === "revenue"
      ? top80RawData.insights.top_movers.revenue
      : top80RawData.insights.top_movers.qty;
  }, [top80RawData, top80Metric]);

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

  const [now, setNow] = useState(new Date());

  useEffect(() => {
    if (activeTab === "mtd_view") {
      const interval = setInterval(() => setNow(new Date()), 60000); // Refresh every minute
      return () => clearInterval(interval);
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "daily_sales" && productTypes.length === 0) {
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
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "daily_sales" && productTypes.length === 0) {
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
    }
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
                Upload Top Sellers
              </Button>
              <UploadFileDialog
                onUpload={handleTop80SalesUpload}
                open={uploadTop80DialogOpen}
                setOpen={setUploadTop80DialogOpen}
                showUploadOptions={false}
              />
            </div>
            <div className="flex flex-col items-center">
              <Button
                className="bg-primary text-primary-foreground"
                onClick={() => setUploadMTDDialogOpen(true)}
              >
                Upload MTD Sales
              </Button>
              <UploadFileDialog
                onUpload={handleMTDUpload}
                open={uploadMTDDialogOpen}
                setOpen={setUploadMTDDialogOpen}
                showUploadOptions={false}
              />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="mb-6">
            <TabsTrigger value="daily_sales">Daily Sales View</TabsTrigger>
            <TabsTrigger value="top_80">Top Sellers</TabsTrigger>
            <TabsTrigger value="mtd_view">MTD View</TabsTrigger>
            <TabsTrigger value="risk_skus">Risk SKUs</TabsTrigger>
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
            {top80RawData?.insights && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* MARKET LEADER */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help">
                      <div className="p-3 bg-emerald-500 rounded-lg text-white shadow-lg shadow-emerald-500/20">
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider">
                          Market Leader
                        </p>
                        <p className="text-base font-black truncate max-w-[150px]">
                          {processedTop80Data[0]?.channel || "N/A"}
                        </p>
                      </div>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="p-3 bg-card border shadow-xl">
                    <p className="text-xs font-bold mb-2 border-b pb-1">
                      Top 3 Channels ({top80Period})
                    </p>
                    {processedTop80Data.slice(0, 3).map((c, i) => (
                      <div
                        key={i}
                        className="flex justify-between gap-8 text-xs py-1"
                      >
                        <span className="text-muted-foreground">
                          {i + 1}. {c.channel}
                        </span>
                        <span className="font-mono font-bold">
                          {top80Metric === "revenue"
                            ? formatINRCompact(c.activeTotal)
                            : c.activeTotal}
                        </span>
                      </div>
                    ))}
                  </TooltipContent>
                </Tooltip>

                {/* TOP MOVERS */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="bg-blue-500/10 border border-blue-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help">
                      <div className="p-3 bg-blue-500 rounded-lg text-white shadow-lg shadow-blue-500/20">
                        <TrendingUp className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-blue-600 font-bold uppercase tracking-wider">
                          Top Seller (
                          {top80Metric === "revenue" ? "Revenue" : "Qty"})
                        </p>
                        <p className="text-base font-black truncate max-w-[150px]">
                          {topMovers.length > 0 ? topMovers[0].sku : "No Data"}
                        </p>
                      </div>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="p-3 bg-card border shadow-xl">
                    <p className="text-xs font-bold mb-2 border-b pb-1">
                      Top 3 Yesterday (
                      {top80Metric === "revenue" ? "Value" : "Units"})
                    </p>
                    {topMovers.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-2">
                        No sales data available
                      </p>
                    ) : (
                      topMovers.map((s, i) => (
                        <div
                          key={i}
                          className="flex justify-between gap-8 text-xs py-1"
                        >
                          <span className="text-muted-foreground">{s.sku}</span>
                          <span className="font-bold text-blue-500">
                            {/* Displaying the raw total value/qty instead of growth % */}
                            {top80Metric === "revenue"
                              ? formatINRCompact(s.value)
                              : s.value}
                          </span>
                        </div>
                      ))
                    )}
                  </TooltipContent>
                </Tooltip>

                {/* CRITICAL STOCK - RESTORED LIST VIEW */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-xl flex items-center gap-4 cursor-help transition-all hover:bg-orange-500/15">
                      <div className="p-3 bg-orange-500 rounded-lg text-white shadow-lg shadow-orange-500/20">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-[10px] text-orange-600 font-bold uppercase tracking-wider">
                          Critical Stock
                        </p>
                        <p className="text-base font-black">
                          {top80RawData.insights.critical_sku_count} out of{" "}
                          {top80RawData.insights.total_unique_skus} SKUs at Risk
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
                    <div className="max-h-[350px] overflow-y-auto p-2 space-y-1 no-scrollbar">
                      {top80RawData.insights.stock_alerts.map((s, i) => (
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
                                Stock: {s.live_inv} | LT: {s.lead_time}d |{" "}
                                {s.channel}
                              </span>
                            </div>
                            <div className="text-right">
                              <span
                                className={cn(
                                  "text-[10px] font-bold px-1.5 py-0.5 rounded uppercase",
                                  s.safety_gap < 0
                                    ? "bg-destructive/10 text-destructive"
                                    : "bg-orange-500/10 text-orange-600",
                                )}
                              >
                                {s.safety_gap < 0
                                  ? `Late by ${Math.abs(s.safety_gap)}d`
                                  : `Order in ${s.safety_gap}d`}
                              </span>
                              <span className="block text-[10px] font-black mt-1">
                                {s.days_left} Days Left
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </TooltipContent>
                </Tooltip>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-card p-4 rounded-xl border shadow-sm gap-4">
              <div className="flex items-center gap-3">
                <BarChart3 className="w-5 h-5 text-primary" />
                <div>
                  <h2 className="text-sm font-bold uppercase">Rankings</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Re-ranked by current selection
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Select
                  value={top80Period}
                  onValueChange={(v: any) => setTop80Period(v)}
                >
                  <SelectTrigger className="w-[140px] h-8 text-xs font-bold">
                    <SelectValue placeholder="Period" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="yesterday">Yesterday</SelectItem>
                    <SelectItem value="7d">Last 7 Days</SelectItem>
                    <SelectItem value="30d">Last 30 Days</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-2 bg-muted p-1 rounded-lg">
                  <Button
                    variant={top80Metric === "qty" ? "secondary" : "ghost"}
                    size="sm"
                    className={cn(
                      "h-7 px-4 text-xs font-bold",
                      top80Metric === "qty" && "bg-background",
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
                      top80Metric === "revenue" && "bg-background",
                    )}
                    onClick={() => setTop80Metric("revenue")}
                  >
                    By Revenue
                  </Button>
                </div>
              </div>
            </div>

            {isTop80Loading ? (
              <div className="h-64 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                <p className="text-sm">Calculating...</p>
              </div>
            ) : (
              <div className="space-y-10">
                {processedTop80Data.map((row) => (
                  <div key={row.channel} className="space-y-4">
                    <div className="flex items-center gap-3 px-1">
                      <h3 className="text-lg font-bold">{row.channel}</h3>
                      <div className="h-[1px] flex-grow bg-border"></div>
                      <span className="text-[10px] font-bold bg-secondary px-2 py-1 rounded">
                        TOTAL:{" "}
                        {top80Metric === "revenue"
                          ? formatINRCompact(row.activeTotal)
                          : row.activeTotal.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex gap-4 overflow-x-auto pb-4 px-1 no-scrollbar">
                      {row.products.map((prod, idx) => (
                        <Top80ProductCard
                          key={`${row.channel}-${prod.sku}`}
                          prod={prod}
                          idx={idx}
                          top80Metric={top80Metric}
                          top80Period={top80Period}
                          formatINRCompact={formatINRCompact}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="mtd_view" className="space-y-4">
            <div className="flex justify-between items-center bg-card p-3 border rounded-lg">
              <p className="text-xs text-muted-foreground">
                MTD Updated:{" "}
                <span className="font-bold text-foreground">
                  {getRelativeTime(mtdRawData?.last_updated)}
                </span>
              </p>
              <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest">
                MTD Performance Matrix
              </div>
            </div>

            {isMTDLoading ? (
              <div className="h-64 flex items-center justify-center">
                Loading MTD Matrix...
              </div>
            ) : (
              <MTDSalesTable
                data={processedMTDData}
                channels={mtdRawData?.available_channels || []}
                sortConfig={mtdSortConfig}
                onSort={setMtdSortConfig}
              />
            )}
          </TabsContent>
          <TabsContent value="risk_skus" className="space-y-6 outline-none">
            {riskData && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* CARD 1: BLOCKED CAPITAL */}
                <div className="bg-destructive/10 border border-destructive/20 p-4 rounded-xl flex items-center gap-4">
                  <div className="p-3 bg-destructive rounded-lg text-white shadow-lg shadow-destructive/20">
                    <Package className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] text-destructive font-bold uppercase tracking-wider">
                      Blocked Capital
                    </p>
                    <p className="text-base font-black">
                      {formatINRCompact(
                        riskData.overstock.reduce(
                          (sum, i) => sum + i.stuck_capital,
                          0,
                        ),
                      )}
                    </p>
                  </div>
                </div>

                {/* CARD 2: OVERSTOCK COUNT */}
                <div className="bg-orange-500/10 border border-orange-500/20 p-4 rounded-xl flex items-center gap-4">
                  <div className="p-3 bg-orange-500 rounded-lg text-white shadow-lg shadow-orange-500/20">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] text-orange-600 font-bold uppercase tracking-wider">
                      Overstock SKUs
                    </p>
                    <p className="text-base font-black">
                      {riskData.overstock.length} Items Above Max
                    </p>
                  </div>
                </div>

                {/* CARD 3: CRITICAL STOCK */}
                <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl flex items-center gap-4">
                  <div className="p-3 bg-amber-500 rounded-lg text-white shadow-lg shadow-amber-500/20">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[10px] text-amber-600 font-bold uppercase tracking-wider">
                      Inventory Risk
                    </p>
                    <p className="text-base font-black">
                      {riskData.low_inventory.length} SKUs Below Lead Time
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* RANKINGS CONTROL BAR (Matching your image) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-card p-4 rounded-xl border shadow-sm gap-4">
              <div className="flex items-center gap-3">
                <BarChart3 className="w-5 h-5 text-primary" />
                <div>
                  <h2 className="text-sm font-bold uppercase">Risk Analysis</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Identify capital leaks and stockouts
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 bg-muted p-1 rounded-lg">
                <Button
                  variant={riskView === "overstock" ? "secondary" : "ghost"}
                  size="sm"
                  className={cn(
                    "h-7 px-4 text-xs font-bold",
                    riskView === "overstock" && "bg-background shadow-sm",
                  )}
                  onClick={() => setRiskView("overstock")}
                >
                  Overstock
                </Button>
                <Button
                  variant={riskView === "low_stock" ? "secondary" : "ghost"}
                  size="sm"
                  className={cn(
                    "h-7 px-4 text-xs font-bold",
                    riskView === "low_stock" && "bg-background shadow-sm",
                  )}
                  onClick={() => setRiskView("low_stock")}
                >
                  Low Inventory
                </Button>
              </div>
            </div>

            {/* TABLE DATA (Same as previous implementation) */}
            {isRiskLoading ? (
              <div className="h-64 flex justify-center items-center">
                Loading Risk Analysis...
              </div>
            ) : (
              <div className="border rounded-lg overflow-hidden bg-card">
                <div className="border rounded-lg overflow-hidden bg-card">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead className="bg-muted/50 border-b text-[10px] uppercase font-bold tracking-tighter">
                        {riskView === "overstock" ? (
                          <tr>
                            <th className="p-3">SKU Info</th>
                            <th className="p-3">Owner</th>
                            <th className="p-3 text-right">Max Stock</th>
                            <th className="p-3 text-right">Live Stock</th>
                            <th className="p-3 text-right">Over Qty</th>
                            <th className="p-3 text-right">COP</th>
                            <th className="p-3 text-right">Capital Stuck</th>
                          </tr>
                        ) : (
                          <tr>
                            <th className="p-3">SKU Info</th>
                            <th className="p-3">Owner</th>
                            <th className="p-3 text-right">DRR</th>
                            <th className="p-3 text-right">Live Stock</th>
                            <th className="p-3 text-right">Lead Time</th>
                            <th className="p-3 text-right">Days Left</th>
                          </tr>
                        )}
                      </thead>
                      <tbody>
                        {isRiskLoading ? (
                          <tr>
                            <td colSpan={6} className="p-10 text-center">
                              Analyzing Inventory...
                            </td>
                          </tr>
                        ) : (
                          displayedRisks.map((item: any) => (
                            <tr
                              key={item.sku}
                              className="border-b hover:bg-muted/30 transition-colors"
                            >
                              <td className="p-3">
                                <div className="flex flex-col">
                                  <span className="font-black text-primary">
                                    {item.sku}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground truncate max-w-[150px]">
                                    {item.name}
                                  </span>
                                </div>
                              </td>
                              <td className="p-3 text-muted-foreground text-xs">
                                {item.owner}
                              </td>

                              {riskView === "overstock" ? (
                                <>
                                  <td className="p-3 text-right font-mono text-xs">
                                    {item.max_stock}
                                  </td>
                                  <td className="p-3 text-right font-mono text-xs font-bold">
                                    {item.available_stock}
                                  </td>
                                  <td className="p-3 text-right font-mono text-xs text-orange-600 font-bold">
                                    +{item.overstock_qty}
                                  </td>
                                  <td className="p-3 text-right font-mono text-xs">
                                    {item.cop}
                                  </td>
                                  <td className="p-3 text-right font-mono text-sm font-black text-destructive">
                                    {formatINRCompact(item.stuck_capital)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="p-3 text-right font-mono text-xs text-primary font-bold">
                                    {item.drr}
                                  </td>
                                  <td className="p-3 text-right font-mono text-xs">
                                    {item.live_inv}
                                  </td>
                                  <td className="p-3 text-right font-mono text-xs">
                                    {item.lead_time}d
                                  </td>
                                  <td className="p-3 text-right">
                                    <div className="flex flex-col items-end gap-1">
                                      {/* Badge style from your image */}
                                      <span
                                        className={cn(
                                          "px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-tighter",
                                          item.safety_gap < 0
                                            ? "bg-destructive/10 text-destructive"
                                            : "bg-orange-500/10 text-orange-600",
                                        )}
                                      >
                                        {item.safety_gap < 0
                                          ? `LATE BY ${Math.abs(item.safety_gap)}D`
                                          : `SAFE: ${item.safety_gap}D`}
                                      </span>
                                      <span className="text-xs font-black">
                                        {item.days_left} Days Left
                                      </span>
                                    </div>
                                  </td>
                                </>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
            {/* Load More Button - Only shows if there are more items to display */}
            {filteredRiskData.length > displayedRisks.length && (
              <div className="flex justify-center mt-4">
                <Button
                  variant="outline"
                  onClick={handleLoadMore}
                  className="w-full md:w-auto font-bold border-primary text-primary hover:bg-primary/5"
                >
                  Load More ({filteredRiskData.length - displayedRisks.length}{" "}
                  remaining)
                </Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </TooltipProvider>
    </div>
  );
};
export default withAuth(SalesDashboardPage, [1, 2, 3, 7]);
