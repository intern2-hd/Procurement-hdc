"use client"; // <--- Add this at the very top!

import PickView from "@/components/PickView";
import { withAuth } from "@/components/auth/withAuth";
import { useParams } from "next/navigation";

function PickPage() {
  const params = useParams();
  const id = params.id as string;

  return (
    <div className="max-w-7xl mx-auto p-6">
      <PickView picklistId={id} />
    </div>
  );
}

// Now this will work because the file is marked as a Client Component
export default withAuth(PickPage, [1, 2, 3, 4, 5, 7, 8, 9, 10, 11]);
