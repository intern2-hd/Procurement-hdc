// client/components/auth/withAuth.tsx

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import useStore from "@/stores/authStore";
import { Skeleton } from "@/components/ui/skeleton";

// This is our HOC. It's a function that returns a component.
export function withAuth(
  WrappedComponent: React.ComponentType<any>,
  allowedRoles: number[],
) {
  const AuthenticatedComponent = (props: any) => {
    const role = useStore((state) => state.user?.role);
    const token = useStore((state) => state.token);
    const router = useRouter();

    useEffect(() => {
      if (token === undefined || role === undefined) {
        return; // Wait for the auth store to load
      }   

      if (!token || !allowedRoles.includes(role)) {
        router.push("/"); // Redirect if not authorized
      }
    }, [role, token, router]);

    // While loading or if unauthorized, show a skeleton.
    // This prevents the WrappedComponent from ever mounting.
    if (token === undefined || role === undefined || !allowedRoles.includes(role)) {
      return (
        <div className="space-y-4 p-6">
          <Skeleton className="h-8 w-1/4" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      );
    }

    // If authorized, render the original page component that was passed in.
    return <WrappedComponent {...props} />;
  };

  return AuthenticatedComponent;
}
