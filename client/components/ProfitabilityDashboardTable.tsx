// File: client/components/ProfitabilityDashboardTable.tsx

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

// MODIFIED: Simplified Type Definition
interface ProfitabilityData {
  id: number;
  sku: string;
  image_url?: string;
  value: string;
  utilization: string;
  owner_name: string;
  collection_name: string;
  average_run_rate: number;
  cop: number;
  asp: number;
  x_factor_status: boolean;
  x_factor_value?: number;
  //   vendor_count: number;
  //   vendor_names?: string;
  //   reliability_status: boolean;
}

interface ProfitabilityDashboardTableProps {
  data: ProfitabilityData[];
}

export const ProfitabilityDashboardTable = ({
  data,
}: ProfitabilityDashboardTableProps) => {
  return (
    <div className="rounded-md border relative max-h-[70vh] overflow-auto mt-4">
      <Table>
        <TableHeader className="sticky top-0 bg-background z-10">
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Collection</TableHead>
            <TableHead className="text-right">Avg DRR</TableHead>
            {/* REMOVED: Highest DRR Header */}
            <TableHead>Value</TableHead>
            <TableHead>Utilization</TableHead>
            <TableHead className="text-right">COP</TableHead>
            <TableHead className="text-right">ASP</TableHead>
            <TableHead className="text-center">X-Factor</TableHead>
            {/* <TableHead className="text-center">Reliability</TableHead> */}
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
              {/* REMOVED: Highest DRR Cell */}
              <TableCell>{product.value}</TableCell>
              <TableCell>{product.utilization}</TableCell>
              <TableCell className="text-right">
                {product.cop?.toFixed(2) ?? "N/A"}
              </TableCell>
              <TableCell className="text-right">
                {product.asp?.toFixed(2) ?? "N/A"}
              </TableCell>
              <TableCell className="text-center">
                <TooltipProvider delayDuration={100}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>
                        {product.x_factor_status ? (
                          <CheckCircle2 className="h-5 w-5 text-green-500 mx-auto" />
                        ) : (
                          <XCircle className="h-5 w-5 text-destructive mx-auto" />
                        )}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>ASP/COP: {product.x_factor_value?.toFixed(2) ?? "N/A"}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </TableCell>
              {/* <TableCell className="text-center">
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
                        {product.vendor_names && <p>{product.vendor_names}</p>}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </TableCell> */}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
