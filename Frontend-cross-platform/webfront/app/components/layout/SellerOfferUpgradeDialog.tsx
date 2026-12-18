"use client";

import { useEffect, useState } from "react";
import { Network, X } from "lucide-react";
import type { SellerOffer, SellerOfferSnapshot } from "@/lib/auth";
import { ApiError } from "@/services/api";
import { sellerOffersService } from "@/services/seller-offers.service";

export function SellerOfferUpgradeDialog({
  onClose,
  onSelected,
}: {
  onClose: () => void;
  onSelected: (snapshot: SellerOfferSnapshot) => void;
}) {
  const [offers, setOffers] = useState<SellerOffer[]>([]);
  const [selectedAddons, setSelectedAddons] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [savingPlanId, setSavingPlanId] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    sellerOffersService
      .available()
      .then((availableOffers) => {
        if (active) setOffers(availableOffers);
      })
      .catch((reason: unknown) => {
        if (active) {
          setLoadError(
            reason instanceof ApiError
              ? reason.message
              : "Impossible de charger les offres vendeur.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const selectOffer = async (offer: SellerOffer) => {
    setSavingPlanId(offer.id);
    setError("");
    try {
      const snapshot = await sellerOffersService.select(
        offer.id,
        selectedAddons[offer.id] ?? [],
      );
      onSelected(snapshot);
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.message
          : "Cette offre n’a pas pu être activée.",
      );
      setSavingPlanId("");
    }
  };

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-[100] flex items-center justify-center bg-lunetty-ink/60 p-2 backdrop-blur-[2px] sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !savingPlanId) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="seller-upgrade-title"
        data-lenis-prevent
        className="flex max-h-[calc(100dvh-1rem)] w-full max-w-[1380px] flex-col overflow-hidden rounded-3xl border border-lunetty-line bg-lunetty-cream text-lunetty-ink shadow-2xl sm:max-h-[calc(100dvh-2rem)]"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-lunetty-line px-5 py-4 sm:px-7">
          <h2 id="seller-upgrade-title" className="text-lg font-semibold">Offres vendeur</h2>
          <button
            type="button"
            aria-label="Fermer les offres"
            onClick={onClose}
            disabled={Boolean(savingPlanId)}
            className="grid size-10 place-items-center rounded-full border border-lunetty-line transition hover:bg-lunetty-surface disabled:opacity-50"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <div
          data-lenis-prevent
          className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6 pt-5 sm:px-7 sm:pb-8 sm:pt-6"
        >
          <h3 className="text-center font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            Choisissez l’offre adaptée à votre boutique
          </h3>
          <p className="mx-auto mb-8 mt-3 max-w-2xl text-center text-sm leading-6 text-lunetty-muted">
            Toutes les offres incluent la vente de lunettes. L’accès à l’Espace Pro et à l’assistant IA dépend de l’offre sélectionnée.
          </p>

          {loading ? (
            <p className="py-12 text-center text-sm text-lunetty-muted" role="status">Chargement des offres…</p>
          ) : loadError ? (
            <div className="mx-auto max-w-2xl rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoadError("");
                  setLoading(true);
                  setLoadAttempt((attempt) => attempt + 1);
                }}
                className="mt-3 font-semibold underline underline-offset-2"
              >
                Réessayer
              </button>
            </div>
          ) : offers.length === 0 ? (
            <p className="py-12 text-center text-sm text-lunetty-muted" role="status">Aucune offre active n’est disponible pour le moment.</p>
          ) : (
            <div className="mx-auto grid max-w-[1240px] gap-5 md:grid-cols-2 xl:grid-cols-3">
              {offers.map((offer) => {
                const addonIds = selectedAddons[offer.id] ?? [];
                const total = offer.price + offer.addons
                  .filter((addon) => addonIds.includes(addon.id))
                  .reduce((sum, addon) => sum + addon.price, 0);
                return (
                  <article key={offer.id} className="flex flex-col overflow-hidden rounded-2xl border border-lunetty-line bg-lunetty-surface shadow-[0_3px_12px_rgba(0,0,0,0.08)]">
                    <div className="flex-1 p-6 sm:p-7">
                      <Network aria-hidden="true" className="mb-5 text-lunetty-gold" size={46} strokeWidth={1.2} />
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h4 className="text-2xl font-semibold">{offer.name}</h4>
                          {offer.badge && <span className="mt-2 inline-flex rounded-full bg-lunetty-gold/20 px-2.5 py-1 text-xs font-semibold text-lunetty-ink">{offer.badge}</span>}
                        </div>
                      </div>
                      <p className="mt-1 min-h-10 text-sm leading-5 text-lunetty-muted">
                        {offer.description || "Pour accompagner le développement de votre boutique."}
                      </p>
                      <p className="mt-5 flex min-h-14 items-baseline gap-2">
                        <strong className="text-4xl font-semibold tracking-tight">{formatPrice(total)} DT</strong>
                        <span className="text-sm leading-4 text-lunetty-muted">{periodLabel(offer.billingPeriod)}</span>
                      </p>
                      <button
                        type="button"
                        disabled={Boolean(savingPlanId)}
                        onClick={() => void selectOffer(offer)}
                        className={`mt-4 min-h-11 w-full rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          total === 0
                            ? "border border-lunetty-line bg-lunetty-cream text-lunetty-ink hover:bg-lunetty-gold/20"
                            : "bg-lunetty-ink text-lunetty-cream hover:opacity-90"
                        }`}
                      >
                        {savingPlanId === offer.id ? "Activation…" : "Choisir cette offre"}
                      </button>
                      <p className="mt-2 min-h-5 text-center text-xs text-lunetty-muted">
                        {total > 0 ? billingLabel(offer.billingPeriod) : "Vente de lunettes incluse"}
                      </p>
                      <ul className="mt-5 space-y-2.5 border-t border-lunetty-line pt-5 text-sm leading-5 text-lunetty-muted">
                        <li className="flex gap-2"><span aria-hidden="true">✓</span> Vente de lunettes incluse</li>
                        <li className="flex gap-2">
                          <span aria-hidden="true">{offer.features.stock_management ? "✓" : "—"}</span>
                          Accès complet à l’Espace Pro
                        </li>
                        <li className="flex gap-2">
                          <span aria-hidden="true">{offer.features.ai_assistant ? "✓" : "—"}</span>
                          Assistant IA
                        </li>
                        {offer.addons
                          .filter((addon) => addonIds.includes(addon.id))
                          .map((addon) => (
                            <li key={addon.id} className="flex gap-2">
                              <span aria-hidden="true">✓</span>
                              {addon.name} inclus
                            </li>
                          ))}
                      </ul>
                      {offer.addons.length > 0 && (
                        <fieldset className="mt-5 space-y-2 border-t border-lunetty-line pt-4">
                          <legend className="mb-2 text-sm font-semibold">Options facultatives</legend>
                          {offer.addons.map((addon) => (
                            <label key={addon.id} className="flex items-center justify-between gap-3 text-sm">
                              <span className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={addonIds.includes(addon.id)}
                                  disabled={Boolean(savingPlanId)}
                                  onChange={(event) => {
                                    setSelectedAddons((current) => ({
                                      ...current,
                                      [offer.id]: event.target.checked
                                        ? [...addonIds, addon.id]
                                        : addonIds.filter((id) => id !== addon.id),
                                    }));
                                  }}
                                  className="size-4 accent-lunetty-gold"
                                />
                                {addon.name}
                              </span>
                              <span className="text-lunetty-muted">+{addon.price} DT</span>
                            </label>
                          ))}
                        </fieldset>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
          <p className="mt-6 text-center text-xs text-lunetty-muted">
            La sélection active immédiatement l’offre choisie. Vous pouvez fermer cette fenêtre et conserver votre offre actuelle.
          </p>
        </div>
      </section>
    </div>
  );
}

function periodLabel(period: SellerOffer["billingPeriod"]) {
  if (period === "MENSUEL") return "par mois";
  if (period === "ANNUEL") return "par an";
  return "paiement unique";
}

function billingLabel(period: SellerOffer["billingPeriod"]) {
  if (period === "MENSUEL") return "Facturation mensuelle";
  if (period === "ANNUEL") return "Facturation annuelle";
  return "Paiement unique";
}

function formatPrice(price: number) {
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(price);
}
