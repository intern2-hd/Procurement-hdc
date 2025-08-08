import {
  DialogContent, // Import DialogContent
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Dialog,
} from "@/components/ui/dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";

type InventoryInfoProps = {
  data: Record<string, any>;
  isOpen: boolean;
  onClose: () => void;
};

export function InventoryInfo({ data, isOpen, onClose }: InventoryInfoProps) {
  const headers = [
    { key: "sku", label: "SKU" },
    { key: "total_quantity", label: "Total Quantity" },
    { key: "total_value", label: "Total Value" },
    { key: "quantity_30_days", label: "Quantity(<30 Days)" },
    { key: "value_30_days", label: "Value(<30 Days)" },
    { key: "quantity_30_60_days", label: "Quantity(30-60 Days)" },
    { key: "value_30_60_days", label: "Value(30-60 Days)" },
    { key: "quantity_60_90_days", label: "Quantity(60-90 Days)" },
    { key: "value_60_90_days", label: "Value(60-90 Days)" },
    { key: "quantity_90_180_days", label: "Quantity(90-180 Days)" },
    { key: "value_90_180_days", label: "Value(90-180 Days)" },
    { key: "quantity_180_365_days", label: "Quantity(180-365 Days)" },
    { key: "value_180_365_days", label: "Value(180-365 Days)" },
    { key: "quantity_365_days", label: "Quantity(>365 Days)" },
    { key: "value_365_days", label: "Value(>365 Days)" },
    { key: "quantity_negative_stock", label: "Negative Stock" },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-[1600px]">
        <DialogHeader className="m-4">
          <DialogTitle>Details</DialogTitle>
        </DialogHeader>

        <div className="mt-4 overflow-auto px-4">
          <Table>
            <TableHeader>
              <TableRow>
                {headers.map(({ label }) => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                {headers.map(({ key }) => (
                  <TableCell key={key}>{String(data[key] ?? "-")}</TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <DialogFooter className="m-4">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
