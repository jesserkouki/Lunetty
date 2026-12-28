"use client";

import { LockKeyhole } from "lucide-react";
import { useState } from "react";

const dashboardPermissions = [
  { code: "dashboard.view", label: "Voir le tableau de bord", explanation: "Autorise l’accès à la page Tableau de bord.", required: true },
  { code: "dashboard.view_orders", label: "Commandes", explanation: "Affiche les commandes et les actions à faire liées aux commandes." },
  { code: "dashboard.view_stock", label: "Stock", explanation: "Affiche les indicateurs stock et les alertes." },
  { code: "dashboard.view_customers", label: "Clients", explanation: "Affiche les indicateurs et soldes clients." },
  { code: "dashboard.view_revenue", label: "Chiffre d’affaires", explanation: "Affiche le chiffre d’affaires payé.", sensitive: true },
  { code: "dashboard.view_finance", label: "Finance", explanation: "Affiche flux net, remboursements et marge.", sensitive: true },
] as const;

const stockPermissions = [
  { code: "inventory.view", label: "Voir le stock", explanation: "Permet de consulter les articles et quantités." },
  { code: "inventory.adjust_stock", label: "Ajuster les quantités", explanation: "Permet d’ajuster les mouvements de stock." },
  { code: "inventory.create", label: "Créer un article", explanation: "Permet d’ajouter un article au stock." },
  { code: "inventory.update", label: "Modifier un article", explanation: "Permet de modifier les informations d’un article." },
  { code: "inventory.delete", label: "Supprimer un article", explanation: "Permet de supprimer un article du stock." },
  { code: "inventory.view_purchase_prices", label: "Voir les prix d’achat", explanation: "Affiche les coûts d’achat des articles.", sensitive: true },
  { code: "inventory.view_margins", label: "Voir les marges", explanation: "Affiche les marges calculées sur les articles.", sensitive: true },
  { code: "inventory.manage_purchase_orders", label: "Gérer les commandes fournisseurs", explanation: "Créer et suivre les commandes d’achat et enregistrer les réceptions." },
  { code: "inventory.view_prescription_data", label: "Voir les données d’ordonnance", explanation: "Permet de consulter les corrections visuelles copiées sur les commandes fournisseurs.", sensitive: true },
] as const;

export function DashboardStockPermissionControls({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (code: string, checked: boolean) => void;
}) {
  const [sensitiveWarning, setSensitiveWarning] = useState("");
  const selectedSet = new Set(selected);
  const dashboardEnabled = selectedSet.has("dashboard.view");
  const stockEnabled = selectedSet.has("inventory.view");

  const toggle = (code: string, checked: boolean, sensitive = false) => {
    if (checked && sensitive) {
      const acknowledged = window.confirm(
        "Ce droit est sensible : il permet de consulter des données financières, commerciales ou de santé. Continuer ?",
      );
      if (!acknowledged) return;
      setSensitiveWarning("Droits sensibles activés : ces informations peuvent être confidentielles.");
    }
    onToggle(code, checked);
  };

  return (
    <div className="employee-dashboard-stock-controls">
      <fieldset className="employee-permission-section">
        <legend>Tableau de bord</legend>
        {dashboardPermissions.map((permission) => {
          const dependent = permission.code !== "dashboard.view" && !dashboardEnabled;
          const financeLocked =
            permission.code === "dashboard.view_revenue" &&
            selectedSet.has("dashboard.view_finance");
          const disabled = dependent || financeLocked;
          return (
            <label
              className={`employee-permission-choice ${disabled ? "is-disabled" : ""}`}
              key={permission.code}
              title={permission.explanation}
            >
              <input
                type="checkbox"
                checked={selectedSet.has(permission.code)}
                disabled={disabled}
                onChange={(event) => toggle(permission.code, event.target.checked, "sensitive" in permission && permission.sensitive)}
              />
              <span>
                <strong>{permission.label}</strong>
                <small>{permission.explanation}</small>
                {"sensitive" in permission && permission.sensitive && (
                  <em className="permission-sensitive-badge">Sensible</em>
                )}
              </span>
            </label>
          );
        })}
        {selectedSet.has("dashboard.view_finance") && (
          <p className="employee-finance-dependency" role="note">
            Finance ajoute automatiquement le droit Chiffre d’affaires ; ce droit reste verrouillé tant que Finance est cochée.
          </p>
        )}
      </fieldset>

      <fieldset className="employee-permission-section">
        <legend>Inventaire &amp; stocks</legend>
        {stockPermissions.map((permission) => {
          const dependent = permission.code !== "inventory.view" && !stockEnabled;
          return (
            <label
              className={`employee-permission-choice ${dependent ? "is-disabled" : ""}`}
              key={permission.code}
              title={permission.explanation}
            >
              <input
                type="checkbox"
                checked={selectedSet.has(permission.code)}
                disabled={dependent}
                onChange={(event) => toggle(permission.code, event.target.checked, "sensitive" in permission && permission.sensitive)}
              />
              <span>
                <strong>{permission.label}</strong>
                <small>{permission.explanation}</small>
                {"sensitive" in permission && permission.sensitive && (
                  <em className="permission-sensitive-badge">Sensible</em>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      {sensitiveWarning && <p className="muted" role="status">{sensitiveWarning}</p>}
      <p className="employee-permission-summary">
        <strong>Ce collaborateur pourra :</strong>{" "}
        {[...dashboardPermissions, ...stockPermissions]
          .filter((permission) => selectedSet.has(permission.code))
          .map((permission) => permission.label)
          .join(", ") || "aucun droit dédié Tableau de bord ou stock"}
      </p>
    </div>
  );
}
