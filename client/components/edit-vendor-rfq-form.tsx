import { SkuVendorRFQBifurcation } from "@/middleware/models/procurement/SkuVendorRFQBifurcation.ts";
import { Product } from "@/middleware/models/product-master/Product";

interface EditVendorRFQProps {
  rfqData: Array<any>;
  allSkus: Array<Product>;
  userRole: number | undefined;
  skuRfqBifurcation: Array<any>;
  skuVendorRfqBifurcation: Array<SkuVendorRFQBifurcation>;
}

export default function EditVendorRFQForm({
  rfqData,
  allSkus,
  userRole,
  skuRfqBifurcation,
  skuVendorRfqBifurcation,
}: EditVendorRFQProps) {
  return null;
}
