import { Card, CardContent } from "@/components/ui/card";
import { useInView } from "react-intersection-observer";
import { Product } from "@/middleware/models/product-master/Product";
import { Badge } from "@/components/ui/badge";
import { Check, X } from "lucide-react";
import { CachedImage } from "@/components/ui/cached-image";

interface ProductCardGridProps {
  products: Product[];
  isLoading: boolean;
  onViewProduct: (productId: number | undefined) => void;
  getImageUrl: (relativePath: string) => string;
}

export const ProductCardGrid = ({
  products,
  isLoading,
  onViewProduct,
  getImageUrl,
}: ProductCardGridProps) => {
  if (!products || products.length === 0) {
    return (
      <div className="text-center text-muted-foreground text-sm py-10">
        No products match your search.
      </div>
    );
  }
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
        {products.map((product) => (
          <LazyProductCard
            key={product.id}
            product={product}
            onViewProduct={onViewProduct}
            getImageUrl={getImageUrl}
          />
        ))}
      </div>
      {isLoading && products && products.length > 0 && (
        <div className="flex justify-center p-4">
          <div className="w-8 h-8 rounded-full border-4 border-neutral-200 border-t-neutral-600 animate-spin"></div>
        </div>
      )}
    </>
  );
};

// Lazy loading product card component
const LazyProductCard = ({
  product,
  onViewProduct,
  getImageUrl,
}: {
  product: Product;
  onViewProduct: (productId: number | undefined) => void;
  getImageUrl: (relativePath: string) => string;
}) => {
  // Using intersection observer to detect when the card is visible
  const { ref, inView } = useInView({
    triggerOnce: true,
    rootMargin: "200px 0px", // Load images 200px before they enter viewport
  });

  return (
    <Card
      ref={ref}
      key={product.id}
      className="flex flex-col overflow-hidden rounded-lg md:rounded-2xl shadow-sm hover:shadow-md transition-shadow cursor-pointer"
      onClick={() => onViewProduct(product.id)}
    >
      <div className="p-3 md:p-4">
        <div className="relative w-full aspect-[4/3] rounded-lg md:rounded-xl overflow-hidden bg-gray-100 flex items-center justify-center">
          {product.image_url ? (
            inView ? (
              <CachedImage
                src={product.image_url.split(",")[0]}
                alt={product.name}
                className="absolute inset-0 w-full h-full object-cover"
                skeletonClassName="absolute inset-0 bg-gray-200"
              />
            ) : (
              <div className="absolute inset-0 bg-gray-200 animate-pulse" />
            )
          ) : (
            <div className="text-gray-400 text-sm z-10">No Image</div>
          )}

          <div className="absolute top-2 right-2 z-20">
            {product.is_product_approved ? (
              <Badge className="bg-emerald-500 hover:bg-emerald-600 border-none px-2 py-0.5 shadow-sm flex items-center gap-1">
                <Check className="h-3 w-3" /> Approved
              </Badge>
            ) : (
              <Badge
                variant="secondary"
                className="bg-amber-100 text-amber-700 hover:bg-amber-100 border-amber-200 px-2 py-0.5 shadow-sm flex items-center gap-1"
              >
                <X className="h-3 w-3" /> Pending
              </Badge>
            )}
          </div>
        </div>
      </div>
      <CardContent className="flex-1 space-y-1 pt-0 px-4">
        <h3 className="text-base md:text-lg font-semibold line-clamp-2">
          {product.sku}
        </h3>
        <p className="text-xs md:text-sm text-muted-foreground">
          Name: {product.name}
        </p>
        <p className="text-sm md:text-base font-bold">₹ {product.mrp}</p>
        <p className="text-sm md:text-base font-bold">ASP: ₹ {product.asp}</p>
      </CardContent>
    </Card>
  );
};
