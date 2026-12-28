'use client';

import { useState } from 'react';
import { Eye, EyeOff, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import LogoWordmark from '@/app/components/ui/LogoWordmark';
import { useAuth as usePortalAuth } from '@/contexts/AuthContext';
import { useAuth } from '@/lib/auth-context';
import { authService } from '@/services/auth.service';

const PASSWORD_REQUIREMENTS = [
  { label: 'Au moins 12 caractères', test: (value: string) => value.length >= 12 },
  { label: 'Une lettre majuscule', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'Une lettre minuscule', test: (value: string) => /[a-z]/.test(value) },
  { label: 'Un chiffre', test: (value: string) => /[0-9]/.test(value) },
  { label: 'Un symbole', test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword';
type Visibility = Record<PasswordField, boolean>;

export function ChangePasswordForm() {
  const router = useRouter();
  const { user, status, updateUserProfile } = useAuth();
  const { logout } = usePortalAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [visibility, setVisibility] = useState<Visibility>({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [touched, setTouched] = useState<Partial<Record<PasswordField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  const allRequirementsMet = PASSWORD_REQUIREMENTS.every(({ test }) =>
    test(newPassword),
  );
  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;
  const formValid =
    currentPassword.length > 0 && allRequirementsMet && passwordsMatch;
  const showError = (field: PasswordField) => touched[field] || submitted;
  const currentPasswordError =
    currentPassword.length > 0 ? '' : 'Saisissez votre mot de passe temporaire.';
  const newPasswordError = !allRequirementsMet
    ? 'Respectez tous les critères indiqués.'
    : '';
  const confirmationError =
    confirmPassword.length === 0
      ? 'Confirmez votre nouveau mot de passe.'
      : passwordsMatch
        ? ''
        : 'Les deux mots de passe ne correspondent pas.';

  const toggleVisibility = (field: PasswordField) => {
    setVisibility((current) => ({ ...current, [field]: !current[field] }));
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    setError('');
    if (!formValid || saving) return;

    setSaving(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      updateUserProfile({ doit_changer_mot_de_passe: false });
      setSuccess(true);
      const destination =
        user?.accountType === 'COLLABORATEUR'
          ? '/employee/dashboard'
          : user?.accountType === 'VENDEUR'
            ? '/optician/dashboard'
            : '/client/dashboard';
      window.setTimeout(() => router.replace(destination), 700);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Le mot de passe n’a pas pu être modifié. Réessayez.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    setLogoutError('');
    if (await logout()) {
      router.replace('/');
      return;
    }
    setLogoutError('La déconnexion n’a pas abouti. Veuillez réessayer.');
  };

  if (status !== 'authenticated' || !user) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f5f0e7] px-5 text-[#241f19]">
        <p role="status">Vérification de votre session…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f5f0e7] px-4 py-8 font-sans text-[#241f19] sm:px-6 sm:py-12">
      <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-xl flex-col">
        <header className="flex items-center justify-between gap-4">
          <LogoWordmark
            variant="dark"
            size="md"
            spacing="0.22em"
            className="text-[#241f19]"
          />
          <button
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#241f19]/20 px-4 text-sm font-medium transition hover:bg-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b08d57]"
            onClick={() => void handleLogout()}
            type="button"
          >
            <LogOut aria-hidden="true" size={16} />
            Se déconnecter
          </button>
        </header>

        <section className="my-auto rounded-3xl border border-[#241f19]/10 bg-white p-5 shadow-[0_20px_70px_rgba(36,31,25,0.10)] sm:p-9">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8b6a36]">
            Sécurité de votre compte
          </p>
          <h1 className="mt-3 font-serif text-3xl font-semibold leading-tight sm:text-4xl">
            Bienvenue, {user.prenom || 'sur Lunetty'}
          </h1>
          <p className="mt-4 text-sm leading-6 text-[#625b52] sm:text-base">
            Votre propriétaire vous a transmis un mot de passe temporaire.
            Choisissez-en un personnel avant d’accéder à votre espace de travail.
          </p>

          <form className="mt-7 space-y-5" onSubmit={submit} noValidate>
            <PasswordInput
              id="current-password"
              label="Mot de passe temporaire"
              value={currentPassword}
              visible={visibility.currentPassword}
              error={showError('currentPassword') ? currentPasswordError : ''}
              autoComplete="current-password"
              onChange={setCurrentPassword}
              onBlur={() => setTouched((value) => ({ ...value, currentPassword: true }))}
              onToggle={() => toggleVisibility('currentPassword')}
            />

            <div>
              <PasswordInput
                id="new-password"
                label="Nouveau mot de passe"
                value={newPassword}
                visible={visibility.newPassword}
                error={showError('newPassword') ? newPasswordError : ''}
                autoComplete="new-password"
                onChange={setNewPassword}
                onBlur={() => setTouched((value) => ({ ...value, newPassword: true }))}
                onToggle={() => toggleVisibility('newPassword')}
              />
              <ul
                aria-label="Critères du mot de passe"
                className="mt-3 grid gap-2 text-xs sm:grid-cols-2"
                aria-live="polite"
              >
                {PASSWORD_REQUIREMENTS.map(({ label, test }) => {
                  const met = test(newPassword);
                  return (
                    <li
                      className={`flex items-center gap-2 ${met ? 'text-[#426b43]' : 'text-[#71695f]'}`}
                      key={label}
                    >
                      <span
                        aria-hidden="true"
                        className={`grid size-4 place-items-center rounded-full text-[10px] ${met ? 'bg-[#e6f0e4]' : 'bg-[#f0ede8]'}`}
                      >
                        {met ? '✓' : '·'}
                      </span>
                      {label}
                    </li>
                  );
                })}
              </ul>
            </div>

            <PasswordInput
              id="confirm-password"
              label="Confirmer le nouveau mot de passe"
              value={confirmPassword}
              visible={visibility.confirmPassword}
              error={showError('confirmPassword') ? confirmationError : ''}
              autoComplete="new-password"
              onChange={setConfirmPassword}
              onBlur={() => setTouched((value) => ({ ...value, confirmPassword: true }))}
              onToggle={() => toggleVisibility('confirmPassword')}
            />

            {(error || logoutError || success) && (
              <p
                aria-live="polite"
                className={`rounded-xl px-4 py-3 text-sm ${success ? 'bg-[#e6f0e4] text-[#315b34]' : 'bg-[#fff0ed] text-[#8a3026]'}`}
                role={success ? 'status' : 'alert'}
              >
                {success
                  ? 'Mot de passe modifié. Ouverture de votre espace…'
                  : error || logoutError}
              </p>
            )}

            <button
              className="min-h-12 w-full rounded-xl bg-[#241f19] px-5 text-sm font-semibold text-[#f5f0e7] transition hover:bg-[#3b3329] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57] disabled:cursor-not-allowed disabled:opacity-45"
              disabled={!formValid || saving || success}
              type="submit"
            >
              {saving ? 'Modification en cours…' : 'Changer le mot de passe'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

function PasswordInput({
  id,
  label,
  value,
  visible,
  error,
  autoComplete,
  onChange,
  onBlur,
  onToggle,
}: {
  id: string;
  label: string;
  value: string;
  visible: boolean;
  error: string;
  autoComplete: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  onToggle: () => void;
}) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label className="mb-2 block text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          autoComplete={autoComplete}
          className={`min-h-12 w-full rounded-xl border bg-[#fbfaf7] px-4 pr-14 text-sm outline-none transition focus:border-[#b08d57] focus:ring-2 focus:ring-[#b08d57]/20 ${error ? 'border-[#a43c30]' : 'border-[#241f19]/15'}`}
          id={id}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
          required
          type={visible ? 'text' : 'password'}
          value={value}
        />
        <button
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          title={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-pressed={visible}
          className="absolute right-1.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-[#625b52] hover:text-[#241f19] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b08d57]"
          onClick={onToggle}
          type="button"
        >
          {visible ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
        </button>
      </div>
      {error && (
        <p className="mt-1.5 text-xs text-[#8a3026]" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}
