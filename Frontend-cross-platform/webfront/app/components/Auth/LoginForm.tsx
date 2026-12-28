"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import FloatingInput from "./FloatingInput";

export type LoginPayload = {
  email: string;
  password: string;
  remember: boolean;
};

type Props = {
  busy: boolean;
  error: string;
  success?: boolean;
  initialEmail?: string;
  onSubmit: (payload: LoginPayload) => void;
  onForgotPassword: (email: string) => void;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginForm({
  busy,
  error,
  success = false,
  initialEmail = "",
  onSubmit,
  onForgotPassword,
}: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const emailError =
    emailTouched && !EMAIL_PATTERN.test(email)
      ? email
        ? "Saisissez une adresse e-mail valide."
        : "L’adresse e-mail est requise."
      : undefined;
  const passwordError =
    passwordTouched && !password ? "Saisissez votre mot de passe." : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailTouched(true);
    setPasswordTouched(true);
    if (!EMAIL_PATTERN.test(email) || !password) return;
    onSubmit({ email: email.trim(), password, remember });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <FloatingInput
        id="auth-email"
        label="Adresse e-mail"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(value) => {
          setEmail(value);
          setEmailTouched(true);
        }}
        onBlur={() => {
          if (email || emailTouched) setEmailTouched(true);
        }}
        error={emailError}
        required
        maxLength={255}
      />

      <div>
        <FloatingInput
          id="auth-password"
          label="Mot de passe"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          onBlur={() => setPasswordTouched(true)}
          error={passwordError}
          required
          endAdornment={
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              aria-pressed={showPassword}
              className="grid h-11 w-11 place-items-center rounded-full text-muted transition hover:bg-accent/10 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
            >
              {showPassword ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
            </button>
          }
        />
        <div className="mt-2 flex items-center justify-between gap-3 text-xs">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-muted">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
              className="h-4 w-4 accent-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
            Se souvenir de moi
          </label>
          <button
            type="button"
            onClick={() => onForgotPassword(email)}
            className="inline-flex min-h-11 items-center font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Mot de passe oublié ?
          </button>
        </div>
      </div>

      {error && (
        <div className="space-y-1">
          <p role="alert" aria-live="polite" className="text-sm font-medium text-red-800 dark:text-red-300">
            {error}
          </p>
          <p className="text-xs leading-relaxed text-muted">
            Vérifiez vos identifiants ou utilisez « Mot de passe oublié ? ».
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={busy}
        className={`group flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-background transition duration-200 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 disabled:cursor-wait disabled:opacity-65 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none ${
          success ? "bg-emerald-800" : "bg-foreground hover:bg-accent"
        }`}
      >
        {success ? (
          "Connexion réussie"
        ) : busy ? (
          <>
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-background/35 border-t-background motion-reduce:animate-none" />
            Connexion en cours…
          </>
        ) : (
          "Se connecter"
        )}
      </button>
      {success && (
        <p role="status" className="text-center text-sm font-medium text-emerald-800 dark:text-emerald-300">
          Vous allez être redirigé vers votre espace.
        </p>
      )}
    </form>
  );
}
