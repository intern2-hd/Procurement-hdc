"use client";

import { useState, useEffect, useRef } from "react";
import { fetchCachedImage } from "@/lib/imageCache";

/**
 * useCachedImage
 *
 * Returns a stable display src for a given URL:
 * - Empty string while loading
 * - A blob object URL once cached (prevents re-fetching on re-render)
 * - Falls back to the original URL on error
 *
 * Object URLs are revoked on unmount to avoid memory leaks.
 */
export function useCachedImage(url: string | null | undefined): {
  src: string;
  isLoading: boolean;
  error: boolean;
} {
  const [src, setSrc] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(false);

  // Track object URLs we created so we can revoke them on unmount
  const objectUrlRef = useRef<string | null>(null);
  // Track the URL we last fetched to cancel stale loads
  const activeUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!url) {
      setSrc("");
      setIsLoading(false);
      setError(false);
      return;
    }

    let cancelled = false;
    activeUrlRef.current = url;

    setIsLoading(true);
    setError(false);

    fetchCachedImage(url)
      .then((resolvedSrc) => {
        if (cancelled || activeUrlRef.current !== url) return;

        // If it returned a blob URL, track it for cleanup
        if (resolvedSrc.startsWith("blob:")) {
          if (
            objectUrlRef.current &&
            objectUrlRef.current.startsWith("blob:")
          ) {
            URL.revokeObjectURL(objectUrlRef.current);
          }
          objectUrlRef.current = resolvedSrc;
        }

        setSrc(resolvedSrc);
        setIsLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSrc(url); // best-effort fallback
        setError(true);
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  // Revoke object URL when component unmounts
  useEffect(() => {
    return () => {
      if (objectUrlRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  return { src, isLoading, error };
}
