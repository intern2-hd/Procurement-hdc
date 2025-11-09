"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import useStore from "@/stores/authStore";

/**
 * This component ensures that the user's authentication state is synchronized
 * across all open tabs in the same browser. It listens for changes to
 * localStorage and forces a logout + redirect on all tabs when needed.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname(); // ✅ get current route

  useEffect(() => {
    const syncLogout = (event: StorageEvent) => {
      if (event.key === "auth-storage" && event.newValue === null) {
        console.log("Detected logout in another tab. Clearing and redirecting...");
        useStore.getState().logout();

        // ✅ prevent redirect loop if already on login or verify pages
        if (
          pathname.startsWith("/auth/login") ||
          pathname.startsWith("/auth/verify")
        ) {
          return;
        }

        router.push("/auth/login");
      }
    };

    window.addEventListener("storage", syncLogout);
    return () => {
      window.removeEventListener("storage", syncLogout);
    };
  }, [router, pathname]);

  return <>{children}</>;
}
