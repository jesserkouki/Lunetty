"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { opticiansService } from "../../../services/opticians.service";
import { SellerProfileForm } from "./SellerProfileForm";

export function SellerProfileDialog({
  fullName,
  email,
  onClose,
}: {
  fullName: string;
  email: string;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    opticiansService
      .me()
      .then((result) => {
        if (active) setProfile(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Impossible de charger le profil professionnel.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className="opt-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="seller-profile-title"
    >
      <div className="opt-modal-card large opt-seller-profile-dialog">
        <div className="opt-modal-header">
          <div>
            <h2 id="seller-profile-title">Mon profil vendeur</h2>
            <p className="opt-modal-sub">Informations du compte et profil professionnel.</p>
          </div>
          <button
            aria-label="Fermer mon profil"
            className="opt-modal-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <div className="opt-modal-body">
          <section className="opt-card">
            <div className="opt-card-header">
              <div>
                <h3>Compte utilisateur</h3>
                <p className="opt-card-sub">Identité liée à votre compte Lunetty.</p>
              </div>
            </div>
            <div className="opt-card-body">
              <p><strong>{fullName || "Nom non renseigné"}</strong></p>
              {email && <p>{email}</p>}
              <Link className="button secondary small" href="/profile">
                Gérer mes informations de compte
              </Link>
            </div>
          </section>
          {loading && <p role="status">Chargement du profil professionnel…</p>}
          {error && <p className="error-message" role="alert">{error}</p>}
          {!loading && !error && profile !== null && (
            <SellerProfileForm
              profileData={profile}
              onUpdateProfile={async (input) => {
                const updated = await opticiansService.updateMe(input);
                setProfile(updated);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
