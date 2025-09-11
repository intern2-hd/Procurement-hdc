import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Button } from "@/components/ui/dialog";
import { useState } from "react";

interface BomSelectionDialogProps {
  bomData: Array<{
    id: number;
    sku: string;
    unit_of_measure: string;
    quantity: number;
    image_url?: string;
  }>;
  onClose: () => void;
  onSave: (selectedBomData: Array<{
    sku: string;
    unit_of_measure: string;
    quantity: number;
    image_url?: string;
  }>) => void;
}

export default function BomSelectionDialog({ bomData, onClose, onSave }: BomSelectionDialogProps) {
  const [selectedItems, setSelectedItems] = useState<Record<number, { selected: boolean; quantity: number }>>({});

  const toggleSelect = (id: number, item: any) => {
    setSelectedItems((prev) => ({
      ...prev,
      [id]: prev[id] ? { ...prev[id], selected: !prev[id].selected } : { selected: true, quantity: item.quantity },
    }));
  };

  const handleQuantityChange = (id: number, value: number) => {
    setSelectedItems((prev) => ({
      ...prev,
      [id]: { ...prev[id], quantity: value },
    }));
  };

  const handleSave = () => {
    const selectedBomData = bomData
      .filter((item) => selectedItems[item.id]?.selected)
      .map((item) => ({
        sku: item.sku,
        unit_of_measure: item.unit_of_measure,
        quantity: selectedItems[item.id].quantity,
        image_url: item.image_url,
      }));

    onSave(selectedBomData);
    onClose();
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Select and Add BOM Items</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 max-h-96 overflow-y-auto">
          {bomData.length === 0 ? (
            <p>No BOM data available for this SKU.</p>
          ) : (
            bomData.map((item) => (
              <div key={item.id} className="flex items-center space-x-4 p-2 border rounded">
                <input
                  type="checkbox"
                  checked={!!selectedItems[item.id]?.selected}
                  onChange={() => toggleSelect(item.id, item)}
                />
                <div className="flex-1">
                  <p><strong>SKU:</strong> {item.sku}</p>
                  <p><strong>UOM:</strong> {item.unit_of_measure}</p>
                  {selectedItems[item.id]?.selected && (
                    <input
                      type="number"
                      className="border px-2 py-1 w-20"
                      min={1}
                      value={selectedItems[item.id].quantity}
                      onChange={(e) => handleQuantityChange(item.id, Number(e.target.value))}
                    />
                  )}
                </div>
                <div>
                  {item.image_url ? (
                    <img src={item.image_url} alt={item.sku} className="w-12 h-12 object-cover" />
                  ) : (
                    <div className="w-12 h-12 bg-gray-200 flex items-center justify-center text-sm">N/A</div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
