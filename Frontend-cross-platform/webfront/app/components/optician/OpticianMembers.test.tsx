import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../services/api";
import {
  accessModelLabel,
  buildEmployeePermissionOverrides,
  EmployeeCreationSuccess,
  generateTemporaryPassword,
  isDuplicateEmployeeEmailError,
  isPermissionCatalog,
  isEmployeeQuotaReached,
  passwordRequirements,
  validateEmployeeInput,
} from "./OpticianMembers";

describe("employee account creation", () => {
  it("validates identity, email, password and assignable role in French", () => {
    expect(
      validateEmployeeInput(
        {
          firstName: " ",
          lastName: "",
          email: "pas-une-adresse",
          password: "trop-court",
          role: "PROPRIETAIRE",
        },
        ["EMPLOYE"],
      ),
    ).toEqual({
      firstName: "Le prénom est obligatoire.",
      lastName: "Le nom est obligatoire.",
      email: "Saisissez une adresse e-mail valide.",
      temporaryPassword: "Le mot de passe doit comporter au moins 12 caractères.",
      role: "Choisissez un rôle disponible.",
    });

    expect(
      Object.values(
        validateEmployeeInput(
          {
            firstName: "Nadia",
            lastName: "Ben Ali",
            email: "nadia@example.com",
            password: "Secure-temp-2026!",
            role: "EMPLOYE",
          },
          ["EMPLOYE"],
        ),
      ),
    ).toEqual(["", "", "", "", ""]);
  });

  it("generates a 16-character password without ambiguous characters and meets the strength checks", () => {
    const password = generateTemporaryPassword();

    expect(password).toHaveLength(16);
    expect(password).not.toMatch(/[0O1l]/);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/\d/);
    expect(password).toMatch(/[^A-Za-z0-9]/);
    expect(passwordRequirements(password).items.every(({ valid }) => valid)).toBe(true);
  });

  it("builds only the permission overrides that differ from the selected model", () => {
    const catalog = {
      permissions: [
        { code: "inventory.view", module: "inventory", action: "view" },
        { code: "orders.create", module: "orders", action: "create" },
        { code: "employees.create", module: "employees", action: "create" },
      ],
      presets: [
        { code: "order_manager", permissions: ["inventory.view", "orders.create"] },
      ],
      assignableRoles: ["EMPLOYE"],
    };

    expect(
      buildEmployeePermissionOverrides(catalog, "order_manager", [
        "inventory.view",
        "employees.create",
      ]),
    ).toEqual([
      { code: "orders.create", allowed: false },
      { code: "employees.create", allowed: true },
    ]);
  });

  it("switches the full-access preset label to Personnalisé after editing", () => {
    expect(accessModelLabel("custom")).toBe("Gestionnaire complet");
    expect(accessModelLabel("custom", true)).toBe("Personnalisé");
  });

  it("recognizes duplicate email errors separately from plan-limit errors", () => {
    expect(
      isDuplicateEmployeeEmailError(
        new ApiError(409, "Cette adresse a déjà un compte.", {}),
      ),
    ).toBe(true);
    expect(
      isDuplicateEmployeeEmailError(
        new ApiError(409, "La limite d’employés est atteinte.", {}),
      ),
    ).toBe(false);
  });

  it("rejects an outdated permission catalog that omits assignable roles", () => {
    expect(
      isPermissionCatalog({
        permissions: [],
        presets: [],
      }),
    ).toBe(false);
    expect(
      isPermissionCatalog({
        permissions: [],
        presets: [],
        assignableRoles: [],
      }),
    ).toBe(true);
  });

  it("disables creation when the store has reached its employee quota", () => {
    expect(isEmployeeQuotaReached({ current: 3, limit: 3 })).toBe(true);
    expect(isEmployeeQuotaReached({ current: 2, limit: 3 })).toBe(false);
    expect(isEmployeeQuotaReached({ current: 500, limit: null })).toBe(false);
  });

  it("renders the temporary password once on the one-time success screen", () => {
    const password = "Temp-Password-2030!";
    const markup = renderToStaticMarkup(
      createElement(EmployeeCreationSuccess, {
        employee: {
          name: "Nadia Ben Ali",
          email: "nadia@example.com",
          password,
        },
        copyNotice: "",
        onCopyPassword: vi.fn(),
        onCopyCredentials: vi.fn(),
      }),
    );

    expect(markup).toContain("Compte créé pour Nadia Ben Ali");
    expect(markup).toContain("Le mot de passe ne sera plus visible après la fermeture.");
    expect(markup.match(new RegExp(password, "g"))).toHaveLength(1);
    expect(markup).toContain("Copier les identifiants");
  });
});
