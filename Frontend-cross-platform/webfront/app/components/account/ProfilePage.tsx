"use client";

import Link from "next/link";
import Image from "next/image";
import { Camera, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useAuth as usePortalAuth } from "@/contexts/AuthContext";
import {
  getLensOptionPrices,
  type LensOptionPrice,
} from "@/lib/lens-options";
import { employeeService, type EmployeeStore } from "@/services/employee.service";
import { ordersService } from "@/services/orders.service";
import { usersService } from "@/services/users.service";
import { storesService } from "@/services/stores.service";
import type { JsonRecord } from "@/services/api";

type OrderPage = { data: JsonRecord[]; meta: { total: number } };

export default function ProfilePage() {
  const { status, user, updateUserProfile } = useAuth();
  const portalAuth = usePortalAuth();
  const router = useRouter();
  const [values, setValues] = useState({
    prenom: "",
    nom: "",
    nom_utilisateur: "",
    telephone: "",
    url_image_profil: "",
    langue_preferee: "fr",
  });
  const [store, setStore] = useState<EmployeeStore | null>(null);
  const [shopName, setShopName] = useState("");
  const [orders, setOrders] = useState<OrderPage | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const avatarInput = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [orderError, setOrderError] = useState("");
  const [notice, setNotice] = useState("");
  const [closingStore, setClosingStore] = useState(false);
  const [closeStoreError, setCloseStoreError] = useState("");
  const [lensOptions, setLensOptions] = useState(() => getLensOptionPrices([]));
  const [lensOptionsLoading, setLensOptionsLoading] = useState(false);
  const [lensOptionsSaving, setLensOptionsSaving] = useState(false);
  const [lensOptionsError, setLensOptionsError] = useState("");
  const [lensOptionsNotice, setLensOptionsNotice] = useState("");

  useEffect(() => {
    let active = true;
    if (status === "loading") return () => { active = false; };
    if (status !== "authenticated") {
      return () => { active = false; };
    }

    const isVendor =
      user?.accountType === "VENDEUR" || user?.accountType === "OPTICIAN";
    const profileRequest = usersService.me().then((profile) => {
      if (!active) return;
      setValues({
        prenom: valueOf(profile.prenom),
        nom: valueOf(profile.nom),
        nom_utilisateur: valueOf(profile.nom_utilisateur),
        telephone: valueOf(profile.telephone),
        url_image_profil: valueOf(profile.url_image_profil),
        langue_preferee: valueOf(profile.langue_preferee) || "fr",
      });
    }).catch((cause: unknown) => {
      if (active) setError(messageOf(cause));
    });
    const ordersRequest = isVendor
      ? employeeService.me().then(async ({ stores }) => {
          if (!active) return;
          const membership = stores.find(
            (candidate) => candidate.role === "PROPRIETAIRE",
          ) ?? stores[0];
          if (!membership) return;
          setStore(membership);
          setShopName(membership.store.nom);
          setLensOptionsLoading(true);
          const storeOptionsRequest = storesService
            .manage(membership.storeId)
            .then((details) => {
              if (!active) return;
              setLensOptions(getLensOptionPrices(details.options_verres));
              setLensOptionsError("");
            })
            .catch((cause: unknown) => {
              if (active) setLensOptionsError(messageOf(cause));
            })
            .finally(() => {
              if (active) setLensOptionsLoading(false);
            });
          const storeOrdersRequest = ordersService
            .sellerProfileOrders(membership.storeId, 1)
            .then((storeOrders) => {
              if (active) setOrders(storeOrders);
            })
            .catch((cause: unknown) => {
              if (active) setOrderError(messageOf(cause));
            });
          await Promise.all([storeOptionsRequest, storeOrdersRequest]);
        }).catch((cause: unknown) => {
          if (active) setOrderError(messageOf(cause));
        })
      : ordersService.orders(1).then((customerOrders) => {
          if (active) setOrders(customerOrders);
        }).catch((cause: unknown) => {
          if (active) setOrderError(messageOf(cause));
        });

    void Promise.all([profileRequest, ordersRequest]).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [status, user?.accountType]);

  useEffect(() => {
    if (!avatarPreview) return;
    return () => URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const isVendor =
    user?.accountType === "VENDEUR" || user?.accountType === "OPTICIAN";
  const canCloseStore = isVendor && store?.role === "PROPRIETAIRE";
  const canEditLensOptions = store?.permissions.includes("shop.update") ?? false;
  const setField = (field: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const updateLensOption = (
    optionId: string,
    update: Partial<Pick<LensOptionPrice, "enabled" | "supplement">>,
  ) => {
    setLensOptions((current) =>
      current.map((option) =>
        option.id === optionId ? { ...option, ...update } : option,
      ),
    );
    setLensOptionsNotice("");
  };

  const saveLensOptions = async () => {
    if (!store || !canEditLensOptions || lensOptionsSaving) return;
    setLensOptionsSaving(true);
    setLensOptionsError("");
    setLensOptionsNotice("");
    try {
      const updated = await storesService.update(store.storeId, {
        options_verres: lensOptions.map(({ id, enabled, supplement }) => ({
          id,
          enabled,
          supplement,
        })),
      });
      setLensOptions(getLensOptionPrices(updated.options_verres));
      setLensOptionsNotice("Les tarifs des verres ont été enregistrés.");
    } catch (cause: unknown) {
      setLensOptionsError(messageOf(cause));
    } finally {
      setLensOptionsSaving(false);
    }
  };

  const closeStore = async () => {
    if (!store || closingStore) return;
    const confirmed = window.confirm(
      "Fermer cette boutique ? Elle ne sera plus active ni visible dans votre espace de gestion. Ses données resteront conservées dans Lunetty.",
    );
    if (!confirmed) return;

    setClosingStore(true);
    setCloseStoreError("");
    try {
      await storesService.archive(store.storeId);
      portalAuth.setStoreId("");
      router.replace("/optician/setup");
    } catch (cause: unknown) {
      setCloseStoreError(messageOf(cause));
    } finally {
      setClosingStore(false);
    }
  };

  const chooseAvatar = (file?: File) => {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setAvatarError("Choisissez une image JPG, PNG ou WebP de 5 Mo maximum.");
      return;
    }
    setAvatarError("");
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const uploadAvatar = async () => {
    if (!avatarFile || avatarSaving) return;
    setAvatarSaving(true);
    setAvatarError("");
    try {
      const result = await usersService.uploadAvatar(avatarFile);
      setValues((current) => ({
        ...current,
        url_image_profil: result.url_image_profil,
      }));
      updateUserProfile({ url_image_profil: result.url_image_profil });
      setAvatarFile(null);
      setAvatarPreview(null);
    } catch (cause: unknown) {
      setAvatarError(messageOf(cause));
    } finally {
      setAvatarSaving(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarSaving(true);
    setAvatarError("");
    try {
      await usersService.deleteAvatar();
      setValues((current) => ({ ...current, url_image_profil: "" }));
      updateUserProfile({ url_image_profil: null });
      setAvatarFile(null);
      setAvatarPreview(null);
    } catch (cause: unknown) {
      setAvatarError(messageOf(cause));
    } finally {
      setAvatarSaving(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    let shopNameSaved = false;
    try {
      const shopNameChanged = Boolean(
        isVendor &&
          store?.permissions.includes("shop.update") &&
          shopName.trim() !== store.store.nom,
      );
      if (isVendor && !store) {
        throw new Error("Aucune boutique active n’est associée à ce compte.");
      }
      if (shopNameChanged && store) {
        await storesService.update(store.storeId, { nom: shopName.trim() });
        shopNameSaved = true;
        setStore((current) =>
          current
            ? { ...current, store: { ...current.store, nom: shopName.trim() } }
            : current,
        );
      }

      const updated = await usersService.updateMe({
        prenom: values.prenom.trim(),
        nom: values.nom.trim(),
        ...(!isVendor
          ? { nom_utilisateur: values.nom_utilisateur.trim() || null }
          : {}),
        telephone: values.telephone.trim() || null,
        langue_preferee: values.langue_preferee.trim() || "fr",
      });
      setValues((current) => ({
        ...current,
        prenom: valueOf(updated.prenom),
        nom: valueOf(updated.nom),
      }));
      updateUserProfile({
        prenom: updated.prenom,
        nom: updated.nom,
        telephone: updated.telephone,
        url_image_profil: updated.url_image_profil,
        langue_preferee: updated.langue_preferee,
      });
      setNotice("Votre profil a été mis à jour.");
    } catch (cause: unknown) {
      setError(
        shopNameSaved
          ? `Le nom de la boutique a été enregistré, mais le profil n’a pas pu être mis à jour : ${messageOf(cause)}`
          : messageOf(cause),
      );
    } finally {
      setSaving(false);
    }
  };

  if (status === "loading") {
    return <main className="mx-auto max-w-5xl px-5 py-32 text-sm text-lunetty-muted" role="status">Chargement de votre profil…</main>;
  }
  if (status !== "authenticated") {
    return (
      <main className="mx-auto max-w-5xl px-5 py-32 text-center text-lunetty-ink">
        <h1 className="font-sans text-3xl font-semibold">Votre profil</h1>
        <p className="mt-3 text-sm text-lunetty-muted">Connectez-vous pour consulter et modifier votre profil.</p>
        <Link href="/sign-in" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-lunetty-ink px-5 text-sm font-bold text-white dark:bg-lunetty-gold dark:text-lunetty-ink">Se connecter</Link>
      </main>
    );
  }
  if (loading) {
    return <main className="mx-auto max-w-5xl px-5 py-32 text-sm text-lunetty-muted" role="status">Chargement de votre profil…</main>;
  }

  return (
    <main className="min-h-screen bg-lunetty-cream px-4 pb-20 pt-28 text-lunetty-ink sm:px-8 sm:pt-32">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-lunetty-gold-dark">Mon compte</p>
          <h1 className="mt-2 font-sans text-4xl font-semibold">Profil et commandes</h1>
          <p className="mt-3 text-sm leading-6 text-lunetty-muted">Gérez vos informations personnelles et retrouvez vos commandes.</p>
        </header>

        <section className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8">
          <h2 className="font-sans text-2xl font-semibold">Mes informations</h2>
          <form onSubmit={submit} className="mt-6 grid gap-5 sm:grid-cols-2">
            <label>
              <span className="mb-2 block text-sm font-semibold">Prénom</span>
              <input required maxLength={100} value={values.prenom} onChange={(event) => setField("prenom", event.target.value)} className={inputClass} />
            </label>
            <label>
              <span className="mb-2 block text-sm font-semibold">Nom</span>
              <input required maxLength={100} value={values.nom} onChange={(event) => setField("nom", event.target.value)} className={inputClass} />
            </label>
            {isVendor ? (
              <label>
                <span className="mb-2 block text-sm font-semibold">Nom de la boutique</span>
                <input
                  required
                  maxLength={160}
                  disabled={!store?.permissions.includes("shop.update")}
                  value={shopName}
                  onChange={(event) => setShopName(event.target.value)}
                  className={inputClass}
                />
              </label>
            ) : (
              <label>
                <span className="mb-2 block text-sm font-semibold">Nom d’utilisateur</span>
                <input maxLength={50} value={values.nom_utilisateur} onChange={(event) => setField("nom_utilisateur", event.target.value)} className={inputClass} />
              </label>
            )}
            <label>
              <span className="mb-2 block text-sm font-semibold">Téléphone</span>
              <input type="tel" maxLength={30} value={values.telephone} onChange={(event) => setField("telephone", event.target.value)} className={inputClass} />
            </label>
            <div className="sm:col-span-2 flex flex-col gap-4 rounded-2xl border border-lunetty-line bg-lunetty-cream p-4 sm:flex-row sm:items-center">
              <div className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border border-lunetty-line bg-lunetty-surface">
                {avatarPreview || values.url_image_profil ? (
                  <Image
                    src={avatarPreview ?? values.url_image_profil}
                    alt="Aperçu de la photo de profil"
                    fill
                    sizes="80px"
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-sans text-2xl font-semibold text-lunetty-gold-dark">
                    {values.prenom.charAt(0).toUpperCase() || "?"}
                  </span>
                )}
              </div>
              <div className="flex-1 space-y-2">
                <p className="text-sm font-semibold">Photo de profil</p>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={avatarInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => {
                      chooseAvatar(event.currentTarget.files?.[0]);
                      event.currentTarget.value = "";
                    }}
                  />
                  <button
                    type="button"
                    disabled={avatarSaving}
                    onClick={() => avatarInput.current?.click()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-full border border-lunetty-line px-4 text-sm font-semibold disabled:opacity-50"
                  >
                    <Camera aria-hidden="true" className="h-4 w-4" />
                    Choisir une photo
                  </button>
                  {avatarFile && (
                    <button
                      type="button"
                      disabled={avatarSaving}
                      onClick={() => void uploadAvatar()}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full bg-lunetty-ink px-4 text-sm font-semibold text-white disabled:opacity-50 dark:bg-lunetty-gold dark:text-lunetty-ink"
                    >
                      <Upload aria-hidden="true" className="h-4 w-4" />
                      {avatarSaving ? "Envoi…" : "Téléverser"}
                    </button>
                  )}
                  {values.url_image_profil && !avatarFile && (
                    <button
                      type="button"
                      disabled={avatarSaving}
                      onClick={() => void removeAvatar()}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-red-300 px-4 text-sm font-semibold text-red-800 disabled:opacity-50"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                      Supprimer
                    </button>
                  )}
                </div>
                <p className="text-xs text-lunetty-muted">JPG, PNG ou WebP · 5 Mo maximum.</p>
                {avatarError && <p role="alert" className="text-sm text-red-800">{avatarError}</p>}
              </div>
            </div>
            {error && <p role="alert" className="sm:col-span-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}
            {notice && <p role="status" className="sm:col-span-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice}</p>}
            <div className="sm:col-span-2">
              <button type="submit" disabled={saving} className="min-h-11 rounded-full bg-lunetty-ink px-6 text-sm font-bold text-white disabled:opacity-50 dark:bg-lunetty-gold dark:text-lunetty-ink">
                {saving ? "Enregistrement…" : "Enregistrer mon profil"}
              </button>
            </div>
          </form>
        </section>

        {isVendor && store && (
          <section className="mt-8 rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-lunetty-gold-dark">
              Tarifs de la boutique
            </p>
            <h2 className="mt-2 font-sans text-2xl font-semibold">Options de verres</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-lunetty-muted">
              Activez les options proposées par votre boutique et définissez leur supplément, ajouté au prix de chaque monture.
            </p>

            {lensOptionsLoading ? (
              <p role="status" className="mt-5 text-sm text-lunetty-muted">
                Chargement des tarifs…
              </p>
            ) : (
              <div className="mt-6 space-y-7">
                {([
                  ["design", "Conception du verre"],
                  ["treatment", "Traitements"],
                ] as const).map(([category, label]) => (
                  <fieldset key={category}>
                    <legend className="mb-3 text-sm font-semibold">{label}</legend>
                    <div className="divide-y divide-lunetty-line rounded-2xl border border-lunetty-line">
                      {lensOptions
                        .filter((option) => option.category === category)
                        .map((option) => (
                          <div
                            key={option.id}
                            className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(140px,200px)] sm:items-center"
                          >
                            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                              <input
                                type="checkbox"
                                checked={option.enabled}
                                disabled={!canEditLensOptions || lensOptionsSaving}
                                onChange={(event) =>
                                  updateLensOption(option.id, {
                                    enabled: event.target.checked,
                                  })
                                }
                                className="h-4 w-4 accent-lunetty-gold-dark"
                              />
                              {option.label}
                            </label>
                            <label className="text-sm font-medium">
                              Supplément ({store.store.devise})
                              <input
                                type="number"
                                min="0"
                                max="100000"
                                step="0.001"
                                inputMode="decimal"
                                disabled={!canEditLensOptions || lensOptionsSaving || !option.enabled}
                                value={option.supplement}
                                onChange={(event) =>
                                  updateLensOption(option.id, {
                                    supplement: Number(event.target.value),
                                  })
                                }
                                className={`${inputClass} mt-1`}
                              />
                            </label>
                          </div>
                        ))}
                    </div>
                  </fieldset>
                ))}
              </div>
            )}

            {!canEditLensOptions && (
              <p className="mt-4 text-sm text-lunetty-muted">
                Vous n’avez pas l’autorisation de modifier les tarifs de cette boutique.
              </p>
            )}
            {lensOptionsError && (
              <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
                {lensOptionsError}
              </p>
            )}
            {lensOptionsNotice && (
              <p role="status" className="mt-4 text-sm font-medium text-emerald-800">
                {lensOptionsNotice}
              </p>
            )}
            {canEditLensOptions && (
              <button
                type="button"
                disabled={lensOptionsLoading || lensOptionsSaving}
                onClick={() => void saveLensOptions()}
                className="mt-6 min-h-11 rounded-full bg-lunetty-ink px-6 text-sm font-bold text-white disabled:opacity-50 dark:bg-lunetty-gold dark:text-lunetty-ink"
              >
                {lensOptionsSaving ? "Enregistrement…" : "Enregistrer les tarifs"}
              </button>
            )}
          </section>
        )}

        <section className="mt-8 rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-lunetty-gold-dark">
                {isVendor ? "Ventes de ma boutique" : "Achats"}
              </p>
              <h2 className="mt-2 font-sans text-2xl font-semibold">Mes commandes</h2>
            </div>
            {store && (
              <Link href={`/opticiens/${encodeURIComponent(store.storeId)}`} className="text-sm font-semibold underline underline-offset-4">
                {store.store.nom}
              </Link>
            )}
          </div>
          {orderError && <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">{orderError}</p>}
          {orders && orders.data.length > 0 ? (
            <div className="mt-5 divide-y divide-lunetty-line">
              {orders.data.map((order, index) => (
                <article key={valueOf(order.id) || String(index)} className="grid gap-2 py-4 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <h3 className="font-semibold">{valueOf(order.numero_commande) || "Commande"}</h3>
                    <p className="mt-1 text-sm text-lunetty-muted">
                      {dateLabel(order.passee_le ?? order.cree_le)}
                      {Array.isArray(order.articles) ? ` · ${order.articles.length} article(s)` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 sm:justify-end">
                    <span className="rounded-full bg-lunetty-cream px-3 py-1 text-xs font-semibold">{valueOf(order.statut) || "Statut indisponible"}</span>
                    <strong className="text-sm">{valueOf(order.total_general)} {valueOf(order.devise)}</strong>
                  </div>
                </article>
              ))}
            </div>
          ) : !orderError && (
            <p className="mt-5 rounded-2xl bg-lunetty-cream px-4 py-5 text-sm text-lunetty-muted">
              {isVendor && !store
                ? "Aucune boutique active n’est associée à ce compte."
                : "Aucune commande pour le moment."}
            </p>
          )}
        </section>

        {canCloseStore && store && (
          <section className="mt-8 rounded-3xl border border-red-300 bg-lunetty-surface p-5 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-red-800">
              Zone sensible
            </p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
              <div>
                <h2 className="font-sans text-2xl font-semibold">Fermer la boutique</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-lunetty-muted">
                  La boutique sera retirée de votre espace actif. Ses données resteront conservées dans Lunetty.
                </p>
              </div>
              <button
                type="button"
                disabled={closingStore}
                onClick={() => void closeStore()}
                className="min-h-11 rounded-full border border-red-700 px-5 text-sm font-bold text-red-800 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {closingStore ? "Fermeture…" : "Fermer la boutique"}
              </button>
            </div>
            {closeStoreError && (
              <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
                {closeStoreError}
              </p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

const inputClass = "min-h-11 w-full rounded-xl border border-lunetty-line bg-lunetty-cream px-4 text-sm outline-none focus:border-lunetty-gold-dark";

function valueOf(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function dateLabel(value: unknown): string {
  if (typeof value !== "string") return "Date non renseignée";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date non renseignée" : date.toLocaleDateString("fr-FR");
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Une erreur est survenue. Réessayez.";
}
