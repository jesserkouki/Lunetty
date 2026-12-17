"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ImagePlus, Upload, X } from "lucide-react";
import { storesService } from "../../../services/stores.service";
import type { JsonRecord } from "../../../services/api";
import BrandingImageEditor from "../optician/BrandingImageEditor";

type BrandingImageType = "logo" | "cover";

type StorefrontShopEditDialogProps = {
  storeId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

export function StorefrontShopEditDialog({
  storeId,
  onClose,
  onSaved,
}: StorefrontShopEditDialogProps) {
  const [values, setValues] = useState({
    nom: "",
    description: "",
    email: "",
    telephone: "",
    url_site_web: "",
    adresse_ligne_1: "",
    adresse_ville: "",
    adresse_region: "",
    adresse_code_postal: "",
  });
  const [logo, setLogo] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [currentLogo, setCurrentLogo] = useState("");
  const [currentCover, setCurrentCover] = useState("");
  const [logoPreview, setLogoPreview] = useState("");
  const [coverPreview, setCoverPreview] = useState("");
  const [imageEdit, setImageEdit] = useState<{
    type: BrandingImageType;
    file: File;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const logoInput = useRef<HTMLInputElement | null>(null);
  const coverInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    storesService.manage(storeId).then((result) => {
      if (!active) return;
      const store = result as JsonRecord;
      const address = Array.isArray(store.adresses)
        ? store.adresses[0] as JsonRecord | undefined
        : undefined;
      setValues({
        nom: stringValue(store.nom),
        description: stringValue(store.description),
        email: stringValue(store.email),
        telephone: stringValue(store.telephone),
        url_site_web: stringValue(store.url_site_web),
        adresse_ligne_1: stringValue(address?.ligne_1),
        adresse_ville: stringValue(address?.ville),
        adresse_region: stringValue(address?.region),
        adresse_code_postal: stringValue(address?.code_postal),
      });
      setCurrentLogo(stringValue(store.url_logo));
      setCurrentCover(stringValue(store.url_image_couverture));
    }).catch((cause: unknown) => {
      if (active) {
        setError(cause instanceof Error ? cause.message : "Impossible de charger votre boutique.");
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [storeId]);

  useEffect(() => {
    if (!logoPreview) return;
    return () => URL.revokeObjectURL(logoPreview);
  }, [logoPreview]);

  useEffect(() => {
    if (!coverPreview) return;
    return () => URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  const change = (field: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const applyEditedImage = async (type: BrandingImageType, file: File) => {
    const preview = URL.createObjectURL(file);
    if (type === "logo") {
      setLogo(file);
      setLogoPreview(preview);
    } else {
      setCover(file);
      setCoverPreview(preview);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const updates: Record<string, unknown> = {
        nom: values.nom.trim(),
        description: values.description.trim(),
        email: values.email.trim() || null,
        telephone: values.telephone.trim() || null,
        url_site_web: values.url_site_web.trim() || null,
        adresse_ligne_1: values.adresse_ligne_1.trim(),
        adresse_ville: values.adresse_ville.trim(),
        adresse_region: values.adresse_region.trim() || null,
        adresse_code_postal: values.adresse_code_postal.trim() || null,
      };
      if (logo) {
        const uploaded = await storesService.uploadBrandingImage(storeId, "logo", logo);
        updates.url_logo = uploaded.url;
      }
      if (cover) {
        const uploaded = await storesService.uploadBrandingImage(storeId, "cover", cover);
        updates.url_image_couverture = uploaded.url;
      }
      await storesService.update(storeId, updates);
      await onSaved();
      onClose();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "La boutique n’a pas pu être mise à jour.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-lenis-prevent
      className="fixed inset-0 z-[100] overflow-y-auto overscroll-y-contain bg-black/65 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-store-title"
        data-lenis-prevent
        className="mx-auto my-4 max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto overscroll-y-contain rounded-3xl border border-lunetty-line bg-lunetty-cream p-5 text-lunetty-ink shadow-2xl sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-lunetty-gold-dark">Votre vitrine Lunetty</p>
            <h2 id="edit-store-title" className="mt-2 font-sans text-3xl font-semibold">Modifier ma boutique</h2>
            <p className="mt-2 text-sm leading-6 text-lunetty-muted">Modifiez les informations visibles par vos clients, sans ouvrir l’Espace Pro.</p>
          </div>
          <button type="button" aria-label="Fermer" onClick={onClose} disabled={submitting} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-lunetty-line disabled:opacity-50">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        {loading ? (
          <p role="status" className="mt-8 text-sm text-lunetty-muted">Chargement de votre boutique…</p>
        ) : (
          <form onSubmit={submit} className="mt-7 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Nom de la boutique *</span>
                <input required maxLength={160} value={values.nom} onChange={(event) => change("nom", event.target.value)} className={inputClass} />
              </label>
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Description</span>
                <textarea maxLength={2000} rows={4} value={values.description} onChange={(event) => change("description", event.target.value)} className={`${inputClass} py-3`} />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">E-mail</span>
                <input type="email" maxLength={255} value={values.email} onChange={(event) => change("email", event.target.value)} className={inputClass} />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Téléphone</span>
                <input type="tel" maxLength={30} value={values.telephone} onChange={(event) => change("telephone", event.target.value)} className={inputClass} />
              </label>
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Site internet</span>
                <input type="url" maxLength={2048} value={values.url_site_web} onChange={(event) => change("url_site_web", event.target.value)} className={inputClass} />
              </label>
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Adresse *</span>
                <input required maxLength={255} value={values.adresse_ligne_1} onChange={(event) => change("adresse_ligne_1", event.target.value)} className={inputClass} />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Ville *</span>
                <input required maxLength={100} value={values.adresse_ville} onChange={(event) => change("adresse_ville", event.target.value)} className={inputClass} />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Région</span>
                <input maxLength={100} value={values.adresse_region} onChange={(event) => change("adresse_region", event.target.value)} className={inputClass} />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Code postal</span>
                <input maxLength={20} value={values.adresse_code_postal} onChange={(event) => change("adresse_code_postal", event.target.value)} className={inputClass} />
              </label>
              <div>
                <p className="mb-2 block text-sm font-semibold">Logo de la boutique</p>
                <div className="relative grid aspect-square w-32 place-items-center overflow-hidden rounded-2xl border border-lunetty-line bg-lunetty-surface">
                  {logoPreview || currentLogo ? (
                    <Image
                      src={logoPreview || currentLogo}
                      alt="Logo actuel de la boutique"
                      fill
                      sizes="128px"
                      unoptimized
                      className="object-contain p-2"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-sm text-lunetty-muted">
                      <ImagePlus aria-hidden="true" className="h-6 w-6" />
                      Aucun logo
                    </div>
                  )}
                </div>
                <input
                  ref={logoInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0] ?? null;
                    if (file) setImageEdit({ type: "logo", file });
                    event.currentTarget.value = "";
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => logoInput.current?.click()}
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-lunetty-ink px-4 text-sm font-semibold text-white transition hover:bg-lunetty-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lunetty-gold-dark dark:bg-lunetty-gold dark:text-lunetty-ink"
                >
                  <Upload aria-hidden="true" className="h-4 w-4" />
                  Choisir un logo
                </button>
                {logo && <p className="mt-2 max-w-48 truncate text-xs text-lunetty-muted">{logo.name}</p>}
              </div>
              <div className="sm:col-span-2">
                <p className="mb-2 block text-sm font-semibold">Vignette / image de couverture</p>
                <div className="relative grid aspect-[16/7] w-full max-w-xl place-items-center overflow-hidden rounded-2xl border border-lunetty-line bg-lunetty-surface">
                  {coverPreview || currentCover ? (
                    <Image
                      src={coverPreview || currentCover}
                      alt="Vignette actuelle de la boutique"
                      fill
                      sizes="(max-width: 640px) 100vw, 576px"
                      unoptimized
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-sm text-lunetty-muted">
                      <ImagePlus aria-hidden="true" className="h-6 w-6" />
                      Aucune image de couverture
                    </div>
                  )}
                </div>
                <input
                  ref={coverInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0] ?? null;
                    if (file) setImageEdit({ type: "cover", file });
                    event.currentTarget.value = "";
                  }}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => coverInput.current?.click()}
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-lunetty-ink px-4 text-sm font-semibold text-white transition hover:bg-lunetty-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lunetty-gold-dark dark:bg-lunetty-gold dark:text-lunetty-ink"
                >
                  <Upload aria-hidden="true" className="h-4 w-4" />
                  Choisir une vignette
                </button>
                {cover && <p className="mt-2 max-w-xl truncate text-xs text-lunetty-muted">{cover.name}</p>}
              </div>
            </div>
            {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}
            <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button type="button" onClick={onClose} disabled={submitting} className="min-h-11 rounded-full border border-lunetty-line px-5 text-sm font-semibold disabled:opacity-50">Annuler</button>
              <button type="submit" disabled={submitting} className="min-h-11 rounded-full bg-lunetty-ink px-6 text-sm font-bold text-white disabled:opacity-50 dark:bg-lunetty-gold dark:text-lunetty-ink">
                {submitting ? "Enregistrement…" : "Enregistrer la boutique"}
              </button>
            </div>
          </form>
        )}
      </section>
      {imageEdit && (
        <BrandingImageEditor
          type={imageEdit.type}
          file={imageEdit.file}
          onCancel={() => setImageEdit(null)}
          onApply={(file) => applyEditedImage(imageEdit.type, file)}
        />
      )}
    </div>
  );
}

const inputClass = "min-h-11 w-full rounded-xl border border-lunetty-line bg-lunetty-surface px-4 text-sm outline-none focus:border-lunetty-gold-dark";

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}
