import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { InventoryService } from "@/middleware/services/procurement/InventoryService";
import { OpenPurchaseOrderService } from "@/middleware/services/procurement/OpenPurchaseOrderService";
import { OrderSkuService } from "@/middleware/services/project-house/pendencyServices";

type TimestampStore = {
  inventoryTime: string | null;
  tallySyncTime: string | null;
  tallyConnectorSyncTime: string | null;
  tallyConnectorSyncStatus: string | null;
  poTime: string | null;
  vinculumTime: string | null;
  pendencyTime: string | null;
  lastFetched: number | null;
  fetchTimestamps: (force?: boolean) => Promise<boolean>;
  invalidateCache: () => void;
};

const useTimestampStore = create<TimestampStore>()(
  persist(
    (set, get) => ({
      inventoryTime: null,
      tallySyncTime: null,
      tallyConnectorSyncTime: null,
      tallyConnectorSyncStatus: null,
      poTime: null,
      vinculumTime: null,
      pendencyTime: null,
      lastFetched: null,

      fetchTimestamps: async (force = false): Promise<boolean> => {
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

            const [inv, tally, po, vinc, pend] = await Promise.all([
              wrap(InventoryService.getLastUploadTime(), {
                last_upload_time: null,
              }),
              wrap(OrderSkuService.getLastTallySyncTime(), {
                last_sync_time: null,
                tally_connector_sync_time: null,
                tally_connector_sync_status: null,
              }),
              wrap(OpenPurchaseOrderService.getLastUploadTime(), {
                last_upload_time: null,
              }),
              wrap(OrderSkuService.getLastStockUploadTime(), {
                last_stock_upload_time: null,
              }),
              wrap(OrderSkuService.getLastUploadTime(), { last_upload_time: null }),
            ]);

            // If any API errored (e.g. 403 before login), don't store or signal success.
            // The component will retry on next mount.
            if (hasError) {
              return false;
            }

            set({
              inventoryTime: inv?.last_upload_time || null,
              tallySyncTime: tally?.last_sync_time || null,
              tallyConnectorSyncTime: tally?.tally_connector_sync_time || null,
              tallyConnectorSyncStatus: tally?.tally_connector_sync_status || null,
              poTime: po?.last_upload_time || null,
              vinculumTime: vinc?.last_stock_upload_time || null,
              pendencyTime: pend?.last_upload_time || null,
              lastFetched: now,
            });
            return true; // fresh data written to store
          } catch (error) {
            console.error("Failed to fetch timestamps", error);
            return false;
          }
        }
        return true; // cache hit — no fetch performed, but data is ready
      },

      invalidateCache: () => {
        set({
          inventoryTime: null,
          tallySyncTime: null,
          tallyConnectorSyncTime: null,
          tallyConnectorSyncStatus: null,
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
