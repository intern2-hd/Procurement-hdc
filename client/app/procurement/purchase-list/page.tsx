"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PurchaseListService } from "@/middleware";
import useStore from "@/stores/authStore";
import { withAuth } from "@/components/auth/withAuth";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatCustomDate, formatDateOnly } from "@/lib/utils";
import { Loader2, Share2, Eye, ShoppingBasket, AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

function PurchaseListPage() {
  const router = useRouter();
  const [lists, setLists] = useState<any[]>([]);
  const [processingListId, setProcessingListId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("pending");
  const userId = useStore((state) => state.user?.id);
  const canApprove = [11, 203].includes(userId || 0);

  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 0 });
  const [tabCounts, setTabCounts] = useState({ pending: 0, active: 0, closed: 0 });
  const [reviewFilter, setReviewFilter] = useState("all");
  const [overdueListWarning, setOverdueListWarning] = useState<any | null>(null);
  const [canCreate, setCanCreate] = useState<boolean>(false);
  const [blockingLists, setBlockingLists] = useState<any[]>([]);

  const cacheRef = useRef<Record<string, any>>({});

  // Separate lightweight call — only fetches 4 cols from DB
  const fetchCanCreate = async () => {
    try {
      const res = await PurchaseListService.canCreateList();
      setCanCreate(res.can_create);
      setBlockingLists(res.blocking_lists);
    } catch {
      // Fail open — don't block the user if the check itself fails
      setCanCreate(true);
    }
  };

  const fetchPaginatedLists = async (force: boolean = false) => {
    const cacheKey = `${activeTab}-${pagination.page}-${pagination.limit}-${reviewFilter}`;
    
    if (!force && cacheRef.current[cacheKey]) {
      const data = cacheRef.current[cacheKey];
      setLists(data.lists);
      setPagination(data.pagination);
      setTabCounts(data.tabCounts);
      return;
    }

    setIsLoading(true);
    try {
      const data = await PurchaseListService.getPaginatedLists(activeTab, pagination.page, pagination.limit, reviewFilter);
      cacheRef.current[cacheKey] = data;
      setLists(data.lists);
      setPagination(data.pagination);
      setTabCounts(data.tabCounts);
    } catch (error) {
      console.error(error);
      toast.error("Failed to fetch purchase lists");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPaginatedLists();
  }, [activeTab, pagination.page, pagination.limit, reviewFilter]);

  // Fetch the can-create flag once on mount and whenever window regains focus
  // (covers: user extends deadline or closes/approves list on the detail page)
  useEffect(() => {
    fetchCanCreate();
    const handleFocus = () => fetchCanCreate();
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, []);

  // Reset page when tab changes
  const handleTabChange = (val: string) => {
    setActiveTab(val);
    setPagination(prev => ({ ...prev, page: 1 }));
    setReviewFilter("all");
  };

  const handleApprove = async (id: number) => {
    setProcessingListId(id);
    try {
      await PurchaseListService.approveList(id);
      toast.success("List approved successfully");
      cacheRef.current = {}; // Clear cache on mutation
      fetchPaginatedLists(true);
      fetchCanCreate(); // Refresh can-create status
    } catch (error) {
      toast.error("Failed to approve list");
    } finally {
      setProcessingListId(null);
    }
  };

  const handleGoShopping = async (id: number) => {
    const toastId = toast.loading("Opening shopping view...");
    try {
      const res = await PurchaseListService.generateToken(id);
      router.push(`/shop/${res.token}`);
      toast.dismiss(toastId);
    } catch (error) {
      toast.error("Failed to access shopping view", { id: toastId });
    }
  };

  const handleGenerateToken = async (id: number) => {
    try {
      const res = await PurchaseListService.generateToken(id);
      const shareUrl = `${window.location.origin}/shop/${res.token}`;
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Sharing link copied to clipboard!");
    } catch (error) {
      toast.error("Failed to generate sharing link");
    }
  };

  const handleCreateNewList = () => {
    if (!canCreate) {
      setOverdueListWarning(true);
      return;
    }
    router.push("/procurement/purchase-list/add");
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return (
          <Badge
            variant="outline"
            className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20"
          >
            Pending
          </Badge>
        );
      case "APPROVED":
        return (
          <Badge
            variant="outline"
            className="bg-blue-500/10 text-blue-600 border-blue-500/20"
          >
            Approved
          </Badge>
        );
      case "SHOPPING":
        return (
          <Badge
            variant="outline"
            className="bg-purple-500/10 text-purple-600 border-purple-500/20"
          >
            Shopping
          </Badge>
        );
      case "COMPLETED":
        return (
          <Badge
            variant="outline"
            className="bg-green-500/10 text-green-600 border-green-500/20"
          >
            Completed
          </Badge>
        );
      default:
        return <Badge>{status}</Badge>;
    }
  };

  return (
    <div className="p-6 bg-background min-h-screen text-foreground transition-colors duration-300">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Purchase Lists</h1>
        <div onClick={handleCreateNewList} className="inline-block">
          <Button 
            className={
              !canCreate
              ? "opacity-50 cursor-not-allowed pointer-events-none" 
              : ""
            }
          >
            Create New List
          </Button>
        </div>
      </div>

      <div className="flex justify-between items-center mb-6">
        <Tabs
          defaultValue="pending"
          className="w-full"
          onValueChange={handleTabChange}
          value={activeTab}
        >
          <TabsList className="grid w-full grid-cols-3 max-w-[500px]">
            <TabsTrigger value="pending">Pending ({tabCounts.pending})</TabsTrigger>
            <TabsTrigger value="active">Active ({tabCounts.active})</TabsTrigger>
            <TabsTrigger value="closed">Closed ({tabCounts.closed})</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-4 shrink-0">
          {(activeTab === "active" || activeTab === "pending") && (
            <div className="flex items-center gap-2">
              <p className="text-sm text-muted-foreground">Filter</p>
              <Select
                value={reviewFilter}
                onValueChange={(val) => {
                  setReviewFilter(val);
                  setPagination(prev => ({ ...prev, page: 1 }));
                }}
              >
                <SelectTrigger className="w-[240px]">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  {activeTab === "active" && (
                    <SelectItem value="pending_review">Pending Review</SelectItem>
                  )}
                  <SelectItem value="overdue">Overdue</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex items-center gap-2">
          <p className="text-sm text-muted-foreground">Rows per page</p>
          <Select
            value={pagination.limit.toString()}
            onValueChange={(val) => setPagination(prev => ({ ...prev, limit: Number(val), page: 1 }))}
          >
            <SelectTrigger className="w-[80px]">
              <SelectValue placeholder="10" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10</SelectItem>
              <SelectItem value="20">20</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>

    <div className="rounded-lg shadow border overflow-hidden bg-card text-card-foreground">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-[100px]">Actions</TableHead>
              <TableHead>ID</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Deadline</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created At</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: Math.min(pagination.limit || 5, 10) }).map((_, idx) => (
                <TableRow key={`skeleton-${idx}`}>
                  <TableCell colSpan={8} className="py-4">
                    <Skeleton className="h-10 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : lists.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="text-center py-10 text-muted-foreground"
                >
                  No {activeTab} purchase lists found.
                </TableCell>
              </TableRow>
            ) : (
              lists.map((list) => (
                <TableRow
                  key={list.id}
                  className="hover:bg-muted/50 transition-colors"
                >
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="View Details"
                        onClick={() =>
                          router.push(`/procurement/purchase-list/${list.id}`)
                        }
                        className="h-8 w-8 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>

                      {list.status !== "PENDING" && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Go Shopping"
                            onClick={() => handleGoShopping(list.id)}
                            className="h-8 w-8 text-purple-600 hover:text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-900/20"
                          >
                            <ShoppingBasket className="h-4 w-4" />
                          </Button>
                          {canApprove && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Copy Share Link"
                              onClick={() => handleGenerateToken(list.id)}
                              className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                            >
                              <Share2 className="h-4 w-4" />
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-medium whitespace-nowrap">
                    {list.id}
                  </TableCell>
                  <TableCell className="font-semibold text-indigo-600 dark:text-indigo-400">
                    <div className="flex items-center gap-2">
                      {activeTab === "active" && list.has_pending_reviews && (
                        <div title="Review Pending" className="relative flex h-3 w-3">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
                        </div>
                      )}
                      {list.title || "N/A"}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap italic text-muted-foreground">
                    {list.creator_name}
                  </TableCell>
                  <TableCell>{list.location_name}</TableCell>
                  <TableCell>
                    {list.deadline ? (
                      <span
                        className={
                          new Date(list.deadline) < new Date() &&
                          list.status !== "COMPLETED"
                            ? "text-red-500 font-bold"
                            : ""
                        }
                      >
                        {formatDateOnly(list.deadline)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground italic">N/A</span>
                    )}
                  </TableCell>
                  <TableCell>{getStatusBadge(list.status)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatCustomDate(list.created_at)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      
      {/* Pagination Controls */}
      <div className="flex items-center justify-end mt-6">
        
        <div className="flex items-center gap-4">
          <p className="text-sm text-muted-foreground">
            Page {pagination.page} of {Math.max(1, pagination.pages)} ({pagination.total} total)
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPagination(prev => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
              disabled={pagination.page <= 1}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPagination(prev => ({ ...prev, page: Math.min(prev.pages, prev.page + 1) }))}
              disabled={pagination.page >= pagination.pages}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={!!overdueListWarning} onOpenChange={(open) => !open && setOverdueListWarning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-600 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Action Blocked
            </DialogTitle>
            <div className="text-base pt-4 text-foreground text-left">
              <p className="text-sm text-muted-foreground mb-2">You cannot create a new list right now. Either approve/close the list or extend the deadline.</p>
              <ul className="list-disc pl-5 mt-2 mb-4 space-y-1">
                {blockingLists.map((list: any) => (
                  <li key={list.id}>
                    <Link href={`/procurement/purchase-list/${list.id}`} className="text-blue-600 hover:underline font-semibold">
                      {list.title || `List #${list.id}`}
                    </Link>
                    <span className="text-muted-foreground text-xs ml-2">(Deadline: {list.deadline})</span>
                  </li>
                ))}
              </ul>
            </div>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOverdueListWarning(null)}>Understood</Button>
            <Button onClick={() => {
              // If there are any blocking lists still in PENDING status, go there first
              const hasPendingOverdue = blockingLists.some(l => l.status === "Pending");
              if (hasPendingOverdue) {
                setActiveTab("pending");
              } else {
                setActiveTab("active");
              }
              setReviewFilter("overdue");
              setPagination(prev => ({ ...prev, page: 1 }));
              setOverdueListWarning(null);
            }}>
              View Lists
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default withAuth(PurchaseListPage, [1, 2, 4, 7, 10]);
