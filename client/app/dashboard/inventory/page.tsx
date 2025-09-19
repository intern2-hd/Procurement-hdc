"use client";

import { FormEvent, useEffect, useState, useCallback } from "react";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  XCircle,
  AlertCircle,
  TrendingUp,
  ThumbsUp,
  Activity,
} from "lucide-react";

// Import all necessary services, types, and UI components
import { DashboardService, ProductTagsService } from "@/middleware";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { InventoryDashboardTable } from "@/components/InventoryDashboardTable";
import { Label } from "@/components/ui/label";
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
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

// --- Type Definitions for API Response ---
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
  total_metrics: number;
}

// --- Hardcoded dropdown options ---
const productValues = ["HIGH", "LOW"];
const productUtilizations = ["HIGH", "LOW"];
const PER_PAGE = 30; // Items per page

// --- Scorecard Display Component ---
const ScorecardDisplay = ({ scorecard }: { scorecard: ScorecardData }) => {
  const getScorecardEmoji = () => {
    if (scorecard.score_percentage >= 95)
      return <TrendingUp className="h-8 w-8 text-green-500" />;
    if (scorecard.score_percentage >= 80)
      return <ThumbsUp className="h-8 w-8 text-blue-500" />;
    return <Activity className="h-8 w-8 text-yellow-500" />;
  };

  return (
    <div className="mb-4 p-4 border rounded-lg bg-card flex items-center justify-between flex-wrap gap-4">
      <div className="flex items-center space-x-4">
        {getScorecardEmoji()}
        <div>
          <p className="text-xl font-bold">{scorecard.score_percentage}%</p>
          <p className="text-sm text-muted-foreground">Stock Health Score</p>
        </div>
      </div>
      <div className="flex space-x-6 text-sm">
        <div className="flex items-center space-x-2">
          <CheckCircle2 className="h-4 w-4 text-green-500" />
          <span>{scorecard.ticks} In Stock</span>
        </div>
        <div className="flex items-center space-x-2">
          <AlertCircle className="h-4 w-4 text-yellow-500" />
          <span>{scorecard.exclamations} Overstock</span>
        </div>
        <div className="flex items-center space-x-2">
          <XCircle className="h-4 w-4 text-destructive" />
          <span>{scorecard.crosses} Understock</span>
        </div>
      </div>
    </div>
  );
};

// --- Main Page Component ---
const InventoryDashboardPage = () => {
  // --- Component State ---
  const [cachedPages, setCachedPages] = useState<{
    [page: number]: { data: any[]; pagination: Pagination };
  }>({});
  const [searchTerm, setSearchTerm] = useState("");
  const [scorecard, setScorecard] = useState<ScorecardData | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingFilters, setIsLoadingFilters] = useState(true);

  // Filter States
  const [endDate, setEndDate] = useState<Date>(new Date());
  const [filters, setFilters] = useState({
    product_type: "finished_goods",
    value: "",
    utilization: "",
    owner_name: "",
    collection_id: "",
  });

  // Dropdown Options States
  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [collections, setCollections] = useState<ProductTag[]>([]);

  // --- Handlers ---
  const handleFilterChange = (field: keyof typeof filters, value: string) => {
    const finalValue = value === "all" ? "" : value;
    setFilters((prev) => {
      const newFilters = { ...prev, [field]: finalValue };
      if (field === "owner_name") {
        newFilters.collection_id = "";
      }
      return newFilters;
    });
  };

  // --- Data Fetching Logic ---
  const fetchData = useCallback(
    async (pageToFetch: number, isPrefetch = false) => {
      // First, check the cache.
      if (cachedPages[pageToFetch]) {
        // If it's an active navigation to a page we already have,
        // just update the main pagination state from the cache and we're done.
        if (!isPrefetch) {
          setPagination(cachedPages[pageToFetch].pagination);
        }
        return; // Exit the function.
      }

      // If not cached, proceed to fetch from the API.
      if (!isPrefetch) {
        setIsLoading(true);
      }

      try {
        const result = await DashboardService.getInventoryData({
          ...filters,
          page: pageToFetch,
          search_term: searchTerm,
          per_page: PER_PAGE,
          end_date: format(endDate, "yyyy-MM-dd"),
          collection_id: filters.collection_id
            ? Number(filters.collection_id)
            : undefined,
        });

        // Store the entire result (data and pagination) in our new cache.
        setCachedPages((prev) => ({
          ...prev,
          [pageToFetch]: { data: result.data, pagination: result.pagination },
        }));

        // Update the main UI state if it's an active fetch.
        if (!isPrefetch) {
          setPagination(result.pagination);
          if (pageToFetch === 1) {
            setScorecard(result.scorecard);
          }
        }
      } catch (error) {
        console.error(`Failed to fetch data for page ${pageToFetch}:`, error);
      } finally {
        if (!isPrefetch) {
          setIsLoading(false);
        }
      }
    },
    [cachedPages, filters, endDate, searchTerm],
  ); // Update dependencies

  const handleApplyFilters = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCachedPages({});
    if (currentPage !== 1) {
      setCurrentPage(1);
    } else {
      fetchData(1);
    }
  };

  // --- useEffect Hooks ---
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
    if (isLoadingFilters) return;
    const fetchCollectionsForOwner = async () => {
      try {
        if (filters.owner_name) {
          const collectionList = await ProductTagsService.getCollectionsByOwner(
            filters.owner_name,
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
  }, [filters.owner_name, isLoadingFilters]);

  useEffect(() => {
    if (!isLoadingFilters) {
      fetchData(currentPage);
    }
  }, [currentPage, isLoadingFilters, fetchData]);

  useEffect(() => {
    if (pagination?.has_next) {
      fetchData(currentPage + 1, true); // Prefetch next page
    }
  }, [currentPage, pagination, fetchData]); // Add pagination and fetchData

  // --- ADD ---: A new variable to hold the data for the currently viewed page.
  const currentData = cachedPages[currentPage]?.data || [];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Inventory Dashboard</h1>

      {scorecard && <ScorecardDisplay scorecard={scorecard} />}

      <form
        onSubmit={handleApplyFilters}
        className="flex items-end flex-wrap gap-4 mb-4 p-4 border rounded-lg bg-card"
      >
        <div className="flex flex-col space-y-2">
          <Label>End Date</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={"outline"}
                className={cn(
                  "w-[180px] justify-start text-left font-normal",
                  !endDate && "text-muted-foreground",
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {endDate ? (
                  format(endDate, "MMM d, yyyy")
                ) : (
                  <span>Pick a date</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="single"
                selected={endDate}
                disabled={{ after: new Date() }}
                onSelect={(date) => setEndDate(date || new Date())}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="flex flex-col space-y-2">
          <Label>Product Type</Label>
          <Select
            onValueChange={(value) => handleFilterChange("product_type", value)}
            value={filters.product_type || "all"}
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
        <div className="flex flex-col space-y-2">
          <Label>Value</Label>
          <Select
            onValueChange={(value) => handleFilterChange("value", value)}
            value={filters.value || "all"}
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
        <div className="flex flex-col space-y-2">
          <Label>Utilization</Label>
          <Select
            onValueChange={(value) => handleFilterChange("utilization", value)}
            value={filters.utilization || "all"}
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
        <div className="flex flex-col space-y-2">
          <Label>Owner</Label>
          <Select
            onValueChange={(value) => handleFilterChange("owner_name", value)}
            value={filters.owner_name || "all"}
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
        <div className="flex flex-col space-y-2">
          <Label>Collection</Label>
          <Select
            onValueChange={(value) => handleFilterChange("collection_id", value)}
            value={filters.collection_id || "all"}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="All Collections" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Collections</SelectItem>
              {collections.map((col) => (
                <SelectItem key={col.id} value={String(col.id)}>
                  {col.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" disabled={isLoading}>
          Apply Filters
        </Button>
      </form>

      {isLoading ? (
        <p className="flex justify-center items-center h-64">Loading...</p>
      ) : currentData && currentData.length > 0 ? (
        <>
          <InventoryDashboardTable data={currentData} endDate={endDate} />
          {pagination && (
            <div className="flex items-center justify-between mt-4">
              <p className="text-sm text-muted-foreground">
                Showing {pagination.per_page * (pagination.current_page - 1) + 1}-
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
                  disabled={!pagination.has_prev}
                >
                  Previous
                </Button>
                <span>
                  Page {pagination.current_page} of {pagination.total_pages}
                </span>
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
    </div>
  );
};

export default InventoryDashboardPage;
