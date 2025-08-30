"use client";

import { useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { MultiSelect } from "@/components/ui/multi-select";
import { Button } from "@/components/ui/button";
import ImageBombingCarouselDialog from "./ui/ImageBombingCarouselDialog";
import { Label } from "@/components/ui/label";
import { FaSpinner } from "react-icons/fa";


import { ProductBombingSku } from "@/middleware/services/product-master/ProductBomingService";

interface BOMFormProps {
  bomingSkus: ProductBombingSku[];
  bombingFormState: {
    bombingData: {
      sku: string;
      unit_of_measure: string;
      quantity: number;
      image_url: string;
    }[];
    selectedSkus?: string[];
    unitOfMeasure?: string;
  };
  handleBombingFormChange: (field: string, value: any) => void;
  isLoadingSkus?: boolean;
  bombingMessage?: { type: string; text: string };
}

export default function BOMForm({
  bomingSkus,
  bombingFormState,
  handleBombingFormChange,
  isLoadingSkus,
  bombingMessage,
}: BOMFormProps) {
  const [isCarouselOpen, setIsCarouselOpen] = useState(false);
  const [carouselImages, setCarouselImages] = useState<string[]>([]);

  // Open image carousel
  const handleOpenCarousel = (imageUrlsString: string) => {
    const urls = imageUrlsString.split(",").map((url) => url.trim());
    setCarouselImages(urls);
    setIsCarouselOpen(true);
  };

  // Handle MultiSelect SKU change with table update
  const handleSkuBombingChangeWithTable = (selectedItems: any) => {
    const currentSelectedSkus = selectedItems.map((item: any) => item.value);

    // Keep only SKUs still selected
    const newBombingData = (bombingFormState.bombingData || []).filter((item) =>
      currentSelectedSkus.includes(item.sku)
    );

    // Add any new SKUs
    currentSelectedSkus.forEach((sku: any) => {
      if (!newBombingData.find((item) => item.sku === sku)) {
        const selectedSkuData = bomingSkus.find((item) => item.sku === sku);
        if (selectedSkuData) {
          newBombingData.push({
            sku: sku,
            unit_of_measure: selectedSkuData.unit_of_measure,
            quantity: 0,
            image_url: selectedSkuData.image_url,
          });
        }
      }
    });

    handleBombingFormChange("bombingData", newBombingData);
    handleBombingFormChange("selectedSkus", currentSelectedSkus);
  };

  // Handle per-SKU quantity change
  const handleQuantityChange = (skuToUpdate: string, newQuantity: number) => {
    const updatedBombingData = bombingFormState.bombingData.map((item) =>
      item.sku === skuToUpdate ? { ...item, quantity: Number(newQuantity) } : item
    );
    handleBombingFormChange("bombingData", updatedBombingData);
  };

  return (
    <div className="space-y-4 pt-4 border-t mt-4 px-4 md:px-6">
      <h3 className="text-lg font-semibold">Product Boming Selection</h3>
      

      {/* SKU MultiSelect */}
      <div className="space-y-2">
        <Label htmlFor="bombingSkus">SKUs</Label>
        {isLoadingSkus ? (
          <div className="w-full flex items-center justify-center p-4 bg-gray-100 rounded-md">
            <FaSpinner className="animate-spin text-gray-500 mr-2" />
            <span className="text-gray-500">Loading SKUs...</span>
          </div>
        ) : (
          <MultiSelect
            options={(bomingSkus ?? []).map((item) => ({
              value: item.sku,
              label: item.sku,
            }))}
            selected={(bombingFormState?.bombingData ?? []).map((item) => ({
              value: item.sku,
              label: item.sku,
            }))}
            onChange={handleSkuBombingChangeWithTable}
            placeholder="Select SKUs..."
          />
        )}
      </div>

      {/* Table */}
      {bombingFormState?.bombingData?.length > 0 && (
        <div className="space-y-2">
          <h4 className="font-medium">Selected SKUs</h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>SKU</TableHead>
                <TableHead>Unit of Measure</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Images</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bombingFormState.bombingData.map((item) => (
                <TableRow key={item.sku}>
                  <TableCell>{item.sku}</TableCell>
                  <TableCell>{item.unit_of_measure}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      value={item.quantity}
                      onChange={(e) =>
                        handleQuantityChange(item.sku, Number(e.target.value))
                      }
                      className="w-24"
                    />
                  </TableCell>
                  <TableCell>
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.sku}
                        className="w-12 h-12 object-cover cursor-pointer rounded-md"
                        onClick={() => handleOpenCarousel(item.image_url)}
                        onError={(e) => {
                          e.currentTarget.src =
                            "https://placehold.co/48x48/e2e8f0/7b7b7b?text=N/A";
                        }}
                      />
                    ) : (
                      <div className="w-12 h-12 bg-gray-200 flex items-center justify-center rounded-md text-xs text-gray-500">
                        N/A
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ImageBombingCarouselDialog
        open={isCarouselOpen}
        onOpenChange={setIsCarouselOpen}
        images={carouselImages}
      />
    </div>
  );
}
