'use client';

import { useUser } from '@clerk/nextjs';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthModal from '@/app/components/Auth/AuthModal';
import { useAuth } from '@/lib/auth-context';
import {
  PENDING_SIGNUP_ROLE_KEY,
  safeInternalRedirect,
  type AccountType,
  type AuthUser,
  type GoogleSignupProfile,
  type SignupRole,
} from '@/lib/auth';

export default function AuthCompletePage() {
  const router = useRouter();
  const { user, status, authError, signIn } = useAuth();
  const { user: clerkUser, isLoaded: clerkLoaded } = useUser();
  const [signupRole] = useState<SignupRole | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const storedRole = window.sessionStorage.getItem(PENDING_SIGNUP_ROLE_KEY);
      return storedRole === 'client' || storedRole === 'vendeur' ? storedRole : null;
    } catch {
      return null;
    }
  });
  const shouldStartClientSignup =
    !signupRole &&
    status === 'guest' &&
    clerkLoaded &&
    Boolean(clerkUser) &&
    Boolean(authError?.includes('Aucun compte Lunetty'));
  const effectiveSignupRole =
    signupRole ?? (shouldStartClientSignup ? 'client' : null);

  const googleProfile = useMemo<GoogleSignupProfile | null>(() => {
    const primaryEmail = clerkUser?.primaryEmailAddress;
    if (
      !primaryEmail ||
      primaryEmail.verification?.status !== 'verified' ||
      !primaryEmail.emailAddress
    ) {
      return null;
    }
    return {
      firstName: clerkUser.firstName ?? '',
      lastName: clerkUser.lastName ?? '',
      email: primaryEmail.emailAddress,
    };
  }, [clerkUser]);

  useEffect(() => {
    if (effectiveSignupRole || status === 'loading') return;
    if (status !== 'authenticated' || !user) return;

    const savedRedirect = safeInternalRedirect(
      window.sessionStorage.getItem('lunetty.auth.redirect'),
      window.location.origin,
    );
    window.sessionStorage.removeItem('lunetty.auth.redirect');
    router.replace(
      user.role === 'SUPER_ADMIN'
        ? '/admin'
        : user.doit_changer_mot_de_passe
          ? '/change-password'
          : user.accountType === 'VENDEUR_PENDING' || user.accountType === 'VENDEUR_REJECTED'
          ? '/vendeur/en-attente'
          : savedRedirect ??
            (user.accountType === 'COLLABORATEUR'
              ? '/employee/dashboard'
              : user.accountType === 'VENDEUR'
                ? '/profile'
                : '/'),
    );
  }, [effectiveSignupRole, router, status, user]);

  useEffect(() => {
    if (shouldStartClientSignup) {
      window.sessionStorage.setItem(PENDING_SIGNUP_ROLE_KEY, 'client');
    }
  }, [shouldStartClientSignup]);

  const completeGoogleSignup = (authUser: AuthUser, accountType: AccountType) => {
    signIn(authUser, accountType);
    window.sessionStorage.removeItem(PENDING_SIGNUP_ROLE_KEY);
    const savedRedirect = safeInternalRedirect(
      window.sessionStorage.getItem('lunetty.auth.redirect'),
      window.location.origin,
    );
    window.sessionStorage.removeItem('lunetty.auth.redirect');
    router.replace(
      accountType === 'VENDEUR_PENDING' || accountType === 'VENDEUR_REJECTED'
        ? '/vendeur/en-attente'
        : authUser.doit_changer_mot_de_passe
          ? '/change-password'
        : accountType === 'VENDEUR'
          ? '/profile'
          : accountType === 'COLLABORATEUR'
            ? '/employee/dashboard'
          : savedRedirect ?? '/',
    );
  };

  if (status === 'loading' || (effectiveSignupRole && !clerkLoaded)) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p role="status">Finalisation de votre connexion…</p>
      </main>
    );
  }

  if (effectiveSignupRole) {
    if (!googleProfile) {
      return (
        <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
          <p role="alert">L’adresse e-mail Google doit être vérifiée pour continuer l’inscription.</p>
          <button
            type="button"
            className="rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white"
            onClick={() => router.replace('/sign-in?mode=signup')}
          >
            Recommencer l’inscription
          </button>
        </main>
      );
    }
    return (
      <main className="min-h-screen">
        <AuthModal
          open
          initialMode="signup"
          initialSignupRole={effectiveSignupRole}
          googleProfile={googleProfile}
          onClose={() => router.replace('/')}
          onSuccess={completeGoogleSignup}
        />
      </main>
    );
  }

  if (status === 'guest') {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p role="alert">
          {authError ?? 'Impossible de synchroniser votre compte avec Lunetty.'}
        </p>
        <button
          type="button"
          className="rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white"
          onClick={() => window.location.reload()}
        >
          Réessayer la synchronisation
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center">
      <p role="status">Synchronisation de votre compte…</p>
    </main>
  );
}
