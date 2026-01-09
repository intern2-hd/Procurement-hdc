import { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import Top80ProductCard from "@/components/Top80ProductCard";
import { cn } from "@/lib/utils";

export default function VirtualizedProductRow({
  products,
  top80Metric,
  top80Period,
  formatINRCompact,
}: any) {
  const parentRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: products.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 260,
    horizontal: true,
    overscan: 5,
  });

  return (
    <div
      ref={parentRef}
      className="relative overflow-x-auto pb-4 no-scrollbar"
      style={{ height: 380 }}
    >
      <div
        style={{
          width: `${rowVirtualizer.getTotalSize()}px`,
          height: "100%",
          position: "relative",
        }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualItem) => {
          const prod = products[virtualItem.index];
          const isInitial = virtualItem.index < 5;

          return (
            <div
              key={virtualItem.key}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transform: `translateX(${virtualItem.start}px)`,
                width: 260,
              }}
              className={cn(
                isInitial && "animate-in fade-in slide-in-from-right-4",
              )}
            >
              <Top80ProductCard
                prod={prod}
                top80Metric={top80Metric}
                top80Period={top80Period}
                formatINRCompact={formatINRCompact}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
