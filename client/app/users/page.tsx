
import { Suspense } from "react";
import UsersPage from "@/components/users-page";

export default function Page() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <UsersPage />
    </Suspense>
  );
}
