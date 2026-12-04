import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AdminLayout from "@/components/admin/AdminLayout";
import PageHeader from "@/components/ui/PageHeader";
import LabTestsAdminClient from "./LabTestsAdminClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Laboratory Tests — GHIAS Hospital Admin" };

export default async function LabTestsAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN") redirect("/login");

  return (
    <AdminLayout user={user}>
      <div className="max-w-5xl mx-auto">
        <PageHeader
          title="Laboratory Tests"
          subtitle="Manage pathology catalog names, fees, and availability"
        />
        <LabTestsAdminClient />
      </div>
    </AdminLayout>
  );
}
