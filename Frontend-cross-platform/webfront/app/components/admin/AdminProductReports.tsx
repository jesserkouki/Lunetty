"use client";

import { useState } from "react";
import { Flag, Mail, ShieldAlert } from "lucide-react";
import type {
  AdminProductReport,
  AdminProductReportStatus,
} from "@/services/admin.service";

const reportStatuses: Array<[AdminProductReportStatus | "", string]> = [
  ["", "Tous les statuts"],
  ["PENDING", "À traiter"],
  ["IN_REVIEW", "En cours"],
  ["RESOLVED", "Résolus"],
  ["DISMISSED", "Rejetés"],
];

const reportTypes: Record<string, string> = {
  INAPPROPRIATE_CONTENT: "Contenu inapproprié",
  INCORRECT_INFORMATION: "Informations incorrectes",
  COUNTERFEIT: "Contrefaçon",
  SPAM: "Spam",
  OTHER: "Autre",
};

const reportStatusLabels: Record<AdminProductReportStatus, string> = {
  PENDING: "À traiter",
  IN_REVIEW: "En cours",
  RESOLVED: "Résolu",
  DISMISSED: "Rejeté",
};

export function AdminProductReports({
  reports,
  status,
  page,
  totalPages,
  saving,
  onStatusChange,
  onPageChange,
  onUpdateStatus,
  onSaveResponse,
  onRemoveProduct,
  onChangeUserStatus,
}: {
  reports: AdminProductReport[];
  status: AdminProductReportStatus | "";
  page: number;
  totalPages: number;
  saving: boolean;
  onStatusChange: (status: AdminProductReportStatus | "") => void;
  onPageChange: (page: number) => void;
  onUpdateStatus: (
    reportId: string,
    status: AdminProductReportStatus,
    response: string,
  ) => void;
  onSaveResponse: (reportId: string, response: string) => void;
  onRemoveProduct: (reportId: string, response: string) => void;
  onChangeUserStatus: (
    reportId: string,
    status: "SUSPENDU" | "DESACTIVE",
    response: string,
  ) => void;
}) {
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>(
    {},
  );

  return (
    <section className="admin-content-stack">
      <div className="admin-section-intro">
        <div>
          <h2>Signalements de produits</h2>
          <p>
            Examinez les signalements, contactez les personnes concernées et
            consignez chaque mesure de modération.
          </p>
        </div>
        <label className="admin-field-label">
          Statut
          <select
            aria-label="Filtrer les signalements par statut"
            value={status}
            onChange={(event) =>
              onStatusChange(event.target.value as AdminProductReportStatus | "")
            }
          >
            {reportStatuses.map(([value, label]) => (
              <option key={value || "all"} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {reports.length === 0 ? (
        <div className="admin-panel admin-empty">
          <span>
            <Flag size={17} />
          </span>
          <strong>Aucun signalement</strong>
          <p>Les nouveaux signalements apparaîtront ici.</p>
        </div>
      ) : (
        <div className="admin-report-list">
          {reports.map((report) => {
            const isClosed =
              report.status === "RESOLVED" || report.status === "DISMISSED";
            const isDeactivated =
              report.reportedUser?.statut === "DESACTIVE";
            const subject = `Signalement produit ${report.id}`;
            const response =
              responseDrafts[report.id] ?? report.publicResponse ?? "";

            return (
              <article className="admin-panel admin-report-card" key={report.id}>
                <header className="admin-report-heading">
                  <div>
                    <span
                      className={`admin-status-badge status-${report.status.toLowerCase()}`}
                    >
                      {reportStatusLabels[report.status]}
                    </span>
                    <h3>{report.target.title}</h3>
                    <p>
                      {reportTypes[report.type] ?? report.type}
                      {report.target.storeName
                        ? ` · ${report.target.storeName}`
                        : ""}
                      {" · "}
                      {new Date(report.createdAt).toLocaleString("fr-FR")}
                    </p>
                  </div>
                  <span className="admin-report-target">
                    {report.targetKind === "CATALOG"
                      ? "Catalogue"
                      : report.targetKind === "STOCK"
                        ? "Stock boutique"
                        : "Boutique"}
                  </span>
                </header>

                <div className="admin-report-body">
                  <div>
                    <strong>Signalé par</strong>
                    <span>
                      {report.reporter.prenom} {report.reporter.nom}
                    </span>
                    <a href={`mailto:${report.reporter.email}?subject=${encodeURIComponent(subject)}`}>
                      <Mail size={14} /> {report.reporter.email}
                    </a>
                  </div>
                  {report.reportedUser && (
                    <div>
                      <strong>Compte responsable</strong>
                      <span>
                        {report.reportedUser.prenom} {report.reportedUser.nom}
                        {` · ${statusLabel(report.reportedUser.statut)}`}
                      </span>
                      <a href={`mailto:${report.reportedUser.email}?subject=${encodeURIComponent(subject)}`}>
                        <Mail size={14} /> {report.reportedUser.email}
                      </a>
                    </div>
                  )}
                  {report.details && (
                    <p className="admin-report-details">{report.details}</p>
                  )}
                  <label className="admin-report-response">
                    Réponse visible par le déclarant
                    <textarea
                      maxLength={1000}
                      placeholder="Saisissez la réponse de l’administration…"
                      value={response}
                      onChange={(event) =>
                        setResponseDrafts((drafts) => ({
                          ...drafts,
                          [report.id]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  {report.resolutionNote && (
                    <p className="admin-report-details">
                      <strong>Note de modération :</strong>{" "}
                      {report.resolutionNote}
                    </p>
                  )}
                </div>

                <footer className="admin-report-actions">
                  {!isClosed && report.status === "PENDING" && (
                    <button
                      className="admin-button admin-button-light"
                      disabled={saving}
                      onClick={() =>
                        onUpdateStatus(report.id, "IN_REVIEW", response)
                      }
                      type="button"
                    >
                      Prendre en charge
                    </button>
                  )}
                  {!isClosed && !report.target.isRemoved && (
                    <button
                      className="admin-button admin-button-light"
                      disabled={saving}
                      onClick={() => onRemoveProduct(report.id, response)}
                      type="button"
                    >
                      Retirer le produit
                    </button>
                  )}
                  {!isClosed && report.reportedUser && !isDeactivated && (
                    <>
                      {report.reportedUser.statut !== "SUSPENDU" && (
                        <button
                          className="admin-button admin-button-light"
                          disabled={saving}
                          onClick={() =>
                            onChangeUserStatus(report.id, "SUSPENDU", response)
                          }
                          type="button"
                        >
                          <ShieldAlert size={14} /> Suspendre le compte
                        </button>
                      )}
                      <button
                        className="admin-button admin-button-light"
                        disabled={saving}
                        onClick={() =>
                          onChangeUserStatus(report.id, "DESACTIVE", response)
                        }
                        type="button"
                      >
                        Désactiver le compte
                      </button>
                    </>
                  )}
                  {!isClosed && (
                    <>
                      <button
                        className="admin-button admin-button-dark"
                        disabled={saving}
                        onClick={() =>
                          onUpdateStatus(report.id, "RESOLVED", response)
                        }
                        type="button"
                      >
                        Marquer comme résolu
                      </button>
                      <button
                        className="admin-button admin-button-quiet"
                        disabled={saving}
                        onClick={() =>
                          onUpdateStatus(report.id, "DISMISSED", response)
                        }
                        type="button"
                      >
                        Rejeter
                      </button>
                    </>
                  )}
                  <button
                    className="admin-button admin-button-light"
                    disabled={saving || response.trim().length < 1}
                    onClick={() => onSaveResponse(report.id, response)}
                    type="button"
                  >
                    Enregistrer la réponse
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}
      {totalPages > 1 && (
        <nav className="admin-report-pagination" aria-label="Pagination des signalements">
          <button
            className="admin-button admin-button-light"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            type="button"
          >
            Précédent
          </button>
          <span>
            Page {page} sur {totalPages}
          </span>
          <button
            className="admin-button admin-button-light"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            type="button"
          >
            Suivant
          </button>
        </nav>
      )}
    </section>
  );
}

function statusLabel(status: string) {
  switch (status) {
    case "ACTIVE":
      return "Actif";
    case "SUSPENDU":
      return "Suspendu";
    case "DESACTIVE":
      return "Désactivé";
    default:
      return status.replaceAll("_", " ").toLowerCase();
  }
}
