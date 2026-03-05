"use client";

import { useState, useMemo } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertCircle, Search } from "lucide-react";
import { IssueService, UsersService } from "@/middleware";
import { toast } from "sonner";

export default function RaiseIssueDialog() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);

  // New Issue Form State
  const [newIssue, setNewIssue] = useState({
    issue_type: "SYSTEM_BUG",
    reference_type: "SKU",
    reference_id: "",
    description: "",
    priority: "medium",
  });

  const { data: issues = [] } = useQuery({
    queryKey: ["issues"],
    queryFn: () => IssueService.getIssues(),
    enabled: isOpen,
  });

  const [generalSearch, setGeneralSearch] = useState("");

  // --- Data Fetches ---
  const { data: skus = [] } = useQuery({
    queryKey: ["skus"],
    queryFn: () => IssueService.getSkus(),
    enabled: isOpen && newIssue.reference_type === "SKU",
    staleTime: 1000 * 60 * 10,
  });

  const { data: users = [] } = useQuery({
    queryKey: ["all-users"],
    queryFn: () => UsersService.getAllUser(),
    enabled: isOpen && newIssue.reference_type === "USER",
    staleTime: 1000 * 60 * 30,
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ["all-vendors"],
    queryFn: () => UsersService.getAllVendors(),
    enabled: isOpen && newIssue.reference_type === "VENDOR",
    staleTime: 1000 * 60 * 30,
  });

  const currentList = useMemo(() => {
    let base: { id: string; label: string }[] = [];
    if (newIssue.reference_type === "SKU") {
      base = skus
        .filter((s: any) => s.sku)
        .map((s: any) => ({ id: s.sku, label: s.sku }));
    } else if (newIssue.reference_type === "USER") {
      base = users
        .filter((u: any) => u.email)
        .map((u: any) => ({
          id: u.email,
          label: `${u.name || u.email.split("@")[0]} (${u.email})`,
        }));
    } else if (newIssue.reference_type === "VENDOR") {
      base = vendors
        .filter((v: any) => v.email)
        .map((v: any) => ({
          id: v.email,
          label: `${v.name || v.email.split("@")[0]} (${v.email})`,
        }));
    }

    if (!generalSearch) return base.slice(0, 50);
    const s = generalSearch.toLowerCase();
    return base
      .filter((item: any) => item.label.toLowerCase().includes(s))
      .slice(0, 50);
  }, [newIssue.reference_type, skus, users, vendors, generalSearch]);

  const generateSuggestedId = () => {
    const ids = issues
      .map((i: any) => Number(i.id))
      .filter((id: number) => !isNaN(id));
    const nextId = ids.length > 0 ? Math.max(...ids) + 1 : 1001;
    setNewIssue((prev) => ({ ...prev, reference_id: `ALT-${nextId}` }));
  };

  const createIssueMutation = useMutation({
    mutationFn: (data: any) => IssueService.createIssue(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["issue-stats"] });
      toast.success("Issue raised successfully");
      setIsOpen(false);
      setNewIssue({
        issue_type: "SYSTEM_BUG",
        reference_type: "SKU",
        reference_id: "",
        description: "",
        priority: "medium",
      });
      setGeneralSearch("");
    },
    onError: (err: any) =>
      toast.error("Failed to raise issue", { description: err.message }),
  });

  const isSystemType = ["SKU", "USER", "VENDOR"].includes(newIssue.reference_type);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="bg-primary hover:bg-primary/90">
          <AlertCircle className="w-4 h-4 mr-2" />
          Raise Issue
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-primary" />
            Raise New Support Issue
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            General system alert or product tracking
          </p>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Issue Type
              </Label>
              <Select
                value={newIssue.issue_type}
                onValueChange={(v) => setNewIssue({ ...newIssue, issue_type: v })}
              >
                <SelectTrigger className="h-9 font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SYSTEM_BUG">System Bug</SelectItem>
                  <SelectItem value="DATA_MISMATCH">Data Mismatch</SelectItem>
                  <SelectItem value="SLA_BREACH">SLA Breach</SelectItem>
                  <SelectItem value="PRODUCT_ISSUE">Product Issue</SelectItem>
                  <SelectItem value="OTHER">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Priority
              </Label>
              <Select
                value={newIssue.priority}
                onValueChange={(v) => setNewIssue({ ...newIssue, priority: v })}
              >
                <SelectTrigger className="h-9 font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-[11px] font-black uppercase text-muted-foreground">
                Ref Type
              </Label>
              <Select
                value={newIssue.reference_type}
                onValueChange={(v) => {
                  setNewIssue({ ...newIssue, reference_type: v, reference_id: "" });
                  setGeneralSearch("");
                }}
              >
                <SelectTrigger className="h-9 font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SKU">SKU (Product)</SelectItem>
                  <SelectItem value="ORDER">Order No</SelectItem>
                  <SelectItem value="VENDOR">Vendor</SelectItem>
                  <SelectItem value="USER">User Account</SelectItem>
                  <SelectItem value="OTHER">Other / General</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] font-black uppercase text-muted-foreground">
                  Reference ID
                </Label>
                {!isSystemType && (
                  <button
                    type="button"
                    onClick={generateSuggestedId}
                    className="text-[9px] font-black text-primary hover:underline uppercase"
                  >
                    Suggest ID
                  </button>
                )}
              </div>
              {isSystemType ? (
                <Select
                  value={newIssue.reference_id}
                  onValueChange={(v) =>
                    setNewIssue({ ...newIssue, reference_id: v })
                  }
                >
                  <SelectTrigger className="h-9 font-bold">
                    <SelectValue
                      placeholder={`Select ${newIssue.reference_type}...`}
                    />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <div className="px-2 py-1 sticky top-0 bg-popover border-b z-20">
                      <div className="relative">
                        <Search className="absolute left-2 top-2.5 h-3 w-3 text-muted-foreground" />
                        <Input
                          placeholder={`Search ${newIssue.reference_type.toLowerCase()}...`}
                          className="h-8 pl-8 text-xs bg-muted/40"
                          value={generalSearch}
                          autoFocus
                          onChange={(e) => setGeneralSearch(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                        />
                      </div>
                    </div>
                    {currentList.length === 0 ? (
                      <div className="p-3 text-center text-xs text-muted-foreground">
                        No matches found
                      </div>
                    ) : (
                      currentList.map((item: any) => (
                        <SelectItem
                          key={item.id}
                          value={item.id}
                          className="text-xs font-semibold py-2"
                        >
                          {item.label}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              ) : (
                <div className="space-y-1">
                  <Input
                    className="h-9 font-bold"
                    value={newIssue.reference_id}
                    onChange={(e) =>
                      setNewIssue({ ...newIssue, reference_id: e.target.value })
                    }
                    placeholder={
                      newIssue.reference_type === "OTHER"
                        ? "E.g. SYSTEM or ALERT-101"
                        : `Enter ${newIssue.reference_type}...`
                    }
                  />
                  <p className="text-[9px] text-muted-foreground italic">
                    Use a unique Reference ID to create a new ticket, or an existing
                    one to update report count.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-[11px] font-black uppercase text-muted-foreground">
              Description
            </Label>
            <Textarea
              rows={3}
              className="font-medium text-sm p-3 bg-muted/20"
              value={newIssue.description}
              onChange={(e) =>
                setNewIssue({ ...newIssue, description: e.target.value })
              }
              placeholder="Provide details about the issue or bug..."
            />
          </div>

          <div className="p-3 bg-primary/5 rounded-lg border border-primary/10 flex gap-3">
            <AlertCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase text-primary leading-tight">
                Pro Tip: Unique Tracking
              </p>
              <p className="text-[10px] text-muted-foreground leading-relaxed">
                Issues are tracked by Type + ID. If you raise the same issue twice,
                we'll simply increment the "Report Count" instead of creating a
                duplicate.
              </p>
            </div>
          </div>
        </div>
        <DialogFooter className="bg-muted/30 p-4 -m-6 mt-4 rounded-b-lg border-t">
          <Button
            variant="ghost"
            className="font-bold border-2"
            onClick={() => setIsOpen(false)}
          >
            Cancel
          </Button>
          <Button
            className="font-black px-8"
            onClick={() => createIssueMutation.mutate(newIssue)}
            disabled={createIssueMutation.isPending || !newIssue.reference_id}
          >
            {createIssueMutation.isPending ? "Raising..." : "CREATE ALERT"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
