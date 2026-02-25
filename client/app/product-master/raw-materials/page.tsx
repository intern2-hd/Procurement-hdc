import { Suspense } from "react";
import RawMaterialsListClient from "@/components/RawMaterialsListClient";

export const dynamic = "force-dynamic";

export default function Page() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <RawMaterialsListClient />
    </Suspense>
  );
}
