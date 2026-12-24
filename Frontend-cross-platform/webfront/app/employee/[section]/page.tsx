import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EmployeePortalPage } from "@/app/components/employee/EmployeePortalPage";

const employeeSections = new Set([
  "dashboard",
  "inventory",
  "orders",
  "customers",
  "activity",
  "profile",
]);

async function EmployeeSectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!employeeSections.has(section)) {
    notFound();
  }
  return <EmployeePortalPage section={section} />;
}

export default function EmployeeSectionRoute({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<main className="center-page">Chargement de votre espace employé…</main>}>
      <EmployeeSectionContent params={params} />
    </Suspense>
  );
}
