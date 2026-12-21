"use client";

import { useCallback, useEffect, useState } from "react";
import { storesService } from "../../../services/stores.service";
import { StoreSettingsForm } from "./StoreSettingsForm";

export function StoreSettingsDialog({
  storeId,
  canArchive,
  onClose,
  onArchived,
}: {
  storeId: string;
  canArchive: boolean;
  onClose: () => void;
  onArchived: () => void;
}) {
  const [store, setStore] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    storesService
      .manage(storeId)
      .then((result) => {
        if (active) setStore(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Impossible de charger les paramètres de la boutique.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [storeId]);

  const handleClose = useCallback(() => {
    if (dirty && !window.confirm("Vous avez des modifications non enregistrées. Fermer sans les enregistrer ?")) {
      return;
    }
    onClose();
  }, [dirty, onClose]);

  async function updateStore(input: Record<string, unknown>) {
    await storesService.update(storeId, input);
  }

  async function uploadImage(type: "logo" | "cover", file: File) {
    const result = await storesService.uploadBrandingImage(storeId, type, file);
    if (typeof result.url !== "string") {
      throw new Error("Le serveur n’a pas renvoyé l’URL de l’image.");
    }
    return result.url;
  }

  async function archiveStore() {
    await storesService.archive(storeId);
    onArchived();
  }

  return (
    <div
      className="opt-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-settings-title"
    >
      <div className="opt-modal-card large opt-store-settings-dialog">
        <div className="opt-modal-header">
          <div>
            <h2 id="store-settings-title">Paramètres de la boutique</h2>
            <p className="opt-modal-sub">Coordonnées, présentation et identité visuelle.</p>
          </div>
          <button
            aria-label="Fermer les paramètres de la boutique"
            className="opt-modal-close"
            onClick={handleClose}
            type="button"
          >
            ×
          </button>
        </div>
        <div className="opt-modal-body opt-store-settings-body">
          {loading && <p role="status">Chargement des paramètres…</p>}
          {error && <p className="error-message" role="alert">{error}</p>}
          {!loading && !error && store !== null && (
            <StoreSettingsForm
              storeData={store}
              storeId={storeId}
              canArchive={canArchive}
              onUpdateStore={updateStore}
              onUploadImage={uploadImage}
              onArchiveStore={archiveStore}
              onDirtyChange={setDirty}
            />
          )}
        </div>
      </div>
    </div>
  );
}
