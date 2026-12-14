"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Flag } from "lucide-react";
import { ApiError } from "@/services/api";
import {
  featuresService,
  type MyProductReport,
  type ProductReportStatus,
} from "@/services/features.service";
import { useAuth } from "@/lib/auth-context";

const statusLabels: Record<ProductReportStatus, string> = {
  PENDING: "En attente",
  IN_REVIEW: "En cours d’examen",
  RESOLVED: "Traité",
  DISMISSED: "Rejeté",
};

const typeLabels: Record<string, string> = {
  INAPPROPRIATE_CONTENT: "Contenu inapproprié",
  INCORRECT_INFORMATION: "Informations incorrectes",
  COUNTERFEIT: "Contrefaçon",
  SPAM: "Spam",
  OTHER: "Autre",
};

export default function MyProductReportsPage() {
  const { status: authStatus } = useAuth();
  const [reports, setReports] = useState<MyProductReport[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadedPage, setLoadedPage] = useState<number | null>(null);
  const [error, setError] = useState("");
  const loading =
    authStatus === "authenticated" && loadedPage !== page;

  useEffect(() => {
    if (authStatus !== "authenticated") return;

    let active = true;
    featuresService
      .myProductReports(page)
      .then((result) => {
        if (!active) return;
        setReports(result.data);
        setTotalPages(result.meta.totalPages);
        setError("");
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setError(
          requestError instanceof ApiError
            ? requestError.message
            : "Impossible de charger vos signalements.",
        );
      })
      .finally(() => {
        if (active) setLoadedPage(page);
      });

    return () => {
      active = false;
    };
  }, [authStatus, page]);

  if (authStatus === "loading") {
    return <main className="min-h-screen bg-[#f7f3eb] px-5 pt-32 text-center">Chargement…</main>;
  }

  if (authStatus !== "authenticated") {
    return (
      <main className="min-h-screen bg-[#f7f3eb] px-5 pt-32">
        <section className="mx-auto max-w-xl rounded-2xl bg-white p-8 text-center shadow-sm">
          <Flag className="mx-auto mb-4 text-[#8b6a36]" />
          <h1 className="font-serif text-3xl">Mes signalements</h1>
          <p className="mt-3 text-sm text-foreground/65">
            Connectez-vous pour consulter le suivi de vos signalements.
          </p>
          <Link
            href="/sign-in"
            className="mt-6 inline-flex min-h-11 items-center justify-center bg-[#171511] px-6 text-sm font-semibold text-white"
          >
            Se connecter
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f3eb] px-5 pb-20 pt-28 text-[#211d18]">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/client/dashboard"
          className="inline-flex items-center gap-2 text-sm text-foreground/65 transition-colors hover:text-foreground"
        >
          <ArrowLeft size={16} /> Retour à mon espace
        </Link>
        <header className="mb-8 mt-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9b7840]">
            Suivi de modération
          </p>
          <h1 className="mt-2 font-serif text-4xl">Mes signalements</h1>
          <p className="mt-3 max-w-2xl text-sm text-foreground/65">
            Retrouvez les signalements envoyés depuis votre compte, leur statut
            et les réponses de l’administration.
          </p>
        </header>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-foreground/60">
            Chargement de vos signalements…
          </div>
        ) : reports.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
            <Flag className="mx-auto mb-4 text-[#8b6a36]" />
            <h2 className="font-serif text-2xl">Aucun signalement pour le moment</h2>
            <p className="mt-2 text-sm text-foreground/65">
              Les signalements envoyés apparaîtront ici avec leur statut.
            </p>
            <Link
              href="/lunettes"
              className="mt-6 inline-flex min-h-11 items-center justify-center border border-foreground/25 px-6 text-sm font-semibold"
            >
              Retourner à la collection
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {reports.map((report) => (
              <article
                key={report.id}
                className="rounded-2xl border border-black/5 bg-white p-5 shadow-sm sm:p-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9b7840]">
                      {typeLabels[report.type] ?? report.type}
                      {report.storeName ? ` · ${report.storeName}` : ""}
                    </p>
                    <h2 className="mt-2 font-serif text-2xl">{report.productTitle}</h2>
                    <p className="mt-2 text-xs text-foreground/55">
                      Envoyé le{" "}
                      {new Date(report.createdAt).toLocaleDateString("fr-FR")}
                    </p>
                  </div>
                  <span className="rounded-full bg-[#f4efe5] px-3 py-1.5 text-xs font-semibold text-[#71572e]">
                    {statusLabels[report.status]}
                  </span>
                </div>

                {report.details && (
                  <p className="mt-5 whitespace-pre-wrap text-sm text-foreground/75">
                    {report.details}
                  </p>
                )}

                <label className="mt-5 block text-sm font-semibold">
                  Réponse de l’administration
                  <textarea
                    className="mt-2 min-h-24 w-full resize-y rounded-xl border border-black/10 bg-[#fbfaf7] p-3 text-sm font-normal text-foreground/75"
                    readOnly
                    value={
                      report.response ??
                      "Aucune réponse de l’administration pour le moment."
                    }
                  />
                </label>
              </article>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <nav
            className="mt-7 flex items-center justify-center gap-4 text-sm"
            aria-label="Pagination de mes signalements"
          >
            <button
              type="button"
              className="min-h-10 border border-foreground/20 px-4 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => current - 1)}
            >
              Précédent
            </button>
            <span>
              Page {page} sur {totalPages}
            </span>
            <button
              type="button"
              className="min-h-10 border border-foreground/20 px-4 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Suivant
            </button>
          </nav>
        )}
      </div>
    </main>
  );
}
