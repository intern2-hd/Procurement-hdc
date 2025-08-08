"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DeleteConfirmationDialog } from "@/components/ui/confirm-delete";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Textarea } from "@/components/ui/textarea";

import { ProductSubCategoriesService } from "@/middleware";
import { ChevronLeft } from "lucide-react";
import useSearchStore from "@/stores/searchStore";

export default function SubcategoriesPage() {
  const { searchTerm } = useSearchStore();
  const validationToken = useStore((state) => state.validationToken);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSubcategory, setEditingSubcategory] = useState<any | null>(null);
  const [subcategoryCode, setSubcategoryCode] = useState("");
  const [subcategoryDescription, setSubcategoryDescription] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [categoryCodeParam, setCategoryCodeParam] = useState<string>("");

  const router = useRouter();

  const isUserValid = async () => {
    setLoading(true);
    const valid = await validationToken();
    if (!valid) {
      router.push("/auth/login");
      return;
    }
    setLoading(false);
  }
  useEffect(() => {
    isUserValid();
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    const code = params.get("code");

    if (id) {
      setCategoryId(Number(id));
    }
    if (code) {
      setCategoryCodeParam(code);
    }
  }, []);

  const loadSubcategories = async () => {
    if (!categoryId) return;
    try {
      const res: any = await ProductSubCategoriesService.postProductSubCategories(
        categoryId
      );
      setSubcategories(res);
    } catch (error) {
      console.error("Failed to fetch subcategories", error);
      toast.error("Failed to fetch subcategories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (categoryId !== null) {
      loadSubcategories();
    }
  }, [categoryId]);

  const openEditDialog = (subcategory: any) => {
    setEditingSubcategory(subcategory);
    setSubcategoryCode(subcategory.code);
    setSubcategoryDescription(subcategory.description || "");
    setDialogOpen(true);
  };

  const handleSaveSubcategory = async () => {
    if (!subcategoryCode.trim() || categoryId === null) {
      toast.error("Subcategory code is required");
      return;
    }

    try {
      if (editingSubcategory) {
        await ProductSubCategoriesService.patchProductCategorySubEdit({
          id: editingSubcategory.id,
          code: subcategoryCode,
          description: subcategoryDescription,
        });
        toast.success("Subcategory updated successfully");
      } else {
        await ProductSubCategoriesService.postProductCategorySubCreate({
          code: subcategoryCode,
          description: subcategoryDescription,
          category_id: categoryId,
        });
        toast.success("Subcategory created successfully");
      }

      setDialogOpen(false);
      setEditingSubcategory(null);
      setSubcategoryCode("");
      setSubcategoryDescription("");
      await loadSubcategories();
    } catch (error) {
      console.error("Failed to save subcategory", error);
      toast.error("Failed to save subcategory");
    }
  };

  const handleDeleteSubcategory = async () => {
    if (!editingSubcategory) return;
    try {
      await ProductSubCategoriesService.deleteProductCategorySubDelete(
        editingSubcategory.id
      );
      toast.success("Subcategory deleted");
      setDialogOpen(false);
      setEditingSubcategory(null);
      await loadSubcategories();
    } catch (error) {
      console.error("Delete failed", error);
      toast.error("Failed to delete subcategory");
    }
  };

  const filteredSubcategories = useMemo(() => {
    if (!searchTerm) return subcategories;
    return subcategories.filter((subcategory) => {
      const code = subcategory.code?.toLowerCase() || "";
      const desc = subcategory.description?.toLowerCase() || "";
      const term = searchTerm.toLowerCase();
      return code.includes(term) || desc.includes(term);
    });
  }, [subcategories, searchTerm]);

  return (
    <div className="min-h-screen flex flex-col">
      <main className="container py-8 flex-1">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => router.back()}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-2xl font-bold">
              Subcategories of {categoryCodeParam}
            </h1>
          </div>
          <Button
            onClick={() => {
              setEditingSubcategory(null);
              setSubcategoryCode("");
              setSubcategoryDescription("");
              setDialogOpen(true);
            }}
          >
            Create SubCategory
          </Button>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {editingSubcategory ? "Edit Subcategory" : "Create New Subcategory"}
              </DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="subcategory-code" className="text-right">
                  Code
                </Label>
                <Input
                  id="subcategory-code"
                  value={subcategoryCode}
                  onChange={(e) => setSubcategoryCode(e.target.value)}
                  className="col-span-3"
                />
              </div>
              <div className="grid grid-cols-4 items-start gap-4">
                <Label
                  htmlFor="subcategory-description"
                  className="text-right pt-2"
                >
                  Description
                </Label>
                <Textarea
                  id="subcategory-description"
                  value={subcategoryDescription}
                  onChange={(e) => setSubcategoryDescription(e.target.value)}
                  className="col-span-3"
                  rows={4}
                />
              </div>
              <div className="flex justify-between mt-4">
                {editingSubcategory && (
                  <DeleteConfirmationDialog
                    open={deleteDialogOpen}
                    onOpenChange={setDeleteDialogOpen}
                    onConfirm={handleDeleteSubcategory}
                    itemName={subcategoryCode}
                    strict={true}
                    confirmPhrase="delete subcategory"
                  />
                )}
                <Button className="ml-auto" onClick={handleSaveSubcategory}>
                  {editingSubcategory ? "Save" : "Create"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No.</TableHead>
                <TableHead>Subcategory Code</TableHead>
                <TableHead>Description</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, index) => (
                  <TableRow key={index}>
                    <TableCell>
                      <Skeleton className="h-4 w-6" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-4 w-32" />
                    </TableCell>
                    <TableCell>
                      <Skeleton className="h-4 w-full max-w-md" />
                    </TableCell>
                  </TableRow>
                ))
              ) : Array.isArray(filteredSubcategories) && filteredSubcategories.length ? (
                filteredSubcategories.map((subcategory, index) => (
                  <TableRow
                    key={subcategory.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => openEditDialog(subcategory)}
                  >
                    <TableCell>{index + 1}</TableCell>
                    <TableCell>{subcategory.code}</TableCell>
                    <TableCell>
                      <div className="max-w-[12rem] sm:max-w-xs md:max-w-sm lg:max-w-md">
                        <span className="line-clamp-2 hover:line-clamp-none transition-all duration-200 whitespace-pre-wrap break-words">
                          {subcategory.description}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={3} className="text-center">
                    No subcategories found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </main>
    </div>
  );
}
