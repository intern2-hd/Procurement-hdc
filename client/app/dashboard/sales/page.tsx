"use client";

import { FormEvent, useEffect, useState, useRef } from "react";
import { format } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import { SalesService, ProductTagsService } from "@/middleware";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { SalesDashboardTable } from "@/components/SalesDashboardTable";
import { MultiSelect } from "@/components/ui/multi-select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { withAuth } from "@/components/auth/withAuth";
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
    if (isLoadingFilters || isInitialMount.current) return;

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
  }, [currentPage, cachedPages, isLoadingFilters]);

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
    <div>
      <div className="flex flex-col md:flex-row md:justify-between md:items-center mb-4 md:mb-6">
        <h1 className="text-xl md:text-2xl font-bold">Sales Dashboard</h1>
        <div className="flex items-center gap-2">
          <Button onClick={() => setUploadDialogOpen(true)}>Upload Sales</Button>
          <UploadFileDialog
            onUpload={handleSalesUpload}
            open={uploadDialogOpen}
            setOpen={setUploadDialogOpen}
            showUploadOptions={false}
          />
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
          <Label>Channels</Label>
          <MultiSelect
            options={channelOptions}
            selected={filterSelections.channels}
            onChange={handleChannelChange}
            placeholder={isLoadingChannels ? "Loading channels..." : "All Channels"}
            className="w-[350px]"
            disabled={isLoadingChannels}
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
          <SalesDashboardTable
            data={currentData}
            endDate={filterSelections.end_date}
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
                    onBlur={handleGoToPage}
                    className="h-8 w-12 text-center"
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
    </div>
  );
};

export default withAuth(SalesDashboardPage, [1, 2, 3, 7]);
