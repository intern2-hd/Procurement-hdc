import { useState, useMemo } from "react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import { Button } from "@/components/ui/button";

import { Badge } from "@/components/ui/badge";

import { Loader2 } from "lucide-react";

import { ProductBomingService } from "@/middleware/services/product-master/ProductBomingService";

interface BomSelectionDialogProps {
  bomingSkus: any[];
  bombingFormState: any[];
  handleBombingFormChange: (
    updatedData: any[],
  ) => void;
  isLoadingSkus: boolean;
  bombingMessage: string;
  onClose: () => void;
}

export default function JobBomSelectionDialog({
  bomingSkus,
  bombingFormState,
  handleBombingFormChange,
  isLoadingSkus,
  bombingMessage,
  onClose,
}: BomSelectionDialogProps) {

  // =========================================
  // SKU LOOKUP
  // =========================================

  const skuLookup = useMemo(() => {

    return bomingSkus.reduce(
      (
        acc: Record<string, any>,
        sku: any,
      ) => {

        acc[sku.sku] = sku;

        return acc;

      },
      {},
    );

  }, [bomingSkus]);

  // =========================================
  // STATES
  // =========================================

  const [selectedSku, setSelectedSku] =
    useState("");

  const [
    selectedQuantity,
    setSelectedQuantity,
  ] = useState<number>(0);

  const [isOpen, setIsOpen] =
    useState(true);

  const [existingBom, setExistingBom] =
    useState<any[]>([]);

  const [loadingBom, setLoadingBom] =
    useState(false);

  const [hasApprovedBom, setHasApprovedBom] =
    useState(false);

  // =========================================
  // LOAD BOM
  // =========================================

  const handleSkuChange = async (
    sku: string,
  ) => {

    setSelectedSku(sku);

    setExistingBom([]);

    setHasApprovedBom(false);

    const skuData = skuLookup[sku];

    if (!skuData?.id) return;

    try {

      setLoadingBom(true);

      const response =
        await ProductBomingService.getNewBomingByProductId(
          skuData.id,
        );

      console.log(
        "Loaded BOM",
        response,
      );

      if (
        response &&
        response.length > 0
      ) {

        setExistingBom(response);

        const approved =
          response.some(
            (x: any) =>
              x.is_bom_approved,
          );

        setHasApprovedBom(
          approved,
        );

      } else {

        setExistingBom([]);

        setHasApprovedBom(false);
      }

    } catch (error) {

      console.error(
        "Failed to load BOM",
        error,
      );

      setExistingBom([]);

      setHasApprovedBom(false);

    } finally {

      setLoadingBom(false);
    }
  };

  // =========================================
  // ADD MANUAL BOM ITEM
  // =========================================

  const handleAdd = () => {

    if (
      !selectedSku ||
      selectedQuantity <= 0
    ) {
      return;
    }

    const skuData =
      skuLookup[selectedSku];

    const exists =
      bombingFormState.find(
        (x) =>
          x.sku === selectedSku,
      );

    if (exists) {
      return;
    }

    const newBomItem = {

      sku: selectedSku,

      unit_of_measure:
        skuData.unit_of_measure,

      quantity: selectedQuantity,

      level: 1,

      image_url:
        skuData.image_url ??
        null,
    };

    handleBombingFormChange([
      ...bombingFormState,
      newBomItem,
    ]);

    setSelectedQuantity(0);
  };

  // =========================================
  // USE EXISTING BOM
  // =========================================

  const handleUseExistingBom =
    () => {

      const merged = [
        ...bombingFormState,
      ];

      existingBom.forEach(
        (row) => {

          const exists =
            merged.find(
              (x) =>
                x.sku ===
                row.sku,
            );

          if (!exists) {

            merged.push({
              sku: row.sku,

              unit_of_measure:
                row.unit_of_measure,

              quantity:
                row.quantity,

              level:
                row.level ?? 1,

              image_url:
                row.image_url ??
                null,
            });
          }
        },
      );

      handleBombingFormChange(
        merged,
      );
    };

  // =========================================
  // REMOVE ROW
  // =========================================

  const handleRemoveRow = (
    sku: string,
  ) => {

    const updated =
      bombingFormState.filter(
        (x) => x.sku !== sku,
      );

    handleBombingFormChange(
      updated,
    );
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {

        setIsOpen(open);

        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-5xl">

        {/* HEADER */}

        <DialogHeader>

          <DialogTitle>
            BOM Selection
          </DialogTitle>

        </DialogHeader>

        {/* MAIN */}

        <div className="space-y-6">

          {/* SKU SELECT */}

          <div className="space-y-2">

            <label className="text-sm font-medium">
              Select SKU
            </label>

            <select
              className="w-full p-2 border rounded-md"
              value={selectedSku}
              onChange={(e) =>
                handleSkuChange(
                  e.target.value,
                )
              }
            >

              <option value="">
                Select SKU
              </option>

              {bomingSkus.map(
                (sku) => (
                  <option
                    key={sku.sku}
                    value={sku.sku}
                  >
                    {sku.sku}
                  </option>
                ),
              )}

            </select>

          </div>

          {/* BOM STATUS */}

          {selectedSku && (

            <div className="rounded-xl border p-4 space-y-4">

              {loadingBom ? (

                <div className="flex items-center gap-2">

                  <Loader2 className="w-4 h-4 animate-spin" />

                  <span>
                    Loading BOM...
                  </span>

                </div>

              ) : hasApprovedBom ? (

                <div className="space-y-4">

                  <div className="flex items-center justify-between">

                    <div className="flex items-center gap-2">

                      <Badge>
                        Approved BOM
                      </Badge>

                      <span className="text-sm text-muted-foreground">
                        Existing BOM found
                      </span>

                    </div>

                    <Button
                      size="sm"
                      onClick={
                        handleUseExistingBom
                      }
                    >
                      Use Existing BOM
                    </Button>

                  </div>

                  {/* EXISTING BOM TABLE */}

                  <table className="w-full border">

                    <thead>

                      <tr>

                        <th className="border p-2">
                          SKU
                        </th>

                        <th className="border p-2">
                          UOM
                        </th>

                        <th className="border p-2">
                          Qty
                        </th>

                        <th className="border p-2">
                          Level
                        </th>

                        <th className="border p-2">
                          Image
                        </th>

                      </tr>

                    </thead>

                    <tbody>

                      {existingBom.map(
                        (
                          item,
                          idx,
                        ) => (
                          <tr key={idx}>

                            <td className="border p-2">
                              {item.sku}
                            </td>

                            <td className="border p-2">
                              {
                                item.unit_of_measure
                              }
                            </td>

                            <td className="border p-2">
                              {
                                item.quantity
                              }
                            </td>

                            <td className="border p-2">
                              L
                              {
                                item.level
                              }
                            </td>

                            <td className="border p-2">

                              {item.image_url ? (

                                <img
                                  src={
                                    item.image_url
                                  }
                                  alt={
                                    item.sku
                                  }
                                  className="w-12 h-12 object-cover rounded"
                                />

                              ) : (

                                <span>
                                  N/A
                                </span>

                              )}

                            </td>

                          </tr>
                        ),
                      )}

                    </tbody>

                  </table>

                </div>

              ) : (

                <div className="space-y-4">

                  <div>

                    <Badge variant="secondary">
                      No BOM
                    </Badge>

                    <p className="text-sm text-muted-foreground mt-2">
                      No approved BOM found.
                      Create BOM manually.
                    </p>

                  </div>

                  {/* MANUAL ADD */}

                  <div className="space-y-3">

                    <input
                      type="number"
                      min={0}
                      placeholder="Enter quantity"
                      value={
                        selectedQuantity
                      }
                      onChange={(e) =>
                        setSelectedQuantity(
                          Number(
                            e.target.value,
                          ),
                        )
                      }
                      className="w-full p-2 border rounded-md"
                    />

                    <Button
                      variant="outline"
                      onClick={
                        handleAdd
                      }
                    >
                      Add BOM Item
                    </Button>

                  </div>

                </div>

              )}

            </div>
          )}

          {/* FINAL SELECTED BOM */}

          <div className="space-y-3">

            <div className="flex items-center justify-between">

              <h4 className="font-semibold">
                Selected BOM Items
              </h4>

              <Badge variant="outline">
                {
                  bombingFormState.length
                }{" "}
                Items
              </Badge>

            </div>

            {bombingFormState.length ===
            0 ? (

              <div className="border rounded-md p-6 text-center text-muted-foreground">
                No BOM items selected
              </div>

            ) : (

              <table className="w-full border">

                <thead>

                  <tr>

                    <th className="border p-2">
                      SKU
                    </th>

                    <th className="border p-2">
                      UOM
                    </th>

                    <th className="border p-2">
                      Qty
                    </th>

                    <th className="border p-2">
                      Level
                    </th>

                    <th className="border p-2">
                      Remove
                    </th>

                  </tr>

                </thead>

                <tbody>

                  {bombingFormState.map(
                    (
                      item,
                      idx,
                    ) => (
                      <tr key={idx}>

                        <td className="border p-2">
                          {item.sku}
                        </td>

                        <td className="border p-2">
                          {
                            item.unit_of_measure
                          }
                        </td>

                        <td className="border p-2">
                          {
                            item.quantity
                          }
                        </td>

                        <td className="border p-2">
                          L
                          {
                            item.level
                          }
                        </td>

                        <td className="border p-2">

                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() =>
                              handleRemoveRow(
                                item.sku,
                              )
                            }
                          >
                            Remove
                          </Button>

                        </td>

                      </tr>
                    ),
                  )}

                </tbody>

              </table>

            )}

          </div>

        </div>

        {/* FOOTER */}

        <DialogFooter>

          <Button
            variant="outline"
            onClick={() =>
              setIsOpen(false)
            }
          >
            Cancel
          </Button>

          <Button
            onClick={() =>
              setIsOpen(false)
            }
          >
            Save
          </Button>

        </DialogFooter>

      </DialogContent>
    </Dialog>
  );
}