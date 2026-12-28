"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BriefcaseBusiness,
  Check,
  Copy,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  ShoppingBasket,
  UserRoundPlus,
  X,
} from "lucide-react";
import { formatDate, getMemberRoleBadge } from "./formatters";
import { IconMembers, IconPlus, IconX } from "../ui/Icons";
import { OpticianPermissionEditor } from "./OpticianPermissionEditor";
import {
  employeeService,
  type MemberPermissions,
  type PermissionCatalog,
  type PermissionDefinition,
  type PermissionPreset,
} from "../../../services/employee.service";
import { DashboardStockPermissionControls } from "./DashboardStockPermissionControls";
import { ApiError } from "../../../services/api";

type PermissionOverride = { code: string; allowed: boolean };
type EmployeeQuota = { current: number; limit: number | null };
type CreatedEmployee = { name: string; email: string; password: string };
type EmployeeInput = {
  prenom: string;
  nom: string;
  email: string;
  temporaryPassword: string;
  role: string;
  preset: string;
  overrides: PermissionOverride[];
};

interface OpticianMembersProps {
  membersData: unknown;
  storeId?: string;
  onCreateEmployee: (input: EmployeeInput) => Promise<unknown>;
  onUpdateMember: (memberId: string, input: Record<string, unknown>) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onLoadPermissions: (memberId: string) => Promise<{
    catalog: PermissionCatalog;
    permissions: MemberPermissions;
  }>;
  onSavePermissions: (
    memberId: string,
    input: { preset: string; overrides: PermissionOverride[] },
  ) => Promise<MemberPermissions>;
}

interface MemberEditor {
  id: string;
  name: string;
  role: string;
  status: string;
}

export function OpticianMembers({
  membersData,
  storeId,
  onCreateEmployee,
  onUpdateMember,
  onRemoveMember,
  onLoadPermissions,
  onSavePermissions,
}: OpticianMembersProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [memberEditor, setMemberEditor] = useState<MemberEditor | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [role, setRole] = useState("EMPLOYE");
  const [preset, setPreset] = useState("read_only");
  const [customized, setCustomized] = useState(false);
  const [presets, setPresets] = useState<PermissionPreset[]>([]);
  const [catalog, setCatalog] = useState<PermissionCatalog | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [createdEmployee, setCreatedEmployee] = useState<CreatedEmployee | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const firstNameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const closeCreateFormRef = useRef<() => void>(() => {});

  const permissionGroups = useMemo(() => {
    const groups = new Map<string, PermissionDefinition[]>();
    for (const permission of catalog?.permissions ?? []) {
      if (
        permission.module === "dashboard" ||
        permission.module === "inventory" ||
        permission.module === "shop" ||
        permission.module === "employees"
      ) continue;
      groups.set(permission.module, [
        ...(groups.get(permission.module) ?? []),
        permission,
      ]);
    }
    return [...groups.entries()];
  }, [catalog]);

  const members = Array.isArray(membersData)
    ? membersData as Array<Record<string, unknown>>
    : isRecord(membersData) && Array.isArray(membersData.data)
      ? membersData.data as Array<Record<string, unknown>>
      : [];
  const employeeQuota: EmployeeQuota | null =
    isRecord(membersData) && isRecord(membersData.employeeQuota)
      ? {
          current: Number(membersData.employeeQuota.current ?? 0),
          limit:
            typeof membersData.employeeQuota.limit === "number"
              ? membersData.employeeQuota.limit
              : null,
        }
      : null;
  const roleOrder = ["EMPLOYE", "OPTICIEN", "GERANT"];
  const roleOptions = [...(catalog?.assignableRoles ?? [])]
    .sort((left, right) => roleOrder.indexOf(left) - roleOrder.indexOf(right))
    .map((value) => ({
      value,
      label: roleLabel(value),
      description: roleDescription(value),
      Icon:
        value === "GERANT"
          ? ShieldCheck
          : value === "OPTICIEN"
            ? BriefcaseBusiness
            : ShoppingBasket,
    }));
  const quotaReached = isEmployeeQuotaReached(employeeQuota);
  const formErrors = validateEmployeeInput(
    { firstName, lastName, email, password: temporaryPassword, role },
    catalog?.assignableRoles ?? [],
  );
  const showError = (field: keyof typeof formErrors) =>
    Boolean(touched[field] && formErrors[field]);
  const formIsValid =
    !Object.values(formErrors).some(Boolean) &&
    Boolean(catalog) &&
    Boolean(employeeQuota) &&
    !loadingCatalog &&
    !submitting &&
    !quotaReached;

  useEffect(() => {
    if (!createOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusFrame = window.requestAnimationFrame(() => firstNameRef.current?.focus());
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCreateFormRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [createOpen]);

  async function openCreateForm() {
    setCreateOpen(true);
    setFirstName("");
    setLastName("");
    setEmail("");
    setTemporaryPassword("");
    setRole("EMPLOYE");
    setPreset("read_only");
    setCatalog(null);
    setPresets([]);
    setSelectedPermissions([]);
    setTouched({});
    setCustomized(false);
    setShowPassword(false);
    setCreatedEmployee(null);
    setCopyNotice("");
    setError("");
    window.requestAnimationFrame(() => firstNameRef.current?.focus());
    setLoadingCatalog(true);
    try {
      if (!storeId) throw new Error("Sélectionnez d’abord une boutique.");
      const result = await employeeService.catalog(storeId);
      if (!isPermissionCatalog(result)) {
        setError(
          "Le service des collaborateurs doit être mis à jour pour proposer les rôles. Actualisez la page ; si le problème persiste, contactez l’assistance.",
        );
        return;
      }
      setCatalog(result);
      setPresets(result.presets);
      setRole(
        result.assignableRoles.includes("EMPLOYE")
          ? "EMPLOYE"
          : result.assignableRoles[result.assignableRoles.length - 1] ?? "",
      );
      const initialPreset = result.presets.find((item) => item.code === "read_only");
      if (initialPreset) {
        setPreset(initialPreset.code);
        setSelectedPermissions(initialPreset.permissions);
      } else {
        setPreset("custom");
        setCustomized(true);
        setSelectedPermissions([]);
      }
    } catch (reason) {
      setError(friendlyCreateError(reason));
      setCatalog(null);
    } finally {
      setLoadingCatalog(false);
    }
  }

  async function createEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({
      firstName: true,
      lastName: true,
      email: true,
      temporaryPassword: true,
      role: true,
    });
    if (!catalog || !formIsValid || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const overrides = buildEmployeePermissionOverrides(
        catalog,
        preset,
        selectedPermissions,
      );
      await onCreateEmployee({
        prenom: firstName.trim(),
        nom: lastName.trim(),
        email: email.trim(),
        temporaryPassword,
        role,
        preset,
        overrides,
      });
      setCreatedEmployee({
        name: `${firstName.trim()} ${lastName.trim()}`,
        email: email.trim().toLowerCase(),
        password: temporaryPassword,
      });
    } catch (reason) {
      if (isDuplicateEmployeeEmailError(reason)) {
        setTouched((current) => ({ ...current, email: true }));
        setError("Cette adresse a déjà un compte.");
      } else {
        setError(friendlyCreateError(reason));
      }
    } finally {
      setSubmitting(false);
    }
  }

  function closeCreateForm() {
    if (submitting) return;
    const hasInput = Boolean(
      firstName.trim() ||
      lastName.trim() ||
      email.trim() ||
      temporaryPassword ||
      touched.role,
    );
    if (
      !createdEmployee &&
      hasInput &&
      !window.confirm("Les informations saisies seront perdues. Fermer cette fenêtre ?")
    ) {
      return;
    }
    setTemporaryPassword("");
    setCreatedEmployee(null);
    setCreateOpen(false);
  }
  useEffect(() => {
    closeCreateFormRef.current = closeCreateForm;
  });

  function selectAccessModel(nextPreset: string) {
    setPreset(nextPreset);
    setCustomized(false);
    if (nextPreset === "custom") {
      setSelectedPermissions(catalog?.permissions.map(({ code }) => code) ?? []);
      return;
    }
    setSelectedPermissions(
      presets.find((item) => item.code === nextPreset)?.permissions ?? [],
    );
  }

  function togglePermission(code: string, checked: boolean) {
    if (!checked && selectedPermissions.includes(code)) {
      if (!window.confirm(`Retirer le droit « ${permissionLabel(code)} » ?`)) return;
    }
    setSelectedPermissions((current) => {
      if (code === "dashboard.view" && !checked) {
        return current.filter((value) => !value.startsWith("dashboard."));
      }
      if (code === "inventory.view" && !checked) {
        return current.filter((value) =>
          value !== "inventory.view" &&
          ![
            "inventory.adjust_stock",
            "inventory.create",
            "inventory.update",
            "inventory.delete",
            "inventory.view_purchase_prices",
            "inventory.view_margins",
            "inventory.manage_purchase_orders",
            "inventory.view_prescription_data",
          ].includes(value),
        );
      }
      if (code === "dashboard.view_revenue" && !checked && current.includes("dashboard.view_finance")) {
        return current;
      }
      if (code === "dashboard.view_finance" && checked) {
        return [...new Set([...current, code, "dashboard.view_revenue"])].sort();
      }
      return checked
        ? [...new Set([...current, code])].sort()
        : current.filter((value) => value !== code);
    });
    setPreset("custom");
    setCustomized(true);
  }

  async function copyText(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyNotice(label === "Mot de passe" ? "Mot de passe copié." : "Identifiants copiés.");
    } catch {
      setCopyNotice("La copie n’a pas fonctionné. Sélectionnez le texte pour le copier.");
    }
  }

  function generatePassword() {
    try {
      setTemporaryPassword(generateTemporaryPassword());
      setTouched((current) => ({ ...current, temporaryPassword: true }));
      setError("");
    } catch {
      setError("La génération sécurisée du mot de passe n’est pas disponible dans ce navigateur.");
    }
  }

  function handleFieldBlur(field: keyof typeof formErrors) {
    setTouched((current) => ({ ...current, [field]: true }));
  }

  async function updateMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!memberEditor) return;
    setSubmitting(true);
    setError("");
    try {
      await onUpdateMember(memberEditor.id, {
        role: memberEditor.role,
        statut: memberEditor.status,
      });
      setMemberEditor(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="opt-members-page">
      <section className="opt-card">
        <header className="opt-card-header">
          <div>
            <h3>Équipe · {members.length}</h3>
            <p className="opt-card-sub">Comptes employés et accès à la boutique.</p>
          </div>
          <button
            className="button primary"
            onClick={() => void openCreateForm()}
            type="button"
          >
            <IconPlus height={16} width={16} /> Ajouter un employé
          </button>
        </header>

        <div className="opt-card-body-tight">
          {members.length ? (
            <div className="opt-member-grid">
              {members.map((member) => {
                const user = isRecord(member.utilisateur) ? member.utilisateur : {};
                const id = String(member.id ?? "");
                const first = String(user.prenom ?? "");
                const last = String(user.nom ?? "");
                const name = `${first} ${last}`.trim() || "Collaborateur";
                const status = String(member.statut ?? "ACTIVE");
                const memberRole = String(member.role ?? "EMPLOYE");
                const badge = getMemberRoleBadge(memberRole);
                return (
                  <article className="opt-member-card" key={id}>
                    <div className="opt-member-card-top">
                      <div className="opt-member-avatar">
                        {`${first[0] ?? ""}${last[0] ?? "M"}`.toUpperCase()}
                      </div>
                      <div className="opt-member-meta">
                        <h4>{name}</h4>
                        <span className="opt-member-email">{String(user.email ?? "")}</span>
                      </div>
                    </div>
                    <div className="opt-member-badges">
                      <span className={`opt-status-pill ${badge.className}`}>{badge.label}</span>
                      <span className={`opt-status-pill ${status === "ACTIVE" ? "badge-emerald" : "badge-amber"}`}>
                        {status === "ACTIVE" ? "Actif" : status === "SUSPENDU" ? "Suspendu" : "À activer"}
                      </span>
                    </div>
                    <div className="opt-member-date">
                      {member.rejoint_le ? `Depuis le ${formatDate(member.rejoint_le)}` : "Pas encore connecté"}
                    </div>
                    {memberRole !== "PROPRIETAIRE" && (
                      <div className="opt-member-actions">
                        <button
                          className="button secondary small"
                          onClick={() => {
                            setError("");
                            setMemberEditor({
                              id,
                              name,
                              role: memberRole,
                              status,
                            });
                          }}
                          type="button"
                        >
                          Gérer l’accès
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="opt-empty-state">
              <IconMembers height={36} width={36} />
              <h4>Aucun employé pour le moment</h4>
              <p>Créez un compte et choisissez les accès de votre équipe.</p>
            </div>
          )}
        </div>
      </section>

      {createOpen && (
        <div
          className="opt-modal-overlay employee-create-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeCreateForm();
          }}
          role="presentation"
        >
          <section
            className="opt-modal-card employee-create-modal"
            ref={dialogRef}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-employee-title"
          >
            <header className="opt-modal-header">
              <div className="employee-create-heading">
                <span className="employee-create-icon"><UserRoundPlus aria-hidden="true" size={22} /></span>
                <div>
                  <h3 id="create-employee-title">{createdEmployee ? "Compte créé" : "Créer un compte employé"}</h3>
                  <p className="opt-modal-sub">Le compte et ses accès sont créés immédiatement.</p>
                </div>
              </div>
              <button
                className="opt-modal-close"
                onClick={closeCreateForm}
                type="button"
                aria-label="Fermer la fenêtre"
                disabled={submitting}
              >
                <X aria-hidden="true" size={18} />
              </button>
            </header>
            {employeeQuota && (
              <div className={`employee-quota ${quotaReached ? "is-full" : ""}`}>
                <span>{employeeQuota.current} / {employeeQuota.limit ?? "∞"} employés</span>
                {quotaReached && (
                  <span>
                    Limite atteinte. Contactez l’administration pour modifier votre offre.
                  </span>
                )}
              </div>
            )}
            {!employeeQuota && (
              <div className="employee-quota is-unavailable" role="status">
                Le quota d’employés est indisponible. La création est bloquée jusqu’à la mise à jour du service.
              </div>
            )}
            {createdEmployee ? (
              <>
                <EmployeeCreationSuccess
                  employee={createdEmployee}
                  copyNotice={copyNotice}
                  onCopyPassword={() => void copyText(createdEmployee.password, "Mot de passe")}
                  onCopyCredentials={() => void copyText(`${createdEmployee.email}\n${createdEmployee.password}`, "Identifiants")}
                />
                <footer className="opt-modal-footer">
                  <button className="button secondary" onClick={() => void openCreateForm()} type="button">
                    Créer un autre compte
                  </button>
                  <button className="button primary" onClick={closeCreateForm} type="button">Terminer</button>
                </footer>
              </>
            ) : (
              <form onSubmit={(event) => void createEmployee(event)} noValidate>
                <div className="opt-modal-body employee-create-body">
                  <section className="employee-form-section" aria-labelledby="employee-identity-heading">
                    <h4 id="employee-identity-heading">Identité</h4>
                    <div className="employee-name-fields">
                      <label className={`field ${showError("firstName") ? "has-error" : ""}`}>
                        <span>Prénom</span>
                        <input
                          ref={firstNameRef}
                          value={firstName}
                          onChange={(event) => setFirstName(event.target.value)}
                          onBlur={() => handleFieldBlur("firstName")}
                          maxLength={100}
                          autoComplete="given-name"
                          aria-invalid={showError("firstName")}
                          aria-describedby={showError("firstName") ? "employee-first-name-error" : undefined}
                        />
                        {showError("firstName") && <small id="employee-first-name-error" className="employee-field-error">{formErrors.firstName}</small>}
                      </label>
                      <label className={`field ${showError("lastName") ? "has-error" : ""}`}>
                        <span>Nom</span>
                        <input
                          value={lastName}
                          onChange={(event) => setLastName(event.target.value)}
                          onBlur={() => handleFieldBlur("lastName")}
                          maxLength={100}
                          autoComplete="family-name"
                          aria-invalid={showError("lastName")}
                          aria-describedby={showError("lastName") ? "employee-last-name-error" : undefined}
                        />
                        {showError("lastName") && <small id="employee-last-name-error" className="employee-field-error">{formErrors.lastName}</small>}
                      </label>
                    </div>
                  </section>

                  <section className="employee-form-section" aria-labelledby="employee-login-heading">
                    <h4 id="employee-login-heading">Connexion</h4>
                    <label className={`field employee-email-field ${showError("email") ? "has-error" : ""}`}>
                      <span>E-mail de connexion</span>
                      <span className="employee-input-with-icon">
                        <Mail aria-hidden="true" size={17} />
                        <input
                          value={email}
                          onChange={(event) => {
                            setEmail(event.target.value);
                            if (error === "Cette adresse a déjà un compte.") setError("");
                          }}
                          onBlur={() => handleFieldBlur("email")}
                          type="email"
                          autoComplete="email"
                          maxLength={255}
                          aria-invalid={showError("email") || error === "Cette adresse a déjà un compte."}
                          aria-describedby={showError("email") || error === "Cette adresse a déjà un compte." ? "employee-email-error" : undefined}
                        />
                      </span>
                      {(showError("email") || error === "Cette adresse a déjà un compte.") && (
                        <small id="employee-email-error" className="employee-field-error">
                          {error === "Cette adresse a déjà un compte." ? error : formErrors.email}
                        </small>
                      )}
                    </label>
                    <div className={`field employee-password-field ${showError("temporaryPassword") ? "has-error" : ""}`}>
                      <label htmlFor="employee-temporary-password">Mot de passe temporaire</label>
                      <div className="employee-password-controls">
                        <input
                          id="employee-temporary-password"
                          value={temporaryPassword}
                          onChange={(event) => setTemporaryPassword(event.target.value)}
                          onBlur={() => handleFieldBlur("temporaryPassword")}
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          maxLength={1024}
                          aria-invalid={showError("temporaryPassword")}
                          aria-describedby="employee-password-rules employee-password-help"
                        />
                        <button type="button" aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setShowPassword((value) => !value)}>
                          {showPassword ? <EyeOff aria-hidden="true" size={17} /> : <Eye aria-hidden="true" size={17} />}
                        </button>
                        <button type="button" onClick={generatePassword}>Générer</button>
                        <button type="button" aria-label="Copier le mot de passe" onClick={() => void copyText(temporaryPassword, "Mot de passe")} disabled={!temporaryPassword}>
                          <Copy aria-hidden="true" size={16} /> Copier
                        </button>
                      </div>
                      <div className="employee-password-meter" aria-label={`Robustesse : ${passwordStrength(temporaryPassword)}`}>
                        {Array.from({ length: 4 }, (_, index) => (
                          <span key={index} className={index < passwordStrengthScore(temporaryPassword) ? "is-filled" : ""} />
                        ))}
                        <strong>{passwordStrength(temporaryPassword)}</strong>
                      </div>
                      <ul className="employee-password-rules" id="employee-password-rules">
                        {passwordRequirements(temporaryPassword).items.map((item) => (
                          <li className={item.valid ? "is-valid" : ""} key={item.label}>
                            <Check aria-hidden="true" size={14} /> {item.label}
                          </li>
                        ))}
                      </ul>
                      <small id="employee-password-help">L’employé devra le changer à sa première connexion.</small>
                      {showError("temporaryPassword") && <small className="employee-field-error">{formErrors.temporaryPassword}</small>}
                      {copyNotice && !createdEmployee && <small className="employee-copy-notice" role="status">{copyNotice}</small>}
                    </div>
                  </section>

                  <section className="employee-form-section" aria-labelledby="employee-role-heading">
                    <h4 id="employee-role-heading">Rôle</h4>
                    {loadingCatalog ? (
                      <p className="muted" role="status">Chargement des rôles et des accès…</p>
                    ) : roleOptions.length ? (
                      <div className="employee-role-cards" role="radiogroup" aria-labelledby="employee-role-heading">
                        {roleOptions.map(({ value, label, description, Icon }) => (
                          <button
                            type="button"
                            role="radio"
                            aria-checked={role === value}
                            className={`employee-role-card ${role === value ? "is-selected" : ""}`}
                            key={value}
                            onClick={() => {
                              setRole(value);
                              setTouched((current) => ({ ...current, role: true }));
                            }}
                          >
                            <Icon aria-hidden="true" size={19} />
                            <span><strong>{label}</strong><small>{description}</small></span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="error-message" role="status">Aucun rôle ne peut être attribué avec vos accès actuels.</p>
                    )}
                    {showError("role") && <small className="employee-field-error">{formErrors.role}</small>}
                  </section>

                  <section className="employee-form-section" aria-labelledby="employee-access-heading">
                    <div className="employee-section-heading">
                      <div>
                        <h4 id="employee-access-heading">Accès</h4>
                        <p>Choisissez un modèle, puis ajustez chaque autorisation si nécessaire.</p>
                      </div>
                    </div>
                    <div className="employee-access-models" role="group" aria-label="Modèles d’accès">
                      {[
                        { code: "read_only", label: "Lecture seule", description: "Consultation des commandes et du stock, sans modification." },
                        { code: "order_manager", label: "Vente et caisse", description: "Gestion des commandes autorisée, avec consultation du stock." },
                        { code: "stock_manager", label: "Gestion du stock", description: "Création et gestion du stock, avec consultations associées." },
                        { code: "custom", label: accessModelLabel("custom", customized), description: "Sélection personnalisée des droits." },
                      ]
                        .filter((model) => model.code === "custom" || presets.some((item) => item.code === model.code))
                        .map((model) => (
                          <button
                            type="button"
                            key={model.code}
                            className={preset === model.code ? "is-selected" : ""}
                            aria-pressed={preset === model.code}
                            onClick={() => selectAccessModel(model.code)}
                          >
                            <strong>{model.label}</strong>
                            <small>{model.description}</small>
                          </button>
                        ))}
                    </div>
                    {catalog && (
                      <>
                        <DashboardStockPermissionControls
                          selected={selectedPermissions}
                          onToggle={togglePermission}
                        />
                        <div className="employee-permission-matrix-wrap">
                        <table className="employee-permission-matrix">
                          <thead>
                            <tr>
                              <th scope="col">Module</th>
                              <th scope="col">Voir</th>
                              <th scope="col">Créer</th>
                              <th scope="col">Modifier</th>
                              <th scope="col">Supprimer</th>
                              <th scope="col">Autres accès</th>
                            </tr>
                          </thead>
                          <tbody>
                            {permissionGroups.map(([module, permissions]) => {
                              const byColumn = groupPermissionsByColumn(permissions);
                              return (
                                <tr key={module}>
                                  <th scope="row">
                                    <span>{moduleLabel(module)}</span>
                                    <button
                                      type="button"
                                      className="employee-select-row"
                                      onClick={() => {
                                        const allSelected = permissions.every(({ code }) => selectedPermissions.includes(code));
                                        const codes = permissions.map(({ code }) => code);
                                        setSelectedPermissions((current) =>
                                          allSelected
                                            ? current.filter((code) => !codes.includes(code))
                                            : [...new Set([...current, ...codes])].sort(),
                                        );
                                        setPreset("custom");
                                        setCustomized(true);
                                      }}
                                    >
                                      Tout cocher
                                    </button>
                                  </th>
                                  {(["view", "create", "update", "delete", "other"] as const).map((column) => (
                                    <td key={column}>
                                      {byColumn[column].map((permission) => (
                                        <label className="employee-permission-check" key={permission.code} title={permissionLabel(permission.code)}>
                                          <input
                                            type="checkbox"
                                            checked={selectedPermissions.includes(permission.code)}
                                            onChange={(event) => togglePermission(permission.code, event.target.checked)}
                                            aria-label={`${permissionLabel(permission.code)} — ${moduleLabel(module)}`}
                                          />
                                          <span>
                                            {permissionIsSensitive(permission.code) && <LockKeyhole aria-label="Accès sensible" size={13} />}
                                            {permissionLabel(permission.code)}
                                          </span>
                                        </label>
                                      ))}
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      </>
                    )}
                    <p className="employee-access-summary">{accessSummary(catalog, selectedPermissions)}</p>
                  </section>

                  <aside className="employee-credentials-note">
                    <LockKeyhole aria-hidden="true" size={17} />
                    <p><strong>Ce que l’employé recevra</strong><br />Ses identifiants seront affichés à la fin pour que vous puissiez les lui transmettre.</p>
                  </aside>
                  {error && error !== "Cette adresse a déjà un compte." && <p className="error-message" role="alert">{error}</p>}
                </div>
                <footer className="opt-modal-footer">
                  <button className="button secondary" onClick={closeCreateForm} type="button" disabled={submitting}>
                    Annuler
                  </button>
                  <button className="button primary" disabled={!formIsValid} type="submit">
                    {submitting ? <><span className="employee-spinner" aria-hidden="true" />Création…</> : "Créer le compte"}
                  </button>
                </footer>
              </form>
            )}
          </section>
        </div>
      )}

      {memberEditor && (
        <div className="opt-modal-overlay" onClick={() => !submitting && setMemberEditor(null)} role="presentation">
          <section className="opt-modal-card" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
            <header className="opt-modal-header">
              <div>
                <h3>Gérer l’accès</h3>
                <p className="opt-modal-sub">{memberEditor.name}</p>
              </div>
              <button className="opt-modal-close" onClick={() => setMemberEditor(null)} type="button" aria-label="Fermer">
                <IconX height={18} width={18} />
              </button>
            </header>
            <form onSubmit={(event) => void updateMember(event)}>
              <div className="opt-modal-body">
                <div className="employee-role-preset">
                  <label className="field">
                    <span>Rôle</span>
                    <select value={memberEditor.role} onChange={(event) => setMemberEditor({ ...memberEditor, role: event.target.value })}>
                      <option value="GERANT">Gérant</option>
                      <option value="OPTICIEN">Vendeur</option>
                      <option value="EMPLOYE">Employé</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Statut</span>
                    <select value={memberEditor.status} onChange={(event) => setMemberEditor({ ...memberEditor, status: event.target.value })}>
                      <option value="ACTIVE">Actif</option>
                      <option value="SUSPENDU">Suspendu</option>
                      <option value="RETIRE">Retiré</option>
                    </select>
                  </label>
                </div>
                {error && <p className="error-message" role="alert">{error}</p>}
              </div>
              <footer className="opt-modal-footer employee-manage-footer">
                <button
                  className="button danger small"
                  disabled={submitting}
                  onClick={async () => {
                    if (!memberEditor || !window.confirm(`Retirer ${memberEditor.name} de la boutique ?`)) return;
                    setSubmitting(true);
                    setError("");
                    try {
                      await onRemoveMember(memberEditor.id);
                      setMemberEditor(null);
                    } catch (reason) {
                      setError(errorMessage(reason));
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  type="button"
                >
                  Retirer
                </button>
                <div className="employee-manage-actions">
                  <OpticianPermissionEditor
                    memberId={memberEditor.id}
                    memberName={memberEditor.name}
                    onLoad={() => onLoadPermissions(memberEditor.id)}
                    onSave={(input) => onSavePermissions(memberEditor.id, input)}
                  />
                  <button className="button primary small" disabled={submitting} type="submit">
                    Enregistrer
                  </button>
                </div>
              </footer>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPermissionCatalog(value: unknown): value is PermissionCatalog {
  return (
    isRecord(value) &&
    Array.isArray(value.permissions) &&
    Array.isArray(value.presets) &&
    Array.isArray(value.assignableRoles) &&
    value.assignableRoles.every((role) => typeof role === "string")
  );
}

function moduleLabel(module: string): string {
  const labels: Record<string, string> = {
    dashboard: "Tableau de bord",
    inventory: "Inventaire & Stocks",
    orders: "Commandes",
    customers: "Clients",
    clients: "Clients",
    employees: "Collaborateurs",
    transactions: "Caisse",
    shop: "Boutique",
    activity: "Journal d’audit",
    appointments: "Rendez-vous",
  };
  return labels[module] ?? module;
}

function roleLabel(role: string): string {
  const labels: Record<string, string> = {
    GERANT: "Gérant",
    OPTICIEN: "Opticien",
    EMPLOYE: "Employé",
  };
  return labels[role] ?? role;
}

function roleDescription(role: string): string {
  const descriptions: Record<string, string> = {
    GERANT: "Coordonne l’équipe et la boutique selon les accès attribués.",
    OPTICIEN: "Accompagne les clients et prépare les commandes selon ses accès.",
    EMPLOYE: "Encaisse et prépare les commandes selon les accès attribués.",
  };
  return descriptions[role] ?? "";
}

export interface EmployeeFormDraft {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  role: string;
}

export function validateEmployeeInput(
  input: EmployeeFormDraft,
  assignableRoles: string[],
) {
  const emailIsValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email.trim());
  return {
    firstName: !input.firstName.trim()
      ? "Le prénom est obligatoire."
      : input.firstName.trim().length > 100
        ? "Le prénom ne peut pas dépasser 100 caractères."
        : "",
    lastName: !input.lastName.trim()
      ? "Le nom est obligatoire."
      : input.lastName.trim().length > 100
        ? "Le nom ne peut pas dépasser 100 caractères."
        : "",
    email: emailIsValid ? "" : "Saisissez une adresse e-mail valide.",
    temporaryPassword: !input.password.trim()
      ? "Le mot de passe ne peut pas être vide."
      : input.password.length < 12
        ? "Le mot de passe doit comporter au moins 12 caractères."
        : input.password.length > 1024
          ? "Le mot de passe ne peut pas dépasser 1024 caractères."
          : "",
    role: assignableRoles.includes(input.role)
      ? ""
      : "Choisissez un rôle disponible.",
  };
}

export function buildEmployeePermissionOverrides(
  catalog: PermissionCatalog,
  preset: string,
  selectedPermissions: string[],
): PermissionOverride[] {
  const baseline = new Set(
    catalog.presets.find((item) => item.code === preset)?.permissions ?? [],
  );
  const selected = new Set(selectedPermissions);
  return catalog.permissions
    .filter(({ code }) => baseline.has(code) !== selected.has(code))
    .map(({ code }) => ({ code, allowed: selected.has(code) }));
}

export function isEmployeeQuotaReached(
  quota: EmployeeQuota | null,
): boolean {
  return quota !== null && quota.limit !== null && quota.current >= quota.limit;
}

export function accessModelLabel(code: string, customized = false): string {
  if (code === "custom") {
    return customized ? "Personnalisé" : "Gestionnaire complet";
  }
  const labels: Record<string, string> = {
    read_only: "Lecture seule",
    order_manager: "Vente et caisse",
    stock_manager: "Gestion du stock",
  };
  return labels[code] ?? code;
}

export function isDuplicateEmployeeEmailError(reason: unknown): boolean {
  return (
    reason instanceof ApiError &&
    reason.status === 409 &&
    /adresse|compte/i.test(reason.message)
  );
}

export function passwordRequirements(password: string) {
  const items = [
    { label: "12 caractères minimum", valid: password.length >= 12 },
    { label: "Une majuscule", valid: /[A-Z]/.test(password) },
    { label: "Une minuscule", valid: /[a-z]/.test(password) },
    { label: "Un chiffre", valid: /\d/.test(password) },
    { label: "Un symbole", valid: /[^A-Za-z0-9]/.test(password) },
  ];
  return {
    minimum: items[0].valid,
    items,
  };
}

function passwordStrengthScore(password: string): number {
  const checks = passwordRequirements(password).items;
  return Math.min(4, checks.filter(({ valid }) => valid).length);
}

function passwordStrength(password: string): string {
  if (!password) return "À définir";
  return ["À renforcer", "Faible", "Moyen", "Bon", "Fort"][
    passwordStrengthScore(password)
  ];
}

export function generateTemporaryPassword(): string {
  const groups = [
    "ABCDEFGHJKLMNPQRSTUVWXYZ",
    "abcdefghijkmnopqrstuvwxyz",
    "23456789",
    "!@#$%&*+-_?",
  ];
  const alphabet = groups.join("");
  const characters = groups.map((group) => group[randomSecureIndex(group.length)]);
  while (characters.length < 16) {
    characters.push(alphabet[randomSecureIndex(alphabet.length)]);
  }
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomSecureIndex(index + 1);
    [characters[index], characters[swapIndex]] = [
      characters[swapIndex],
      characters[index],
    ];
  }
  return characters.join("");
}

function randomSecureIndex(maximum: number): number {
  const range = 0x1_0000_0000;
  const limit = Math.floor(range / maximum) * maximum;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % maximum;
}

type PermissionColumn = "view" | "create" | "update" | "delete" | "other";

function groupPermissionsByColumn(permissions: PermissionDefinition[]) {
  const columns: Record<PermissionColumn, PermissionDefinition[]> = {
    view: [],
    create: [],
    update: [],
    delete: [],
    other: [],
  };
  for (const permission of permissions) {
    const column: PermissionColumn =
      permission.action === "view" || permission.action === "read"
        ? "view"
        : permission.action === "create"
          ? "create"
          : permission.action === "update" || permission.action === "write" || permission.action === "update_status"
            ? "update"
            : permission.action === "remove"
              ? "delete"
              : "other";
    columns[column].push(permission);
  }
  return columns;
}

function permissionLabel(code: string): string {
  const labels: Record<string, string> = {
    "dashboard.view": "Tableau de bord",
    "dashboard.view_financials": "Données financières",
    "dashboard.view_orders": "Voir les commandes",
    "dashboard.view_stock": "Voir le stock",
    "dashboard.view_customers": "Voir les clients",
    "dashboard.view_revenue": "Voir le chiffre d’affaires",
    "dashboard.view_finance": "Voir remboursements, flux nets et marges",
    "inventory.view": "Stock",
    "inventory.create": "Articles",
    "inventory.update": "Articles",
    "inventory.adjust_stock": "Ajustement du stock",
    "inventory.view_history": "Historique",
    "inventory.manage_locations": "Emplacements",
    "inventory.manage_purchase_orders": "Gérer les commandes fournisseurs",
    "inventory.view_prescription_data": "Voir les données d’ordonnance",
    "orders.view": "Voir les commandes",
    "orders.create": "Créer une commande",
    "orders.accept": "Accepter une commande",
    "orders.update_status": "Changer le statut d'une commande",
    "orders.cancel": "Annuler une commande",
    "customers.view": "Clients",
    "customers.view_contact": "Coordonnées",
    "customers.view_order_history": "Historique client",
    "customers.view_address": "Adresses",
    "clients.read": "Clients",
    "clients.write": "Fiche client",
    "employees.view": "Collaborateurs",
    "employees.create": "Créer",
    "employees.update": "Modifier",
    "employees.remove": "Retirer",
    "employees.manage_permissions": "Gérer les accès",
    "transactions.view": "Caisse",
    "transactions.record_payment": "Encaisser",
    "transactions.view_refunds": "Voir les remboursements",
    "transactions.create_refund": "Rembourser",
    "invoices.view": "Voir les factures",
    "invoices.issue": "Émettre les factures",
    "invoices.create_credit_note": "Créer des avoirs",
    "shop.view": "Boutique",
    "shop.update": "Modifier",
    "shop.manage_products": "Produits",
    "activity.view_all": "Tout l’historique",
    "activity.view_own": "Ses activités",
    "appointments.view": "Rendez-vous",
    "appointments.update": "Modifier un rendez-vous",
    "appointments.cancel": "Annuler un rendez-vous",
    "loyalty.view": "Voir la fidélité",
    "loyalty.manage": "Gérer les règles de fidélité",
    "after_sales.view": "Voir les rappels après-vente",
    "after_sales.manage_consents": "Gérer les consentements après-vente",
    "after_sales.manage": "Gérer les règles après-vente",
  };
  return labels[code] ?? code;
}

function permissionIsSensitive(code: string): boolean {
  return (
    code === "dashboard.view_financials" ||
    code.startsWith("loyalty.") ||
    code.startsWith("after_sales.") ||
    code.startsWith("employees.") ||
    code.startsWith("activity.") ||
    code.startsWith("transactions.") ||
    code === "inventory.adjust_stock"
  );
}

function accessSummary(
  catalog: PermissionCatalog | null,
  selectedPermissions: string[],
): string {
  if (!catalog) return "Les accès proposés dépendent de votre rôle dans la boutique.";
  const selected = catalog.permissions
    .filter(({ code }) => selectedPermissions.includes(code))
    .map(({ code }) => permissionSummary(code))
    .filter((description, index, list) => list.indexOf(description) === index)
    .slice(0, 2);
  const unavailable = catalog.permissions
    .filter(
      ({ code }) =>
        permissionIsSensitive(code) && !selectedPermissions.includes(code),
    )
    .map(({ code }) => permissionSummary(code))
    .filter((description, index, list) => list.indexOf(description) === index)
    .slice(0, 2);
  return `Cet employé pourra : ${selected.join(", ") || "aucune action sélectionnée"}. Il ne pourra pas : ${unavailable.join(", ") || "accéder aux autres autorisations sensibles"}.`;
}

function permissionSummary(code: string): string {
  const summaries: Record<string, string> = {
    "dashboard.view_financials": "consulter les données financières",
    "inventory.view": "voir le stock",
    "inventory.create": "créer des articles",
    "inventory.adjust_stock": "ajuster le stock",
    "orders.create": "créer des commandes",
    "orders.update_status": "modifier le statut des commandes",
    "employees.create": "créer des comptes",
    "employees.remove": "retirer des collaborateurs",
    "employees.manage_permissions": "gérer les accès",
    "transactions.record_payment": "encaisser les paiements",
    "transactions.create_refund": "effectuer des remboursements",
    "activity.view_all": "consulter le journal d’audit",
  };
  return summaries[code] ?? permissionLabel(code).toLowerCase();
}

function friendlyCreateError(reason: unknown): string {
  if (reason instanceof ApiError) {
    if (reason.status === 429) {
      return "Trop de créations en peu de temps. Réessayez dans une minute.";
    }
    return reason.status >= 500
      ? "Le compte n’a pas pu être créé pour le moment. Réessayez."
      : reason.message;
  }
  return "Une erreur inattendue est survenue. Vérifiez les informations et réessayez.";
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Une erreur est survenue.";
}

export function EmployeeCreationSuccess({
  employee,
  copyNotice,
  onCopyPassword,
  onCopyCredentials,
}: {
  employee: CreatedEmployee;
  copyNotice: string;
  onCopyPassword: () => void;
  onCopyCredentials: () => void;
}) {
  return (
    <div className="opt-modal-body employee-create-body employee-success">
      <div className="employee-success-icon"><Check aria-hidden="true" size={24} /></div>
      <h4>Compte créé pour {employee.name}</h4>
      <p>Transmettez ces identifiants à l’employé. Le mot de passe ne sera plus visible après la fermeture.</p>
      <label className="field">
        <span>E-mail de connexion</span>
        <input readOnly value={employee.email} aria-label="E-mail de connexion" />
      </label>
      <label className="field">
        <span>Mot de passe temporaire</span>
        <input readOnly value={employee.password} aria-label="Mot de passe temporaire affiché une seule fois" />
      </label>
      <div className="employee-copy-actions">
        <button type="button" className="button secondary" onClick={onCopyPassword}>
          <Copy aria-hidden="true" size={16} /> Copier
        </button>
        <button type="button" className="button secondary" onClick={onCopyCredentials}>
          <Copy aria-hidden="true" size={16} /> Copier les identifiants
        </button>
      </div>
      {copyNotice && <p className="employee-copy-notice" role="status">{copyNotice}</p>}
    </div>
  );
}
