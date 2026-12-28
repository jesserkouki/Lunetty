"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { afterSalesService } from "../../../services/after-sales.service";
import type { JsonRecord } from "../../../services/api";
import { Notice, Panel } from "../ui/DataView";

type Props = {
  storeId: string;
  isOwner: boolean;
  canViewLoyalty: boolean;
  canViewReminders: boolean;
  canManageConsents: boolean;
};

const consentChoices = [
  { objectif: "CONTROLE_VUE", canal: "DANS_APPLICATION", label: "Contrôle de la vue — notification dans l’application" },
  { objectif: "CONTROLE_VUE", canal: "EMAIL", label: "Contrôle de la vue — e-mail" },
  { objectif: "RENOUVELLEMENT_LENTILLES", canal: "DANS_APPLICATION", label: "Renouvellement des lentilles — notification dans l’application" },
  { objectif: "RENOUVELLEMENT_LENTILLES", canal: "EMAIL", label: "Renouvellement des lentilles — e-mail" },
];

export function OpticianAfterSales({
  storeId,
  isOwner,
  canViewLoyalty,
  canViewReminders,
  canManageConsents,
}: Props) {
  const [customers, setCustomers] = useState<JsonRecord[]>([]);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [search, setSearch] = useState("");
  const [loyalty, setLoyalty] = useState<JsonRecord | null>(null);
  const [consentDraft, setConsentDraft] = useState<Record<string, boolean>>({});
  const [reminders, setReminders] = useState<JsonRecord[]>([]);
  const [settings, setSettings] = useState({
    fidelite_active: false,
    points_par_dinar: "1",
    valeur_point_tnd: "0.010",
    expiration_mois: "12",
    controle_vue_actif: false,
    controle_vue_mois: "12",
    lentilles_actif: false,
    delai_relance_jours: "30",
  });
  const [rewardPoints, setRewardPoints] = useState("");
  const [rewardDescription, setRewardDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const tasks: Promise<unknown>[] = [
      afterSalesService.clients(storeId, search),
    ];
    if (canViewReminders) tasks.push(afterSalesService.reminders(storeId));
    if (isOwner) tasks.push(afterSalesService.settings(storeId));
    try {
      const results = await Promise.all(tasks);
      setCustomers(Array.isArray(results[0]) ? results[0] as JsonRecord[] : []);
      let index = 1;
      if (canViewReminders) {
        const page = results[index++] as { items?: JsonRecord[] };
        setReminders(Array.isArray(page.items) ? page.items : []);
      }
      if (isOwner) {
        const loaded = results[index] as JsonRecord;
        const loyaltySettings = objectValue(loaded.fidelite);
        const reminderSettings = objectValue(loaded.rappels);
        setSettings({
          fidelite_active: booleanValue(loyaltySettings.actif),
          points_par_dinar: stringValue(loyaltySettings.points_par_dinar, "1"),
          valeur_point_tnd: stringValue(loyaltySettings.valeur_point_tnd, "0.010"),
          expiration_mois: stringValue(loyaltySettings.expiration_mois, "12"),
          controle_vue_actif: booleanValue(reminderSettings.controle_vue_actif),
          controle_vue_mois: stringValue(reminderSettings.controle_vue_mois, "12"),
          lentilles_actif: booleanValue(reminderSettings.lentilles_actif),
          delai_relance_jours: stringValue(reminderSettings.delai_relance_jours, "30"),
        });
      }
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, [canViewReminders, isOwner, search, storeId]);

  const loadClient = useCallback(async (clientId: string) => {
    if (!clientId) {
      setLoyalty(null);
      setConsentDraft({});
      return;
    }
    const tasks: Promise<unknown>[] = [];
    if (canViewLoyalty) tasks.push(afterSalesService.loyalty(storeId, clientId));
    if (canViewReminders) tasks.push(afterSalesService.consents(storeId, clientId));
    const results = await Promise.all(tasks);
    let index = 0;
    if (canViewLoyalty) setLoyalty(results[index++] as JsonRecord);
    if (canViewReminders) {
      const loaded = results[index] as JsonRecord[];
      setConsentDraft(Object.fromEntries(
        consentChoices.map((choice) => [
          consentKey(choice.objectif, choice.canal),
          loaded.some((item) =>
            item.objectif === choice.objectif &&
            item.canal === choice.canal &&
            item.actif === true,
          ),
        ]),
      ));
    }
  }, [canViewLoyalty, canViewReminders, storeId]);

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, [loadData]);

  useEffect(() => {
    void Promise.resolve()
      .then(() => loadClient(selectedClientId))
      .catch((reason: unknown) => setError(errorMessage(reason)));
  }, [loadClient, selectedClientId]);

  const selectedClient = useMemo(
    () => customers.find((client) => client.id === selectedClientId),
    [customers, selectedClientId],
  );
  const movements = Array.isArray(loyalty?.mouvements)
    ? loyalty.mouvements as JsonRecord[]
    : [];
  const saveConsents = async () => {
    if (!selectedClientId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await afterSalesService.updateConsents(
        storeId,
        selectedClientId,
        {
          consentements: consentChoices.map((choice) => ({
            objectif: choice.objectif,
            canal: choice.canal,
            actif: consentDraft[consentKey(choice.objectif, choice.canal)] === true,
          })),
        },
      );
      setNotice("Les consentements ont été enregistrés.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  };
  const saveSettings = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await afterSalesService.updateSettings(storeId, {
        fidelite_active: settings.fidelite_active,
        points_par_dinar: Number(settings.points_par_dinar),
        valeur_point_tnd: Number(settings.valeur_point_tnd),
        expiration_mois: Number(settings.expiration_mois),
        controle_vue_actif: settings.controle_vue_actif,
        controle_vue_mois: Number(settings.controle_vue_mois),
        lentilles_actif: settings.lentilles_actif,
        delai_relance_jours: Number(settings.delai_relance_jours),
      });
      setNotice("Les réglages ont été enregistrés.");
      await loadData();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  };
  const submitReward = async () => {
    if (!selectedClientId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await afterSalesService.reward(storeId, selectedClientId, {
        points: Number(rewardPoints),
        description: rewardDescription,
      });
      setRewardPoints("");
      setRewardDescription("");
      await loadClient(selectedClientId);
      setNotice("La récompense a été enregistrée sans modifier la facture.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="opt-content-grid">
      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}

      <Panel title="Fidélité et rappels après-vente">
        <p className="muted">
          Les points et rappels restent désactivés tant que le propriétaire ne les active pas.
          Les consentements sont séparés par objectif et par canal.
        </p>
        <form
          className="opt-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void loadData();
          }}
        >
          <label>
            Rechercher un client
            <input value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <button className="button secondary" type="submit" disabled={loading}>
            Rechercher
          </button>
        </form>
        <label>
          Client
          <select
            value={selectedClientId}
            onChange={(event) => setSelectedClientId(event.target.value)}
          >
            <option value="">Choisir un client</option>
            {customers.map((client) => (
              <option key={String(client.id)} value={String(client.id)}>
                {String(client.prenom ?? "")} {String(client.nom ?? "")}
              </option>
            ))}
          </select>
        </label>
        {loading && <p className="muted" role="status">Chargement…</p>}
      </Panel>

      {canViewLoyalty && selectedClient && (
        <Panel title={`Solde fidélité — ${String(selectedClient.prenom ?? "")} ${String(selectedClient.nom ?? "")}`}>
          <p className="opt-stat-value">{String(loyalty?.solde_points ?? 0)} points</p>
          {isOwner && (
            <form
              className="opt-form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                void submitReward();
              }}
            >
              <label>
                Points utilisés
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={rewardPoints}
                  onChange={(event) => setRewardPoints(event.target.value)}
                />
              </label>
              <label>
                Récompense remise en magasin
                <input
                  maxLength={240}
                  required
                  value={rewardDescription}
                  onChange={(event) => setRewardDescription(event.target.value)}
                />
              </label>
              <button className="button primary" disabled={saving} type="submit">
                Enregistrer la récompense
              </button>
            </form>
          )}
          {movements.length === 0 ? (
            <p className="muted">Aucun mouvement de points.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>Date</th><th>Mouvement</th><th>Points</th><th>Note</th></tr>
                </thead>
                <tbody>
                  {movements.map((movement) => (
                    <tr key={String(movement.id)}>
                      <td>{formatDate(movement.cree_le)}</td>
                      <td>{String(movement.type)}</td>
                      <td>{String(movement.points)}</td>
                      <td>{String(movement.note ?? "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {canViewReminders && selectedClient && (
        <Panel title="Consentements de communication">
          <p className="muted">
            Aucun ancien consentement global n’est repris. Désactivez toute option
            non explicitement acceptée par le client.
          </p>
          {consentChoices.map((choice) => {
            const key = consentKey(choice.objectif, choice.canal);
            return (
              <label className="opt-checkbox-row" key={key}>
                <input
                  type="checkbox"
                  checked={consentDraft[key] === true}
                  disabled={!canManageConsents || saving}
                  onChange={(event) =>
                    setConsentDraft((current) => ({ ...current, [key]: event.target.checked }))
                  }
                />
                <span>{choice.label}</span>
              </label>
            );
          })}
          {canManageConsents && (
            <button
              className="button primary"
              disabled={saving}
              onClick={() => void saveConsents()}
              type="button"
            >
              Enregistrer les consentements
            </button>
          )}
        </Panel>
      )}

      {canViewReminders && (
        <Panel title="Historique des rappels">
          {reminders.length === 0 ? (
            <p className="muted">Aucun rappel planifié ou envoyé.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>Client</th><th>Objectif</th><th>Canal</th><th>État</th><th>Prévu</th></tr>
                </thead>
                <tbody>
                  {reminders.map((reminder) => {
                    const client = objectValue(reminder.client_magasin);
                    return (
                      <tr key={String(reminder.id)}>
                        <td>{String(client.prenom ?? "")} {String(client.nom ?? "")}</td>
                        <td>{reminder.type === "CONTROLE_VUE" ? "Contrôle de la vue" : "Renouvellement des lentilles"}</td>
                        <td>{reminder.canal === "EMAIL" ? "E-mail" : "Application"}</td>
                        <td>{String(reminder.statut)}</td>
                        <td>{formatDate(reminder.prevu_le)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {isOwner && (
        <Panel title="Règles de la boutique">
          <div className="opt-form-grid">
            <label className="opt-checkbox-row">
              <input
                type="checkbox"
                checked={settings.fidelite_active}
                onChange={(event) => setSettings({ ...settings, fidelite_active: event.target.checked })}
              />
              <span>Activer la fidélité</span>
            </label>
            <label>Points par dinar TTC hors timbre
              <input type="number" min="0.0001" step="0.0001" value={settings.points_par_dinar} onChange={(event) => setSettings({ ...settings, points_par_dinar: event.target.value })} />
            </label>
            <label>Valeur indicative d’un point (TND)
              <input type="number" min="0.0001" step="0.0001" value={settings.valeur_point_tnd} onChange={(event) => setSettings({ ...settings, valeur_point_tnd: event.target.value })} />
            </label>
            <label>Expiration des lots (mois)
              <input type="number" min="1" max="120" value={settings.expiration_mois} onChange={(event) => setSettings({ ...settings, expiration_mois: event.target.value })} />
            </label>
            <label className="opt-checkbox-row">
              <input
                type="checkbox"
                checked={settings.controle_vue_actif}
                onChange={(event) => setSettings({ ...settings, controle_vue_actif: event.target.checked })}
              />
              <span>Activer les rappels de contrôle de la vue</span>
            </label>
            <label>Délai contrôle de la vue (mois)
              <input type="number" min="1" max="60" value={settings.controle_vue_mois} onChange={(event) => setSettings({ ...settings, controle_vue_mois: event.target.value })} />
            </label>
            <label className="opt-checkbox-row">
              <input
                type="checkbox"
                checked={settings.lentilles_actif}
                onChange={(event) => setSettings({ ...settings, lentilles_actif: event.target.checked })}
              />
              <span>Activer les rappels de renouvellement des lentilles</span>
            </label>
            <label>Délai de la relance (jours)
              <input type="number" min="1" max="180" value={settings.delai_relance_jours} onChange={(event) => setSettings({ ...settings, delai_relance_jours: event.target.value })} />
            </label>
          </div>
          <p className="muted">
            Une relance au maximum est envoyée après chaque rappel. La durée d’approvisionnement
            des lentilles doit être configurée sur la fiche Stock. Les récompenses ne modifient
            pas les factures.
          </p>
          <button className="button primary" disabled={saving} onClick={() => void saveSettings()} type="button">
            Enregistrer les règles
          </button>
        </Panel>
      )}
    </div>
  );
}

function consentKey(objective: string, channel: string) {
  return `${objective}:${channel}`;
}

function objectValue(value: unknown): JsonRecord {
  return typeof value === "object" && value !== null ? value as JsonRecord : {};
}

function booleanValue(value: unknown) {
  return value === true;
}

function stringValue(value: unknown, fallback: string) {
  return value === undefined || value === null ? fallback : String(value);
}

function formatDate(value: unknown) {
  if (typeof value !== "string") return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("fr-FR");
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : "Impossible de charger la fidélité et les rappels.";
}
