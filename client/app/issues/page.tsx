import { redirect } from "next/navigation";

export default function IssuesDefaultPage() {
  redirect("/issues/overview");
}
