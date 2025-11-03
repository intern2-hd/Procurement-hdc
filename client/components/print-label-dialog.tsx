import {
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ProductCategoriesService, ProductsService } from "@/middleware";
import { useEffect, useState } from "react";
import { Product } from "@/middleware/models/product-master/Product";
import { ProductCategory } from "@/middleware/models/product-master/ProductCategory";
import { PrintLabelService } from "@/middleware/services/product-master/PrintLabelService";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Skeleton } from "./ui/skeleton";

type PrintLabelDialogProps = {
  selectedIds: number[];
  setSelectedIds: React.Dispatch<React.SetStateAction<number[]>>;
  onclose: () => void;
};

export function PrintLabelDialog({
  selectedIds,
  setSelectedIds,
  onclose,
}: PrintLabelDialogProps) {
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allCategories, setAllCategories] = useState<ProductCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchProducts() {
      try {
        const data = await ProductsService.getProductsByIds(selectedIds);
        const categoryData = await ProductCategoriesService.getProductCategories();
        setAllProducts(data || []);
        setAllCategories(categoryData);
        console.log(data);
      } catch (error) {
        console.error("Error fetching products:", error);
      } finally {
        setIsLoading(false);
      }
    }
    fetchProducts();
  }, []);

  const filteredCategories = allProducts.map(
    (product) => allCategories.find((cat) => cat.id == product.category)?.code
  );
  // State to know the value of barcodetypes in each row
  const [barcodeTypes, setBarcodeTypes] = useState<string[]>(
    allProducts.map(() => "general")
  );

  // State to change barcodes when barcodetypes is changed
  const [barcodes, setBarcodes] = useState<string[]>(
    allProducts.map((product) => product.barcode || "")
  );

  // Function when print button is clicked
  const handleGenerateLabel = () => {
    const sku: string[] = [];
    const price: number[] = [];
    const productName: string[] = [];
    const barcode: string[] = [];
    const category: string[] = [];
    const barcodetype: string[] = [];
    const quantity: number[] = [];

    // Loop through the rows and collect values directly from the inputs
    allProducts.forEach((_, index) => {
      const row = document.getElementById(`product-row-${index}`);
      if (row) {
        const inputs = row.getElementsByTagName("input");
        sku.push(inputs[0].value); // SKU
        price.push(parseFloat(inputs[1].value));
        productName.push(inputs[2].value);
        barcode.push(barcodes[index]);
        category.push(inputs[3].value);
        barcodetype.push(barcodeTypes[index]);
        quantity.push(parseInt(inputs[5].value));
      }
    });

    // Check for empty barcode type
    const hasEmptyBarcodeType = barcodetype.some(
      (type) => !type || type.trim() === ""
    );
    if (hasEmptyBarcodeType) {
      toast.error("Barcode Type is required");
      return;
    }

    // Call PrintLabelService with the collected data
    PrintLabelService.generateLabel({
      sku,
      price,
      productName,
      barcode,
      category,
      barcodetype,
      quantity,
    })
      .then((response) => {
        const success = PrintLabelService.openPdf(response);

        if (!success) {
          console.error("Failed to process PDF response:", response);
        }

        onclose();
        setSelectedIds([]);
      })
      .catch((error) => {
        console.error("Error generating label", error);
      });
  };

  return (
    <>
      <DialogHeader className="px-6 pt-6">
      <DialogTitle>Print Labels</DialogTitle>
      <DialogDescription></DialogDescription>
    </DialogHeader>

      <div className="px-6 py-4">
        <Table className="w-full border border-gray-200 rounded-lg">
        <TableHeader>
          <TableRow>
            <TableHead className="font-bold text-m">SKU</TableHead>
            <TableHead className="font-bold text-m">Price</TableHead>
            <TableHead className="font-bold text-m">Product Name</TableHead>
            <TableHead className="font-bold text-m">Category</TableHead>
            <TableHead className="font-bold text-m">Barcode Type</TableHead>
            <TableHead className="font-bold text-m">Barcode</TableHead>
            <TableHead className="font-bold text-m">Quantity</TableHead>
          </TableRow>
        </TableHeader>
          <TableBody className="m-4">
            {isLoading ? (
              // Render skeleton loader when loading
              <>
                <TableRow>
                  <TableCell colSpan={7} className="text-center">
                    <Skeleton className="h-8 w-50 mx-auto" />
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell colSpan={7} className="text-center">
                    <Skeleton className="h-8 w-50 mx-auto" />
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell colSpan={7} className="text-center">
                    <Skeleton className="h-8 w-50 mx-auto" />
                  </TableCell>
                </TableRow>
              </>
            ) : (
              // Render the actual table rows when not loading
              allProducts.map((product, index) => (
                <TableRow key={index} id={`product-row-${index}`}>
                  <TableCell>
                    <Input type="text" defaultValue={product.sku} />
                  </TableCell>
                  <TableCell>
                    <Input type="number" defaultValue={product.mrp} />
                  </TableCell>
                  <TableCell>
                    {(() => {
                      let productName = product.name;
                      if (
                        !productName?.toLowerCase().includes("hdc") &&
                        !productName?.toLowerCase().includes("hair drama")
                      ) {
                        productName = "Hair Drama Co. " + productName;
                      }
                      return <Input type="text" defaultValue={productName} />;
                    })()}
                  </TableCell>
                  <TableCell>
                    <Input type="text" defaultValue={filteredCategories[index]} />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={barcodeTypes[index]}
                      onValueChange={(value) => {
                        const updated = [...barcodeTypes];
                        updated[index] = value;
                        setBarcodeTypes(updated);

                        // Changing Barcode on changing barcode type
                        const updatedBarcodes = [...barcodes];
                        if (value === "amazon" || value === "FBA_UAE") {
                          updatedBarcodes[index] = allProducts[index].fnsku || "";
                        } else {
                          updatedBarcodes[index] = allProducts[index].barcode || "";
                        }
                        setBarcodes(updatedBarcodes);
                      }}
                    >
                      <SelectTrigger className="w-[180px]">
                        <SelectValue placeholder="Barcode Type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="general">General</SelectItem>
                        <SelectItem value="amazon">Amazon</SelectItem>
                        <SelectItem value="inventory">Inventory</SelectItem>
                        <SelectItem value="FBA_UAE">FBA - UAE</SelectItem>

                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="text"
                      maxLength={13}
                      value={barcodes[index] ?? ""}
                      onChange={(e) => {
                        const input = e.target.value;
                        const cleaned = input
                          .replace(/[^a-zA-Z0-9]/g, "")
                          .slice(0, 13);

                        const updatedBarcodes = [...barcodes];
                        updatedBarcodes[index] = cleaned;
                        setBarcodes(updatedBarcodes);
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <Input type="number" defaultValue={1} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <DialogFooter className="px-6 pb-6">
      <Button onClick={handleGenerateLabel}>Submit</Button>
    </DialogFooter>
    </>
  );
}
