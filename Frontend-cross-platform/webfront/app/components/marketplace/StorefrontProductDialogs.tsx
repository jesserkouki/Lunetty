"use client";

import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import type { Frame } from "../../lib/marketplace-types";
import { storefrontProductsService } from "../../../services/storefront-products.service";

const CONDITION_OPTIONS = [
  { value: "NEUF", label: "Neuf" },
  { value: "TRES_BON_ETAT", label: "Très bon état" },
  { value: "BON_ETAT", label: "Bon état" },
  { value: "ETAT_CORRECT", label: "État correct" },
];

function DialogShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/60 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="my-auto max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 text-lunetty-ink shadow-2xl sm:p-8"
        data-lenis-prevent
      >
        {children}
      </section>
    </div>
  );
}

export function StorefrontProductEditDialog({
  frame,
  onClose,
  onSaved,
}: {
  frame: Frame;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(frame.name);
  const [description, setDescription] = useState(frame.description);
  const [category, setCategory] = useState(frame.category);
  const [color, setColor] = useState(frame.color);
  const [condition, setCondition] = useState(
    () =>
      CONDITION_OPTIONS.find(
        (option) =>
          option.value === frame.condition || option.label === frame.condition,
      )?.value ?? "NEUF",
  );
  const [includesLenses, setIncludesLenses] = useState(
    frame.includesLenses ?? false,
  );
  const [price, setPrice] = useState(String(frame.price));
  const [originalPrice, setOriginalPrice] = useState(
    frame.originalPrice === undefined ? "" : String(frame.originalPrice),
  );
  const [issue, setIssue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const salePrice = Number(price);
    const comparePrice = originalPrice.trim()
      ? Number(originalPrice)
      : null;
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      setIssue("Saisissez un prix de vente valide.");
      return;
    }
    if (
      comparePrice !== null &&
      (!Number.isFinite(comparePrice) || comparePrice <= salePrice)
    ) {
      setIssue("Le prix d’origine doit être supérieur au prix de vente.");
      return;
    }

    setSaving(true);
    setIssue(null);
    try {
      await storefrontProductsService.update(frame.storeId, frame.productId, {
        title: title.trim(),
        description: description.trim(),
        category: category.trim(),
        includesLenses,
        color: color.trim() || null,
        condition,
        price: salePrice,
        originalPrice: comparePrice,
      });
      await onSaved();
      onClose();
    } catch (cause) {
      setIssue(
        cause instanceof Error
          ? cause.message
          : "Le produit n’a pas pu être modifié. Réessayez.",
      );
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "mt-2 min-h-11 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-3 text-sm text-lunetty-ink outline-none focus:border-lunetty-gold-dark focus:ring-2 focus:ring-lunetty-gold/30";
  const labelClass = "block text-sm font-semibold";

  return (
    <DialogShell title={`Modifier ${frame.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lunetty-gold-dark">
          Gestion du produit
        </p>
        <h2 className="mt-2 font-sans text-3xl font-semibold">
          Modifier le produit
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className={`${labelClass} sm:col-span-2`}>
            Nom du produit
            <input
              required
              minLength={2}
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Catégorie
            <input
              required
              minLength={2}
              maxLength={100}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Couleur
            <input
              maxLength={80}
              value={color}
              onChange={(event) => setColor(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            État
            <select
              value={condition}
              onChange={(event) => setCondition(event.target.value)}
              className={inputClass}
            >
              {CONDITION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className={`${labelClass} flex cursor-pointer items-start gap-3 rounded-2xl border border-lunetty-line bg-lunetty-cream p-4 sm:col-span-2`}>
            <input
              type="checkbox"
              checked={includesLenses}
              onChange={(event) => setIncludesLenses(event.target.checked)}
              className="mt-1 h-4 w-4 accent-lunetty-gold-dark"
            />
            <span>
              <span className="block">Les verres sont inclus dans le prix</span>
              <span className="mt-1 block text-xs font-normal text-lunetty-muted">
                Sinon, le produit sera indiqué comme monture seule.
              </span>
            </span>
          </label>
          <label className={labelClass}>
            Prix de vente
            <input
              required
              type="number"
              min="0.001"
              step="0.001"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Prix d’origine
            <input
              type="number"
              min="0.001"
              step="0.001"
              value={originalPrice}
              onChange={(event) => setOriginalPrice(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className={`${labelClass} sm:col-span-2`}>
            Description
            <textarea
              required
              minLength={2}
              maxLength={5000}
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={`${inputClass} py-3`}
            />
          </label>
        </div>
        {issue && (
          <p role="alert" className="mt-4 text-sm font-medium text-red-700">
            {issue}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-11 rounded-full border border-lunetty-line px-5 text-sm font-semibold"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 rounded-full bg-lunetty-ink px-5 text-sm font-semibold text-white disabled:opacity-60 dark:bg-lunetty-gold dark:text-lunetty-ink"
          >
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}

export function StorefrontProductDeleteDialog({
  frame,
  onClose,
  onDeleted,
}: {
  frame: Frame;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const [issue, setIssue] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    setIssue(null);
    try {
      await storefrontProductsService.remove(frame.storeId, frame.productId);
      await onDeleted();
      onClose();
    } catch (cause) {
      await onDeleted();
      setIssue(
        cause instanceof Error
          ? cause.message
          : "Le produit n’a pas pu être supprimé. Réessayez.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DialogShell title={`Supprimer ${frame.name}`} onClose={onClose}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-700">
        Suppression du produit
      </p>
      <h2 className="mt-2 font-sans text-3xl font-semibold">
        Supprimer ce produit ?
      </h2>
      <p className="mt-4 text-sm leading-6 text-lunetty-muted">
        « {frame.name} » ne sera plus visible sur votre boutique. Cette action
        est définitive.
      </p>
      {issue && (
        <p role="alert" className="mt-4 text-sm font-medium text-red-700">
          {issue}
        </p>
      )}
      <div className="mt-7 flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={deleting}
          className="min-h-11 rounded-full border border-lunetty-line px-5 text-sm font-semibold"
        >
          Annuler
        </button>
        <button
          type="button"
          onClick={() => void remove()}
          disabled={deleting}
          className="min-h-11 rounded-full bg-red-700 px-5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {deleting ? "Suppression…" : "Supprimer"}
        </button>
      </div>
    </DialogShell>
  );
}
