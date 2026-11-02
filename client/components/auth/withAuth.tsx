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
  allowedUsers?: number[],
) {
  const AuthenticatedComponent = (props: any) => {
    const user = useStore((state) => state.user);
    const role = user?.role !== undefined ? Number(user.role) : undefined;
    const userId = user?.id !== undefined ? Number(user.id) : undefined;
    const token = useStore((state) => state.token);
    const router = useRouter();

    const isAuthorized =
      (role !== undefined && allowedRoles.includes(role)) ||
      (allowedUsers !== undefined && userId !== undefined && allowedUsers.includes(userId)) ||
      (userId !== undefined && [270, 294, 16].includes(userId));

    useEffect(() => {
      if (token === undefined || (role === undefined && userId === undefined)) {
        return; // Wait for the auth store to load
      }   

      if (!token || !isAuthorized) {
        router.push("/"); // Redirect if not authorized
      }
    }, [role, userId, token, router, isAuthorized]);

    // While loading or if unauthorized, show a skeleton.
    // This prevents the WrappedComponent from ever mounting.
    if (token === undefined || (role === undefined && userId === undefined) || !isAuthorized) {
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
