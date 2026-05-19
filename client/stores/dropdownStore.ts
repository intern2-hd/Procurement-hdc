import { create } from "zustand";
import { MRDepartment } from "@/middleware/models/procurement/MRDepartment";
import { MRLocation } from "@/middleware/models/procurement/MRLocation";
import { MRReason } from "@/middleware/models/procurement/MRReason";
import { MRType } from "@/middleware/models/procurement/MRType";
import { User } from "@/middleware/models/User";
import { Opr, PurchaseOrderRemark } from "@/middleware/models/procurement/Opr";

interface ProductDropdownStoreState {
  globalhsnCodes: any[];
  globalclassifications: any[];
  setDropdowns: (data: {
    globalhsnCodes: any[];
    globalclassifications: any[];
  }) => void;
  hasLoaded: boolean;
  setHasLoaded: (loaded: boolean) => void;
}

export const useProductDropdownStore = create<ProductDropdownStoreState>((set) => ({
  globalhsnCodes: [],
  globalclassifications: [],
  hasLoaded: false,
  setDropdowns: ({ globalhsnCodes, globalclassifications }) =>
    set({ globalhsnCodes, globalclassifications }),
  setHasLoaded: (loaded) => set({ hasLoaded: loaded }),
}));

// Extract reusable type for dropdowns only
export type ProcurementDropdowns = Omit<
  ProcurementDropdownStoreState,
  "setDropdowns" | "setHasLoaded" | "hasLoaded"
>;

interface ProcurementDropdownStoreState {
  globalOwners: User[];
  globalVendors: User[];
  globalSkus: any[];
  globalMRType: MRType[];
  globalMRDepartment: MRDepartment[];
  globalMRReason: MRReason[];
  globalMRLocation: MRLocation[];
  globalPoLocation: Opr[];
  globalPoRemarks: PurchaseOrderRemark[];

  setDropdowns: (data: Partial<ProcurementDropdowns>) => void;

  hasLoaded: boolean;
  setHasLoaded: (loaded: boolean) => void;
}

export const useProcurementDropdownStore = create<ProcurementDropdownStoreState>(
  (set) => ({
    globalOwners: [],
    globalVendors: [],
    globalSkus: [],
    globalMRType: [],
    globalMRDepartment: [],
    globalMRReason: [],
    globalMRLocation: [],
    globalPoLocation: [],
    globalPoRemarks: [],
    hasLoaded: false,

    setDropdowns: (data: Partial<ProcurementDropdowns>) =>
      set((state) => ({
        ...state,
        ...data,
      })),

    setHasLoaded: (loaded: boolean) => set({ hasLoaded: loaded }),
  }),
);
