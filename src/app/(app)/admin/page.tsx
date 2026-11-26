import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PagePlaceholder } from "@/components/app/page-placeholder";

export default async function AdminPage() {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/dashboard");

  return (
    <PagePlaceholder
      title="Admin Center"
      description="Users, canonical colors, color intelligence, and system activity."
    />
  );
}
