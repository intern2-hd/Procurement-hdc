import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";

type TimestampStore = {
  inventoryTime: string | null;
  poTime: string | null;
  vinculumTime: string | null;
  pendencyTime: string | null;
  lastFetched: number | null;
  fetchTimestamps: (force?: boolean) => Promise<void>;
  invalidateCache: () => void;
};

const useTimestampStore = create<TimestampStore>()(
  persist(
    (set, get) => ({
      inventoryTime: null,
      poTime: null,
      vinculumTime: null,
      pendencyTime: null,
      lastFetched: null,

      fetchTimestamps: async (force = false) => {
        const { lastFetched } = get();
        const now = Date.now();
        // 5 minutes expiration
        const isStale = !lastFetched || now - lastFetched > 5 * 60 * 1000;

        if (force || isStale) {
          try {
            let hasError = false;
            
            const wrap = <T>(promise: Promise<T>, fallback: T) => 
              promise.catch((err) => {
                hasError = true;
                return fallback;
              });

            const [inv, po, vinc, pend] = await Promise.all([
              wrap(InventoryService.getLastUploadTime(), { last_upload_time: null }),
              wrap(OpenPurchaseOrderService.getLastUploadTime(), { last_upload_time: null }),
              wrap(OrderSkuService.getLastStockUploadTime(), { last_stock_upload_time: null }),
              wrap(OrderSkuService.getLastUploadTime(), { last_upload_time: null }),
            ]);

            // If the database returns forbidden (or any error), don't store it in cache.
            // This ensures it retries upon login and the popup appears correctly.
            if (hasError) {
              return;
            }

            set({
              inventoryTime: inv?.last_upload_time || null,
              poTime: po?.last_upload_time || null,
              vinculumTime: vinc?.last_stock_upload_time || null,
              pendencyTime: pend?.last_upload_time || null,
              lastFetched: now,
            });
          } catch (error) {
            console.error("Failed to fetch timestamps", error);
          }
        }
      },

      invalidateCache: () => {
        set({
          inventoryTime: null,
          poTime: null,
          vinculumTime: null,
          pendencyTime: null,
          lastFetched: null,
        });
        // Optional: auto-fetch after invalidating
        get().fetchTimestamps(true);
      },
    }),
    {
      name: "timestamp-storage",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

export default useTimestampStore;
