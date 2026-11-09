"use client";

import { FormEvent, useEffect, useState, useRef } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import {
  DashboardService,
  ProductTagsService,
  ProcurementTypesService,
  CombinedDashboardData,
} from "../../../middleware";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";
import { ProductTag } from "../../../middleware/models/product-master/ProductTag";
import { ProcurementType } from "@/middleware/models/product-master/ProcurementType";
import { CombinedDashboardTable } from "../../../components/CombinedDashboardTable";
import { Label } from "../../../components/ui/label";
import { Input } from "../../../components/ui/input";
import { withAuth } from "../../../components/auth/withAuth";
import { MultiSelect } from "../../../components/ui/multi-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Button } from "../../../components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../../components/ui/popover";
import { Calendar } from "../../../components/ui/calendar";
import { cn } from "../../../lib/utils";
import useSearchStore from "../../../stores/searchStore";

interface Pagination {
  total_items: number;
  total_pages: number;
  current_page: number;
  per_page: number;
  has_next: boolean;
  has_prev: boolean;
}

const productValues = ["HIGH", "LOW"];
const productUtilizations = ["HIGH", "LOW"];
const specialViews = [
  { value: "top_sellers", label: "Top Sellers" },
  { value: "packaging", label: "Packaging Items" },
];
const PER_PAGE = 30;

const CombinedDashboardPage = () => {
  const [cachedPages, setCachedPages] = useState<{
    [page: number]: { data: CombinedDashboardData[]; pagination: Pagination };
  }>({});
  const searchTerm = useSearchStore((state) => state.searchTerm);

  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingFilters, setIsLoadingFilters] = useState(true);
  const [selectedEndDate, setSelectedEndDate] = useState<Date>(new Date());

  const [sortColumn, setSortColumn] = useState<string>("avg_drr");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const [filterSelections, setFilterSelections] = useState({
    product_type: "finished_goods",
    value: "HIGH",
    utilization: "HIGH",
    owner_name: "",
    collection_id: "",
    procurement_type_ids: [] as number[],
    special_view: "",
    vendor_counts: [] as number[],
    x_factor_min: "" as string | number,
    x_factor_max: "" as string | number,
  });

  const [appliedFilters, setAppliedFilters] = useState({
    ...filterSelections,
    end_date: format(selectedEndDate, "yyyy-MM-dd"),
  });

  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [collections, setCollections] = useState<ProductTag[]>([]);
  const [procurementTypes, setProcurementTypes] = useState<ProcurementType[]>([]);
  const [lastTallySyncTime, setLastTallySyncTime] = useState<string | null>(null);
  const [lastStockSyncTime, setLastStockSyncTime] = useState<string | null>(null);

  const handleFilterChange = (
    field: keyof typeof filterSelections,
    value: string | number | number[],
  ) => {
    const finalValue = value === "all" ? "" : value;
    setFilterSelections((prev) => {
      const newSelections = { ...prev, [field]: finalValue };
      if (field === "owner_name") newSelections.collection_id = "";

      // If a special view is selected, auto-reset these filters
      if (field === "special_view" && finalValue !== "") {
        newSelections.product_type = "";
        newSelections.value = "";
        newSelections.utilization = "";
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
    if (currentPage !== 1) setCurrentPage(1);
    setCachedPages({});
  };

  const prevSearchTermRef = useRef(searchTerm);

  const handleSortChange = (column: string) => {
    let nextDir: "asc" | "desc" = "desc";
    if (sortColumn === column) {
      nextDir = sortDirection === "desc" ? "asc" : "desc";
    }
    setSortColumn(column);
    setSortDirection(nextDir);
    setCurrentPage(1);
    setCachedPages({});
  };

  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        const [
          types,
          ownerList,
          allCollections,
          procurementTypesData,
          tallySyncResult,
          stockSyncResult,
        ] = await Promise.all([
          ProductTagsService.getProductTypes(),
          ProductTagsService.getAllOwners(),
          ProductTagsService.getProductTags(),
          ProcurementTypesService.getProcurementTypes(),
          OrderSkuService.getLastTallySyncTime(),
          OrderSkuService.getLastStockUploadTime(),
        ]);
        setProductTypes(types);
        setOwners(ownerList);
        setCollections(allCollections.tags);
        setProcurementTypes(procurementTypesData);
        setLastTallySyncTime(tallySyncResult.last_sync_time);
        setLastStockSyncTime(stockSyncResult.last_stock_upload_time);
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

    const queryParams = {
      ...appliedFilters,
      search_term: searchTerm,
      per_page: PER_PAGE,
      page: currentPage,
      collection_id: appliedFilters.collection_id
        ? Number(appliedFilters.collection_id)
        : undefined,
      procurement_type_ids: appliedFilters.procurement_type_ids,
      special_view: appliedFilters.special_view,
      sort_by: sortColumn,
      sort_dir: sortDirection,
      vendor_counts:
        appliedFilters.vendor_counts.length > 0
          ? appliedFilters.vendor_counts
          : undefined,
      x_factor_min:
        appliedFilters.x_factor_min !== ""
          ? Number(appliedFilters.x_factor_min)
          : undefined,
      x_factor_max:
        appliedFilters.x_factor_max !== ""
          ? Number(appliedFilters.x_factor_max)
          : undefined,
    } as any;

    let bypassCache = false;
    if (prevSearchTermRef.current !== searchTerm) {
      bypassCache = true;
      prevSearchTermRef.current = searchTerm;
      setCachedPages({}); // Wipe future cache
      setCurrentPage(1);
      queryParams.page = 1; // Force page 1 for this instant fetch
    }

    if (!bypassCache && cachedPages[queryParams.page]) {
      setPagination(cachedPages[queryParams.page].pagination);
      return;
    }

    setIsLoading(true);
    DashboardService.getCombinedItems(queryParams)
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
  }, [
    appliedFilters,
    currentPage,
    isLoadingFilters,
    searchTerm,
    sortColumn,
    sortDirection,
  ]);

  useEffect(() => {
    const prefetchAdjacentPages = async () => {
      const prefetchPage = async (pageToFetch: number) => {
        if (!pageToFetch || cachedPages[pageToFetch]) return;
        const queryParams = {
          ...appliedFilters,
          search_term: searchTerm,
          per_page: PER_PAGE,
          page: pageToFetch,
          collection_id: appliedFilters.collection_id
            ? Number(appliedFilters.collection_id)
            : undefined,
          procurement_type_ids: appliedFilters.procurement_type_ids,
          sort_by: sortColumn,
          sort_dir: sortDirection,
          vendor_counts:
            appliedFilters.vendor_counts.length > 0
              ? appliedFilters.vendor_counts
              : undefined,
          x_factor_min:
            appliedFilters.x_factor_min !== ""
              ? Number(appliedFilters.x_factor_min)
              : undefined,
          x_factor_max:
            appliedFilters.x_factor_max !== ""
              ? Number(appliedFilters.x_factor_max)
              : undefined,
        } as any;
        try {
          const result = await DashboardService.getCombinedItems(queryParams);
          setCachedPages((prev) => ({
            ...prev,
            [pageToFetch]: { data: result.data, pagination: result.pagination },
          }));
        } catch (error) {
          console.error(`Failed to prefetch page ${pageToFetch}:`, error);
        }
      };
      if (pagination?.has_next) {
        prefetchPage(currentPage + 1);
      }
      if (pagination?.has_prev) {
        prefetchPage(currentPage - 1);
      }
    };
    prefetchAdjacentPages();
  }, [
    pagination,
    currentPage,
    appliedFilters,
    searchTerm,
    cachedPages,
    sortColumn,
    sortDirection,
  ]);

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

  const currentData = cachedPages[currentPage]?.data || [];

  return (
    <div className="p-3">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <h1 className="text-2xl font-bold">Operations Dashboard Overview</h1>
        <div className="flex items-center gap-x-6 text-sm italic text-muted-foreground">
          {lastTallySyncTime && (
            <span>
              Tally Updated:{" "}
              {formatDistanceToNow(new Date(lastTallySyncTime), {
                addSuffix: true,
              })}
            </span>
          )}
          {lastStockSyncTime && (
            <span>
              Vinculum Synced:{" "}
              {formatDistanceToNow(new Date(lastStockSyncTime), {
                addSuffix: true,
              })}
            </span>
          )}
        </div>
      </div>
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
        <div className="flex flex-col space-y-2">
          <Label>Special View</Label>
          <Select
            onValueChange={(value) => handleFilterChange("special_view", value)}
            value={filterSelections.special_view || "all"}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">None</SelectItem>
              {specialViews.map((view) => (
                <SelectItem key={view.value} value={view.value}>
                  {view.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col space-y-2">
          <Label>Product Type</Label>
          <Select
            onValueChange={(value) => handleFilterChange("product_type", value)}
            value={filterSelections.product_type || "all"}
            disabled={!!filterSelections.special_view}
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
            value={filterSelections.value || "all"}
            disabled={!!filterSelections.special_view}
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
            value={filterSelections.utilization || "all"}
            disabled={!!filterSelections.special_view}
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
        <div className="flex flex-col space-y-2">
          <Label>Collection</Label>
          <Select
            onValueChange={(value) => handleFilterChange("collection_id", value)}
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
            disabled={filterSelections.special_view === "packaging"}
          />
        </div>
        <Button type="submit" disabled={isLoading}>
          Apply Filters
        </Button>
      </form>

      {isLoading && currentData.length === 0 ? (
        <div className="flex justify-center items-center h-64">
          <p>Loading...</p>
        </div>
      ) : currentData.length > 0 ? (
        <>
          <CombinedDashboardTable
            data={currentData}
            onSortChange={handleSortChange}
            sortColumn={sortColumn}
            sortDirection={sortDirection}
            onColumnFilterChange={(field: string, value: any) => {
              const fauxEvent = {
                preventDefault: () => {},
              } as React.FormEvent<HTMLFormElement>;
              setFilterSelections((prev) => {
                const updated = { ...prev, [field]: value };
                setAppliedFilters({
                  ...updated,
                  end_date: format(selectedEndDate, "yyyy-MM-dd"),
                });
                setCurrentPage(1);
                setCachedPages({});
                return updated;
              });
            }}
            vendorSelections={filterSelections.vendor_counts}
            xFactorMax={filterSelections.x_factor_max}
            xFactorMin={filterSelections.x_factor_min}
          />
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
                    onBlur={handleGoToPage}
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
        <div className="flex justify-center items-center h-64 border rounded-md border-dashed">
          <p className="text-muted-foreground font-medium my-4 mx-4">
            No data found for the selected view and filters.
          </p>
        </div>
      )}
    </div>
  );
};

export default withAuth(CombinedDashboardPage, [1, 2, 3, 7]);
