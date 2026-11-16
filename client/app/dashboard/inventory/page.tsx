"use client";
import * as React from "react";
import { FormEvent, useEffect, useState, useCallback } from "react";
import { format } from "date-fns";
import { toast } from "sonner";

import {
  Calendar as CalendarIcon,
  CheckCircle2,
  XCircle,
  AlertCircle,
  TrendingUp,
  ThumbsUp,
  Activity,
  Package2,
  AlertTriangle,
} from "lucide-react";
import {
  DashboardService,
  ProductCategoriesService,
  ProductSubCategoriesService,
  ProductTagsService,
  ProcurementTypesService,
} from "@/middleware";
import { UsersService, ProductsService } from "@/middleware";

import { DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { TicketDetailsTable } from "@/components/TicketDetailsTable";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { ProductSubCategory } from "@/middleware/models/product-master/ProductSubCategory";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { InventoryDashboardTable } from "@/components/InventoryDashboardTable";
import BundleInventoryTable from "@/components/BundleInventoryTable";
import GapTicketCreatorModal from "@/components/GapTicketCreatorModal";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import TargetInventoryTable from "@/components/TargetInventoryTable";
import { MultiSelect } from "@/components/ui/multi-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Combobox } from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { withAuth } from "@/components/auth/withAuth";
import { formatDistanceToNow } from "date-fns";

import useSearchStore from "@/stores/searchStore"; // Import the Zustand store

// --- Type Definitions ---
interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}

interface ScorecardData {
  score_percentage: number;
  ticks: number;
  exclamations: number;
  crosses: number;
  zeros: number;
  total_metrics: number;
}

// --- Hardcoded options ---
const productValues = ["HIGH", "LOW"];
const productUtilizations = ["HIGH", "LOW"];
const PER_PAGE = 30;

// --- Scorecard Component ---
const ScorecardDisplay = ({
  scorecard,
  title,
  onStatusClick,
}: {
  scorecard: ScorecardData;
  title: string;
  onStatusClick?: (status: string, title: string) => void;
}) => {
  const getScorecardEmoji = () => {
    if (scorecard.score_percentage >= 95)
      return <TrendingUp className="h-8 w-8 text-green-500" />;
    if (scorecard.score_percentage >= 80)
      return <ThumbsUp className="h-8 w-8 text-blue-500" />;
    return <Activity className="h-8 w-8 text-yellow-500" />;
  };

  const [isFlipped, setIsFlipped] = useState(false);

  const handleClick = () => {
    setIsFlipped(!isFlipped);
  };
  const handleDetailClick = (
    e: React.MouseEvent<HTMLDivElement>,
    status: string,
    displayTitle: string,
  ) => {
    if (onStatusClick) {
      e.stopPropagation(); // Prevents card from flipping
      onStatusClick(status, displayTitle);
    }
  };

  return (
    <div className="flip-card w-64 h-48 border rounded-md bg-card">
      <div
        className={`flip-card-inner ${isFlipped ? "flipped" : ""}`}
        onClick={handleClick}
      >
        <div className="flip-card-front bg-card rounded-lg flex flex-col justify-center items-center p-4">
          <p className="text-xl font-bold">{title}</p>
          <div className="flex items-center mt-2">
            {getScorecardEmoji()}
            <div className="ml-2">
              <p className="text-2xl font-bold">{scorecard.score_percentage}%</p>
              <p className="text-sm text-muted-foreground">Stock Health Score</p>
            </div>
          </div>
        </div>
        <div className="flip-card-back bg-card rounded-lg flex flex-col justify-center items-center p-4">
          <div className="flex flex-col space-y-2 text-sm">
            <div
              className={`flex items-center space-x-2 p-1 rounded ${
                onStatusClick ? "cursor-pointer hover:bg-muted" : ""
              }`}
              onClick={(e) =>
                handleDetailClick(
                  e,
                  "in_stock",
                  `${scorecard.ticks} In Stock Products`,
                )
              }
            >
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>{scorecard.ticks} In Stock</span>
            </div>
            <div
              className={`flex items-center space-x-2 p-1 rounded ${
                onStatusClick ? "cursor-pointer hover:bg-muted" : ""
              }`}
              onClick={(e) =>
                handleDetailClick(
                  e,
                  "overstock",
                  `${scorecard.exclamations} Overstock Products`,
                )
              }
            >
              <AlertCircle className="h-4 w-4 text-yellow-500" />
              <span>{scorecard.exclamations} Overstock</span>
            </div>
            <div
              className={`flex items-center space-x-2 p-1 rounded ${
                onStatusClick ? "cursor-pointer hover:bg-muted" : ""
              }`}
              onClick={(e) =>
                handleDetailClick(
                  e,
                  "understock",
                  `${scorecard.crosses} Understock Products`,
                )
              }
            >
              <XCircle className="h-4 w-4 text-destructive" />
              <span>{scorecard.crosses} Understock</span>
            </div>
            <div
              className={`flex items-center space-x-2 p-1 rounded ${
                onStatusClick ? "cursor-pointer hover:bg-muted" : ""
              }`}
              onClick={(e) =>
                handleDetailClick(
                  e,
                  "zero_stock",
                  `${scorecard.zeros} Zero Stock Products`,
                )
              }
            >
              <XCircle className="h-4 w-4 text-muted-foreground" />
              <span>{scorecard.zeros} Zero Stock</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
// --- Main Dashboard Component ---
const InventoryDashboardPage = () => {
  const [cachedPages, setCachedPages] = useState<{
    [page: number]: { data: any[]; pagination: Pagination };
  }>({});
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [oneDayScorecard, setOneDayScorecard] = useState<ScorecardData | null>(
    null,
  );
  const [sevenDayScorecard, setSevenDayScorecard] = useState<ScorecardData | null>(
    null,
  );
  const [thirtyDayScorecard, setThirtyDayScorecard] =
    useState<ScorecardData | null>(null);
  const [activeTab, setActiveTab] = useState<"inventory" | "bundle" | "production">(
    "inventory",
  );
  const [productionWarnings, setProductionWarnings] = useState<
    { sku: string; reason: string }[]
  >([]);
  const [isBOMUploadOpen, setIsBOMUploadOpen] = useState(false);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingFilters, setIsLoadingFilters] = useState(true);
  const [isOneDayScorecardLoading, setOneDayScorecardIsLoading] = useState(true);
  const [isSevenDayScorecardLoading, setSevenDayScorecardIsLoading] =
    useState(true);
  const [isThirtyDayScorecardLoading, setThirtyDayScorecardIsLoading] =
    useState(true);
  const [selectedEndDate, setSelectedEndDate] = useState<Date>(new Date());
  const [filterSelections, setFilterSelections] = useState({
    product_type: "finished_goods",
    value: "HIGH",
    utilization: "HIGH",
    owner_name: "",
    collection_id: "",
    procurement_type_ids: [] as number[],
    category_id: "",
    subcategory_id: "",
  });
  const [appliedFilters, setAppliedFilters] = useState({
    ...filterSelections,
    end_date: format(selectedEndDate, "yyyy-MM-dd"),
  });
  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [collections, setCollections] = useState<ProductTag[]>([]);
  const [procurementTypes, setProcurementTypes] = useState<ProcurementType[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [subcategories, setSubcategories] = useState<ProductSubCategory[]>([]);
  const [modalData, setModalData] = useState<{
    isOpen: boolean;
    title: string;
    items: any[];
  }>({ isOpen: false, title: "", items: [] });
  const [isModalLoading, setIsModalLoading] = useState(false);
  const [modalSearchInput, setModalSearchInput] = useState("");
  const [modalSearchApplied, setModalSearchApplied] = useState("");
  const [lastUploadTime, setLastUploadTime] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"icons" | "numbers">("icons");
  const [isViewChanging, setIsViewChanging] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  // TICKET DETAILS DIALOG
  const [ticketModalData, setTicketModalData] = useState({
    isOpen: false,
    sku: "",
    title: "",
    items: null as null | { pendency: any[]; inventory: any[] },
    activeTicketTab: "pendency" as "pendency" | "inventory",
  });
  // Modal open/close state
  const [isGapModalOpen, setIsGapModalOpen] = useState(false);

  // SKUs selected for ticket creation
  const [gapModalSkus, setGapModalSkus] = useState<any[]>([]);

  // Required for modal (same as Pendency page)
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);

  const [isTicketModalLoading, setIsTicketModalLoading] = useState(false);
  // Stores ALL selected SKUs from ALL dialogs
  const [globalSelectedSkus, setGlobalSelectedSkus] = useState<
    Record<string, { sku: string; product_id: number; qty: number }>
  >({});
  const [lastStockUploadTime, setLastStockUploadTime] = useState<string | null>(
    null,
  );

  const fetchLastStockUploadTime = async () => {
    try {
      const res = await OrderSkuService.getLastStockUploadTime();
      setLastStockUploadTime(res.last_stock_upload_time);
    } catch (err) {
      console.error("Failed to load stock timestamp:", err);
    }
  };

  useEffect(() => {
    fetchLastStockUploadTime();
  }, []);

  // Add or update a SKU selection
  const selectSku = (sku: string, product_id: number, qty: number) => {
    setGlobalSelectedSkus((prev) => ({
      ...prev,
      [sku]: { sku, product_id, qty },
    }));
  };

  // Remove a SKU selection
  const unselectSku = (sku: string) => {
    setGlobalSelectedSkus((prev) => {
      const updated = { ...prev };
      delete updated[sku];
      return updated;
    });
  };

  // OPEN TICKET DETAILS DIALOG
  const openTicketDialog = async (sku: string, type: "Pendency" | "Inventory") => {
    setTicketModalData({
      isOpen: true,
      sku,
      title: `${type} Tickets — ${sku}`,
      items: null,
      activeTicketTab: type.toLowerCase() as "pendency" | "inventory",
    });

    setIsTicketModalLoading(true);

    try {
      const res = await OrderSkuService.getSkuTickets(sku);

      setTicketModalData((prev) => ({
        ...prev,
        items: {
          pendency: res.pendency || [],
          inventory: res.inventory || [],
        },
      }));
    } catch (err) {
      console.error("Ticket fetch failed:", err);
      setTicketModalData((prev) => ({
        ...prev,
        items: { pendency: [], inventory: [] },
      }));
    } finally {
      setIsTicketModalLoading(false);
    }
  };

  const filteredModalItems = React.useMemo(() => {
    if (!modalSearchApplied) return modalData.items;
    return modalData.items.filter((item) =>
      item.sku.toLowerCase().includes(modalSearchApplied.toLowerCase()),
    );
  }, [modalSearchApplied, modalData.items]);

  const handleExport = async () => {
    setIsExporting(true);
    const queryParams: any = {
      ...appliedFilters,
      search_term: searchTerm,
      // No pagination params for export
    };

    try {
      // Step 1: Fetch the raw response data, which is not a Blob yet.
      const responseData = await DashboardService.exportInventoryToCsv(queryParams);

      // Step 2: Create a new Blob from the raw response data.
      const blob = new Blob([responseData], { type: "text/csv" });

      // Step 3: Create the download link.
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `inventory-export-${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to export inventory:", error);
      toast.error("An error occurred while exporting the data.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleFilterChange = (
    field: keyof typeof filterSelections,
    value: string | string[],
  ) => {
    const finalValue = Array.isArray(value) ? value : value === "all" ? "" : value;
    setFilterSelections((prev) => {
      const newSelections = { ...prev, [field]: finalValue };
      if (field === "owner_name") {
        newSelections.collection_id = "";
      }
      if (field === "category_id") {
        newSelections.subcategory_id = ""; // Reset subcategory when category changes
      }
      return newSelections;
    });
  };

  const handleApplyFilters = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const newAppliedFilters = {
      ...filterSelections,
      end_date: format(selectedEndDate, "yyyy-MM-dd"),
    };
    setAppliedFilters(newAppliedFilters);
    if (currentPage !== 1) {
      setCurrentPage(1);
    }
    setCachedPages({});
  };

  const handleStatusClick = async (status: string, title: string) => {
    setIsModalLoading(true);
    setModalData({ isOpen: true, title: title, items: [] }); // Open modal immediately with a title

    const queryParams: any = {
      ...appliedFilters,
      search_term: searchTerm,
      status_filter: status,
      status_date: appliedFilters.end_date,
    };

    try {
      // This calls the new function you added to DashboardService.ts
      const result = await DashboardService.getInventoryItemsByStatus(queryParams);
      setModalData((prev) => ({ ...prev, items: result.items }));
    } catch (error) {
      console.error("Failed to fetch status items for modal:", error);
      setModalData((prev) => ({ ...prev, items: [] })); // Clear items on error
    } finally {
      setIsModalLoading(false);
    }
  };

  useEffect(() => {
    const fetchLastUploadTime = async () => {
      try {
        const response = await OpenPurchaseOrderService.getLastUploadTime();
        setLastUploadTime(response.last_upload_time);
      } catch (error) {
        console.error("Error fetching last upload time:", error);
        setLastUploadTime(null);
      }
    };

    fetchLastUploadTime();
  }, []);

  useEffect(() => {
    const loadUsersAndProducts = async () => {
      try {
        const [users, products] = await Promise.all([
          UsersService.getAllUser(),
          ProductsService.getAllProducts(),
        ]);

        setAllUsers(users);
        setAllProducts(products);
      } catch (err) {
        console.error("Failed to load users/products:", err);
      }
    };

    loadUsersAndProducts();
  }, []);

  useEffect(() => {
    if (activeTab === "production") {
      setProductionWarnings([]);
    }
  }, [activeTab]);

  const handleProductionWarnings = useCallback(
    (warnings: { sku: string; reason: string }[]) => {
      const uniq = Array.from(new Map(warnings.map((w) => [w.sku, w])).values());
      setProductionWarnings(uniq);
    },
    [],
  );

  const productLookupMap = React.useMemo(() => {
    return allProducts.reduce(
      (map, product) => {
        map[product.sku] = product.id;
        return map;
      },
      {} as Record<string, number>,
    );
  }, [allProducts]);
  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        const [
          types,
          ownerList,
          allCollections,
          procurementTypesData,
          categoriesData,
        ] = await Promise.all([
          ProductTagsService.getProductTypes(),
          ProductTagsService.getAllOwners(),
          ProductTagsService.getProductTags(),
          ProcurementTypesService.getProcurementTypes(),
          ProductCategoriesService.getProductCategories(),
        ]);
        setProductTypes(types);
        setOwners(ownerList);
        setCollections(allCollections.tags);
        setProcurementTypes(procurementTypesData);
        console.log("categoriesData:", categoriesData);
        setCategories(categoriesData);
        console.log("categories:", categories);
      } catch (error) {
        console.error("Failed to fetch filter data:", error);
      } finally {
        setIsLoadingFilters(false);
      }
    };
    fetchDropdownData();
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

  useEffect(() => {
    if (isLoadingFilters) return;
    const fetchSubcategories = async () => {
      if (filterSelections.category_id) {
        try {
          const subcategoriesData =
            await ProductSubCategoriesService.postProductSubCategories(
              Number(filterSelections.category_id),
            );
          setSubcategories(subcategoriesData);
        } catch (error) {
          console.error("Failed to fetch subcategories:", error);
          setSubcategories([]);
        }
      } else {
        setSubcategories([]);
      }
    };
    fetchSubcategories();
  }, [filterSelections.category_id, isLoadingFilters]);

  useEffect(() => {
    setIsViewChanging(false);
  }, [viewMode]);

  // --- Main Data Fetching Effect (with Independent Fetches) ---
  useEffect(() => {
    if (isLoadingFilters) return;

    const queryParams = {
      ...appliedFilters,
      search_term: searchTerm,
      per_page: PER_PAGE,
      page: currentPage,
      collection_id: appliedFilters.collection_id
        ? Number(appliedFilters.collection_id)
        : undefined,
      procurement_type_ids: appliedFilters.procurement_type_ids,
      category_id: appliedFilters.category_id
        ? Number(appliedFilters.category_id)
        : undefined,
      subcategory_id: appliedFilters.subcategory_id
        ? Number(appliedFilters.subcategory_id)
        : undefined,
    };

    if (currentPage === 1) {
      setOneDayScorecardIsLoading(true);
      setSevenDayScorecardIsLoading(true);
      setThirtyDayScorecardIsLoading(true);
      setIsLoading(true);

      // Fetch Scorecard independently
      DashboardService.getInventoryScorecard(queryParams)
        .then((result) => {
          setOneDayScorecard(result.one_day_scorecard);
          setSevenDayScorecard(result.seven_day_scorecard);
          setThirtyDayScorecard(result.thirty_day_scorecard);
        })
        .catch((error) => console.error("Failed to fetch scorecard:", error))
        .finally(() => {
          setOneDayScorecardIsLoading(false);
          setSevenDayScorecardIsLoading(false);
          setThirtyDayScorecardIsLoading(false);
        });

      // Fetch Table Data independently
      DashboardService.getInventoryItems(queryParams)
        .then((result) => {
          setCachedPages({
            1: { data: result.data, pagination: result.pagination },
          });
          setPagination(result.pagination);
        })
        .catch((error) => console.error("Failed to fetch items:", error))
        .finally(() => setIsLoading(false));
    } else {
      // For pagination, only fetch items
      if (cachedPages[currentPage]) {
        setPagination(cachedPages[currentPage].pagination);
        return;
      }

      setIsLoading(true);
      DashboardService.getInventoryItems(queryParams)
        .then((result) => {
          setCachedPages((prev) => ({
            ...prev,
            [currentPage]: { data: result.data, pagination: result.pagination },
          }));
          setPagination(result.pagination);
        })
        .catch((error) =>
          console.error(`Failed to fetch items for page ${currentPage}:`, error),
        )
        .finally(() => setIsLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedFilters, currentPage, isLoadingFilters, searchTerm]);

  // Prefetching effect remains the same
  // useEffect(() => {
  //   const prefetchAdjacentPages = async () => {
  //     if (pagination?.has_next && !cachedPages[currentPage + 1]) {
  //       const queryParams = {
  //         ...appliedFilters,
  //         search_term: searchTerm,
  //         per_page: PER_PAGE,
  //         page: currentPage + 1,
  //         collection_id: appliedFilters.collection_id
  //           ? Number(appliedFilters.collection_id)
  //           : undefined,
  //         procurement_type_ids: appliedFilters.procurement_type_ids,
  //         category_id: appliedFilters.category_id
  //           ? Number(appliedFilters.category_id)
  //           : undefined,
  //         subcategory_id: appliedFilters.subcategory_id
  //           ? Number(appliedFilters.subcategory_id)
  //           : undefined,
  //       };
  //       try {
  //         const result = await DashboardService.getInventoryItems(queryParams);
  //         setCachedPages((prev) => ({
  //           ...prev,
  //           [currentPage + 1]: { data: result.data, pagination: result.pagination },
  //         }));
  //       } catch (error) {
  //         console.error(`Failed to prefetch page ${currentPage + 1}:`, error);
  //       }
  //     }
  //     if (
  //       pagination?.has_prev &&
  //       currentPage > 1 &&
  //       !cachedPages[currentPage - 1]
  //     ) {
  //       const queryParams = {
  //         ...appliedFilters,
  //         search_term: searchTerm,
  //         per_page: PER_PAGE,
  //         page: currentPage - 1, // Fetch the previous page
  //         collection_id: appliedFilters.collection_id
  //           ? Number(appliedFilters.collection_id)
  //           : undefined,
  //         procurement_type_ids: appliedFilters.procurement_type_ids,
  //         category_id: appliedFilters.category_id
  //           ? Number(appliedFilters.category_id)
  //           : undefined,
  //         subcategory_id: appliedFilters.subcategory_id
  //           ? Number(appliedFilters.subcategory_id)
  //           : undefined,
  //       };
  //       try {
  //         const result = await DashboardService.getInventoryItems(queryParams);
  //         setCachedPages((prev) => ({
  //           ...prev,
  //           [currentPage - 1]: { data: result.data, pagination: result.pagination },
  //         }));
  //       } catch (error) {
  //         console.error(`Failed to prefetch page ${currentPage - 1}:`, error);
  //       }
  //     }
  //   };

  //   prefetchAdjacentPages();

  //   // eslint-disable-next-line react-hooks/exhaustive-deps
  // }, [pagination, currentPage, appliedFilters, searchTerm, cachedPages]);
  useEffect(() => {
    setPageInput(currentPage.toString());
  }, [currentPage]);
  const handleGoToPage = (e: FormEvent) => {
    e.preventDefault(); // Prevent full page reload on form submission
    const pageNum = parseInt(pageInput, 10);

    // Validate the input
    if (
      pagination &&
      !isNaN(pageNum) &&
      pageNum >= 1 &&
      pageNum <= pagination.total_pages
    ) {
      setCurrentPage(pageNum);
    } else {
      // If input is invalid, reset it to the current page
      setPageInput(currentPage.toString());
    }
  };

  const currentData = cachedPages[currentPage]?.data || [];

  return (
    <div className="p-6">
      <div className="flex items-center space-x-4 border-b mb-6">
        <h1 className="text-2xl font-bold">Inventory Management</h1>
        {["inventory", "bundle", "production"].map((tab) => (
          <Button
            key={tab}
            variant="ghost"
            onClick={() => setActiveTab(tab as any)}
            className={cn(
              "font-semibold transition-colors rounded-b-none border-b-2 capitalize",
              activeTab === tab
                ? "text-primary border-primary"
                : "text-muted-foreground border-transparent hover:border-muted",
            )}
          >
            {tab === "production" ? "Production Plan" : `${tab} Dashboard`}
          </Button>
        ))}
      </div>

      {activeTab === "production" && (
        <div className="space-y-6">
          {/* WARNING BANNER */}
          {productionWarnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg flex items-start gap-3 shadow-sm max-h-40 overflow-y-auto">
              <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 sticky top-0" />
              <div>
                <h4 className="text-sm font-bold text-amber-900">
                  Missing BOM Recipes ({productionWarnings.length})
                </h4>
                <p className="text-[11px] text-amber-800 mb-2">
                  The following in-house components require a Tally MRA upload to
                  calculate raw materials:
                </p>
                <div className="flex flex-wrap gap-2">
                  {productionWarnings.map((w) => (
                    <span
                      key={w.sku}
                      className="text-[10px] font-mono bg-amber-200 text-amber-900 px-2 py-0.5 rounded border border-amber-300"
                    >
                      {w.sku}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* HEADER ACTIONS */}
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold">Live Build & Procurement Plan</h3>
              <p className="text-sm text-muted-foreground">
                Requirements based on current MTD sales and stock targets.
              </p>
            </div>

            <Dialog open={isBOMUploadOpen} onOpenChange={setIsBOMUploadOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="gap-2">
                  <Package2 className="h-4 w-4" /> Upload Tally MRA
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                  <DialogTitle>BOM Management</DialogTitle>
                  <DialogDescription>
                    Upload your Tally MRA (1-Qty Plan) to refresh production
                    recipes.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="flex flex-col items-center justify-center border-2 border-dashed rounded-lg p-6 hover:bg-muted/50 transition-colors cursor-pointer relative">
                    <Input
                      type="file"
                      accept=".xlsx, .xls"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const tId = toast.loading("Processing Tally BOM...");
                        try {
                          await DashboardService.uploadBOMMaster(file);
                          toast.success("Recipes updated successfully!", {
                            id: tId,
                          });
                          setIsBOMUploadOpen(false);
                          // Optional: trigger refresh of data here
                        } catch (err) {
                          toast.error("File processing failed.", { id: tId });
                        }
                      }}
                    />
                    <Package2 className="h-10 w-10 text-muted-foreground mb-2" />
                    <p className="text-sm font-medium">
                      Click or drag Tally Excel here
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Accepts .xlsx and .xls
                    </p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <TargetInventoryTable onWarningsFound={handleProductionWarnings} />
        </div>
      )}
      <div className="flex justify-end mb-4">
        {/* Move the export button here, but conditionally render it */}
        {activeTab === "inventory" && (
          <>
            <Button
              type="button"
              onClick={handleExport}
              disabled={
                isLoading ||
                isOneDayScorecardLoading ||
                isSevenDayScorecardLoading ||
                isThirtyDayScorecardLoading ||
                isExporting
              }
            >
              {isExporting ? "Exporting..." : "Export Data"}
            </Button>
            <Button
              className="bg-red-600 mx-2 text-white"
              disabled={Object.keys(globalSelectedSkus).length === 0}
              onClick={() => {
                const payload = Object.values(globalSelectedSkus).map((item) => ({
                  sku_id: item.product_id,
                  qty: item.qty,
                }));
                if (payload.some((p) => p.sku_id <= 0)) {
                  toast.error(
                    "One or more selected SKUs are missing product master IDs. Please refresh the page.",
                  );
                  return;
                }

                setGapModalSkus(payload);
                setIsGapModalOpen(true);
              }}
            >
              Raise Inventory Ticket ({Object.keys(globalSelectedSkus).length})
            </Button>
          </>
        )}
      </div>

      {activeTab === "inventory" && (
        <>
          <form
            onSubmit={handleApplyFilters}
            className="flex items-end flex-wrap gap-4 mb-4 p-4 border rounded-lg bg-card"
          >
            {/* Date Picker */}
            <div className="flex flex-col space-y-2">
              <Label>End Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant={"outline"}
                    className={cn(
                      "w-[180px] justify-start text-left font-normal",
                      !selectedEndDate && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {selectedEndDate ? (
                      format(selectedEndDate, "MMM d, yyyy")
                    ) : (
                      <span>Pick a date</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={selectedEndDate}
                    disabled={{ after: new Date() }}
                    onSelect={(date) => setSelectedEndDate(date || new Date())}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
            {/* Product Type */}
            <div className="flex flex-col space-y-2">
              <Label>Product Type</Label>
              <Select
                onValueChange={(value) => handleFilterChange("product_type", value)}
                value={filterSelections.product_type || "all"}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {productTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type.replace("_", " ").toLocaleUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Value */}
            <div className="flex flex-col space-y-2">
              <Label>Value</Label>
              <Select
                onValueChange={(value) => handleFilterChange("value", value)}
                value={filterSelections.value || "all"}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Values" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Values</SelectItem>
                  {productValues.map((val) => (
                    <SelectItem key={val} value={val}>
                      {val}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Utilization */}
            <div className="flex flex-col space-y-2">
              <Label>Utilization</Label>
              <Select
                onValueChange={(value) => handleFilterChange("utilization", value)}
                value={filterSelections.utilization || "all"}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Utilizations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Utilizations</SelectItem>
                  {productUtilizations.map((util) => (
                    <SelectItem key={util} value={util}>
                      {util}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Owner */}
            <div className="flex flex-col space-y-2">
              <Label>Owner</Label>
              <Select
                onValueChange={(value) => handleFilterChange("owner_name", value)}
                value={filterSelections.owner_name || "all"}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Owners" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Owners</SelectItem>
                  {owners.map((owner) => (
                    <SelectItem key={owner} value={owner}>
                      {owner}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Collection */}
            <div className="flex flex-col space-y-2">
              <Label>Collection</Label>
              <Select
                onValueChange={(value) =>
                  handleFilterChange("collection_id", value)
                }
                value={filterSelections.collection_id || "all"}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Collections" />
                </SelectTrigger>
                <SelectContent className="max-h-[250px]">
                  <SelectItem value="all">All Collections</SelectItem>
                  {collections.map((col) => (
                    <SelectItem key={col.id} value={String(col.id)}>
                      {col.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Procurement Type */}
            <div className="flex flex-col space-y-2">
              <Label>Procurement Type</Label>
              <MultiSelect
                options={procurementTypes.map((type) => ({
                  value: String(type.id),
                  label: String(type.name ?? ""),
                }))}
                selected={filterSelections.procurement_type_ids.map((id) => {
                  const type = procurementTypes.find((t) => t.id === id);
                  return { value: String(id), label: String(type?.name ?? String(id)) };
                })}
                onChange={(selectedOptions) =>
                  handleFilterChange(
                    "procurement_type_ids",
                    selectedOptions.map((opt) => Number(opt.value)),
                  )
                }
                placeholder="All Types"
                className="w-[180px]"
              />
            </div>
            {/* Category */}
            <div className="flex flex-col space-y-2">
              <Label>Category</Label>
              <Combobox
                options={categories.map((cat) => ({
                  value: String(cat.id),
                  label: cat.code,
                }))}
                onChange={(value) => handleFilterChange("category_id", value)}
                value={filterSelections.category_id}
                placeholder="All Categories"
                searchPlaceholder="Search categories..."
                emptyMessage="No category found."
                widthClass="w-[180px]"
              />
            </div>
            {/* Subcategory */}
            <div className="flex flex-col space-y-2">
              <Label>Subcategory</Label>
              <Select
                onValueChange={(value) =>
                  handleFilterChange("subcategory_id", value)
                }
                value={filterSelections.subcategory_id || "all"}
                disabled={!filterSelections.category_id}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Subcategories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Subcategories</SelectItem>
                  {subcategories?.map((subcat) => (
                    <SelectItem key={subcat.id} value={String(subcat.id)}>
                      {subcat.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="submit"
              disabled={
                isLoading ||
                isOneDayScorecardLoading ||
                isSevenDayScorecardLoading ||
                isThirtyDayScorecardLoading
              }
            >
              Apply Filters
            </Button>
          </form>

          {/* Scorecard Display */}
          {isOneDayScorecardLoading ||
          isSevenDayScorecardLoading ||
          isThirtyDayScorecardLoading ? (
            <div className="mb-4 p-4 border rounded-lg bg-card flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center space-x-4">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div>
                  <Skeleton className="h-7 w-20 rounded" />
                  <Skeleton className="h-4 w-32 rounded mt-1" />
                </div>
              </div>
              <div className="flex space-x-6 text-sm">
                <Skeleton className="h-5 w-24 rounded" />
                <Skeleton className="h-5 w-24 rounded" />
                <Skeleton className="h-5 w-24 rounded" />
              </div>
            </div>
          ) : (
            <div className="flex flex-col md:flex-row gap-4">
              {oneDayScorecard && (
                <ScorecardDisplay
                  scorecard={oneDayScorecard}
                  title="Today's"
                  onStatusClick={handleStatusClick}
                />
              )}
              {sevenDayScorecard && (
                <ScorecardDisplay
                  scorecard={sevenDayScorecard}
                  title="Last 7 Days"
                />
              )}
              {thirtyDayScorecard && (
                <ScorecardDisplay
                  scorecard={thirtyDayScorecard}
                  title="Last 30 Days"
                />
              )}
            </div>
          )}
          {/* <div className="flex justify-end mb-4">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setViewMode((prev) => (prev === "icons" ? "numbers" : "icons"))
          }
        >
          {viewMode === "icons" ? "Stock" : "Status"}
        </Button>
      </div> */}
          {/* Table and Pagination */}
          {isLoading && currentData.length === 0 ? (
            <div className="flex justify-center items-center h-64">
              <p>Loading...</p>
            </div>
          ) : currentData.length > 0 ? (
            <>
              <InventoryDashboardTable
                data={currentData}
                endDate={selectedEndDate}
                viewMode={viewMode}
                setViewMode={setViewMode}
                isViewChanging={isViewChanging}
                setIsViewChanging={setIsViewChanging}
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
                    of {pagination.total_items} items
                  </p>
                  <div className="flex items-center space-x-2">
                    <Button
                      variant="outline"
                      onClick={() => setCurrentPage((prev) => prev - 1)}
                      disabled={currentPage === 1 || !pagination?.has_prev}
                    >
                      Previous
                    </Button>
                    <form
                      onSubmit={handleGoToPage}
                      className="flex items-center space-x-1"
                    >
                      <span className="text-sm">Page</span>
                      <Input
                        type="text"
                        inputMode="numeric"
                        value={pageInput}
                        onChange={(e) => setPageInput(e.target.value)}
                        onBlur={handleGoToPage} // Also trigger on losing focus
                        className="h-6 w-12 text-center"
                      />
                      <span className="text-sm text-muted-foreground">
                        of {pagination.total_pages}
                      </span>
                    </form>
                    <Button
                      variant="outline"
                      onClick={() => setCurrentPage((prev) => prev + 1)}
                      disabled={!pagination.has_next}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex justify-center items-center h-64">
              <p className="text-muted-foreground">
                No data found for the selected filters.
              </p>
            </div>
          )}
        </>
      )}
      {activeTab === "bundle" && (
        <BundleInventoryTable
          appliedFilters={appliedFilters}
          searchTerm={searchTerm}
        />
      )}

      <Dialog
        open={modalData.isOpen}
        onOpenChange={(isOpen) => {
          setModalData((prev) => ({ ...prev, isOpen }));
          if (!isOpen) {
            setModalSearchInput("");
            setModalSearchApplied("");
          }
        }}
      >
        <DialogContent className="max-w-6xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <div className="flex items-center justify-between pr-8">
              <DialogTitle>{modalData.title} </DialogTitle>
              <div className="w-64">
                <Input
                  placeholder="Search SKU in this list..."
                  value={modalSearchInput}
                  onChange={(e) => {
                    const value = e.target.value;
                    setModalSearchInput(value);

                    if (value.trim() === "") {
                      setModalSearchApplied("");
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      setModalSearchApplied(modalSearchInput.trim());
                    }
                  }}
                  className="h-8"
                />
              </div>
            </div>
            <div className="flex gap-6">
              {lastUploadTime && (
                <div className="text-sm italic text-gray-600">
                  PO Data Updated:{" "}
                  {formatDistanceToNow(new Date(lastUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
              {lastStockUploadTime && (
                <div className="text-sm italic text-gray-600">
                  Live Stock Updated:{" "}
                  {formatDistanceToNow(new Date(lastStockUploadTime), {
                    addSuffix: true,
                  })}
                </div>
              )}
            </div>
          </DialogHeader>
          <div className="overflow-y-auto flex-grow">
            {isModalLoading ? (
              <div className="flex justify-center items-center h-full">
                <p>Loading items...</p>
              </div>
            ) : filteredModalItems.length > 0 ? (
              <table className="w-full text-sm text-left">
                <thead className="text-xs bg-muted uppercase text-muted-foreground sticky top-0 z-10">
                  <tr>
                    <th className="px-6 py-3 text-center">Select</th>

                    <th className="px-6 py-3">SKU + Image</th>
                    <th className="px-6 py-3 text-center">Min</th>
                    <th className="px-6 py-3 text-center">Max</th>
                    <th className="px-6 py-3 text-center">Available</th>
                    <th className="px-6 py-3 text-center">Live Available</th>

                    {/* --- NEW COLUMNS --- */}
                    <th className="px-6 py-3 text-center">Gap Qty</th>
                    <th className="px-6 py-3 text-center">Pendency</th>
                    <th className="px-6 py-3 text-center">Inventory</th>

                    <th className="px-6 py-3 text-center">Open POs?</th>
                    <th className="px-6 py-3 text-center">Balance Qty</th>
                    <th className="px-6 py-3 min-w-[150px]">Due Dates</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredModalItems.map((item) => {
                    const gapQty =
                      item.max_stock -
                      (item.total_inventory_ticket_qty ?? 0) -
                      (item.live_available_stock ?? 0);

                    const productMasterId = productLookupMap[item.sku] || 0;
                    const isSelectable = gapQty > 0 && productMasterId > 0;
                    const isSelected = !!globalSelectedSkus[item.sku];
                    return (
                      <tr
                        key={item.sku}
                        onClick={() => {
                          if (isSelectable) {
                            // Toggle selection state
                            if (isSelected) {
                              unselectSku(item.sku);
                            } else {
                              // Use the correct looked-up ID and calculated Qty
                              selectSku(item.sku, productMasterId, gapQty);
                            }
                          } else if (gapQty <= 0) {
                            toast.info(
                              `No gap quantity to raise a ticket for SKU ${item.sku}.`,
                            );
                          } else {
                            toast.error(
                              `Cannot select SKU ${item.sku}: Missing Product Master ID.`,
                            );
                          }
                        }}
                        className={cn(
                          "border-b transition-colors",
                          isSelectable && "hover:bg-muted/50 cursor-pointer",
                          isSelected && "bg-primary/20 hover:bg-primary/30",
                          !isSelectable && "opacity-70",
                        )}
                      >
                        <td className="px-6 py-4 text-center">
                          <input
                            type="checkbox"
                            // 💡 STEP 3: Ensure the checkbox itself is disabled
                            disabled={!isSelectable}
                            // 💡 STEP 4: Bind the checkbox check status to the state
                            checked={isSelected}
                            onChange={(e) => {
                              // The main logic is in the row click, but this is required for accessibility/state sync
                              e.stopPropagation(); // CRITICAL: Stop propagation to prevent row click from firing
                              if (isSelectable) {
                                // If user clicks checkbox directly, use its checked status
                                if (e.target.checked) {
                                  selectSku(item.sku, productMasterId, gapQty);
                                } else {
                                  unselectSku(item.sku);
                                }
                              }
                            }}
                          />
                        </td>

                        {/* IMAGE + NAME HOVERCARD (same as source dialog) */}
                        <td className="px-6 py-4 font-medium whitespace-nowrap">
                          <HoverCard>
                            <HoverCardTrigger asChild>
                              <span className="cursor-pointer">{item.sku}</span>
                            </HoverCardTrigger>

                            <HoverCardContent
                              className="
    w-68 z-[9999]
    bg-white dark:bg-neutral-900
    border border-neutral-200 dark:border-neutral-700
    shadow-xl rounded-md
  "
                            >
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt={item.sku}
                                  className="h-60 w-60 object-cover rounded-md"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).src =
                                      "https://placehold.co/240x240/27272a/71717a?text=No+Image";
                                  }}
                                />
                              ) : (
                                <div className="flex items-center justify-center h-60 w-60 bg-muted rounded-md">
                                  <p className="text-sm text-muted-foreground">
                                    No Image
                                  </p>
                                </div>
                              )}
                              <div className="mt-2 text-sm font-semibold">
                                {item.name}
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        </td>

                        <td className="px-6 py-4 text-center">{item.min_stock}</td>
                        <td className="px-6 py-4 text-center">{item.max_stock}</td>
                        <td className="px-6 py-4 text-center">
                          {item.available_stock}
                        </td>

                        {/* LIVE AVAILABLE STOCK */}
                        <td className="px-6 py-4 text-center">
                          {item.live_available_stock}
                        </td>

                        {/* GAP QTY */}
                        <td
                          className={`px-6 py-4 text-center font-bold ${
                            gapQty > 0
                              ? "text-red-600 dark:text-red-400"
                              : "text-muted-foreground"
                          }`}
                        >
                          {gapQty > 0 ? gapQty : "-"}
                        </td>

                        {/* PENDENCY TICKETS */}
                        <td
                          className={`px-6 py-4 text-center cursor-pointer ${
                            item.total_pendency_ticket_qty > 0
                              ? "text-blue-600 hover:underline font-semibold"
                              : "text-muted-foreground"
                          }`}
                          onClick={() => openTicketDialog(item.sku, "Pendency")}
                        >
                          {item.total_pendency_ticket_qty > 0
                            ? `${item.total_pendency_completed_qty}/${item.total_pendency_ticket_qty}`
                            : "-"}
                        </td>

                        {/* INVENTORY TICKETS */}
                        <td
                          className={`px-6 py-4 text-center cursor-pointer ${
                            item.total_inventory_ticket_qty > 0
                              ? "text-blue-600 hover:underline font-semibold"
                              : "text-muted-foreground"
                          }`}
                          onClick={() => openTicketDialog(item.sku, "Inventory")}
                        >
                          {item.total_inventory_ticket_qty > 0
                            ? `${item.total_inventory_completed_qty}/${item.total_inventory_ticket_qty}`
                            : "-"}
                        </td>

                        <td className="px-6 py-4 text-center">
                          {item.has_open_po}
                        </td>
                        <td className="px-6 py-4 text-center">
                          {item.total_balance_quantity}
                        </td>

                        <td className="px-6 py-4">
                          {item.due_dates.length > 0
                            ? item.due_dates
                                .map((date: string) =>
                                  format(new Date(date), "MMM d"),
                                )
                                .join(", ")
                            : "N/A"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="flex flex-col justify-center items-center h-full space-y-2">
                <p className="text-muted-foreground">
                  {modalSearchApplied
                    ? `No results found for "${modalSearchApplied}"`
                    : "No items found for this status."}
                </p>

                {modalSearchApplied && (
                  <Button
                    variant="link"
                    onClick={() => {
                      setModalSearchInput("");
                      setModalSearchApplied("");
                    }}
                  >
                    Clear Search
                  </Button>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {/* SECOND DIALOG — Ticket Details */}
      <Dialog
        open={ticketModalData.isOpen}
        onOpenChange={(isOpen) =>
          setTicketModalData((prev) => ({
            ...prev,
            isOpen,
            items: isOpen ? prev.items : null,
          }))
        }
      >
        <DialogContent className="max-w-6xl max-h-[130vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{ticketModalData.title}</DialogTitle>
            <DialogDescription>
              Showing{" "}
              {(ticketModalData.items?.pendency?.length || 0) +
                (ticketModalData.items?.inventory?.length || 0)}{" "}
              active tickets for SKU {ticketModalData.sku}.
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-y-auto flex-grow">
            <Tabs
              value={ticketModalData.activeTicketTab}
              onValueChange={(tab) =>
                setTicketModalData((prev) => ({ ...prev, activeTicketTab: tab }))
              }
            >
              <TabsList className="mb-4">
                <TabsTrigger value="pendency">Pendency</TabsTrigger>
                <TabsTrigger value="inventory">Inventory</TabsTrigger>
              </TabsList>

              <TabsContent value="pendency">
                <TicketDetailsTable
                  data={ticketModalData.items?.pendency || []}
                  isLoading={isTicketModalLoading}
                />
              </TabsContent>

              <TabsContent value="inventory">
                <TicketDetailsTable
                  data={ticketModalData.items?.inventory || []}
                  isLoading={isTicketModalLoading}
                />
              </TabsContent>
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>
      <GapTicketCreatorModal
        open={isGapModalOpen}
        onClose={() => setIsGapModalOpen(false)}
        onSuccess={() => {
          setGlobalSelectedSkus({});
          setGapModalSkus([]);
          setIsGapModalOpen(false);
          toast.success("Inventory Ticket Created!");
        }}
        initialSkus={gapModalSkus}
        allUsers={allUsers}
        allProducts={allProducts}
        ticketType="Inventory"
      />
    </div>
  );
};

export default withAuth(InventoryDashboardPage, [1, 2, 3, 5, 7]);
