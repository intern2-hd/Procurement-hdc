import { useRef, useState, useEffect, useCallback } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Top80ProductCard from "@/components/Top80ProductCard";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export default function VirtualizedProductRow({
  products,
  top80Metric,
  top80Period,
  formatINRCompact,
  channelPeriodTotal,
}: any) {
  const parentRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const scrollTicking = useRef(false);

  const rowVirtualizer = useVirtualizer({
    count: products.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 260,
    horizontal: true,
    overscan: 3, // Reduced from 5 to 3 for better performance
  });

  // Optimized scroll checker using requestAnimationFrame
  const updateScrollButtons = useCallback(() => {
    if (!parentRef.current) return;

    const { scrollLeft, scrollWidth, clientWidth } = parentRef.current;
    setCanScrollLeft(scrollLeft > 20);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 20);
    scrollTicking.current = false;
  }, []);

  const onScroll = () => {
    if (!scrollTicking.current) {
      window.requestAnimationFrame(updateScrollButtons);
      scrollTicking.current = true;
    }
  };

  useEffect(() => {
    const el = parentRef.current;
    if (el) {
      el.addEventListener("scroll", onScroll, { passive: true });
      updateScrollButtons();
      return () => el.removeEventListener("scroll", onScroll);
    }
  }, [products, updateScrollButtons]);

  const scroll = (direction: "left" | "right") => {
    if (parentRef.current) {
      const scrollAmount =
        direction === "left"
          ? -parentRef.current.clientWidth * 0.8
          : parentRef.current.clientWidth * 0.8;
      parentRef.current.scrollBy({ left: scrollAmount, behavior: "smooth" });
    }
  };

  return (
    <div className="group relative w-full overflow-hidden">
      {canScrollLeft && (
        <Button
          variant="secondary"
          size="icon"
          className="absolute left-2 top-1/2 -translate-y-1/2 z-20 h-10 w-10 rounded-full shadow-xl border bg-white/90 dark:bg-neutral-900/90 backdrop-blur opacity-0 group-hover:opacity-100 transition-all duration-300"
          onClick={() => scroll("left")}
        >
          <ChevronLeft className="h-6 w-6" />
        </Button>
      )}

      {canScrollRight && (
        <Button
          variant="secondary"
          size="icon"
          className="absolute right-2 top-1/2 -translate-y-1/2 z-20 h-10 w-10 rounded-full shadow-xl border bg-white/90 dark:bg-neutral-900/90 backdrop-blur opacity-0 group-hover:opacity-100 transition-all duration-300"
          onClick={() => scroll("right")}
        >
          <ChevronRight className="h-6 w-6" />
        </Button>
      )}

      <div
        ref={parentRef}
        className="relative overflow-x-auto pb-4 no-scrollbar snap-x snap-mandatory scroll-smooth"
        style={{ height: 380, WebkitOverflowScrolling: "touch" }}
      >
        <div
          style={{
            width: `${rowVirtualizer.getTotalSize()}px`,
            height: "100%",
            position: "relative",
          }}
        >
          {rowVirtualizer.getVirtualItems().map((virtualItem) => (
            <div
              key={virtualItem.key}
              className="snap-start will-change-transform"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transform: `translateX(${virtualItem.start}px)`,
                width: 260,
                padding: "0 10px",
              }}
            >
              <Top80ProductCard
                prod={products[virtualItem.index]}
                top80Metric={top80Metric}
                top80Period={top80Period}
                formatINRCompact={formatINRCompact}
                channelPeriodTotal={channelPeriodTotal}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
