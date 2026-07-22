"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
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

  const fetchPaginatedLists = async () => {
    setIsLoading(true);
    try {
      const data = await PurchaseListService.getPaginatedLists(activeTab, pagination.page, pagination.limit, reviewFilter);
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
      fetchPaginatedLists();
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

  if (isLoading) {
    return (
      <div className="p-6 bg-background min-h-screen">
        <div className="flex justify-between items-center mb-6">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-10 w-32" />
        </div>
        <Skeleton className="h-10 w-full max-w-[500px] mb-6" />
        <div className="rounded-lg shadow border overflow-hidden bg-card p-4 space-y-4">
          <Skeleton className="h-10 w-full" />
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 bg-background min-h-screen text-foreground transition-colors duration-300">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Purchase Lists</h1>
        <Button onClick={() => router.push("/procurement/purchase-list/add")}>
          Create New List
        </Button>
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
          {activeTab === "active" && (
            <div className="flex items-center gap-2">
              <p className="text-sm text-muted-foreground">Filter</p>
              <Select
                value={reviewFilter}
                onValueChange={(val) => {
                  setReviewFilter(val);
                  setPagination(prev => ({ ...prev, page: 1 }));
                }}
              >
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="pending_review">Pending Review</SelectItem>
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
            {lists.length === 0 ? (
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
    </div>
  );
}

export default withAuth(PurchaseListPage, [1, 2, 4, 7, 10]);
