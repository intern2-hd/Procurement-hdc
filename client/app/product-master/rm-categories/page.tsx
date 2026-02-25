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

export default function RawMaterialCategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // ────────────────────────── Dialog state ──────────────────────────
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [categoryCode, setCategoryCode] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // ───────────────────────────────────────────────────────────────────

  const router = useRouter();
  const validationToken = useStore((state) => state.validationToken);
  const searchTerm = useSearchStore((state) => state.searchTerm);

  const loadRawMaterialCategories = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    try {
      // Calling the NEW RM List Service
      const res: any = await ProductCategoriesService.getRawMaterialCategories();
      setCategories(res || []);
    } catch (error) {
      console.error("Failed to fetch RM categories", error);
      toast.error("Failed to fetch Raw Material categories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRawMaterialCategories();
  }, []);

  const openEditDialog = (category: any) => {
    setEditingCategory(category);
    setCategoryCode(category.code);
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
        // Calling the NEW RM Edit Service
        await ProductCategoriesService.patchRawMaterialCategoryEdit(
          editingCategory.id,
          categoryCode,
          categoryDescription,
        );
        toast.success("RM Category updated successfully");
      } else {
        // Calling the NEW RM Create Service
        await ProductCategoriesService.postRawMaterialCategoryCreate({
          code: categoryCode,
          description: categoryDescription,
        });
        toast.success("RM Category created successfully");
      }

      setDialogOpen(false);
      setEditingCategory(null);
      setCategoryCode("");
      setCategoryDescription("");
      await loadRawMaterialCategories();
    } catch (error) {
      console.error("Failed to save RM category", error);
      toast.error("Failed to save RM category");
    }
  };

  // ────────────────────────── Filtering ──────────────────────────────
  const filteredCategories = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return categories;
    return categories.filter((cat) => cat.code?.toLowerCase().includes(term));
  }, [categories, searchTerm]);

  const columns: ColumnDef<any>[] = [
    { accessorKey: "id", header: "No." },
    { accessorKey: "code", header: "RM Category Code" },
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
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold">Raw Material Categories</h1>
          <Button
            onClick={() => {
              setEditingCategory(null);
              setCategoryCode("");
              setCategoryDescription("");
              setDialogOpen(true);
            }}
          >
            Create RM Category
          </Button>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingCategory ? "Edit RM Category" : "Create New RM Category"}
              </DialogTitle>
            </DialogHeader>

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

              <div className="mt-4 flex justify-end gap-2">
                <Button size="sm" onClick={handleSaveCategory}>
                  Save
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {loading ? (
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
        ) : (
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
                      className="hover:bg-muted/50 cursor-pointer"
                      onClick={() =>
                        router.push(
                          `/product-master/raw-materials?category_id=${row.original.id}&category_code=${row.original.code}`,
                        )
                      }
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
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
        )}
      </main>
    </div>
  );
}
