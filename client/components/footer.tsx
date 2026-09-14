"use client";

import { usePathname } from "next/navigation";

export function Footer() {
  const pathname = usePathname();

  if (pathname?.startsWith("/vendor-terms")) {
    return null;
  }

  return (
    <footer className="border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 print:hidden">
      <div className="container py-10 pt-8 text-center">
        <p className="text-sm text-muted-foreground">
          © {new Date().getFullYear()} HairDrama Company. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
