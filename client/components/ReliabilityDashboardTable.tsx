"use client";

import { CheckCircle2, XCircle } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/sticky-table";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface ReliabilityData {
  id: number;
  sku: string;
  image_url?: string;
  value: string;
  utilization: string;
  owner_name: string;
  collection_name: string;
  average_run_rate: number;
  vendor_count: number;
  vendor_names?: string;
  reliability_status: boolean;
  procurement_types?: string[];
}

interface ReliabilityDashboardTableProps {
  data: ReliabilityData[];
}

// --- Helper function to format vendor names ---
const formatVendorNames = (names: string | undefined) => {
  if (!names) {
    return <span className="text-muted-foreground">No Vendors</span>;
  }
  const nameList = names.split(", ");
  if (nameList.length <= 3) {
    return nameList.join(", ");
  }
  const remainingCount = nameList.length - 3;
  return `${nameList.slice(0, 3).join(", ")} +${remainingCount} more`;
};

export const ReliabilityDashboardTable = ({
  data,
}: ReliabilityDashboardTableProps) => {
  return (
    <div className="rounded-md border  relative max-h-[70vh] overflow-auto mt-4">
      <Table>
        <TableHeader className="sticky top-0 bg-background z-10">
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Collection</TableHead>
            <TableHead className="text-right">Avg DRR</TableHead>
            <TableHead>Value</TableHead>
            <TableHead>Utilization</TableHead>
            <TableHead>Procurement Type</TableHead>
            <TableHead>Vendors</TableHead>
            <TableHead className="text-center">Reliability</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((product) => (
            <TableRow key={product.id}>
              <TableCell>
                <HoverCard>
                  <HoverCardTrigger asChild>
                    <span className="cursor-pointer font-medium">
                      {product.sku}
                    </span>
                  </HoverCardTrigger>
                  <HoverCardContent className="w-68">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.sku}
                        className="h-60 w-60 object-cover rounded-md"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src =
                            "https://placehold.co/160x160/27272a/71717a?text=No+Image";
                        }}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-40 w-40 bg-muted rounded-md">
                        <p className="text-sm text-muted-foreground">No Image</p>
                      </div>
                    )}
                  </HoverCardContent>
                </HoverCard>
              </TableCell>
              <TableCell>{product.owner_name}</TableCell>
              <TableCell>{product.collection_name}</TableCell>
              <TableCell className="text-right">
                {product.average_run_rate.toFixed(2)}
              </TableCell>
              <TableCell>{product.value}</TableCell>
              <TableCell>{product.utilization}</TableCell>
              <TableCell>
                {product.procurement_types?.join(", ") || "N/A"}
              </TableCell>
              <TableCell>{formatVendorNames(product.vendor_names)}</TableCell>
              <TableCell className="text-center">
                <TooltipProvider delayDuration={100}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        {product.reliability_status ? (
                          <CheckCircle2 className="h-5 w-5 text-green-500 mx-auto" />
                        ) : (
                          <XCircle className="h-5 w-5 text-destructive mx-auto" />
                        )}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Vendors: {product.vendor_count}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
