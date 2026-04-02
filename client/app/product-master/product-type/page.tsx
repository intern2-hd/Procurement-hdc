"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Box, Sparkles, PencilRuler, ArrowRight } from "lucide-react";
import ProductTypeSkeleton from "@/components/productTypeSkeleton";
import { Button } from "@/components/ui/button";

const PRODUCT_TYPES = [
  {
    id: "sample-products",
    title: "Sample Products",
    description: "View and manage experimental designs and prototype samples.",
    icon: <Sparkles className="text-amber-500" size={28} />,
    color: "amber",
  },
  {
    id: "hdc-listed",
    title: "HDC Listed",
    description: "Standard catalog items currently active in HairDramaCo inventory.",
    icon: <Box className="text-blue-500" size={28} />,
    color: "blue",
  },
  {
    id: "customization",
    title: "Customization",
    description: "Bespoke orders and modified products tailored for specific clients.",
    icon: <PencilRuler className="text-emerald-500" size={28} />,
    color: "emerald",
  },
];

export default function ProductTypePage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Simulate a small delay for data transparency
    const timer = setTimeout(() => setIsLoading(false), 800);
    return () => clearTimeout(timer);
  }, []);

  if (isLoading) return <ProductTypeSkeleton />;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <header className="mb-10">
        <h1 className="text-3xl font-black uppercase tracking-tight text-slate-900 dark:text-slate-100">
          Product Categories
        </h1>
        <p className="text-slate-500 dark:text-slate-400 mt-2 font-medium">
          Select a production type to view filtered SKUs and inventory.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {PRODUCT_TYPES.map((type) => (
          <div 
            key={type.id}
            className="group relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 rounded-[2.5rem] shadow-xl shadow-slate-200/50 dark:shadow-none hover:border-blue-500 transition-all cursor-pointer"
            onClick={() => router.push(`/products/list?type=${type.id}`)}
          >
            <div className={`mb-6 p-4 inline-flex rounded-2xl bg-${type.color}-50 dark:bg-${type.color}-900/20`}>
              {type.icon}
            </div>
            
            <h3 className="text-xl font-bold mb-3 text-slate-900 dark:text-slate-100">
              {type.title}
            </h3>
            
            <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed mb-8">
              {type.description}
            </p>

            <Button className="w-full rounded-2xl h-12 font-bold uppercase text-[10px] tracking-widest flex justify-between items-center group-hover:bg-blue-600 transition-colors">
              Enter Catalog
              <ArrowRight size={16} />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}