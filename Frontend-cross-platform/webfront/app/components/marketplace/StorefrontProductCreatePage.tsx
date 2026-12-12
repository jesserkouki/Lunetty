"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ArrowLeft, ImagePlus, Video, X } from "lucide-react";
import { useAuth } from "../../../lib/auth-context";
import { employeeService } from "../../../services/employee.service";
import {
  storefrontProductsService,
  type CreateStorefrontProductInput,
} from "../../../services/storefront-products.service";
import { loadMarketplaceStore, getStoreHref } from "../../lib/marketplace";
import type { OpticianStore } from "../../lib/marketplace-types";

const MAX_IMAGES = 6;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_VIDEO_SIZE = 5 * 1024 * 1024;

const CONDITION_OPTIONS = [
  { value: "NEUF", label: "Neuf" },
  { value: "TRES_BON_ETAT", label: "Très bon état" },
  { value: "BON_ETAT", label: "Bon état" },
  { value: "ETAT_CORRECT", label: "État correct" },
];

export default function StorefrontProductCreatePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { status, user } = useAuth();
  const [accessResult, setAccessResult] = useState<{
    key: string;
    store: OpticianStore | null;
    issue: string | null;
  } | null>(null);
  const [formIssue, setFormIssue] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [images, setImages] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [color, setColor] = useState("");
  const [condition, setCondition] = useState("NEUF");
  const [price, setPrice] = useState("");
  const [originalPrice, setOriginalPrice] = useState("");
  const accessKey = `${id}:${user?.id ?? ""}:${user?.accountType ?? ""}`;
  const currentAccess =
    accessResult?.key === accessKey ? accessResult : null;
  const store = currentAccess?.store ?? null;
  const issue = formIssue ?? currentAccess?.issue ??
    (status !== "authenticated" || user?.accountType !== "OPTICIAN"
      ? "Connectez-vous avec un compte opticien pour publier un produit."
      : null);

  const imagePreviews = useMemo(
    () => images.map((image) => URL.createObjectURL(image)),
    [images],
  );

  useEffect(() => {
    return () => imagePreviews.forEach((url) => URL.revokeObjectURL(url));
  }, [imagePreviews]);

  useEffect(() => {
    let active = true;
    if (status === "loading") return () => { active = false; };
    if (status !== "authenticated" || user?.accountType !== "OPTICIAN") {
      return () => { active = false; };
    }

    Promise.all([loadMarketplaceStore(id), employeeService.me()])
      .then(([selectedStore, membershipData]) => {
        if (!active) return;
        if (!selectedStore) {
          setAccessResult({
            key: accessKey,
            store: null,
            issue: "Cette boutique n’est pas disponible pour la publication.",
          });
          return;
        }
        const membership = membershipData.stores.find(
          (item) => item.storeId === selectedStore.id,
        );
        if (!membership?.permissions.includes("shop.manage_products")) {
          setAccessResult({
            key: accessKey,
            store: null,
            issue: "Vous n’avez pas les droits nécessaires pour publier dans cette boutique.",
          });
          return;
        }
        setAccessResult({ key: accessKey, store: selectedStore, issue: null });
      })
      .catch((cause: unknown) => {
        console.error("Impossible de vérifier l’accès à la publication.", cause);
        if (active) {
          setAccessResult({
            key: accessKey,
            store: null,
            issue:
            cause instanceof Error
              ? cause.message
              : "Impossible de vérifier vos droits pour cette boutique.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accessKey, id, status, user?.accountType]);

  const onImagesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length > MAX_IMAGES) {
      setFormIssue(`Vous pouvez ajouter jusqu’à ${MAX_IMAGES} photos.`);
      return;
    }
    if (selected.some((image) => image.size > MAX_IMAGE_SIZE)) {
      setFormIssue("Chaque photo doit faire 5 Mo maximum.");
      return;
    }
    setFormIssue(null);
    setImages(selected);
  };

  const onVideoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (selected && selected.size > MAX_VIDEO_SIZE) {
      setFormIssue("La vidéo doit faire 5 Mo maximum.");
      return;
    }
    setFormIssue(null);
    setVideo(selected);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!store || submitting) return;
    setFormIssue(null);
    if (images.length < 1 || images.length > MAX_IMAGES) {
      setFormIssue("Ajoutez au moins une photo du produit (6 maximum).");
      return;
    }
    const salePrice = Number(price);
    const comparePrice = originalPrice ? Number(originalPrice) : undefined;
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      setFormIssue("Saisissez un prix de vente valide.");
      return;
    }
    if (
      comparePrice !== undefined &&
      (!Number.isFinite(comparePrice) || comparePrice <= salePrice)
    ) {
      setFormIssue("Le prix d’origine doit être supérieur au prix de vente.");
      return;
    }

    setSubmitting(true);
    setFormIssue(null);
    const input: CreateStorefrontProductInput = {
      title: title.trim(),
      description: description.trim(),
      category: category.trim(),
      ...(color.trim() ? { color: color.trim() } : {}),
      condition,
      price: salePrice,
      ...(comparePrice !== undefined ? { originalPrice: comparePrice } : {}),
      images,
      ...(video ? { video } : {}),
    };
    try {
      await storefrontProductsService.create(store.id, input);
      router.push(getStoreHref(store));
      router.refresh();
    } catch (cause: unknown) {
      console.error("La publication du produit a échoué.", cause);
      setFormIssue(
        cause instanceof Error
          ? cause.message
          : "Le produit n’a pas pu être publié. Réessayez.",
      );
      setSubmitting(false);
    }
  };

  if (
    status === "loading" ||
    (status === "authenticated" &&
      user?.accountType === "OPTICIAN" &&
      !currentAccess)
  ) {
    return (
      <main className="min-h-screen bg-lunetty-cream px-5 pb-20 pt-32 text-lunetty-muted">
        <p className="mx-auto max-w-3xl" role="status">Vérification de vos droits…</p>
      </main>
    );
  }

  if (!store) {
    return (
      <main className="grid min-h-screen place-items-center bg-lunetty-cream px-5 pb-16 pt-28 text-lunetty-ink">
        <div className="max-w-xl text-center">
          <h1 className="font-serif text-3xl font-semibold">Publication indisponible</h1>
          <p className="mt-4 text-sm leading-6 text-lunetty-muted">{issue}</p>
          <Link
            href={`/opticiens/${encodeURIComponent(id)}`}
            className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-full bg-lunetty-ink px-5 text-sm font-semibold text-white dark:bg-lunetty-gold dark:text-lunetty-ink"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Retour à la boutique
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-lunetty-cream px-4 pb-20 pt-28 text-lunetty-ink sm:px-8 sm:pt-32">
      <div className="mx-auto max-w-4xl">
        <Link
          href={getStoreHref(store)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-lunetty-muted transition hover:text-lunetty-ink"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Retour à {store.name}
        </Link>
        <header className="mt-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-lunetty-gold-dark">
            Vitrine de {store.name}
          </p>
          <h1 className="mt-2 font-serif text-4xl font-semibold sm:text-5xl">
            Ajouter un produit
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-lunetty-muted">
            Remplissez les informations et publiez votre produit directement sur la boutique.
          </p>
        </header>

        <form onSubmit={submit} className="mt-8 space-y-6">
          <section className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8">
            <h2 className="font-serif text-2xl font-semibold">Informations du produit</h2>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Nom du produit *</span>
                <input
                  required
                  maxLength={200}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark"
                  placeholder="Ex. Lunettes de soleil modèle Riviera"
                />
              </label>
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Description *</span>
                <textarea
                  required
                  maxLength={5000}
                  rows={5}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className="w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 py-3 text-sm outline-none focus:border-lunetty-gold-dark"
                  placeholder="Décrivez le produit, ses caractéristiques et son état."
                />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Catégorie *</span>
                <input
                  required
                  maxLength={100}
                  list="storefront-product-categories"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark"
                  placeholder="Choisir ou saisir une catégorie"
                />
                <datalist id="storefront-product-categories">
                  <option value="Lunettes" />
                  <option value="Accessoires" />
                  <option value="Mode et vêtements" />
                  <option value="Maison" />
                  <option value="Beauté" />
                  <option value="Autre" />
                </datalist>
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Couleur</span>
                <input
                  maxLength={80}
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark"
                  placeholder="Ex. Noir"
                />
              </label>
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">État *</span>
                <select
                  required
                  value={condition}
                  onChange={(event) => setCondition(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark"
                >
                  {CONDITION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Prix de vente (TND) *</span>
                <input
                  required
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark"
                  placeholder="0.000"
                />
              </label>
              <label>
                <span className="mb-2 block text-sm font-semibold">Prix d’origine (TND)</span>
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={originalPrice}
                  onChange={(event) => setOriginalPrice(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark"
                  placeholder="Facultatif"
                />
              </label>
            </div>
          </section>

          <section className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8">
            <h2 className="font-serif text-2xl font-semibold">Photos et vidéo</h2>
            <p className="mt-2 text-sm leading-6 text-lunetty-muted">
              Ajoutez de 1 à 6 photos (5 Mo maximum chacune). Une vidéo MP4 ou WebM de 5 Mo maximum est facultative.
            </p>
            <label className="mt-5 flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-lunetty-line bg-lunetty-cream px-5 text-center transition hover:border-lunetty-gold-dark">
              <ImagePlus aria-hidden="true" className="h-8 w-8 text-lunetty-gold-dark" />
              <span className="mt-3 text-sm font-semibold">Choisir les photos du produit</span>
              <span className="mt-1 text-xs text-lunetty-muted">JPEG, PNG ou WebP · 6 maximum · 5 Mo chacune</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={onImagesChange}
                className="sr-only"
              />
            </label>
            {imagePreviews.length > 0 && (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {imagePreviews.map((url, index) => (
                  <div key={`${url}-${index}`} className="relative aspect-square overflow-hidden rounded-xl bg-lunetty-cream">
                    <Image
                      src={url}
                      alt={`Aperçu ${index + 1} du produit`}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImages((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      aria-label={`Retirer la photo ${index + 1}`}
                      className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/70 text-white"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-6 flex items-center gap-3 rounded-xl border border-lunetty-line bg-lunetty-cream px-4 py-3 text-sm">
              <Video aria-hidden="true" className="h-5 w-5 shrink-0 text-lunetty-gold-dark" />
              <label className="min-w-0 flex-1 cursor-pointer truncate">
                <span>{video ? video.name : "Ajouter une vidéo (facultatif)"}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={onVideoChange}
                  className="sr-only"
                />
              </label>
              {video && (
                <button
                  type="button"
                  onClick={() => setVideo(null)}
                  aria-label="Retirer la vidéo"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-lunetty-surface"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>

          {issue && (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
              {issue}
            </p>
          )}

          <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <Link
              href={getStoreHref(store)}
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-lunetty-line px-6 text-sm font-semibold"
            >
              Annuler
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-lunetty-ink px-7 text-sm font-bold text-white transition hover:bg-lunetty-gold-dark disabled:cursor-not-allowed disabled:opacity-60 dark:bg-lunetty-gold dark:text-lunetty-ink"
            >
              {submitting ? "Publication en cours…" : "Publier sur la boutique"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
