import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EmployeePortalPage } from "@/app/components/employee/EmployeePortalPage";

const employeeSections = new Set([
  "dashboard",
  "inventory",
  "products",
  "orders",
  "invoices",
  "appointments",
  "customers",
  "chats",
  "locations",
  "profile",
]);

async function EmployeeWorkspaceContent({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  const { segments } = await params;
  const [section, ...extraSegments] = segments;
  if (!section || !employeeSections.has(section) || extraSegments.length > 0) {
    notFound();
  }
  return <EmployeePortalPage section={section} />;
}

export default function EmployeeWorkspaceRoute({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  return (
    <Suspense fallback={<main className="center-page">Chargement de votre espace…</main>}>
      <EmployeeWorkspaceContent params={params} />
    </Suspense>
  );
}
