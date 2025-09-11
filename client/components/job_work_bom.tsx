import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface BomSelectionDialogProps {
  bomingSkus: any[];
  bombingFormState: any[];
  handleBombingFormChange: (updatedData: any[]) => void;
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
  const skuLookup = useMemo(() => {
    return bomingSkus.reduce((acc: Record<string, any>, sku: any) => {
      acc[sku.sku] = sku;
      return acc;
    }, {});
  }, [bomingSkus]);

  const [selectedSku, setSelectedSku] = useState("");
  const [selectedQuantity, setSelectedQuantity] = useState<number>(0);
  const [isOpen, setIsOpen] = useState(true);

  const handleAdd = () => {
    if (selectedSku && selectedQuantity > 0) {
      const skuData = skuLookup[selectedSku];
      const newBomItem = {
        sku: selectedSku,
        unit_of_measure: skuData.unit_of_measure,
        quantity: selectedQuantity,
      };

      handleBombingFormChange([...bombingFormState, newBomItem]);
      setSelectedSku("");
      setSelectedQuantity(0);
    }
  };

  return (
    <Dialog 
  open={isOpen} 
  onOpenChange={(open) => {
    setIsOpen(open); // Update the local state
    if (!open) onClose(); // Call parent onClose when closing
  }}
>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add BOM Item</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* SKU Dropdown */}
          <select
            className="w-full p-2 border rounded"
            value={selectedSku}
            onChange={(e) => setSelectedSku(e.target.value)}
          >
            <option value="">Select SKU</option>
            {bomingSkus.map((sku) => (
              <option key={sku.sku} value={sku.sku}>
                {sku.sku}
              </option>
            ))}
          </select>

          {/* Quantity Input */}
          {selectedSku && (
            <div className="space-y-2">
              <p><strong>Unit of Measure:</strong> {skuLookup[selectedSku].unit_of_measure}</p>
              <input
                type="number"
                min={0}
                className="w-full p-2 border rounded"
                placeholder="Enter quantity"
                value={selectedQuantity}
                onChange={(e) => setSelectedQuantity(Number(e.target.value))}
              />
              <Button variant="outline" onClick={handleAdd}>
                Add BOM Item
              </Button>
            </div>
          )}

          {/* Display Added BOM Items */}
          <div className="mt-4">
            <h4>Selected BOM Items</h4>
            {bombingFormState.length === 0 ? (
              <p>No BOM items added yet.</p>
            ) : (
              <table className="w-full border-collapse border border-gray-300">
                <thead>
                  <tr>
                    <th className="border p-2">SKU</th>
                    <th className="border p-2">Unit of Measure</th>
                    <th className="border p-2">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {bombingFormState.map((item, idx) => (
                    <tr key={idx}>
                      <td className="border p-2">{item.sku}</td>
                      <td className="border p-2">{item.unit_of_measure}</td>
                      <td className="border p-2">{item.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setIsOpen(false)}>
  Cancel
</Button>
<Button onClick={() => setIsOpen(false)}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
