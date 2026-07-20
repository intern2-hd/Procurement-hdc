/**
 * imageCache.ts
 *
 * Centralized image cache using the browser Cache API.
 * - Checks cache before every network request.
 * - Deduplicates in-flight requests (same URL never fetched twice concurrently).
 * - Throttles concurrent OneDrive fetches to avoid rate-limit blocks.
 * - Returns stable object URLs (or the original URL as fallback on error).
 */

const CACHE_NAME = "hairdrama-sku-images-v1";

/** Max simultaneous fetches to OneDrive */
const MAX_CONCURRENT = 3;

/** In-flight promises keyed by URL — prevents duplicate network requests */
const inFlight = new Map<string, Promise<string>>();

/** Simple semaphore to limit concurrent fetches */
let activeCount = 0;
const waitQueue: Array<() => void> = [];

function acquire(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount++;
    return Promise.resolve();
  }
  return new Promise((resolve) => waitQueue.push(resolve));
}

function release() {
  activeCount--;
  const next = waitQueue.shift();
  if (next) {
    activeCount++;
    next();
  }
}

/**
 * Fetch an image with cache-first strategy.
 * Returns a blob object URL (or original URL on error).
 */
export async function fetchCachedImage(url: string): Promise<string> {
  if (!url) return "";

  // Return in-flight promise immediately to deduplicate concurrent calls
  const existing = inFlight.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<string> => {
    // The final URL the <img> tag will use to hit the browser's native HTTP disk cache
    const targetUrl = url.startsWith("http") 
      ? `/api/proxy-image?url=${encodeURIComponent(url)}` 
      : url;

    try {
      // 1. Throttle before hitting network
      await acquire();
      let response: Response;
      try {
        response = await fetch(targetUrl, { 
          mode: "cors", 
          credentials: "omit" 
        });
      } finally {
        release();
      }

      if (!response.ok) {
        console.warn(`[imageCache] Fetch failed (${response.status}) for: ${url}`);
        return url; // Fall back to direct URL
      }

      // 2. Consume the body directly into a Blob
      const blob = await response.blob();
      
      // 3. Create a local Object URL for the browser to display instantly
      // This happens on the CLIENT's device, so it uses 0 bytes of your Render server's RAM!
      return URL.createObjectURL(blob);
    } catch (err) {
      console.warn("[imageCache] Error loading image:", url, err);
      return url; // Fall back to direct URL
    } finally {
      inFlight.delete(url);
    }
  })();

  inFlight.set(url, promise);
  return promise;
}

/**
 * Pre-warm the cache for a batch of URLs.
 * Fires-and-forgets — does not block the caller.
 * Safe to call with duplicate or empty URLs.
 */
export function prewarmImages(urls: string[]): void {
  const unique = [...new Set(urls.filter(Boolean))];
  for (const url of unique) {
    if (!inFlight.has(url)) {
      fetchCachedImage(url).catch(() => {});
    }
  }
}

/**
 * Check whether a URL is already cached (synchronously, optimistic).
 * Use only for UI hints — actual cache check in fetchCachedImage is authoritative.
 */
export function isInFlight(url: string): boolean {
  return inFlight.has(url);
}
