"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import useSearchStore from "@/stores/searchStore";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { DeleteConfirmationDialog } from "@/components/ui/confirm-delete";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ProductCategoriesService } from "@/middleware";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function CategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>("All");

  // ────────────────────────── Dialog state ──────────────────────────
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [categoryCode, setCategoryCode] = useState("");
  const [categoryType, setCategoryType] = useState("finished_goods");
  const [threeLetterCode, setThreeLetterCode] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // ───────────────────────────────────────────────────────────────────

  const router = useRouter();
  const validationToken = useStore((state) => state.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  const loadCategories = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    try {
      const res: any = await ProductCategoriesService.getProductCategories();
      setCategories(res);
    } catch (error) {
      console.error("Failed to fetch categories", error);
      toast.error("Failed to fetch categories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const openEditDialog = (category: any) => {
    setEditingCategory(category);
    setCategoryCode(category.code);
    setCategoryType(category.type || "finished_goods");
    setThreeLetterCode(category.three_letter_code || "");
    setCategoryDescription(category.description || "");
    setDialogOpen(true);
  };

  const handleSaveCategory = async () => {
    if (!categoryCode.trim()) {
      toast.error("Category code is required");
      return;
    }
    try {
      if (editingCategory) {
        await ProductCategoriesService.patchProductCategoryEdit(
          editingCategory.id,
          categoryCode,
          categoryDescription,
          threeLetterCode,
          categoryType,
        );
        toast.success("Category updated successfully");
      } else {
        await ProductCategoriesService.postProductCategoryCreate({
          code: categoryCode,
          type: categoryType,
          description: categoryDescription,
          three_letter_code: threeLetterCode,
        });
        toast.success("Category created successfully");
      }

      setDialogOpen(false);
      setEditingCategory(null);
      setCategoryCode("");
      setCategoryType("finished_goods");
      setThreeLetterCode("");
      setCategoryDescription("");
      await loadCategories();
    } catch (error) {
      console.error("Failed to save category", error);
      toast.error("Failed to save category");
    }
  };

  const handleDeleteCategory = async () => {
    if (!editingCategory) return;
    try {
      await ProductCategoriesService.deleteProductCategoryDelete(
        editingCategory.id,
      );
      toast.success("Category deleted");
      setDialogOpen(false);
      setEditingCategory(null);
      await loadCategories();
    } catch (error: any) {
      if (error.status === 403) {
        toast.error(
          "Failed: This category has subcategories, delete them before deleting the category",
        );
      } else {
        toast.error(`${error}`);
      }
    }
  };

  // ────────────────────────── Filtering ──────────────────────────────
  const filteredCategories = useMemo(() => {
    let filtered = categories;
    if (filterType !== "All") {
      filtered = filtered.filter((cat) => cat.type === filterType);
    }
    const term = searchTerm.trim().toLowerCase();
    if (term) {
      filtered = filtered.filter((cat) => cat.code?.toLowerCase().includes(term));
    }
    return filtered;
  }, [categories, searchTerm, filterType]);
  // ───────────────────────────────────────────────────────────────────

  const columns: ColumnDef<any>[] = [
    { accessorKey: "id", header: "No.", cell: ({ row }) => row.getValue("id") },
    { accessorKey: "code", header: "Category Code" },
    { accessorKey: "type", header: "Category Type" },
    { accessorKey: "three_letter_code", header: "3-Letter Code" },
    {
      accessorKey: "description",
      header: "Description",
      cell: ({ row }) => (
        <div className="max-w-[12rem] sm:max-w-xs md:max-w-sm lg:max-w-md">
          <span className="line-clamp-2 hover:line-clamp-none whitespace-pre-wrap break-words transition-all duration-200">
            {row.getValue("description")}
          </span>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <Button
          variant="outline"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            openEditDialog(row.original);
          }}
        >
          Edit
        </Button>
      ),
    },
  ];

  const table = useReactTable({
    data: filteredCategories,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="flex min-h-screen flex-col">
      <main className="container flex-1 py-8">
        {/* ───────── Heading & Create ───────── */}
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold">Product Categories</h1>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Filter by Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All Types</SelectItem>
                <SelectItem value="finished_goods">Finished Goods</SelectItem>
                <SelectItem value="packaging">Packaging</SelectItem>
                <SelectItem value="semi_finished">Semi Finished(WIP)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={() => {
              setEditingCategory(null);
              setCategoryCode("");
              setCategoryType("finished_goods");
              setThreeLetterCode("");
              setCategoryDescription("");
              setDialogOpen(true);
            }}
          >
            Create Category
          </Button>
        </div>

        {/* ─────────────── Dialog ─────────────── */}
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent aria-describedby="">
            <DialogHeader>
              <DialogTitle>
                {editingCategory ? "Edit Category" : "Create New Category"}
              </DialogTitle>
            </DialogHeader>

            {/* ───── Form fields ───── */}
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="category-code" className="text-right">
                  Code
                </Label>
                <Input
                  id="category-code"
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  className="col-span-3"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="category-type" className="text-right">
                  Type
                </Label>
                <Select value={categoryType} onValueChange={setCategoryType}>
                  <SelectTrigger className="col-span-3">
                    <SelectValue placeholder="Select Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="finished_goods">Finished Goods</SelectItem>
                    <SelectItem value="packaging">Packaging</SelectItem>
                    <SelectItem value="semi_finished">
                      Semi Finished(WIP)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="three-letter-code" className="text-right">
                  3-Letter Code
                </Label>
                <Input
                  id="three-letter-code"
                  value={threeLetterCode}
                  onChange={(e) => setThreeLetterCode(e.target.value)}
                  maxLength={10}
                  className="col-span-3"
                />
              </div>
              <div className="grid grid-cols-4 items-start gap-4">
                <Label htmlFor="category-description" className="mt-2 text-right">
                  Description
                </Label>
                <Textarea
                  id="category-description"
                  value={categoryDescription}
                  onChange={(e) => setCategoryDescription(e.target.value)}
                  className="col-span-3"
                  rows={4}
                />
              </div>

              {/* ───── Actions row ───── */}
              <div className="mt-4 flex justify-end gap-2">
                {editingCategory && (
                  <DeleteConfirmationDialog
                    open={deleteDialogOpen}
                    onOpenChange={setDeleteDialogOpen}
                    onConfirm={handleDeleteCategory}
                    itemName={editingCategory.code}
                    strict
                    confirmPhrase="delete category permanently"
                  />
                )}

                {/* SAVE BUTTON */}
                <Button size="sm" onClick={handleSaveCategory}>
                  Save
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
        {/* ───────────── End dialog ───────────── */}

        {/* ───────────── Table / Loading ───────────── */}
        {loading ? (
          // Skeleton state
          <div className="space-y-2">
            <Skeleton className="h-10 w-1/3" />
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <Skeleton className="h-4 w-20" />
                    </TableHead>
                    <TableHead>
                      <Skeleton className="h-4 w-32" />
                    </TableHead>
                    <TableHead>
                      <Skeleton className="h-4 w-40" />
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        <Skeleton className="h-4 w-10" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-4 w-28" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-4 w-36" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : filteredCategories.length ? (
          // Data table
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((header) => (
                      <TableHead key={header.id}>
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.length ? (
                  table.getRowModel().rows.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() =>
                        router.push(
                          `/product-master/subcategories/?code=${row.original.code}&id=${row.original.id}`,
                        )
                      }
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell!,
                            cell.getContext(),
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="text-center">
                      No categories found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        ) : (
          // Empty state
          <div className="rounded-md border p-4 text-center text-muted-foreground">
            No categories found.
          </div>
        )}
      </main>
    </div>
  );
}
