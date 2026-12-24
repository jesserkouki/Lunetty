import { rateLimitMessage } from './http-errors';
export const API = '/backend';
const TOKEN_KEY = 'lunetty_token';

/** Fired on window when an authenticated request comes back 401 (token expired/invalid). */
export const AUTH_EXPIRED_EVENT = 'auth:expired';
const SPACE_KEY = 'lunetty_space';
export const PENDING_SIGNUP_ROLE_KEY = 'lunetty.signup.role';
export const PENDING_SIGNUP_PHONE_KEY = 'lunetty.signup.phone';
export type AccountType =
  | 'CLIENT'
  | 'COLLABORATEUR'
  | 'VENDEUR'
  | 'VENDEUR_PENDING'
  | 'VENDEUR_REJECTED'
  | 'OPTICIAN';
export type SignupRole = 'client' | 'vendeur';
export type RegistrationStep = 'DETAILS' | 'EMAIL' | 'TELEPHONE' | 'VENDEUR' | 'OFFRE';

export type SellerOfferFeatureSet = Record<string, boolean>;

export type SellerOfferSnapshot = {
  planId: string;
  planName: string;
  price: number;
  billingPeriod: 'MENSUEL' | 'ANNUEL' | 'UNIQUE';
  features: SellerOfferFeatureSet;
  addons: Array<{
    id: string;
    name: string;
    price: number;
    featureKey: string;
  }>;
  totalPrice: number;
  currency: 'DT';
};

export type SellerOffer = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  billingPeriod: 'MENSUEL' | 'ANNUEL' | 'UNIQUE';
  badge: string | null;
  displayOrder: number;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVEE';
  features: SellerOfferFeatureSet;
  addons: Array<{
    id: string;
    name: string;
    price: number;
    featureKey: string;
    displayOrder: number;
    active: boolean;
  }>;
};
export const REGISTRATION_ID_KEY = 'lunetty:registration-id';
export const REGISTRATION_TOKEN_KEY = 'lunetty:registration-token';
export const REGISTRATION_METHOD_KEY = 'lunetty:registration-method';
const LEGACY_REGISTRATION_STORAGE_KEYS = [
  'lunetty.registration.id',
  'lunetty.registration.token',
];

export function clearRegistrationStorage() {
  let failed = false;
  try {
    for (const key of [
      REGISTRATION_ID_KEY,
      REGISTRATION_TOKEN_KEY,
      REGISTRATION_METHOD_KEY,
      ...LEGACY_REGISTRATION_STORAGE_KEYS,
    ]) {
      window.localStorage.removeItem(key);
    }
  } catch {
    failed = true;
  }
  if (failed) throw new Error('Impossible de supprimer les données locales de cette inscription.');
}

export function clearSignupStorage() {
  let failed = false;
  try {
    clearRegistrationStorage();
  } catch {
    failed = true;
  }
  try {
    window.sessionStorage.removeItem(PENDING_SIGNUP_ROLE_KEY);
    window.sessionStorage.removeItem(PENDING_SIGNUP_PHONE_KEY);
  } catch {
    failed = true;
  }
  if (failed) throw new Error('Impossible de supprimer les données locales de cette inscription.');
}

export type GoogleSignupProfile = {
  firstName: string;
  lastName: string;
  email: string;
};

export type AuthUser = {
  id: string;
  role: 'CLIENT' | 'VENDEUR' | 'ADMIN' | 'SUPER_ADMIN';
  doit_changer_mot_de_passe?: boolean;
  prenom: string;
  nom: string;
  email: string;
  nom_utilisateur: string | null;
  telephone: string | null;
  rib?: string | null;
  url_image_profil: string | null;
  langue_preferee: string;
  offre_vendeur_snapshot?: SellerOfferSnapshot | null;
};

export type CurrentUser = AuthUser & { name: string; accountType: AccountType };

export type RegistrationDraft = {
  id: string;
  role: SignupRole;
  prenom: string;
  nom: string;
  email: string;
  telephone: string | null;
  emailVerifie: boolean;
  telephoneVerifie: boolean;
  phoneVerificationRequired: boolean;
  step: RegistrationStep;
  offerSnapshot?: SellerOfferSnapshot | null;
};

export type RegistrationStart = {
  registrationId: string;
  registrationToken: string;
  nextStep: 'DETAILS' | 'EMAIL' | 'SMS' | 'VENDEUR';
  retryAfterSeconds: number;
  phoneVerificationRequired: boolean;
  registration?: RegistrationDraft;
};

export type RegistrationVerificationResult =
  | { nextStep: 'TELEPHONE' | 'SMS' | 'VENDEUR'; registration: RegistrationDraft }
  | { result: 'ACTIVE'; user: AuthUser; accessToken: string };

export type EmailRegistrationResult =
  | RegistrationStart
  | { result: 'ACTIVE'; user: AuthUser; accessToken: string };

export type ProfilePatch = Partial<
  Pick<
    AuthUser,
    'prenom' | 'nom' | 'nom_utilisateur' | 'telephone' | 'rib' | 'url_image_profil' | 'langue_preferee'
  >
>;

export const toCurrentUser = (user: AuthUser, accountType: AccountType): CurrentUser => {
  const cleanName = (value: string) =>
    value.trim().replace(/^[\s.,;:]+|[\s.,;:]+$/g, '').replace(/\s+/g, ' ');
  const prenom = cleanName(user.prenom);
  const nom = cleanName(user.nom);
  return {
    ...user,
    prenom,
    nom,
    name: `${prenom} ${nom}`.trim(),
    accountType,
  };
};

export function safeInternalRedirect(value: string | null, origin: string): string | null {
  if (!value) return null;
  try {
    const target = new URL(value, origin);
    return target.origin === origin
      ? `${target.pathname}${target.search}${target.hash}`
      : null;
  } catch {
    return null;
  }
}

// ---- token storage (guarded: storage can throw in private mode) ----
export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
export const setToken = (token: string | null, remember = true) => {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      return;
    }

    const storage = remember ? localStorage : sessionStorage;
    const otherStorage = remember ? sessionStorage : localStorage;
    storage.setItem(TOKEN_KEY, token);
    otherStorage.removeItem(TOKEN_KEY);
  } catch {}
};


export const getSpace = (): AccountType => {
  try { return localStorage.getItem(SPACE_KEY) === 'VENDEUR' || localStorage.getItem(SPACE_KEY) === 'OPTICIAN' ? 'VENDEUR' : 'CLIENT'; }
  catch { return 'CLIENT'; }
};
export const setSpace = (space: AccountType | null) => {
  try {
    if (space) localStorage.setItem(SPACE_KEY, space === 'VENDEUR' || space === 'VENDEUR_PENDING' || space === 'VENDEUR_REJECTED' || space === 'OPTICIAN' ? 'VENDEUR' : 'CLIENT');
    else localStorage.removeItem(SPACE_KEY);
  } catch {}
};


// ---- errors ----
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function clerkErrorMessage(reason: unknown, fallback: string): string {
  if (reason instanceof ApiError) return reason.message;

  let error = typeof reason === 'object' && reason !== null
    ? reason as { errors?: unknown; message?: unknown }
    : null;
  if (typeof error?.message === 'string') {
    try {
      const parsed: unknown = JSON.parse(error.message);
      if (typeof parsed === 'object' && parsed !== null) {
        error = parsed as { errors?: unknown; message?: unknown };
      }
    } catch {
      // Clerk errors can also expose a plain message string.
    }
  }
  const clerkErrors = Array.isArray(error?.errors) ? error.errors : [];
  const firstError = clerkErrors[0];
  const detail =
    typeof firstError === 'object' && firstError !== null
      ? 'long_message' in firstError && typeof firstError.long_message === 'string'
        ? firstError.long_message
        : 'message' in firstError && typeof firstError.message === 'string'
          ? firstError.message
          : ''
      : '';
  const code =
    typeof firstError === 'object' && firstError !== null && 'code' in firstError
      ? firstError.code
      : undefined;

  if (typeof code === 'string') {
    const messages: Record<string, string> = {
      session_exists: 'Une session de connexion précédente a été nettoyée. Réessayez.',
      form_code_incorrect: 'Le code saisi est incorrect. Vérifiez-le puis réessayez.',
      form_code_expired: 'Ce code a expiré. Demandez un nouveau code pour continuer.',
      verification_expired: 'Ce code a expiré. Demandez un nouveau code pour continuer.',
      form_code_attempts_exceeded: 'Trop de tentatives. Demandez un nouveau code puis réessayez.',
      verification_too_many_attempts: 'Trop de tentatives. Demandez un nouveau code puis réessayez.',
      too_many_attempts: 'Trop de tentatives. Réessayez dans quelques minutes.',
      rate_limit_exceeded: 'Trop de demandes. Réessayez dans quelques minutes.',
      form_identifier_exists: 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous ou utilisez Google.',
      form_param_unknown: detail.includes('email_address')
        ? 'L’inscription par e-mail n’est pas activée dans Clerk. Activez Adresse e-mail et le code de vérification par e-mail dans les paramètres de l’instance.'
        : fallback,
    };
    if (messages[code]) return messages[code];
    return fallback;
  }

  return fallback;
}

const FR_MESSAGES: Record<string, string> = {
  'Invalid email or password': 'Email ou mot de passe incorrect.',
  'This account is not active': "Ce compte n'est pas actif.",
  'Account is unavailable': 'Ce compte est indisponible.',
  'A valid email address is required': 'Adresse email invalide.',
  'Password must be at least 12 characters': 'Le mot de passe doit contenir au moins 12 caractères.',
  'An account already exists for that email or username': 'Un compte existe déjà avec cet email.',
  'An account already exists for that email or Clerk identity': 'Un compte existe déjà avec cet email ou cette identité.',
  'This email is linked to a different Clerk identity': 'Cette adresse e-mail est associée à une autre identité.',
  'The Clerk email is already used by another application account': 'Cette adresse e-mail est déjà utilisée par un autre compte.',
  'This email was linked to another identity; sign in again': 'Cette adresse e-mail vient d’être associée à une autre identité. Reconnectez-vous.',
  'A verified primary email address is required': 'Une adresse e-mail principale vérifiée est requise.',
  'The verified Clerk email is not supported by this application': 'Cette adresse e-mail vérifiée n’est pas prise en charge.',
  'Clerk session has no user identity': 'La session Clerk ne contient aucune identité utilisateur.',
  'Invalid or expired Clerk session token': 'Votre session Google a expiré. Reconnectez-vous.',
  'That username is already in use': "Ce nom d'utilisateur est déjà pris.",
  'Bearer access token is required': 'Veuillez vous connecter.',
  'Invalid or expired access token': 'Votre session a expiré. Veuillez vous reconnecter.',
  'Invalid access token': 'Votre session a expiré. Veuillez vous reconnecter.',
  'No supported profile fields were provided': 'Aucune modification à enregistrer.',
};

function toMessage(status: number, data: unknown): string {
  const rateLimit = rateLimitMessage(status, data);
  if (rateLimit) return rateLimit;
  const message =
    data && typeof data === 'object' && 'message' in data
      ? data.message
      : undefined;
  const raw = Array.isArray(message) ? message[0] : message;
  if (typeof raw === 'string') return FR_MESSAGES[raw] ?? raw;
  return 'Une erreur est survenue.';
}

const hasAuthHeader = (headers: HeadersInit | undefined): boolean => {
  if (!headers) return false;
  if (headers instanceof Headers) return headers.has('Authorization');
  if (Array.isArray(headers)) return headers.some(([k]) => k.toLowerCase() === 'authorization');
  return Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    const headers = new Headers(init.headers);
    if (
      typeof FormData === 'undefined' ||
      !(init.body instanceof FormData)
    ) {
      headers.set('Content-Type', 'application/json');
    }
    res = await fetch(`${API}${path}`, {
      ...init,
      headers,
    });
  } catch {
    throw new ApiError(0, 'Impossible de contacter le serveur.');
  }
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // A 401 on a request that carried a token means the session is dead
    // (expired after 15 min, or account deactivated). A wrong-password 401
    // on /auth/login sends no token, so it does NOT trigger this.
    if (res.status === 401 && hasAuthHeader(init.headers) && typeof window !== 'undefined') {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    throw new ApiError(res.status, toMessage(res.status, data));
  }
  return data as T;
}

const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

// ---- endpoints ----
export type AuthResponse = { user: AuthUser; accessToken: string };

export const login = (email: string, password: string) =>
  request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

export const getSignupConfiguration = () =>
  request<{ emailVerificationRequired: boolean }>('/auth/signup-config');

export const startEmailRegistration = (input: {
  role: SignupRole;
  prenom: string;
  nom: string;
  email: string;
  telephone: string;
  password: string;
}) => request<EmailRegistrationResult>('/auth/register', {
  method: 'POST',
  body: JSON.stringify(input),
});

export const startGoogleRegistration = (token: string, role: SignupRole) =>
  request<RegistrationStart>('/auth/register/google', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ role }),
  });

const registrationHeaders = (token: string) => ({
  'X-Registration-Token': token,
});

export const getRegistration = (id: string, token: string) =>
  request<RegistrationDraft>(`/auth/register/${encodeURIComponent(id)}`, {
    headers: registrationHeaders(token),
  });

export const cancelRegistration = (id: string, token: string) =>
  request<{ cancelled: boolean }>(
    `/auth/register/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      headers: registrationHeaders(token),
    },
  );

export const getSellerSignupOffers = (id: string, token: string) =>
  request<SellerOffer[]>(`/auth/register/${encodeURIComponent(id)}/offers`, {
    headers: registrationHeaders(token),
  });

export const selectSellerSignupOffer = (
  id: string,
  token: string,
  planId: string,
  addonIds: string[],
) =>
  request<SellerOfferSnapshot>(`/auth/register/${encodeURIComponent(id)}/offer`, {
    method: 'PUT',
    headers: registrationHeaders(token),
    body: JSON.stringify({ planId, addonIds }),
  });

export const getMySellerOffer = (token: string) =>
  request<SellerOfferSnapshot>('/auth/seller-offer', {
    headers: authed(token),
  });

export const addRegistrationPhone = (
  id: string,
  token: string,
  input: { prenom: string; nom: string; telephone: string },
) =>
  request<RegistrationStart | RegistrationVerificationResult>(`/auth/register/${encodeURIComponent(id)}/phone`, {
    method: 'POST',
    headers: registrationHeaders(token),
    body: JSON.stringify(input),
  });

export const continueRegistration = (id: string, token: string) =>
  request<RegistrationVerificationResult>(
    `/auth/register/${encodeURIComponent(id)}/continue`,
    {
      method: 'POST',
      headers: registrationHeaders(token),
    },
  );

export const verifyRegistrationCode = (
  id: string,
  token: string,
  channel: 'email' | 'phone',
  code: string,
) =>
  request<RegistrationVerificationResult>(
    `/auth/register/${encodeURIComponent(id)}/verify-${channel}`,
    {
    method: 'POST',
    headers: registrationHeaders(token),
    body: JSON.stringify({ code }),
    },
  );

export const resendRegistrationCode = (
  id: string,
  token: string,
  channel: 'EMAIL' | 'SMS',
) =>
  request<{ sent: boolean; retryAfterSeconds: number }>(
    `/auth/register/${encodeURIComponent(id)}/resend`,
    {
      method: 'POST',
      headers: registrationHeaders(token),
      body: JSON.stringify({ channel }),
    },
  );

export const submitSellerApplication = (
  id: string,
  token: string,
  form: FormData,
) =>
  request<{ result: 'ACTIVE'; user: AuthUser; accessToken: string }>(
    `/auth/register/${encodeURIComponent(id)}/seller-application`,
    {
      method: 'POST',
      headers: registrationHeaders(token),
      body: form,
    },
  );

export const fetchMe = (token: string) =>
  request<AuthUser>('/auth/me', { headers: authed(token) });

export const syncClerkUser = (token: string) =>
  request<AuthUser>('/auth/clerk/sync', {
    method: 'POST',
    headers: authed(token),
  });

export const updateProfile = (token: string, patch: ProfilePatch) =>
  request<AuthUser>('/auth/me', {
    method: 'PATCH',
    headers: authed(token),
    body: JSON.stringify(patch),
  });

export const deactivateAccount = (token: string) =>
  request<{ success: boolean }>('/auth/me', { method: 'DELETE', headers: authed(token) });

export const changePassword = (
  token: string,
  currentPassword: string,
  newPassword: string,
) =>
  request<AuthUser>('/auth/change-password', {
    method: 'POST',
    headers: authed(token),
    body: JSON.stringify({ currentPassword, newPassword }),
  });

export async function resolveAccountType(token: string): Promise<AccountType> {
  const result = await request<{ accountType: AccountType }>('/auth/account-type', {
    headers: authed(token),
  });
  return result.accountType;
}