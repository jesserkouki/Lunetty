"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminService,
  type AdminVendorApplication,
} from "@/services/admin.service";
import { ApiError } from "@/services/api";

export function AdminVendorApplications() {
  const [applications, setApplications] = useState<AdminVendorApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadApplications = useCallback(async () => {
    setError("");
    try {
      setApplications(await adminService.vendorApplications());
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "Impossible de charger les demandes vendeur.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadApplications());
  }, [loadApplications]);

  const downloadDocument = async (
    applicationId: string,
    documentId: string,
    fileName: string,
  ) => {
    setError("");
    try {
      const blob = await adminService.vendorApplicationDocument(
        applicationId,
        documentId,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "Impossible de télécharger ce justificatif.",
      );
    }
  };

  const reviewApplication = async (
    applicationId: string,
    status: "APPROVED" | "REJECTED",
  ) => {
    const reason = window.prompt(
      status === "APPROVED"
        ? "Motif de l’approbation :"
        : "Motif du refus :",
    );
    if (!reason?.trim()) return;

    setBusyId(applicationId);
    setError("");
    setNotice("");
    try {
      await adminService.reviewVendorApplication(
        applicationId,
        status,
        reason.trim(),
      );
      setNotice(
        status === "APPROVED"
          ? "La demande a été approuvée."
          : "La demande a été refusée.",
      );
      await loadApplications();
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "La décision n’a pas pu être enregistrée.",
      );
    } finally {
      setBusyId("");
    }
  };

  return (
    <section className="admin-panel" aria-labelledby="vendor-applications-title">
      <header className="admin-panel-heading">
        <div>
          <h3 id="vendor-applications-title">Demandes vendeur</h3>
          <p>Examinez les informations et justificatifs avant de décider.</p>
        </div>
        <button
          type="button"
          className="admin-button admin-button-light"
          onClick={() => void loadApplications()}
          disabled={loading || Boolean(busyId)}
        >
          Actualiser
        </button>
      </header>

      {error && <p className="admin-message is-error" role="alert">{error}</p>}
      {notice && <p className="admin-message is-success" role="status">{notice}</p>}
      {loading ? (
        <p className="admin-empty" role="status">Chargement des demandes…</p>
      ) : applications.length === 0 ? (
        <p className="admin-empty">Aucune demande en attente.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-vendor-applications-table">
            <thead>
              <tr>
                <th>Boutique</th>
                <th>Vendeur</th>
                <th>Offre choisie</th>
                <th>Adresse</th>
                <th>Justificatifs</th>
                <th>Reçue le</th>
                <th>Décision</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((application) => (
                <tr key={application.id}>
                  <td><strong>{application.nom_magasin}</strong></td>
                  <td>
                    <strong>{application.utilisateur.prenom} {application.utilisateur.nom}</strong>
                    <br />
                    <a href={`mailto:${application.utilisateur.email}`}>
                      {application.utilisateur.email}
                    </a>
                    {application.utilisateur.telephone && (
                      <>
                        <br />
                        <a href={`tel:${application.utilisateur.telephone}`}>
                          {application.utilisateur.telephone}
                        </a>
                      </>
                    )}
                  </td>
                  <td>
                    {application.utilisateur.offre_vendeur_snapshot ? (
                      <>
                        <strong>{application.utilisateur.offre_vendeur_snapshot.planName}</strong>
                        <br />
                        Base : {application.utilisateur.offre_vendeur_snapshot.price} DT / {periodLabel(application.utilisateur.offre_vendeur_snapshot.billingPeriod)}
                        {application.utilisateur.offre_vendeur_snapshot.addons.length > 0 && (
                          <ul className="admin-vendor-documents">
                            {application.utilisateur.offre_vendeur_snapshot.addons.map((addon) => (
                              <li key={addon.name}>{addon.name} (+{addon.price} DT)</li>
                            ))}
                          </ul>
                        )}
                        <strong>Total : {application.utilisateur.offre_vendeur_snapshot.totalPrice} DT</strong>
                      </>
                    ) : (
                      "Aucune offre enregistrée"
                    )}
                  </td>
                  <td>
                    {application.adresse_ligne_1}
                    <br />
                    {[application.adresse_code_postal, application.adresse_ville, application.adresse_region]
                      .filter(Boolean)
                      .join(", ")}
                  </td>
                  <td>
                    {application.documents.length === 0 ? (
                      "Aucun"
                    ) : (
                      <ul className="admin-vendor-documents">
                        {application.documents.map((document) => (
                          <li key={document.id}>
                            <button
                              type="button"
                              className="admin-text-button"
                              onClick={() =>
                                void downloadDocument(
                                  application.id,
                                  document.id,
                                  document.nom_fichier,
                                )
                              }
                              disabled={Boolean(busyId)}
                            >
                              {document.nom_fichier}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td>{new Date(application.cree_le).toLocaleDateString("fr-FR")}</td>
                  <td>
                    <div className="admin-vendor-decision-actions">
                      <button
                        type="button"
                        className="admin-button admin-button-dark"
                        onClick={() => void reviewApplication(application.id, "APPROVED")}
                        disabled={Boolean(busyId)}
                      >
                        {busyId === application.id ? "Enregistrement…" : "Approuver"}
                      </button>
                      <button
                        type="button"
                        className="admin-button admin-button-light"
                        onClick={() => void reviewApplication(application.id, "REJECTED")}
                        disabled={Boolean(busyId)}
                      >
                        Refuser
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function periodLabel(period: "MENSUEL" | "ANNUEL" | "UNIQUE") {
  if (period === "MENSUEL") return "mois";
  if (period === "ANNUEL") return "an";
  return "une fois";
}
