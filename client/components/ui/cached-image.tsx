"use client";

import React from "react";
import { useCachedImage } from "@/hooks/use-cached-image";
import { cn } from "@/lib/utils";

interface CachedImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  /** The remote URL to fetch and cache (e.g. OneDrive share link) */
  src: string | null | undefined;
  /** Shown while the image is loading */
  fallback?: React.ReactNode;
  /** CSS class for the skeleton/loading placeholder */
  skeletonClassName?: string;
}

/**
 * CachedImage
 *
 * Drop-in replacement for <img> that:
 * 1. Checks the browser Cache API before making any network request.
 * 2. Fetches from the network only once (deduplicates concurrent loads).
 * 3. Throttles simultaneous OneDrive requests (max 3 at a time).
 * 4. Stores the response in the Cache API for future page loads.
 * 5. Renders a skeleton shimmer while loading.
 *
 * Usage:
 *   <CachedImage src={item.image_url} alt="Product" className="w-16 h-16 object-cover" />
 */
export const CachedImage: React.FC<CachedImageProps> = ({
  src,
  alt = "",
  className,
  fallback,
  skeletonClassName,
  onError,
  ...rest
}) => {
  const { src: cachedSrc, isLoading } = useCachedImage(src);

  if (!src) {
    return fallback ? <>{fallback}</> : null;
  }

  if (isLoading || !cachedSrc) {
    return (
      <div
        className={cn(
          "animate-pulse bg-muted rounded",
          skeletonClassName ?? className,
        )}
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      {...rest}
      src={cachedSrc}
      alt={alt}
      className={className}
      onError={(e) => {
        // If blob URL or original URL fails, prevent infinite loops
        const target = e.currentTarget;
        if (
          src &&
          target.src !== src &&
          !target.hasAttribute("data-fallback-attempted")
        ) {
          target.setAttribute("data-fallback-attempted", "true");
          target.src = src;
        }
        onError?.(e);
      }}
    />
  );
};
