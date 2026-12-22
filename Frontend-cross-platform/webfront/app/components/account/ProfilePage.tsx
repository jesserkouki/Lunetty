"use client";

import Link from "next/link";
import Image from "next/image";
import {
  Camera,
  Glasses,
  PackageCheck,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useAuth as usePortalAuth } from "@/contexts/AuthContext";
import {
  getLensOptionPrices,
  MAX_LENS_OPTIONS,
  type LensOptionCategory,
  type LensOptionPrice,
} from "@/lib/lens-options";
import { employeeService, type EmployeeStore } from "@/services/employee.service";
import { ordersService } from "@/services/orders.service";
import { storesService } from "@/services/stores.service";
import { usersService } from "@/services/users.service";
import type { JsonRecord } from "@/services/api";

type OrderPage = { data: JsonRecord[]; meta: { total: number } };
type ProfileSection = "personal" | "lenses" | "orders" | "close-store";

export default function ProfilePage() {
  const { status, user, updateUserProfile } = useAuth();
  const portalAuth = usePortalAuth();
  const router = useRouter();
  const [values, setValues] = useState({
    prenom: "",
    nom: "",
    nom_utilisateur: "",
    telephone: "",
    rib: "",
    url_image_profil: "",
    langue_preferee: "fr",
  });
  const [store, setStore] = useState<EmployeeStore | null>(null);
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
  const [addingLensOptionCategory, setAddingLensOptionCategory] =
    useState<LensOptionCategory | null>(null);
  const [newLensOptionLabel, setNewLensOptionLabel] = useState("");
  const [newLensOptionSupplement, setNewLensOptionSupplement] = useState("0");
  const [lensOptionFormError, setLensOptionFormError] = useState("");
  const [lensOptionFocusRequest, setLensOptionFocusRequest] = useState(0);
  const newLensOptionInput = useRef<HTMLInputElement | null>(null);
  const [activeSection, setActiveSection] =
    useState<ProfileSection>("personal");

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
        rib: valueOf(profile.rib),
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

  useLayoutEffect(() => {
    if (!addingLensOptionCategory) return;
    const input = newLensOptionInput.current;
    if (!input) return;
    input.scrollIntoView({ behavior: "smooth", block: "center" });
    input.focus({ preventScroll: true });
  }, [addingLensOptionCategory, lensOptionFocusRequest]);

  const isVendor =
    user?.accountType === "VENDEUR" || user?.accountType === "OPTICIAN";
  const canCloseStore = isVendor && store?.role === "PROPRIETAIRE";
  const canEditLensOptions = store?.permissions.includes("shop.update") ?? false;
  const profileSections = [
    {
      id: "personal" as const,
      label: "Mes informations",
      description: "Coordonnées et photo de profil",
      Icon: UserRound,
    },
    ...(isVendor && store
      ? [{
          id: "lenses" as const,
          label: "Options de verres",
          description: "Tarifs et options de la boutique",
          Icon: Glasses,
        }]
      : []),
    {
      id: "orders" as const,
      label: "Mes commandes",
      description: isVendor ? "Ventes de ma boutique" : "Suivi de mes achats",
      Icon: PackageCheck,
    },
    ...(canCloseStore
      ? [{
          id: "close-store" as const,
          label: "Fermer la boutique",
          description: "Zone sensible",
          Icon: ShieldAlert,
        }]
      : []),
  ];
  const profileSectionColumns = profileSections.length === 4
    ? "sm:grid-cols-2 lg:grid-cols-4"
    : profileSections.length === 3
      ? "sm:grid-cols-2 lg:grid-cols-3"
      : "sm:grid-cols-2";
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

  const addLensOption = (category: LensOptionCategory) => {
    const label = newLensOptionLabel.trim();
    const supplement = Number(newLensOptionSupplement);
    if (!label) {
      setLensOptionFormError("Saisissez un nom pour cette option.");
      return;
    }
    if (!newLensOptionSupplement.trim()) {
      setLensOptionFormError("Saisissez un supplément valide.");
      return;
    }
    if (
      !Number.isFinite(supplement) ||
      supplement < 0 ||
      supplement > 100000
    ) {
      setLensOptionFormError("Le supplément doit être compris entre 0 et 100 000.");
      return;
    }
    const normalizedLabel = label
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("fr");
    if (
      lensOptions.some(
        (option) =>
          option.category === category &&
          option.label
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLocaleLowerCase("fr") === normalizedLabel,
      )
    ) {
      setLensOptionFormError("Une option portant ce nom existe déjà dans cette catégorie.");
      return;
    }
    if (lensOptions.length >= MAX_LENS_OPTIONS) {
      setLensOptionFormError(`Vous ne pouvez pas dépasser ${MAX_LENS_OPTIONS} options.`);
      return;
    }

    setLensOptions((current) => [
      ...current,
      {
        id: `custom-${crypto.randomUUID()}`,
        label,
        category,
        enabled: true,
        supplement,
      },
    ]);
    setAddingLensOptionCategory(null);
    setNewLensOptionLabel("");
    setNewLensOptionSupplement("0");
    setLensOptionFormError("");
    setLensOptionsNotice("");
  };

  const removeLensOption = (optionId: string) => {
    setLensOptions((current) =>
      current.filter((option) => option.id !== optionId),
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
        options_verres: lensOptions.map(
          ({ id, label, category, enabled, supplement }) => ({
            id,
            ...(id.startsWith("custom-") ? { label, category } : {}),
            enabled,
            supplement,
          }),
        ),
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
    if (isVendor && !/^[0-9]{20}$/.test(values.rib)) {
      setError("Le RIB doit contenir exactement 20 chiffres.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await usersService.updateMe({
        prenom: values.prenom.trim(),
        nom: values.nom.trim(),
        nom_utilisateur: values.nom_utilisateur.trim() || null,
        telephone: values.telephone.trim() || null,
        ...(isVendor ? { rib: values.rib.trim() } : {}),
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
        rib: isVendor ? updated.rib : user?.rib,
        url_image_profil: updated.url_image_profil,
        langue_preferee: updated.langue_preferee,
      });
      setNotice("Votre profil a été mis à jour.");
    } catch (cause: unknown) {
      setError(messageOf(cause));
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

        <nav
          aria-label="Sections du profil"
          className={`mb-6 grid gap-3 ${profileSectionColumns}`}
        >
          {profileSections.map(({ id, label, description, Icon }) => {
            const isActive = activeSection === id;
            const isDanger = id === "close-store";
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                aria-controls={`profile-panel-${id}`}
                onClick={() => setActiveSection(id)}
                className={`flex min-h-[5.5rem] items-center gap-3 rounded-2xl border px-4 py-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lunetty-gold-dark ${
                  isActive
                    ? isDanger
                      ? "border-red-800 bg-red-800 text-white shadow-sm"
                      : "border-lunetty-ink bg-lunetty-ink text-white shadow-sm dark:border-lunetty-gold dark:bg-lunetty-gold dark:text-lunetty-ink"
                    : isDanger
                      ? "border-red-200 bg-lunetty-surface text-red-800 hover:border-red-400 hover:bg-red-50"
                      : "border-lunetty-line bg-lunetty-surface text-lunetty-ink hover:border-lunetty-gold-dark hover:bg-lunetty-cream"
                }`}
              >
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                    isActive
                      ? isDanger
                        ? "bg-white/15"
                        : "bg-white/10 dark:bg-lunetty-ink/10"
                      : isDanger
                        ? "bg-red-50"
                        : "bg-lunetty-cream"
                  }`}
                >
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{label}</span>
                  <span
                    className={`mt-1 block truncate text-xs ${
                      isActive
                        ? isDanger
                          ? "text-red-100"
                          : "text-white/75 dark:text-lunetty-ink/70"
                        : "text-lunetty-muted"
                    }`}
                  >
                    {description}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <section
          id="profile-panel-personal"
          aria-labelledby="profile-heading-personal"
          hidden={activeSection !== "personal"}
          className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8"
        >
          <h2 id="profile-heading-personal" className="font-sans text-2xl font-semibold">Mes informations</h2>
          <form onSubmit={submit} className="mt-6 grid gap-5 sm:grid-cols-2">
            <label>
              <span className="mb-2 block text-sm font-semibold">Prénom</span>
              <input required maxLength={100} value={values.prenom} onChange={(event) => setField("prenom", event.target.value)} className={inputClass} />
            </label>
            <label>
              <span className="mb-2 block text-sm font-semibold">Nom</span>
              <input required maxLength={100} value={values.nom} onChange={(event) => setField("nom", event.target.value)} className={inputClass} />
            </label>
            <label>
              <span className="mb-2 block text-sm font-semibold">Nom d’utilisateur</span>
              <input maxLength={50} value={values.nom_utilisateur} onChange={(event) => setField("nom_utilisateur", event.target.value)} className={inputClass} />
            </label>
            <label>
              <span className="mb-2 block text-sm font-semibold">Téléphone</span>
              <input type="tel" maxLength={30} value={values.telephone} onChange={(event) => setField("telephone", event.target.value)} className={inputClass} />
            </label>
            {isVendor && (
              <label className="sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">RIB (Relevé d&apos;Identité Bancaire)</span>
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{20}"
                  minLength={20}
                  maxLength={20}
                  value={values.rib}
                  onChange={(event) => setField("rib", event.target.value.replace(/\D/g, "").slice(0, 20))}
                  className={inputClass}
                  placeholder="20 chiffres"
                />
                <span className="mt-2 block text-xs text-lunetty-muted">20 chiffres requis avant toute action dans l’espace vendeur.</span>
              </label>
            )}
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
          <section
            id="profile-panel-lenses"
            aria-labelledby="profile-heading-lenses"
            hidden={activeSection !== "lenses"}
            className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8"
          >
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-lunetty-gold-dark">
              Tarifs de la boutique
            </p>
            <h2 id="profile-heading-lenses" className="mt-2 font-sans text-2xl font-semibold">Options de verres</h2>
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
                    <legend className="mb-3 w-full">
                      <span className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold">{label}</span>
                        <button
                          type="button"
                          disabled={
                            !canEditLensOptions ||
                            lensOptionsSaving ||
                            lensOptions.length >= MAX_LENS_OPTIONS
                          }
                          onClick={() => {
                            setAddingLensOptionCategory(category);
                            setLensOptionFocusRequest((current) => current + 1);
                            setNewLensOptionLabel("");
                            setNewLensOptionSupplement("0");
                            setLensOptionFormError("");
                          }}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-lunetty-line px-3 text-xs font-semibold text-lunetty-ink transition hover:border-lunetty-gold-dark hover:bg-lunetty-cream disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Plus aria-hidden="true" className="h-4 w-4" />
                          {lensOptions.length >= MAX_LENS_OPTIONS
                            ? "Limite atteinte"
                            : "Ajouter une option"}
                        </button>
                      </span>
                    </legend>
                    <div className="divide-y divide-lunetty-line rounded-2xl border border-lunetty-line">
                      {lensOptions
                        .filter((option) => option.category === category)
                        .map((option) => (
                          <div
                            key={option.id}
                            className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(140px,200px)_auto] sm:items-center"
                          >
                            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                              <input
                                type="checkbox"
                                checked={option.enabled}
                                disabled={!canEditLensOptions || lensOptionsSaving}
                                aria-label={
                                  option.enabled
                                    ? `Masquer ${option.label} pour les clients`
                                    : `Afficher ${option.label} aux clients`
                                }
                                onChange={(event) =>
                                  updateLensOption(option.id, {
                                    enabled: event.target.checked,
                                  })
                                }
                                className="h-4 w-4 accent-lunetty-gold-dark"
                              />
                              <span className="min-w-0">
                                <span className="block truncate">{option.label}</span>
                                <span
                                  className={`mt-1 block text-xs font-normal ${
                                    option.enabled
                                      ? "text-emerald-700"
                                      : "text-lunetty-muted"
                                  }`}
                                >
                                  {option.enabled
                                    ? "Visible pour les clients"
                                    : "Masquée aux clients"}
                                </span>
                              </span>
                            </label>
                            <label className="text-sm font-medium">
                              Supplément ({store.store.devise})
                              <input
                                type="number"
                                required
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
                            <button
                              type="button"
                              disabled={
                                !canEditLensOptions ||
                                lensOptionsSaving ||
                                (!option.id.startsWith("custom-") && !option.enabled)
                              }
                              onClick={() =>
                                option.id.startsWith("custom-")
                                  ? removeLensOption(option.id)
                                  : updateLensOption(option.id, { enabled: false })
                              }
                              aria-label={
                                option.id.startsWith("custom-")
                                  ? `Supprimer l’option ${option.label}`
                                  : `Masquer ${option.label} pour les clients`
                              }
                              title={
                                option.id.startsWith("custom-")
                                  ? `Supprimer ${option.label}`
                                  : `Masquer ${option.label} pour les clients`
                              }
                              className="inline-flex min-h-10 items-center justify-center rounded-full border border-red-200 px-3 text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                    </div>
                    {addingLensOptionCategory === category && (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          addLensOption(category);
                        }}
                        className="mt-4 rounded-2xl border border-lunetty-line bg-lunetty-cream p-4"
                      >
                        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(140px,200px)]">
                          <label className="text-sm font-medium">
                            Nom de l’option
                            <input
                              ref={newLensOptionInput}
                              required
                              maxLength={80}
                              value={newLensOptionLabel}
                              onChange={(event) =>
                                setNewLensOptionLabel(event.target.value)
                              }
                              placeholder={
                                category === "design"
                                  ? "Ex. Verre amincissant"
                                  : "Ex. Revêtement hydrophobe"
                              }
                              className={`${inputClass} mt-1`}
                            />
                          </label>
                          <label className="text-sm font-medium">
                            Supplément ({store.store.devise})
                            <input
                              type="number"
                              min="0"
                              max="100000"
                              step="0.001"
                              inputMode="decimal"
                              value={newLensOptionSupplement}
                              onChange={(event) =>
                                setNewLensOptionSupplement(event.target.value)
                              }
                              className={`${inputClass} mt-1`}
                            />
                          </label>
                        </div>
                        {lensOptionFormError && (
                          <p role="alert" className="mt-3 text-sm text-red-800">
                            {lensOptionFormError}
                          </p>
                        )}
                        <div className="mt-4 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAddingLensOptionCategory(null);
                              setLensOptionFormError("");
                            }}
                            className="min-h-10 rounded-full border border-lunetty-line px-4 text-sm font-semibold"
                          >
                            Annuler
                          </button>
                          <button
                            type="submit"
                            disabled={!canEditLensOptions || lensOptionsSaving}
                            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-lunetty-ink px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-lunetty-gold dark:text-lunetty-ink"
                          >
                            <Plus aria-hidden="true" className="h-4 w-4" />
                            Ajouter
                          </button>
                        </div>
                      </form>
                    )}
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

        <section
          id="profile-panel-orders"
          aria-labelledby="profile-heading-orders"
          hidden={activeSection !== "orders"}
          className="rounded-3xl border border-lunetty-line bg-lunetty-surface p-5 sm:p-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-lunetty-gold-dark">
                {isVendor ? "Ventes de ma boutique" : "Achats"}
              </p>
              <h2 id="profile-heading-orders" className="mt-2 font-sans text-2xl font-semibold">Mes commandes</h2>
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
          <section
            id="profile-panel-close-store"
            aria-labelledby="profile-heading-close-store"
            hidden={activeSection !== "close-store"}
            className="rounded-3xl border border-red-300 bg-lunetty-surface p-5 sm:p-8"
          >
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-red-800">
              Zone sensible
            </p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
              <div>
                <h2 id="profile-heading-close-store" className="font-sans text-2xl font-semibold">Fermer la boutique</h2>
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
