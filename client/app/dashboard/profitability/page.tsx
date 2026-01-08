// File: client/app/dashboard/profitability/page.tsx

"use client";

import { FormEvent, useEffect, useState } from "react";
import { format } from "date-fns";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  XCircle,
  TrendingUp,
  ShieldCheck,
} from "lucide-react";
import { DashboardService, ProductTagsService } from "@/middleware";
import { ProductTag } from "@/middleware/models/product-master/ProductTag";
import { ProfitabilityDashboardTable } from "@/components/ProfitabilityDashboardTable";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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

interface ProfitabilityScorecardData {
  score_percentage: number;
  ticks: number;
  crosses: number;
  total_metrics: number;
}
// interface ReliabilityScorecardData {
//   score_percentage: number;
//   ticks: number;
//   crosses: number;
//   total_products: number;
// }
// --- Hardcoded options ---
const productValues = ["HIGH", "LOW"];
const productUtilizations = ["HIGH", "LOW"];
const xFactorValues = [6, 5, 4, 3, 2, 1];
const PER_PAGE = 30;

// --- Scorecard Component ---
const ProfitabilityScorecardDisplay = ({
  scorecard,
}: {
  scorecard: ProfitabilityScorecardData;
}) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const handleClick = () => setIsFlipped(!isFlipped);

  return (
    <div className="flip-card w-64 h-48 border rounded-md bg-card">
      <div
        className={`flip-card-inner ${isFlipped ? "flipped" : ""}`}
        onClick={handleClick}
      >
        <div className="flip-card-front bg-card rounded-lg flex flex-col justify-center items-center p-4">
          <p className="text-xl font-bold">Profitability Score</p>
          <div className="flex items-center mt-2">
            <TrendingUp className="h-8 w-8 text-green-500" />
            <div className="ml-2">
              <p className="text-2xl font-bold">{scorecard.score_percentage}%</p>
              <p className="text-sm text-muted-foreground">Passing X-Factor</p>
            </div>
          </div>
        </div>
        <div className="flip-card-back bg-card rounded-lg flex flex-col justify-center items-center p-4">
          <div className="flex flex-col space-y-2 text-sm">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>{scorecard.ticks} Products Pass</span>
            </div>
            <div className="flex items-center space-x-2">
              <XCircle className="h-4 w-4 text-destructive" />
              <span>{scorecard.crosses} Products Fail</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
// const ReliabilityScorecardDisplay = ({ scorecard }: { scorecard: ReliabilityScorecardData }) => {
//   const [isFlipped, setIsFlipped] = useState(false);
//   const handleClick = () => setIsFlipped(!isFlipped);
//   return (
//     <div className="flip-card w-64 h-48 border rounded-md bg-card">
//       <div className={`flip-card-inner ${isFlipped ? "flipped" : ""}`} onClick={handleClick}>
//         <div className="flip-card-front bg-card rounded-lg flex flex-col justify-center items-center p-4">
//           <p className="text-xl font-bold">Vendor Reliability</p>
//           <div className="flex items-center mt-2">
//             <ShieldCheck className="h-8 w-8 text-teal-500" />
//             <div className="ml-2">
//               <p className="text-2xl font-bold">{scorecard.score_percentage}%</p>
//               <p className="text-sm text-muted-foreground">Products are Reliable</p>
//             </div>
//           </div>
//         </div>
//         <div className="flip-card-back bg-card rounded-lg flex flex-col justify-center items-center p-4">
//           <div className="flex flex-col space-y-2 text-sm">
//             <div className="flex items-center space-x-2">
//               <CheckCircle2 className="h-4 w-4 text-green-500" />
//               <span>{scorecard.ticks} Reliable (3 Vendors)</span>
//             </div>
//             <div className="flex items-center space-x-2">
//               <XCircle className="h-4 w-4 text-destructive" />
//               <span>{scorecard.crosses} Need Vendors</span>
//             </div>
//           </div>
//         </div>
//       </div>
//     </div>
//   );
// };

// --- Main Dashboard Component ---
const ProfitabilityDashboardPage = () => {
  const [cachedPages, setCachedPages] = useState<{
    [page: number]: { data: any[]; pagination: Pagination };
  }>({});
  const searchTerm = useSearchStore((state) => state.searchTerm);
  const [profitabilityScorecard, setProfitabilityScorecard] =
    useState<ProfitabilityScorecardData | null>(null);
  //   const [reliabilityScorecard, setReliabilityScorecard] = useState<ReliabilityScorecardData | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingFilters, setIsLoadingFilters] = useState(true);
  const [isScorecardLoading, setIsScorecardLoading] = useState(true);
  const [selectedEndDate, setSelectedEndDate] = useState<Date>(new Date());
  const [filterSelections, setFilterSelections] = useState({
    product_type: "finished_goods",
    value: "HIGH",
    utilization: "HIGH",
    owner_name: "",
    collection_id: "",
    x_factor: 4,
  });
  const [appliedFilters, setAppliedFilters] = useState({
    ...filterSelections,
    end_date: format(selectedEndDate, "yyyy-MM-dd"),
  });
  const [productTypes, setProductTypes] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [collections, setCollections] = useState<ProductTag[]>([]);

  const handleFilterChange = (
    field: keyof typeof filterSelections,
    value: string | number,
  ) => {
    const finalValue = value === "all" ? "" : value;
    setFilterSelections((prev) => {
      const newSelections = { ...prev, [field]: finalValue };
      if (field === "owner_name") newSelections.collection_id = "";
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
    };
    // Step 1: ALWAYS check the cache first.
    if (cachedPages[currentPage]) {
      setPagination(cachedPages[currentPage].pagination);
      return;
    }

    // Step 2: If not in cache, fetch data.
    setIsLoading(true);
    DashboardService.getProfitabilityItems(queryParams)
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

    // Step 3: Fetch scorecard ONLY if it's the first page.
    if (currentPage === 1) {
      setIsScorecardLoading(true);
      Promise.all([
        DashboardService.getProfitabilityScorecard(queryParams),
        // DashboardService.getReliabilityScorecard(queryParams), // NEW API call
      ])
        .then(([profitabilityResult]) => {
          setProfitabilityScorecard(profitabilityResult as any);
          // setReliabilityScorecard(reliabilityResult);
        })
        .catch((error) => {
          console.error("Failed to fetch one or more scorecards:", error);
        })
        .finally(() => {
          setIsScorecardLoading(false);
        });
    }
  }, [appliedFilters, currentPage, isLoadingFilters, searchTerm]);

  // useEffect(() => {
  //   const prefetchAdjacentPages = async () => {
  //     const prefetchPage = async (pageToFetch: number) => {
  //       if (!pageToFetch || cachedPages[pageToFetch]) return;
  //       const queryParams = {
  //         ...appliedFilters,
  //         search_term: searchTerm,
  //         per_page: PER_PAGE,
  //         page: pageToFetch,
  //         collection_id: appliedFilters.collection_id
  //           ? Number(appliedFilters.collection_id)
  //           : undefined,
  //       };
  //       try {
  //         const result = await DashboardService.getProfitabilityItems(queryParams);
  //         setCachedPages((prev) => ({
  //           ...prev,
  //           [pageToFetch]: { data: result.data, pagination: result.pagination },
  //         }));
  //       } catch (error) {
  //         console.error(`Failed to prefetch page ${pageToFetch}:`, error);
  //       }
  //     };
  //     if (pagination?.has_next) {
  //       prefetchPage(currentPage + 1);
  //     }
  //     if (pagination?.has_prev) {
  //       prefetchPage(currentPage - 1);
  //     }
  //   };
  //   prefetchAdjacentPages();
  // }, [pagination, currentPage, appliedFilters, searchTerm, cachedPages]);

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
    <div>
      <h1 className="text-2xl font-bold mb-4">Profitability Dashboard</h1>
      <form
        onSubmit={handleApplyFilters}
        className="flex items-end flex-wrap gap-4 mb-4 p-4 border rounded-lg bg-card"
      >
        {/* All filter components remain the same */}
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
          <Label>X-Factor</Label>
          <Select
            onValueChange={(value) =>
              handleFilterChange("x_factor", parseInt(value, 10))
            }
            value={String(filterSelections.x_factor)}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {xFactorValues.map((val) => (
                <SelectItem key={val} value={String(val)}>
                  {val}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" disabled={isLoading || isScorecardLoading}>
          Apply Filters
        </Button>
      </form>
      <div className="flex flex-wrap gap-4 mb-4">
        {isScorecardLoading ? (
          <>
            <Skeleton className="w-64 h-48 rounded-lg" />
          </>
        ) : (
          <>
            {profitabilityScorecard && (
              <ProfitabilityScorecardDisplay scorecard={profitabilityScorecard} />
            )}
            {/* {reliabilityScorecard && <ReliabilityScorecardDisplay scorecard={reliabilityScorecard} />} */}
          </>
        )}
      </div>
      {isLoading && currentData.length === 0 ? (
        <div className="flex justify-center items-center h-64">
          <p>Loading...</p>
        </div>
      ) : currentData.length > 0 ? (
        <>
          <ProfitabilityDashboardTable data={currentData} />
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
                {/* --- THIS IS THE FIX --- */}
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
                {/* --- THIS IS THE FIX --- */}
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

export default withAuth(ProfitabilityDashboardPage, [1, 2, 3, 7]);
