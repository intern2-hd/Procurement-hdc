// app/auth/login/verify/page.tsx
import { Suspense } from "react";
import VerifyPageContent from "./VerifyPageContent";

export const dynamic = "force-dynamic"; // ✅ ensures no prerendering

export default function Page() {
  return (
    <Suspense
      fallback={<div className="p-10 text-center text-gray-600">Loading...</div>}
    >
      <VerifyPageContent />
    </Suspense>
  );
}
