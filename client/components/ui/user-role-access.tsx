
import React from "react";
import useStore from "@/stores/authStore";

interface UserRoleAccessProps {
  allowedRoles: number[];
  children: React.ReactNode;
}

export const UserRoleAccess: React.FC<UserRoleAccessProps> = ({
  allowedRoles,
  children,
}) => {
  const userRole = useStore((state) => state.user?.role);
  if (!allowedRoles.includes(userRole)) {
    return null;
  }

  return <>{children}</>;
};
