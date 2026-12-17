"use client";

import { useAuth as useClerkAuth, useClerk } from "@clerk/nextjs";
import { useSignUp } from "@clerk/nextjs/legacy";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthResponse, GoogleSignupProfile, RegistrationDraft, SellerOffer, SellerOfferSnapshot, SignupRole } from "@/lib/auth";
import { runWithSubmissionGuard } from "@/lib/submission-guard";
import { useAuth as useAppAuth } from "@/lib/auth-context";
import { addRegistrationPhone, ApiError, cancelRegistration, clerkErrorMessage, clearRegistrationStorage, clearSignupStorage, continueRegistration, getRegistration, getSellerSignupOffers, getSignupConfiguration, PENDING_SIGNUP_PHONE_KEY, PENDING_SIGNUP_ROLE_KEY, REGISTRATION_ID_KEY, REGISTRATION_METHOD_KEY, REGISTRATION_TOKEN_KEY, resendRegistrationCode, selectSellerSignupOffer, startEmailRegistration, startGoogleRegistration, submitSellerApplication as sendSellerApplication, verifyRegistrationCode } from "@/lib/auth";
import FloatingInput from "./FloatingInput";
import PasswordStrength from "./PasswordStrength";

type FlowStep = "ROLE" | "METHOD" | "DETAILS" | "EMAIL" | "PHONE" | "SELLER" | "OFFER";
type RegistrationSession = { id: string; token: string; method: Method };
type Method = "EMAIL" | "GOOGLE";
type ResumeChoice =
  | { kind: "registration"; session: RegistrationSession };

type Props = {
  busy: boolean;
  initialRole?: SignupRole;
  googleProfile?: GoogleSignupProfile | null;
  onBusyChange: (busy: boolean) => void;
  onClearAuthError: () => void;
  onGoogle: (role: SignupRole) => void;
  onSuccess: (response: AuthResponse) => Promise<void>;
};

const STORAGE_ID = REGISTRATION_ID_KEY;
const STORAGE_TOKEN = REGISTRATION_TOKEN_KEY;
const STORAGE_METHOD = REGISTRATION_METHOD_KEY;

function readPendingSignupRole(): SignupRole | null {
  if (typeof window === "undefined") return null;
  try {
    const role = window.sessionStorage.getItem(PENDING_SIGNUP_ROLE_KEY);
    return role === "client" || role === "vendeur" ? role : null;
  } catch {
    return null;
  }
}

function readStoredSession(): RegistrationSession | null {
  try {
    const id = window.localStorage.getItem(STORAGE_ID) ??
      window.localStorage.getItem("lunetty.registration.id");
    const token = window.localStorage.getItem(STORAGE_TOKEN) ??
      window.localStorage.getItem("lunetty.registration.token");
    const method = window.localStorage.getItem(STORAGE_METHOD);
    if (Boolean(id) !== Boolean(token)) {
      clearRegistrationStorage();
      return null;
    }
    return id && token ? { id, token, method: method === "GOOGLE" ? "GOOGLE" : "EMAIL" } : null;
  } catch {
    throw new Error("Le stockage local est indisponible.");
  }
}

function storeSession(session: RegistrationSession) {
  try {
    window.localStorage.setItem(STORAGE_ID, session.id);
    window.localStorage.setItem(STORAGE_TOKEN, session.token);
    window.localStorage.setItem(STORAGE_METHOD, session.method);
    return true;
  } catch {
    return false;
  }
}

function nextFlowStep(draft: RegistrationDraft): FlowStep {
  if (draft.step === "EMAIL") return "EMAIL";
  if (draft.step === "TELEPHONE") return "PHONE";
  if (draft.step === "OFFRE") return "OFFER";
  if (draft.step === "VENDEUR") return "SELLER";
  return "DETAILS";
}

function progressIndex(
  step: FlowStep,
  emailVerificationRequired: boolean,
  phoneVerificationRequired: boolean,
  role: SignupRole | null,
  method: Method,
) {
  if (step === "ROLE") return 0;
  if (step === "METHOD") return 1;
  if (step === "DETAILS") return 2;
  const emailStep = emailVerificationRequired && method === "EMAIL";
  if (step === "EMAIL") return 3;
  const phoneStart = emailStep ? 4 : 3;
  if (step === "PHONE") return phoneStart;
  const sellerStart = phoneStart + (phoneVerificationRequired ? 1 : 0);
  if (step === "SELLER") return sellerStart;
  if (step === "OFFER") return sellerStart + 1;
  return role === "vendeur" ? sellerStart : phoneStart;
}

export default function RegisterForm({
  busy,
  initialRole,
  googleProfile,
  onBusyChange,
  onClearAuthError,
  onGoogle,
  onSuccess,
}: Props) {
  const clerk = useClerk();
  const { isSignedIn: clerkSignedIn, getToken: getClerkToken } = useClerkAuth();
  const { status: appAuthStatus } = useAppAuth();
  const { isLoaded: clerkSignUpLoaded, signUp: clerkSignUp } = useSignUp();
  const [step, setStep] = useState<FlowStep>("ROLE");
  const [role, setRole] = useState<SignupRole | null>(initialRole ?? null);
  const [method, setMethod] = useState<Method>(googleProfile ? "GOOGLE" : "EMAIL");
  const [registration, setRegistration] = useState<RegistrationSession | null>(null);
  const [draft, setDraft] = useState<RegistrationDraft | null>(null);
  const [resumeChoice, setResumeChoice] = useState<ResumeChoice | null>(null);
  const [resumeChecked, setResumeChecked] = useState(false);
  const [emailVerificationRequired, setEmailVerificationRequired] = useState<boolean | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [resendSeconds, setResendSeconds] = useState(60);
  const [firstName, setFirstName] = useState(googleProfile?.firstName ?? "");
  const [lastName, setLastName] = useState(googleProfile?.lastName ?? "");
  const [email, setEmail] = useState(googleProfile?.email ?? "");
  const [phone, setPhone] = useState("+216");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [shopName, setShopName] = useState("");
  const [shopAddress, setShopAddress] = useState("");
  const [shopCity, setShopCity] = useState("");
  const [businessDocuments, setBusinessDocuments] = useState<File[]>([]);
  const [sellerOffers, setSellerOffers] = useState<SellerOffer[]>([]);
  const [offerLoading, setOfferLoading] = useState(false);
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [savedOfferSnapshot, setSavedOfferSnapshot] = useState<SellerOfferSnapshot | null>(null);
  const googleStarted = useRef(false);
  const googleDraftStarted = useRef(false);
  const restartingSignup = useRef(false);
  const submissionInFlight = useRef(false);

  useEffect(() => {
    onBusyChange(working);
    return () => onBusyChange(false);
  }, [onBusyChange, working]);

  useEffect(() => {
    let active = true;
    getSignupConfiguration()
      .then((configuration) => {
        if (active) {
          setEmailVerificationRequired(configuration.emailVerificationRequired);
        }
      })
      .catch(() => {
        if (active) {
          setError("Les paramètres d’inscription ne sont pas disponibles. Réessayez plus tard.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (restartingSignup.current) return;
    let active = true;

    const inspectSavedSignup = async () => {
      const stored = readStoredSession();
      if (!stored && (!clerkSignUpLoaded || appAuthStatus === "loading")) return;

      if (stored) {
        try {
          await getRegistration(stored.id, stored.token);
          if (!active) return;
          setResumeChoice({ kind: "registration", session: stored });
          setResumeChecked(true);
          return;
        } catch (reason) {
          if (!active) return;
          if (reason instanceof ApiError && [401, 410].includes(reason.status)) {
            if (clerkSignedIn && !googleProfile) await clerk.signOut();
            clearSignupStorage();
            setError(
              reason.status === 410
                ? "Votre inscription a expiré. Vous pouvez en recommencer une."
                : "Cette inscription n’est plus disponible. Vous pouvez recommencer.",
            );
            setResumeChecked(true);
            return;
          }
          setResumeChoice({ kind: "registration", session: stored });
          setError(
            reason instanceof ApiError
              ? reason.message
              : "Impossible de vérifier l’inscription précédente. Réessayez.",
          );
          setResumeChecked(true);
          return;
        }
      }

      const pendingRole = readPendingSignupRole();
      const isIncompleteClerkEmailSignup =
        pendingRole !== null &&
        !googleProfile &&
        Boolean(clerkSignUp?.emailAddress) &&
        (clerkSignUp?.status === "complete" ||
          (clerkSignUp?.status === "missing_requirements" &&
            clerkSignUp.unverifiedFields.includes("email_address")));
      if (isIncompleteClerkEmailSignup) {
        let savedPhone = "+216";
        try {
          savedPhone = window.sessionStorage.getItem(PENDING_SIGNUP_PHONE_KEY) ?? "+216";
        } catch {
          throw new Error("Le stockage de votre navigateur est indisponible.");
        }
        const savedFirstName = clerkSignUp.firstName ?? "";
        const savedLastName = clerkSignUp.lastName ?? "";
        const savedEmail = clerkSignUp.emailAddress ?? "";
        const reset = await clerkSignUp.__internal_future.reset();
        if (reset.error) {
          throw new Error("Une ancienne tentative d’inscription n’a pas pu être effacée.");
        }
        if (clerkSignedIn && !googleProfile) await clerk.signOut();
        window.sessionStorage.removeItem(PENDING_SIGNUP_ROLE_KEY);
        window.sessionStorage.removeItem(PENDING_SIGNUP_PHONE_KEY);
        clearRegistrationStorage();
        setRole(pendingRole);
        setMethod("EMAIL");
        setFirstName(savedFirstName);
        setLastName(savedLastName);
        setEmail(savedEmail);
        setPhone(savedPhone);
        setPassword("");
        setStep("DETAILS");
        setError("Reprenez votre inscription en saisissant un mot de passe.");
        setResumeChecked(true);
        return;
      }

      if (googleProfile && initialRole) {
        setResumeChecked(true);
        return;
      }

      if (clerkSignedIn) await clerk.signOut();
      clearSignupStorage();
      setResumeChecked(true);
    };

    void inspectSavedSignup().catch((reason: unknown) => {
      if (!active) return;
      setError(clerkErrorMessage(reason, "Impossible de vérifier l’inscription précédente."));
      setResumeChecked(true);
    });

    return () => {
      active = false;
    };
  }, [
    appAuthStatus,
    clerk,
    clerkSignUp,
    clerkSignUpLoaded,
    clerkSignedIn,
    googleProfile,
    initialRole,
  ]);

  const savedOfferSnapshotFromDraft = draft?.offerSnapshot;
  useEffect(() => {
    if (step !== "OFFER" || role !== "vendeur" || !registration) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (!active) return null;
        setOfferLoading(true);
        return getSellerSignupOffers(registration.id, registration.token);
      })
      .then((offers) => {
        if (!active || !offers) return;
        setSellerOffers(offers);
        const snapshot = savedOfferSnapshotFromDraft;
        if (snapshot) {
          setSavedOfferSnapshot(snapshot);
          setSelectedOfferId(snapshot.planId);
          setSelectedAddonIds(snapshot.addons.map((addon) => addon.id));
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(
          reason instanceof ApiError
            ? reason.message
            : "Impossible de charger les offres vendeur.",
        );
      })
      .finally(() => {
        if (active) setOfferLoading(false);
      });
    return () => {
      active = false;
    };
  }, [registration, role, savedOfferSnapshotFromDraft, step]);

  const startGoogleDraft = useCallback(async () => {
    if (method !== "GOOGLE" || !googleProfile || !role || googleDraftStarted.current) return;
    googleDraftStarted.current = true;
    setError("");
    setWorking(true);
    try {
      const clerkToken = await getClerkToken();
      if (!clerkToken) {
        throw new Error("La session Google n’est pas disponible. Veuillez réessayer.");
      }
      const started = await startGoogleRegistration(clerkToken, role);
      const session = { id: started.registrationId, token: started.registrationToken, method: "GOOGLE" as const };
      setRegistration(session);
      if (!storeSession(session)) {
        setError("Le stockage de votre navigateur est indisponible. Gardez cette fenêtre ouverte pour terminer l’inscription.");
      }
      setDraft({
        id: started.registrationId,
        role,
        prenom: googleProfile.firstName,
        nom: googleProfile.lastName,
        email: googleProfile.email,
        telephone: null,
        emailVerifie: true,
        telephoneVerifie: false,
        phoneVerificationRequired: started.phoneVerificationRequired,
        step: "DETAILS",
      });
      setStep("DETAILS");
    } catch (reason) {
      googleDraftStarted.current = false;
      setError(clerkErrorMessage(reason, "Impossible de préparer votre inscription Google."));
    } finally {
      setWorking(false);
    }
  }, [getClerkToken, googleProfile, method, role]);

  useEffect(() => {
    if (
      !resumeChecked ||
      resumeChoice ||
      method !== "GOOGLE" ||
      !googleProfile ||
      !role ||
      registration ||
      googleStarted.current
    ) return;
    googleStarted.current = true;
    void startGoogleDraft();
  }, [googleProfile, method, registration, resumeChecked, resumeChoice, role, startGoogleDraft]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  const run = async (action: () => Promise<void>, fallback: string) => {
    await runWithSubmissionGuard(submissionInFlight, async () => {
      setError("");
      onClearAuthError();
      setWorking(true);
      try {
        await action();
      } catch (reason) {
        setError(clerkErrorMessage(reason, fallback));
      } finally {
        setWorking(false);
      }
    });
  };

  const continueSavedSignup = () =>
    run(async () => {
      if (!resumeChoice) {
        throw new Error("Aucune inscription précédente n’est disponible.");
      }
      const { session } = resumeChoice;
      let savedDraft: RegistrationDraft;
      try {
        savedDraft = await getRegistration(session.id, session.token);
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 410) {
          clearSignupStorage();
          setResumeChoice(null);
          setStep("ROLE");
        }
        throw reason;
      }
      if (
        googleProfile &&
        savedDraft.email.toLowerCase() !== googleProfile.email.toLowerCase()
      ) {
        throw new Error(
          "Cette inscription utilise une autre adresse e-mail. Recommencez pour continuer avec Google.",
        );
      }
      setRegistration(session);
      setDraft(savedDraft);
      setRole(savedDraft.role);
      setFirstName(savedDraft.prenom);
      setLastName(savedDraft.nom);
      setEmail(savedDraft.email);
      setPhone(savedDraft.telephone ?? "+216");
      setMethod(session.method);
      setResumeChoice(null);
      if (savedDraft.step === "EMAIL" && emailVerificationRequired === false) {
        const result = await continueRegistration(session.id, session.token);
        if ("result" in result) {
          clearSignupStorage();
          setRegistration(null);
          await onSuccess(result);
        } else {
          setDraft(result.registration);
          if (result.nextStep === "SMS" || result.nextStep === "TELEPHONE") {
            setPhoneCode("");
            setStep("PHONE");
            setResendSeconds(60);
          } else {
            setStep("SELLER");
          }
        }
        return;
      }
      if (
        savedDraft.step === "TELEPHONE" &&
        !savedDraft.phoneVerificationRequired
      ) {
        const result = await continueRegistration(session.id, session.token);
        if ("result" in result) {
          clearSignupStorage();
          setRegistration(null);
          await onSuccess(result);
        } else {
          setDraft(result.registration);
          setStep("SELLER");
        }
        return;
      }
      setStep(nextFlowStep(savedDraft));
    }, "Votre inscription précédente n’a pas pu être reprise.");

  const restartSignup = () =>
    run(async () => {
      restartingSignup.current = true;
      try {
        if (resumeChoice?.kind === "registration") {
          try {
            const result = await cancelRegistration(
              resumeChoice.session.id,
              resumeChoice.session.token,
            );
            if (!result.cancelled) {
              throw new Error("L’inscription précédente n’a pas pu être supprimée.");
            }
          } catch (reason) {
            if (
              !(reason instanceof ApiError) ||
              (reason.status !== 404 && reason.status !== 410)
            ) {
              throw reason;
            }
          }
        }
        if (clerkSignedIn) await clerk.signOut();
        if (clerkSignUp) {
          const reset = await clerkSignUp.__internal_future.reset();
          if (reset.error) {
            throw new Error("L’ancienne tentative Clerk n’a pas pu être effacée.");
          }
        }
        clearSignupStorage();
        setResumeChoice(null);
        setRegistration(null);
        setDraft(null);
        setRole(null);
        setMethod("EMAIL");
        setFirstName("");
        setLastName("");
        setEmail("");
        setPhone("+216");
        setPassword("");
        setEmailCode("");
        setPhoneCode("");
        setShopName("");
        setShopAddress("");
        setShopCity("");
        setBusinessDocuments([]);
        setSellerOffers([]);
        setSelectedOfferId("");
        setSelectedAddonIds([]);
        setSavedOfferSnapshot(null);
        setStep("ROLE");
        googleStarted.current = false;
        googleDraftStarted.current = false;
        if (googleProfile) window.location.replace("/sign-in?mode=signup");
      } finally {
        restartingSignup.current = false;
      }
    }, "L’inscription précédente n’a pas pu être supprimée. Réessayez.");

  const saveDraft = (next: RegistrationDraft) => {
    setDraft(next);
  };

  const chooseMethod = async (nextMethod: Method) => {
    if (nextMethod === method || working || busy) return;
    setError("");
    setWorking(true);
    try {
      if (registration) {
        try {
          await cancelRegistration(registration.id, registration.token);
        } catch (reason) {
          if (
            !(reason instanceof ApiError) ||
            (reason.status !== 404 && reason.status !== 410)
          ) {
            throw reason;
          }
        }
      }
      if (clerkSignUp) {
        const reset = await clerkSignUp.__internal_future.reset();
        if (reset.error) {
          throw new Error("L’ancienne tentative Clerk n’a pas pu être effacée.");
        }
      }
      if (method === "GOOGLE" && nextMethod === "EMAIL" && clerkSignedIn) {
        await clerk.signOut();
      }
      clearSignupStorage();
      setRegistration(null);
      setDraft(null);
      setResumeChoice(null);
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("+216");
      setPassword("");
      setEmailCode("");
      setPhoneCode("");
      setShopName("");
      setShopAddress("");
      setShopCity("");
      setBusinessDocuments([]);
      setSellerOffers([]);
      setSelectedOfferId("");
      setSelectedAddonIds([]);
      setSavedOfferSnapshot(null);
      setMethod(nextMethod);
      googleStarted.current = false;
      googleDraftStarted.current = false;
    } catch (reason) {
      setError(clerkErrorMessage(reason, "Impossible de changer de méthode sans risque. Réessayez."));
    } finally {
      setWorking(false);
    }
  };

  const handleDetails = () =>
    run(async () => {
      if (!role) throw new Error("Choisissez le type de compte à créer.");
      if (registration && draft?.step === "EMAIL") {
        if (emailVerificationRequired === true) {
          setStep("EMAIL");
          return;
        }
        if (emailVerificationRequired === null) {
          throw new Error("Les paramètres d’inscription ne sont pas disponibles.");
        }
        const result = await continueRegistration(registration.id, registration.token);
        if ("result" in result) {
          clearSignupStorage();
          setRegistration(null);
          await onSuccess(result);
        } else {
          setDraft(result.registration);
          if (result.nextStep === "SMS" || result.nextStep === "TELEPHONE") {
            setStep("PHONE");
            setPhoneCode("");
            setResendSeconds(60);
          } else {
            setStep("SELLER");
          }
        }
        return;
      }
      if (registration && draft?.step === "TELEPHONE") {
        if (draft.phoneVerificationRequired) {
          setStep("PHONE");
          return;
        }
        const result = await continueRegistration(registration.id, registration.token);
        if ("result" in result) {
          clearSignupStorage();
          setRegistration(null);
          await onSuccess(result);
        } else {
          saveDraft(result.registration);
          setStep("SELLER");
        }
        return;
      }
      if (method === "GOOGLE") {
        if (!registration || !draft) throw new Error("La connexion Google n’est pas prête. Veuillez réessayer.");
        try {
          const result = await addRegistrationPhone(registration.id, registration.token, {
            prenom: firstName,
            nom: lastName,
            telephone: phone,
          });
          if ("result" in result) {
            clearSignupStorage();
            setRegistration(null);
            await onSuccess(result);
            return;
          }
          if ("registration" in result && result.registration) {
            saveDraft(result.registration);
            setStep("SELLER");
            return;
          }
          if (result.nextStep !== "SMS") {
            throw new Error("La réponse d’inscription Google est invalide.");
          }
        } catch (reason) {
          const recovered = await getRegistration(registration.id, registration.token);
          if (recovered.step !== "TELEPHONE" || !recovered.phoneVerificationRequired) throw reason;
          saveDraft(recovered);
          setStep("PHONE");
          setError("Votre numéro a été enregistré, mais sa vérification n’a pas abouti. Vous pourrez réessayer.");
          return;
        }
        saveDraft({
          ...draft,
          telephone: phone,
          emailVerifie: true,
          step: "TELEPHONE",
          telephoneVerifie: false,
          phoneVerificationRequired: true,
        });
        setStep("PHONE");
        setResendSeconds(60);
        return;
      }
      if (emailVerificationRequired === null) {
        throw new Error("Les paramètres d’inscription ne sont pas disponibles.");
      }
      const result = await startEmailRegistration({
        role,
        prenom: firstName.trim(),
        nom: lastName.trim(),
        email: email.trim().toLowerCase(),
        telephone: phone,
        password,
      });
      if ("result" in result) {
        clearSignupStorage();
        await onSuccess(result);
        return;
      }
      const session = {
        id: result.registrationId,
        token: result.registrationToken,
        method: "EMAIL" as const,
      };
      setRegistration(session);
      if (!storeSession(session)) {
        setError("Le stockage de votre navigateur est indisponible. Gardez cette fenêtre ouverte pour terminer l’inscription.");
      }
      if (result.nextStep === "EMAIL") {
        setDraft({
          id: session.id,
          role,
          prenom: firstName.trim(),
          nom: lastName.trim(),
          email: email.trim().toLowerCase(),
          telephone: phone,
          emailVerifie: false,
          telephoneVerifie: false,
          phoneVerificationRequired: result.phoneVerificationRequired,
          step: "EMAIL",
        });
        setStep("EMAIL");
        setResendSeconds(result.retryAfterSeconds);
        return;
      }
      if (result.nextStep === "SMS" && result.registration) {
        setDraft(result.registration);
        setStep("PHONE");
        setResendSeconds(result.retryAfterSeconds);
        return;
      }
      if (result.nextStep === "VENDEUR" && result.registration) {
        setDraft(result.registration);
        setStep("SELLER");
        return;
      }
      throw new Error("La réponse d’inscription est invalide.");
    }, "Impossible de préparer votre inscription. Vérifiez vos informations puis réessayez.");

  const verifyEmail = () =>
    run(async () => {
      if (!registration || emailVerificationRequired !== true) {
        throw new Error("Cette inscription ne peut pas vérifier son adresse e-mail.");
      }
      const result = await verifyRegistrationCode(
        registration.id,
        registration.token,
        "email",
        emailCode,
      );
      if ("result" in result) {
        clearSignupStorage();
        setRegistration(null);
        await onSuccess(result);
        return;
      }
      if (result.nextStep === "VENDEUR") {
        saveDraft(result.registration);
        setStep("SELLER");
        return;
      }
      saveDraft(result.registration);
      setPhoneCode("");
      setStep("PHONE");
      setResendSeconds(60);
    }, "Le code e-mail n’a pas pu être vérifié.");

  const verifyPhone = () =>
    run(async () => {
      if (!registration) throw new Error("Votre inscription doit être reprise avant de vérifier le code.");
      const result = await verifyRegistrationCode(
        registration.id,
        registration.token,
        "phone",
        phoneCode,
      );
      setPhoneCode("");
      if ("nextStep" in result && result.nextStep === "VENDEUR") {
        saveDraft(result.registration);
        setStep("SELLER");
        return;
      }
      if (!("result" in result) || result.result !== "ACTIVE") {
        throw new Error("La réponse de vérification du téléphone est invalide.");
      }
      clearSignupStorage();
      setRegistration(null);
      await onSuccess(result);
    }, "La vérification du téléphone n’a pas abouti.");

  const resendCode = () =>
    run(async () => {
      if (step === "EMAIL") {
        if (!registration) throw new Error("Votre inscription doit être reprise avant de renvoyer un code.");
        await resendRegistrationCode(
          registration.id,
          registration.token,
          "EMAIL",
        );
        setResendSeconds(60);
        return;
      }
      if (!registration) throw new Error("Votre inscription doit être reprise avant de renvoyer un code.");
      await resendRegistrationCode(
        registration.id,
        registration.token,
        "SMS",
      );
      setResendSeconds(60);
    }, "Le code n’a pas pu être renvoyé.");

  const submitSellerApplication = (withoutPaidOffer = false) =>
    run(async () => {
      if (!registration) throw new Error("Votre inscription doit être reprise avant de créer votre boutique.");
      if (!withoutPaidOffer && (!savedOfferSnapshot || savedOfferSnapshot.planId !== selectedOfferId)) {
        throw new Error("Choisissez une offre et enregistrez votre choix avant de créer votre boutique.");
      }
      const form = new FormData();
      form.set("nom_magasin", shopName);
      form.set("adresse_ligne_1", shopAddress);
      form.set("adresse_ville", shopCity);
      if (withoutPaidOffer) form.set("without_offer", "true");
      businessDocuments.forEach((document) => form.append("documents", document));
      const response = await sendSellerApplication(registration.id, registration.token, form);
      clearSignupStorage();
      setRegistration(null);
      await onSuccess(response);
    }, "Votre boutique n’a pas pu être créée.");

  const saveSellerOffer = (planId: string, addonIds: string[]) =>
    run(async () => {
      if (!registration) {
        throw new Error("Votre inscription doit être reprise avant de choisir une offre.");
      }
      const snapshot = await selectSellerSignupOffer(
        registration.id,
        registration.token,
        planId,
        addonIds,
      );
      setSelectedOfferId(planId);
      setSelectedAddonIds(addonIds);
      setSavedOfferSnapshot(snapshot);
    }, "Votre choix d’offre n’a pas pu être enregistré.");

  const goBack = () => {
    setError("");
    if (step === "METHOD") setStep(googleProfile && clerkSignedIn ? "DETAILS" : "ROLE");
    else if (step === "DETAILS") setStep("METHOD");
    else if (step === "EMAIL") {
      setEmailCode("");
      setStep("DETAILS");
    }
    else if (step === "PHONE" && method === "GOOGLE") setStep("DETAILS");
    else if (step === "PHONE" && draft?.emailVerifie) setStep("EMAIL");
    else if (step === "PHONE") setStep("DETAILS");
    else if (step === "OFFER") setStep("SELLER");
    else if (step === "SELLER") setStep("PHONE");
  };

  const canGoBack =
    (step === "METHOD" && !googleProfile && !registration) ||
    step === "EMAIL" ||
    step === "PHONE" ||
    step === "SELLER" ||
    step === "OFFER" ||
    step === "DETAILS";
  const lockedDetails = Boolean(
    registration && (method === "EMAIL" || draft?.step === "TELEPHONE"),
  );
  const phoneVerificationRequired = draft?.phoneVerificationRequired ?? false;
  const emailStepInProgress = emailVerificationRequired === true && method === "EMAIL";
  const progress = progressIndex(
    step,
    emailStepInProgress,
    phoneVerificationRequired,
    role,
    method,
  );
  const progressLabels = [
    "Profil",
    "Méthode",
    "Coordonnées",
    ...(emailStepInProgress ? ["E-mail"] : []),
    ...(phoneVerificationRequired ? ["Téléphone"] : []),
    ...(role === "vendeur" ? ["Dossier", "Offre"] : []),
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        {canGoBack ? (
          <button
            type="button"
            onClick={goBack}
            disabled={busy || working}
            className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold text-muted transition hover:bg-black/5 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 dark:hover:bg-white/10"
          >
            <span aria-hidden="true">←</span> {step === "EMAIL" ? "Modifier l’adresse e-mail" : step === "OFFER" ? "Modifier le dossier" : "Retour"}
          </button>
        ) : <span />}
        <p className="text-right text-xs font-semibold text-muted" aria-live="polite">
          Étape {progress + 1} sur {progressLabels.length}
        </p>
      </div>

      <div aria-label="Progression de l’inscription" className="space-y-2">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${progressLabels.length}, minmax(0, 1fr))` }} aria-hidden="true">
          {progressLabels.map((label, index) => (
            <span
              key={label}
              className={`h-1.5 rounded-full ${index <= progress ? "bg-foreground" : "bg-line"}`}
            />
          ))}
        </div>
        <ol className="grid gap-1 text-center text-[10px] font-semibold text-muted" style={{ gridTemplateColumns: `repeat(${progressLabels.length}, minmax(0, 1fr))` }}>
          {progressLabels.map((label, index) => (
            <li key={label} aria-current={index === progress ? "step" : undefined}>
              {label}
            </li>
          ))}
        </ol>
      </div>

      {step === "ROLE" && !resumeChecked && (
        <p role="status" className="rounded-xl border border-line p-4 text-sm text-muted">
          Vérification d’une éventuelle inscription en cours…
        </p>
      )}

      {step === "ROLE" && resumeChecked && resumeChoice && (
        <section aria-labelledby="signup-resume-title" className="space-y-4">
          <div>
            <h2 id="signup-resume-title" className="text-lg font-semibold text-foreground">
              Une inscription est en cours
            </h2>
            <p className="mt-1 text-sm text-muted">
              Vous pouvez reprendre là où vous vous êtes arrêté ou recommencer avec de nouvelles informations.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || working || emailVerificationRequired === null}
            onClick={() => void continueSavedSignup()}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continuer
          </button>
          <button
            type="button"
            disabled={busy || working}
            onClick={() => void restartSignup()}
            className="min-h-12 w-full rounded-full border border-line px-5 text-sm font-semibold text-foreground transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-white/10"
          >
            Recommencer
          </button>
        </section>
      )}

      {step === "ROLE" && resumeChecked && !resumeChoice && (
        <section aria-labelledby="signup-role-title" className="space-y-4">
          <div>
            <h2 id="signup-role-title" className="text-lg font-semibold text-foreground">Quel est votre projet ?</h2>
            <p className="mt-1 text-sm text-muted">Choisissez le type de compte qui vous correspond.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              { value: "client" as const, label: "Je cherche des lunettes", detail: "Découvrez et choisissez vos prochaines lunettes." },
              { value: "vendeur" as const, label: "Je vends des lunettes", detail: "Présentez votre boutique et vos collections." },
            ]).map((choice) => (
              <button
                key={choice.value}
                type="button"
                aria-pressed={role === choice.value}
                onClick={() => setRole(choice.value)}
                className={`min-h-36 rounded-2xl border p-5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  role === choice.value
                    ? "border-foreground bg-foreground/[0.04] shadow-sm"
                    : "border-line bg-white/50 hover:border-foreground/50 dark:bg-white/[0.03]"
                }`}
              >
                <span className="flex items-center justify-between gap-3 text-base font-semibold text-foreground">
                  {choice.label}
                  <span aria-hidden="true" className={`grid size-5 place-items-center rounded-full border ${role === choice.value ? "border-foreground bg-foreground text-background" : "border-line"}`}>
                    {role === choice.value ? "✓" : ""}
                  </span>
                </span>
                <span className="mt-3 block text-sm leading-6 text-muted">{choice.detail}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!role || busy || working}
            onClick={() => setStep("METHOD")}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continuer
          </button>
        </section>
      )}

      {step === "METHOD" && (
        <section aria-labelledby="signup-method-title" className="space-y-4">
          <div>
            <h2 id="signup-method-title" className="text-lg font-semibold text-foreground">Comment souhaitez-vous vous inscrire ?</h2>
            <p className="mt-1 text-sm text-muted">Vous pourrez compléter votre profil après cette étape.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              { value: "GOOGLE" as const, title: "Continuer avec Google", description: "Inscription rapide et sécurisée." },
              { value: "EMAIL" as const, title: "Avec mon e-mail", description: "Créez un compte avec vos coordonnées." },
            ]).map((choice) => (
              <button
                key={choice.value}
                type="button"
                disabled={working || busy}
                aria-pressed={method === choice.value}
                onClick={() => void chooseMethod(choice.value)}
                className={`min-h-28 rounded-2xl border p-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  method === choice.value ? "border-foreground bg-foreground/[0.04]" : "border-line hover:border-foreground/50"
                }`}
              >
                <span className="block font-semibold text-foreground">{choice.title}</span>
                <span className="mt-2 block text-sm text-muted">{choice.description}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={
              busy ||
              working ||
              !role ||
              (method === "EMAIL" && emailVerificationRequired === null)
            }
            onClick={() => {
              if (method === "EMAIL") setStep("DETAILS");
              else if (googleProfile && clerkSignedIn) setStep("DETAILS");
              else if (role) onGoogle(role);
            }}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {method === "GOOGLE" ? "Continuer avec Google" : "Continuer avec l’e-mail"}
          </button>
        </section>
      )}

      {step === "DETAILS" && (
        <section aria-labelledby="signup-details-title" className="space-y-4">
          <div>
            <h2 id="signup-details-title" className="text-lg font-semibold text-foreground">Vos coordonnées</h2>
            <p className="mt-1 text-sm text-muted">
              {method === "GOOGLE"
                ? phoneVerificationRequired
                  ? "Vérifiez votre nom et ajoutez un numéro de téléphone."
                  : "Votre adresse Google est vérifiée. Ajoutez un numéro de téléphone, conservé sans vérification."
                : emailVerificationRequired === true
                  ? "Nous vous enverrons un code pour vérifier votre adresse e-mail. Votre numéro sera conservé sans vérification."
                  : emailVerificationRequired === false
                    ? "Votre adresse e-mail ne sera pas vérifiée pendant l’inscription. Votre numéro sera conservé sans vérification."
                    : "Chargement des paramètres d’inscription…"}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FloatingInput
              id="signup-first-name"
              label="Prénom"
              value={firstName}
              onChange={setFirstName}
              autoComplete="given-name"
              required
              readOnly={lockedDetails}
            />
            <FloatingInput
              id="signup-last-name"
              label="Nom"
              value={lastName}
              onChange={setLastName}
              autoComplete="family-name"
              required
              readOnly={lockedDetails}
            />
          </div>
          <FloatingInput
            id="signup-email"
            label="Adresse e-mail"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            inputMode="email"
            required
            readOnly={Boolean(method === "GOOGLE" || lockedDetails)}
          />
          <FloatingInput
            id="signup-phone"
            label="Téléphone (+216)"
            type="tel"
            value={phone}
            onChange={setPhone}
            autoComplete="tel"
            inputMode="tel"
            required
            readOnly={Boolean(lockedDetails || (method === "GOOGLE" && draft?.step === "TELEPHONE"))}
          />
          {method !== "GOOGLE" && !lockedDetails && (
            <div className="space-y-2">
              <FloatingInput
                id="signup-password"
                label="Mot de passe"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                required
                endAdornment={
                  <button
                    type="button"
                    aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((visible) => !visible)}
                    className="grid size-10 place-items-center rounded-full text-muted transition hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {showPassword ? "Masquer" : "Afficher"}
                  </button>
                }
              />
              <PasswordStrength password={password} />
              <p className="text-xs text-muted">12 caractères minimum.</p>
            </div>
          )}
          {method === "GOOGLE" && (
            <div className="rounded-xl bg-foreground/[0.04] p-3 text-sm text-muted">
              Adresse Google vérifiée : <span className="font-semibold text-foreground">{email}</span>
            </div>
          )}
          <button
            type="button"
            disabled={
              busy ||
              working ||
              (method === "EMAIL" && emailVerificationRequired === null) ||
              !role ||
              !firstName.trim() ||
              !lastName.trim() ||
              !email.trim() ||
              !phone.trim() ||
              (method === "EMAIL" && password.length < 12)
            }
            onClick={() => void handleDetails()}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {registration && draft?.step === "TELEPHONE"
              ? "Revenir à la vérification"
              : method === "GOOGLE"
                ? phoneVerificationRequired
                  ? "Vérifier mon téléphone"
                  : "Continuer"
                : emailVerificationRequired
                  ? "Recevoir mon code e-mail"
                  : "Continuer"}
          </button>
        </section>
      )}

      {step === "EMAIL" && (
        <section aria-labelledby="signup-email-code-title" className="space-y-4">
          <div>
            <h2 id="signup-email-code-title" className="text-lg font-semibold text-foreground">Vérifiez votre e-mail</h2>
            <p className="mt-1 text-sm text-muted">
              Saisissez le code à 6 chiffres envoyé à <strong className="text-foreground">{email}</strong>.
            </p>
          </div>
          <FloatingInput
            id="signup-email-code"
            label="Code reçu par e-mail"
            type="text"
            value={emailCode}
            onChange={(value) => setEmailCode(value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={6}
          />
          <button
            type="button"
            disabled={busy || working || emailCode.length !== 6}
            onClick={() => void verifyEmail()}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Vérifier
          </button>
          <ResendControl seconds={resendSeconds} busy={busy || working} onResend={resendCode} />
        </section>
      )}

      {step === "PHONE" && (
        <section aria-labelledby="signup-phone-code-title" className="space-y-4">
          <div>
            <h2 id="signup-phone-code-title" className="text-lg font-semibold text-foreground">Vérifiez votre téléphone</h2>
            <p className="mt-1 text-sm text-muted">
              {draft?.telephoneVerifie ? "Votre numéro de téléphone est vérifié." : <>Saisissez le code à 6 chiffres envoyé au <strong className="text-foreground">{phone}</strong>.</>}
            </p>
          </div>
          {draft?.telephoneVerifie ? (
            <div role="status" className="rounded-xl border border-line p-4 text-sm font-medium text-foreground">
              Numéro de téléphone vérifié
            </div>
          ) : (
            <FloatingInput
              id="signup-phone-code"
              label="Code de vérification du téléphone"
              value={phoneCode}
              onChange={(value) => setPhoneCode(value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={6}
            />
          )}
          <button
            type="button"
            disabled={busy || working || (!draft?.telephoneVerifie && phoneCode.length !== 6)}
            onClick={() => {
              if (draft?.telephoneVerifie) setStep("SELLER");
              else void verifyPhone();
            }}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {role === "vendeur" ? "Continuer vers mon dossier" : "Vérifier et créer mon compte"}
          </button>
          {!draft?.telephoneVerifie && (
            <ResendControl seconds={resendSeconds} busy={busy || working} onResend={resendCode} />
          )}
        </section>
      )}

      {step === "SELLER" && (
        <section aria-labelledby="signup-seller-title" className="space-y-4">
          <div>
            <h2 id="signup-seller-title" className="text-lg font-semibold text-foreground">Présentez votre boutique</h2>
            <p className="mt-1 text-sm text-muted">Renseignez les informations de votre boutique pour créer votre espace vendeur.</p>
          </div>
          <FloatingInput
            id="signup-shop-name"
            label="Nom de la boutique"
            value={shopName}
            onChange={setShopName}
            required
          />
          <label htmlFor="signup-shop-address" className="block text-sm font-semibold text-foreground">
            Adresse de la boutique <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="signup-shop-address"
            value={shopAddress}
            onChange={(event) => setShopAddress(event.target.value)}
            required
            rows={3}
            className="min-h-24 w-full resize-y rounded-xl border border-line bg-white/70 px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15 dark:bg-white/[0.04]"
          />
          <FloatingInput
            id="signup-shop-city"
            label="Ville"
            value={shopCity}
            onChange={setShopCity}
            required
          />
          <div className="space-y-2">
            <label htmlFor="signup-business-documents" className="block text-sm font-semibold text-foreground">
              Documents professionnels <span aria-hidden="true">*</span>
            </label>
            <input
              id="signup-business-documents"
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg"
              onChange={(event) => setBusinessDocuments(Array.from(event.target.files ?? []))}
              className="block min-h-12 w-full rounded-xl border border-line bg-white/70 p-3 text-sm text-foreground file:mr-3 file:rounded-full file:border-0 file:bg-foreground file:px-4 file:py-2 file:text-xs file:font-bold file:text-background dark:bg-white/[0.04]"
            />
            <p className="text-xs text-muted">PDF, JPG ou PNG. Ajoutez les justificatifs de votre activité.</p>
          </div>
          <button
            type="button"
            disabled={busy || working || !shopName.trim() || !shopAddress.trim() || !shopCity.trim() || businessDocuments.length === 0}
            onClick={() => setStep("OFFER")}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Continuer vers mon offre
          </button>
        </section>
      )}

      {step === "OFFER" && role === "vendeur" && (
        <section aria-labelledby="signup-offer-title" className="space-y-4">
          <div>
            <h2 id="signup-offer-title" className="text-lg font-semibold text-foreground">Choisissez votre offre</h2>
            <p className="mt-1 text-sm text-muted">
              Vous pouvez créer votre boutique avec l’offre sélectionnée ou poursuivre sans offre payante.
            </p>
          </div>
          {offerLoading ? (
            <p className="rounded-xl border border-line p-4 text-sm text-muted" role="status">
              Chargement des offres…
            </p>
          ) : sellerOffers.length === 0 && !savedOfferSnapshot ? (
            <p className="rounded-xl border border-line p-4 text-sm text-muted" role="status">
              Aucune offre vendeur n’est disponible pour le moment. Vous pouvez poursuivre sans offre payante.
            </p>
          ) : (
            <div className="space-y-3">
              {sellerOffers.map((offer) => {
                const selected = selectedOfferId === offer.id;
                const selectedTotal = offer.price + offer.addons
                  .filter((addon) => selectedAddonIds.includes(addon.id))
                  .reduce((total, addon) => total + addon.price, 0);
                const savedSelectionForOffer =
                  savedOfferSnapshot?.planId === offer.id
                    ? savedOfferSnapshot
                    : null;
                const snapshotMatchesOffer = savedSelectionForOffer
                  ? offerMatchesSnapshot(offer, savedSelectionForOffer)
                  : true;
                return (
                  <article
                    key={offer.id}
                    className={`rounded-2xl border p-4 transition ${
                      selected
                        ? "border-foreground bg-foreground/[0.04] shadow-sm"
                        : "border-line bg-white/50 dark:bg-white/[0.03]"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      disabled={busy || working}
                      onClick={() => {
                        if (!selected) void saveSellerOffer(offer.id, []);
                      }}
                      className="w-full rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                    >
                      <span className="flex items-start justify-between gap-4">
                        <span>
                          <span className="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">
                            {offer.name}
                            {offer.badge && (
                              <span className="rounded-full bg-foreground px-2 py-1 text-[10px] font-bold text-background">
                                {offer.badge}
                              </span>
                            )}
                          </span>
                          {offer.description && (
                            <span className="mt-1 block text-sm text-muted">{offer.description}</span>
                          )}
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-lg font-bold text-foreground">
                            {selected
                              ? savedSelectionForOffer?.totalPrice ?? selectedTotal
                              : offer.price} DT
                          </span>
                          <span className="block text-xs text-muted">
                            {periodLabel(offer.billingPeriod)}
                          </span>
                        </span>
                      </span>
                    </button>
                    <ul className="mt-3 space-y-1 text-sm text-muted">
                      {Object.entries(offer.features)
                        .filter(([, enabled]) => enabled)
                        .map(([key]) => (
                          <li key={key}>✓ {featureLabel(key)}</li>
                        ))}
                    </ul>
                    {selected && savedSelectionForOffer && !snapshotMatchesOffer && (
                      <p className="mt-3 text-xs text-muted">
                        Votre tarif enregistré reste inchangé. Les modifications récentes de cette offre ne s’appliquent pas à cette inscription.
                      </p>
                    )}
                    {selected && offer.addons.length > 0 && snapshotMatchesOffer && (
                      <fieldset className="mt-4 space-y-2 border-t border-line pt-3">
                        <legend className="mb-2 text-sm font-semibold text-foreground">
                          Options
                        </legend>
                        {offer.addons.map((addon) => (
                          <label
                            key={addon.id}
                            className="flex min-h-10 items-center justify-between gap-3 text-sm text-foreground"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedAddonIds.includes(addon.id)}
                                disabled={busy || working}
                                onChange={(event) => {
                                  const nextAddonIds = event.target.checked
                                    ? [...selectedAddonIds, addon.id]
                                    : selectedAddonIds.filter((id) => id !== addon.id);
                                  void saveSellerOffer(offer.id, nextAddonIds);
                                }}
                                className="size-4 accent-foreground"
                              />
                              {addon.name}
                            </span>
                            <span className="text-muted">+{addon.price} DT</span>
                          </label>
                        ))}
                        <p className="text-right text-sm font-bold text-foreground">
                          Total : {selectedTotal} DT {periodShortLabel(offer.billingPeriod)}
                        </p>
                      </fieldset>
                    )}
                  </article>
                );
              })}
              {savedOfferSnapshot &&
                !sellerOffers.some((offer) => offer.id === savedOfferSnapshot.planId) && (
                  <article className="rounded-2xl border border-line p-4">
                    <p className="text-sm text-muted">
                      Votre choix enregistré ({savedOfferSnapshot.planName}) n’est plus proposé.
                      Il reste sauvegardé pour cette inscription.
                    </p>
                    <p className="mt-2 font-semibold text-foreground">
                      {savedOfferSnapshot.totalPrice} DT {periodShortLabel(savedOfferSnapshot.billingPeriod)}
                    </p>
                  </article>
                )}
            </div>
          )}
          {savedOfferSnapshot && (
            <div className="rounded-xl bg-foreground/[0.04] p-3 text-sm text-foreground" role="status">
              Offre enregistrée : <strong>{savedOfferSnapshot.planName}</strong>
              {savedOfferSnapshot.addons.length > 0 && (
                <> — {savedOfferSnapshot.addons.map((addon) => addon.name).join(", ")}</>
              )}
              <br />
              Total : <strong>{savedOfferSnapshot.totalPrice} DT {periodShortLabel(savedOfferSnapshot.billingPeriod)}</strong>
            </div>
          )}
          <button
            type="button"
            disabled={
              busy ||
              working ||
              offerLoading ||
              !savedOfferSnapshot ||
              savedOfferSnapshot.planId !== selectedOfferId ||
              !shopName.trim() ||
              !shopAddress.trim() ||
              !shopCity.trim()
            }
            onClick={() => void submitSellerApplication()}
            className="min-h-12 w-full rounded-full bg-foreground px-5 text-sm font-bold text-background transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Créer ma boutique avec cette offre
          </button>
          <button
            type="button"
            disabled={busy || working || !shopName.trim() || !shopAddress.trim() || !shopCity.trim()}
            onClick={() => void submitSellerApplication(true)}
            className="min-h-12 w-full rounded-full border border-line px-5 text-sm font-bold text-foreground transition hover:bg-foreground/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Créer ma boutique sans offre payante
          </button>
        </section>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-red-700/20 bg-red-700/5 px-4 py-3 text-sm font-medium text-red-800 dark:text-red-300">
          {error}
        </p>
      )}
      {googleProfile && method === "GOOGLE" && !registration && error && (
        <button
          type="button"
          disabled={busy || working}
          onClick={() => {
            googleStarted.current = false;
            void startGoogleDraft();
          }}
          className="min-h-10 rounded-full px-3 text-sm font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
        >
          Réessayer la connexion Google
        </button>
      )}
    </div>
  );
}

function periodLabel(period: SellerOffer["billingPeriod"]) {
  if (period === "MENSUEL") return "par mois";
  if (period === "ANNUEL") return "par an";
  return "paiement unique";
}

function periodShortLabel(period: SellerOffer["billingPeriod"]) {
  if (period === "MENSUEL") return "par mois";
  if (period === "ANNUEL") return "par an";
  return "au total";
}

function featureLabel(key: string) {
  const labels: Record<string, string> = {
    glasses_sales: "Vente de lunettes",
    stock_management: "Gestion du stock",
    ai_assistant: "Assistant IA",
  };
  return labels[key] ?? key.replace(/_/g, " ");
}

function offerMatchesSnapshot(
  offer: SellerOffer,
  snapshot: SellerOfferSnapshot,
) {
  if (
    offer.price !== snapshot.price ||
    offer.billingPeriod !== snapshot.billingPeriod
  ) {
    return false;
  }
  const expectedFeatures = { ...offer.features };
  for (const addon of snapshot.addons) {
    const currentAddon = offer.addons.find((item) => item.id === addon.id);
    if (
      !currentAddon ||
      currentAddon.name !== addon.name ||
      currentAddon.price !== addon.price ||
      currentAddon.featureKey !== addon.featureKey
    ) {
      return false;
    }
    expectedFeatures[addon.featureKey] = true;
  }
  const snapshotFeatureEntries = Object.entries(snapshot.features);
  return (
    snapshotFeatureEntries.length === Object.keys(expectedFeatures).length &&
    snapshotFeatureEntries.every(
      ([key, enabled]) => expectedFeatures[key] === enabled,
    )
  );
}

function ResendControl({
  seconds,
  busy,
  onResend,
}: {
  seconds: number;
  busy: boolean;
  onResend: () => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-1 text-sm text-muted">
      <span>Vous n’avez pas reçu le code ?</span>
      <button
        type="button"
        disabled={busy || seconds > 0}
        onClick={() => void onResend()}
        className="min-h-10 rounded-full px-2 font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
      >
        {seconds > 0 ? `Renvoyer dans ${seconds} s` : "Renvoyer le code"}
      </button>
    </div>
  );
}
