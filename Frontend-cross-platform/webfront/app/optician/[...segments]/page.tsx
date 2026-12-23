import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { WorkspacePage } from "@/app/components/workspace/WorkspacePage";

const opticianSections = new Set([
  "dashboard",
  "orders",
  "inventory",
  "appointments",
  "customers",
  "members",
  "locations",
  "transactions",
  "activity",
  "setup",
  "purchasing",
  "invoices",
  "after-sales",
]);

async function OpticianWorkspaceContent({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  const { segments } = await params;
  const [section, resourceId, ...extraSegments] = segments;

  if (["products", "store", "settings", "profile"].includes(section ?? "")) {
    redirect("/optician/dashboard");
  }

  if (!section || !opticianSections.has(section) || extraSegments.length > 0) {
    notFound();
  }

  return (
    <WorkspacePage
      portal="optician"
      section={section}
      resourceId={resourceId}
    />
  );
}

export default function OpticianWorkspaceRoute({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  return (
    <Suspense fallback={<main className="center-page">Chargement de votre espace…</main>}>
      <OpticianWorkspaceContent params={params} />
    </Suspense>
  );
}
