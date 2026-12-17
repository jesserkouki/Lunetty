"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus } from "lucide-react";
import {
  adminService,
  type AdminSellerOffer,
} from "@/services/admin.service";
import { ApiError } from "@/services/api";

type OfferDraft = {
  id?: string;
  name: string;
  description: string;
  price: string;
  billingPeriod: AdminSellerOffer["billingPeriod"];
  badge: string;
  displayOrder: string;
  status: "ACTIVE" | "INACTIVE";
  features: Record<string, boolean>;
  addons: Array<{
    name: string;
    price: string;
    featureKey: string;
    displayOrder: string;
    active: boolean;
  }>;
};

const initialFeatures = {
  glasses_sales: true,
  stock_management: false,
  ai_assistant: false,
};

function emptyDraft(): OfferDraft {
  return {
    name: "",
    description: "",
    price: "0",
    billingPeriod: "MENSUEL",
    badge: "",
    displayOrder: "0",
    status: "ACTIVE",
    features: { ...initialFeatures },
    addons: [],
  };
}

function editDraft(offer: AdminSellerOffer): OfferDraft {
  return {
    id: offer.id,
    name: offer.name,
    description: offer.description ?? "",
    price: String(offer.price),
    billingPeriod: offer.billingPeriod,
    badge: offer.badge ?? "",
    displayOrder: String(offer.displayOrder),
    status: offer.status === "ACTIVE" ? "ACTIVE" : "INACTIVE",
    features: { ...offer.features },
    addons: offer.addons.map((addon) => ({
      name: addon.name,
      price: String(addon.price),
      featureKey: addon.featureKey,
      displayOrder: String(addon.displayOrder),
      active: addon.active,
    })),
  };
}

export function AdminSellerOffers() {
  const [offers, setOffers] = useState<AdminSellerOffer[]>([]);
  const [draft, setDraft] = useState<OfferDraft | null>(null);
  const [featureKey, setFeatureKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadOffers = useCallback(async () => {
    setError("");
    try {
      setOffers(await adminService.sellerOffers());
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "Impossible de charger les offres vendeur.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadOffers());
  }, [loadOffers]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const input = {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        price: Number(draft.price),
        billingPeriod: draft.billingPeriod,
        badge: draft.badge.trim() || null,
        displayOrder: Number(draft.displayOrder),
        status: draft.status,
        features: draft.features,
        addons: draft.addons.map((addon, index) => ({
          name: addon.name.trim(),
          price: Number(addon.price),
          featureKey: addon.featureKey,
          displayOrder: Number(addon.displayOrder || index),
          active: addon.active,
        })),
      };
      if (draft.id) {
        await adminService.updateSellerOffer(draft.id, input);
      } else {
        await adminService.createSellerOffer(input);
      }
      setNotice(draft.id ? "Offre vendeur mise à jour." : "Offre vendeur créée.");
      setDraft(null);
      await loadOffers();
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "L’offre n’a pas pu être enregistrée.",
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (offer: AdminSellerOffer) => {
    setError("");
    setNotice("");
    try {
      await adminService.setSellerOfferStatus(
        offer.id,
        offer.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      );
      setNotice(offer.status === "ACTIVE" ? "Offre désactivée." : "Offre activée.");
      await loadOffers();
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "Le statut de l’offre n’a pas pu être modifié.",
      );
    }
  };

  const archive = async (offer: AdminSellerOffer) => {
    if (!window.confirm(`Archiver l’offre « ${offer.name} » ?`)) return;
    setError("");
    setNotice("");
    try {
      await adminService.archiveSellerOffer(offer.id);
      setNotice("Offre archivée. Les choix déjà enregistrés restent inchangés.");
      await loadOffers();
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "L’offre n’a pas pu être archivée.",
      );
    }
  };

  const addFeature = () => {
    const key = featureKey.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!/^[a-z][a-z0-9_]{1,99}$/.test(key)) {
      setError("Utilisez une clé de fonctionnalité valide (ex. gestion_rendez_vous).");
      return;
    }
    if (!draft || key in draft.features) {
      setError("Cette fonctionnalité existe déjà dans l’offre.");
      return;
    }
    setDraft({ ...draft, features: { ...draft.features, [key]: false } });
    setFeatureKey("");
    setError("");
  };

  return (
    <section className="admin-panel" aria-labelledby="seller-offers-title">
      <header className="admin-panel-heading">
        <div>
          <h3 id="seller-offers-title">Offres vendeur</h3>
          <p>Les modifications s’appliquent aux nouvelles inscriptions; les choix existants sont conservés.</p>
        </div>
        {!draft && (
          <button
            type="button"
            className="admin-button admin-button-dark"
            onClick={() => {
              setDraft(emptyDraft());
              setNotice("");
              setError("");
            }}
          >
            <Plus size={16} /> Nouvelle offre
          </button>
        )}
      </header>

      {error && <p className="admin-message is-error" role="alert">{error}</p>}
      {notice && <p className="admin-message is-success" role="status">{notice}</p>}

      {draft && (
        <form className="admin-modal-form" onSubmit={(event) => void save(event)}>
          <div className="admin-form-grid">
            <label className="admin-field-label">
              Nom
              <input
                required
                maxLength={100}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="admin-field-label">
              Prix (DT)
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={draft.price}
                onChange={(event) => setDraft({ ...draft, price: event.target.value })}
              />
            </label>
            <label className="admin-field-label">
              Période
              <select
                value={draft.billingPeriod}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    billingPeriod: event.target.value as OfferDraft["billingPeriod"],
                  })
                }
              >
                <option value="MENSUEL">Mensuelle</option>
                <option value="ANNUEL">Annuelle</option>
                <option value="UNIQUE">Paiement unique</option>
              </select>
            </label>
            <label className="admin-field-label">
              Ordre d’affichage
              <input
                required
                type="number"
                min="0"
                step="1"
                value={draft.displayOrder}
                onChange={(event) =>
                  setDraft({ ...draft, displayOrder: event.target.value })
                }
              />
            </label>
            <label className="admin-field-label">
              Badge mis en avant
              <input
                maxLength={60}
                value={draft.badge}
                onChange={(event) => setDraft({ ...draft, badge: event.target.value })}
              />
            </label>
            <label className="admin-field-label">
              Statut
              <select
                value={draft.status}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    status: event.target.value as OfferDraft["status"],
                  })
                }
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Désactivée</option>
              </select>
            </label>
            <label className="admin-field-label admin-field-full">
              Description courte
              <textarea
                maxLength={500}
                rows={2}
                value={draft.description}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
              />
            </label>
          </div>

          <fieldset className="admin-form-section">
            <legend>Fonctionnalités incluses</legend>
            <div className="admin-form-grid">
              {Object.entries(draft.features).map(([key, enabled]) => (
                <label key={key} className="admin-field-label">
                  <span>{featureLabel(key)}</span>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        features: {
                          ...draft.features,
                          [key]: event.target.checked,
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="admin-inline-form">
              <input
                aria-label="Nouvelle clé de fonctionnalité"
                placeholder="Nouvelle fonctionnalité"
                value={featureKey}
                onChange={(event) => setFeatureKey(event.target.value)}
              />
              <button
                type="button"
                className="admin-button admin-button-light"
                onClick={addFeature}
              >
                Ajouter
              </button>
            </div>
          </fieldset>

          <fieldset className="admin-form-section">
            <legend>Options facultatives</legend>
            {draft.addons.map((addon, index) => (
              <div className="admin-form-grid" key={`${index}-${addon.featureKey}`}>
                <label className="admin-field-label">
                  Nom de l’option
                  <input
                    required
                    maxLength={100}
                    value={addon.name}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        addons: draft.addons.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, name: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
                <label className="admin-field-label">
                  Prix (DT)
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={addon.price}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        addons: draft.addons.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, price: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
                <label className="admin-field-label">
                  Fonctionnalité activée
                  <select
                    required
                    value={addon.featureKey}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        addons: draft.addons.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, featureKey: event.target.value }
                            : item,
                        ),
                      })
                    }
                  >
                    {Object.entries(draft.features)
                      .filter(([key, enabled]) => !enabled || key === addon.featureKey)
                      .map(([key]) => (
                        <option key={key} value={key}>{featureLabel(key)}</option>
                      ))}
                  </select>
                </label>
                <label className="admin-field-label">
                  Ordre
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={addon.displayOrder}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        addons: draft.addons.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, displayOrder: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
                <label className="admin-field-label">
                  Active
                  <input
                    type="checkbox"
                    checked={addon.active}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        addons: draft.addons.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, active: event.target.checked }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
                <button
                  type="button"
                  className="admin-button admin-button-quiet"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      addons: draft.addons.filter((_, itemIndex) => itemIndex !== index),
                    })
                  }
                >
                  Retirer
                </button>
              </div>
            ))}
            <button
              type="button"
              className="admin-button admin-button-light"
              onClick={() =>
                setDraft({
                  ...draft,
                  addons: [
                    ...draft.addons,
                    {
                      name: "",
                      price: "0",
                      featureKey:
                        Object.entries(draft.features).find(([, enabled]) => !enabled)?.[0] ?? "",
                      displayOrder: String(draft.addons.length),
                      active: true,
                    },
                  ],
                })
              }
              disabled={!Object.values(draft.features).some((enabled) => !enabled)}
            >
              <Plus size={15} /> Ajouter une option
            </button>
          </fieldset>

          <div className="admin-modal-actions">
            <button
              type="button"
              className="admin-button admin-button-light"
              onClick={() => setDraft(null)}
              disabled={saving}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="admin-button admin-button-dark"
              disabled={saving}
            >
              {saving ? "Enregistrement…" : draft.id ? "Enregistrer l’offre" : "Créer l’offre"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="admin-empty" role="status">Chargement des offres…</p>
      ) : offers.length === 0 ? (
        <p className="admin-empty">Aucune offre vendeur.</p>
      ) : (
        <div className="admin-offer-list">
          {offers.map((offer) => (
            <article key={offer.id} className="admin-plan-card">
              <div className="admin-plan-card-heading">
                <div>
                  <h4>{offer.name} {offer.badge && <span>{offer.badge}</span>}</h4>
                  <p>{offer.description || "Aucune description."}</p>
                </div>
                <strong>{offer.price} DT / {periodLabel(offer.billingPeriod)}</strong>
              </div>
              <p>Ordre : {offer.displayOrder} · Statut : {statusLabel(offer.status)}</p>
              <ul>
                {Object.entries(offer.features).map(([key, enabled]) => (
                  <li key={key}>{enabled ? "✓" : "—"} {featureLabel(key)}</li>
                ))}
              </ul>
              {offer.addons.length > 0 && (
                <p>
                  Options : {offer.addons.map((addon) =>
                    `${addon.name} (+${addon.price} DT)`,
                  ).join(" · ")}
                </p>
              )}
              {offer.status !== "ARCHIVEE" && (
                <div className="admin-modal-actions">
                  <button
                    type="button"
                    className="admin-button admin-button-light"
                    onClick={() => {
                      setDraft(editDraft(offer));
                      setError("");
                      setNotice("");
                    }}
                  >
                    <Pencil size={14} /> Modifier
                  </button>
                  <button
                    type="button"
                    className="admin-button admin-button-quiet"
                    onClick={() => void toggleStatus(offer)}
                  >
                    {offer.status === "ACTIVE" ? "Désactiver" : "Activer"}
                  </button>
                  <button
                    type="button"
                    className="admin-button admin-button-quiet"
                    onClick={() => void archive(offer)}
                  >
                    Archiver
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function featureLabel(key: string) {
  const labels: Record<string, string> = {
    glasses_sales: "Vente de lunettes",
    stock_management: "Gestion du stock",
    ai_assistant: "Assistant IA",
  };
  return labels[key] ?? key.replace(/_/g, " ");
}

function periodLabel(period: AdminSellerOffer["billingPeriod"]) {
  if (period === "MENSUEL") return "mois";
  if (period === "ANNUEL") return "an";
  return "une fois";
}

function statusLabel(status: AdminSellerOffer["status"]) {
  if (status === "ACTIVE") return "Active";
  if (status === "ARCHIVEE") return "Archivée";
  return "Désactivée";
}
